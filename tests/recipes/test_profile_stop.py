"""A Recipe version never disagrees with where its profile stops the shot on the scale.

The machine stops at the profile's stop whatever the record says, so every place a version is
written is checked against it, by the one rule in ``domain/profile_recipe.py``: adding a version,
creating a Recipe, accepting a proposal, filling a design, duplicating a Recipe, a starting
point's accept, and a Recipe following its profile (which takes the stop instead of refusing).
Every refusal is a 409 whose ``details.field`` names the number at fault and writes nothing.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.profile_board import BoardRowWrite, ProfileBoardRepository
from gaggiclanker.db.repos.profiles import ProfilesRepository
from gaggiclanker.db.repos.recipe_proposals import ProposalWrite, RecipeProposalsRepository
from gaggiclanker.db.repos.recipes import RecipesRepository, RecipeVersionPatch
from gaggiclanker.domain.models import Profile
from tests.recipes.test_design_api import data, error, kit  # noqa: F401 - `kit` is a fixture

FIXTURE_PATH = (
    Path(__file__).resolve().parents[1] / "fixtures" / "profiles" / "docs-medium-18g.json"
)

YIELD_SENTENCE = (
    "This version would state a yield of 27 g, but its profile stops the shot at 32 g: set the "
    "yield to 32 g, or change the profile's stop with a profile draft."
)


def _document(
    label: str, *, stop: float | None = None, ratio: float | None = None, dose: float | None = None
) -> dict[str, Any]:
    """The shipped 18 g profile with its weight stop replaced: a volumetric ``stop``, a ``ratio``
    of ``dose``, or none at all."""
    document: dict[str, Any] = copy.deepcopy(json.loads(FIXTURE_PATH.read_text()))
    document["label"] = document["description"] = label
    for phase in document["phases"]:
        phase["targets"] = [t for t in phase.get("targets") or [] if t["type"] != "volumetric"]
    last = next(phase for phase in document["phases"] if phase["name"] == "Ramp down")
    if stop is not None:
        last["targets"].append({"type": "volumetric", "value": stop})
    if ratio is not None:
        last["targets"].append({"type": "ratio", "value": ratio})
        document["dose"] = dose
    return document


async def profile(db: Database, label: str, **stop: Any) -> tuple[int, int]:
    """A profile on the list with no Recipe, and the version it has active: (board id, version)."""
    version, _ = await ProfilesRepository(db).ensure_version(
        Profile.model_validate(_document(label, **stop)), owner=None
    )
    row = await ProfileBoardRepository(db).insert(
        BoardRowWrite(
            label=label, current_version_id=version.id, origin="adopted", on_machine=False
        )
    )
    return row.id, row.current_version_id


async def a_new_version(db: Database, board: int, label: str, **stop: Any) -> int:
    """Another version of the profile, with another stop, not made active."""
    made, _ = await ProfilesRepository(db).ensure_version(
        Profile.model_validate(_document(label, **stop)), owner=board
    )
    await ProfileBoardRepository(db).add_version(board, made.id, "edit")
    return made.id


async def a_recipe(
    client: httpx.AsyncClient, version: int, *, dose: float = 18.0, yield_g: float = 32.0
) -> int:
    bean = data(await client.post("/api/beans", json={"name": f"Bean {version}"}))
    response = await client.post(
        "/api/recipes",
        json={
            "name": f"Recipe {version}",
            "bean_id": bean["id"],
            "version": {
                "drink": "espresso",
                "profile_version_id": version,
                "grind_setting": "21",
                "dose_g": dose,
                "target_yield_g": yield_g,
            },
        },
    )
    assert response.status_code == 201, response.text
    return int(data(response)["id"])


async def _counts(db: Database) -> tuple[int, int, int]:
    return (
        int(await db.fetch_value("SELECT COUNT(*) FROM recipes")),
        int(await db.fetch_value("SELECT COUNT(*) FROM recipe_versions")),
        int(await db.fetch_value("SELECT COUNT(*) FROM recipe_version_proposals")),
    )


def _refused(response: httpx.Response, code: str, field: str) -> dict[str, Any]:
    assert response.status_code == 409, response.text
    body = error(response)
    assert (body["code"], body["details"]["field"]) == (code, field)
    return body


# -- adding a version -----------------------------------------------------------------------------


async def test_adding_a_version_with_a_yield_the_profile_does_not_stop_at_is_refused(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    recipe_id = await a_recipe(client, version)
    before = await _counts(app.state.db)

    response = await client.post(
        f"/api/recipes/{recipe_id}/versions", json={"target_yield_g": 27, "intent": "less"}
    )

    body = _refused(response, "YIELD_NOT_THE_PROFILES", "target_yield_g")
    assert body["message"] == YIELD_SENTENCE
    assert await _counts(app.state.db) == before


async def test_adding_a_version_that_keeps_the_stop_or_changes_something_else_is_written(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    recipe_id = await a_recipe(client, version)

    same = await client.post(
        f"/api/recipes/{recipe_id}/versions", json={"target_yield_g": 32, "dose_g": 19}
    )
    grind = await client.post(f"/api/recipes/{recipe_id}/versions", json={"grind_setting": "20"})

    assert same.status_code == grind.status_code == 201


async def test_a_change_on_a_version_that_already_disagrees_is_refused_not_rewritten(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    recipe_id = await a_recipe(client, version)
    await app.state.db.execute("UPDATE recipe_versions SET target_yield_g = 27")
    before = await _counts(app.state.db)

    response = await client.post(f"/api/recipes/{recipe_id}/versions", json={"grind_setting": "20"})

    body = _refused(response, "YIELD_NOT_THE_PROFILES", "target_yield_g")
    # The grind change states no yield of its own: the sentence names the one it inherited.
    assert body["message"] == YIELD_SENTENCE
    assert await _counts(app.state.db) == before


async def test_a_ratio_stop_refuses_another_dose_and_names_the_dose(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Ratio 2", ratio=2, dose=18)
    recipe_id = await a_recipe(client, version, dose=18, yield_g=36)
    before = await _counts(app.state.db)

    response = await client.post(f"/api/recipes/{recipe_id}/versions", json={"dose_g": 20})

    body = _refused(response, "DOSE_NOT_THE_PROFILES", "dose_g")
    assert body["message"] == (
        "This version would state a dose of 20 g, but its profile stops the shot at a ratio of "
        "its own 18 g dose: set the dose to 18 g, or change the profile with a profile draft."
    )
    assert await _counts(app.state.db) == before


async def test_a_profile_with_no_stop_takes_any_yield(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "No stop")
    recipe_id = await a_recipe(client, version, yield_g=36)

    response = await client.post(f"/api/recipes/{recipe_id}/versions", json={"target_yield_g": 27})

    assert response.status_code == 201, response.text


# -- creating a Recipe ----------------------------------------------------------------------------


async def test_creating_a_recipe_whose_first_version_disagrees_with_its_profile_is_refused(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    bean = data(await client.post("/api/beans", json={"name": "Kenya AA"}))

    response = await client.post(
        "/api/recipes",
        json={
            "name": "Refused",
            "bean_id": bean["id"],
            "version": {"drink": "espresso", "profile_version_id": version, "target_yield_g": 27},
        },
    )

    _refused(response, "YIELD_NOT_THE_PROFILES", "target_yield_g")
    assert await _counts(app.state.db) == (0, 0, 0)


# -- accepting a proposal -------------------------------------------------------------------------


async def test_accepting_a_proposal_stored_before_the_check_is_refused_and_stays_waiting(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    recipe_id = await a_recipe(client, version)
    made = await RecipeProposalsRepository(app.state.db).create(
        recipe_id,
        ProposalWrite(
            reason="Finer.",
            prediction="Compared to v1: a longer shot and less sour.",
            patch=RecipeVersionPatch(grind_setting="20"),
        ),
    )
    assert made.proposal is not None
    # A card the creation guard would now refuse: written the way an older version stored it.
    await app.state.db.execute(
        "UPDATE recipe_version_proposals SET patch_json = json_set(patch_json, "
        "'$.target_yield_g', 27)"
    )
    before = await _counts(app.state.db)

    response = await client.post(f"/api/recipes/{recipe_id}/proposals/{made.proposal.id}/accept")

    _refused(response, "YIELD_NOT_THE_PROFILES", "target_yield_g")
    assert await _counts(app.state.db) == before
    stored = await RecipeProposalsRepository(app.state.db).get(recipe_id, made.proposal.id)
    assert stored is not None and stored.status == "proposed"


async def test_a_proposal_that_disagrees_is_refused_at_creation_and_stores_nothing(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    recipe_id = await a_recipe(client, version)
    proposals = RecipeProposalsRepository(app.state.db)
    spec: dict[str, Any] = {
        "reason": "Less.",
        "prediction": "Compared to v1: a shorter shot and more body.",
    }

    refused = await proposals.create(
        recipe_id, ProposalWrite(patch=RecipeVersionPatch(target_yield_g=27), **spec)
    )
    allowed = await proposals.create(
        recipe_id, ProposalWrite(patch=RecipeVersionPatch(target_yield_g=32, dose_g=19), **spec)
    )

    assert (refused.refused, refused.proposal, refused.sentence) == (
        "yield_not_the_profiles",
        None,
        YIELD_SENTENCE,
    )
    assert allowed.proposal is not None and allowed.refused is None


async def test_a_first_recipe_card_that_disagrees_with_its_draft_is_refused_at_creation(
    app: FastAPI,
    client: httpx.AsyncClient,
    kit: dict[str, Any],  # noqa: F811
) -> None:
    designed = data(await client.post("/api/recipes/design", json=kit))["recipe"]
    base, _ = await ProfilesRepository(app.state.db).ensure_version(
        Profile.model_validate(_document("Library", stop=32)), owner=None
    )
    draft = await app.state.draft_proposals.create_manual(
        base_version_id=base.id, document=_document("Soft Bloom", stop=32), is_new=True
    )

    def card(yield_g: float) -> ProposalWrite:
        return ProposalWrite(
            kind="design",
            draft_id=draft.id,
            reason="A gentle shot.",
            patch=RecipeVersionPatch(
                profile_version_id=draft.draft_version_id,
                grind_setting="20",
                dose_g=18,
                target_yield_g=yield_g,
            ),
        )

    proposals = RecipeProposalsRepository(app.state.db)
    refused = await proposals.create(designed["id"], card(27))
    allowed = await proposals.create(designed["id"], card(32))

    assert (refused.refused, refused.sentence) == ("yield_not_the_profiles", YIELD_SENTENCE)
    assert allowed.proposal is not None


# -- filling a design -----------------------------------------------------------------------------


async def test_filling_a_designs_version_1_with_a_yield_its_profile_does_not_stop_at_is_refused(
    app: FastAPI,
    client: httpx.AsyncClient,
    kit: dict[str, Any],  # noqa: F811
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    designed = data(await client.post("/api/recipes/design", json=kit))["recipe"]
    before = await _counts(app.state.db)

    response = await client.post(
        f"/api/recipes/{designed['id']}/versions",
        json={"profile_version_id": version, "target_yield_g": 27, "dose_g": 18},
    )

    _refused(response, "YIELD_NOT_THE_PROFILES", "target_yield_g")
    assert await _counts(app.state.db) == before
    still = await RecipesRepository(app.state.db).get(designed["id"])
    assert still is not None and still.designing is True and still.board_id is None


# -- duplicating a Recipe -------------------------------------------------------------------------


async def test_duplicating_a_version_that_disagrees_with_its_profile_is_refused(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    _, version = await profile(app.state.db, "Stops at 32", stop=32)
    recipe_id = await a_recipe(client, version)
    await app.state.db.execute("UPDATE recipe_versions SET target_yield_g = 27")
    detail = data(await client.get(f"/api/recipes/{recipe_id}"))
    version_id = detail["versions"][0]["version"]["id"]
    tables = ("recipes", "recipe_versions", "profile_board", "profile_versions")

    async def counts() -> list[int]:
        return [
            int(await app.state.db.fetch_value(f"SELECT COUNT(*) FROM {t}"))  # noqa: S608
            for t in tables
        ]

    before = await counts()

    response = await client.post(
        f"/api/recipes/{recipe_id}/versions/{version_id}/duplicate",
        json={
            "recipe_name": "Copy",
            "profile_name": "Stops at 32 copy",
            "bean_id": detail["recipe"]["bean_id"],
            "insight_ids": [],
        },
    )

    _refused(response, "YIELD_NOT_THE_PROFILES", "target_yield_g")
    assert await counts() == before


# -- following the profile ------------------------------------------------------------------------


async def test_a_recipe_following_a_profile_that_stops_elsewhere_records_the_new_stop(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    board, version = await profile(app.state.db, "Moves", stop=32)
    recipe_id = await a_recipe(client, version)
    moved = await a_new_version(app.state.db, board, "Moves", stop=27)

    response = await client.put(
        f"/api/profile-board/{board}/active-version", json={"version_id": moved}
    )

    assert response.status_code == 200, response.text
    current = await RecipesRepository(app.state.db).current_version(recipe_id)
    assert current is not None and current.profile_version_id == moved
    assert (current.target_yield_g, current.dose_g, current.grind_setting) == (27.0, 18.0, "21")


async def test_a_recipe_following_a_ratio_stop_records_the_profiles_dose_and_stop(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    board, version = await profile(app.state.db, "Moves", stop=32)
    recipe_id = await a_recipe(client, version)
    moved = await a_new_version(app.state.db, board, "Moves ratio", ratio=2, dose=20)

    response = await client.put(
        f"/api/profile-board/{board}/active-version", json={"version_id": moved}
    )

    assert response.status_code == 200, response.text
    current = await RecipesRepository(app.state.db).current_version(recipe_id)
    assert current is not None
    assert (current.dose_g, current.target_yield_g) == (20.0, 40.0)


async def test_a_recipe_following_a_profile_with_no_stop_keeps_its_numbers(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    board, version = await profile(app.state.db, "Moves", stop=32)
    recipe_id = await a_recipe(client, version)
    moved = await a_new_version(app.state.db, board, "Moves bare")

    await client.put(f"/api/profile-board/{board}/active-version", json={"version_id": moved})

    current = await RecipesRepository(app.state.db).current_version(recipe_id)
    assert current is not None and current.profile_version_id == moved
    assert (current.dose_g, current.target_yield_g) == (18.0, 32.0)
