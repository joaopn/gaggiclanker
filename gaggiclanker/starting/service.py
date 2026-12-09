"""Proposing a starting point, and turning the one somebody picked into a Recipe.

Two halves, and they are deliberately far apart in time: `propose` spends a
provider call and stores three options; `accept` is a button press that happens
minutes or days later and creates exactly one Recipe.

**`propose` is shaped exactly like a review** (`review/service.py`), for
the same three reasons and with the same consequences:

* the row is opened before the call, so a process that dies mid-call leaves a
  `running` row the next boot marks `interrupted` rather than a spinner nobody
  can clear;
* a provider failure is a stored `failed` row, never an exception — the row is
  the handle the page is already rendering, and an error with no id is an error
  nobody can look up;
* the call does not run inside the HTTP request. `start` hands the work to the
  app's `TaskRegistry` and the route answers 202; the task name
  (`starting_point:<bean>:<grinder>`) is claimed synchronously inside
  `spawn`, so a second tab pressing the button gets the running row rather than
  a second paid call for the same bean on the same kit.

**`accept` is where the money is.** It creates the Recipe and its first version
with `origin='starting_point'` — the only origin that can appear on a version 1
— and, when the chosen option needs one, a draft through
`DraftProposals.create_manual`, which is what puts it through the schema, the
safety policy and the clamp. A document the policy refuses is a 422 naming
every violation, and the Recipe is **not** created: half-accepting an option would
leave a Recipe pointing at a profile that does not exist.

An option needs a draft in two cases: it authored a whole profile, or it picked
one from the library and suggests a temperature that profile does not brew at.
The second is not optional politeness — the machine heats to what the document
says, a Recipe version records no temperature of its own, so the only way taking
an option can make its suggested temperature true is to draft the profile at
it. Nothing is pushed either way; the person makes the proposal active from the Profiles
page.

The accept is idempotent by refusal rather than by repetition, and the *order*
is what makes that true: the run is claimed with a guarded UPDATE before
anything is created, so of two concurrent accepts exactly one proceeds. One run
yields one Recipe; the loser gets a 409 carrying the Recipe the winner made, which is
the thing the person actually wants to be taken to. A claim whose work then
fails — a profile document the policy refuses — is released again, so the other
two options stay reachable.
"""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

import structlog

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.pins import PinsRepository
from gaggiclanker.db.repos.profile_drafts import ProfileDraftRow
from gaggiclanker.db.repos.profiles import ProfilesRepository, stored_document
from gaggiclanker.db.repos.recipes import (
    RecipeRow,
    RecipesRepository,
    RecipeVersionRow,
    RecipeVersionWrite,
    RecipeWrite,
    VersionRefused,
    design_refusal_message,
)
from gaggiclanker.db.repos.starting import (
    StartingPointRunRow,
    StartingPointRunsRepository,
    StartingPointStart,
)
from gaggiclanker.domain.drinks import Drink
from gaggiclanker.domain.models import Profile
from gaggiclanker.domain.profile_policy import clamp
from gaggiclanker.domain.profile_recipe import profile_recipe
from gaggiclanker.domain.recipes import grind_value, recipe_name
from gaggiclanker.drafts.proposals import DraftProposals, PinnedCopyName, TakenName
from gaggiclanker.infra.errors import Conflict, NotFound, Unprocessable
from gaggiclanker.infra.sse import SseEvent, SseEventBus
from gaggiclanker.infra.tasks import TaskSpawner
from gaggiclanker.llm.prompts import PromptService
from gaggiclanker.llm.service import LlmService
from gaggiclanker.llm.types import LlmMessage, LlmRequest, Ok
from gaggiclanker.starting.context import StartingPointContext, build_context
from gaggiclanker.starting.models import (
    OPTION_KEYS,
    StartingPointOption,
    StartingPointResult,
    result_model_for,
)

__all__ = [
    "STARTING_POINT_EVENTS",
    "STARTING_POINT_PROMPT",
    "STARTING_POINT_USER_PROMPT",
    "AcceptedStartingPoint",
    "StartingPointService",
    "starting_point_task_name",
]

