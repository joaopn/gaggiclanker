"""Upgrade step 15 (level 14 to 15): a proposal can carry the person's word to go on ungraded.

The database here is built from the frozen schema of level 14 with a Recipe and cards in each
state. After the step every card is there with every other column as it was, and the new column
is NULL on all of them.
"""

from __future__ import annotations

import sqlite3
from datetime import UTC, datetime
from pathlib import Path

from gaggiclanker.db import schema
from gaggiclanker.db.upgrade import upgrade_database_file
from gaggiclanker.db.upgrades import LATEST, STEPS, frozen_schema_sql, level_015
from tests.conftest import running_app
from tests.test_restore_apply import env_in, no_signal
from tests.test_restore_check import ROUTE, upload

NOW = datetime(2026, 12, 9, 12, 0, 0, tzinfo=UTC)

KEPT = (
    "SELECT id, recipe_id, base_version_id, patch_json, reason, prediction, status, kind, "
    "decline_note, suggest_major, major_reason FROM recipe_version_proposals ORDER BY id"
)


def level_fourteen(directory: Path) -> Path:
    path = directory / "gaggiclanker.db"
    conn = sqlite3.connect(path, isolation_level=None)
    try:
        conn.executescript(frozen_schema_sql(14))
        conn.execute("INSERT INTO beans (name) VALUES ('Alturas')")
        conn.execute("INSERT INTO recipes (name, bean_id) VALUES ('Morning', 1)")
        conn.execute(
            "INSERT INTO recipe_versions (recipe_id, version_major, profile_version_id) "
            "VALUES (1, 1, NULL)"
        )
        conn.execute("UPDATE recipes SET current_version_id = 1 WHERE id = 1")
        for status in ("declined", "accepted", "stale", "proposed"):
            conn.execute(
                "INSERT INTO recipe_version_proposals "
                "(recipe_id, base_version_id, patch_json, reason, prediction, status) "
                "VALUES (1, 1, '{}', 'because', 'a prediction', ?)",
                (status,),
            )
    finally:
        conn.close()
    return path


def _read(path: Path, sql: str) -> list[tuple[object, ...]]:
    conn = sqlite3.connect(path)
    try:
        return conn.execute(sql).fetchall()
    finally:
        conn.close()


def test_the_step_is_the_fifteenth_and_expects_the_frozen_level_14_schema() -> None:
    assert [s.level for s in STEPS] == list(range(1, LATEST + 1))
    assert LATEST >= 15
    built = schema.describe_sql(frozen_schema_sql(14))
    assert schema.fingerprint_of(built) == STEPS[14].expects == level_015.EXPECTS


def test_every_card_is_carried_with_no_word_to_skip_grading(tmp_path: Path) -> None:
    path = level_fourteen(tmp_path)
    kept = _read(path, KEPT)
    assert len(kept) == 4

    report = upgrade_database_file(path, tmp_path, steps=STEPS, now=NOW)

    assert report is not None and (report.from_level, report.to_level) == (14, LATEST)
    assert report.steps[0].counts == {"columns_added": 1}
    assert _read(path, KEPT) == kept
    assert _read(path, "SELECT skip_grading FROM recipe_version_proposals") == [(None,)] * 4
    conn = sqlite3.connect(path)
    try:
        assert schema.schema_differences(conn) == []
        assert conn.execute("PRAGMA user_version").fetchone()[0] == LATEST
        assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    finally:
        conn.close()


async def test_a_backup_taken_at_level_14_restores_into_this_version(tmp_path: Path) -> None:
    (tmp_path / "source").mkdir()
    backup = level_fourteen(tmp_path / "source")
    target = env_in(tmp_path / "target")
    async with running_app(target) as (app, client):
        no_signal(app)
        response = await upload(client, backup)
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["upgrade_from_level"] == 14
        applied = await client.post(f"{ROUTE}/{data['token']}/apply")
        assert applied.status_code == 202, applied.text

    async with running_app(target) as (app, client):
        assert await app.state.db.fetch_value("PRAGMA user_version") == LATEST
        rows = await app.state.db.fetch_all(
            "SELECT status, skip_grading FROM recipe_version_proposals ORDER BY id"
        )
        assert [(r["status"], r["skip_grading"]) for r in rows] == [
            ("declined", None),
            ("accepted", None),
            ("stale", None),
            ("proposed", None),
        ]
