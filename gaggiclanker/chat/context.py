"""What the model is told before it asks anything: the experiment so far.

A Recipe conversation is about **one version** of one Recipe — the change being
argued — and this module writes down everything the archive already knows about
that change before a word is typed: the Recipe and the recipe, the whole prediction
ledger with its outcomes, the evidence table this version's prediction is graded
on, the spread that decides what counts as a difference, this version's newest
shots in their base information, and what a good shot of this coffee has looked
like.

Three properties are load-bearing.

**It is the same text for the same archive.** Nothing here reads the clock,
iterates a set or depends on a query's incidental order: every list is sorted by
something the data states, every number is rounded at the precision the
vocabulary gives the measure, and the budget below drops versions by a rule
rather than by whatever fitted. A grade that can be traced needs a context that
can be reproduced.

**It is reused, not recomputed.** The ledger, the dead ends, the track record,
the spread and the evidence come from the same repository methods and the same
pure functions the Recipe page is served from, so the agent and the page can never
be shown two different accounts of the same experiment.

**Nothing unconfirmed goes in.** Tier 3's rule is that an insight reaches no
prompt until a person has confirmed it, and the chat is a prompt like any other
— a model that proposes an insight and is then handed it back next turn has
manufactured its own evidence.

A general conversation gets no block at all: it is about the archive, and there
is no one experiment to put in front of it. A conversation about a Recipe that is
still being designed gets the design brief instead (`chat/design_context.py`).
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.beans import BeanRow, BeansRepository, bean_lines, taste_scales
from gaggiclanker.db.repos.chat import ChatRepository
from gaggiclanker.db.repos.grinders import GrindersRepository, grinder_lines, kitchen_lines
from gaggiclanker.db.repos.insight_deletions import InsightDeletionsRepository
from gaggiclanker.db.repos.knowledge_insights import InsightRow, InsightsRepository, collapsed
from gaggiclanker.db.repos.outcome_proposals import OutcomeProposalRow, OutcomeProposalsRepository
from gaggiclanker.db.repos.pins import PinsRepository
from gaggiclanker.db.repos.profiles import ProfilesRepository, stored_document_json
from gaggiclanker.db.repos.recipe_proposals import RecipeProposalsRepository
from gaggiclanker.db.repos.recipes import (
    RecipeRow,
    RecipesRepository,
    RecipeTrendVersion,
    RecipeVersionRow,
    dead_end_ids,
    track_record,
    version_changes,
)
from gaggiclanker.domain.spread import (
    MEASURE_FLOORS,
    MeasureEvidence,
    Spread,
    VersionEvidence,
    pooled_spreads,
    version_evidence,
)
from gaggiclanker.domain.vocab import (
    SPREAD_MEASURES,
    MeasureTerm,
    SpreadMeasure,
    vocabulary,
)
from gaggiclanker.knowledge.drinks import drink_lines, drink_reference
from gaggiclanker.shotinfo.catalogue import Tier, effective_tiers
from gaggiclanker.shotinfo.downsample import CURVE_POINTS
from gaggiclanker.shotinfo.render import load_shots, needs_samples, render_shot
from gaggiclanker.signatures.lines import signature_answers_block, signature_block
from gaggiclanker.tools.scope import ToolScope

__all__ = [
    "INSIGHTS_SHOWN",
    "INSIGHT_CHARS",
    "LEDGER_VERSIONS",
    "NOTE_CHARS",
    "RECENT_SHOTS",
    "opening_context",
    "thread_title_from",
]

#: How many versions the ledger writes out in full. A Recipe that has run past this
#: is summarised from the oldest end — see :func:`_ledger` for the rule and for
#: the two versions it never drops.
LEDGER_VERSIONS = 12

#: How many of this version's newest shots are written out when the caller
#: does not say: the `chatRecentShots` setting's default, which is what the
#: runner passes. The rest are a search away.
RECENT_SHOTS = 20

#: How many confirmed insights are written out, and how long each may be. The
#: only section whose size follows the kitchen rather than the experiment, so it
#: is the only one that needs a cap of its own; the rest are a `get_insights`
#: call away.
INSIGHTS_SHOWN = 20
INSIGHT_CHARS = 300

#: How much of a written note is quoted, on a shot line and on a ledger line
#: alike. One sentence or two, which is what a note is.
NOTE_CHARS = 160

#: The words, units and precision each measure is read in, from the vocabulary
#: the Recipe page is served — so "±2.0 s" in the chat and "±2.0 s" on the page are
#: the same sentence. Built once: the vocabulary is pure and this is a lookup.
_MEASURES: dict[SpreadMeasure, MeasureTerm] = {
    term.value: term for term in vocabulary().spread_measures
}

#: How an outcome reads in a sentence. The vocabulary's own labels are title
#: case for a badge ("Partly held"); these are the same words mid-line.
_OUTCOMES: dict[str, str] = {
    "no_prediction": "no prediction",
    "open": "open — nobody has graded it yet",
    "held": "held",
    "partly_held": "partly held",
    "failed": "failed",
    "inconclusive": "inconclusive",
}


def _taste(bean: BeanRow | None) -> str:
    """The heading's taste clause ("; taste acidity 4 (1 low to 5 high)"), or ""."""
    phrase = taste_scales(bean)
    return f"; taste {phrase}" if phrase else ""


def _plural(count: int, noun: str) -> str:
    """ "1 shot", "2 shots". Written out because the model reads these lines."""
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