log = structlog.get_logger(__name__)

#: The two prompts one run renders. Split for the reason the review pair is:
#: the persona and the layout of the facts are edited by different people for
#: different reasons.
STARTING_POINT_PROMPT = "starting_point"
STARTING_POINT_USER_PROMPT = "starting_point-user"

#: Published on the LLM bus, which the header's activity indicator is already
#: watching — so a suggestion started in the Recipes wizard shows up in a tab
#: looking at something else.
STARTING_POINT_EVENTS = (
    "starting_point.started",
    "starting_point.finished",
    "starting_point.failed",
)

#: Linear backoff between this call's own retries. A real wait in production;
#: the suite sets it to zero rather than sleeping out every failure path.
RETRY_DELAY_S = 0.5


def starting_point_task_name(bean_id: int, grinder_id: int | None) -> str:
    """The registry name that makes one run per bean-and-grinder an invariant.

    Keyed on the pair rather than on the bean alone: asking about the same bean
    on a second grinder is a different question with a different answer, and
    refusing it because the first is still running would be wrong. The machine
    is not in the key because there is only one of it.
    """
    return f"starting_point:{bean_id}:{grinder_id or 0}"


@dataclass(frozen=True, slots=True)
class AcceptedStartingPoint:
    """What an accept produced: the Recipe, its first version, and any draft."""

    run: StartingPointRunRow
    recipe_row: RecipeRow
    version: RecipeVersionRow
    draft: ProfileDraftRow | None = None


@dataclass(frozen=True, slots=True)
class _Prepared:
    """Everything assembled before the provider is contacted."""

    run: StartingPointRunRow
    context: StartingPointContext
    system: str
    user: str
    version: str
    model: str


