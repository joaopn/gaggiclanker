"""A real database, and a Recipe already wired to a bean and a grinder.

Same rule as the rest of the suite: a real SQLite file, the real schema, no
mocked repositories. Half of what these tests assert is a constraint —
``UNIQUE(recipe_id, major, minor)``, the foreign keys, the CHECK on every vocabulary
column — and none of those exist in a mock.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from pathlib import Path

import pytest

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.beans import BeansRepository, BeanWrite
from gaggiclanker.db.repos.grinders import GrindersRepository, GrinderWrite
from gaggiclanker.db.repos.judgements import JudgementsRepository
from gaggiclanker.db.repos.pins import PinsRepository, PinWrite
from gaggiclanker.db.repos.profile_board import BoardRowWrite, ProfileBoardRepository
from gaggiclanker.db.repos.profiles import ProfilesRepository
from gaggiclanker.db.repos.recipes import RecipesRepository
from gaggiclanker.db.repos.shots import ShotInsert, ShotsRepository
from gaggiclanker.db.schema import create_schema
from gaggiclanker.domain.models import Profile


@pytest.fixture
async def db(tmp_path: Path) -> AsyncIterator[Database]:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    database = Database(data_dir / "gaggiclanker.db")
    await database.connect()
    await create_schema(database)
    try:
        yield database
    finally:
        await database.close()


@dataclass(slots=True)
class Fixtures:
    """The ids a Recipe needs to exist, plus the repositories under test."""

    db: Database
    bean_id: int
    grinder_id: int
    recipes: RecipesRepository
    shots: ShotsRepository
    judgements: JudgementsRepository


@pytest.fixture
async def wired(db: Database) -> Fixtures:
    bean = await BeansRepository(db).create(
        BeanWrite(name="Ethiopia Guji", roaster="Hasbean", roast_level="light", process="natural")
    )
    grinder = await GrindersRepository(db).create(
        GrinderWrite(name="Niche Zero", burr_type="conical", step_unit="numbers_lower_finer")
    )
    return Fixtures(
        db=db,
        bean_id=bean.id,
        grinder_id=grinder.id,
        recipes=RecipesRepository(db),
        shots=ShotsRepository(db),
        judgements=JudgementsRepository(db),
    )


async def make_profile_version(
    db: Database,
    label: str,
    temperature: float | None = None,
    *,
    owned: bool = True,
    stop: float | None = None,
) -> int:
    """A stored profile version with this label, through the real repository.

    Built from a shipped fixture rather than hand-written JSON so that the row
    is one the parser and the content hash both accept. A version is what a profile brews,
    whatever it is called, so two labels alone would be one version: the label is also the
    document's description, which is what makes two labels two brews.

    ``temperature`` is what the document brews at, which is where a Recipe
    version's temperature comes from: 0 is the firmware's "not set", so passing
    it is how a test makes a profile that states none.

    ``stop`` is where the document stops the shot on the scale, in grams (36 when left out): a
    Recipe version states the yield its profile stops at, so a test about another yield asks
    for a profile that stops there.
    """
    document = json.loads(
        (
            Path(__file__).resolve().parents[1] / "fixtures" / "profiles" / "docs-medium-18g.json"
        ).read_text()
    )
    document["label"] = label
    document["description"] = label
    if temperature is not None:
        document["temperature"] = temperature
    if stop is not None:
        for phase in document["phases"]:
            for target in phase.get("targets") or []:
                if target["type"] == "volumetric" and target["value"] == 36:
                    target["value"] = stop
    profile = Profile.model_validate(document)
    version, _ = await ProfilesRepository(db).ensure_version(profile, owner=None)
    if owned:
        # A Recipe starts on a profile's active version, so the profile is on the list.
        from gaggiclanker.db.repos.profile_board import BoardRowWrite, ProfileBoardRepository

        # Names are unique among live profiles, so a second profile of the same document label
        # (a test that makes several versions) gets a name of its own.
        board = ProfileBoardRepository(db)
        name, n = profile.label, 1
        while await board.find_live_by_label(name) is not None:
            n += 1
            name = f"{profile.label} ({n})"
        await board.insert(
            BoardRowWrite(
                label=name, current_version_id=version.id, origin="adopted", on_machine=False
            )
        )
    return version.id


async def make_shot(
    db: Database,
    device_id: str,
    *,
    profile_version_id: int | None = None,
    profile_id_on_device: str = "",
    duration_ms: int = 28_000,
    started_at: str = "2026-04-01T08:00:00.000Z",
    final_weight_g: float | None = 36.0,
) -> int:
    """One shot row, with bytes that are not a `.slog` and do not need to be.

    `raw_slog` is NOT NULL and nothing in these tests parses it: what is under
    test is the Recipe a shot is attached to, not the curve. Anything that needs a
    real file uses the fake device, which serves the real fixtures.
    """
    return await ShotsRepository(db).insert(
        ShotInsert(
            device_id=device_id,
            raw_slog=b"not-a-slog",
            started_at=started_at,
            duration_ms=duration_ms,
            profile_version_id=profile_version_id,
            profile_id_on_device=profile_id_on_device,
            final_weight_g=final_weight_g,
        )
    )


async def make_pin(db: Database, recipe_version_id: int, copy_label: str) -> tuple[int, int, int]:
    """A pin of a Recipe version: a profile version called ``copy_label``, its profile-list row and
    the record. Returns (pin id, the copy's profile version, the row)."""
    copy = await make_profile_version(db, copy_label)
    row = await ProfileBoardRepository(db).insert(
        BoardRowWrite(label=copy_label, current_version_id=copy, origin="draft")
    )
    pin = await PinsRepository(db).insert(
        PinWrite(recipe_version_id=recipe_version_id, board_id=row.id, profile_version_id=copy)
    )
    return pin.id, copy, row.id
