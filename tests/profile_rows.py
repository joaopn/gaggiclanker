"""A profile no Recipe has, for a test that needs a Recipe (a Recipe brews a profile, and a profile
has at most one Recipe)."""

from __future__ import annotations

import itertools
import json
from pathlib import Path
from typing import Any

import httpx

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.profile_board import BoardRowWrite, ProfileBoardRepository
from gaggiclanker.db.repos.profiles import ProfilesRepository
from gaggiclanker.domain.models import Profile

_FIXTURE = Path(__file__).resolve().parent / "fixtures" / "profiles" / "docs-medium-18g.json"
_counter = itertools.count(1)


async def free_profile_version(
    db: Database, label: str | None = None, *, stop: float | None = None
) -> int:
    """A new profile on the list, switched off, with no Recipe: the version it has active.

    Each call makes another profile (its own label), so a test that makes several Recipes gives
    each its own. ``stop`` is where the document stops the shot on the scale (36 g when left out):
    a Recipe version states the yield its profile stops at, so a test about another yield asks for
    a profile that stops there.
    """
    document = json.loads(_FIXTURE.read_text())
    document["label"] = label or f"Profile {next(_counter)}"
    if stop is not None:
        for phase in document["phases"]:
            for target in phase.get("targets") or []:
                if target["type"] == "volumetric" and target["value"] == 36:
                    target["value"] = stop
    version, _ = await ProfilesRepository(db).ensure_version(
        Profile.model_validate(document), owner=None
    )
    row = await ProfileBoardRepository(db).insert(
        BoardRowWrite(
            label=document["label"],
            current_version_id=version.id,
            origin="adopted",
            on_machine=False,
        )
    )
    return row.current_version_id


def database_of(client: httpx.AsyncClient) -> Database:
    """The database behind a test client wired to the app in-process."""
    app: Any = client._transport.app  # type: ignore[attr-defined]
    db: Database = app.state.db
    return db


async def with_a_profile(client: httpx.AsyncClient, body: dict[str, Any]) -> dict[str, Any]:
    """``POST /api/recipes``'s body with a profile no Recipe has, when it names none (and the
    drink every new version states, Espresso unless the body says another)."""
    version = dict(body.get("version") or {})
    version.setdefault("drink", "espresso")
    if version.get("profile_version_id") is None and "profile_version_id" not in version:
        version["profile_version_id"] = await free_profile_version(database_of(client))
    return {**body, "version": version}


async def own_version(db: Database, version_id: int) -> int:
    """Put the profile version on the list as a profile of its own (switched off), so that a Recipe
    can start on it; a version a profile already owns is left as it is. Returns the version."""
    version = await ProfilesRepository(db).get_version(version_id)
    assert version is not None
    if version.board_id is None:
        await ProfileBoardRepository(db).insert(
            BoardRowWrite(
                label=version.label,
                current_version_id=version_id,
                origin="adopted",
                on_machine=False,
            )
        )
    return version_id


async def another_version(db: Database, version_id: int, **changes: Any) -> int:
    """Another version of the same profile: the document of ``version_id`` with these top-level
    fields changed, owned and listed by the profile (not made active)."""
    profiles = ProfilesRepository(db)
    version = await profiles.get_version(version_id)
    assert version is not None and version.board_id is not None and version.profile is not None
    made, _ = await profiles.ensure_version(
        Profile.model_validate({**version.profile, **changes}), owner=version.board_id
    )
    await ProfileBoardRepository(db).add_version(version.board_id, made.id, "edit")
    return made.id


async def profile_stopping_at(db: Database, recipe_id: int, grams: float) -> int:
    """Another version of the Recipe's profile that stops the shot on the scale at ``grams``: for a
    test that needs a Recipe version stating another yield, since a version states the yield its
    profile stops at. Every volumetric stop is capped at ``grams`` and the largest becomes it."""
    from gaggiclanker.db.repos.recipes import RecipesRepository

    current = await RecipesRepository(db).current_version(recipe_id)
    assert current is not None and current.profile_version_id is not None
    version = await ProfilesRepository(db).get_version(current.profile_version_id)
    assert version is not None and version.profile is not None
    phases: list[dict[str, Any]] = json.loads(json.dumps(version.profile["phases"]))
    targets = [
        target
        for phase in phases
        for target in phase.get("targets") or []
        if target["type"] == "volumetric"
    ]
    largest = max(float(target["value"]) for target in targets)
    for target in targets:
        value = float(target["value"])
        target["value"] = grams if value == largest else min(value, grams)
    return await another_version(db, current.profile_version_id, phases=phases)
