"""A read never parses a log, a shot's checks are remembered, and nothing stale is served."""

from __future__ import annotations

import asyncio
import dataclasses

import pytest

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.recipes import RecipesRepository, RecipeVersionPatch
from gaggiclanker.db.repos.shots import CHECK_SORT, ShotsRepository
from gaggiclanker.db.repos.signatures import SignatureRepository
from gaggiclanker.domain.signature import ExpectationInput
from gaggiclanker.shotinfo.fields import shot_fields
from gaggiclanker.signatures import checks as checks_module
from gaggiclanker.signatures.service import SignatureService
from tests.lever_shot import LEVER_PROFILE, lever_shot
from tests.profile_rows import profile_stopping_at
from tests.signatures.helpers import add_shot, derived_lever, make_recipe_versions
from tests.signatures.test_carry import RAMP_CUP, _version


async def _signed(db: Database) -> tuple[int, int, int, int]:
    version = await _version(db, LEVER_PROFILE)
    recipe_version, other = await make_recipe_versions(db, version)
    shot = await add_shot(db, recipe_version_id=recipe_version, profile_version_id=version)
    rows = await SignatureService(db).propose(
        version,
        [
            ExpectationInput(tier="critical", kind="reached", phase="decline"),
            ExpectationInput(tier="critical", kind="measure", expression=RAMP_CUP),
        ],
        reason="r",
    )
    assert len(rows) == 2
    return version, recipe_version, other, shot


async def _badge(db: Database, shot: int) -> str | None:
    page = await ShotsRepository(db).list_shots(limit=50, sort=CHECK_SORT)
    return next(row.checks.badge for row in page.items if row.id == shot)


async def test_no_read_path_parses_a_log(db: Database, monkeypatch: pytest.MonkeyPatch) -> None:
    _, _, _, shot = await _signed(db)

    def refuse(*_a: object, **_k: object) -> None:
        raise AssertionError("a read parsed a log")

    # Every place a log is parsed from: the module itself and the two importers of the name.
    for target in (
        "gaggiclanker.domain.slog.parse_slog",
        "gaggiclanker.shotinfo.evaluation.parse_slog",
        "gaggiclanker.sync.derive.parse_slog",
    ):
        monkeypatch.setattr(target, refuse)
    assert await _badge(db, shot) == "ramp: early yield +3"
    document = await shot_fields(db, shot)
    assert document is not None and document.checks.badge == "ramp: early yield +3"


async def test_whatever_a_result_depends_on_changing_is_a_different_answer(db: Database) -> None:
    version, recipe_version, _, shot = await _signed(db)
    repo = SignatureRepository(db)
    service = SignatureService(db)
    assert await _badge(db, shot) == "ramp: early yield +3"

    # Another expectation in force is another fingerprint of the signature.
    (extra,) = await service.propose(
        version,
        [ExpectationInput(tier="critical", kind="reached", phase="soak")],
        reason="r",
    )
    assert extra.status == "confirmed"
    assert await _badge(db, shot) == "ramp: early yield +3"  # held: nothing new on the badge
    ramp = next(r for r in await repo.for_version(version) if r.kind == "measure")
    override = await service.propose_override(
        recipe_version_id=recipe_version,
        profile_version_id=version,
        expectation_id=ramp.id,
        compare={"op": "<=", "value": 1.3},
        reason="r",
        thread_id=None,
    )
    assert await _badge(db, shot) == "decline: skipped +2"  # in force at once
    await repo.reject_override(override.id, reason="no")
    assert await _badge(db, shot) == "ramp: early yield +3"

    # An override again, and then a refiling under a version with another target.
    again = await service.propose_override(
        recipe_version_id=recipe_version,
        profile_version_id=version,
        expectation_id=ramp.id,
        compare={"op": "<=", "value": 1.4},
        reason="r",
        thread_id=None,
    )
    assert again.status == "confirmed"
    assert await _badge(db, shot) == "decline: skipped +2"
    recipes = RecipesRepository(db)
    recipe_id = (await repo.recipe_of_version(recipe_version)) or 0
    longer = await recipes.add_version(
        recipe_id,
        RecipeVersionPatch(
            target_yield_g=100.0,
            intent="a long shot",
            profile_version_id=await profile_stopping_at(db, recipe_id, 100.0),
        ),
    )
    assert longer is not None
    assert await recipes.assign_shot(shot, longer.id)
    # 42.2 g against 100 g is 42 % of target: over 15 %, and no override on this version.
    assert await _badge(db, shot) == "ramp: early yield +3"