async def opening_context(
    db: Database,
    scope: ToolScope,
    *,
    recent_shots: int = RECENT_SHOTS,
    tiers: Mapping[str, Tier] | None = None,
    curve_points: int = CURVE_POINTS,
    thread_id: int | None = None,
) -> str:
    """The experiment so far, as markdown; for a general chat, the kitchen's grinders.

    ``scope.recipe_version_id`` is the version being argued. A scope that names a
    Recipe and no version falls back to the current one rather than refusing: a
    thread always stores both, and a caller assembling a context by hand (a
    test, a script) should get the obvious answer.

    ``recent_shots`` is how many of the version's newest shots are written
    out, ``tiers`` which of their items are base and ``curve_points`` how far a
    curve moved into base is cut; the runner reads all three at the start of
    the turn, so the context and the tools of one turn agree.
    """
    if scope.kind != "recipe" or scope.recipe_id is None:
        # A general conversation is about no one Recipe, so it is handed every grinder: grind
        # advice is in a grinder's own units, and which way its dial runs is in its record.
        kitchen = kitchen_lines(await GrindersRepository(db).list_all())
        # After the grinders, which move only when the person edits one.
        for part in (
            await _proposed_deletions_block(db, thread_id),
            await general_insights_block(db, thread_id),
        ):
            if part:
                kitchen = [*kitchen, *([""] if kitchen else []), *part]
        return "\n".join(kitchen)
    if scope.designing:
        # A Recipe being designed has no experiment yet: its conversation is told
        # the brief and the evidence to design from instead. Imported here
        # because that module renders with this one's helpers.
        from gaggiclanker.chat.design_context import design_context

        return await design_context(db, scope.recipe_id, thread_id=thread_id)
    recipes = RecipesRepository(db)
    row = await recipes.get(scope.recipe_id)
    if row is None:
        return ""
    versions = await recipes.versions(scope.recipe_id)
    version = _this_version(versions, scope.recipe_version_id, row.current_version_id)
    if version is None:
        return ""
    current = next((item for item in versions if item.is_current), version)

    by_id = {item.id: item for item in versions}
    dead_ends = dead_end_ids(versions, row.current_version_id)
    labels = await recipes.label_counts(scope.recipe_id)
    # One pass over the counted shots feeds the spread and the evidence, exactly
    # as the Recipe page does it: two passes could answer with two different sets
    # of shots if one landed between them.
    counted = await recipes.counted_shots(scope.recipe_id)
    spreads = pooled_spreads(counted)
    compared = by_id.get(version.compares_to_version_id or 0)
    evidence = (
        version_evidence(
            counted,
            spreads,
            version_id=version.id,
            version_label=version.version_label,
            compares_to_version_id=version.compares_to_version_id,
            compares_to_version_label=version.compares_to_version_label,
        )
        if version.prediction
        else None
    )

    profile_labels = _profile_labels(versions)
    # Each version's averages, from the one function `get_recipe`'s trajectory is served by.
    # Handed the counted shots read above, so the spread, the evidence and the means are
    # one pass over one list.
    averages = {
        item.recipe_version_id: item
        for item in (await recipes.trends(scope.recipe_id, counted=counted)).versions
    }
    lines: list[str] = []
    # First, and nothing that moves between turns before it: see `_profile_block`.
    lines += await _profile_block(db, version, compared, thread_id)
    # Then the drink's knowledge entry: it is fixed by the version, so it moves no more than the
    # profile does, and it is cut off from the lines that do move.
    block = await drink_reference(db, version.drink)
    if block:
        lines += ["", *block.split("\n")]
    # Then the bean in its own words: it changes only when the person edits the bean, so it
    # too sits above everything that moves with a shot or a grade.
    about = bean_lines(await BeansRepository(db).get(row.bean_id) if row.bean_id else None)
    if about:
        lines += ["", "THE BEAN, AS ITS RECORD DESCRIBES IT", *about]
    # And the grinder, for the same reason: it changes only when the person edits it. Every grind
    # figure in the context is on its dial, and its record says which way the dial runs.
    grinder = grinder_lines(
        await GrindersRepository(db).get(row.grinder_id) if row.grinder_id else None
    )
    if grinder:
        lines += ["", "THE GRINDER, AS ITS RECORD DESCRIBES IT", *grinder]
    lines += [""]
    lines += await _heading(db, row, version, versions, by_id, dead_ends)
    lines += await _reverts_block(recipes, version)
    lines += ["", *await _proposal_block(db, scope.recipe_id, profile_labels, current)]
    grade = await _grade_block(db, scope.recipe_id, version)
    if grade:
        lines += ["", *grade]
    lines += ["", *_ledger(versions, dead_ends, labels, version, by_id, profile_labels, averages)]
    lines += ["", *_spread_block(spreads)]
    if evidence is not None:
        lines += ["", *_evidence_block(evidence, version, compared)]
    lines += [
        "",
        *await _shots_block(
            db,
            scope.recipe_id,
            version,
            recent=max(1, recent_shots),
            tiers=tiers if tiers is not None else await effective_tiers(db),
            curve_points=curve_points,
        ),
    ]
    lines += ["", *_gold_standard(counted, versions, dead_ends)]
    lines += ["", *await _insights_block(db, row)]
    proposed = await _proposed_insights_block(db, thread_id)
    if proposed:
        lines += ["", *proposed]
    signed = await signature_answers_block(db, thread_id)
    if signed:
        lines += ["", *signed]
    deletions = await _proposed_deletions_block(db, thread_id)
    if deletions:
        lines += ["", *deletions]
    requested = await general_insights_block(db, thread_id)
    if requested:
        lines += ["", *requested]
    lines += [
        "",
        "Those facts are the record, not the whole archive: use the tools for anything else, "
        "and for anything you are about to quote a number from.",
    ]
    return "\n".join(lines)


def _this_version(
    versions: Sequence[RecipeVersionRow], version_id: int | None, current_id: int | None
) -> RecipeVersionRow | None:
    """The version the conversation is about; the Recipe's current one when unsaid."""
    wanted = version_id if version_id is not None else current_id
    return next((version for version in versions if version.id == wanted), None)


# ── the Recipe and this version ─────────────────────────────────────────


async def _heading(
    db: Database,
    row: RecipeRow,
    version: RecipeVersionRow,
    versions: Sequence[RecipeVersionRow],
    by_id: dict[int, RecipeVersionRow],
    dead_ends: set[int],
) -> list[str]:
    bean = await BeansRepository(db).get(row.bean_id) if row.bean_id else None
    bean_line = ", ".join(
        part
        for part in (
            row.bean_name,
            f"{bean.roast_level} roast" if bean is not None and bean.roast_level else "",
            f"{bean.process} process" if bean is not None and bean.process else "",
        )
        if part
    ) + _taste(bean)
    parent = by_id.get(version.parent_version_id or 0)
    changes = version_changes(version, parent, _profile_labels(versions))

    lines = [
        "THIS CONVERSATION IS ABOUT ONE VERSION OF ONE RECIPE",
        "",
        f"Recipe {row.id}: {row.name}."
        + (f" Bean: {bean_line}." if bean_line else "")
        + (f" Grinder: {row.grinder_name}." if row.grinder_name else ""),
        f"{_plural(row.version_count, 'version')}, {_plural(row.shot_count, 'shot')}. "
        + ("Archived." if row.archived else "In use. New shots on its profile are filed here."),
        *[
            f'Pinned on the machine: {pin.version_label} as "{pin.name}".'
            for pin in await PinsRepository(db).live_for_recipe(row.id)
        ],
        "",
        f"THIS VERSION IS {version.version_label}"
        + (" (a dead end: the Recipe went back past it)" if version.id in dead_ends else "")
        + (" — the current version of this Recipe" if version.is_current else ""),
        f"Version numbers: {_recipe(version, profile=False)}.",
        *drink_lines(version.drink, version.drink_notes),
        f"Changed against {parent.version_label}: {_changes(changes)}."
        if parent is not None
        else "It is the Recipe's first version: a baseline, not a change to anything.",
    ]
    if version.intent:
        lines.append(f"What you are trying: {version.intent}")
    recipes = RecipesRepository(db)
    counted_now = await recipes.gradable_shot_count(version.id)
    last = await OutcomeProposalsRepository(db).last_answered(version.id)
    lines.append(_prediction_line(version, counted_now, _since_baseline(version, last)))
    # Shots to grade on and none rated: the prompt asks the agent to ask for the stars first.
    if (
        version.outcome_state == "open"
        and counted_now == 0
        and await recipes.counted_shot_count(version.id) > 0
    ):
        lines.append("No shot of this version is rated yet.")
    return lines


async def _reverts_block(recipes: RecipesRepository, version: RecipeVersionRow) -> list[str]:
    """Every time the Recipe went back to this version, oldest first, and when.

    A revert reopens this version's conversation as the Recipe's live one, and the
    agent must not carry on as if nothing had happened in between: the Recipe was on
    other versions, and what was said above may predate them. Every revert into
    this version is told, not only the latest or the ones since the last message,
    so the lines depend on the archive alone and the context stays byte-stable.
    """
    reverts = await recipes.reverts_into(version.id)
    if not reverts:
        return []
    lines = [""]
    for revert in reverts:
        when = revert.created_at[:16].replace("T", " ") + " UTC"
        note = f" Why: {revert.note}" if revert.note else ""
        lines.append(
            f"The Recipe went back to {revert.to_version_label} from "
            f"{revert.from_version_label} on {when}.{note}"
        )
    lines.append(
        "What was said in this conversation before then was said while the Recipe was on this "
        "version; the versions it went back past are dead ends now."
    )
    return lines


