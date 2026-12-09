"""A card made at the person's word to go ahead without grading: what Accept does with it.

Accept goes on past the ungraded version, records no grade, and leaves the version ungraded; the
card is served with the person's words only while that is what Accept would do. A word that was
stored while nothing blocked, or whose block has since gone, is never shown.
"""

from __future__ import annotations

from typing import Any

import httpx
from fastapi import FastAPI

from gaggiclanker.db.repos.judgements import JudgementsRepository, JudgementWrite
from gaggiclanker.db.repos.outcome_proposals import OutcomeProposalsRepository
from gaggiclanker.db.repos.recipes import (
    RecipesRepository,
    VersionOutcomeWrite,
    VersionPredictionWrite,
)
from gaggiclanker.device.fake import FakeDevice
from gaggiclanker.tools.registry import CHAT_PERMISSIONS, ToolContext, registry
from gaggiclanker.tools.scope import ToolScope
from tests.drafts.conftest import data
from tests.drafts.helpers import recipe_version_ids
from tests.drafts.test_board import adopted
from tests.drafts.test_recipe_follows_profile import _current
from tests.drafts.test_rollback_card import REASON, _gone_on, _reverts
from tests.llm.conftest import FakeProvider
from tests.recipes.conftest import make_shot

__all__ = ["adopted"]  # the fixture, re-exported for this module

Adopted = tuple[FastAPI, httpx.AsyncClient, FakeDevice]

WORDS = "go ahead, I do not want to grade it"
PREDICTION = "Compared to v1: two to four seconds longer and less sour."


async def _ungradable(app: FastAPI, recipe_id: int, version_id: int) -> None:
    """The version predicts, and its only shot is discarded: no grade can be given."""
    recipes = RecipesRepository(app.state.db)
    predicted = await recipes.set_prediction(
        recipe_id,
        version_id,
        VersionPredictionWrite(prediction="Expect a fuller body and no slower shot."),
    )
    assert predicted.version is not None, predicted.refused
    shot_id = await make_shot(app.state.db, "000941")
    assert await recipes.assign_shot(shot_id, version_id)
    await JudgementsRepository(app.state.db).upsert(
        shot_id, JudgementWrite.model_validate({"rating": 4, "discarded": True})
    )


async def _propose(
    app: FastAPI, recipe_id: int, version_id: int, name: str, **arguments: Any
) -> dict[str, Any]:
    ctx = ToolContext(
        db=app.state.db,
        settings=app.state.settings_service,
        scope=ToolScope.for_thread(recipe_id, version_id),
        caller="test",
        permissions=CHAT_PERMISSIONS,
    )
    outcome = await registry.dispatch(ctx, name, arguments)
    assert outcome.ok, outcome.data
    return outcome.data


async def _card(client: httpx.AsyncClient, recipe_id: int) -> dict[str, Any]:
    card: dict[str, Any] | None = data(await client.get(f"/api/recipes/{recipe_id}"))["proposal"]
    assert card is not None
    return card


async def _accept(client: httpx.AsyncClient, recipe_id: int, proposal_id: int) -> dict[str, Any]:
    decided: dict[str, Any] = data(
        await client.post(f"/api/recipes/{recipe_id}/proposals/{proposal_id}/accept")
    )
    return decided


async def test_accepting_a_change_goes_on_past_the_ungraded_version(
    adopted: Adopted, provider: FakeProvider
) -> None:
    app, client, _ = adopted
    recipe_id, _first, current = await _gone_on(app, client, provider)
    await _ungradable(app, recipe_id, current["id"])
    proposed = await _propose(
        app,
        recipe_id,
        current["id"],
        "propose_recipe_version",
        reason="Two clicks finer.",
        grind_setting="20",
        prediction=PREDICTION,
        skip_grading=WORDS,
    )
    assert (await _card(client, recipe_id))["skips_grading"] == WORDS
    before = await recipe_version_ids(app, recipe_id)

    decided = await _accept(client, recipe_id, proposed["proposal_id"])

    assert decided["proposal"]["status"] == "accepted"
    assert decided["proposal"]["skips_grading"] is None, "answered: nothing more to say"
    after = await recipe_version_ids(app, recipe_id)
    assert len(after) == len(before) + 1, "the new version was written"
    assert (await _current(client, recipe_id))["id"] == decided["version"]["id"]
    left = await RecipesRepository(app.state.db).get_version(current["id"])
    assert left is not None and left.outcome_state == "open" and left.outcome is None


