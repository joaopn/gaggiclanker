"""`propose_outcome`: the agent's grade of the conversation's own version, as a card.

Through the dispatcher, like the other tools, because that is what the chat and
the stdio server both use. What these pin: it grades the conversation's own
version and no other, it records nothing, every refusal has a sentence of its
own, and it exists in a Recipe's conversation only.
"""

from __future__ import annotations

from typing import Any

from gaggiclanker.chat.context import opening_context
from gaggiclanker.db.repos.judgements import JudgementsRepository, JudgementWrite
from gaggiclanker.db.repos.outcome_proposals import (
    OutcomeProposalsRepository,
    OutcomeProposalWrite,
)
from gaggiclanker.db.repos.recipe_proposals import ProposalWrite, RecipeProposalsRepository
from gaggiclanker.db.repos.recipes import RecipesRepository, RecipeVersionPatch, RecipeVersionRow
from gaggiclanker.settings_service import SettingsService
from gaggiclanker.tools.registry import ToolContext, registry
from gaggiclanker.tools.scope import ToolScope
from tests.recipes.conftest import make_shot
from tests.review.conftest import Fixture
from tests.tools.conftest import _context

NOTE = "Time held at 31 s against 28 s; the sourness did not move; the yield held at 36 g."


async def call(ctx: ToolContext, name: str, **arguments: Any) -> dict[str, Any]:
    outcome = await registry.dispatch(ctx, name, arguments)
    assert outcome.ok, outcome.data
    return outcome.data


async def refuse(ctx: ToolContext, name: str, **arguments: Any) -> dict[str, Any]:
    outcome = await registry.dispatch(ctx, name, arguments)
    assert not outcome.ok
    return outcome.data


async def _predicted_version(archive: Fixture, *, shots: int = 1) -> RecipeVersionRow:
    """A version with a prediction and ``shots`` Good shots filed under it."""
    recipes = RecipesRepository(archive.db)
    version = await recipes.add_version(
        archive.recipe_id,
        RecipeVersionPatch.model_validate(
            {
                "intent": "one click finer",
                "grind_setting": "21",
                "prediction": "Expect two seconds longer and less sour.",
                "compares_to_version_id": None,
            }
        ),
    )
    assert version is not None
    for number in range(shots):
        shot_id = await make_shot(archive.db, f"0009{number:02d}")
        assert await recipes.assign_shot(shot_id, version.id)
        await JudgementsRepository(archive.db).upsert(
            shot_id, JudgementWrite.model_validate({"rating": 4})
        )
    return version


def _in_version(
    archive: Fixture,
    settings: SettingsService,
    version: RecipeVersionRow,
    thread_id: int | None = None,
) -> ToolContext:
    ctx = _context(archive, settings, ToolScope.for_thread(archive.recipe_id, version.id))
    ctx.thread_id = thread_id
    return ctx