async def _profile_block(
    db: Database,
    version: RecipeVersionRow,
    compared: RecipeVersionRow | None,
    thread_id: int | None = None,
) -> list[str]:
    """The profile this version brews, in full, and the compared version's when it differs.

    The stored canonical document, compact JSON with no renderer: what a phase
    commands (its pump target, the transition, the duration, the stop conditions)
    is what the shot's per-phase lines are read against, and a summary of it would
    be one more thing to disagree with the machine. It is the document `get_profile`
    serves, so that tool is for the *other* profiles.

    It is the **very first thing** in the context, because the front of the prompt
    is what the provider's cache can reuse and everything after the first changed
    byte is paid for again. For one conversation's version this block never
    changes: the version's own profile and the version it is compared against are
    fixed when the version is made, and the label in the heading is its name. Every
    other part moves, the Recipe's shot count and version count, the outcome, a waiting
    proposal or grade, a revert, the ledger's means, the shots, so none of them may
    come before it.

    The compared version's profile follows only when it is a different profile
    version: on the same one the first block already is its document, and a second
    copy would be the same bytes twice. A version that names no profile says so
    instead of leaving the heading out.
    """
    own = await _profile_text(db, version.profile_version_id, version.profile_label)
    lines = [f"THE PROFILE {version.version_label} BREWS", *own]
    if version.profile_version_id is not None:
        # What it is for, right under the document: the signature in force, or the sentence
        # saying there is none. Moves when a signature is proposed, rejected or restored.
        lines += await signature_block(db, version.profile_version_id, version.id)
    if (
        compared is not None
        and compared.profile_version_id is not None
        and compared.profile_version_id != version.profile_version_id
    ):
        lines += [
            "",
            f"THE PROFILE {compared.version_label} BREWS "
            f"({version.version_label} is compared against it; a different profile version)",
            *await _profile_text(db, compared.profile_version_id, compared.profile_label),
        ]
    return lines


async def _profile_text(
    db: Database, profile_version_id: int | None, label: str | None
) -> list[str]:
    if profile_version_id is None:
        return [
            "This version names no profile, so no shot is filed under it automatically: "
            "only a person files one here, whatever profile it was pulled on."
        ]
    profiles = ProfilesRepository(db)
    stored = await profiles.get_version(profile_version_id)
    if stored is None or not stored.profile:
        return [
            f"Profile version {profile_version_id} ({label or 'unlabelled'}) has no stored "
            "document in the archive."
        ]
    # The profile's name, not the label the document was first stored with.
    name = await profiles.name_of(stored)
    return [
        f"Profile version {stored.id}, {name}, as stored (compact JSON, every field it stores):",
        stored_document_json(stored, name),
    ]


def _profile_labels(versions: Sequence[RecipeVersionRow]) -> dict[int, str]:
    return {
        version.profile_version_id: version.profile_label
        for version in versions
        if version.profile_version_id is not None and version.profile_label
    }


def _changes(changes: Sequence[Any]) -> str:
    if not changes:
        return "nothing in the version's numbers — only the intent"
    return "; ".join(
        (
            "the brew changed (a new version of the profile)"
            if change.field == "profile_version_id"
            and change.before is None
            and change.after is None
            else f"{change.label} {change.before or 'not set'} → {change.after or 'cleared'}"
        )
        + (" (it came with the profile)" if change.from_profile else "")
        for change in changes
    )


def _since_baseline(version: RecipeVersionRow, last: OutcomeProposalRow | None) -> int | None:
    """The count "since" is measured from, for the agent; None when it is not known.

    Normally the count the outcome was recorded on. When the person dismissed a grade written
    after the outcome was recorded, they said to keep the outcome as it is, so what they have
    already looked at is the shots that card was written on: the agent hears of more only when
    shots come beyond those. (The Recipe page and the card keep the stored count: that is the
    person's own button.)
    """
    recorded = version.outcome_counted_shots
    if version.outcome is None or recorded is None:
        return None
    if (
        last is not None
        and last.status == "dismissed"
        and version.outcome_at is not None
        and last.created_at > version.outcome_at
    ):
        return max(recorded, last.counted_shots)
    return recorded


def _recorded_on(version: RecipeVersionRow, counted_now: int, baseline: int | None) -> str:
    """Which shots a recorded outcome rests on, and how many were counted after it.

    Empty when no outcome is recorded or its count is not known (an outcome from before the
    count was stored), so such a line reads as it always did.
    """
    recorded = version.outcome_counted_shots
    if version.outcome is None or recorded is None or baseline is None:
        return ""
    since = counted_now - baseline
    # The baseline is a dismissed grade's count when the person dismissed one written after the
    # outcome; "since it was recorded" would then name the wrong moment.
    after = (
        "since it was recorded"
        if baseline == recorded
        else f"since the grade they dismissed, written on {_plural(baseline, 'counted shot')}"
    )
    on = "the curves only, no shot rated" if recorded == 0 else _plural(recorded, "counted shot")
    return f", recorded on {on}" + (f"; {since} more counted {after}" if since > 0 else "")


def _prediction_line(
    version: RecipeVersionRow, counted_now: int, baseline: int | None = None
) -> str:
    if not version.prediction:
        return "Prediction: none was written for this version, so there is nothing to grade."
    against = (
        f" (compared to {version.compares_to_version_label})"
        if version.compares_to_version_label
        else " (compared to nothing: grade it on the numbers it states)"
    )
    note = f" Note: {version.outcome_note}" if version.outcome_note else ""
    outcome = f"{_OUTCOMES[version.outcome_state]}{_recorded_on(version, counted_now, baseline)}"
    return f"Prediction{against}: {version.prediction}\nOutcome: {outcome}.{note}"


def _recipe(version: RecipeVersionRow, *, profile: bool = True) -> str:
    """One line of numbers, omitting what the version does not state.

    A blank where a dose should be is a fact — this Recipe has never recorded one —
    and writing "dose: none" invites the model to treat it as a measurement.
    """
    parts: list[str] = []
    if version.grind_setting:
        parts.append(f"grind {version.grind_setting}")
    if version.dose_g is not None:
        parts.append(f"{version.dose_g:g} g in")
    if version.target_yield_g is not None:
        parts.append(f"{version.target_yield_g:g} g out")
    # Attributed, because it is the one number here nobody typed on the Recipe: the
    # machine brews at the profile's temperature, and a model that reads it as a
    # Recipe field would propose changing a field that does not exist.
    if version.profile_temperature_c is not None:
        parts.append(f"{version.profile_temperature_c:g} °C from its profile")
    if profile and version.profile_label:
        parts.append(f"profile {version.profile_label}")
    return ", ".join(parts) if parts else "(nothing recorded)"


# ── the proposal ─────────────────────────────────────────────────────