async def test_a_re_derived_shot_is_not_served_from_the_memory(db: Database) -> None:
    version, _, _, shot = await _signed(db)
    assert await _badge(db, shot) == "ramp: early yield +3"
    # The derivation stored something else about the shot (here: its decline is reached).
    await db.execute(
        "UPDATE shots SET phases_json = '[]', diagnostics_json = '{}' WHERE id = ?", (shot,)
    )
    assert version
    assert await _badge(db, shot) != "ramp: early yield +3"


async def test_the_memory_is_bounded_but_never_below_one_requests_working_set(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(checks_module, "MEMO_LIMIT", 2)
    version, recipe_version, _, _ = await _signed(db)
    for number in range(5):
        await add_shot(
            db,
            recipe_version_id=recipe_version,
            profile_version_id=version,
            device_id=f"0010{number:02d}",
        )
    shots = ShotsRepository(db)
    # A page of one shot at a time: the bound holds.
    for offset in range(6):
        await shots.list_shots(limit=1, offset=offset)
    assert len(checks_module._MEMO) <= 2

    # A Review sort works out all six at once and keeps all six, so the next page is warm.
    reads = 0
    original = SignatureRepository.stored_samples

    async def counting(self: SignatureRepository, ids: list[int]) -> object:
        nonlocal reads
        reads += 1 if ids else 0
        return await original(self, ids)

    monkeypatch.setattr(SignatureRepository, "stored_samples", counting)
    await shots.list_shots(limit=2, sort=CHECK_SORT)
    assert len(checks_module._MEMO) == 6
    reads_after_first = reads
    await shots.list_shots(limit=2, offset=2, sort=CHECK_SORT)
    assert reads == reads_after_first


async def test_the_list_and_the_fields_share_one_entry_per_shot(db: Database) -> None:
    _, _, _, shot = await _signed(db)
    await _badge(db, shot)
    assert len(checks_module._MEMO) == 1
    document = await shot_fields(db, shot)
    assert document is not None and document.checks.badge == "ramp: early yield +3"
    assert len(checks_module._MEMO) == 1, "the fields route used its own key"


async def test_a_replaced_copy_of_a_shot_is_not_served_from_the_memory(db: Database) -> None:
    """The importer's "a better copy": the samples change and the derived facts do not."""
    version = await _version(db, LEVER_PROFILE)
    recipe_version, _ = await make_recipe_versions(db, version)
    shot = await add_shot(db, recipe_version_id=recipe_version, profile_version_id=version)
    service = SignatureService(db)
    await service.propose(
        version,
        [
            ExpectationInput(
                tier="critical",
                kind="measure",
                expression={
                    "channel": "scale_flow",
                    "op": "max",
                    "window": {"phase": "ramp"},
                    "compare": {"op": "<=", "value": 5},
                },
            )
        ],
        reason="r",
    )
    before = await _badge(db, shot)
    assert (
        before is not None and "fast flow" in before and "ramp: fast flow" == before.split(" +")[0]
    )

    # A copy whose ramp is much faster, stored with the old derivation's facts, as an import
    # that cannot re-derive them leaves them.
    slog = lever_shot()
    samples = [
        s.model_copy(update={"vf": 9.0}) if index >= 95 else s
        for index, s in enumerate(slog.samples)
    ]
    faster = dataclasses.replace(slog, samples=samples)
    derived = derived_lever(faster)
    old = await db.fetch_one(
        "SELECT phases_json, diagnostics_json, derivation_version FROM shots WHERE id = ?", (shot,)
    )
    assert old is not None
    await asyncio.sleep(0.01)
    await ShotsRepository(db).replace_derived(
        shot,
        derived.shot.model_copy(
            update={
                "phases_json": old["phases_json"],
                "diagnostics_json": old["diagnostics_json"],
                "derivation_version": old["derivation_version"],
            }
        ),
        derived.samples,
    )

    after = await _badge(db, shot)
    assert after is not None and after.startswith("ramp: fast flow")
    document = await shot_fields(db, shot)
    assert document is not None
    measure = next(c for c in document.checks.items if c.kind == "measure")
    assert (measure.status, measure.value) == ("failed", 9.0)


async def test_a_refiling_that_changes_only_the_dose_is_a_different_answer(db: Database) -> None:
    version = await _version(db, LEVER_PROFILE)
    recipe_version, _ = await make_recipe_versions(db, version)
    shot = await add_shot(db, recipe_version_id=recipe_version, profile_version_id=version)
    await SignatureService(db).propose(
        version,
        [
            ExpectationInput(
                tier="critical",
                kind="measure",
                expression={
                    "channel": "cup_weight",
                    "op": "at_end",
                    "window": {"phase": "ramp"},
                    "relative_to": "dose",
                    "compare": {"op": "<=", "value": 2.0},
                },
            )
        ],
        reason="r",
    )
    recipes = RecipesRepository(db)
    recipe_id = (await SignatureRepository(db).recipe_of_version(recipe_version)) or 0
    # The same Recipe version's recipe but for the dose (a version with the same target and
    # profile).
    same_dose = await recipes.add_version(
        recipe_id, RecipeVersionPatch(grind_setting="15", intent="same dose")
    )
    bigger_dose = await recipes.add_version(
        recipe_id, RecipeVersionPatch(dose_g=22.0, intent="more coffee")
    )
    assert same_dose is not None and bigger_dose is not None
    # 42.2 g over 18 g is 2.34, over the limit; over 22 g it is 1.92, within it.
    first = await _badge(db, shot)
    assert first is not None and first.startswith("ramp: early yield")
    assert await recipes.assign_shot(shot, bigger_dose.id)
    second = await _badge(db, shot)
    assert second is not None and second.startswith("ramp: fast flow")
    assert await recipes.assign_shot(shot, same_dose.id)
    assert await _badge(db, shot) == first


async def test_a_re_derivation_that_changes_only_the_metrics_is_worked_out_again(
    db: Database, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, _, _, shot = await _signed(db)
    reads = 0
    original = SignatureRepository.stored_samples

    async def counting(self: SignatureRepository, ids: list[int]) -> object:
        nonlocal reads
        reads += 1 if ids else 0
        return await original(self, ids)

    monkeypatch.setattr(SignatureRepository, "stored_samples", counting)
    first = await _badge(db, shot)
    assert reads == 1
    await _badge(db, shot)
    assert reads == 1
    # The warnings stay what they were and the stored metrics gain a fact: a different derivation.
    await db.execute(
        "UPDATE shots SET diagnostics_json = json_set(diagnostics_json, '$.metrics.marker', 1) "
        "WHERE id = ?",
        (shot,),
    )
    assert await _badge(db, shot) == first
    assert reads == 2


async def test_a_quarantined_shot_has_no_checks_and_logs_nothing(db: Database) -> None:
    import structlog

    from gaggiclanker.db.repos.shots import ShotInsert

    version, recipe_version, _, _ = await _signed(db)
    shots = ShotsRepository(db)
    quarantined = await shots.insert(
        ShotInsert(
            device_id="000999",
            raw_slog=b"not a log",
            quarantined=True,
            quarantine_reason="it did not parse",
            profile_version_id=version,
        )
    )
    await RecipesRepository(db).assign_shot(quarantined, recipe_version)
    with structlog.testing.capture_logs() as logs:
        page = await shots.list_shots(limit=50, sort=CHECK_SORT, quarantined=True)
        document = await shot_fields(db, quarantined)
    row = next(r for r in page.items if r.id == quarantined)
    assert (row.checks.badge, row.checks.entries) == (None, [])
    assert document is not None and document.checks.items == []
    assert [e for e in logs if e["log_level"] in ("warning", "error")] == []


async def test_a_restored_expectation_is_not_served_the_old_answer(db: Database) -> None:
    version, _, _, shot = await _signed(db)
    assert await _badge(db, shot) == "ramp: early yield +3"
    (soak,) = await SignatureService(db).propose(
        version,
        [
            ExpectationInput(
                tier="critical",
                kind="measure",
                expression={
                    "channel": "cup_weight",
                    "op": "at_end",
                    "window": {"phase": "soak"},
                    "relative_to": "target_yield",
                    "compare": {"op": "<=", "value": 0.05},
                },
            )
        ],
        reason="r",
    )
    # In force at once: the soak's cup is over its limit.
    assert await _badge(db, shot) == "soak: early yield +4"
    repo = SignatureRepository(db)
    await repo.reject(soak.id, reason="no")
    assert await _badge(db, shot) == "ramp: early yield +3"
    await repo.restore(soak.id)
    assert await _badge(db, shot) == "soak: early yield +4"


async def test_what_the_shot_is_filed_under_is_part_of_the_key_even_when_the_shot_row_is_untouched(
    db: Database,
) -> None:
    """The recipe of a Recipe version is immutable, but nothing here relies on that: a dose, a
    target or a filing changed by a write that never touches the shot row is a different answer."""
    version = await _version(db, LEVER_PROFILE)
    first, second = await make_recipe_versions(db, version)
    shot = await add_shot(db, recipe_version_id=first, profile_version_id=version)
    service = SignatureService(db)
    ramp_expression = {
        "channel": "cup_weight",
        "op": "at_end",
        "window": {"phase": "ramp"},
        "compare": {"op": "<=", "value": 0.15},
    }
    by_dose, by_target = await service.propose(
        version,
        [
            ExpectationInput(
                tier="critical",
                kind="measure",
                expression={
                    **ramp_expression,
                    "relative_to": "dose",
                    "compare": {"op": "<=", "value": 2.0},
                },
            ),
            ExpectationInput(
                tier="important",
                kind="measure",
                expression={**ramp_expression, "relative_to": "target_yield"},
            ),
        ],
        reason="r",
    )

    async def statuses() -> dict[int, str]:
        document = await shot_fields(db, shot)
        assert document is not None
        return {c.expectation_id: c.status for c in document.checks.items if c.kind == "measure"}  # type: ignore[misc]

    assert await statuses() == {by_dose.id: "failed", by_target.id: "failed"}
    await db.execute("UPDATE recipe_versions SET dose_g = 22 WHERE id = ?", (first,))
    assert (await statuses())[by_dose.id] == "held"
    await db.execute("UPDATE recipe_versions SET target_yield_g = 400 WHERE id = ?", (first,))
    assert (await statuses())[by_target.id] == "held"
    # Moved to another version with its own dose and target, by a write that leaves the row alone.
    await db.execute(
        "UPDATE recipe_versions SET dose_g = 18, target_yield_g = 36 WHERE id = ?", (second,)
    )
    await db.execute("UPDATE shots SET recipe_version_id = ? WHERE id = ?", (second, shot))
    assert await statuses() == {by_dose.id: "failed", by_target.id: "failed"}


async def test_a_limit_that_follows_the_setpoint_is_read_again_when_the_link_moves(
    db: Database,
) -> None:
    """The setpoint of the shot's own linked version is part of the memo's key."""
    import copy

    from gaggiclanker.db.repos.profiles import ProfilesRepository
    from gaggiclanker.domain.models import Profile

    version = await _version(db, LEVER_PROFILE)
    hotter = copy.deepcopy(LEVER_PROFILE)
    hotter["temperature"] = 96.0
    hotter["label"] = "hotter"
    other, _ = await ProfilesRepository(db).ensure_version(
        Profile.model_validate(hotter), owner=None
    )
    shot = await add_shot(db, recipe_version_id=None, profile_version_id=version)
    expression = {
        "channel": "temperature",
        "op": "min",
        "window": {"phase": "soak"},
        "offset_from": "profile_temperature",
        "compare": {"op": ">=", "value": -1.0},
    }
    await SignatureService(db).propose(
        version,
        [ExpectationInput(tier="critical", kind="measure", expression=expression)],
        reason="r",
    )
    # A second version must carry the same expectation to judge a shot of its own.
    await SignatureService(db).propose(
        other.id,
        [ExpectationInput(tier="critical", kind="measure", expression=expression)],
        reason="r",
    )

    async def verdict() -> tuple[str, float | None]:
        document = await shot_fields(db, shot)
        assert document is not None
        check = next(c for c in document.checks.items if c.kind == "measure")
        return check.status, check.value

    first = await verdict()
    assert first[1] == pytest.approx(0.2, abs=0.01)  # the soak's low, 93.2, against 93
    await db.execute("UPDATE shots SET profile_version_id = ? WHERE id = ?", (other.id, shot))
    second = await verdict()
    # Read against the new link's setpoint, not the memo's old answer.
    assert second[1] == pytest.approx(-2.8, abs=0.01)  # against 96
    # The setpoint is part of the key itself, not only the link: the same shot on the same version
    # whose stored temperature reads differently is another answer, not the remembered one.
    await db.execute(
        "UPDATE profile_versions SET json = json_set(json, '$.temperature', 94) WHERE id = ?",
        (other.id,),
    )
    third = await verdict()
    assert third[1] == pytest.approx(-0.8, abs=0.01)  # against 94


async def test_a_pin_copys_shot_reads_the_setpoint_of_its_own_version_not_the_judging_ones(
    db: Database,
) -> None:
    """A pin's copy is judged by the original version, but the shot was brewed at the copy's
    temperature: the limit "2 below the setpoint" is read against 92, not the original's 93."""
    import copy

    from gaggiclanker.db.repos.profiles import ProfilesRepository
    from gaggiclanker.domain.models import Profile
    from tests.signatures.helpers import make_recipe_versions, sagging_shot

    version = await _version(db, LEVER_PROFILE)
    recipe_version, _ = await make_recipe_versions(db, version)
    cooler = copy.deepcopy(LEVER_PROFILE)
    cooler["temperature"] = 92.0
    cooler["label"] = "a pin copy"
    pin_copy, _ = await ProfilesRepository(db).ensure_version(
        Profile.model_validate(cooler), owner=None
    )
    board = await db.execute(
        "INSERT INTO profile_board (label, current_version_id, origin) VALUES ('pin', ?, 'draft')",
        (pin_copy.id,),
    )
    await db.execute(
        "INSERT INTO recipe_version_pins (recipe_version_id, board_id, profile_version_id) "
        "VALUES (?, ?, ?)",
        (recipe_version, board.lastrowid, pin_copy.id),
    )
    (floor,) = await SignatureService(db).propose(
        version,
        [
            ExpectationInput(
                tier="important",
                kind="measure",
                phase="soak",
                expression={
                    "channel": "temperature",
                    "op": "min",
                    "window": {"phase": "soak"},
                    "offset_from": "profile_temperature",
                    "compare": {"op": ">=", "value": -2.0},
                },
            )
        ],
        reason="A floor that follows the setpoint.",
    )
    on_copy = await add_shot(
        db,
        recipe_version_id=None,
        profile_version_id=pin_copy.id,
        slog=sagging_shot(90.2),
        device_id="000991",
    )
    on_original = await add_shot(
        db,
        recipe_version_id=recipe_version,
        profile_version_id=version,
        slog=sagging_shot(90.2),
        device_id="000992",
    )

    async def check(shot: int) -> tuple[str, float | None]:
        document = await shot_fields(db, shot)
        assert document is not None
        found = next(c for c in document.checks.items if c.expectation_id == floor.id)
        return found.status, found.value

    # The copy's own 92: 90.2 - 92 = -1.8 holds. Read against the judging version's 93 it would
    # be -2.8 and fail, which is what the original version's own shot (same low) does.
    copy_status, copy_value = await check(on_copy)
    original_status, original_value = await check(on_original)
    assert copy_status == "held" and copy_value == pytest.approx(-1.8, abs=0.01)
    assert original_status == "failed" and original_value == pytest.approx(-2.8, abs=0.01)