class StartingPointService:
    """The one entry point. Held on ``app.state.starting``."""

    def __init__(
        self,
        db: Database,
        llm: LlmService,
        prompts: PromptService,
        *,
        drafts: DraftProposals | None = None,
        bus: SseEventBus | None = None,
    ) -> None:
        self.db = db
        self.llm = llm
        self.prompts = prompts
        #: Where an accepted option's profile becomes a draft. The proposal
        #: half of the draft feature rather than the service that pushes: an
        #: accept creates a draft and never touches the machine, and this
        #: service is handed to the chat's tools, which must hold nothing that
        #: reaches the machine connection.
        self.drafts = drafts
        self.bus = bus
        self.retry_delay_s = RETRY_DELAY_S
        self.runs = StartingPointRunsRepository(db)
        self.recipes = RecipesRepository(db)
        # Runs whose row is being opened right now, so a second request waits
        # for the first one's row instead of reading a database it has not
        # written to yet. Exactly the review service's `_opening` map, and it is held
        # only across the opening.
        self._opening: dict[str, asyncio.Future[StartingPointRunRow]] = {}

    # ── proposing ────────────────────────────────────────────────────

    async def start(
        self,
        *,
        bean_id: int,
        grinder_id: int | None = None,
        usual_grind: str = "",
        dose_hint_g: float | None = None,
        drink: Drink | None = None,
        drink_notes: str = "",
        tasks: TaskSpawner,
        model: str | None = None,
    ) -> tuple[StartingPointRunRow, bool]:
        """Queue a run. Returns the row and whether this call started it.

        The row comes back before the provider is contacted, because the row is
        the handle: the wizard renders it as `running`, the LLM stream says when
        it moves, and the caller never holds a two-minute request open.

        Raises ``LookupError`` for a bean or a grinder that does not exist — the
        caller's mistake rather than the provider's, and it wants to be a 404
        rather than a stored `failed` row.
        """
        name = starting_point_task_name(bean_id, grinder_id)
        # No await before the spawn, so this check and the registry's own name
        # guard together leave no window.
        pending = self._opening.get(name)
        if pending is not None:
            return await asyncio.shield(pending), False

        opened: asyncio.Future[StartingPointRunRow] = asyncio.get_running_loop().create_future()
        self._opening[name] = opened
        spec: dict[str, Any] = {
            "bean_id": bean_id,
            "grinder_id": grinder_id,
            "usual_grind": usual_grind,
            "dose_hint_g": dose_hint_g,
            "drink": drink,
            "drink_notes": drink_notes,
            "model": model,
        }
        try:
            tasks.spawn(name, self._background(name, spec, opened))
        except RuntimeError:
            # The name is held by a task that has already opened its row — it
            # removed itself from `_opening` when it did.
            del self._opening[name]
            opened.cancel()
            running = await self._latest_running(bean_id, grinder_id)
            if running is not None:
                return running, False
            raise
        row = await opened
        return row, row.status == "running"

    async def _background(
        self,
        name: str,
        spec: dict[str, Any],
        opened: asyncio.Future[StartingPointRunRow],
    ) -> None:
        """The registered task: open the row, hand it back, then do the work."""
        try:
            prepared = await self._prepare(**spec)
        except BaseException as exc:
            if not opened.done():
                opened.set_exception(exc)
            raise
        finally:
            self._opening.pop(name, None)
        opened.set_result(prepared.run)
        await self._complete(prepared)

    async def propose(
        self,
        *,
        bean_id: int,
        grinder_id: int | None = None,
        usual_grind: str = "",
        dose_hint_g: float | None = None,
        drink: Drink | None = None,
        drink_notes: str = "",
        model: str | None = None,
        as_of: str = "",
    ) -> StartingPointRunRow:
        """Ask for a starting point and wait for it. Returns the row, whatever happened.

        The direct form, for tests and for anything that genuinely wants to
        block. A route should call :meth:`start` instead — see the module
        docstring for why a provider call has no business inside a request.
        """
        prepared = await self._prepare(
            bean_id=bean_id,
            grinder_id=grinder_id,
            usual_grind=usual_grind,
            dose_hint_g=dose_hint_g,
            drink=drink,
            drink_notes=drink_notes,
            model=model,
            as_of=as_of,
        )
        return await self._complete(prepared)

    async def _prepare(
        self,
        *,
        bean_id: int,
        grinder_id: int | None = None,
        usual_grind: str = "",
        dose_hint_g: float | None = None,
        drink: Drink | None = None,
        drink_notes: str = "",
        model: str | None = None,
        as_of: str = "",
    ) -> _Prepared:
        config = await self.llm.config()
        resolved = (model or "").strip() or config.resolve_model("starting_point")

        # Read here rather than inside `build_context`, so assembling a context
        # stays a pure function of the database it was handed — which is what
        # lets the golden test build one without a settings service.
        budget = int(await self.llm.settings.get("knowledgeChunkTokenBudget"))
        context = await build_context(
            self.db,
            bean_id=bean_id,
            grinder_id=grinder_id,
            usual_grind=usual_grind,
            dose_hint_g=dose_hint_g,
            drink=drink,
            drink_notes=drink_notes,
            as_of=as_of,
            chunk_token_budget=budget,
            # A user prompt a person edited may not name {{drink}}: the entry then stays in
            # ordinary retrieval instead of being left out of it.
            drink_in_prompt=await self.prompts.uses_variable(STARTING_POINT_USER_PROMPT, "drink"),
        )
        system, user, version = await self._render(context)

        run_id = await self.runs.start(
            StartingPointStart(
                bean_id=bean_id,
                grinder_id=grinder_id,
                usual_grind=usual_grind.strip(),
                dose_hint_g=dose_hint_g,
                provider=config.provider,
                model=resolved,
                prompt_name=STARTING_POINT_PROMPT,
                prompt_version=version,
                input=context.model_dump(mode="json"),
            )
        )
        self._publish("starting_point.started", run_id, bean_id, status="running")
        return _Prepared(
            run=_require(await self.runs.get(run_id), run_id),
            context=context,
            system=system,
            user=user,
            version=version,
            model=resolved,
        )

    async def _complete(self, prepared: _Prepared) -> StartingPointRunRow:
        """The provider call and the bookkeeping. Never raises for a failure."""
        run_id = prepared.run.id
        bean_id = prepared.run.bean_id
        context = prepared.context
        profiles = ProfilesRepository(self.db)
        library: dict[int, Mapping[str, Any]] = {}
        for version_id in sorted(context.profile_version_ids):
            stored = await profiles.get_version(version_id)
            if stored is not None and stored.profile is not None:
                library[version_id] = stored.profile

        try:
            result = await self.llm.call_json(
                LlmRequest(
                    messages=[
                        LlmMessage(role="system", content=prepared.system),
                        LlmMessage(role="user", content=prepared.user),
                    ],
                    output_model=result_model_for(library),
                    model=prepared.model,
                    purpose="starting_point",
                    label="starting point",
                    subject=f"{context.bean.name} on {context.hardware.grinder_name}".strip(),
                    prompt_name=STARTING_POINT_PROMPT,
                    prompt_version=prepared.version,
                    retry_delay_s=self.retry_delay_s,
                )
            )
        except asyncio.CancelledError:
            # Not a provider failure, so not a `failed` row: it stays `running`
            # and boot reconciliation marks it `interrupted`, which is what
            # actually happened to it.
            self._publish("starting_point.failed", run_id, bean_id, status="running")
            raise
        except Exception as exc:
            await self.runs.finish(
                run_id, status="failed", error=f"unknown: {type(exc).__name__}: {exc}"
            )
            log.exception("starting_point_crashed", run_id=run_id, bean_id=bean_id)
            self._publish("starting_point.failed", run_id, bean_id, status="failed")
            raise

        if not isinstance(result, Ok):
            row = await self.runs.finish(
                run_id,
                status="failed",
                error=f"{result.code}: {result.message}",
                provider=result.provider,
                model=result.model,
                llm_call_id=result.call_id or None,
                usage=_usage(result.usage.prompt_tokens, result.usage.completion_tokens),
            )
            log.info("starting_point_failed", run_id=run_id, bean_id=bean_id, code=result.code)
            self._publish("starting_point.failed", run_id, bean_id, status="failed")
            return _require(row, run_id)

        output = _post_process(result.data, context)
        row = await self.runs.finish(
            run_id,
            status="ok",
            output=output.model_dump(mode="json"),
            usage=_usage(result.usage.prompt_tokens, result.usage.completion_tokens),
            provider=result.provider,
            model=result.model,
            llm_call_id=result.call_id or None,
        )
        log.info("starting_point_finished", run_id=run_id, bean_id=bean_id, model=result.model)
        self._publish("starting_point.finished", run_id, bean_id, status="ok")
        return _require(row, run_id)

    async def _render(self, context: StartingPointContext) -> tuple[str, str, str]:
        """The two prompts, rendered, plus the version string for the ledger."""
        variables = context.render()
        system = await self.prompts.load(STARTING_POINT_PROMPT)
        user = await self.prompts.load(STARTING_POINT_USER_PROMPT, variables)
        return system.system, user.user, f"{system.version}+{user.version}"

    # ── accepting ────────────────────────────────────────────────────

    async def accept(self, run_id: int, option_key: str) -> AcceptedStartingPoint:
        """Turn one option into a Recipe, its first version and — maybe — a draft.

        The order matters and is the reason this is not four independent
        writes. The draft is created **first**, because it is the step that can
        be refused: a profile document the safety policy will not allow is a 422
        naming every violation, and it has to come back before a Recipe exists. A
        Recipe pointing at a profile that was rejected is worse than no Recipe.
        """
        run = await self.runs.get(run_id)
        if run is None:
            raise NotFound(f"No starting point {run_id}")
        if run.status != "ok" or not run.output:
            raise Conflict(
                f"Starting point {run_id} is {run.status}; there is nothing to accept yet"
            )
        if run.accepted_option is not None:
            raise self._conflict(run)
        if option_key not in OPTION_KEYS:
            raise Unprocessable(
                "That is not one of the options",
                details={"field": "option", "message": f"expected one of {', '.join(OPTION_KEYS)}"},
            )

        result = StartingPointResult.model_validate(run.output)
        option = result.option(option_key)
        if option is None:  # pragma: no cover - the schema guarantees all three
            raise Unprocessable(
                "That option is not in this run",
                details={"field": "option", "message": f"{option_key} was not offered"},
            )

        if option.profile_version_id is not None and await PinsRepository(self.db).is_copy(
            option.profile_version_id
        ):
            # The wizard offers no copy, but a suggestion can still name one: a Recipe version never
            # names a pin's copy, so it is refused here, before a claim or a draft is made.
            raise Conflict(
                design_refusal_message("profile_is_a_pin"),
                code="PROFILE_IS_A_PIN",
                details={"field": "option", "message": "this option names a pinned copy"},
            )

        # **Claim first, create second.** The read above is not a guard: two
        # requests can both see an unaccepted run and both get past it. The
        # guarded UPDATE is atomic, so exactly one of them proceeds to create
        # anything — and the loser is refused before it has made a second Recipe
        # for one bean, which is what happens when the guard is the last write
        # rather than the first.
        if not await self.runs.claim(run_id, option_key):
            return await self._already_accepted(run_id)

        try:
            draft = await self._draft_for(option)
            recipe_row, version = await self._create_recipe(run, option, draft)
        except BaseException:
            # The claim was a promise to create a Recipe, and this is how one that
            # could not be kept is withdrawn: a refused profile document must
            # leave the run acceptable again, or the other two options — which
            # may be perfectly fine — become unreachable for ever.
            await self.runs.release(run_id)
            raise

        await self.runs.finish_accept(
            run_id,
            recipe_id=recipe_row.id,
            recipe_version_id=version.id,
            draft_id=draft.id if draft else None,
        )

        log.info(
            "starting_point_accepted",
            run_id=run_id,
            option=option_key,
            recipe_id=recipe_row.id,
            draft_id=draft.id if draft else None,
        )
        return AcceptedStartingPoint(
            run=_require(await self.runs.get(run_id), run_id),
            recipe_row=recipe_row,
            version=version,
            draft=draft,
        )

    async def _already_accepted(self, run_id: int) -> AcceptedStartingPoint:
        """Raise the 409 for a run somebody else has taken.

        Never returns — the annotation is a lie the type checker accepts because
        the caller reads better as `return await self._already_accepted(...)`
        than as two lines. It re-reads the row rather than using the stale one,
        because the winner may still have been mid-flight when we read it and
        the ids are the useful half of this refusal.
        """
        run = await self.runs.get(run_id)
        if run is None:  # pragma: no cover - it existed a moment ago
            raise NotFound(f"No starting point {run_id}")
        raise self._conflict(run)

    @staticmethod
    def _conflict(run: StartingPointRunRow) -> Conflict:
        """ "Somebody already took this", carrying what they made.

        The ids matter more than the message: the UI uses them to take the
        person to the Recipe that exists rather than showing them an error about
        one they cannot see.
        """
        return Conflict(
            f"Starting point {run.id} was already accepted "
            f"({run.accepted_option}); it created Recipe {run.accepted_recipe_id}",
            details={
                "option": run.accepted_option,
                "recipe_id": run.accepted_recipe_id,
                "recipe_version_id": run.accepted_recipe_version_id,
                "draft_id": run.accepted_draft_id,
            },
        )

    async def _draft_for(self, option: StartingPointOption) -> ProfileDraftRow | None:
        """The draft this option becomes, if it needs one.

        Two ways an option needs a draft, and both end in ``create_manual``
        rather than a private path, because that is the method that runs the
        schema check, the clamp and the policy — the same four layers a
        hand-typed profile gets, and that is not negotiable for a document a
        language model had a hand in.

        The first is an option that **authored** a profile. The second is an
        option that points at a profile already in the library and suggests a
        different temperature from the one that profile brews at: the machine
        heats to what the document says, so taking that option without touching
        the profile would file a Recipe whose stated temperature is not the one it
        brews. See :meth:`_temperature_draft_for`.
        """
        if option.profile is None:
            return await self._temperature_draft_for(option)
        if self.drafts is None:
            raise Unprocessable(
                "This option carries a new profile, and drafting is not available",
                details={
                    "field": "option",
                    "message": (
                        "the draft service is not wired up on this connection; pick an option "
                        "that names an existing profile instead"
                    ),
                },
            )
        # Nothing is genuinely derived from here — the profile was authored,
        # not edited — so the draft is marked new and shown as a profile, not as a diff.
        # Its stored base is only the library's default one, because a draft needs a base.
        base_version_id = await ProfilesRepository(self.db).default_draft_base()
        try:
            draft: ProfileDraftRow = await self.drafts.create_manual(
                base_version_id=base_version_id,
                # `to_device()`, not `model_dump()`: it re-expands the `^_`
                # annotation keys and drops the `annotations` field itself, which
                # `Profile`'s own validator refuses as an input key.
                document=option.profile.to_device(),
                change_summary=option.profile_note or option.headline,
                notes=f"Proposed by the starting-point wizard ({option.option}).",
                is_new=True,
                new_profile_name=option.profile.label,
            )
        except TakenName as taken:
            # The wizard has no name field: the person's way out is another suggestion.
            raise Conflict(
                f"The suggested name {taken.label} is already a profile. Ask for another "
                "suggestion, or pick an option that uses a profile you already have."
            ) from None
        except PinnedCopyName as pinned:
            raise Conflict(
                f"The suggested name {pinned.label} belongs to a pinned copy. Ask for another "
                "suggestion, or pick an option that uses a profile you already have."
            ) from None
        return draft

    async def _temperature_draft_for(self, option: StartingPointOption) -> ProfileDraftRow | None:
        """The library profile this option picked, redrafted at its temperature.

        An option still suggests a temperature — the rule tier's advice about
        roast level is half of what this feature is for — and taking the option
        has to make that temperature true. A Recipe version records none, so the
        only place it can be true is the profile, and the only way to change a
        profile is a proposal somebody makes active. Nothing here reaches
        the machine: the person makes it active from the Profiles page exactly as
        they would a drafted profile of their own.

        Nothing is staged when the two already agree, which is the common case
        for an option that picked the profile *because* it brews at the right
        temperature. A profile that states none (the firmware's 0) counts as
        disagreeing: filing a Recipe that claims 94 °C against a document that
        names no temperature would be the same lie in a quieter form.

        **The words say what the draft carries, not what the option asked
        for.** The safety policy clamps the temperature into its own range, so
        an option at 98 °C under a policy capped at 95 stages a draft that
        brews at 95 — and a change summary reading "Brew at 98 °C" would be a
        sentence the document beside it contradicts. The clamp is applied here
        first, with the bounds the draft service is about to use, so the
        summary states 95 and says the option asked for 98. If the clamp lands
        exactly where the profile already brews there is nothing left to
        change, and nothing is staged: an empty draft is a chore, not a
        proposal.

        The base is the picked profile itself, so the diff the person approves
        is one line — which is the whole reason this is a draft of that profile
        rather than an authored document.
        """
        if option.profile_version_id is None:
            return None
        version = await ProfilesRepository(self.db).get_version(option.profile_version_id)
        if version is None or not version.profile:
            return None
        stated = profile_recipe(version.profile).temperature_c
        # A twentieth of a degree is not a change anybody asked for, and the
        # firmware would not brew it differently either.
        if stated is not None and _same_temperature(stated, option.temperature_c):
            return None
        if self.drafts is None:
            raise Unprocessable(
                "This option brews the profile you already have at a different temperature, "
                "and drafting is not available",
                details={
                    "field": "option",
                    "message": (
                        "the draft service is not wired up on this connection; pick an option "
                        "whose temperature matches the profile it names"
                    ),
                },
            )
        # Under the profile's own name: the label stored with the version may be an older name
        # of it, and a draft under another name than its base's profile's is a new profile.
        name = await ProfilesRepository(self.db).name_of(version)
        document = {**stored_document(version, name), "temperature": option.temperature_c}
        # The same `clamp` and the same bounds `create_manual` is about to
        # apply, so this is what the stored draft will brew at.
        clamped, _ = clamp(Profile.model_validate(document), await self.drafts.bounds())
        staged_at = profile_recipe(clamped.to_device()).temperature_c
        if staged_at is None or (stated is not None and _same_temperature(stated, staged_at)):
            return None

        was = "no temperature" if stated is None else f"{stated:g} °C"
        capped = (
            ""
            if _same_temperature(staged_at, option.temperature_c)
            else (
                f" The starting point asked for {option.temperature_c:g} °C and the profile "
                "safety policy capped it."
            )
        )
        return await self.drafts.create_manual(
            base_version_id=option.profile_version_id,
            document=document,
            change_summary=f"Brew at {staged_at:g} °C ({was} before).{capped}",
            notes=(
                f"Proposed by the starting-point wizard ({option.option}): the draft brews "
                f"at {staged_at:g} °C, and this profile is where that lives.{capped}"
            ),
        )

    async def _create_recipe(
        self,
        run: StartingPointRunRow,
        option: StartingPointOption,
        draft: ProfileDraftRow | None,
    ) -> tuple[RecipeRow, RecipeVersionRow]:
        """The Recipe and its version 1.

        The version points at the option's chosen profile when it named one, and
        at the **draft's** version when it authored one — the draft's document
        is what the Recipe means from now on, even though nobody has pushed it to
        the machine yet. `intent` carries the option's rationale, trimmed: it is
        the sentence the timeline shows against version 1 for ever, and "the
        wizard suggested it" would be a worse answer than the reasoning itself.
        """
        profile_version_id = option.profile_version_id
        if draft is not None:
            profile_version_id = draft.draft_version_id

        intent = _intent(run, option, draft)
        name = recipe_name(run.bean_name, run.grinder_name)
        try:
            stored = await self.recipes.create(
                RecipeWrite(
                    name=name,
                    bean_id=run.bean_id,
                    grinder_id=run.grinder_id,
                ),
                RecipeVersionWrite.carrying(
                    # What the person chose when they asked for the suggestion; none stated for a
                    # run made before drinks were recorded.
                    run.input.get("drink"),
                    drink_notes=str(run.input.get("drink_notes") or ""),
                    profile_version_id=profile_version_id,
                    grind_setting=option.grind_setting[:100],
                    grind_value=grind_value(
                        option.grind_setting, absolute=option.grind_is_absolute
                    ),
                    dose_g=option.dose_g,
                    target_yield_g=option.yield_g,
                    intent=intent,
                    origin="starting_point",
                ),
                from_a_draft=draft is not None,
            )
        except VersionRefused as refused:
            if refused.refused in ("yield_not_the_profiles", "dose_not_the_profiles"):
                # The route names the field at fault, as the other routes that write a version do.
                raise
            # The repository refuses from inside its transaction; this is the person's answer.
            raise Conflict(refused.message, code=refused.code) from None
        version_id = stored.current_version_id
        version = None if version_id is None else await self.recipes.get_version(version_id)
        if version is None:  # pragma: no cover - create() writes version 1
            raise RuntimeError(f"Recipe {stored.id} was created without a version")
        return stored, version

    # ── reading ──────────────────────────────────────────────────────

    async def get(self, run_id: int) -> StartingPointRunRow:
        run = await self.runs.get(run_id)
        if run is None:
            raise NotFound(f"No starting point {run_id}")
        return run

    async def _latest_running(
        self, bean_id: int, grinder_id: int | None
    ) -> StartingPointRunRow | None:
        for row in await self.runs.for_bean(bean_id, limit=5):
            if row.status == "running" and row.grinder_id == grinder_id:
                return row
        return None

    # ── events ───────────────────────────────────────────────────────

    def _publish(self, event: str, run_id: int, bean_id: int, *, status: str) -> None:
        """Best-effort fan-out. Observability must never fail what it observes."""
        if self.bus is None:
            return
        self.bus.publish(
            SseEvent(event=event, data={"run_id": run_id, "bean_id": bean_id, "status": status})
        )