async def _proposal_block(
    db: Database, recipe_id: int, profile_labels: dict[int, str], current: RecipeVersionRow
) -> list[str]:
    """What has been proposed to the person, and what they did about it.

    Right after this version's own block, because it is the other half of "where
    does this experiment stand": a change waiting for an answer is the reason
    not to propose another one, and a change the person turned down last week is
    the reason not to send it again.

    Always rendered, even when there is nothing, for the reason every other
    block here is: a section that appears and disappears makes two archives that
    differ in one row read as two different documents.
    """
    proposals = RecipeProposalsRepository(db)
    waiting = await proposals.waiting(recipe_id)
    if waiting is not None and waiting.kind == "rollback":
        target = await _rollback_target_label(proposals, waiting)
        return [
            "A PROPOSAL IS WAITING FOR THE PERSON",
            f"It goes back to {target}. Reason: {_quote(waiting.reason)}",
            "It has changed nothing: the Recipe is still on "
            f"{waiting.base_version_label} until they accept it. Accepting writes no version: the "
            f"Recipe is on {target} again, with its own shots, and the person carries on in that "
            "version's conversation. Talk about this one — do not propose another change while "
            "it waits.",
        ]
    if waiting is not None:
        return [
            "A PROPOSAL IS WAITING FOR THE PERSON",
            f"It changes {await _proposal_change(proposals, waiting, profile_labels)}. "
            f"Reason: {_quote(waiting.reason)} {_proposal_prediction(waiting)}",
            "It has changed nothing: the Recipe is still on "
            f"{waiting.base_version_label} until they accept it. Talk about this one — do not "
            "propose another change while it waits."
            + (
                f" You suggested recording it as a major version: {_quote(waiting.major_reason)}"
                " They decide on the card."
                if waiting.suggest_major
                else ""
            ),
        ]
    last = await proposals.last_decided(recipe_id)
    if last is None:
        return [
            "PROPOSALS",
            "Nothing has been proposed to the person on this Recipe yet.",
        ]
    if last.kind == "design":
        return ["THE LAST PROPOSAL", await _design_line(proposals, last)]
    if last.kind == "rollback":
        target = await _rollback_target_label(proposals, last)
        return [
            "THE LAST PROPOSAL",
            f"It proposed going back to {target}. Reason: {_quote(last.reason)}",
            f"They accepted it: the Recipe went back to {target}, and no version was written."
            if last.status == "accepted"
            else _decided_line(last, current),
        ]
    return [
        "THE LAST PROPOSAL",
        f"It proposed changing {await _proposal_change(proposals, last, profile_labels)}. "
        f"Reason: {_quote(last.reason)} {_proposal_prediction(last)}",
        _decided_line(last, current),
    ]


async def _rollback_target_label(proposals: RecipeProposalsRepository, row: Any) -> str:
    """The name of the version a rollback card goes back to, or what is left to say."""
    target = await proposals.rollback_target(row)
    return target.version_label if target is not None else "a version that cannot be read"


async def _design_line(proposals: RecipeProposalsRepository, row: Any) -> str:
    """The initial recipe this Recipe was designed with, once the design is over.

    Said as a recipe, not as a change: it was the whole first recipe, and a
    list of every field going from nothing to a value says less than the
    recipe does. It carried no prediction, because a version 1 is a baseline.
    """
    preview = await proposals.preview(row)
    recipe = _recipe(preview) if preview is not None else "(its version cannot be read)"
    if row.status == "accepted":
        return (
            f"This Recipe was designed in conversation, and its initial recipe was accepted as "
            f"{row.resulting_version_label}: {recipe}. Reason: {_quote(row.reason)} It is the "
            "baseline; every change since is in the ledger below."
        )
    return (
        f"The last initial recipe proposed for this Recipe was {row.status} before anything was "
        f"brewed: {recipe}. The Recipe's version 1 was written another way."
    )


def _quote(text: str) -> str:
    """A person's or an agent's own sentence, quoted and punctuated once.

    These are written by somebody and usually end in a full stop already;
    ``"…finish.".`` is the kind of detail a reader stops on, so the closing
    punctuation goes inside the quotation and is not added twice.
    """
    written = text.strip()
    return f'"{written}"' if written.endswith((".", "!", "?")) else f'"{written}."'


async def _proposal_change(
    proposals: RecipeProposalsRepository, row: Any, profile_labels: dict[int, str]
) -> str:
    """The proposed change as the log renders a version's own, or the bare names.

    Through the same renderer the experiment log uses, so a change reads the
    same before and after the person answers. When the version it was made
    against has gone, the named groups are what is left to say.
    """
    base = await proposals.recipes.get_version(row.base_version_id)
    preview = await proposals.preview(row)
    if base is None or preview is None:  # pragma: no cover - the base is a reference
        return ", ".join(row.changed) or "nothing"
    labels = {
        **profile_labels,
        **{
            version.profile_version_id: version.profile_label
            for version in (base, preview)
            if version.profile_version_id is not None and version.profile_label
        },
    }
    return _changes(version_changes(preview, base, labels))


def _proposal_prediction(row: Any) -> str:
    against = (
        f" (compared to {row.compares_to_version_label})"
        if row.compares_to_version_label
        else " (compared to nothing)"
    )
    combined = (
        f" Two things move together because: {_quote(row.combined_reason)} So whatever "
        "happens, the prediction cannot say which of them did it."
        if row.combined_reason
        else ""
    )
    return f"Prediction{against}: {_quote(row.prediction)}{combined}"


def _decided_line(row: Any, current: RecipeVersionRow) -> str:
    """How it was answered, in the words that are useful next time."""
    if row.status == "accepted":
        return (
            f"They accepted it; it is {row.resulting_version_label}. Its own prediction is in the "
            "ledger below."
        )
    if row.status == "declined":
        note = (
            f' They said: "{_cut(row.decline_note.strip(), NOTE_CHARS)}"'
            if row.decline_note
            else ""
        )
        return (
            f"They declined it.{note} A declined proposal is information about what they want, "
            "not something to send again."
        )
    return (
        f"Nobody answered it: the Recipe moved on to {current.version_label} before they did, so "
        f"it "
        "was never applied and it is not waiting for anything. Propose afresh if the change "
        "still makes sense against what is being brewed now."
    )


# ── the grade ────────────────────────────────────────────────────────


async def _grade_block(db: Database, recipe_id: int, version: RecipeVersionRow) -> list[str]:
    """What this conversation proposed as the version's outcome, and what the person did.

    **This version's only.** A grade the agent proposed is words until the
    person accepts it, and nothing an agent graded reaches a later conversation
    unless they did: so a waiting or dismissed grade is rendered here, in the
    conversation of the version it grades, so the agent does not repeat itself,
    and appears nowhere else — not in the ledger, the track record, another
    version's context or any tool's output, all of which read recorded outcomes
    only. Nothing is rendered when this version has had no grade proposed, so an
    experiment nobody has graded reads as it always did.
    """
    outcomes = OutcomeProposalsRepository(db)
    waiting = await outcomes.waiting_for_version(version.id)
    if waiting is not None:
        lines = [
            "A GRADE YOU PROPOSED IS WAITING FOR THE PERSON",
            f"You proposed {_grade_words(waiting)}. They have not answered it yet. Nothing is "
            f"recorded: {version.version_label}'s outcome is still {_recorded_words(version)}.",
        ]
        if waiting.counted_shots_now > waiting.counted_shots:
            more = waiting.counted_shots_now - waiting.counted_shots
            lines.append(
                f"{_plural(more, 'shot')} counted since you wrote it; if they change the "
                "picture, propose the grade again and it replaces this one."
            )
        lines.append(
            "Talk about it — do not propose it again unless you have a reason. "
            + (
                "If you propose the next version while it waits, accepting that version records "
                "this grade."
                if version.outcome is None
                else "The outcome is already recorded, so accepting a next version does not "
                "record this grade: it is answered on its own card."
            )
        )
        return lines
    last = await outcomes.last_answered(version.id)
    if last is None:
        return []
    return [
        "THE LAST ANSWER TO YOUR GRADE",
        f"You proposed {_grade_words(last)}. {_grade_answer(last, version)}{_since(last, version)}",
    ]


def _grade_words(row: OutcomeProposalRow) -> str:
    return (
        f"{_OUTCOMES[row.outcome]}, on {_plural(row.counted_shots, 'counted shot')}"
        f" ({_quote(_cut(row.note.strip(), NOTE_CHARS * 2))})"
    )


