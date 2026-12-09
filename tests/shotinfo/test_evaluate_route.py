"""`POST /api/shots/{id}/evaluate`: the metric language asked about a stored shot.

The shot is the constructed lever shot, filed under a version with an 18 g dose
and a 36 g target, so every expected number is one of the constants of
``tests/lever_shot.py`` or worked out from them.
"""

from __future__ import annotations

import dataclasses
import json
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.beans import BeansRepository, BeanWrite
from gaggiclanker.db.repos.grinders import GrindersRepository, GrinderWrite
from gaggiclanker.db.repos.profiles import ProfilesRepository
from gaggiclanker.db.repos.recipes import (
    RecipesRepository,
    RecipeVersionPatch,
    RecipeVersionWrite,
    RecipeWrite,
)
from gaggiclanker.db.repos.shots import ShotsRepository
from gaggiclanker.domain.exports import slog_to_raw
from gaggiclanker.domain.models import Profile
from gaggiclanker.sync.derive import derive_shot
from tests.lever_shot import (
    LEVER_PROFILE,
    RAMP_END_G,
    SOAK_END_G,
    TARGET_YIELD_G,
    lever_shot,
    without_scale,
)
from tests.profile_rows import own_version, profile_stopping_at
from tests.recipes.test_api import data

RAMP_CUP_SHARE = {
    "channel": "cup_weight",
    "window": {"phase": "ramp"},
    "op": "at_end",
    "relative_to": "target_yield",
    "compare": {"op": "<=", "value": 0.15},
}


async def file_lever(
    app: FastAPI,
    *,
    device_id: str = "000900",
    scale: bool = True,
    has_pressure: bool | None = None,
    clear_flag: bool = False,
) -> tuple[int, int, int]:
    """The lever shot filed under a version: (shot id, recipe id, version id)."""
    db: Database = app.state.db
    profile, _ = await ProfilesRepository(db).ensure_version(
        Profile.model_validate(LEVER_PROFILE), owner=None
    )
    bean = await BeansRepository(db).create(
        BeanWrite(name="Constructed", roast_level="medium", process="washed")
    )
    grinder = await GrindersRepository(db).create(
        GrinderWrite(name="Constructed", step_unit="numbers_lower_finer")
    )
    recipes = RecipesRepository(db)
    await own_version(db, profile.id)
    row = await recipes.create(
        RecipeWrite(name="Constructed lever", bean_id=bean.id, grinder_id=grinder.id),
        RecipeVersionWrite(
            drink="espresso",
            profile_version_id=profile.id,
            dose_g=18.0,
            target_yield_g=TARGET_YIELD_G,
        ),
    )
    slog = lever_shot() if scale else without_scale(lever_shot())
    if clear_flag:
        # A scale shot whose connection bit was never set: the weights are the evidence.
        slog = dataclasses.replace(
            slog, samples=[s.model_copy(update={"si": (s.si or 0) & ~0x0004}) for s in slog.samples]
        )
    derived = derive_shot(
        slog,
        slog_to_raw(slog),
        device_id=device_id,
        source="import",
        profile=LEVER_PROFILE,
        has_pressure=has_pressure,
    )
    derived.shot.profile_version_id = profile.id
    shot = await ShotsRepository(db).insert(derived.shot, derived.samples)
    assert row.current_version_id is not None
    assert await recipes.assign_shot(shot, row.current_version_id)
    return shot, row.id, row.current_version_id


