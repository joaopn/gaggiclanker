"""Whether a version may become a profile's active one: the one check every path asks.

Make active, a Recipe going back to another of its versions, and the agent's card proposing
that going back all ask the same question about a profile version, and a card must never offer
what the person's press would then refuse. So the question lives here once, in a module that
reads the archive and the safety bounds and nothing else: :class:`~.board.BoardService` asks it
for the person's routes, and the propose tool asks it before the card is written (the tool may
not reach the board service, which also runs the sync).
"""

from __future__ import annotations

from pydantic import ValidationError

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.profile_board import BoardRow, ProfileBoardRepository
from gaggiclanker.db.repos.profiles import (
    SYNTHETIC_BASE_LABEL,
    ProfilesRepository,
    ProfileVersionRow,
    document_for,
)
from gaggiclanker.domain.profile_policy import ProfileRejected, enforce, outside_bounds_sentence
from gaggiclanker.drafts.proposals import DraftProposals
from gaggiclanker.infra.errors import AppError, Conflict, NotFound, Unprocessable
from gaggiclanker.settings_service import SettingsService

__all__ = ["Activation"]


class Activation:
    """Reads only: the archive and the safety bounds as they are now."""

    def __init__(self, db: Database, settings: SettingsService) -> None:
        self.profiles = ProfilesRepository(db)
        self.board = ProfileBoardRepository(db)
        self.proposals = DraftProposals(db, settings)

    async def policy_refusal(self, version: ProfileVersionRow) -> str | None:
        """Why this version may not be pushed under the safety bounds as they are now, if so.

        A profile that was valid when it was drafted may not be under the bounds a person has
        since tightened, and the schema may reject a document an older build stored. The plan,
        the push and "make active" all ask this one question.
        """
        try:
            profile = document_for(version, await self.profiles.name_of(version))
            _, changes = enforce(profile, await self.proposals.bounds())
        except (ProfileRejected, Unprocessable, ValidationError) as exc:
            return str(exc)
        if changes:
            return outside_bounds_sentence(changes)
        return None

    async def activatable(self, row: BoardRow, version_id: int) -> ProfileVersionRow:
        """The version, when it may become this profile's active one; else the refusal."""
        version = await self.profiles.get_version(version_id)
        if version is None:
            raise NotFound(f"No profile version {version_id}")
        if version.label == SYNTHETIC_BASE_LABEL:
            raise Conflict(
                "That is the empty baseline new drafts are compared with, not a version of a "
                "profile.",
                details={"reason": "synthetic_base"},
            )
        if await self.board.get_version_entry(row.id, version.id) is None:
            owner = await self.board.find_live_by_listed_version(version.id)
            raise Conflict(
                f"That version belongs to {owner.label}, not to {row.label}."
                if owner is not None
                else f"That is not a version of {row.label}.",
                details={"reason": "other_profile" if owner is not None else "not_listed"},
            )
        if version.id == row.current_version_id:
            return version
        refusal = await self.policy_refusal(version)
        if refusal is not None:
            raise Conflict(
                f"That version cannot go on the machine: {refusal}.",
                details={"reason": "policy"},
            )
        return version

    async def revert_target(
        self, recipe_id: int, profile_version_id: int | None
    ) -> tuple[BoardRow, ProfileVersionRow] | None:
        """What going back to a Recipe version that brews ``profile_version_id`` makes active.

        ``None`` when nothing on the profile list moves: the version names no profile, the Recipe
        has no live profile, or the profile already brews that version. Otherwise the profile
        and the version to make active, or the refusal :meth:`activatable` raises.
        """
        row = await self.board.moved_by_revert(recipe_id, profile_version_id)
        if row is None or profile_version_id is None:
            return None
        return row, await self.activatable(row, profile_version_id)

    async def revert_refusal(self, recipe_id: int, profile_version_id: int | None) -> str | None:
        """Why going back to a Recipe version that brews ``profile_version_id`` would be
        refused, in the sentence the person's revert gets; ``None`` when it would not be."""
        try:
            await self.revert_target(recipe_id, profile_version_id)
        except AppError as exc:
            return exc.message
        return None