def _require(row: StartingPointRunRow | None, run_id: int) -> StartingPointRunRow:
    if row is None:  # pragma: no cover - the insert above guarantees it
        raise RuntimeError(f"starting point {run_id} vanished between write and read")
    return row


def _usage(prompt_tokens: int | None, completion_tokens: int | None) -> dict[str, Any] | None:
    """``None`` when the provider reported nothing. See `llm/types.py::Usage`."""
    if prompt_tokens is None and completion_tokens is None:
        return None
    return {
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": (prompt_tokens or 0) + (completion_tokens or 0),
    }


def _same_temperature(left: float, right: float) -> bool:
    """Whether two brew temperatures are the same number, near enough.

    A twentieth of a degree apart is not a change anybody asked for, the
    firmware would not brew it differently, and comparing floats for equality
    after a clamp has touched them is how a draft that changes nothing gets
    staged.
    """
    return abs(left - right) < 0.05


def _intent(
    run: StartingPointRunRow, option: StartingPointOption, draft: ProfileDraftRow | None
) -> str:
    """Version 1's stated intent: the option's own reasoning, plus its links.

    The draft id is in here as text as well as in
    `starting_point_runs.accepted_draft_id`, because the Recipe page renders the
    intent and the person reading it needs to know a profile is waiting for
    approval. The column is what code reads; this sentence is what a human does.
    """
    parts = [f"Starting point ({option.option}): {option.rationale}".strip()]
    if draft is not None:
        parts.append(f"Profile draft #{draft.id} is waiting for approval.")
    parts.append(f"From starting-point run #{run.id}.")
    return " ".join(parts)[:500]


