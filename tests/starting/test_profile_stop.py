"""A starting point's options are held to their profile's weight stop, at generation and again at
accept.

At generation a disagreeing option fails the output model, so the LLM layer's one corrective turn
asks again instead of leaving a card whose Accept can only be refused. Accept keeps the same
check for a run stored before it existed.
"""

from __future__ import annotations

import json
from typing import Any

import httpx
from fastapi import FastAPI

from tests.llm.conftest import FakeProvider
from tests.starting.conftest import GOOD_PROFILE, Fixture, option_with
from tests.starting.test_api import _run, api  # noqa: F401 - `api` is a fixture

Api = tuple[FastAPI, httpx.AsyncClient, Fixture, FakeProvider]

LIBRARY_SENTENCE = (
    "This version would state a yield of 45 g, but its profile stops the shot at 36 g: set the "
    "yield to 36 g, or change the profile's stop with a profile draft."
)


def _corrective_turn(provider: FakeProvider) -> str:
    """The text of the second request's last message: the correction the model was sent."""
    assert len(provider.calls) == 2, "one corrective turn, then the answer"
    return provider.calls[1].messages[-1].content


async def test_an_option_on_a_library_profile_with_another_yield_is_asked_again(api: Api) -> None:  # noqa: F811
    _app, client, fixture, provider = api
    # The library profile stops at 36 g; the first answer asks for 45.
    provider.script = [
        json.dumps(option_with(profile_version_id=fixture.profile_version_id, yield_g=45.0)),
        json.dumps(
            option_with(profile_version_id=fixture.profile_version_id, yield_g=36.0, ratio=2.0)
        ),
    ]

    run_id = await _run(client, fixture)

    run = (await client.get(f"/api/starting-points/{run_id}")).json()["data"]
    assert run["status"] == "ok"
    assert "the recommended option: " + LIBRARY_SENTENCE in _corrective_turn(provider)
    recommended = next(o for o in run["output"]["options"] if o["option"] == "recommended")
    assert recommended["yield_g"] == 36.0


async def test_an_authored_profile_that_stops_elsewhere_than_the_option_yields_is_asked_again(
    api: Api,  # noqa: F811
) -> None:
    _app, client, fixture, provider = api
    # GOOD_PROFILE stops at 45 g; the first answer asks for 40.
    provider.script = [
        json.dumps(option_with(profile=GOOD_PROFILE, yield_g=40.0, ratio=2.2)),
        json.dumps(option_with(profile=GOOD_PROFILE)),
    ]

    run_id = await _run(client, fixture)

    run = (await client.get(f"/api/starting-points/{run_id}")).json()["data"]
    assert run["status"] == "ok"
    assert (
        "This version would state a yield of 40 g, but its profile stops the shot at 45 g: set "
        "the yield to 45 g, or change the profile's stop with a profile draft."
    ) in _corrective_turn(provider)


async def test_an_option_that_keeps_disagreeing_is_a_failed_run_and_creates_nothing(
    api: Api,  # noqa: F811
) -> None:
    app, client, fixture, provider = api
    recipes = await app.state.db.fetch_value("SELECT COUNT(*) FROM recipes")
    provider.script = [
        json.dumps(option_with(profile_version_id=fixture.profile_version_id, yield_g=45.0))
    ]

    run_id = await _run(client, fixture)

    run = (await client.get(f"/api/starting-points/{run_id}")).json()["data"]
    assert run["status"] == "failed"
    assert LIBRARY_SENTENCE in run["error"]
    assert await app.state.db.fetch_value("SELECT COUNT(*) FROM recipes") == recipes


async def test_an_option_that_agrees_with_its_profile_is_not_asked_again(api: Api) -> None:  # noqa: F811
    _app, client, fixture, provider = api
    provider.script = [
        json.dumps(
            option_with(profile_version_id=fixture.profile_version_id, yield_g=36.0, ratio=2.0)
        )
    ]

    await _run(client, fixture)

    assert len(provider.calls) == 1


async def test_accepting_a_run_stored_before_the_check_is_refused_and_creates_nothing(
    api: Api,  # noqa: F811
) -> None:
    app, client, fixture, provider = api
    provider.script = [
        json.dumps(
            option_with(profile_version_id=fixture.profile_version_id, yield_g=36.0, ratio=2.0)
        )
    ]
    run_id = await _run(client, fixture)
    recipes = await app.state.db.fetch_value("SELECT COUNT(*) FROM recipes")
    # The run as an older version stored it: the option asks for 45 g on a profile that stops at 36.
    row: Any = await app.state.db.fetch_one(
        "SELECT output_json FROM starting_point_runs WHERE id = ?", (run_id,)
    )
    output = json.loads(row["output_json"])
    for option in output["options"]:
        if option["option"] == "recommended":
            option["yield_g"] = 45.0
    await app.state.db.execute(
        "UPDATE starting_point_runs SET output_json = ? WHERE id = ?",
        (json.dumps(output), run_id),
    )

    response = await client.post(
        f"/api/starting-points/{run_id}/accept", json={"option": "recommended"}
    )

    assert response.status_code == 409, response.text
    error = response.json()["error"]
    assert (error["code"], error["details"]["field"]) == (
        "YIELD_NOT_THE_PROFILES",
        "target_yield_g",
    )
    assert error["message"] == LIBRARY_SENTENCE
    assert await app.state.db.fetch_value("SELECT COUNT(*) FROM recipes") == recipes
    run = (await client.get(f"/api/starting-points/{run_id}")).json()["data"]
    assert run["accepted_option"] is None, "the run can be accepted again"
