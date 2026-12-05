"""The agent's card for going back to an earlier version: what the person's Accept does.

Accept does what the Recipe page's "Go back" does, in one transaction with the card: no version
is written, the Recipe's pointer moves, one revert row carries the card's reason, the profile's
active version follows, and a grade waiting for the version being left is recorded. A refusal
on the way moves nothing. The card served to the Recipe page says where it goes and what it
also makes active.
"""

from __future__ import annotations

from typing import Any

import httpx
from fastapi import FastAPI

from gaggiclanker.db.repos.judgements import JudgementsRepository, JudgementWrite
from gaggiclanker.db.repos.outcome_proposals import (
    OutcomeProposalsRepository,
    OutcomeProposalWrite,
)
from gaggiclanker.db.repos.recipes import RecipesRepository, VersionPredictionWrite
from gaggiclanker.device.fake import FakeDevice
from gaggiclanker.tools.registry import CHAT_PERMISSIONS, ToolContext, registry
from gaggiclanker.tools.scope import ToolScope
from tests.drafts.conftest import BASE_LABEL, data, error
from tests.drafts.helpers import (
    assert_recipes_follow_their_profiles,
    recipe_version_ids,
    same_name_draft,
)
from tests.drafts.test_board import adopted, get_board, put, row_for
from tests.drafts.test_recipe_follows_profile import _current, _recipe_on_the_base, _versions
from tests.llm.conftest import FakeProvider
from tests.recipes.conftest import make_shot

__all__ = ["adopted"]  # the fixture, re-exported for this module

Adopted = tuple[FastAPI, httpx.AsyncClient, FakeDevice]

REASON = "v1 was the last version with Good shots; the stronger pump since made them harsh."
NOTE = "Time held at 31 s against 28 s; the harshness did not move; the yield held at 36 g."


async def _gone_on(
    app: FastAPI, client: httpx.AsyncClient, provider: FakeProvider
) -> tuple[int, dict[str, Any], dict[str, Any]]:
    """A Recipe that moved on to another version of its profile: (Recipe, v1, its current)."""
    recipe_id, _row = await _recipe_on_the_base(app, client)
    first = (await _versions(client, recipe_id))[0]
    await put(client, await same_name_draft(app, client, provider, BASE_LABEL, 7))
    current = await _current(client, recipe_id)
    assert current["profile_version_id"] != first["profile_version_id"]
    return recipe_id, first, current


async def _graded_and_waiting(app: FastAPI, recipe_id: int, version_id: int) -> int:
    """The version predicts, has a Good shot, and the agent's grade of it waits."""
    recipes = RecipesRepository(app.state.db)
    predicted = await recipes.set_prediction(
        recipe_id,
        version_id,
        VersionPredictionWrite(prediction="Expect a fuller body and no slower shot."),
    )
    assert predicted.version is not None, predicted.refused
    shot_id = await make_shot(app.state.db, "000901")
    assert await recipes.assign_shot(shot_id, version_id)
    await JudgementsRepository(app.state.db).upsert(
        shot_id, JudgementWrite.model_validate({"rating": 4})
    )
    graded = await OutcomeProposalsRepository(app.state.db).create(
        recipe_id, version_id, OutcomeProposalWrite(outcome="failed", note=NOTE)
    )
    assert graded.proposal is not None, graded.refused
    return graded.proposal.id


async def _propose(app: FastAPI, recipe_id: int, version_id: int, to: str) -> Any:
    ctx = ToolContext(
        db=app.state.db,
        settings=app.state.settings_service,
        scope=ToolScope.for_thread(recipe_id, version_id),
        caller="test",
        permissions=CHAT_PERMISSIONS,
    )
    return await registry.dispatch(ctx, "propose_rollback", {"to_version": to, "reason": REASON})


async def _reverts(app: FastAPI) -> list[Any]:
    return list(
        await app.state.db.fetch_all(
            "SELECT from_version_id, to_version_id, note FROM recipe_version_reverts"
        )
    )


