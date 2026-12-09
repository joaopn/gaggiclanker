"""Level 14 to level 15: a proposal can carry the person's word to go on without grading.

What changes in the database: ``recipe_version_proposals`` gains one trailing column,
``skip_grading`` (``TEXT``, nullable). It holds the person's own words when they told the
Recipe chat to make a change without grading the version it leaves first, so that the card can
show them. The table ends with a column, so ``ADD COLUMN`` leaves it as the schema file defines
it. No view selects from the table, so none changes.

What is carried forward: every row, unchanged. Every existing card was made when the agent
could not leave an ungraded version at all, so none of them has such a word, which is exactly
what NULL means.

What the person does: nothing. The upgrade runs when the app starts, after a backup.

This module is frozen: it imports nothing from the application. It never begins or commits a
transaction and never sets the level; the runner does.
"""

from __future__ import annotations

import sqlite3

from gaggiclanker.db.upgrades.step import Step

__all__ = ["EXPECTS", "STEP"]

#: The fingerprint of ``schemas/level_014.sql``, the database this step upgrades.
EXPECTS = "2e79d66c5b86"


def run(conn: sqlite3.Connection) -> dict[str, int]:
    conn.execute("ALTER TABLE recipe_version_proposals ADD COLUMN skip_grading TEXT")
    return {"columns_added": 1}


STEP = Step(level=15, expects=EXPECTS, foreign_keys_off=False, run=run)
