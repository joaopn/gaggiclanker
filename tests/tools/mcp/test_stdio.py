"""``gaggiclanker mcp`` over stdio, as the ``claude_code`` chat provider's ``claude -p`` uses it.

A real subprocess speaking the real protocol. That is the point: the stdio entry
point is a *different* process with a different set of services wired (a
database and nothing else), and the failure it exists to avoid — a log line on
stdout, a missing schema, a tool that assumes the running application — only
shows up when something else is driving it.
"""

from __future__ import annotations

import json
import subprocess
import sys
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack
from pathlib import Path
from typing import Any

import pytest
from mcp.client.session import ClientSession
from mcp.client.stdio import StdioServerParameters, stdio_client
from mcp.shared.exceptions import MCPError

from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.judgements import JudgementsRepository, JudgementWrite
from gaggiclanker.db.repos.outcome_proposals import OutcomeProposalsRepository
from gaggiclanker.db.repos.recipe_proposals import RecipeProposalsRepository
from gaggiclanker.db.repos.recipes import RecipesRepository, RecipeVersionPatch
from gaggiclanker.db.repos.shot_info import ShotInfoTiersRepository, ShotInfoTierWrite
from gaggiclanker.db.schema import create_schema
from gaggiclanker.llm.chat_types import without_field_meanings
from gaggiclanker.llm.providers.claude_code import MCP_SERVER_NAME, build_mcp_config
from gaggiclanker.shotinfo.catalogue import default_tiers
from gaggiclanker.shotinfo.glossary import render_glossary
from gaggiclanker.tools.mcp.server import SERVER_NAME
from gaggiclanker.tools.scope import DESIGN_TOOLS, GENERAL_TOOLS, RECIPE_TOOLS
from tests.knowledge.insight_world import ProvenanceWorld, build_provenance_world
from tests.recipes.conftest import make_shot
from tests.review.conftest import Fixture, build_fixture

#: The subprocess has to import gaggiclanker, and a test run is not necessarily
#: cwd'd at the repository root.
REPO_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
async def archive_dir(tmp_path: Path) -> AsyncIterator[tuple[Path, Fixture]]:
    """A DATA_DIR holding a seeded archive — as the server leaves one."""
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    await create_schema(db)
    fixture = await build_fixture(db)
    await db.close()
    yield data_dir, fixture


def server_env(config: dict[str, Any]) -> dict[str, str]:
    """The environment the generated config gives the child server."""
    environment: dict[str, str] = config["mcpServers"][MCP_SERVER_NAME]["env"]
    return environment


def parameters(data_dir: Path, **env: str) -> StdioServerParameters:
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "gaggiclanker", "mcp", "--data-dir", str(data_dir)],
        env={"PATH": "/usr/bin:/bin", "PYTHONPATH": str(REPO_ROOT), **env},
        cwd=str(REPO_ROOT),
    )


async def session_for(stack: AsyncExitStack, data_dir: Path, **env: str) -> ClientSession:
    read, write = await stack.enter_async_context(stdio_client(parameters(data_dir, **env)))
    session = await stack.enter_async_context(ClientSession(read, write))
    await session.initialize()
    return session