async def test_accepting_a_rollback_goes_on_past_the_ungraded_version(
    adopted: Adopted, provider: FakeProvider
) -> None:
    app, client, _ = adopted
    recipe_id, first, current = await _gone_on(app, client, provider)
    await _ungradable(app, recipe_id, current["id"])
    proposed = await _propose(
        app,
        recipe_id,
        current["id"],
        "propose_rollback",
        to_version="v1",
        reason=REASON,
        skip_grading=WORDS,
    )
    assert (await _card(client, recipe_id))["skips_grading"] == WORDS

    decided = await _accept(client, recipe_id, proposed["proposal_id"])

    assert decided["proposal"]["status"] == "accepted"
    assert decided["version"]["id"] == first["id"]
    assert [tuple(row) for row in await _reverts(app)] == [(current["id"], first["id"], REASON)]
    left = await RecipesRepository(app.state.db).get_version(current["id"])
    assert left is not None and left.outcome_state == "open" and left.outcome is None


async def test_the_card_shows_the_words_only_while_accept_would_skip_the_grade(
    adopted: Adopted, provider: FakeProvider
) -> None:
    app, client, _ = adopted
    recipe_id, _first, current = await _gone_on(app, client, provider)
    await _ungradable(app, recipe_id, current["id"])
    proposed = await _propose(
        app,
        recipe_id,
        current["id"],
        "propose_recipe_version",
        reason="Two clicks finer.",
        grind_setting="20",
        prediction=PREDICTION,
        skip_grading=WORDS,
    )
    assert (await _card(client, recipe_id))["skips_grading"] == WORDS

    # A shot that counts arrives and the person grades the version by hand: the block is gone,
    # so the card no longer claims to skip anything, and the stored words stay unread.
    recipes = RecipesRepository(app.state.db)
    counted = await make_shot(app.state.db, "000942")
    assert await recipes.assign_shot(counted, current["id"])
    graded = await recipes.set_outcome(
        recipe_id,
        current["id"],
        VersionOutcomeWrite.model_validate({"outcome": "held", "note": "x" * 30}),
    )
    assert graded.refused is None, graded.refused
    card = await _card(client, recipe_id)
    assert card["id"] == proposed["proposal_id"] and card["skips_grading"] is None


async def test_an_ordinary_card_and_a_card_with_a_grade_waiting_say_nothing_of_skipping(
    adopted: Adopted, provider: FakeProvider
) -> None:
    app, client, _ = adopted
    recipe_id, _first, current = await _gone_on(app, client, provider)
    await _ungradable(app, recipe_id, current["id"])
    # The agent's own grade waits, so nothing blocks and the words are not stored.
    shot_id = await make_shot(app.state.db, "000943")
    assert await RecipesRepository(app.state.db).assign_shot(shot_id, current["id"])
    await _propose(app, recipe_id, current["id"], "propose_outcome", outcome="held", note="x" * 30)
    assert await OutcomeProposalsRepository(app.state.db).waiting_for_version(current["id"])
    await _propose(
        app,
        recipe_id,
        current["id"],
        "propose_recipe_version",
        reason="Two clicks finer.",
        grind_setting="20",
        prediction=PREDICTION,
        skip_grading=WORDS,
    )

    card = await _card(client, recipe_id)

    assert card["skips_grading"] is None
    assert card["records_outcome"] is not None
    stored = await app.state.db.fetch_value(
        "SELECT skip_grading FROM recipe_version_proposals WHERE id = ?", (card["id"],)
    )
    assert stored is None