def _recorded_words(version: RecipeVersionRow) -> str:
    if version.outcome is None:
        return "open"
    return f"{_OUTCOMES[version.outcome]}, as the person recorded it"


def _since(row: OutcomeProposalRow, version: RecipeVersionRow) -> str:
    """What the person did to the outcome after answering, when it no longer says what they did.

    The answer above is a record of the press; the person can change the outcome by hand
    afterwards, and a sentence that says "recorded as Held" must not outlive that.
    """
    if row.status not in ("accepted", "changed"):
        return ""
    recorded = row.outcome if row.status == "accepted" else row.recorded_outcome or row.outcome
    if version.outcome == recorded:
        return ""
    now = "open again" if version.outcome is None else _OUTCOMES[version.outcome]
    return f" The outcome has since been recorded as {now}."


def _grade_answer(row: OutcomeProposalRow, version: RecipeVersionRow) -> str:
    if row.status == "accepted":
        return f"They accepted it: the outcome is recorded as {_OUTCOMES[row.outcome]}."
    if row.status == "changed":
        instead = _OUTCOMES[row.recorded_outcome or row.outcome]
        return (
            f"They recorded {instead} instead: that is the outcome of this version, and where "
            "it differs from yours they weighed something you could not see."
        )
    note = (
        f' They said: "{_cut(row.decision_note.strip(), NOTE_CHARS)}"' if row.decision_note else ""
    )
    if version.outcome is not None:
        # "Stays" only when the outcome on record was there when they dismissed and nobody has
        # recorded one since: every record moves `outcome_at`, so an outcome recorded after the
        # dismissal (a first one, or a change) is told as recorded since, never as kept.
        kept = (
            version.outcome_at is not None
            and row.decided_at is not None
            and version.outcome_at < row.decided_at
        )
        recorded = _OUTCOMES[version.outcome]
        told = (
            f"Nothing changed: the outcome stays recorded as {recorded}."
            if kept
            else f"The outcome has since been recorded as {recorded}."
        )
        return (
            f"They dismissed it.{note} {told} A dismissed grade is information about what they "
            "want, not something to send again."
        )
    return (
        f"They dismissed it.{note} Nothing is recorded, and the outcome is still open until "
        "they grade it; a dismissed grade is information about what they want, not something "
        "to send again."
    )


# ── the ledger ───────────────────────────────────────────────────────


def _ledger(
    versions: Sequence[RecipeVersionRow],
    dead_ends: set[int],
    labels: dict[int, Any],
    this: RecipeVersionRow,
    by_id: dict[int, RecipeVersionRow],
    profile_labels: dict[int, str],
    averages: Mapping[int, RecipeTrendVersion],
) -> list[str]:
    """Every version, oldest first, one line each — budgeted from the old end.

    The rule, in full, because it is a rule and not a "whatever fits": the
    newest :data:`LEDGER_VERSIONS` are written out; **this version and the one
    its prediction is compared against are never dropped**, whatever their age,
    because the conversation is about exactly those two; everything dropped is
    summarised as counts. A Recipe that has not run past the budget reads as the
    whole ledger, which is the ordinary case.
    """
    # Oldest first by when they were made; every one is written out by its name.
    oldest_first = _oldest_first(versions)
    kept = {version.id for version in oldest_first[-LEDGER_VERSIONS:]}
    kept.add(this.id)
    if this.compares_to_version_id is not None:
        kept.add(this.compares_to_version_id)
    dropped = [version for version in oldest_first if version.id not in kept]

    lines = ["THE EXPERIMENT SO FAR (oldest first)"]
    if dropped:
        lines.append(_dropped_line(dropped, oldest_first))
    lines += [
        _ledger_line(version, dead_ends, labels, this, by_id, profile_labels, averages)
        for version in oldest_first
        if version.id in kept
    ]
    lines.append(_track_record_line(versions))
    return lines


def _oldest_first(versions: Iterable[RecipeVersionRow]) -> list[RecipeVersionRow]:
    """By `created_at`; the row id only breaks a tie and is never shown."""
    return sorted(versions, key=lambda version: (version.created_at, version.id))


def _dropped_line(dropped: Sequence[RecipeVersionRow], every: Sequence[RecipeVersionRow]) -> str:
    """The versions the budget left out, named exactly.

    Named rather than spanned: the two the budget never drops sit inside the
    old end of the Recipe, so "v1 to v13" would claim to have summarised versions
    that are written out three lines below it.
    """
    counted: dict[str, int] = {}
    for version in dropped:
        counted[version.outcome_state] = counted.get(version.outcome_state, 0) + 1
    states = ", ".join(
        f"{count} {_OUTCOMES[state].split(' —')[0]}" for state, count in sorted(counted.items())
    )
    return (
        f"- Not written out here: {_ranges(dropped, every)} "
        f"({len(dropped)} versions: {states}). get_recipe has them all."
    )


def _ranges(versions: Iterable[RecipeVersionRow], every: Sequence[RecipeVersionRow]) -> str:
    """ "v1, v1.3 to v2.1, v3" — versions made one after another collapsed, in order.

    "One after another" is by when they were made among **all** the Recipe's
    versions (``every``, oldest first), so a span reads from its first version's
    name to its last's and covers every version made between them, minor or
    major.
    """
    position = {version.id: index for index, version in enumerate(every)}
    ordered = sorted(
        {version.id: version for version in versions}.values(), key=lambda v: position[v.id]
    )
    spans: list[tuple[RecipeVersionRow, RecipeVersionRow]] = []
    for version in ordered:
        if spans and position[version.id] == position[spans[-1][1].id] + 1:
            spans[-1] = (spans[-1][0], version)
        else:
            spans.append((version, version))
    return ", ".join(
        start.version_label if start is end else f"{start.version_label} to {end.version_label}"
        for start, end in spans
    )


def _ledger_line(
    version: RecipeVersionRow,
    dead_ends: set[int],
    labels: dict[int, Any],
    this: RecipeVersionRow,
    by_id: dict[int, RecipeVersionRow],
    profile_labels: dict[int, str],
    averages: Mapping[int, RecipeTrendVersion],
) -> str:
    """One version: what it changed, what it produced, and how it was graded.

    The **change**, not the recipe: a ledger of full recipes is fifteen lines
    that differ in one number each, and what a reader — or a model looking for
    what has already been tried — is after is the difference. The first version
    has no parent to differ from, so it carries its recipe; this version's and
    the compared version's own recipes are written out in full above.

    What it **produced** is the version's means over its counted shots, the same
    numbers `get_recipe`'s trajectory serves (:func:`_averages`), so the first
    question about a change ("did it move anything?") needs no tool call.

    The outcome carries **its note**. The note is the only place the reason a
    past experiment failed is written down, and it is the thing that stops the
    same change being proposed again.
    """
    counts = labels.get(version.id)
    shots = (
        _plural(version.shot_count, "shot")
        + (
            f" ({counts.good} Good, {counts.neutral} Neutral, {counts.bad} Bad, "
            f"{counts.discarded} Discarded)"
            if counts is not None and version.shot_count
            else ""
        )
        if version.shot_count
        else "no shots"
    )
    note = str(version.outcome_note or "").strip()
    prediction = (
        f"predicted{_against(version)}: {version.prediction} → "
        f"{_OUTCOMES[version.outcome_state]}" + (f' — "{note[:NOTE_CHARS]}"' if note else "")
        if version.prediction
        else "no prediction"
    )
    marks = "".join(
        [
            " (dead end)" if version.id in dead_ends else "",
            " ← this version" if version.id == this.id else "",
            f" ← what {this.version_label} is compared against"
            if version.id == this.compares_to_version_id
            else "",
        ]
    )
    parent = by_id.get(version.parent_version_id or 0)
    changed = (
        _changes(version_changes(version, parent, profile_labels))
        if parent is not None
        else _recipe(version, profile=False)
    )
    parts = [
        f"{version.version_label}{marks}",
        changed,
        *([f"restores {version.restores_version_label}"] if version.restores_version_label else []),
        shots,
        *_averages(version, averages.get(version.id)),
        prediction,
    ]
    # Separated by a middle dot rather than by full stops: an intent is the
    # person's own sentence and usually ends in one already, and "Filler 3.."
    # is the kind of detail a reader stops on.
    return f"- {' · '.join(parts)}"


