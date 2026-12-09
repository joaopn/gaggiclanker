"""``propose_recipe_version`` is refused, in the sentence a person reads, for a yield its
Recipe's profile does not stop at; a profile with no stop takes any yield."""

from __future__ import annotations

import json
from typing import Any

from gaggiclanker.db.repos.profiles import ProfilesRepository
from gaggiclanker.db.repos.recipe_proposals import RecipeProposalsRepository
from gaggiclanker.tools.registry import ToolContext
from tests.review.conftest import Fixture
from tests.tools.test_builtin import PREDICTION, call, refuse

SENTENCE = (
    "This version would state a yield of 27 g, but its profile stops the shot at 32 g: set the "
    "yield to 32 g, or change the profile's stop with a profile draft."
)


async def _stop_the_profile_at(archive: Fixture, grams: float | None) -> None:
    """The Recipe's current profile version stops on the scale at ``grams`` (or on nothing), and
    its version records the same yield."""
    stored = await ProfilesRepository(archive.db).get_version(archive.profile_version_id)
    assert stored is not None
    document: dict[str, Any] = json.loads(json.dumps(stored.profile))
    for phase in document["phases"]:
        phase["targets"] = [t for t in phase.get("targets") or [] if t["type"] != "volumetric"]
    if grams is not None:
        document["phases"][-1]["targets"] = [{"type": "volumetric", "value": grams}]
    await archive.db.execute(
        "UPDATE profile_versions SET json = ? WHERE id = ?",
        (json.dumps(document), archive.profile_version_id),
    )
    await archive.db.execute(
        "UPDATE recipe_versions SET target_yield_g = ? WHERE recipe_id = ?",
        (grams, archive.recipe_id),
    )


async def test_a_yield_the_profile_does_not_stop_at_is_refused_with_the_sentence(
    recipe_ctx: ToolContext, archive: Fixture
) -> None:
    await _stop_the_profile_at(archive, 32)

    data = await refuse(
        recipe_ctx,
        "propose_recipe_version",
        reason="A shorter shot.",
        target_yield_g=27,
        prediction=PREDICTION,
    )

    assert data["detail"] == SENTENCE
    assert await RecipeProposalsRepository(archive.db).waiting(archive.recipe_id) is None


async def test_the_yield_the_profile_stops_at_is_accepted(
    recipe_ctx: ToolContext, archive: Fixture
) -> None:
    await _stop_the_profile_at(archive, 32)

    data = await call(
        recipe_ctx,
        "propose_recipe_version",
        reason="Say it again.",
        target_yield_g=32,
        prediction=PREDICTION,
    )

    assert data["status"] == "proposed"


async def test_a_profile_with_no_stop_takes_any_yield(
    recipe_ctx: ToolContext, archive: Fixture
) -> None:
    await _stop_the_profile_at(archive, None)

    data = await call(
        recipe_ctx,
        "propose_recipe_version",
        reason="A shorter shot.",
        target_yield_g=27,
        prediction=PREDICTION,
    )

    assert data["status"] == "proposed"
