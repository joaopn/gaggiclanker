"""`recipe_version_proposals` — a change that is waiting for the person.

A proposal is the agent's half of the loop this archive is built around: one
change, with a falsifiable prediction, argued in a conversation and **changing
nothing** until somebody presses Accept. Every method here exists to keep four
properties true.

* **A proposal is not a version.** It names the version it was made against and
  carries the recipe fields it would move, as a patch in exactly the shape
  :meth:`~gaggiclanker.db.repos.recipes.RecipesRepository.add_version` takes. The
  version appears when :meth:`RecipeProposalsRepository.accept` runs, and until
  then the next shot is filed under the recipe that is actually in the hopper.

* **One waiting proposal per Recipe.** A partial unique index says so and
  :meth:`create` refuses before it, so the agent gets a sentence it can read
  rather than a constraint failure. Two proposals waiting at once would be the
  agent talking past the person instead of to them.

* **A proposal stops waiting when the Recipe moves on.** Any version appended to a
  Recipe — by the form, a pushed draft, an accepted suggestion — or a revert
  to another version retires whatever was waiting, in the same transaction
  (:meth:`~gaggiclanker.db.repos.recipes.RecipesRepository._insert_version`). A
  proposal argued against a recipe nobody is brewing any more is not a question
  the person can answer: Accept could only refuse it, and until somebody
  declined it the agent could propose nothing else.

* **Whatever `create` accepted, `accept` can apply.** Every reference a proposal
  names is checked when it is made, not when it is pressed, because a person's
  press must never be the thing that discovers a dangling id.

  **Accept is one transaction.** The proposal is still waiting, the Recipe has not
  moved on, the current version's prediction has been graded (or the agent's
  proposed grade for it is waiting, and is recorded first), the version is
  appended and the proposal is marked accepted — all in the one transaction, or
  a second browser tab accepting the same proposal creates two versions from
  it. That is why the append is
  :meth:`~gaggiclanker.db.repos.recipes.RecipesRepository.append_version` rather than
  ``add_version``: this connection's ``transaction()`` refuses to nest.

**Going back is a card too.** A `rollback` proposal names an earlier version of the Recipe
instead of a patch. Accepting it writes no version: it does exactly what the person's "Go back"
does (:meth:`~gaggiclanker.drafts.board.BoardService.revert_in_transaction`, handed in by the
route because it lives above this repository), in this transaction, and the reason becomes the
revert's note.

**Nothing here is reachable from a tool.** Accept and decline are routes a
person presses. There is no propose-class tool that calls them, no timer, no
background task, and ``tests/tools/test_no_proposal_is_accepted_by_a_tool.py``
walks the registry and the tool package's own bytecode to keep it that way.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated, Any, Literal

import structlog
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationError,
    field_validator,
    model_validator,
)

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.base import utc_now
from gaggiclanker.db.repos.outcome_proposals import OutcomeProposalRow, OutcomeProposalsRepository
from gaggiclanker.db.repos.pins import PinsRepository
from gaggiclanker.db.repos.profile_board import BoardRow, ProfileBoardRepository
from gaggiclanker.db.repos.profile_drafts import ProfileDraftsRepository
from gaggiclanker.db.repos.profiles import version_name_sql
from gaggiclanker.db.repos.recipes import (
    RECIPE_FIELDS,
    TEXT_MAX,
    RecipesRepository,
    RecipeVersionPatch,
    RecipeVersionRow,
    RollbackWrite,
    VersionRefused,
    VersionWriteResult,
)
from gaggiclanker.db.repos.version_names import NextNames, label_sql, next_names
from gaggiclanker.db.repository import Repository

log = structlog.get_logger(__name__)

__all__ = [
    "DRINK_MAJOR_REASON",
    "PROPOSAL_STATUSES",
    "ROLLBACK_REASON_MIN",
    "ProposalKind",
    "ProposalRefusal",
    "ProposalStatus",
    "ProposalWrite",
    "ProposalWriteResult",
    "PutProfile",
    "RecipeProposalRow",
    "RecipeProposalsRepository",
    "Revert",
    "RollbackActivates",
    "RollbackPatch",
    "change_groups",
    "changed_names",
]

#: What a proposal can be. `stale` is not something a person chooses: it is what
#: a proposal becomes when Accept finds the Recipe somewhere else than where the
#: proposal was made.
type ProposalStatus = Literal["proposed", "accepted", "declined", "stale"]

PROPOSAL_STATUSES: tuple[str, ...] = ("proposed", "accepted", "declined", "stale")

#: What a proposal is. A **change** moves one thing on a Recipe that has a recipe,
#: and owes a prediction. A **design** is the whole first recipe of a Recipe being
#: designed — a profile draft of its own plus grind, dose and yield — and owes
#: none, because a version 1 is a baseline and not a change to anything. A
#: **rollback** goes back to an earlier version of the Recipe: it writes no version,
#: predicts nothing (the version it goes back to has its own record) and owes a
#: reason, which becomes the revert's note. Checked here rather than by a CHECK on
#: the column: see `recipe_version_proposals.kind` in `db/schema.sql`.
type ProposalKind = Literal["change", "design", "rollback"]

#: The kinds whose accept leaves the current version behind, so its open outcome stops them
#: (:meth:`RecipeProposalsRepository.outcome_blocks`) and a waiting grade of it is recorded by
#: the accept (:meth:`RecipeProposalsRepository.records_a_grade`).
_LEAVES_THE_VERSION: frozenset[str] = frozenset({"change", "rollback"})


def _skips_the_grade(proposal: RecipeProposalRow, base: RecipeVersionRow, *, waiting: bool) -> bool:
    """The rule behind :meth:`RecipeProposalsRepository.skips_a_grade`, on values already read."""
    return (
        proposal.skip_grading is not None
        and proposal.kind in _LEAVES_THE_VERSION
        and base.outcome_state == "open"
        and not waiting
    )


#: How long a rollback's reason must be, at least: it is the revert's note, the line the
#: conversation of the version gone back to reads, so it has to say why.
ROLLBACK_REASON_MIN = 20


class RollbackPatch(BaseModel):
    """What a rollback card stores in `patch_json`: the version it goes back to, and nothing
    else. Validated on the way in and on the way out, like a change's patch."""

    model_config = ConfigDict(extra="forbid")

    to_version_id: int


#: What counts as **one change**, by the group a recipe field belongs to. The
#: grind's text and its number are one change because they are one movement of
#: one dial written down twice: refusing "22" plus 22 as two changes would be
#: refusing the only honest way to record a grind.
_CHANGE_GROUPS: dict[str, str] = {
    "profile_version_id": "the profile",
    "grind_setting": "the grind",
    "grind_value": "the grind",
    "dose_g": "the dose",
    "target_yield_g": "the target yield",
}


