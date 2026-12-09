"""The shots list carries each shot's Curve check and sorts by it (the Curve check column).

The checks depend on where a shot is filed, so the list works them out when it
reads, from the stored derivation and the filed version's target, and stores
nothing. Every shot here is derived from a real fixture; the one with no scale
has its weight channels zeroed and its flag cleared.
"""

from __future__ import annotations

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
from gaggiclanker.db.repos.shots import CHECK_SORT, ShotsRepository
from gaggiclanker.domain.exports import slog_to_raw
from gaggiclanker.domain.models import Profile
from gaggiclanker.domain.signature import ExpectationInput
from gaggiclanker.domain.slog import parse_slog
from gaggiclanker.signatures.service import SignatureService
from gaggiclanker.sync.derive import derive_shot
from tests.lever_shot import LEVER_PROFILE, TARGET_YIELD_G, lever_shot
from tests.profile_rows import own_version, profile_stopping_at
from tests.recipes.conftest import make_profile_version
from tests.recipes.test_api import data
from tests.shotinfo.conftest import PROFILE_204, SLOG, Archive, _without_scale


async def _add_lever(archive: Archive) -> int:
    """The constructed lever shot, filed under the archive's 36 g version."""
    await ProfilesRepository(archive.db).ensure_version(
        Profile.model_validate(LEVER_PROFILE), owner=None
    )
    slog = lever_shot()
    derived = derive_shot(
        slog, slog_to_raw(slog), device_id="000900", source="import", profile=LEVER_PROFILE
    )
    shot = await ShotsRepository(archive.db).insert(derived.shot, derived.samples)
    assert await RecipesRepository(archive.db).assign_shot(shot, archive.version_id)
    return shot


async def test_a_listed_shot_carries_its_curve_check_and_the_badge_text(archive: Archive) -> None:
    lever = await _add_lever(archive)
    page = await ShotsRepository(archive.db).list_shots(limit=10)
    rows = {row.id: row for row in page.items}

    assert rows[lever].checks.badge == "ramp: fast flow +2"
    assert [(w.phase, w.fault, w.severity) for w in rows[lever].checks.entries] == [
        ("ramp", "fast flow", "amber"),
        ("decline", "skipped", "amber"),
        ("Shot", "over target", "amber"),
    ]
    assert (
        rows[lever].checks.entries[1].detail.startswith("The shot stopped on its volumetric target")
    )
    assert rows[archive.shot].checks.badge == "Shot: under target"
    # No scale: the yield warnings need one, so there is nothing to say.
    assert rows[archive.no_scale].checks.entries == []
    # Nothing to name: no Curve check badge, and nobody has reviewed it, so the Review column is
    # the button's alone.
    assert rows[archive.no_scale].checks.badge is None
    assert rows[archive.no_scale].review.state == "unreviewed"
    assert rows[archive.no_scale].review.badge is None


async def test_the_curve_check_sort_puts_the_most_severe_first_and_the_clean_shots_last(
    archive: Archive,
) -> None:
    lever = await _add_lever(archive)
    repo = ShotsRepository(archive.db)

    worst_first = await repo.list_shots(limit=10, sort=CHECK_SORT, descending=True)
    ids = [row.id for row in worst_first.items]
    # A phase's warning before a shot-wide one, a shot with none last.
    assert ids[0] == lever
    assert ids[-1] == archive.no_scale
    # The two under-target shots start together: equal keys come newest (highest id) first.
    assert ids[1:-1] == [archive.no_pressure, archive.shot]
    assert worst_first.total == 4

    reversed_ = await repo.list_shots(limit=10, sort=CHECK_SORT, descending=False)
    assert [row.id for row in reversed_.items] == ids[::-1]


async def test_shots_with_the_same_warning_come_newest_by_start_time_not_by_id(
    archive: Archive,
) -> None:
    # The two under-target shots have the same key. The one with the older id
    # started later, so start time, not id, decides who is newest.
    assert archive.shot < archive.no_pressure
    await archive.db.execute(
        "UPDATE shots SET started_at = ? WHERE id = ?", ("2026-03-05T10:00:00.000Z", archive.shot)
    )
    await archive.db.execute(
        "UPDATE shots SET started_at = ? WHERE id = ?",
        ("2026-03-04T10:00:00.000Z", archive.no_pressure),
    )
    repo = ShotsRepository(archive.db)

    newest_first = [
        row.id for row in (await repo.list_shots(limit=10, sort=CHECK_SORT, descending=True)).items
    ]
    assert newest_first[:2] == [archive.shot, archive.no_pressure]
    oldest_first = [
        row.id for row in (await repo.list_shots(limit=10, sort=CHECK_SORT, descending=False)).items
    ]
    assert oldest_first == newest_first[::-1]