def _averages(version: RecipeVersionRow, trend: RecipeTrendVersion | None) -> list[str]:
    """The ledger's "what did it do" part: means over counted shots, or why there are none.

    Means only, no spread per version (the spread block is the yardstick). A
    mean over fewer shots than the version has says how many it is over, so a
    rating from one shot of five is not read as five. A mean nothing recorded
    (no scale, nobody rated, no pressure sensor) is left out, not written as a zero.
    """
    if trend is None or not version.shot_count:
        return []
    if not trend.counted_shots:
        return ["no counted shots"]
    over = trend.averaged_over
    ratio = f"1:{trend.avg_ratio:.2f}" if trend.avg_ratio is not None else None
    # (value, how many shots it is over, written form), in the order the vocabulary lists them.
    means: list[tuple[str, int, str | None]] = [
        (
            "shot time",
            over.duration_s,
            None if trend.avg_duration_s is None else f"{trend.avg_duration_s:.1f} s",
        ),
        (
            "yield",
            over.yield_g,
            None if trend.avg_yield_g is None else f"{trend.avg_yield_g:.1f} g",
        ),
        ("ratio", over.ratio, ratio),
        (
            "rating",
            over.rating,
            None if trend.avg_rating is None else f"{trend.avg_rating:.1f}",
        ),
        (
            "first puck flow",
            over.first_drip_s,
            None if trend.avg_first_drip_s is None else f"{trend.avg_first_drip_s:.1f} s",
        ),
    ]
    shown = [(label, n, text) for label, n, text in means if text is not None]
    if not shown:
        return ["counted shots recorded no values"]
    counts = {n for _, n, _ in shown}
    if len(counts) == 1 and (only := counts.pop()) < version.shot_count:
        # Every mean rests on the same few shots: say so once, not five times.
        return [
            f"averages over {only} counted {'shot' if only == 1 else 'shots'}: "
            + ", ".join(f"{label} {text}" for label, _, text in shown)
        ]
    parts = [
        f"{label} {text}" + (f" (over {n})" if n < version.shot_count else "")
        for label, n, text in shown
    ]
    return ["averages over counted shots: " + ", ".join(parts)]


def _against(version: RecipeVersionRow) -> str:
    return (
        f" against {version.compares_to_version_label}" if version.compares_to_version_label else ""
    )


def _track_record_line(versions: Sequence[RecipeVersionRow]) -> str:
    record = track_record(versions)
    return (
        f"Track record: {record.held} of {record.graded} graded predictions held "
        f"({record.partly_held} partly, {record.failed} failed, "
        f"{record.inconclusive} inconclusive); {record.open} open, "
        f"{record.no_prediction} with no prediction."
    )


# ── the spread and the evidence ──────────────────────────────────────


def _spread_block(spreads: dict[SpreadMeasure, Spread]) -> list[str]:
    """How much this Recipe's shots vary when nothing in the recipe changed."""
    lines = [
        "HOW MUCH THIS RECIPE VARIES WHEN NOTHING CHANGED",
        "This is the yardstick. A difference smaller than it is not a result.",
    ]
    if not any(spreads[measure].recorded for measure in SPREAD_MEASURES):
        # A Recipe with no counted shots records nothing, and a heading with
        # nothing under it reads as a bug rather than as "not yet". The floors
        # are what a difference would be held against the moment there is one.
        floors = ", ".join(
            f"{_MEASURES[measure].label} {_fine(measure, MEASURE_FLOORS[measure])}{_unit(measure)}"
            for measure in SPREAD_MEASURES
        )
        lines.append(
            "Nothing is measured yet: this Recipe has no shots that count. Until it has, a "
            f"difference is held against these floors — {floors}."
        )
        return lines
    for measure in SPREAD_MEASURES:
        spread = spreads[measure]
        term = _MEASURES[measure]
        if not spread.recorded:
            continue
        if spread.measured and spread.value is not None:
            groups = spread.shots - spread.degrees_of_freedom
            lines.append(
                f"- {term.label}: ±{_number(measure, spread.value)}{_unit(measure)}, from "
                f"{_plural(spread.shots, 'repeat shot')} at {_plural(groups, 'setting')}."
            )
        else:
            lines.append(
                f"- {term.label}: not measured yet — a difference is held against "
                f"{_fine(measure, spread.floor)}{_unit(measure)} until it is."
            )
    return lines


def _evidence_block(
    evidence: VersionEvidence, version: RecipeVersionRow, compared: RecipeVersionRow | None
) -> list[str]:
    """This version's shots against the compared version's, measure by measure."""
    this_label = version.version_label
    other_label = compared.version_label if compared is not None else "nothing"
    lines = [
        f"THE EVIDENCE FOR {this_label} AGAINST {other_label}",
        "Every counted shot of both versions, never a chosen one.",
        "",
        f"| measure | {this_label} | {other_label} | difference | verdict |",
        "| --- | --- | --- | --- | --- |",
    ]
    lines += [_evidence_row(row) for row in evidence.measures]
    lines += ["", _counts_line(this_label, evidence.this)]
    if evidence.other is not None:
        lines.append(_counts_line(evidence.other.version_label, evidence.other))
    else:
        lines.append(
            "This version is compared against nothing: grade its prediction on the numbers "
            "it states."
        )
    return lines


def _evidence_row(row: MeasureEvidence) -> str:
    term = _MEASURES[row.measure]
    mine = _side(row.measure, row.this.mean, row.this.n)
    theirs = "—" if row.other is None else _side(row.measure, row.other.mean, row.other.n)
    if row.difference is None or row.yardstick is None:
        verdict = "nothing to compare"
        difference = "—"
    else:
        difference = f"{_signed(row.measure, row.difference)}{_unit(row.measure)}"
        held = f"{_fine(row.measure, row.yardstick)}{_unit(row.measure)}"
        verdict = (
            f"beyond the spread (held against {held})"
            if row.verdict == "beyond"
            else f"inside the spread (held against {held})"
        )
    return f"| {term.label} | {mine} | {theirs} | {difference} | {verdict} |"


def _side(measure: SpreadMeasure, mean: float | None, n: int) -> str:
    if mean is None or n == 0:
        return "nothing recorded"
    return f"{_number(measure, mean)}{_unit(measure)} over {_plural(n, 'shot')}"


def _counts_line(label: str, counts: Any) -> str:
    return (
        f"{label}: {_plural(counts.shots, 'counted shot')} — {counts.sour} sour, {counts.balanced} "
        f"balanced, {counts.bitter} bitter; {counts.good} Good, {counts.neutral} Neutral, "
        f"{counts.bad} Bad, {counts.unrated} unrated."
    )


# ── the shots ────────────────────────────────────────────────────────