#: Why a change of drink suggests a major version, when the agent gave no reason of its own.
DRINK_MAJOR_REASON = "the drink changes"

#: What a patch's drink fields are called beside the groups above. They are not groups: "one
#: change at a time" is about dialling in the shot, and a drink change comes with the numbers it
#: needs (a shorter yield for milk) on one card, so it is named but never counted.
_NAMED_ALSO: dict[str, str] = {
    "drink": "the drink",
    "drink_notes": "the drink notes",
}


def changed_names(patch: RecipeVersionPatch) -> list[str]:
    """Everything this patch moves, named as a person would: the groups, then the drink fields."""
    return [
        *change_groups(patch),
        *(name for field, name in _NAMED_ALSO.items() if field in patch.model_fields_set),
    ]


def change_groups(patch: RecipeVersionPatch) -> list[str]:
    """Which things this patch moves that count as a change each, named as a person would.

    Sorted, so the same patch always reads the same way — a refusal that lists
    "the dose and the grind" one time and "the grind and the dose" the next is
    a refusal a model reads as two different rules. The drink and its notes are not among them
    (:func:`changed_names` names them).
    """
    return sorted(
        {
            _CHANGE_GROUPS[field]
            for field in RECIPE_FIELDS
            if field in patch.model_fields_set and field in _CHANGE_GROUPS
        }
    )


def recipe_patch(patch: RecipeVersionPatch) -> dict[str, Any]:
    """The recipe half of a patch, as the columns that were actually sent.

    Everything else on :class:`RecipeVersionPatch` — the intent, the prediction,
    the origin — belongs to the *version* and is supplied by :meth:`accept` from
    the proposal's own columns. Storing them twice is how the two come to
    disagree.
    """
    sent = patch.model_dump(mode="json", exclude_unset=True)
    return {field: sent[field] for field in RECIPE_FIELDS if field in sent}