async def test_it_writes_a_waiting_card_and_records_nothing(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _predicted_version(archive, shots=2)
    ctx = _in_version(archive, settings, version)

    data = await call(ctx, "propose_outcome", outcome="partly_held", note=NOTE)

    assert (data["status"], data["outcome"], data["counted_shots"]) == (
        "proposed",
        "partly_held",
        2,
    )
    assert data["version"] == version.version_label
    assert "Nothing is recorded until the person accepts it" in data["note"]
    assert "2 counted shots" in data["note"]
    # Rule 1, at the tool: the version's outcome is untouched.
    read = await RecipesRepository(archive.db).get_version(version.id)
    assert read is not None and read.outcome is None and read.outcome_state == "open"
    waiting = await OutcomeProposalsRepository(archive.db).waiting_for_version(version.id)
    assert waiting is not None and waiting.id == data["proposal_id"]


async def test_it_grades_the_conversations_own_version_and_no_other(
    archive: Fixture, settings: SettingsService
) -> None:
    """Rule 2. The version is the conversation's; there is no argument to name another."""
    other = await _predicted_version(archive)
    mine = await RecipesRepository(archive.db).add_version(
        archive.recipe_id,
        RecipeVersionPatch.model_validate(
            {"grind_setting": "20", "prediction": "Expect a little more body."}
        ),
    )
    assert mine is not None
    ctx = _in_version(archive, settings, other)

    spec = registry.get("propose_outcome")
    assert spec is not None
    assert set(spec.input_model.model_json_schema()["properties"]) == {"outcome", "note"}

    data = await call(ctx, "propose_outcome", outcome="held", note=NOTE)
    assert data["version"] == other.version_label
    proposals = OutcomeProposalsRepository(archive.db)
    assert await proposals.waiting_for_version(other.id) is not None
    assert await proposals.waiting_for_version(mine.id) is None


async def test_a_version_argument_is_not_accepted(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _predicted_version(archive)
    ctx = _in_version(archive, settings, version)
    outcome = await registry.dispatch(
        ctx, "propose_outcome", {"outcome": "held", "note": NOTE, "recipe_version_id": 1}
    )
    assert not outcome.ok


async def test_a_scope_with_no_version_grades_the_current_one(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _predicted_version(archive)
    ctx = _context(archive, settings, ToolScope.for_thread(archive.recipe_id))
    data = await call(ctx, "propose_outcome", outcome="held", note=NOTE)
    assert data["version"] == version.version_label


async def test_a_second_grade_replaces_the_first_and_says_so(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _predicted_version(archive)
    ctx = _in_version(archive, settings, version)
    first = await call(ctx, "propose_outcome", outcome="held", note=NOTE)
    second = await call(ctx, "propose_outcome", outcome="inconclusive", note=NOTE)

    assert first["replaced_waiting_grade"] is False
    assert second["replaced_waiting_grade"] is True
    waiting = await OutcomeProposalsRepository(archive.db).waiting_for_version(version.id)
    assert waiting is not None and waiting.id == second["proposal_id"]


async def test_the_proposal_names_the_conversation_it_came_from(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _predicted_version(archive)
    cursor = await archive.db.execute(
        "INSERT INTO chat_threads (title, recipe_id, recipe_version_id) VALUES ('v', ?, ?)",
        (archive.recipe_id, version.id),
    )
    ctx = _in_version(archive, settings, version, int(cursor.lastrowid or 0))
    await call(ctx, "propose_outcome", outcome="held", note=NOTE)
    waiting = await OutcomeProposalsRepository(archive.db).waiting_for_version(version.id)
    assert waiting is not None and waiting.thread_id == cursor.lastrowid


class TestRefusals:
    """Each refusal is an error value with a sentence of its own."""

    async def test_no_prediction_means_nothing_to_grade(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        first = (await RecipesRepository(archive.db).versions(archive.recipe_id))[0]
        ctx = _in_version(archive, settings, first)
        data = await refuse(ctx, "propose_outcome", outcome="held", note=NOTE)
        assert "has no prediction, so there is nothing to grade" in data["detail"]
        assert await OutcomeProposalsRepository(archive.db).for_recipe(archive.recipe_id) == []

    async def test_no_counted_shot_yet(self, archive: Fixture, settings: SettingsService) -> None:
        version = await _predicted_version(archive, shots=0)
        ctx = _in_version(archive, settings, version)
        data = await refuse(ctx, "propose_outcome", outcome="held", note=NOTE)
        assert "has no shot that counts yet" in data["detail"]

    async def test_an_outcome_outside_the_vocabulary(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        version = await _predicted_version(archive)
        ctx = _in_version(archive, settings, version)
        for bad in ("open", "no_prediction", "great"):
            data = await refuse(ctx, "propose_outcome", outcome=bad, note=NOTE)
            assert (
                "outcome must be one of held, partly_held, failed, inconclusive" in data["detail"]
            )

    async def test_a_note_under_twenty_characters(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        version = await _predicted_version(archive)
        ctx = _in_version(archive, settings, version)
        data = await refuse(ctx, "propose_outcome", outcome="held", note="it held")
        assert "A grade needs its reasons" in data["detail"]
        assert "at least 20 characters" in data["detail"]
        assert await OutcomeProposalsRepository(archive.db).for_recipe(archive.recipe_id) == []

    async def test_a_conversation_of_no_recipe_of_this_one(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        version = await _predicted_version(archive)
        cursor = await archive.db.execute("INSERT INTO chat_threads (title) VALUES ('general')")
        ctx = _in_version(archive, settings, version, int(cursor.lastrowid or 0))
        data = await refuse(ctx, "propose_outcome", outcome="held", note=NOTE)
        assert "not one of this Recipe's" in data["detail"]


class TestWhereItExists:
    async def test_it_is_absent_from_a_general_conversation(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        ctx = _context(archive, settings, ToolScope())
        outcome = await registry.dispatch(ctx, "propose_outcome", {"outcome": "held", "note": NOTE})
        assert outcome.status == "refused"
        assert "not available in a general conversation" in outcome.error

    async def test_it_is_absent_from_a_design_conversation(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        ctx = _context(archive, settings, ToolScope.for_thread(archive.recipe_id, designing=True))
        outcome = await registry.dispatch(ctx, "propose_outcome", {"outcome": "held", "note": NOTE})
        assert outcome.status == "refused"
        assert "designing a Recipe" in outcome.error


class TestTheNextChangeAfterAGrade:
    """The tool-side twins of the repository rule: the same sentence, the same unlock."""

    async def test_propose_recipe_version_is_refused_with_the_new_way_out(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        version = await _predicted_version(archive)
        ctx = _in_version(archive, settings, version)
        data = await refuse(
            ctx,
            "propose_recipe_version",
            reason="Two clicks finer.",
            grind_setting="20",
            prediction="Compared to the last one: two to four seconds longer and less sour.",
        )
        assert "Propose its outcome first (propose_outcome)" in data["detail"]
        assert "Recipe page" not in data["detail"]

    async def test_a_waiting_grade_unlocks_the_proposal_and_the_draft(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        version = await _predicted_version(archive)
        ctx = _in_version(archive, settings, version)
        await call(ctx, "propose_outcome", outcome="partly_held", note=NOTE)

        proposed = await call(
            ctx,
            "propose_recipe_version",
            reason="Two clicks finer.",
            grind_setting="20",
            prediction="Compared to the last one: two to four seconds longer and less sour.",
        )
        assert proposed["status"] == "proposed"
        # And nothing was recorded by proposing it.
        read = await RecipesRepository(archive.db).get_version(version.id)
        assert read is not None and read.outcome is None
        waiting = await RecipeProposalsRepository(archive.db).waiting(archive.recipe_id)
        assert waiting is not None

    async def test_the_draft_rule_is_the_same_rule(
        self, archive: Fixture, settings: SettingsService
    ) -> None:
        """`draft_profile` is blocked by an open outcome exactly as the proposal is."""
        from gaggiclanker.drafts.proposals import DraftProposals

        version = await _predicted_version(archive)
        ctx = _in_version(archive, settings, version)
        ctx.drafts = DraftProposals(archive.db, settings)
        arguments = {
            "base_version_id": archive.profile_version_id,
            "patch": {"temperature": 92},
            "reason": "A degree cooler.",
            "prediction": "Compared to the last one: less of the dry finish, and no slower.",
        }
        blocked = await refuse(ctx, "draft_profile", **arguments)
        assert "Propose its outcome first (propose_outcome)" in blocked["detail"]

        await call(ctx, "propose_outcome", outcome="held", note=NOTE)
        drafted = await call(ctx, "draft_profile", **arguments)
        assert drafted["status"] == "draft"


def test_the_description_says_when_a_grade_is_proposed_again() -> None:
    spec = registry.get("propose_outcome")
    assert spec is not None
    description = " ".join(spec.description.split())

    assert "Once the person has answered, call it again only when shots were counted" in description
    assert "accepting it replaces that outcome" in description


async def _recorded_inconclusive_then_two_more_shots(archive: Fixture) -> RecipeVersionRow:
    version = await _predicted_version(archive, shots=1)
    grades = OutcomeProposalsRepository(archive.db)
    first = await grades.create(
        archive.recipe_id,
        version.id,
        OutcomeProposalWrite.model_validate({"outcome": "inconclusive", "note": NOTE}),
    )
    assert first.proposal is not None
    assert (await grades.accept(archive.recipe_id, first.proposal.id)).refused is None
    recipes = RecipesRepository(archive.db)
    for number in range(2):
        shot_id = await make_shot(archive.db, f"0008{number:02d}")
        assert await recipes.assign_shot(shot_id, version.id)
        await JudgementsRepository(archive.db).upsert(
            shot_id, JudgementWrite.model_validate({"rating": 4})
        )
    return version


async def test_a_grade_again_on_a_recorded_outcome_is_not_recorded_by_accepting_a_version(
    archive: Fixture, settings: SettingsService
) -> None:
    """The real path: the outcome is recorded, so the next version's accept leaves it alone."""
    version = await _recorded_inconclusive_then_two_more_shots(archive)
    ctx = _in_version(archive, settings, version)

    data = await call(ctx, "propose_outcome", outcome="held", note=NOTE)

    # The tool says so, in the vocabulary's words, and the context says so too.
    assert "inconclusive as they recorded it" in data["note"]
    assert "does not record this grade" in data["note"]
    assert "accepting that version records this grade" not in data["note"]
    context = await opening_context(
        archive.db, ToolScope.for_thread(archive.recipe_id, version.id), thread_id=None
    )
    assert "A GRADE YOU PROPOSED IS WAITING FOR THE PERSON" in context
    assert "does not record this grade" in context
    assert "accepting that version records this grade" not in context

    # The next version can be proposed (the outcome is recorded) and accepted.
    proposals = RecipeProposalsRepository(archive.db)
    made = await proposals.create(
        archive.recipe_id,
        ProposalWrite(
            patch=RecipeVersionPatch(grind_setting="20"),
            reason="one click finer, chasing the sourness out",
            prediction="Compared to the last version: two seconds longer and less sour.",
        ),
    )
    assert made.proposal is not None
    assert await proposals.records_a_grade(made.proposal) is False
    accepted = await proposals.accept(archive.recipe_id, made.proposal.id)
    assert accepted.refused is None

    recorded = await RecipesRepository(archive.db).get_version(version.id)
    assert recorded is not None and recorded.outcome == "inconclusive"
    waiting = await OutcomeProposalsRepository(archive.db).waiting_for_version(version.id)
    assert waiting is not None and waiting.outcome == "held"


async def test_an_open_outcome_still_says_accepting_a_version_records_the_grade(
    archive: Fixture, settings: SettingsService
) -> None:
    """The other half: the promise holds, and is made, only while the outcome is open."""
    version = await _predicted_version(archive, shots=1)
    ctx = _in_version(archive, settings, version)

    data = await call(ctx, "propose_outcome", outcome="held", note=NOTE)

    assert "accepting that version records this grade" in data["note"]
    assert "does not record this grade" not in data["note"]
    context = await opening_context(
        archive.db, ToolScope.for_thread(archive.recipe_id, version.id), thread_id=None
    )
    assert "accepting that version records this grade" in context