async def _shots_block(
    db: Database,
    recipe_id: int,
    version: RecipeVersionRow,
    *,
    recent: int,
    tiers: Mapping[str, Tier],
    curve_points: int,
) -> list[str]:
    """This version's newest shots, counted or not, each in its base information.

    Only this version's: the compared-to version is in the evidence table and
    the gold standard, which are aggregates over every counted shot, and any
    one of its shots is a search away. A shot that does not count is written
    out like the rest — "when did it go wrong" is a question it is part of the
    answer to — and says so on its own line.
    """
    rows = await RecipesRepository(db).recipe_shots(recipe_id, version_id=version.id, limit=recent)
    # The samples only when a person moved a curve channel into base: at the
    # default tiers the opening context carries no curve and reads none.
    shots = await load_shots(
        db, [row.shot_id for row in rows], samples=needs_samples("base", tiers)
    )
    number = version.version_label
    if not shots:
        return [f"THE SHOTS OF {number}", "- none yet."]
    total = max(version.shot_count, len(shots))
    if total > len(shots):
        heading = f"THE LAST {len(shots)} OF {total} SHOTS OF {number} (newest first)"
        rest = (
            f"The other {total - len(shots)} of {number}'s shots, and every other version's, "
            "are a list_recipe_shots search away"
        )
    else:
        heading = (
            f"THE ONLY SHOT OF {number}"
            if total == 1
            else f"ALL {total} SHOTS OF {number} (newest first)"
        )
        rest = "Every other version's shots are a list_recipe_shots search away"
    lines = [
        heading,
        f"Each in its base information. {rest}; get_shot_extended adds any one shot's "
        "diagnostics, phases and curve.",
        # The ids, so "is this shot already here?" is a look at one line and not a scan of
        # the shots below: an agent that re-read shots it had been handed spent its tool
        # calls (and, through a CLI, every later request) on the same text twice.
        "Shots written out below: " + ", ".join(str(facts.shot_id) for facts in shots) + ".",
    ]
    for facts in shots:
        lines += ["", render_shot(facts, "base", tiers, curve_points=curve_points)]
    return lines


# ── the gold standard ────────────────────────────────────────────────


def _gold_standard(
    counted: Sequence[Any], versions: Sequence[RecipeVersionRow], dead_ends: set[int]
) -> list[str]:
    """What good has looked like in this Recipe: the Good shots still on the line.

    A Good shot is one rated four or five stars and not discarded (a discarded shot is not in the
    counted shots, and the band is the shared rule's). On the live line only, because a
    Good shot under a version a roll back stepped over is a cup somebody liked on a branch
    nobody is brewing any more — worth finding with `list_recipe_shots`, not worth holding
    a Bad shot up against.
    """
    live = {version.id for version in versions if version.id not in dead_ends}
    keeps = [shot for shot in counted if shot.band == "good" and shot.version_id in live]
    if not keeps:
        return [
            "THE GOLD STANDARD",
            "No shot on the line being brewed is Good yet (rated 4 or 5 stars), "
            "so there is no target to compare a Bad shot against.",
        ]
    # In the order they were made, each by its name.
    by_id = {version.id: version for version in versions}
    ids = sorted({shot.version_id for shot in keeps}, key=lambda i: (by_id[i].created_at, i))
    names = [by_id[i].version_label for i in ids]
    averages = [
        f"{_MEASURES[measure].label.lower()} {_number(measure, _mean(keeps, measure))}"
        f"{_unit(measure)}"
        for measure in SPREAD_MEASURES
        if _mean(keeps, measure) is not None
    ]
    return [
        "THE GOLD STANDARD",
        f"{_plural(len(keeps), 'Good shot')} on the line being brewed, on "
        f"{', '.join(names)}. "
        f"Their averages: {', '.join(averages)}.",
        "That is what good has tasted like here. A Bad shot is compared with it.",
    ]


def _mean(shots: Sequence[Any], measure: SpreadMeasure) -> float | None:
    values = [value for shot in shots if (value := shot.measure(measure)) is not None]
    return sum(values) / len(values) if values else None


# ── the insights ─────────────────────────────────────────────────────


async def _insights_block(db: Database, row: RecipeRow) -> list[str]:
    """The confirmed insights that apply: this Recipe's own first, then the general ones.

    Bounded because this is the one section whose length is not a property of
    the Recipe: a kitchen that has been confirming insights for a year would push
    the experiment itself out of the model's attention with a wall of prose
    about beans. Within each kind the newest come first, because they are the ones
    that supersede the others; the rest are a sentence and a tool call away.

    The Recipe's own insights come before the general ones because that is the
    order in which one of them can say a general one does not hold here and be
    believed. So the cut drops general insights first, and a Recipe's own are cut
    only when they alone exceed the limit. Both the order and the cut are fixed so
    the same archive renders the same text.
    """
    insights = await _insights(db, row)
    if not insights:
        return ["CONFIRMED INSIGHTS THAT APPLY HERE", "- none yet."]
    own = sorted((item for item in insights if item.recipe_id is not None), key=_newest)
    general = sorted((item for item in insights if item.recipe_id is None), key=_newest)
    shown_own = own[:INSIGHTS_SHOWN]
    shown_general = general[: INSIGHTS_SHOWN - len(shown_own)]
    lines = [
        "CONFIRMED INSIGHTS THAT APPLY HERE",
        "This Recipe's own insights first; where one contradicts a general insight below it, "
        "this Recipe's wins.",
        *(f"- {item.render(text_chars=INSIGHT_CHARS)}" for item in [*shown_own, *shown_general]),
    ]
    left_own = len(own) - len(shown_own)
    left_general = len(general) - len(shown_general)
    left_out = [
        f"{count} more {kind}"
        for count, kind in (
            (
                left_own,
                "insight of this Recipe's own"
                if left_own == 1
                else "insights of this Recipe's own",
            ),
            (left_general, "general insight" if left_general == 1 else "general insights"),
        )
        if count
    ]
    if left_out:
        one = left_own + left_general == 1
        lines.append(
            f"- and {' and '.join(left_out)} that {'applies' if one else 'apply'} here; "
            f"get_insights lists {'it' if one else 'them'}."
        )
    return lines


def _newest(item: InsightRow) -> int:
    """Sort key for newest first: the highest id first."""
    return -item.id


def _cut(text: str, limit: int) -> str:
    """Text at its cap, with an ellipsis so a reader can see it was cut."""
    return text if len(text) <= limit else text[:limit].rstrip() + "…"


async def _insights(db: Database, row: RecipeRow) -> list[Any]:
    """Through the one selection, so the chat and the Recipe page cannot disagree."""
    return await InsightsRepository(db).for_recipe(row.id)


async def _proposed_insights_block(db: Database, thread_id: int | None) -> list[str]:
    """What this conversation proposed as insights, and what the person did with each.

    **This conversation's only** (keyed by the thread that wrote it): a waiting
    insight is not evidence, and a dismissed one reaches no prompt except the
    conversation that proposed it, which is told so that it does not offer it
    again. An added insight is also in the confirmed list above; here it is said
    to have been added.
    """
    if thread_id is None:
        return []
    proposed = await InsightsRepository(db).proposed_in(thread_id)
    if not proposed:
        return []
    lines = ["INSIGHTS YOU PROPOSED IN THIS CONVERSATION"]
    for item in proposed:
        if item.dismissed:
            state = "dismissed by the person — do not offer it again"
        elif item.confirmed:
            state = (
                "added by the person, and it replaced the old insight, which was deleted — it "
                "is in the confirmed list above"
                if item.replaced == "deleted"
                else "added by the person; the insight it was meant to replace had already "
                "changed, so nothing was deleted — it is in the confirmed list above"
                if item.replaced == "old_changed"
                else "added by the person — it is in the confirmed list above"
            )
        else:
            state = "waiting: the person has not answered, so it is not evidence yet"
            if item.replaces_id is not None:
                state += f"; adding it would delete #{item.replaces_id}"
            elif item.replaced == "old_changed":
                state += "; the insight it was meant to replace is already gone"
        lines.append(f"- {_cut(item.text, INSIGHT_CHARS)} ({state})")
    return lines