class ProposalWrite(BaseModel):
    """What :meth:`RecipeProposalsRepository.create` stores.

    ``compares_to_version_id`` follows :class:`RecipeVersionPatch`: **omitted** it
    is the base version — the one this change is a change to, which is what
    "less bitter than now" means — and sent as **null** it is nothing, and the
    prediction is then graded on the numbers the new version itself states.
    ``model_fields_set`` is what tells the two apart.
    """

    model_config = ConfigDict(extra="forbid")

    #: The conversation this was argued in, when there was one. Nullable because
    #: a proposal outlives its chat, and because a tool call arriving over the
    #: stdio server may have no thread to name. When one *is* named it has to be
    #: a conversation of this Recipe: :meth:`RecipeProposalsRepository.create` refuses
    #: anything else rather than recording a change as having been argued
    #: somewhere it was not.
    thread_id: int | None = None
    #: The change, as recipe fields only. Validated here and again on the way
    #: back out of the database. Empty on a rollback, which changes no field.
    patch: RecipeVersionPatch = Field(default_factory=RecipeVersionPatch)
    #: The version a rollback goes back to. Required on a rollback, refused on anything else.
    rollback: RollbackPatch | None = None
    #: What the agent is trying, which becomes the version's "What are you
    #: trying?" when the proposal is accepted.
    reason: str = Field(min_length=1, max_length=500)
    #: Required and non-empty after stripping on a **change**: a change with no
    #: prediction is the thing this table exists to make impossible, and a row
    #: of three spaces would be one. How *good* a prediction has to be — long
    #: enough to name a direction, a size and a measure — is the tool's rule,
    #: because the tool is where a model reads the refusal and tries again.
    #: Refused on a **design**, which is a baseline and predicts nothing.
    prediction: Annotated[str, StringConstraints(strip_whitespace=True, max_length=TEXT_MAX)] = ""
    compares_to_version_id: int | None = None
    #: Why two or more things have to move together. Empty for the ordinary
    #: one-change proposal.
    combined_reason: str = Field(default="", max_length=500)
    #: A change to a recipe, or a Recipe's whole first recipe. See
    #: :data:`ProposalKind`.
    kind: ProposalKind = "change"
    #: The profile draft an initial recipe carries — required on a design,
    #: which always brings a profile of its own, and refused on a change.
    draft_id: int | None = None
    #: The agent thinks this is a major version — a functional change to what
    #: the profile does — and why. A suggestion the card shows beside its
    #: "Major change" box, never a decision: the person's Accept says which.
    suggest_major: bool = False
    major_reason: str = Field(default="", max_length=500)
    #: The person's own words telling the agent to make this change without grading the version
    #: it leaves. Blank counts as absent. Stored only when it actually lifted the block (see
    #: :meth:`RecipeProposalsRepository.create`); meaningful on the kinds that leave a version.
    skip_grading: str | None = Field(default=None, max_length=500)

    @field_validator("skip_grading")
    @classmethod
    def _blank_is_absent(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None

    @model_validator(mode="after")
    def _kind_decides_what_is_owed(self) -> ProposalWrite:
        """A change owes a prediction; a design owes a draft and predicts nothing.

        Stated on the model so both halves hold for every caller, not only the
        tool that happens to build the row today. A rollback owes its target and a reason
        long enough to be the revert's note, and carries nothing else.
        """
        if self.kind == "rollback":
            if self.rollback is None:
                raise ValueError("going back names the version it goes back to")
            if len(self.reason.strip()) < ROLLBACK_REASON_MIN:
                raise ValueError(
                    f"going back needs a reason of at least {ROLLBACK_REASON_MIN} characters"
                )
            if (
                self.patch.model_fields_set
                or self.prediction
                or self.combined_reason
                or "compares_to_version_id" in self.model_fields_set
                or self.draft_id is not None
                or self.suggest_major
                or self.major_reason
            ):
                raise ValueError("going back writes no version, so it carries nothing but a reason")
            return self
        if self.rollback is not None:
            raise ValueError("only going back names a version to go back to")
        if self.kind == "change":
            if not self.prediction:
                raise ValueError("a proposed change needs a prediction")
            if self.draft_id is not None:
                raise ValueError("a proposed change carries no draft")
            return self
        if self.draft_id is None:
            raise ValueError("an initial recipe carries its profile draft")
        if self.prediction or self.combined_reason or self.compares_to_version_id is not None:
            raise ValueError("an initial recipe is a baseline and predicts nothing")
        if self.suggest_major or self.major_reason:
            raise ValueError("an initial recipe fills version 1 and is no major of anything")
        return self


class RecipeProposalRow(BaseModel):
    """One proposal, with the numbers a reader needs joined in."""

    model_config = ConfigDict(extra="forbid")

    id: int
    recipe_id: int
    #: `change` for the ordinary one-change proposal, `design` for the initial
    #: recipe of a Recipe being designed, `rollback` for going back to an earlier version.
    kind: ProposalKind = "change"
    #: The profile draft an initial recipe carries. Empty on a change.
    draft_id: int | None = None
    thread_id: int | None = None
    base_version_id: int
    base_version_label: str | None = None
    #: Re-validated on the way out by the same model that validated it on the
    #: way in. ``None`` when the stored JSON cannot be read as a patch — which
    #: nothing this application does can produce, and a hand-edited row can.
    #: Deliberately not an exception: this row is read by `GET /api/recipes/{id}`,
    #: and one damaged proposal must not be a Recipe page that will not load. What
    #: it costs instead is the change: a proposal nobody can read is shown as
    #: one, refused by Accept, and still declinable.
    patch: RecipeVersionPatch | None = Field(default=None, validation_alias="patch_json")
    #: A rollback's stored target, read from the same column (a rollback has no patch). ``None``
    #: on every other kind, and on a rollback whose stored JSON cannot be read, which is then
    #: served as unreadable exactly as a damaged change is.
    rollback: RollbackPatch | None = Field(default=None, validation_alias="rollback_json")
    reason: str = ""
    prediction: str = ""
    compares_to_version_id: int | None = None
    compares_to_version_label: str | None = None
    combined_reason: str = ""
    #: The agent's suggestion that this is a major version, and its reason.
    suggest_major: bool = False
    major_reason: str = ""
    #: The person's words telling the agent to leave the base version ungraded; ``None`` on a
    #: card that needed no such word.
    skip_grading: str | None = None
    status: ProposalStatus = "proposed"
    decline_note: str = ""
    resulting_version_id: int | None = None
    resulting_version_label: str | None = None
    created_at: str
    decided_at: str | None = None
    #: Whether the version this was proposed against is still the Recipe's current
    #: one. Computed in SQL rather than stored, because it is a fact about
    #: *now*: a proposal made this morning is stale the moment somebody records
    #: a version by hand, without anything about the proposal changing.
    base_is_current: bool = True

    @model_validator(mode="before")
    @classmethod
    def _rollback_reads_its_own_model(cls, data: Any) -> Any:
        """A rollback's `patch_json` is a :class:`RollbackPatch`, never a recipe patch."""
        if isinstance(data, dict) and data.get("kind") == "rollback" and "patch_json" in data:
            data = dict(data)
            data["rollback_json"] = data.pop("patch_json")
        return data

    @field_validator("rollback", mode="before")
    @classmethod
    def _decode_rollback(cls, value: Any) -> Any:
        """The stored JSON, back as the version to go back to; ``None`` and a log line when it
        cannot be read (see :meth:`_decode_patch`)."""
        if not isinstance(value, str):
            return value
        try:
            return RollbackPatch.model_validate_json(value)
        except ValidationError:
            log.warning("recipe_proposal_patch_unreadable", reason="not a rollback")
            return None

    @field_validator("patch", mode="before")
    @classmethod
    def _decode_patch(cls, value: Any) -> Any:
        """The stored JSON, back as the patch model `add_version` takes.

        Anything it cannot read becomes ``None`` and a log line, rather than a
        validation error on whatever route happened to read the row. The log
        line is the point: this cannot happen by itself, so if it ever does,
        somebody wants to know which proposal and when.
        """
        if not isinstance(value, str):
            return value
        try:
            decoded = json.loads(value)
        except ValueError:
            log.warning("recipe_proposal_patch_unreadable", reason="not json")
            return None
        if not isinstance(decoded, dict):
            log.warning("recipe_proposal_patch_unreadable", reason="not an object")
            return None
        try:
            return RecipeVersionPatch.model_validate(decoded)
        except ValidationError:
            log.warning("recipe_proposal_patch_unreadable", reason="not a recipe patch")
            return None

    @property
    def readable(self) -> bool:
        """Whether the change itself survived the round trip through the row."""
        if self.kind == "rollback":
            return self.rollback is not None
        return self.patch is not None

    @property
    def to_version_id(self) -> int | None:
        """The version a rollback goes back to; ``None`` on any other kind or an unreadable one."""
        return None if self.rollback is None else self.rollback.to_version_id

    @property
    def changed(self) -> list[str]:
        """Which things this proposal moves, for a refusal or a summary line."""
        return [] if self.patch is None else changed_names(self.patch)


#: Why a guarded write to a proposal was refused. A slug, like the version
#: writes next door: the repository has no opinion about HTTP statuses and the
#: route that does is the one place the mapping is written down.
type ProposalRefusal = Literal[
    "no_recipe",
    "no_current_version",
    "no_proposal",
    "not_waiting",
    "already_waiting",
    "outcome_open",
    "grade_unrecordable",
    "bad_compare",
    "bad_profile",
    "bad_thread",
    "unreadable",
    "stale",
    "designing",
    "not_designing",
    "bad_draft",
    "draft_closed",
    "design_has_versions",
    "design_has_shots",
    "profile_is_a_pin",
    "bad_target",
    "target_is_current",
    "yield_not_the_profiles",
    "dose_not_the_profiles",
]


class _Undone(Exception):
    """A refusal found after the accept had written something: raised so the transaction is
    rolled back, and answered as the refusal it carries."""

    def __init__(self, refused: ProposalRefusal) -> None:
        super().__init__(refused)
        self.refused: ProposalRefusal = refused


@dataclass(frozen=True, slots=True)
class ProposalWriteResult:
    """A guarded write: the proposal it produced, or why there is none.

    Not an exception, for the reason the version writes give: every refusal here
    is an ordinary answer — something is already waiting, the last prediction
    has not been graded — and two callers turn them into two different things,
    an HTTP status for the person and a sentence for the model.

    ``version`` is filled only by :meth:`RecipeProposalsRepository.accept`, and it
    is the version that accepting created, or for a rollback the version the Recipe went back to.
    """

    proposal: RecipeProposalRow | None = None
    refused: ProposalRefusal | None = None
    version: RecipeVersionRow | None = None
    #: The proposal that was already waiting, when ``refused`` is
    #: ``already_waiting``. The refusal describes it, so the agent talks about
    #: the one on screen instead of stacking another beside it.
    waiting: RecipeProposalRow | None = None
    #: The agent's grade this accept recorded on the base version, as it was
    #: before it was marked: set only when the press carried one.
    graded: OutcomeProposalRow | None = None
    #: The profile row a first recipe's accept put on the list, in the same transaction.
    profile_row: BoardRow | None = None
    #: The draft the accept settled (the proposal's own, never a row's pending one), when it did.
    profile_draft_id: int | None = None
    #: What a stop refusal says, in the one sentence the person and the agent both read.
    sentence: str | None = None


@dataclass(frozen=True, slots=True)
class RollbackActivates:
    """The profile version accepting a rollback also makes active: the profile's name, the
    version, and the name it goes by (the Recipe version that brews it)."""

    profile_name: str
    profile_version_id: int
    version_label: str


type PutProfile = Callable[[int], Awaitable[BoardRow | None]]
"""Settles a draft on the profile list inside the transaction already open: the draft id in, the
profile row it is on out (``None`` when it is on no live profile)."""

type Revert = Callable[[RollbackWrite, int], Awaitable[VersionWriteResult]]
"""Goes back inside the transaction already open, as the person's "Go back" does (the Recipe's
pointer, its revert row, its profile's active version): the revert and the id of the card being
accepted (which it must not stale) in, the version the Recipe is now on out. A refusal to make
the profile version active raises."""


_SELECT = f"""
    SELECT p.*,
           {label_sql("base")} AS base_version_label,
           {label_sql("cmp")} AS compares_to_version_label,
           {label_sql("res")} AS resulting_version_label,
           (SELECT cs.current_version_id = p.base_version_id
              FROM recipes cs WHERE cs.id = p.recipe_id) AS base_is_current
    FROM recipe_version_proposals p
    LEFT JOIN recipe_versions base ON base.id = p.base_version_id
    LEFT JOIN recipe_versions cmp ON cmp.id = p.compares_to_version_id
    LEFT JOIN recipe_versions res ON res.id = p.resulting_version_id
"""  # noqa: S608 - the only interpolation is the version label expression, a constant


class RecipeProposalsRepository(Repository):
    """Reads and writes the changes an agent has proposed for a Recipe."""

    def __init__(self, db: Database) -> None:
        super().__init__(db)
        #: The versions half. Held rather than constructed per call so that
        #: :meth:`accept` can append a version inside its own transaction.
        self.recipes = RecipesRepository(db)
        #: The grades the agent proposed. A waiting one for the current version
        #: is what lets the next change be proposed, and accepting that change
        #: records it.
        self.outcomes = OutcomeProposalsRepository(db)
        #: The drafts an initial recipe carries, retired with it — a status
        #: write, in the caller's transaction, and never through the draft
        #: service that holds the machine.
        self.drafts = ProfileDraftsRepository(db)

    # ── reading ──────────────────────────────────────────────────────

    async def get(self, recipe_id: int, proposal_id: int) -> RecipeProposalRow | None:
        row = await self.db.fetch_one(
            f"{_SELECT} WHERE p.id = ? AND p.recipe_id = ?", (proposal_id, recipe_id)
        )
        return self.to_model(RecipeProposalRow, row)

    async def waiting(self, recipe_id: int) -> RecipeProposalRow | None:
        """The one proposal this Recipe has waiting, if it has one."""
        row = await self.db.fetch_one(
            f"{_SELECT} WHERE p.recipe_id = ? AND p.status = 'proposed'", (recipe_id,)
        )
        return self.to_model(RecipeProposalRow, row)

    async def last_decided(self, recipe_id: int) -> RecipeProposalRow | None:
        """The most recent proposal somebody has already answered.

        What a new conversation is told when nothing is waiting: a declined
        proposal is information about what the person wants, and an accepted one
        is the change the conversation is now living with.
        """
        row = await self.db.fetch_one(
            f"{_SELECT} WHERE p.recipe_id = ? AND p.status != 'proposed' "
            "ORDER BY p.decided_at DESC, p.id DESC LIMIT 1",
            (recipe_id,),
        )
        return self.to_model(RecipeProposalRow, row)

    async def for_recipe(self, recipe_id: int, *, limit: int = 100) -> list[RecipeProposalRow]:
        """Every proposal this Recipe has had, newest first."""
        rows = await self.db.fetch_all(
            f"{_SELECT} WHERE p.recipe_id = ? ORDER BY p.id DESC LIMIT ?", (recipe_id, limit)
        )
        return self.to_models(RecipeProposalRow, rows)

    async def accepted_threads(self, recipe_id: int) -> dict[int, int]:
        """Which conversation each accepted proposal's version came out of.

        Keyed by version id, so the experiment log can offer a way back into the
        room the change was argued in. A proposal whose chat has been deleted
        has no thread and is simply absent.
        """
        rows = await self.db.fetch_all(
            """
            SELECT resulting_version_id AS version_id, thread_id
              FROM recipe_version_proposals
             WHERE recipe_id = ? AND status = 'accepted'
               AND resulting_version_id IS NOT NULL AND thread_id IS NOT NULL
             ORDER BY id
            """,
            (recipe_id,),
        )
        return {int(row["version_id"]): int(row["thread_id"]) for row in rows}

    async def design_profile_versions(self, recipe_id: int) -> set[int]:
        """The profile versions this Recipe's initial recipes have drafted, in any state.

        The profiles a design conversation reads back when it revises its own card
        (the ones it proposed, whatever became of them).
        """
        rows = await self.db.fetch_all(
            """
            SELECT d.draft_version_id AS version_id
              FROM recipe_version_proposals p
              JOIN profile_drafts d ON d.id = p.draft_id
             WHERE p.recipe_id = :recipe_id AND p.kind = 'design' AND d.draft_version_id IS NOT NULL
            """,
            {"recipe_id": recipe_id},
        )
        return {int(row["version_id"]) for row in rows}

    async def preview(self, proposal: RecipeProposalRow) -> RecipeVersionRow | None:
        """The version this proposal would create, as a row nobody stored.

        Built so the same :func:`~gaggiclanker.db.repos.recipes.version_changes`
        that renders a version's diff in the log can render a proposal's — one
        renderer, so "Dose 18 g → 18.5 g" reads identically before and after the
        person presses Accept.

        The brew temperature rides along with the profile, exactly as it does on
        a real version: when the patch names a different version of the profile, that
        version's own temperature is read, because a proposal that moves the
        temperature must say so on the card.

        Built on :meth:`diff_base`, not on the stored row. A first recipe is
        previewed on the empty version 1 whatever fills it now: once somebody
        has filled it another way, a field the card left unset (a relative
        grind has no dial number) would otherwise inherit that recipe's value
        and the card would show a number the agent never proposed.
        """
        base = await self.diff_base(proposal)
        if base is None:  # pragma: no cover - the column is NOT NULL with a reference
            return None
        if proposal.patch is None:
            # Nothing to preview: the stored change cannot be read. The caller
            # renders no diff and says so in words, which is the honest answer
            # and not the same as "it changes nothing".
            return None
        update: dict[str, Any] = {
            field: getattr(proposal.patch, field)
            for field in RECIPE_FIELDS
            if field in proposal.patch.model_fields_set
        }
        if proposal.kind == "design":
            # Version 1 as accepting would fill it: the recipe, and the reason
            # as its intent. The version's own row id and number, because
            # that is the row the fill writes.
            update |= {"intent": proposal.reason, "origin": "chat"}
        if proposal.kind == "design" and proposal.draft_id is not None:
            # The profile as approved: a rename on Accept stored a new version of it, and the
            # card must name that one, not the name the agent proposed.
            draft = await self.drafts.get(proposal.draft_id)
            if draft is not None and draft.draft_version_id is not None:
                update["profile_version_id"] = draft.draft_version_id
        candidate = base.model_copy(update=update)
        if candidate.profile_version_id != base.profile_version_id:
            candidate = candidate.model_copy(update=await self._profile_facts(candidate))
        return candidate

    async def diff_base(self, proposal: RecipeProposalRow) -> RecipeVersionRow | None:
        """What a proposal's card is drawn against: the other side of its diff.

        For a change it is the version the change was made to, which stays as
        it was when the change is accepted: accepting appends a new version.

        For a first recipe it is version 1 **with no recipe**, whatever the
        card's status. While the card waits, version 1 is exactly that, so
        nothing changes there. Accepting fills version 1 in place with the
        card's own recipe, and diffing against the stored row from then on
        would compare the recipe with itself: the card would lose everything it
        said the moment the person agreed to it. The empty recipe is what the
        card was a change to, before and after.
        """
        base = await self.recipes.get_version(proposal.base_version_id)
        if base is None or proposal.kind != "design":
            return base
        return base.model_copy(
            update={
                **dict.fromkeys(RECIPE_FIELDS),
                "profile_label": None,
                "profile_temperature_c": None,
            }
        )

    async def _profile_facts(self, version: RecipeVersionRow) -> dict[str, Any]:
        """A profile's label and stated brew temperature, read as a version reads them.

        The same expression `_VERSION_SELECT` uses, because the rule for "the
        firmware's 0 means not set" belongs in one place and this is a second
        caller of it, not a second rule.
        """
        if version.profile_version_id is None:
            return {"profile_label": None, "profile_temperature_c": None}
        row = await self.db.fetch_one(
            f"""
            SELECT {version_name_sql("pv")} AS label,
                   CASE WHEN json_type(json, '$.temperature') IN ('integer', 'real')
                         AND json_extract(json, '$.temperature') > 0
                        THEN json_extract(json, '$.temperature') END AS temperature_c
              FROM profile_versions pv WHERE id = ?
            """,  # noqa: S608 - the one interpolation is a constant SQL expression
            (version.profile_version_id,),
        )
        if row is None:
            return {"profile_label": None, "profile_temperature_c": None}
        return {"profile_label": row["label"], "profile_temperature_c": row["temperature_c"]}

    async def records_a_grade(self, proposal: RecipeProposalRow) -> bool:
        """Whether accepting this change would record the agent's waiting grade.

        Only while the base version's outcome is still open: the card's line and
        the accept itself both ask this, so the promise and the write agree.
        """
        base = await self.recipes.get_version(proposal.base_version_id)
        return (
            proposal.kind in _LEAVES_THE_VERSION
            and base is not None
            and base.outcome_state == "open"
            and await self.outcomes.waiting_for_version(base.id) is not None
        )

    async def skips_a_grade(self, proposal: RecipeProposalRow) -> bool:
        """Whether accepting this card goes on past an ungraded base version at the person's word.

        The twin of :meth:`records_a_grade`, for the case with no waiting grade: the card carries
        ``skip_grading``, leaves the version, and the base version's outcome is still open with
        nothing proposed for it. The card's line and the accept itself both ask this rule.
        """
        base = await self.recipes.get_version(proposal.base_version_id)
        return base is not None and _skips_the_grade(
            proposal,
            base,
            waiting=await self.outcomes.waiting_for_version(base.id) is not None,
        )

    async def rollback_activates(self, proposal: RecipeProposalRow) -> RollbackActivates | None:
        """What accepting this rollback would also make active on the profile list, when it would
        (the version it goes back to brews another version of the Recipe's profile than the
        active one); ``None`` when nothing there moves."""
        target = await self.rollback_target(proposal)
        if target is None or target.profile_version_id is None:
            return None
        row = await ProfileBoardRepository(self.db).moved_by_revert(
            proposal.recipe_id, target.profile_version_id
        )
        if row is None:
            return None
        return RollbackActivates(
            profile_name=row.label,
            profile_version_id=target.profile_version_id,
            version_label=target.version_label,
        )

    async def rollback_target(self, proposal: RecipeProposalRow) -> RecipeVersionRow | None:
        """The version a rollback goes back to, when it is one of its Recipe's; ``None`` on any
        other kind and on an unreadable one."""
        if proposal.to_version_id is None:
            return None
        return await self.recipes.version_of_recipe(proposal.recipe_id, proposal.to_version_id)

    async def outcome_blocks(self, current: RecipeVersionRow) -> bool:
        """Whether the current version's open outcome stops a new change.

        The one statement of the rule, read by this repository's create and by
        the chat's profile drafts alike (a pushed draft that records a version
        obeys it too, and its check lives in the tool, not under `drafts/`): the
        version has a prediction nobody has graded **and** the agent has not
        proposed how it went. A waiting proposed grade unlocks the next change,
        because the person's Accept on that change records the grade first.
        """
        return (
            current.outcome_state == "open"
            and await self.outcomes.waiting_for_version(current.id) is None
        )

    async def next_names(self, recipe_id: int) -> NextNames:
        """What accepting would name the version, as a minor and as a major."""
        return await next_names(self.db, recipe_id)

    # ── writing ──────────────────────────────────────────────────────

    async def create(self, recipe_id: int, spec: ProposalWrite) -> ProposalWriteResult:
        """Record a change the person has not agreed to yet.

        Every guard is about state another request can change or a reference
        another request can invalidate, so all of them read inside the
        transaction that writes: the Recipe has a current version to propose
        against, that version's prediction is not still open, nothing is already
        waiting, the comparison and the profile are real, and the conversation
        named is one of this Recipe's.

        The open-outcome guard is the rule that keeps the loop honest. While
        nobody has said how the last prediction turned out, a new proposal would
        bury the experiment that is still running under the next one — so the
        agent grades what is there, or asks for another shot on the same recipe.

        **Every reference is checked here rather than left to a foreign key**,
        and the reason is Accept. A proposal stored naming a profile version
        that does not exist would pass every check the person's press makes and
        then fail on the insert, as a 500 with a rolled-back transaction and a
        proposal still waiting — a change nobody could accept and nobody could
        get past without declining it. Whatever `create` accepted, `accept`
        must be able to apply.

        **The kind splits on whether the Recipe is being designed.** A Recipe being
        designed has no recipe to change, so a change is refused there
        (`designing`) and an initial recipe is refused anywhere else
        (`not_designing`), whichever path asked. An initial recipe owes no
        prediction and is not held up by an open outcome — version 1 has none
        — and a newer one **replaces** the one waiting: the design conversation
        revises its answer, and the last card is the one that counts. The one
        it replaces goes `stale` and its draft is discarded, in this
        transaction, before the new row is inserted, so the one-waiting index
        holds. That is the only place `stale` comes from a newer proposal
        rather than a new version.
        """
        now = utc_now()
        async with self.db.transaction():
            current = await self.recipes.current_version(recipe_id)
            if current is None:
                return ProposalWriteResult(refused="no_current_version")
            designing = bool(
                await self.db.fetch_value(
                    "SELECT designing FROM recipes WHERE id = ?", (recipe_id,)
                )
            )
            if designing != (spec.kind == "design"):
                return ProposalWriteResult(refused="designing" if designing else "not_designing")
            existing = await self.waiting(recipe_id)
            replaced = existing if existing is not None and existing.kind == "design" else None
            if existing is not None and replaced is None:
                return ProposalWriteResult(refused="already_waiting", waiting=existing)
            skip_grading: str | None = None
            if spec.kind in _LEAVES_THE_VERSION and await self.outcome_blocks(current):
                # Open, and nobody has even proposed how it went. A grade the
                # agent has proposed and the person has not answered unlocks
                # the next change, because accepting that change records it.
                if spec.skip_grading is None:
                    return ProposalWriteResult(refused="outcome_open")
                # The person's word lifts it, and is stored only now, when it was needed.
                skip_grading = spec.skip_grading
            compares_to = (
                spec.compares_to_version_id
                if "compares_to_version_id" in spec.model_fields_set
                else (current.id if spec.kind == "change" else None)
            )
            if compares_to is not None:
                # Every existing version is older than the one this proposal
                # would create, so "a version of this Recipe" is the whole rule
                # here — the same reason `POST /versions` checks only that half.
                if await self.recipes.version_of_recipe(recipe_id, compares_to) is None:
                    return ProposalWriteResult(refused="bad_compare")
            if spec.rollback is not None:
                # What the revert itself refuses, refused here: a version of another Recipe
                # (or none), and the version the Recipe is already on.
                target = await self.recipes.version_of_recipe(
                    recipe_id, spec.rollback.to_version_id
                )
                if target is None:
                    return ProposalWriteResult(refused="bad_target")
                if target.id == current.id:
                    return ProposalWriteResult(refused="target_is_current")
            profile_id = spec.patch.profile_version_id
            if "profile_version_id" in spec.patch.model_fields_set and profile_id is not None:
                known = await self.db.fetch_value(
                    "SELECT 1 FROM profile_versions WHERE id = ?", (profile_id,)
                )
                if known is None:
                    return ProposalWriteResult(refused="bad_profile")
                # Create refuses whatever accept could not apply, and accepting would write a
                # Recipe version naming the copy of a pin, which no version may.
                if await PinsRepository(self.db).is_copy(profile_id):
                    return ProposalWriteResult(refused="profile_is_a_pin")
            if spec.thread_id is not None:
                # A conversation of **this Recipe**, not merely one that exists.
                # This column is the record of where a change was argued, and a
                # proposal pointing at somebody else's room would send a reader
                # to a transcript that says nothing about it.
                mine = await self.db.fetch_value(
                    "SELECT 1 FROM chat_threads WHERE id = ? AND recipe_id = ?",
                    (spec.thread_id, recipe_id),
                )
                if mine is None:
                    return ProposalWriteResult(refused="bad_thread")
            suggest_major, major_reason = spec.suggest_major, spec.major_reason
            if (
                spec.kind == "change"
                and "drink" in spec.patch.model_fields_set
                and spec.patch.drink != current.drink
            ):
                # A different drink is a different cup for the shot to do its job in: a major by
                # default. The agent's own suggestion and reason are kept when it made one.
                suggest_major = True
                major_reason = spec.major_reason if spec.suggest_major else DRINK_MAJOR_REASON
            if spec.draft_id is not None:
                # The draft is the profile the recipe names: the same version,
                # and still a draft somebody can approve. A card whose profile
                # is some other document than the one on the Profiles page
                # would be accepted as one thing and pushed as another.
                draft = await self.drafts.get(spec.draft_id)
                if (
                    draft is None
                    or draft.status not in ("draft", "approved")
                    or draft.draft_version_id != profile_id
                ):
                    return ProposalWriteResult(refused="bad_draft")
            if spec.kind != "rollback":
                # The version accepting would write, as its fields would stand: a design is the
                # whole first recipe, a change is the current version with the patch on top.
                moved = spec.patch.model_fields_set
                stated = {
                    field: getattr(spec.patch, field) for field in RECIPE_FIELDS if field in moved
                }
                would_write = (
                    stated
                    if spec.kind == "design"
                    else {field: getattr(current, field) for field in RECIPE_FIELDS} | stated
                )
                disagrees = await self.recipes.profile_stop_refusal(would_write)
                if disagrees is not None:
                    return ProposalWriteResult(
                        refused="yield_not_the_profiles"
                        if disagrees.field == "target_yield_g"
                        else "dose_not_the_profiles",
                        sentence=disagrees.message,
                    )
            if replaced is not None:
                await self._retire(replaced, now, why="newer_recipe")
            cursor = await self.db.execute(
                """
                INSERT INTO recipe_version_proposals
                    (recipe_id, thread_id, base_version_id, patch_json, reason, prediction,
                     compares_to_version_id, combined_reason, kind, draft_id,
                     suggest_major, major_reason, skip_grading, status, created_at)
                VALUES (:recipe_id, :thread_id, :base_version_id, :patch_json, :reason, :prediction,
                        :compares_to_version_id, :combined_reason, :kind, :draft_id,
                        :suggest_major, :major_reason, :skip_grading, 'proposed', :created_at)
                """,
                {
                    "recipe_id": recipe_id,
                    "thread_id": spec.thread_id,
                    "base_version_id": current.id,
                    "patch_json": json.dumps(
                        spec.rollback.model_dump(mode="json")
                        if spec.rollback is not None
                        else recipe_patch(spec.patch),
                        sort_keys=True,
                    ),
                    "reason": spec.reason,
                    "prediction": spec.prediction,
                    "compares_to_version_id": compares_to,
                    "combined_reason": spec.combined_reason,
                    "kind": spec.kind,
                    "draft_id": spec.draft_id,
                    "suggest_major": int(suggest_major),
                    "major_reason": major_reason,
                    "skip_grading": skip_grading,
                    "created_at": now,
                },
            )
            proposal_id = int(cursor.lastrowid or 0)
        return ProposalWriteResult(proposal=await self.get(recipe_id, proposal_id))

    async def accept(
        self,
        recipe_id: int,
        proposal_id: int,
        *,
        major: bool | None = None,
        put_profile: PutProfile | None = None,
        revert: Revert | None = None,
    ) -> ProposalWriteResult:
        """Make the proposed change the Recipe's next version. A person's press.

        One transaction, and the order is the order of the questions: is this
        still waiting, is the Recipe still where it was, has the current
        prediction been graded, and only then the version and the proposal's own
        row. Anything less and two tabs pressing Accept a second apart would
        append the same change twice.

        An **initial recipe** goes through the same append, which is what fills
        a designed Recipe's version 1 in place (see
        :meth:`~gaggiclanker.db.repos.recipes.RecipesRepository.append_version`); its
        `resulting_version_id` is therefore version 1's own. It skips the
        open-outcome question, which a version 1 with no prediction cannot
        raise. When version 1 can no longer be filled — a shot was filed on it
        by hand — the whole transaction is rolled back and the refusal says
        why.

        **Nothing is sent to the machine.** Only a sync a person starts puts a file on the
        display. A first recipe's accept also puts its profile on the list (see
        ``put_profile``).

        ``major`` is the person's answer on the card's "Major change" box. Left
        out, it is a minor, never the agent's suggestion. A first recipe fills version 1 either way.

        ``put_profile`` is how a first recipe's accept also puts its profile on the profile
        list, in **this** transaction (the connection's ``transaction()`` does not nest, so the
        caller hands in a put that runs inside the one already open instead of opening its own).
        It is called with the card's draft id after every refusal above has been ruled out and
        returns the profile's row, if it has one; version 1 then names the version the draft
        ended on (a put that renames the profile stores a new one). Whatever it raises undoes
        the whole accept.

        A **rollback** goes through ``revert`` instead of an append, and it is required for one
        (the revert also moves the Recipe's profile, which this repository cannot reach). It
        writes no version: the Recipe's pointer moves to the card's version, one revert row
        records the card's reason as its note, and the profile's active version follows, all
        with the waiting grade of the version being left recorded first while its outcome is
        open, exactly as a change's accept records it. Any refusal on the way undoes all of
        it. ``version`` in the result is the version the Recipe went back to, and the card
        names no resulting version: going back made none.
        """
        now = utc_now()
        version_id: int | None = None
        try:
            async with self.db.transaction():
                proposal = await self.get(recipe_id, proposal_id)
                if proposal is None:
                    return ProposalWriteResult(refused="no_proposal")
                if proposal.status != "proposed":
                    return ProposalWriteResult(refused="not_waiting", proposal=proposal)
                current = await self.recipes.current_version(recipe_id)
                if current is None:  # pragma: no cover - the base version proves one exists
                    return ProposalWriteResult(refused="no_current_version")
                if current.id != proposal.base_version_id:
                    # The Recipe moved on. The change was argued against a recipe
                    # nobody is brewing any more, and quietly applying it to
                    # whatever is current now would be this box deciding what the
                    # agent meant. Recorded as stale so the log says what happened.
                    await self._retire(proposal, now, why="recipe_written_otherwise")
                    return ProposalWriteResult(
                        refused="stale", proposal=await self.get(recipe_id, proposal_id)
                    )
                # Recorded only while the outcome is open. A person who has already
                # recorded one (on the Recipe page, or by answering the card) has
                # decided; accepting the next version must not overwrite it with
                # the agent's grade. That grade stays waiting, to be answered on
                # its own card.
                leaves = proposal.kind in _LEAVES_THE_VERSION
                grade = (
                    await self.outcomes.waiting_for_version(current.id)
                    if leaves and current.outcome_state == "open"
                    else None
                )
                if (
                    leaves
                    and current.outcome_state == "open"
                    and grade is None
                    and not _skips_the_grade(proposal, current, waiting=False)
                ):
                    return ProposalWriteResult(refused="outcome_open", proposal=proposal)
                if proposal.kind == "design" and not await self._draft_still_stands(proposal):
                    # The twin of `bad_draft` at create: the card's profile was
                    # discarded or replaced on the Profiles page since, and a
                    # version 1 naming a profile nobody will ever approve would
                    # be a recipe that cannot be brewed.
                    return ProposalWriteResult(refused="draft_closed", proposal=proposal)
                if not proposal.readable:
                    # The stored change cannot be read, so there is nothing to
                    # apply. Refused rather than applied as "no fields changed",
                    # which would append a version that claims to be the change
                    # and is not. Decline still works: getting rid of it needs no
                    # patch.
                    return ProposalWriteResult(refused="unreadable", proposal=proposal)
                if grade is not None:
                    # The one-click case: the grade the agent proposed for this
                    # version is recorded first, in this same transaction, so a
                    # second tab cannot find the version appended and the
                    # outcome still open (or the other way round).
                    recorded = await self.outcomes.record_in_transaction(grade, now)
                    if recorded.refused is not None:
                        return ProposalWriteResult(refused="grade_unrecordable", proposal=proposal)
                went_back: RecipeVersionRow | None = None
                put: BoardRow | None = None
                profile_draft_id: int | None = None
                if proposal.kind == "rollback":
                    went_back = await self._go_back(proposal, revert)
                    await self._decide(proposal_id, "accepted", now)
                else:
                    profile_version_id: int | None = None
                    if put_profile is not None and proposal.draft_id is not None:
                        profile_draft_id = proposal.draft_id
                        put = await put_profile(proposal.draft_id)
                        # The version the draft ended on: a rename stored a new one, and a draft
                        # that was not waiting is left as it was, so it is the card's own.
                        settled = await self.drafts.get(proposal.draft_id)
                        assert settled is not None  # the draft stood a moment ago, in this txn
                        profile_version_id = settled.draft_version_id
                    version_id = await self.recipes.append_version(
                        recipe_id,
                        _version_patch(proposal, profile_version_id=profile_version_id),
                        keep_proposal=proposal_id,
                        major=major,
                    )
                    if version_id is None:  # pragma: no cover - current proved there is a parent
                        return ProposalWriteResult(refused="no_current_version")
                    await self._decide(
                        proposal_id, "accepted", now, resulting_version_id=version_id
                    )
        except _Undone as undone:
            # Raised after something was written (a grade recorded first): the transaction
            # above is already undone, so nothing has moved.
            return ProposalWriteResult(
                refused=undone.refused, proposal=await self.get(recipe_id, proposal_id)
            )
        except VersionRefused as exc:
            # The refusals an append raises are a design that can no longer be filled and a
            # profile that has become a pin's copy; the transaction above is already undone.
            # Any other is the caller's to say (the first recipe's profile already has a Recipe).
            if exc.refused in (
                "profile_has_a_recipe",
                "other_profile",
                "not_the_active_version",
                "profile_deleted",
                "yield_not_the_profiles",
                "dose_not_the_profiles",
            ):
                raise
            return ProposalWriteResult(
                refused="profile_is_a_pin"
                if exc.refused == "profile_is_a_pin"
                else "design_has_shots"
                if exc.refused == "design_has_shots"
                else "design_has_versions",
                proposal=await self.get(recipe_id, proposal_id),
            )
        version = went_back
        if version is None and version_id is not None:
            version = await self.recipes.get_version(version_id)
        log.info(
            "recipe_proposal_accepted",
            proposal_id=proposal_id,
            recipe_id=recipe_id,
            kind=proposal.kind,
            recipe_version_id=None if version is None else version.id,
            outcome_proposal_id=None if grade is None else grade.id,
        )
        return ProposalWriteResult(
            proposal=await self.get(recipe_id, proposal_id),
            version=version,
            graded=None if grade is None else await self.outcomes.get(recipe_id, grade.id),
            profile_row=put,
            profile_draft_id=profile_draft_id,
        )

    async def _go_back(
        self, proposal: RecipeProposalRow, revert: Revert | None
    ) -> RecipeVersionRow:
        """A rollback's accept, inside its transaction: the person's revert, with the card's
        reason as its note and the card itself kept from being staled by it. Whatever the
        revert refuses raises :class:`_Undone`, so the grade recorded before it is undone too."""
        if revert is None:
            raise TypeError("accepting a rollback needs the revert that also moves the profile")
        assert proposal.to_version_id is not None  # accept refuses an unreadable one first
        reverted = await revert(
            RollbackWrite(to_version_id=proposal.to_version_id, note=proposal.reason),
            proposal.id,
        )
        if reverted.refused is not None or reverted.version is None:
            raise _Undone(
                "designing"
                if reverted.refused == "designing"
                else "target_is_current"
                if reverted.refused == "current_version"
                else "bad_target"
            )
        return reverted.version

    async def decline(
        self, recipe_id: int, proposal_id: int, note: str = ""
    ) -> ProposalWriteResult:
        """Turn a proposal down, optionally saying why.

        The note is worth asking for: "not that, the last two finer grinds went
        the wrong way" is the sentence that stops the same change being proposed
        again next week, and the next conversation is told it.

        An initial recipe's draft is discarded with it, in the same transaction:
        the draft existed only to be the profile of that card, and a declined
        card's profile left open on the Profiles page is an orphan nobody asked
        for.
        """
        now = utc_now()
        async with self.db.transaction():
            proposal = await self.get(recipe_id, proposal_id)
            if proposal is None:
                return ProposalWriteResult(refused="no_proposal")
            if proposal.status != "proposed":
                return ProposalWriteResult(refused="not_waiting", proposal=proposal)
            await self._decide(proposal_id, "declined", now, note=note)
            if proposal.draft_id is not None:
                await self.drafts.discard_unsent([proposal.draft_id], now=now)
        return ProposalWriteResult(proposal=await self.get(recipe_id, proposal_id))

    async def _draft_still_stands(self, proposal: RecipeProposalRow) -> bool:
        """Whether an initial recipe's draft can still become the profile it names.

        Waiting for approval or approved, as at create — or already pushed and
        verified, which is the same document on the machine: a person who
        approved and pushed the card's profile before pressing Accept has done
        the steps in the other order, not undone anything. Discarded,
        superseded or failed is a profile the card can no longer stand on.
        """
        if proposal.draft_id is None:
            return False
        draft = await self.drafts.get(proposal.draft_id)
        return draft is not None and draft.status in ("draft", "approved", "pushed")

    async def _retire(self, proposal: RecipeProposalRow, now: str, *, why: str) -> None:
        """Mark a waiting proposal `stale`, and discard the draft it carried (not as a decline)."""
        await self._decide(proposal.id, "stale", now)
        if proposal.draft_id is not None:
            await self.drafts.discard_unsent([proposal.draft_id], now=now, why=why)

    async def _decide(
        self,
        proposal_id: int,
        status: ProposalStatus,
        now: str,
        *,
        note: str = "",
        resulting_version_id: int | None = None,
    ) -> None:
        """Move a proposal out of `proposed`, inside the caller's transaction."""
        await self.db.execute(
            """
            UPDATE recipe_version_proposals
               SET status = :status,
                   decline_note = :note,
                   resulting_version_id = :resulting_version_id,
                   decided_at = :now
             WHERE id = :id
            """,
            {
                "status": status,
                "note": note,
                "resulting_version_id": resulting_version_id,
                "now": now,
                "id": proposal_id,
            },
        )


def _version_patch(
    proposal: RecipeProposalRow, *, profile_version_id: int | None = None
) -> RecipeVersionPatch:
    """The proposal as the patch that creates its version.

    The recipe comes from the stored patch, and everything else from the
    proposal's own columns: the reason becomes the version's intent, the
    prediction and its comparison come across unchanged, and the origin says
    `chat`, because that is where the change was argued.

    ``compares_to_version_id`` is sent **explicitly**, including as ``None`` for
    a proposal that compares against nothing. Omitting it would let
    ``add_version`` fall back to its own default — the parent — and a proposal
    the person accepted as "graded on its own numbers" would silently acquire a
    comparison nobody agreed to.
    """
    assert proposal.patch is not None  # accept refuses an unreadable one first
    recipe = recipe_patch(proposal.patch)
    if profile_version_id is not None:
        # The profile as the put stored it (a rename is a new version), not as the card named it.
        recipe["profile_version_id"] = profile_version_id
    return RecipeVersionPatch.model_validate(
        {
            **recipe,
            "intent": proposal.reason,
            "prediction": proposal.prediction,
            "compares_to_version_id": proposal.compares_to_version_id,
            "origin": "chat",
        }
    )