async def test_the_curve_check_sort_pages_by_offset_and_refuses_a_cursor(archive: Archive) -> None:
    lever = await _add_lever(archive)
    repo = ShotsRepository(archive.db)
    everything = [row.id for row in (await repo.list_shots(limit=10, sort=CHECK_SORT)).items]
    second = await repo.list_shots(limit=2, offset=2, sort=CHECK_SORT)
    assert [row.id for row in second.items] == everything[2:]
    assert second.total == 4
    assert second.next_cursor is None
    assert everything[0] == lever
    with pytest.raises(ValueError, match="cursor"):
        await repo.list_shots(sort=CHECK_SORT, cursor="anything")


async def test_refiling_a_shot_changes_its_listed_warnings_and_its_place_in_the_sort(
    archive: Archive,
) -> None:
    lever = await _add_lever(archive)
    recipes = RecipesRepository(archive.db)
    repo = ShotsRepository(archive.db)
    roomy = await recipes.add_version(
        archive.recipe_id,
        RecipeVersionPatch(
            target_yield_g=60.0,
            intent="a longer shot",
            profile_version_id=await profile_stopping_at(archive.db, archive.recipe_id, 60.0),
        ),
    )
    assert roomy is not None
    # Under a 60 g target the lever's 42.2 g is 70 %: under, not over.
    assert await recipes.assign_shot(lever, roomy.id)
    page = await repo.list_shots(limit=10, sort=CHECK_SORT)
    row = next(item for item in page.items if item.id == lever)
    assert [w.fault for w in row.checks.entries] == ["fast flow", "skipped", "under target"]

    assert await recipes.assign_shot(lever, None)
    row = next(item for item in (await repo.list_shots(limit=10)).items if item.id == lever)
    assert [w.fault for w in row.checks.entries] == ["fast flow", "skipped"]
    assert row.checks.badge == "ramp: fast flow +1"


async def test_the_list_and_the_recipe_routes_serve_the_curve_check_and_the_sort(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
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
    slog = lever_shot()
    derived = derive_shot(
        slog, slog_to_raw(slog), device_id="000900", source="import", profile=LEVER_PROFILE
    )
    shot = await ShotsRepository(db).insert(derived.shot, derived.samples)
    assert row.current_version_id is not None
    assert await recipes.assign_shot(shot, row.current_version_id)

    listed: dict[str, Any] = data(await client.get("/api/shots?sort=check&order=desc"))
    assert [item["id"] for item in listed["items"]] == [shot]
    assert listed["items"][0]["checks"]["badge"] == "ramp: fast flow +2"
    assert listed["items"][0]["checks"]["state"] == "entries"
    assert listed["items"][0]["review"]["state"] == "unreviewed"
    assert [w["fault"] for w in listed["items"][0]["checks"]["entries"]] == [
        "fast flow",
        "skipped",
        "over target",
    ]
    detail: dict[str, Any] = data(await client.get(f"/api/recipes/{row.id}"))
    in_recipe = detail["versions"][0]["shots"]
    assert [item["checks"]["badge"] for item in in_recipe] == ["ramp: fast flow +2"]
    assert (await client.get("/api/shots?sort=check&cursor=abc")).status_code == 400


async def test_the_curve_check_state_sorts_entries_then_pass_then_unchecked(
    archive: Archive,
) -> None:
    lever = await _add_lever(archive)
    db = archive.db
    # Two shots with no warning (no scale, so nothing about the yield is raised): same bytes,
    # one linked to a profile version with a signature in force, one linked to nothing.
    passing, unchecked = archive.no_scale, archive.no_pressure
    await db.execute("DELETE FROM shots WHERE id = ?", (unchecked,))
    slog = _without_scale(parse_slog(SLOG.read_bytes()))
    derived = derive_shot(
        slog, SLOG.read_bytes(), device_id="000207", profile=PROFILE_204, has_pressure=True
    )
    unchecked = await ShotsRepository(db).insert(derived.shot, derived.samples)
    assert await RecipesRepository(db).assign_shot(unchecked, archive.version_id)
    version = await make_profile_version(db, "Alturas signed", temperature=93.0)
    await db.execute("UPDATE shots SET profile_version_id = ? WHERE id = ?", (version, passing))
    await SignatureService(db).propose(
        version,
        [
            ExpectationInput(
                tier="important",
                kind="measure",
                expression={
                    "channel": "temperature",
                    "op": "mean",
                    "compare": {"op": "between", "low": 0, "high": 200},
                },
            )
        ],
        reason="the group stays in range",
    )

    repo = ShotsRepository(db)
    page = await repo.list_shots(limit=10, sort=CHECK_SORT, descending=True)
    states = {row.id: row.checks.state for row in page.items}
    assert states[lever] == "entries" and states[archive.shot] == "entries"
    assert states[passing] == "pass"
    assert states[unchecked] == "unchecked"
    order = [row.id for row in page.items]
    assert order.index(lever) < order.index(passing) < order.index(unchecked)
    assert order.index(archive.shot) < order.index(passing)
    assert order[-1] == unchecked
    oldest_first = await repo.list_shots(limit=10, sort=CHECK_SORT, descending=False)
    assert [row.id for row in oldest_first.items] == order[::-1]