def _post_process(
    result: StartingPointResult, context: StartingPointContext
) -> StartingPointResult:
    """Everything the schema cannot check, in one place.

    Four filters, all the same shape and all a review's reasoning
    (`review/service.py::_cited`): a citation the run was not given is
    dropped and logged rather than failing the whole answer, because a
    fabricated citation is a small flaw in an otherwise useful suggestion and
    throwing three options away over it costs the user a call.

    The fourth is the one this feature adds: a `profile_version_id` naming a
    profile the model was not shown is **cleared**, not dropped-and-ignored. A
    Recipe version pointing at an arbitrary profile id would silently change which
    shots auto-assignment attaches to it, and the option is still perfectly
    usable without a profile — it just means "keep what is selected".
    """
    options: list[StartingPointOption] = []
    for option in result.options:
        profile_version_id = option.profile_version_id
        if profile_version_id is not None and profile_version_id not in context.profile_version_ids:
            log.warning(
                "starting_point_cited_unknown",
                kind="profile",
                bean_id=context.bean.bean_id,
                dropped=profile_version_id,
            )
            profile_version_id = None
        options.append(
            option.model_copy(
                update={
                    "profile_version_id": profile_version_id,
                    "rules_used": _cited(
                        option.rules_used, context.rule_keys, context.bean.bean_id, "rules"
                    ),
                    "excerpts_used": _cited(
                        option.excerpts_used,
                        context.excerpt_paths,
                        context.bean.bean_id,
                        "excerpts",
                    ),
                    "similar_recipe_version_ids": _cited(
                        option.similar_recipe_version_ids,
                        context.similar_version_ids,
                        context.bean.bean_id,
                        "similar_recipes",
                    ),
                }
            )
        )
    return result.model_copy(update={"options": options})


def _cited[T](claimed: list[T], allowed: frozenset[T], bean_id: int, kind: str) -> list[T]:
    """The citations that were really on offer, deduplicated, order preserved."""
    dropped = [item for item in claimed if item not in allowed]
    if dropped:
        log.warning(
            "starting_point_cited_unknown",
            kind=kind,
            bean_id=bean_id,
            dropped=sorted(str(item) for item in dropped),
        )
    return list(dict.fromkeys(item for item in claimed if item in allowed))