async def test_the_card_says_where_it_goes_and_what_it_also_makes_active(
    adopted: Adopted, provider: FakeProvider
) -> None:
    app, client, _ = adopted
    recipe_id, first, current = await _gone_on(app, client, provider)
    grade_id = await _graded_and_waiting(app, recipe_id, current["id"])
    proposed = await _propose(app, recipe_id, current["id"], "v1")
    assert proposed.ok, proposed.data

    card = data(await client.get(f"/api/recipes/{recipe_id}"))["proposal"]

    assert card["kind"] == "rollback"
    assert (card["to_version_id"], card["to_version_label"]) == (first["id"], "v1")
    assert card["base_version_id"] == current["id"] and card["readable"] is True
    # Brewing v1 again changes the grind back and the brew: the lines the change cards draw.
    lines = {change["label"]: change for change in card["changes"]}
    assert lines["Brew changed"]["field"] == "profile_version_id"
    assert lines["Grind"]["before"] == "21" and lines["Grind"]["after"] != "21"
    assert (
        card["activates_profile_name"],
        card["activates_profile_version_id"],
        card["activates_profile_version_label"],
    ) == (BASE_LABEL, first["profile_version_id"], "v1")
    assert card["records_outcome"]["id"] == grade_id
    assert card["changed"] == [] and card["prediction"] == ""


async def test_accept_goes_back_records_the_grade_and_makes_the_profile_follow(
    adopted: Adopted, provider: FakeProvider
) -> None:
    app, client, _ = adopted
    recipe_id, first, current = await _gone_on(app, client, provider)
    grade_id = await _graded_and_waiting(app, recipe_id, current["id"])
    proposed = await _propose(app, recipe_id, current["id"], "v1")
    assert proposed.ok, proposed.data
    before = await recipe_version_ids(app, recipe_id)

    decided = data(
        await client.post(
            f"/api/recipes/{recipe_id}/proposals/{proposed.data['proposal_id']}/accept"
        )
    )

    assert decided["version"]["id"] == first["id"], "the answer is the version it is now on"
    assert decided["proposal"]["status"] == "accepted"
    assert decided["proposal"]["resulting_version_id"] is None, "going back made no version"
    assert await recipe_version_ids(app, recipe_id) == before, "going back writes no version"
    assert (await _current(client, recipe_id))["id"] == first["id"]
    assert [tuple(row) for row in await _reverts(app)] == [(current["id"], first["id"], REASON)]
    now = row_for(await get_board(client), BASE_LABEL)["row"]
    assert now["current_version_id"] == first["profile_version_id"]
    left = await RecipesRepository(app.state.db).get_version(current["id"])
    assert left is not None and left.outcome == "failed"
    grade = await OutcomeProposalsRepository(app.state.db).get(recipe_id, grade_id)
    assert grade is not None and grade.status == "accepted"
    await assert_recipes_follow_their_profiles(app.state.db)


async def test_a_refusal_at_accept_moves_nothing(adopted: Adopted, provider: FakeProvider) -> None:
    app, client, _ = adopted
    recipe_id, _first, current = await _gone_on(app, client, provider)
    grade_id = await _graded_and_waiting(app, recipe_id, current["id"])
    proposed = await _propose(app, recipe_id, current["id"], "v1")
    assert proposed.ok, proposed.data
    before = await recipe_version_ids(app, recipe_id)
    board_before = row_for(await get_board(client), BASE_LABEL)["row"]["current_version_id"]
    # The bounds are tightened since: v1's profile version is outside them now.
    await app.state.settings_service.apply({"profilePolicyPressureMaxBar": 6.0})

    response = await client.post(
        f"/api/recipes/{recipe_id}/proposals/{proposed.data['proposal_id']}/accept"
    )

    assert response.status_code == 409, response.text
    assert error(response)["message"].startswith("That version cannot go on the machine")
    assert (await _current(client, recipe_id))["id"] == current["id"]
    assert await recipe_version_ids(app, recipe_id) == before
    assert await _reverts(app) == []
    assert row_for(await get_board(client), BASE_LABEL)["row"]["current_version_id"] == (
        board_before
    )
    # The grade recorded first in the same transaction is undone with the rest.
    left = await RecipesRepository(app.state.db).get_version(current["id"])
    assert left is not None and left.outcome_state == "open"
    grade = await OutcomeProposalsRepository(app.state.db).get(recipe_id, grade_id)
    assert grade is not None and grade.status == "proposed"
    card = data(await client.get(f"/api/recipes/{recipe_id}"))["proposal"]
    assert card is not None and card["status"] == "proposed"


async def test_the_tool_refuses_a_version_whose_profile_cannot_be_made_active(
    adopted: Adopted, provider: FakeProvider
) -> None:
    app, client, _ = adopted
    recipe_id, _first, current = await _gone_on(app, client, provider)
    await app.state.settings_service.apply({"profilePolicyPressureMaxBar": 6.0})

    refused = await _propose(app, recipe_id, current["id"], "v1")

    assert not refused.ok
    assert (
        "Going back to v1 would make the profile version it brews active again, and that cannot "
        "be done: That version cannot go on the machine"
    ) in refused.data["detail"]
    assert data(await client.get(f"/api/recipes/{recipe_id}"))["proposal"] is None