async def test_the_entry_point_serves_the_tools_and_the_resources(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """With no Recipe in the environment it is a general conversation."""
    data_dir, _ = archive_dir
    async with AsyncExitStack() as stack:
        session = await session_for(stack, data_dir)

        tools = {tool.name for tool in (await session.list_tools()).tools}
        assert tools == GENERAL_TOOLS

        resources = {str(row.uri) for row in (await session.list_resources()).resources}
        assert f"{SERVER_NAME}://knowledge/rules" in resources


async def test_a_recipe_scoped_server_offers_the_recipe_s_tools_and_no_others(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The scope reaches the child in its environment, and narrows what it has.

    This is the half the dispatcher cannot do: the `claude_code` provider runs
    the tool loop inside the CLI, so a tool this conversation must not have is
    kept from it by not being registered here at all.
    """
    data_dir, fixture = archive_dir
    async with AsyncExitStack() as stack:
        session = await session_for(
            stack, data_dir, GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id)
        )

        tools = {tool.name for tool in (await session.list_tools()).tools}

    assert tools == RECIPE_TOOLS


async def test_a_recipe_scoped_server_refuses_another_recipe_s_shot_and_its_resource(
    archive_dir: tuple[Path, Fixture],
) -> None:
    data_dir, fixture = archive_dir
    async with AsyncExitStack() as stack:
        session = await session_for(
            stack, data_dir, GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id)
        )

        refused = await session.call_tool("get_recipe", {"recipe_id": fixture.recipe_id + 1})
        with pytest.raises(MCPError, match="can see no other"):
            await session.read_resource(f"{SERVER_NAME}://recipes/{fixture.recipe_id + 1}")
        # And its own Recipe still reads, so the refusal is the scope and not the
        # resource being broken.
        own = await session.read_resource(f"{SERVER_NAME}://recipes/{fixture.recipe_id}")
        # With its bean, the same dump `get_recipe` serves, and no archive-wide Recipe count.
        served = json.loads(own.contents[0].text)  # type: ignore[union-attr]
        assert served["bean"]["name"]
        assert "recipe_count" not in served["bean"]

    assert refused.is_error is True
    assert "can see no other" in str(refused.content)


async def test_a_query_runs_against_the_archive_the_server_left_behind(
    archive_dir: tuple[Path, Fixture],
) -> None:
    data_dir, fixture = archive_dir
    async with AsyncExitStack() as stack:
        session = await session_for(stack, data_dir)

        result = await session.call_tool(
            "query_shots", {"sql": "SELECT COUNT(*) AS n FROM v_shots"}
        )

    assert result.is_error is False
    assert result.structured_content is not None
    assert result.structured_content["rows"][0][0] == len(fixture.shots)


async def test_the_child_reads_the_tiers_per_call_so_a_change_needs_no_restart(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The settings page writes through the app's connection; the child has its own."""
    data_dir, fixture = archive_dir
    shot = fixture.shots[-1]
    async with AsyncExitStack() as stack:
        session = await session_for(stack, data_dir)
        before = await session.call_tool("get_shot", {"shot_id": shot})

        db = Database(data_dir / "gaggiclanker.db")
        await db.connect()
        try:
            await ShotInfoTiersRepository(db).set_tier(
                ShotInfoTierWrite(item_key="average_pressure", tier="base")
            )
        finally:
            await db.close()

        after = await session.call_tool("get_shot", {"shot_id": shot})

    assert before.structured_content is not None
    assert after.structured_content is not None
    assert "Average pressure: 7.8 bar" not in before.structured_content["text"]
    assert "Average pressure: 7.8 bar" in after.structured_content["text"]


async def test_the_extended_glossary_rides_with_the_first_extended_read_of_each_process(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The server lives for one run, so its state is the run's: the first successful extended,
    full or compare read carries the meanings ahead of the shot, a failed read does not use
    them up, later reads carry none, and a new process (a new run) carries them again."""
    data_dir, fixture = archive_dir
    shot, other = fixture.shots[-1], fixture.shots[-2]
    meanings = render_glossary(default_tiers(), "extended")

    def carried(result: Any) -> bool:
        assert result.structured_content is not None
        found = result.structured_content.get("field_meanings")
        if found is not None:
            assert found == meanings
            # The model reads the text content: the meanings come before the shot there too.
            text = result.content[0].text
            assert text.index("field_meanings") < text.index('"text"')
            # And the runner's preview and history reduction find it in that very text.
            assert "field_meanings" not in without_field_meanings(text)
        return found is not None

    async with AsyncExitStack() as stack:
        session = await session_for(stack, data_dir)
        base = await session.call_tool("get_shot", {"shot_id": shot})
        failed = await session.call_tool("get_shot_extended", {"shot_id": 999_999})
        first = await session.call_tool("get_shot_extended", {"shot_id": shot})
        full = await session.call_tool("get_shot_full", {"shot_id": shot})
        compared = await session.call_tool("compare_shots", {"shot_ids": [shot, other]})
    async with AsyncExitStack() as stack:
        session = await session_for(stack, data_dir)
        new_run = await session.call_tool("compare_shots", {"shot_ids": [shot, other]})

    assert failed.is_error is True
    assert [carried(r) for r in (base, first, full, compared)] == [False, True, False, False]
    assert carried(new_run) is True


async def test_a_recipe_scoped_child_answers_insights_with_this_recipe_s_confirmed_ones(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The same narrowing over the protocol, because this is the other dispatcher.

    The CLI provider's loop runs in here, so a rule that held only for the
    in-process dispatcher would hold for every provider but the default one.
    """
    data_dir, fixture = archive_dir
    await _seed_insights(data_dir, fixture)
    async with AsyncExitStack() as stack:
        session = await session_for(
            stack, data_dir, GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id)
        )

        confirmed = await session.call_tool("get_insights", {})
        unconfirmed = await session.call_tool("get_insights", {"include_unconfirmed": True})

    assert confirmed.is_error is False
    assert confirmed.structured_content is not None
    texts = {insight["text"] for insight in confirmed.structured_content["insights"]}
    assert "This Recipe's bean likes it finer." in texts
    assert "Another bean entirely." not in texts
    assert unconfirmed.is_error is True
    assert "nothing unconfirmed is evidence" in str(unconfirmed.content)


async def _seed_insights(data_dir: Path, fixture: Fixture) -> None:
    """Two insights in the archive the child will open: one of each kind."""
    from gaggiclanker.db.repos.beans import BeansRepository, BeanWrite
    from gaggiclanker.db.repos.knowledge_insights import (
        InsightScope,
        InsightsRepository,
        InsightWrite,
    )
    from gaggiclanker.db.repos.recipes import RecipesRepository

    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        row = await RecipesRepository(db).get(fixture.recipe_id)
        assert row is not None
        stranger = await BeansRepository(db).create(BeanWrite(name="Somebody else's bag"))
        repo = InsightsRepository(db)
        await repo.insert(
            InsightWrite(
                scope=InsightScope(bean_id=row.bean_id),
                text="This Recipe's bean likes it finer.",
                source="chat",
                confirmed=True,
            )
        )
        await repo.insert(
            InsightWrite(
                scope=InsightScope(bean_id=stranger.id),
                text="Another bean entirely.",
                source="chat",
                confirmed=True,
            )
        )
    finally:
        await db.close()


async def _provenance_world(data_dir: Path) -> tuple[ProvenanceWorld, dict[str, int]]:
    """Graded versions, a conversation and a few insights in the child's archive."""
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        world = await build_provenance_world(db)
        from gaggiclanker.db.repos.knowledge_insights import InsightsRepository, InsightWrite

        ids = {
            "added": await world.own("Added claim."),
            "waiting": await world.own("Waiting claim.", confirmed=False),
            "dismissed": await world.own("Dismissed claim.", confirmed=False),
            "theirs": await world.own(
                "Theirs.", recipe_id=world.stranger_recipe, version_id=world.stranger_version
            ),
            "general": await InsightsRepository(db).insert(
                InsightWrite(text="General.", source="user", confirmed=True)
            ),
        }
        await InsightsRepository(db).dismiss(ids["dismissed"])
        return world, ids
    finally:
        await db.close()


async def test_insight_provenance_and_deletion_proposals_over_stdio(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The child is a second dispatcher: the same refusals, the same cards, no removal."""
    data_dir, _ = archive_dir
    world, ids = await _provenance_world(data_dir)
    reason = "The two newest shots contradict it on every measure."
    async with AsyncExitStack() as stack:
        session = await session_for(
            stack,
            data_dir,
            GAGGICLANKER_MCP_RECIPE_ID=str(world.recipe_id),
            GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(world.v3),
            GAGGICLANKER_MCP_THREAD_ID=str(world.thread),
        )
        bare = await session_for(
            stack,
            data_dir,
            GAGGICLANKER_MCP_RECIPE_ID=str(world.recipe_id),
            GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(world.v3),
        )
        replaced = await session.call_tool(
            "record_insight",
            {
                "text": "New claim.",
                "evidence_shot_ids": [world.shot1],
                "rests_on_versions": ["v1.1"],
                "replaces_insight_id": ids["added"],
            },
        )
        no_thread = await bare.call_tool(
            "propose_insight_deletion", {"insight_id": ids["added"], "reason": reason}
        )
        proposed = await session.call_tool(
            "propose_insight_deletion", {"insight_id": ids["added"], "reason": reason}
        )

    assert no_thread.is_error is True and "no conversation" in str(no_thread.content), no_thread
    assert replaced.is_error is False, replaced.content
    assert replaced.structured_content is not None
    assert replaced.structured_content["replaces_insight_id"] == ids["added"]
    assert proposed.is_error is False, proposed.content
    assert proposed.structured_content is not None
    assert proposed.structured_content["status"] == "proposed"
    assert "Nothing is deleted" in proposed.structured_content["note"]

    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        from gaggiclanker.db.repos.knowledge_insights import InsightsRepository

        repo = InsightsRepository(db)
        # Nothing was removed: the old insight is still added, the new one is waiting.
        assert (await repo.get(ids["added"])).confirmed  # type: ignore[union-attr]
        new = await repo.get(replaced.structured_content["insight_id"])
        assert new is not None and new.confirmed is False and new.replaces_id == ids["added"]
    finally:
        await db.close()


async def test_a_general_insight_is_requested_over_stdio_and_never_added(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The child asks the same way: a quote from the person's message, a closed scope, a row."""
    data_dir, _ = archive_dir
    world, _ids = await _provenance_world(data_dir)
    said = "never suggest going finer than 8 on the Niche"
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        from gaggiclanker.db.repos.chat import ChatMessageWrite, ChatRepository

        await ChatRepository(db).add_message(
            ChatMessageWrite(thread_id=world.thread, role="user", content=said)
        )
    finally:
        await db.close()
    async with AsyncExitStack() as stack:
        session = await session_for(
            stack,
            data_dir,
            GAGGICLANKER_MCP_RECIPE_ID=str(world.recipe_id),
            GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(world.v3),
            GAGGICLANKER_MCP_THREAD_ID=str(world.thread),
        )
        bare = await session_for(
            stack,
            data_dir,
            GAGGICLANKER_MCP_RECIPE_ID=str(world.recipe_id),
            GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(world.v3),
        )
        asked = await session.call_tool(
            "request_general_insight",
            {"text": "Never go finer than 8.", "said": said, "scope": {"roast_level": "light"}},
        )
        nothing = await bare.call_tool(
            "request_general_insight", {"text": "Never go finer than 8.", "said": said}
        )

    assert nothing.is_error is True and "no conversation" in str(nothing.content), nothing
    assert asked.is_error is False, asked.content
    assert asked.structured_content is not None
    assert asked.structured_content["scope"] == {"roast_level": "light"}
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        from gaggiclanker.db.repos.knowledge_insights import InsightsRepository

        row = await InsightsRepository(db).get(asked.structured_content["insight_id"])
        assert row is not None and row.confirmed is False and row.recipe_id is None
    finally:
        await db.close()


# -- a scope that does not parse is a server that does not start -----------


def run_server(data_dir: Path, **env: str) -> subprocess.CompletedProcess[str]:
    """Start the command as the CLI would and let it reach EOF on stdin.

    A server that starts serves the protocol and exits 0 at end of input; a
    server that refuses its scope exits non-zero having printed one line on
    stderr and nothing at all on stdout, which is what "serves nothing" means
    for a process whose stdout *is* the protocol.
    """
    return subprocess.run(  # noqa: S603 - fixed argv, no shell
        [sys.executable, "-m", "gaggiclanker", "mcp", "--data-dir", str(data_dir)],
        cwd=str(REPO_ROOT),
        env={"PATH": "/usr/bin:/bin", "PYTHONPATH": str(REPO_ROOT), **env},
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=60,
    )


async def test_a_process_told_the_meanings_are_in_context_attaches_none(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The claude_code path: the run's history already holds a copy, and the runner says so
    at spawn, so the CLI's first extended read carries none. Without the flag it does."""
    data_dir, fixture = archive_dir
    shot = fixture.shots[-1]
    async with AsyncExitStack() as stack:
        told = await session_for(stack, data_dir, GAGGICLANKER_MCP_MEANINGS_IN_CONTEXT="1")
        first = await told.call_tool("get_shot_extended", {"shot_id": shot})
    async with AsyncExitStack() as stack:
        plain = await session_for(stack, data_dir)
        other = await plain.call_tool("get_shot_extended", {"shot_id": shot})

    assert first.structured_content is not None and other.structured_content is not None
    assert "field_meanings" not in first.structured_content
    assert "field_meanings" not in str(first.content[0])
    assert "field_meanings" in other.structured_content


@pytest.mark.parametrize("value", ["", "true"])
def test_a_meanings_flag_that_is_not_one_refuses_to_start(
    archive_dir: tuple[Path, Fixture], value: str
) -> None:
    data_dir, _ = archive_dir

    result = run_server(data_dir, GAGGICLANKER_MCP_MEANINGS_IN_CONTEXT=value)

    assert result.returncode != 0 and "must be 1 or unset" in result.stderr
    assert result.stdout == ""


@pytest.mark.parametrize("value", ["abc", "-1", "1e0", "", "  ", "²", "0"])
def test_a_scope_that_does_not_parse_refuses_to_start(
    archive_dir: tuple[Path, Fixture], value: str
) -> None:
    """Fail closed. Anything else serves the archive to a conversation about one Recipe."""
    data_dir, _ = archive_dir

    result = run_server(data_dir, GAGGICLANKER_MCP_RECIPE_ID=value)

    assert result.returncode != 0, result.stdout
    assert "positive integer" in result.stderr
    assert result.stdout == ""


@pytest.mark.parametrize("value", ["0", "-1"])
def test_a_flag_that_is_not_a_positive_id_refuses_to_start(
    archive_dir: tuple[Path, Fixture], value: str
) -> None:
    """The flag is checked as the variable is: argparse would take -1 happily."""
    data_dir, _ = archive_dir

    result = subprocess.run(  # noqa: S603 - fixed argv, no shell
        [
            sys.executable,
            "-m",
            "gaggiclanker",
            "mcp",
            "--data-dir",
            str(data_dir),
            "--recipe-id",
            value,
        ],
        cwd=str(REPO_ROOT),
        env={"PATH": "/usr/bin:/bin", "PYTHONPATH": str(REPO_ROOT)},
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert result.returncode != 0
    assert "positive integer" in result.stderr
    assert result.stdout == ""


def test_a_version_without_its_recipe_refuses_to_start(
    archive_dir: tuple[Path, Fixture],
) -> None:
    data_dir, fixture = archive_dir

    result = run_server(data_dir, GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(fixture.version_id))

    assert result.returncode != 0
    assert "belongs to a Recipe" in result.stderr
    assert result.stdout == ""


def test_a_version_of_another_recipe_refuses_to_start(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """Checked against the archive: the ids have to describe one experiment."""
    data_dir, fixture = archive_dir

    result = run_server(
        data_dir,
        GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id),
        GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(fixture.version_id + 9999),
    )

    assert result.returncode != 0
    assert "not a version of Recipe" in result.stderr
    assert result.stdout == ""


def test_a_conversation_of_another_recipe_refuses_to_start(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The thread is written onto every change proposed here as its room.

    One belonging to another Recipe would file this Recipe's reasoning under somebody
    else's transcript, so it gets the scope variables' answer: serve nothing,
    rather than start and refuse every proposal afterwards.
    """
    data_dir, fixture = archive_dir

    result = run_server(
        data_dir,
        GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id),
        GAGGICLANKER_MCP_THREAD_ID="987654",
    )

    assert result.returncode != 0
    assert "not a conversation of Recipe" in result.stderr
    assert result.stdout == ""


async def _general_thread(data_dir: Path, said: str) -> int:
    """A general conversation (no Recipe) in which the person has said ``said``."""
    from gaggiclanker.db.repos.chat import ChatMessageWrite, ChatRepository

    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        cursor = await db.execute("INSERT INTO chat_threads (title) VALUES (?)", ("General",))
        thread_id = int(cursor.lastrowid or 0)
        await ChatRepository(db).add_message(
            ChatMessageWrite(thread_id=thread_id, role="user", content=said)
        )
        return thread_id
    finally:
        await db.close()


async def test_a_general_conversation_s_child_starts_and_files_its_card_under_it(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The provider hands every conversation's child its thread, a general one included.

    The config is built the way the provider builds it for a general conversation (a
    thread, no Recipe), so the child this starts is the one the CLI would start. The
    request card it files has to land in that conversation, where the person answers it.
    """
    data_dir, _ = archive_dir
    said = "never suggest going finer than 8 on the Niche"
    thread_id = await _general_thread(data_dir, said)
    server = json.loads(
        build_mcp_config(
            data_dir=str(data_dir),
            executable=sys.executable,
            recipe_id=None,
            recipe_version_id=None,
            thread_id=thread_id,
        )
    )["mcpServers"][MCP_SERVER_NAME]
    assert server["env"]["GAGGICLANKER_MCP_THREAD_ID"] == str(thread_id)
    params = StdioServerParameters(
        command=server["command"],
        args=server["args"],
        env={"PATH": "/usr/bin:/bin", "PYTHONPATH": str(REPO_ROOT), **server["env"]},
        cwd=str(REPO_ROOT),
    )
    async with AsyncExitStack() as stack:
        read, write = await stack.enter_async_context(stdio_client(params))
        session = await stack.enter_async_context(ClientSession(read, write))
        await session.initialize()

        tools = {tool.name for tool in (await session.list_tools()).tools}
        asked = await session.call_tool(
            "request_general_insight", {"text": "Never go finer than 8.", "said": said}
        )

    assert tools == GENERAL_TOOLS
    assert asked.is_error is False, asked.content
    assert asked.structured_content is not None
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        from gaggiclanker.db.repos.knowledge_insights import InsightsRepository

        row = await InsightsRepository(db).get(asked.structured_content["insight_id"])
        assert row is not None
        assert (row.thread_id, row.recipe_id, row.confirmed) == (thread_id, None, False)
    finally:
        await db.close()


async def test_a_recipe_s_conversation_given_to_a_general_child_refuses_to_start(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """A Recipe's room must not get the archive-wide surface, nor its cards filed from there."""
    data_dir, fixture = archive_dir
    thread_id = await _make_thread(data_dir, fixture)

    result = run_server(data_dir, GAGGICLANKER_MCP_THREAD_ID=str(thread_id))

    assert result.returncode != 0
    assert f"Conversation {thread_id} is not a general conversation." in result.stderr
    assert result.stdout == ""


def test_a_general_child_given_a_conversation_that_does_not_exist_refuses_to_start(
    archive_dir: tuple[Path, Fixture],
) -> None:
    data_dir, _ = archive_dir

    result = run_server(data_dir, GAGGICLANKER_MCP_THREAD_ID="987654")

    assert result.returncode != 0
    assert "Conversation 987654 is not a general conversation." in result.stderr
    assert result.stdout == ""


def test_a_recipe_that_is_not_in_the_archive_refuses_to_start(
    archive_dir: tuple[Path, Fixture],
) -> None:
    data_dir, fixture = archive_dir

    result = run_server(data_dir, GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id + 9999))

    assert result.returncode != 0
    assert "No Recipe" in result.stderr
    assert result.stdout == ""


def test_a_flag_that_disagrees_with_the_environment_refuses_to_start(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """Two ways of saying the same thing; a disagreement means one is stale."""
    data_dir, fixture = archive_dir

    result = subprocess.run(  # noqa: S603 - fixed argv, no shell
        [
            sys.executable,
            "-m",
            "gaggiclanker",
            "mcp",
            "--data-dir",
            str(data_dir),
            "--recipe-id",
            str(fixture.recipe_id),
        ],
        cwd=str(REPO_ROOT),
        env={
            "PATH": "/usr/bin:/bin",
            "PYTHONPATH": str(REPO_ROOT),
            "GAGGICLANKER_MCP_RECIPE_ID": str(fixture.recipe_id + 1),
        },
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert result.returncode != 0
    assert "they must agree" in result.stderr
    assert result.stdout == ""


def test_no_scope_at_all_is_a_general_server_and_starts(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The control: absent is the one way to ask for the whole archive."""
    data_dir, _ = archive_dir

    result = run_server(data_dir)

    assert result.returncode == 0, result.stderr


async def test_the_listing_asks_for_a_new_profile_by_name_and_refuses_a_label_in_the_patch(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The MCP surface serves the draft tool as it is registered: a new profile is asked for with
    a parameter, and the document's label is not a way to name one."""
    data_dir, fixture = archive_dir
    async with AsyncExitStack() as stack:
        session = await session_for(stack, data_dir)

        listed = {tool.name: tool for tool in (await session.list_tools()).tools}
        forked = await session.call_tool(
            "draft_profile",
            {
                "base_version_id": fixture.profile_version_id,
                "patch": {"temperature": 91},
                "new_profile_name": "Over stdio",
                "reason": "A fork.",
            },
        )
        renamed = await session.call_tool(
            "draft_profile",
            {
                "base_version_id": fixture.profile_version_id,
                "patch": {"label": "Over stdio too"},
                "reason": "A rename.",
            },
        )

    properties = listed["draft_profile"].input_schema["properties"]
    assert "new_profile_name" in properties
    assert "new_profile_name" in (listed["draft_profile"].description or "")
    assert forked.is_error is False, forked.content
    assert forked.structured_content is not None
    assert forked.structured_content["status"] == "draft"
    assert renamed.is_error is True
    assert "pass new_profile_name" in json.dumps([c.model_dump() for c in renamed.content])


async def test_a_change_proposed_over_stdio_waits_and_creates_no_version(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The CLI's own tool loop obeys the same rule the dispatcher does.

    The child is a second dispatcher, so "a proposal changes nothing" has to be
    true here as well — and, because the loop runs inside the CLI, it can only
    be true by the tool behaving that way rather than by anything this process
    checks afterwards.
    """
    data_dir, fixture = archive_dir
    thread_id = await _make_thread(data_dir, fixture)
    async with AsyncExitStack() as stack:
        session = await session_for(
            stack,
            data_dir,
            GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id),
            GAGGICLANKER_MCP_THREAD_ID=str(thread_id),
        )

        refused = await session.call_tool(
            "propose_recipe_version", {"reason": "Two clicks finer.", "grind_setting": "20"}
        )
        result = await session.call_tool(
            "propose_recipe_version",
            {
                "reason": "Two clicks finer.",
                "grind_setting": "20",
                "prediction": "Compared to v1: two to four seconds longer and less sour.",
            },
        )

    assert refused.is_error is True
    assert "without a prediction" in str(refused.content)

    assert result.is_error is False, result.content
    assert result.structured_content is not None
    assert result.structured_content["status"] == "proposed"
    assert "Nothing has changed yet" in result.structured_content["note"]

    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        # Still one version, and the proposal names the conversation it came from.
        versions = await RecipesRepository(db).versions(fixture.recipe_id)
        assert [version.version_label for version in versions] == ["v1"]
        waiting = await RecipeProposalsRepository(db).waiting(fixture.recipe_id)
        assert waiting is not None
        assert waiting.thread_id == thread_id
    finally:
        await db.close()


async def _predicted_version_with_a_keep_shot(
    data_dir: Path, fixture: Fixture, *, with_shot: bool = True
) -> int:
    """A new version with a prediction and, by default, one Good shot, in the child's archive."""
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        recipes = RecipesRepository(db)
        version = await recipes.add_version(
            fixture.recipe_id,
            RecipeVersionPatch.model_validate(
                {
                    "grind_setting": "21",
                    "prediction": "Expect two seconds longer and less sour.",
                    "compares_to_version_id": None,
                }
            ),
        )
        assert version is not None
        if with_shot:
            shot_id = await make_shot(db, "000950")
            assert await recipes.assign_shot(shot_id, version.id)
            await JudgementsRepository(db).upsert(
                shot_id, JudgementWrite.model_validate({"rating": 4})
            )
        return version.id
    finally:
        await db.close()


async def test_a_grade_proposed_over_stdio_waits_and_records_nothing(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The child is a second dispatcher: its refusals and its card are the same ones."""
    data_dir, fixture = archive_dir
    # The first version states no prediction; a later one with a prediction but no
    # shot is made after it, so the version under test is the current one last.
    first_version = fixture.version_id
    shotless = await _predicted_version_with_a_keep_shot(data_dir, fixture, with_shot=False)
    version_id = await _predicted_version_with_a_keep_shot(data_dir, fixture)
    note = "Time held (31 s against 28 s); the sourness did not move."
    async with AsyncExitStack() as stack:
        no_prediction = await (
            await session_for(
                stack,
                data_dir,
                GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id),
                GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(first_version),
            )
        ).call_tool("propose_outcome", {"outcome": "held", "note": note})
        no_shot = await (
            await session_for(
                stack,
                data_dir,
                GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id),
                GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(shotless),
            )
        ).call_tool("propose_outcome", {"outcome": "held", "note": note})
        session = await session_for(
            stack,
            data_dir,
            GAGGICLANKER_MCP_RECIPE_ID=str(fixture.recipe_id),
            GAGGICLANKER_MCP_RECIPE_VERSION_ID=str(version_id),
        )
        short = await session.call_tool("propose_outcome", {"outcome": "held", "note": "held"})
        bad = await session.call_tool(
            "propose_outcome",
            {"outcome": "great", "note": "Time held; the sourness did not move at all."},
        )
        result = await session.call_tool(
            "propose_outcome",
            {
                "outcome": "partly_held",
                "note": "Time held (31 s against 28 s); the sourness did not move.",
            },
        )

    assert short.is_error is True and "A grade needs its reasons" in str(short.content)
    assert no_prediction.is_error is True
    assert "has no prediction, so there is nothing to grade" in str(no_prediction.content)
    assert no_shot.is_error is True
    assert "has no shot that counts yet" in str(no_shot.content)
    assert bad.is_error is True and "outcome must be one of" in str(bad.content)
    assert result.is_error is False, result.content
    assert result.structured_content is not None
    assert result.structured_content["status"] == "proposed"
    assert "Nothing is recorded until the person accepts it" in result.structured_content["note"]

    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        version = await RecipesRepository(db).get_version(version_id)
        assert version is not None and version.outcome is None
        waiting = await OutcomeProposalsRepository(db).waiting_for_version(version_id)
        assert waiting is not None and waiting.outcome == "partly_held"
    finally:
        await db.close()


async def _make_thread(data_dir: Path, fixture: Fixture) -> int:
    """A conversation in the archive the child will open, to be named on the proposal."""
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        cursor = await db.execute(
            "INSERT INTO chat_threads (title, recipe_id) VALUES (?, ?)",
            ("About v1", fixture.recipe_id),
        )
        return int(cursor.lastrowid or 0)
    finally:
        await db.close()


async def test_the_generated_config_forwards_the_conversation(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The thread travels beside the scope, and only when there is one."""
    data_dir, _ = archive_dir
    env = server_env(
        json.loads(
            build_mcp_config(
                data_dir=str(data_dir), executable=sys.executable, recipe_id=3, thread_id=9
            )
        )
    )
    assert env["GAGGICLANKER_MCP_THREAD_ID"] == "9"

    plain = server_env(
        json.loads(build_mcp_config(data_dir=str(data_dir), executable=sys.executable))
    )
    assert "GAGGICLANKER_MCP_THREAD_ID" not in plain


async def test_the_claude_code_provider_s_generated_config_starts_this_server(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The document the provider hands the CLI, run exactly as written.

    `python -m gaggiclanker mcp` is what reaches the server wherever the package
    lives, and the server's name is half of the provider's `--allowedTools` glob,
    so the two names must agree or the CLI is allowed nothing.
    """
    data_dir, fixture = archive_dir
    assert MCP_SERVER_NAME == SERVER_NAME
    config = json.loads(
        build_mcp_config(
            data_dir=str(data_dir),
            executable=sys.executable,
            recipe_id=fixture.recipe_id,
            recipe_version_id=fixture.version_id,
        )
    )
    # The scope travels as the child's environment, which is the only channel
    # there is: the CLI spawns this server itself.
    assert server_env(config)["GAGGICLANKER_MCP_RECIPE_ID"] == str(fixture.recipe_id)
    server = config["mcpServers"][MCP_SERVER_NAME]
    params = StdioServerParameters(
        command=server["command"],
        args=server["args"],
        env={"PATH": "/usr/bin:/bin", "PYTHONPATH": str(REPO_ROOT), **server["env"]},
        cwd=str(REPO_ROOT),
    )
    async with AsyncExitStack() as stack:
        read, write = await stack.enter_async_context(stdio_client(params))
        session = await stack.enter_async_context(ClientSession(read, write))
        initialized = await session.initialize()

        result = await session.call_tool("get_recipe", {})

    assert initialized.server_info.name == SERVER_NAME
    assert result.is_error is False
    assert result.structured_content is not None
    assert result.structured_content["recipe"]["id"] == fixture.recipe_id


async def test_an_archive_without_a_schema_is_refused_with_the_fix(
    tmp_path: Path,
) -> None:
    """Not created here: a second process creating the schema of a live database is a race."""
    from gaggiclanker.tools.mcp.stdio import serve_stdio

    empty = tmp_path / "empty"
    empty.mkdir()

    with pytest.raises(SystemExit) as caught:
        await serve_stdio(empty)

    assert "Start gaggiclanker once" in str(caught.value)


async def _designed_recipe(data_dir: Path, fixture: Fixture) -> tuple[int, int]:
    """A Recipe of the fixture's bean being designed, and its conversation."""
    from gaggiclanker.db.repos.chat import ChatRepository
    from gaggiclanker.db.repos.recipes import DesignBrief, RecipeWrite

    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        row = await RecipesRepository(db).create_design(
            RecipeWrite(name="Designed", bean_id=fixture.bean_id, grinder_id=fixture.grinder_id),
            DesignBrief(fork_profile_version_id=fixture.profile_version_id),
        )
        opened = await ChatRepository(db).open_thread(row.id)
        assert opened.thread is not None
        return row.id, opened.thread.id
    finally:
        await db.close()


async def test_a_child_for_a_recipe_being_designed_serves_the_design_tools_only(
    archive_dir: tuple[Path, Fixture],
) -> None:
    """The flag is read from the archive by the child, with the runner's own rule."""
    data_dir, fixture = archive_dir
    recipe_id, thread_id = await _designed_recipe(data_dir, fixture)
    async with AsyncExitStack() as stack:
        session = await session_for(
            stack,
            data_dir,
            GAGGICLANKER_MCP_RECIPE_ID=str(recipe_id),
            GAGGICLANKER_MCP_THREAD_ID=str(thread_id),
        )

        tools = {tool.name for tool in (await session.list_tools()).tools}
        changed = await session.call_tool(
            "propose_recipe_version", {"reason": "Finer.", "grind_setting": "18"}
        )
        drafted = await session.call_tool(
            "draft_profile",
            {"base_version_id": fixture.profile_version_id, "patch": {}, "reason": "x"},
        )
        proposed = await session.call_tool(
            "propose_initial_recipe",
            {
                "profile": {"label": "Designed over stdio", "patch": {"temperature": 92}},
                "grind_setting": "20",
                "grind_is_absolute": True,
                "dose_g": 18,
                "target_yield_g": 36,
                "reason": "A cooler, longer shot.",
            },
        )

    assert tools == DESIGN_TOOLS
    assert changed.is_error is True
    assert drafted.is_error is True
    assert proposed.is_error is False, proposed.content
    assert proposed.structured_content is not None
    assert proposed.structured_content["kind"] == "design"
    db = Database(data_dir / "gaggiclanker.db")
    await db.connect()
    try:
        waiting = await RecipeProposalsRepository(db).waiting(recipe_id)
    finally:
        await db.close()
    assert waiting is not None and waiting.thread_id == thread_id


def test_the_mcp_command_refuses_while_a_reset_is_waiting(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Same rule as the import: the archive it would open is about to be deleted."""
    from gaggiclanker.__main__ import main

    (tmp_path / "gaggiclanker.db").write_bytes(b"an archive")
    (tmp_path / "reset-requested").write_text("reset\n")
    monkeypatch.setenv("DATA_DIR", str(tmp_path))

    status = main(["mcp"])

    captured = capsys.readouterr()
    assert status == 1
    assert captured.out == ""
    assert "A reset is waiting to finish: start the app once, then run this again." in captured.err