async def evaluate(
    client: httpx.AsyncClient, shot: int, expressions: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    response = await client.post(f"/api/shots/{shot}/evaluate", json={"expressions": expressions})
    assert response.status_code == 200, response.text
    results: list[dict[str, Any]] = data(response)["results"]
    return results


async def test_results_come_back_one_per_expression_in_order(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    shot, _, _ = await file_lever(app)
    results = await evaluate(
        client,
        shot,
        [
            RAMP_CUP_SHARE,
            {"channel": "cup_weight", "op": "at_end", "window": {"phase": "soak"}},
            {"channel": "cup_weight", "op": "at_end", "window": {"phase": "decline"}},
            {"channel": "pressure", "op": "max"},
        ],
    )
    assert [r["unit"] for r in results] == ["share", "g", "g", "bar"]
    assert results[0]["value"] == pytest.approx(round(RAMP_END_G / TARGET_YIELD_G, 3))
    assert results[0]["held"] is False
    assert results[0]["sentence"] == (
        "cup weight at the end of the ramp, as a share of the target yield, at most 0.15"
    )
    assert results[1]["value"] == SOAK_END_G and results[1]["kind"] == "measured"
    assert results[2]["value"] is None and results[2]["absent"] == "phase_not_reached"
    assert results[2]["why"]
    assert results[3]["value"] is not None
    assert json.loads(results[0]["method"])["channel"] == "cup_weight"
    assert (await evaluate(client, shot, [])) == []


async def test_a_value_is_the_one_stored_for_the_phase(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    shot, _, _ = await file_lever(app)
    row = await ShotsRepository(app.state.db).get(shot)
    assert row is not None and row.phases
    phases = row.phases
    for phase in phases:
        numbers = phase["metrics"]
        [cup, gained, peak] = await evaluate(
            client,
            shot,
            [
                {
                    "channel": "cup_weight",
                    "op": "at_end",
                    "window": {"phase_number": phase["phase_number"]},
                },
                {
                    "channel": "cup_weight",
                    "op": "gained",
                    "window": {"phase_number": phase["phase_number"]},
                },
                {
                    "channel": "scale_flow",
                    "op": "max",
                    "window": {"phase_number": phase["phase_number"]},
                },
            ],
        )
        assert cup["value"] == numbers["cup_weight_end_g"]
        assert gained["value"] == numbers["cup_weight_gained_g"]
        assert peak["value"] == numbers["scale_flow_peak_g_s"]


async def test_relative_to_follows_the_filing_and_nothing_stored_moves(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    shot, recipe_id, _ = await file_lever(app)
    recipes = RecipesRepository(app.state.db)
    before = await ShotsRepository(app.state.db).get(shot)
    assert before is not None
    [first] = await evaluate(client, shot, [RAMP_CUP_SHARE])
    other = await recipes.add_version(
        recipe_id,
        RecipeVersionPatch(
            target_yield_g=60.0,
            intent="a longer shot",
            profile_version_id=await profile_stopping_at(app.state.db, recipe_id, 60.0),
        ),
    )
    assert other is not None
    assert await recipes.assign_shot(shot, other.id)
    [second] = await evaluate(client, shot, [RAMP_CUP_SHARE])
    assert first["value"] == round(RAMP_END_G / 36.0, 3)
    assert second["value"] == round(RAMP_END_G / 60.0, 3)
    assert second["held"] is False
    again = await ShotsRepository(app.state.db).get(shot)
    # Only the filing moved; every derived number is where it was.
    assert again is not None
    assert (again.phases, again.diagnostics) == (before.phases, before.diagnostics)
    [dose, own, unfiled] = await evaluate(
        client,
        shot,
        [
            {**RAMP_CUP_SHARE, "relative_to": "dose"},
            {**RAMP_CUP_SHARE, "relative_to": "final_weight"},
            {**RAMP_CUP_SHARE, "relative_to": "dose", "window": {"phase": "nothing"}},
        ],
    )
    assert dose["value"] == round(RAMP_END_G / 18.0, 3)
    assert own["value"] == 1.0
    assert unfiled["absent"] == "no_such_phase"


async def test_a_shot_with_no_scale_answers_not_recorded_never_zero(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    shot, _, _ = await file_lever(app, scale=False)
    [cup, flow, pressure] = await evaluate(
        client,
        shot,
        [
            RAMP_CUP_SHARE,
            {"channel": "scale_flow", "op": "max"},
            {"channel": "pressure", "op": "max"},
        ],
    )
    assert (cup["value"], cup["absent"], cup["held"]) == (None, "not_recorded", None)
    assert (flow["value"], flow["absent"]) == (None, "not_recorded")
    assert pressure["value"] is not None


async def test_a_shot_that_is_not_in_the_filing_has_no_target_to_divide_by(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    db: Database = app.state.db
    slog = lever_shot()
    derived = derive_shot(slog, slog_to_raw(slog), device_id="000901", source="import")
    shot = await ShotsRepository(db).insert(derived.shot, derived.samples)
    [result] = await evaluate(client, shot, [RAMP_CUP_SHARE])
    # No profile, so no named phases: the filing is not what is missing first.
    assert result["absent"] in ("no_target", "no_such_phase")
    [result] = await evaluate(
        client,
        shot,
        [{"channel": "cup_weight", "op": "at_end", "relative_to": "target_yield"}],
    )
    assert result["absent"] == "no_target"


async def test_a_malformed_expression_is_a_422_that_names_the_field_and_never_echoes_it(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    shot, _, _ = await file_lever(app)
    secret = "SECRET-VALUE-7731"
    response = await client.post(
        f"/api/shots/{shot}/evaluate",
        json={
            "expressions": [
                RAMP_CUP_SHARE,
                {"channel": secret, "op": "mean"},
                {
                    "channel": "pressure",
                    "op": "mean",
                    "window": {"phase": secret, "phase_number": 1},
                },
                {"channel": "pressure", "op": "time_above", "threshold": secret},
                {"channel": "pressure", "op": "mean", secret: 1},
            ]
        },
    )
    assert response.status_code == 422
    body = response.json()
    assert body["ok"] is False
    assert secret not in response.text
    details = body["error"]["details"]
    fields = {d["field"] for d in details}
    assert "expressions.1.channel" in fields
    assert any(f.startswith("expressions.2") for f in fields)
    assert "expressions.3.threshold" in fields
    assert not any(f.startswith("expressions.0") for f in fields)
    assert "expressions.4" in fields  # an unknown key is reported on the object holding it
    # The values sent are never repeated.
    for detail in details:
        assert set(detail) == {"field", "message", "type"}
        assert "7731" not in detail["message"]
    assert secret not in json.dumps([d["message"] for d in details])
    assert "request_id" in body["meta"]


async def test_at_most_fifty_expressions_are_answered(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    shot, _, _ = await file_lever(app)
    one = {"channel": "pressure", "op": "max"}
    assert len(await evaluate(client, shot, [one] * 50)) == 50
    response = await client.post(f"/api/shots/{shot}/evaluate", json={"expressions": [one] * 51})
    assert response.status_code == 422
    assert response.json()["error"]["details"][0]["field"] == "expressions"


async def test_an_unknown_shot_is_a_404_and_a_body_that_is_not_an_object_list_a_400(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    response = await client.post("/api/shots/9999/evaluate", json={"expressions": []})
    assert response.status_code == 404
    shot, _, _ = await file_lever(app)
    assert (await client.post(f"/api/shots/{shot}/evaluate", json={})).status_code == 400
    assert (
        await client.post(f"/api/shots/{shot}/evaluate", json={"expressions": ["mean"]})
    ).status_code == 400


async def test_the_route_reads_and_writes_nothing(app: FastAPI, client: httpx.AsyncClient) -> None:
    shot, _, _ = await file_lever(app)
    db: Database = app.state.db
    tables = ("shots", "shot_samples", "recipe_versions", "shot_judgements")
    counts = [await db.fetch_one(f"SELECT COUNT(*) AS n FROM {t}") for t in tables]  # noqa: S608
    await evaluate(client, shot, [RAMP_CUP_SHARE])
    after = [await db.fetch_one(f"SELECT COUNT(*) AS n FROM {t}") for t in tables]  # noqa: S608
    assert [dict(c or {}) for c in counts] == [dict(a or {}) for a in after]


async def test_every_consumer_of_the_scale_rule_reads_the_weights_and_not_the_flag(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    """The real-fixture lever shot, flag cleared, filed under a 36 g target and over it.

    Each assertion fails if its consumer goes back to the row's connection flag: the
    over-target warning, the share of the target, the check subject, the list's check
    columns and the metric-language evaluation.
    """
    from gaggiclanker.shotinfo import load_shots, shot_lines

    shot, _, _ = await file_lever(app, device_id="000950", clear_flag=True)
    db: Database = app.state.db
    [facts] = await load_shots(db, [shot])

    assert facts.shot.scale_connected is False  # the firmware's word, not set
    assert facts.has_scale
    # warnings (facts.warnings) and the check subject (facts.check_subject)
    assert "over target" in {w.fault for w in facts.warnings}
    assert facts.check_subject.scale_connected is True
    assert "over target" in {w.fault for w in facts.check_subject.warnings}
    # the yield share
    shares = [line.value for line in shot_lines(facts, frozenset({"yield_share"}))]
    assert len(shares) == 1 and float(shares[0].split()[0]) > 110
    # the list's check columns (the repository's own SQL, not the facts)
    served = (await ShotsRepository(db).served([shot]))[shot]
    assert "over target" in {c.fault for c in served.checks.checks}
    # the metric-language evaluation
    [cup, share] = await evaluate(
        client,
        shot,
        [
            {"channel": "cup_weight", "op": "at_end"},
            {"channel": "cup_weight", "op": "at_end", "relative_to": "final_weight"},
        ],
    )
    assert cup["absent"] is None and cup["value"] is not None and cup["value"] > 36
    assert share["value"] == 1.0


async def test_a_flag_set_shot_with_zero_weights_has_none_of_it(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    from gaggiclanker.shotinfo import load_shots, shot_lines

    shot, _, _ = await file_lever(app, device_id="000951", scale=False)
    db: Database = app.state.db
    await db.execute("UPDATE shots SET scale_connected = 1 WHERE id = ?", (shot,))
    [facts] = await load_shots(db, [shot])

    assert facts.shot.scale_connected is True and not facts.has_scale
    assert not {w.fault for w in facts.warnings} & {"over target", "under target"}
    assert not shot_lines(facts, frozenset({"yield_share"}))
    served = (await ShotsRepository(db).served([shot]))[shot]
    assert not {c.fault for c in served.checks.checks} & {"over target", "under target"}
    [cup] = await evaluate(client, shot, [{"channel": "cup_weight", "op": "at_end"}])
    assert (cup["value"], cup["absent"]) == (None, "not_recorded")


async def test_a_limit_that_follows_the_setpoint_reads_the_filed_profiles_temperature(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    """The route, the parsed log and the stored rows (the review's evidence) agree."""
    from gaggiclanker.domain.metric_language import Expression
    from gaggiclanker.domain.metric_language import evaluate as run
    from gaggiclanker.shotinfo.evaluation import shot_data, stored_data

    shot, _, _ = await file_lever(app)
    soak_low = {
        "channel": "temperature",
        "op": "min",
        "window": {"phase": "soak"},
        "offset_from": "profile_temperature",
        "compare": {"op": ">=", "value": -2},
    }
    [result] = await evaluate(client, shot, [soak_low])
    assert result["unit"] == "°C from the setpoint"
    assert result["value"] == pytest.approx(0.2)  # the soak's low, 93.2, against the profile's 93
    assert result["held"] is True
    assert result["sentence"] == (
        "lowest value of temperature in the soak, at least 2 °C below the setpoint"
    )
    expression = Expression.model_validate(soak_low)
    for read in (shot_data, stored_data):
        data_read = await read(app.state.db, shot)
        assert data_read is not None and data_read.setpoint_c == 93.0
        assert run(expression, data_read).value == pytest.approx(0.2)
