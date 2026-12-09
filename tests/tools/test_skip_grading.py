"""The person's word to go ahead without grading, through the three tools that leave a version.

A version whose only shot is discarded can be neither graded nor left: the agent was refused for
a grade nobody could give. `skip_grading` carries the person's own words and lifts that one
refusal, in `propose_recipe_version`, `propose_rollback` and the Recipe chat's `draft_profile`;
every other refusal stands, and a word that was not needed is not stored.
"""

from __future__ import annotations

from gaggiclanker.db.repos.judgements import JudgementsRepository, JudgementWrite
from gaggiclanker.db.repos.recipe_proposals import RecipeProposalsRepository
from gaggiclanker.db.repos.recipes import (
    RecipesRepository,
    RecipeVersionPatch,
    RecipeVersionRow,
    VersionOutcomeWrite,
)
from gaggiclanker.settings_service import SettingsService
from tests.recipes.conftest import make_shot
from tests.review.conftest import Fixture
from tests.tools.test_builtin import PREDICTION, _with_drafts
from tests.tools.test_outcome_tool import _in_version, call, refuse

WORDS = "just do it, skip the grade"
REASON = "v1 was the last version with Good shots; the finer grind since made them sour."
HINT = "call again with skip_grading quoting their words"


async def _only_discarded_shots(archive: Fixture) -> RecipeVersionRow:
    """A version with a prediction whose one shot is discarded: ungraded and ungradable."""
    recipes = RecipesRepository(archive.db)
    version = await recipes.add_version(
        archive.recipe_id,
        RecipeVersionPatch.model_validate(
            {
                "grind_setting": "21",
                "prediction": "Expect two seconds longer and less sour.",
                "compares_to_version_id": None,
            }
        ),
    )
    assert version is not None
    shot_id = await make_shot(archive.db, "000931")
    assert await recipes.assign_shot(shot_id, version.id)
    await JudgementsRepository(archive.db).upsert(
        shot_id, JudgementWrite.model_validate({"rating": 4, "discarded": True})
    )
    refused = await recipes.set_outcome(
        archive.recipe_id,
        version.id,
        VersionOutcomeWrite.model_validate({"outcome": "held", "note": "x" * 30}),
    )
    assert refused.refused == "no_shot_to_grade", "nothing can grade it"
    return version


async def _waiting_skip(archive: Fixture) -> str | None:
    waiting = await RecipeProposalsRepository(archive.db).waiting(archive.recipe_id)
    assert waiting is not None
    return waiting.skip_grading


async def test_a_change_is_refused_without_the_word_and_made_with_it(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _only_discarded_shots(archive)
    ctx = _in_version(archive, settings, version)
    arguments = {"reason": "Two clicks finer.", "grind_setting": "20", "prediction": PREDICTION}

    refused = await refuse(ctx, "propose_recipe_version", **arguments)
    assert f"{version.version_label}'s prediction has not been graded" in refused["detail"]
    assert HINT in refused["detail"]
    assert await RecipeProposalsRepository(archive.db).waiting(archive.recipe_id) is None

    data = await call(ctx, "propose_recipe_version", skip_grading=f"  {WORDS}  ", **arguments)

    assert data["status"] == "proposed"
    assert "stays ungraded at the person's word" in data["note"]
    assert "can still be graded on the Recipe page" in data["note"]
    assert await _waiting_skip(archive) == WORDS


async def test_a_blank_word_is_no_word(archive: Fixture, settings: SettingsService) -> None:
    version = await _only_discarded_shots(archive)
    ctx = _in_version(archive, settings, version)

    refused = await refuse(
        ctx,
        "propose_recipe_version",
        reason="Two clicks finer.",
        grind_setting="20",
        prediction=PREDICTION,
        skip_grading="   ",
    )

    assert "has not been graded" in refused["detail"]


async def test_the_word_does_not_lift_the_other_refusals(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _only_discarded_shots(archive)
    ctx = _in_version(archive, settings, version)

    refused = await refuse(
        ctx, "propose_recipe_version", reason="Two clicks.", grind_setting="20", skip_grading=WORDS
    )

    assert "cannot be proposed without a prediction" in refused["detail"]


async def test_a_word_that_was_not_needed_is_not_stored(
    archive: Fixture, settings: SettingsService
) -> None:
    """The version's outcome is already recorded: nothing blocked, so nothing is skipped."""
    version = await _only_discarded_shots(archive)
    recipes = RecipesRepository(archive.db)
    counted = await make_shot(archive.db, "000932")
    assert await recipes.assign_shot(counted, version.id)
    await JudgementsRepository(archive.db).upsert(
        counted, JudgementWrite.model_validate({"rating": 4})
    )
    graded = await recipes.set_outcome(
        archive.recipe_id,
        version.id,
        VersionOutcomeWrite.model_validate({"outcome": "held", "note": "x" * 30}),
    )
    assert graded.refused is None, graded.refused
    ctx = _in_version(archive, settings, version)

    data = await call(
        ctx,
        "propose_recipe_version",
        reason="Two clicks finer.",
        grind_setting="20",
        prediction=PREDICTION,
        skip_grading=WORDS,
    )

    assert "skip_grading was not needed here" in data["note"]
    assert "stays ungraded" not in data["note"]
    assert await _waiting_skip(archive) is None


async def test_a_rollback_is_refused_without_the_word_and_made_with_it(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _only_discarded_shots(archive)
    ctx = _in_version(archive, settings, version)

    refused = await refuse(ctx, "propose_rollback", to_version="v1", reason=REASON)
    assert "would leave it open" in refused["detail"]
    assert HINT in refused["detail"]

    data = await call(ctx, "propose_rollback", to_version="v1", reason=REASON, skip_grading=WORDS)

    assert data["status"] == "proposed"
    assert "stays ungraded at the person's word" in data["note"]
    assert await _waiting_skip(archive) == WORDS


async def test_a_profile_draft_is_refused_without_the_word_and_made_with_it(
    archive: Fixture, settings: SettingsService
) -> None:
    version = await _only_discarded_shots(archive)
    ctx = _with_drafts(_in_version(archive, settings, version))
    arguments = {
        "base_version_id": archive.profile_version_id,
        "patch": {"temperature": 92},
        "reason": "A degree cooler.",
        "prediction": "Compared to v2: less of the dry finish, and no slower.",
    }

    refused = await refuse(ctx, "draft_profile", **arguments)
    assert f"{version.version_label}'s prediction has not been graded" in refused["detail"]
    assert HINT in refused["detail"]

    data = await call(ctx, "draft_profile", skip_grading=WORDS, **arguments)

    assert data["status"] == "draft"
    assert "stays ungraded at the person's word" in data["note"]
    current = await RecipesRepository(archive.db).get_version(version.id)
    assert current is not None and current.outcome_state == "open"
