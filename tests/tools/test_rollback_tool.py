"""`propose_rollback`: going back to an earlier version, proposed on a card.

Through the dispatcher, like the other tools. What these pin: every refusal has a sentence of its
own (and writes nothing), a grade waiting for the version being left unlocks it as it unlocks a
change, and the conversation's opening context says what is waiting.
"""

from __future__ import annotations

from gaggiclanker.chat.context import opening_context
from gaggiclanker.db.repos.outcome_proposals import (
    OutcomeProposalsRepository,
    OutcomeProposalWrite,
)
from gaggiclanker.db.repos.recipe_proposals import (
    ProposalWrite,
    RecipeProposalsRepository,
    RollbackPatch,
)
from gaggiclanker.db.repos.recipes import (
    DesignBrief,
    RecipesRepository,
    RecipeVersionPatch,
    RecipeVersionRow,
    RecipeWrite,
)
from gaggiclanker.settings_service import SettingsService
from gaggiclanker.tools.builtin import (
    ROLLBACK_WHILE_DESIGNING,
    ProposeRollbackInput,
    propose_rollback,
)
from gaggiclanker.tools.registry import ToolContext
from gaggiclanker.tools.scope import ToolScope
from tests.review.conftest import Fixture
from tests.tools.conftest import _context
from tests.tools.test_outcome_tool import NOTE, _in_version, _predicted_version, call, refuse

REASON = "v1 was the last version with Good shots; the finer grind since made them sour."


async def _waiting(archive: Fixture) -> int:
    rows = await RecipeProposalsRepository(archive.db).for_recipe(archive.recipe_id)
    return sum(1 for row in rows if row.status == "proposed")


async def _on_a_second_version(
    archive: Fixture, settings: SettingsService
) -> tuple[RecipeVersionRow, ToolContext]:
    """The Recipe on a second version with no prediction, and that version's conversation."""
    version = await RecipesRepository(archive.db).add_version(
        archive.recipe_id, RecipeVersionPatch(grind_setting="21")
    )
    assert version is not None
    return version, _in_version(archive, settings, version)


async def test_it_names_this_recipes_versions_when_the_version_is_not_one(
    archive: Fixture, settings: SettingsService
) -> None:
    version, ctx = await _on_a_second_version(archive, settings)
    first = await RecipesRepository(archive.db).get_version(archive.version_id)
    assert first is not None

    refused = await refuse(ctx, "propose_rollback", to_version="v9", reason=REASON)

    assert "This Recipe has no version called 'v9'" in refused["detail"]
    assert f"Its versions are {first.version_label}, {version.version_label}" in refused["detail"]
    assert await _waiting(archive) == 0


async def test_it_refuses_the_version_the_recipe_is_on(
    archive: Fixture, settings: SettingsService
) -> None:
    version, ctx = await _on_a_second_version(archive, settings)

    refused = await refuse(ctx, "propose_rollback", to_version=version.version_label, reason=REASON)

    assert f"The Recipe is on {version.version_label} already" in refused["detail"]
    assert await _waiting(archive) == 0


async def test_it_refuses_without_a_reason(archive: Fixture, settings: SettingsService) -> None:
    _, ctx = await _on_a_second_version(archive, settings)

    refused = await refuse(ctx, "propose_rollback", to_version="v1", reason="It was better.")

    assert "Going back cannot be proposed without a reason" in refused["detail"]
    assert await _waiting(archive) == 0


async def test_it_refuses_while_another_proposal_waits(
    archive: Fixture, settings: SettingsService
) -> None:
    _, ctx = await _on_a_second_version(archive, settings)
    made = await RecipeProposalsRepository(archive.db).create(
        archive.recipe_id,
        ProposalWrite(
            patch=RecipeVersionPatch(dose_g=18.5),
            reason="A little more.",
            prediction="Compared to the current version: a touch more body, and no slower.",
        ),
    )
    assert made.proposal is not None, made.refused

    refused = await refuse(ctx, "propose_rollback", to_version="v1", reason=REASON)

    assert (
        "A proposal is already waiting for the person on this Recipe: it changes the dose"
        in refused["detail"]
    )
    assert await _waiting(archive) == 1


async def test_it_refuses_while_the_outcome_is_open_and_a_waiting_grade_unlocks_it(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _predicted_version(archive)
    ctx = _in_version(archive, settings, version)

    refused = await refuse(ctx, "propose_rollback", to_version="v1", reason=REASON)

    assert (
        f"{version.version_label}'s prediction has not been graded yet, and going back would "
        "leave it open. Propose its outcome first (propose_outcome)"
    ) in refused["detail"]
    assert await _waiting(archive) == 0

    graded = await OutcomeProposalsRepository(archive.db).create(
        archive.recipe_id, version.id, OutcomeProposalWrite(outcome="failed", note=NOTE)
    )
    assert graded.proposal is not None, graded.refused

    data = await call(ctx, "propose_rollback", to_version="v1", reason=REASON)

    assert (data["to_version"], data["from_version"], data["status"]) == (
        "v1",
        version.version_label,
        "proposed",
    )
    assert data["records_grade"] is True
    assert (
        f"Accepting it also records the grade you proposed for {version.version_label}"
        in (data["note"])
    )


async def test_it_refuses_a_conversation_that_is_not_this_recipes(
    archive: Fixture, settings: SettingsService
) -> None:
    _, ctx = await _on_a_second_version(archive, settings)
    ctx.thread_id = 987_654

    refused = await refuse(ctx, "propose_rollback", to_version="v1", reason=REASON)

    assert "This conversation is not one of this Recipe's" in refused["detail"]
    assert await _waiting(archive) == 0


async def test_a_recipe_being_designed_has_nothing_to_go_back_to(
    archive: Fixture, settings: SettingsService
) -> None:
    designed = await RecipesRepository(archive.db).create_design(
        RecipeWrite(name="Designed", bean_id=archive.bean_id, grinder_id=archive.grinder_id),
        DesignBrief(),
    )
    scope = await ToolScope.resolve(archive.db, designed.id)
    ctx = _context(archive, settings, scope)

    # Not offered there at all; called anyway, the tool says why, and so does the repository.
    assert "propose_rollback" not in scope.tools
    try:
        await propose_rollback(ctx, ProposeRollbackInput(to_version="v1", reason=REASON))
    except ValueError as exc:
        assert str(exc) == ROLLBACK_WHILE_DESIGNING
    else:  # pragma: no cover - the assertion is the test
        raise AssertionError("a design was offered a way back")
    current = await RecipesRepository(archive.db).current_version(designed.id)
    assert current is not None
    made = await RecipeProposalsRepository(archive.db).create(
        designed.id,
        ProposalWrite(
            kind="rollback", rollback=RollbackPatch(to_version_id=current.id), reason=REASON
        ),
    )
    assert made.refused == "designing"


async def test_the_opening_context_says_a_rollback_is_waiting(
    archive: Fixture, settings: SettingsService
) -> None:
    version, ctx = await _on_a_second_version(archive, settings)
    await call(ctx, "propose_rollback", to_version="v1", reason=REASON)

    context = await opening_context(archive.db, ctx.scope)

    assert (
        "A PROPOSAL IS WAITING FOR THE PERSON\n"
        f'It goes back to v1. Reason: "{REASON}"\n'
        f"It has changed nothing: the Recipe is still on {version.version_label} until they "
        "accept it. Accepting writes no version: the Recipe is on v1 again, with its own shots, "
        "and the person carries on in that version's conversation."
    ) in context