GENERAL_INSIGHTS_TITLE = "GENERAL INSIGHTS FROM THIS CONVERSATION"


async def general_insights_block(db: Database, thread_id: int | None) -> list[str]:
    """What this conversation asked to keep as general insights, or saved from the person's
    messages, and what became of each.

    **One function for the three opening contexts** (Recipe, design and General), placed after
    everything that does not change from turn to turn. **This conversation's only.** One line per
    request or saved message: waiting (nothing is saved, it is not evidence), added by the person
    (with their changes when the words or scope differ from what was asked), dismissed, saved by
    the person from their message, or deleted since. A deleted insight has no text left to quote,
    so its line says only that. A thread with none gets no block.
    """
    if thread_id is None:
        return []
    insights = InsightsRepository(db)
    rows = await insights.requests_in(thread_id)
    asked = await ChatRepository(db).requested_general_insights(thread_id)
    if not rows and not asked:
        return []
    by_id = {row.id: row for row in rows}
    lines = [GENERAL_INSIGHTS_TITLE]
    for insight_id in sorted({*by_id, *asked}):
        row = by_id.get(insight_id)
        if row is None:
            # Gone: no text is left to quote.
            lines.append(f"- #{insight_id} was deleted since")
            continue
        text = _cut(row.text, INSIGHT_CHARS)
        scope = row.scope.label()
        # Whether Add would still delete the insight this one replaces: the same rule the card
        # reads (an added general insight).
        old = None if row.replaces_id is None else await insights.get(row.replaces_id)
        replaceable = old is not None and old.is_added_general
        state = _request_state(row, asked.get(insight_id), replaceable=replaceable)
        lines.append(f"- #{row.id} [{scope}] {text} ({state})")
    return lines


def _request_state(row: Any, asked: dict[str, Any] | None, *, replaceable: bool = False) -> str:
    """What became of one request or saved message, read from the row and nothing else.

    ``asked`` is what the agent proposed (from the stored result of its call), when its result
    was stored; it is used to say whether the person's Add changed the words or the scope, and
    which insight a replacement named (the row forgets that once it is added). A line never
    claims more than the row does: a row that is not added is never "saved".
    """
    old = None if asked is None else asked.get("replaces_id")
    if row.dismissed:
        return "dismissed by the person — do not ask for it again"
    if row.confirmed:
        if asked is not None:
            changed = (
                collapsed(row.text) != collapsed(str(asked["text"]))
                or row.scope.stated() != asked["scope"]
            )
            added = "added by the person" + (" with their changes" if changed else "")
            if row.replaced == "deleted":
                return added + (
                    f", replaced #{old}" if old is not None else ", replaced the old one"
                )
            if row.replaced == "old_changed" and old is not None:
                return added + f"; #{old} had already changed or gone, so nothing was replaced"
            return added
        if row.from_message_id is not None:
            return "saved by the person from their message: it is a general insight now"
        return "added by the person"
    if row.updated_at == row.created_at:
        waiting = "waiting: the person has not pressed Add, so nothing is saved yet"
        if row.replaces_id is not None and replaceable:
            return waiting + f", replacing #{row.replaces_id}"
        named = row.replaces_id if row.replaces_id is not None else old
        if named is not None:
            # The card's own words: Add will add this one and delete nothing.
            return (
                waiting
                + f"; #{named} has changed or gone since: adding this will not delete anything"
            )
        return waiting
    # Not added now, yet touched since it was made: taken back after an Add, or edited on the
    # Knowledge page without one. Either way it is not saved and reaches no prompt.
    return (
        "not added now: the person took it back or has not added it since changing it, so "
        "nothing is saved and it reaches no prompt"
    )


async def _proposed_deletions_block(db: Database, thread_id: int | None) -> list[str]:
    """What this conversation proposed deleting, and what the person did with each.

    **This conversation's only.** A kept one says only that it was kept (the person's
    answer, with nothing to argue with); one whose insight went another way first
    says it is already gone. An answered one stays here so the conversation does not
    propose it again, and the text is the one the card showed: nothing else of a
    deleted insight is read anywhere.
    """
    if thread_id is None:
        return []
    proposed = await InsightDeletionsRepository(db).proposed_in(thread_id)
    if not proposed:
        return []
    lines = ["INSIGHT DELETIONS YOU PROPOSED IN THIS CONVERSATION"]
    for item in proposed:
        # A stale one says why, from the one place that knows: the insight was deleted, or it is
        # still there but its words changed or it was taken back, and nothing was deleted.
        # Where it still is depends on the kind: the Knowledge page lists general insights only.
        place = "the Knowledge page" if item.recipe_id is None else "this Recipe's page"
        stale = (
            "already gone, nothing to do"
            if item.stale_cause == "deleted"
            else "the insight was changed or taken back since you asked, so nothing was deleted; "
            f"it is still on {place}"
        )
        state = {
            "deleted": "deleted by the person",
            "kept": "kept by the person",
            "stale": stale,
        }.get(item.status, "waiting: nothing is deleted until the person presses Delete")
        # The number is there while the insight is: once it is gone, only the text is.
        number = "" if item.insight_id is None else f"#{item.insight_id} "
        # A proposal whose insight went another way has lost its copy of the text.
        text = _cut(item.insight_text, INSIGHT_CHARS) or "an insight that has since been removed"
        # A general insight's deletion has no Recipe, whichever conversation proposed it.
        kind = "general; " if item.recipe_id is None else ""
        lines.append(f"- {number}{text} ({kind}{state})")
    return lines


# ── formatting ───────────────────────────────────────────────────────


def _number(measure: SpreadMeasure, value: float | None) -> str:
    """A mean or a spread, at the precision the measure is read in."""
    return "—" if value is None else f"{value:.{_MEASURES[measure].decimals}f}"


def _signed(measure: SpreadMeasure, value: float) -> str:
    """A difference, with its sign and at the difference precision.

    The sign is half of what a prediction claimed, and the precision is the one
    the verdict was decided at — "+2.5 s" beside "held against 2.00 s" reads as
    two different measurements of the same thing.
    """
    return f"{value:+.{_MEASURES[measure].difference_decimals}f}"


def _fine(measure: SpreadMeasure, value: float) -> str:
    """A yardstick or a floor: one decimal finer, as everywhere else."""
    return f"{value:.{_MEASURES[measure].difference_decimals}f}"


def _unit(measure: SpreadMeasure) -> str:
    unit = _MEASURES[measure].unit
    return f" {unit}" if unit else ""


def thread_title_from(message: str) -> str:
    """A thread's name, taken from its first message.

    The first sentence, capped. Naming a thread is a chore nobody does, and an
    untitled list of twenty conversations is unusable; the user can rename it.
    """
    collapsed = " ".join(message.split())
    if not collapsed:
        return "New conversation"
    for stop in (". ", "? ", "! "):
        head, sep, _ = collapsed.partition(stop)
        if sep and len(head) >= 12:
            collapsed = head + sep.strip()
            break
    return collapsed[:80].rstrip() + ("…" if len(collapsed) > 80 else "")
