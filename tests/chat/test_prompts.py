"""The two chat prompts, as they render.

One prompt per kind of conversation, and the goldens are what stop a wording
change from being invisible: these are the instructions a model follows, so a
diff here is a behaviour change however small the edit looked.

The Recipe prompt's `{{scope}}` is rendered with a marker rather than with a real
opening context. The context has a golden of its own
(`golden/recipe-chat-context.txt`) and pinning it twice would mean every change to
the ledger's wording failing two files; what this golden is for is the
*instructions* around it.
"""

from __future__ import annotations

import re
from collections.abc import AsyncIterator
from pathlib import Path

import pytest

from gaggiclanker.chat.runner import (
    DESIGN_CHAT_PROMPT,
    GENERAL_CHAT_PROMPT,
    RECIPE_CHAT_PROMPT,
    prompt_for,
)
from gaggiclanker.db.connection import Database
from gaggiclanker.db.repos.llm import PromptsRepository
from gaggiclanker.db.schema import create_schema
from gaggiclanker.llm.prompts import DEFAULT_PROMPTS_DIR, PromptService, seed_prompts
from gaggiclanker.shotinfo.catalogue import default_tiers
from gaggiclanker.shotinfo.glossary import render_glossary
from gaggiclanker.tools.registry import registry
from gaggiclanker.tools.scope import ToolScope

GOLDEN = Path(__file__).resolve().parent / "golden"

#: What `{{scope}}` is rendered with here. Not a context: the context is pinned
#: by its own golden, and a prompt golden carrying a copy would fail twice for
#: one change.
SCOPE_MARKER = "<<the opening context goes here>>"

#: What `{{shot_fields}}` is rendered with in the goldens, for the same reason:
#: the glossary has its own golden (`tests/shotinfo/golden/glossary.txt`).
FIELDS_MARKER = "<<the shot field glossary goes here>>"


@pytest.fixture
async def prompts(tmp_path: Path) -> AsyncIterator[PromptService]:
    """The shipped prompt files, seeded into a real table and rendered from it."""
    db = Database(tmp_path / "prompts.db")
    await db.connect()
    await create_schema(db)
    repo = PromptsRepository(db)
    await seed_prompts(repo, DEFAULT_PROMPTS_DIR)
    try:
        yield PromptService(repo)
    finally:
        await db.close()


@pytest.mark.parametrize(
    ("name", "variables", "golden"),
    [
        (
            RECIPE_CHAT_PROMPT,
            {"scope": SCOPE_MARKER, "shot_fields": FIELDS_MARKER},
            "chat-recipe-prompt.txt",
        ),
        (DESIGN_CHAT_PROMPT, {"scope": SCOPE_MARKER}, "chat-design-prompt.txt"),
        (
            GENERAL_CHAT_PROMPT,
            {"scope": SCOPE_MARKER, "shot_fields": FIELDS_MARKER},
            "chat-general-prompt.txt",
        ),
    ],
)
async def test_the_rendered_prompt_matches_the_golden_file(
    prompts: PromptService,
    update_golden: bool,
    name: str,
    variables: dict[str, str],
    golden: str,
) -> None:
    rendered = (await prompts.load(name, variables)).system

    path = GOLDEN / golden
    if update_golden:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(rendered, encoding="utf-8")
        pytest.skip("golden file rewritten")
    assert path.exists(), "run with --update-golden to create it"
    assert rendered == path.read_text(encoding="utf-8")


async def test_every_variable_the_recipe_prompt_uses_is_declared_and_provided(
    prompts: PromptService,
) -> None:
    """An undefined variable raises, so this is the only way to find a typo."""
    rendered = await prompts.load(
        RECIPE_CHAT_PROMPT, {"scope": SCOPE_MARKER, "shot_fields": FIELDS_MARKER}
    )

    assert rendered.declared == ["scope", "shot_fields"]
    assert SCOPE_MARKER in rendered.system
    assert FIELDS_MARKER in rendered.system


async def test_the_general_prompt_takes_the_kitchen_s_grinders_and_the_glossary(
    prompts: PromptService,
) -> None:
    rendered = await prompts.load(
        GENERAL_CHAT_PROMPT, {"scope": SCOPE_MARKER, "shot_fields": FIELDS_MARKER}
    )

    assert rendered.declared == ["scope", "shot_fields"]
    assert FIELDS_MARKER in rendered.system
    # Last, as in the Recipe prompt: what the conversation is handed follows the instructions.
    assert rendered.system.rstrip().endswith(SCOPE_MARKER)


async def test_every_chat_prompt_says_the_grinder_s_record_settles_which_way_its_dial_runs(
    prompts: PromptService,
) -> None:
    """The agent said "assuming lower number means finer" with the grinder's notes saying so."""
    for name in (RECIPE_CHAT_PROMPT, DESIGN_CHAT_PROMPT, GENERAL_CHAT_PROMPT):
        system = " ".join(
            (await prompts.load(name, {"scope": "", "shot_fields": ""})).system.split()
        )
        assert "Which way a numbered dial runs, and anything else the person wrote" in system
        assert 'Never write "assuming a lower number is finer" — the record says.' in system


async def test_every_chat_prompt_pins_what_to_do_with_a_general_insight(
    prompts: PromptService,
) -> None:
    """The sentences are pinned: the agent asks on a card, never says it is saved before the
    block says it was added, and treats a `your note` line as the person's instruction."""
    for name in (RECIPE_CHAT_PROMPT, DESIGN_CHAT_PROMPT, GENERAL_CHAT_PROMPT):
        system = " ".join(
            (await prompts.load(name, {"scope": "", "shot_fields": ""})).system.split()
        )
        assert (
            "When the person asks you to remember something everywhere, or to always or never "
            "do something, call `request_general_insight` quoting their words, and say the "
            "card is waiting for them to press Add."
        ) in system
        assert (
            'Never say it is saved before the section "GENERAL INSIGHTS FROM THIS '
            'CONVERSATION" in what you were handed says it was added.'
        ) in system
        assert (
            "A general insight marked `your note` is the person's standing instruction: follow "
            "it, and when the shots contradict it say so in words."
        ) in system


async def test_only_the_recipe_prompt_says_what_to_do_when_the_shots_contradict_a_general_insight(
    prompts: PromptService,
) -> None:
    """The General and Design conversations have no `record_insight` to point at."""
    sentence = (
        "When this Recipe's shots contradict a general insight, do not ask to change it: "
        "record an insight for this Recipe saying it does not hold here and why "
        "(record_insight), and say so in words. This Recipe's own insights come first in "
        "your list and win over a general one. This holds for a `your note` insight too: "
        "follow it until one of this Recipe's own insights says it does not hold here, and "
        "when this Recipe's shots contradict it, propose that Recipe insight rather than only "
        "saying so."
    )
    said = {}
    for name in (RECIPE_CHAT_PROMPT, DESIGN_CHAT_PROMPT, GENERAL_CHAT_PROMPT):
        system = " ".join(
            (await prompts.load(name, {"scope": "", "shot_fields": ""})).system.split()
        )
        said[name] = sentence in system
        if name != RECIPE_CHAT_PROMPT:
            assert "record_insight" not in system, name
    assert said == {
        RECIPE_CHAT_PROMPT: True,
        DESIGN_CHAT_PROMPT: False,
        GENERAL_CHAT_PROMPT: False,
    }


@pytest.mark.parametrize("name", [RECIPE_CHAT_PROMPT, GENERAL_CHAT_PROMPT])
async def test_the_glossary_comes_after_the_shared_rules(prompts: PromptService, name: str) -> None:
    system = (
        await prompts.load(name, {"scope": SCOPE_MARKER, "shot_fields": FIELDS_MARKER})
    ).system

    assert system.index("PROPOSE, NEVER ACT") < system.index(FIELDS_MARKER)


def test_the_prompt_follows_the_conversation_s_kind() -> None:
    assert prompt_for(ToolScope.for_thread(3, 9)) == RECIPE_CHAT_PROMPT
    assert prompt_for(ToolScope.for_thread(3, 9, designing=True)) == DESIGN_CHAT_PROMPT
    assert prompt_for(ToolScope()) == GENERAL_CHAT_PROMPT


async def test_the_design_prompt_takes_the_design_context(prompts: PromptService) -> None:
    rendered = await prompts.load(DESIGN_CHAT_PROMPT, {"scope": SCOPE_MARKER})

    assert rendered.declared == ["scope"]
    assert SCOPE_MARKER in rendered.system


async def test_the_design_prompt_says_what_designing_is_and_is_not(
    prompts: PromptService,
) -> None:
    # Read as prose: where the lines wrap is not what is being tested.
    system = " ".join((await prompts.load(DESIGN_CHAT_PROMPT, {"scope": ""})).system.split())

    # Nothing exists until the person accepts, and one card replaces the last.
    assert "nothing exists yet" in system
    assert "a newer card replaces the one waiting" in system
    # Ask first, but briefly.
    assert "Never a questionnaire" in system
    # The Recipes are evidence and outrank the rules; the profile is new.
    assert "THEY OUTRANK THE RULES" in system
    assert "THE PROFILE IS NEW, SO NAME IT" in system
    # And it is the design and nothing else: version 1's shots are analysed in
    # a new conversation, and the person is told so before they accept.
    assert "becomes the Recipe's ordinary one" not in system
    assert "one conversation is one version's work" in system
    assert "this design conversation is done" in system
    # A decline arrives as a turn of its own, and is answered, not re-sent.
    assert '"Declined:"' in system
    assert "never the same card" in system
    # None of the experiment's rules, which do not apply to a baseline.
    assert "GRADE FIRST" not in system


async def test_the_grind_number_rule_is_one_text_in_both_first_recipe_prompts(
    prompts: PromptService,
) -> None:
    """The starting point and the design conversation state it identically."""
    rule = await prompts.render_fragment("fragments/grind-number")
    design = (await prompts.load(DESIGN_CHAT_PROMPT, {"scope": ""})).system
    starting = (await prompts.load("starting_point", {})).system

    assert "NEVER INVENT A GRIND NUMBER" in rule
    assert rule.strip() in design
    assert rule.strip() in starting


async def test_the_recipe_prompt_says_what_a_grade_and_a_proposal_have_to_be(
    prompts: PromptService,
) -> None:
    """The behaviour the whole piece exists for, in the words it is given in."""
    system = (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system

    assert "GRADE FIRST" in system
    assert "inconclusive" in system
    assert "new hypothesis" in system
    assert "One change at a time" in system
    assert "Good shots are the target" in system
    # It never decides the experiment is over.
    assert "never tell them to stop or to carry on" in system
    # And it knows it can see one Recipe.
    assert "this Recipe and nothing else" in system


async def test_the_recipe_prompt_sends_an_accepted_version_to_a_new_conversation(
    prompts: PromptService,
) -> None:
    """One conversation is one version, and the person is told so when they accept.

    The Accept button on a card in the chat sends a message that starts with
    "Accepted:" (the web's `acceptedMessage`); this is what the agent is told to
    do with it, for a change and for a first recipe alike, since the turn after
    a design is accepted is answered by this prompt.
    """
    system = " ".join(
        (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system.split()
    )

    assert "WHEN THEY ACCEPT, THIS CONVERSATION IS DONE" in system
    assert '"Accepted:"' in system
    assert "they must start a new conversation" in system
    assert "Discuss in chat on the Recipe page" in system
    assert "version 1 was designed" in system


async def test_the_recipe_prompt_says_an_accepted_change_needs_nothing_on_the_machine(
    prompts: PromptService,
) -> None:
    """A grind change needs no push, and the agent must not invent one.

    Asked what to do after accepting a grind change, the agent made up a
    profile push, a staging queue and a step to log the shot against the
    version. None exists (a profile is made active in the list, and a grind change is not one): the
    profile is already on the machine, and the next shots on it are filed under the new
    version by themselves.
    """
    system = " ".join(
        (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system.split()
    )

    assert "An accepted change puts nothing on the machine" in system
    assert "A change to the grind or the dose needs nothing there" in system
    # A yield on a profile that stops on the scale is the profile's: the agent drafts the stop
    # rather than telling the person to stop by hand while the machine stops at the old weight.
    assert "the machine stops at the profile's stop whatever the Recipe says" in system
    assert "a different yield is a `draft_profile` that moves the stop" in system
    assert "Only on a profile with no stop on the scale does a yield change need nothing" in system
    assert "filed under the new version by themselves" in system
    assert "There is nothing to push, make active, stage or log, and no queue" in system
    assert "never describe a step this archive does not have" in system


async def test_the_recipe_prompt_answers_a_declined_card_in_the_same_conversation(
    prompts: PromptService,
) -> None:
    """The Decline button's turn starts with "Declined:"; nothing changed, so it stays here."""
    system = " ".join(
        (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system.split()
    )

    assert '"Declined:"' in system
    assert "this conversation carries on about the same version" in system
    assert "never the same change again" in system


async def test_the_general_prompt_sends_a_recipe_change_to_that_recipe_s_group(
    prompts: PromptService,
) -> None:
    system = (await prompts.load(GENERAL_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system

    assert "YOU CANNOT CHANGE A RECIPE HERE" in system
    # The Chat page picks a Recipe by its group in the conversation list; the agent
    # names what is on the screen, not the folders the page used to have.
    assert "say which Recipe to start a conversation in (+ New here in its group)" in " ".join(
        system.split()
    )
    assert "folder" not in system
    assert "propose_recipe_version" not in system
    assert "query_shots" in system


#: The real glossary, not a marker: it names tools too, and they have to be in
#: every scope it is rendered into.
GLOSSARY = render_glossary(default_tiers())


@pytest.mark.parametrize(
    ("name", "variables", "scope"),
    [
        (
            RECIPE_CHAT_PROMPT,
            {"scope": SCOPE_MARKER, "shot_fields": GLOSSARY},
            ToolScope.for_thread(3, 9),
        ),
        (
            DESIGN_CHAT_PROMPT,
            {"scope": SCOPE_MARKER},
            ToolScope.for_thread(3, 9, designing=True),
        ),
        (GENERAL_CHAT_PROMPT, {"scope": SCOPE_MARKER, "shot_fields": GLOSSARY}, ToolScope()),
    ],
)
async def test_a_prompt_names_no_tool_this_conversation_does_not_have(
    prompts: PromptService, name: str, variables: dict[str, str], scope: ToolScope
) -> None:
    """Prose drifts from a list that moved; this is what notices.

    Every backticked token that happens to be a registered tool is checked —
    the prompts also backtick words like `inconclusive`, which are not tools and
    are none of this test's business.
    """
    system = (await prompts.load(name, variables)).system
    registered = set(registry.names())

    named = {token for token in re.findall(r"`([a-z_]+)`", system) if token in registered}

    assert named, "a prompt that names no tool at all is probably a rendering bug"
    assert named <= scope.tools, sorted(named - scope.tools)


async def test_both_prompts_carry_the_shared_rules(prompts: PromptService) -> None:
    """The fragment is expanded, not merely referenced."""
    for name, variables in (
        (RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""}),
        (GENERAL_CHAT_PROMPT, {"scope": "", "shot_fields": ""}),
    ):
        system = " ".join((await prompts.load(name, variables)).system.split())

        assert "NEVER INVENT DATA" in system, name
        assert "PROPOSE, NEVER ACT" in system, name
        assert "{{>" not in system, name
        # The rules for reading a shot, which the chat prompts carry as well as a review's.
        assert "A SHOT'S WARNINGS ARE FACTS, NOT VERDICTS" in system, name
        assert "never restate one as your own opinion" in system, name
        assert "EXECUTION SCORE" not in system and "INDICATORS" not in system, name
        assert "Sour AND bitter in the same cup is channeling" in system, name
        assert "do NOT suggest a finer grind for it" in system, name


async def test_the_recipe_prompt_names_the_three_shot_tools_and_the_search(
    prompts: PromptService,
) -> None:
    system = (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system

    for tool_name in ("get_shot", "get_shot_extended", "get_shot_full", "list_recipe_shots"):
        assert f"`{tool_name}`" in system, tool_name
    assert "shots of both compared versions" not in system


async def test_the_recipe_prompt_sends_the_agent_to_the_extended_call_for_shots_it_holds(
    prompts: PromptService,
) -> None:
    rendered = (
        await prompts.load(
            RECIPE_CHAT_PROMPT, {"scope": SCOPE_MARKER, "shot_fields": FIELDS_MARKER}
        )
    ).system
    flat = " ".join(rendered.split())
    assert "each already in its base information" in flat
    assert "`get_shot` and `list_recipe_shots` only repeat what is in front of you" in flat
    assert "`get_shot_full` repeats it along with the extended lines" in flat
    assert "so `get_shot_extended` is the call that adds something" in flat


async def test_the_recipe_prompt_says_the_conversation_s_profile_is_already_given(
    prompts: PromptService,
) -> None:
    rendered = (
        await prompts.load(
            RECIPE_CHAT_PROMPT, {"scope": SCOPE_MARKER, "shot_fields": FIELDS_MARKER}
        )
    ).system
    flat = " ".join(rendered.split())
    assert "the one this version brews is in it whole, as stored" in flat
    assert "and so is the compared version's when that is a different profile version" in flat
    assert "`get_profile` is for other profiles and versions" in flat


async def test_the_design_prompt_is_not_told_a_profile_is_already_given(
    prompts: PromptService,
) -> None:
    """A design conversation works from a fork source and reads profiles with the tool."""
    flat = " ".join(
        (await prompts.load(DESIGN_CHAT_PROMPT, {"scope": SCOPE_MARKER})).system.split()
    )
    assert "already in" not in flat.split("get_profile")[0][-200:]
    assert "`get_profile` reads a profile's whole document" in flat


def test_the_recipe_prompt_says_how_to_swap_the_override_in_force() -> None:
    """The sentence the agent reads about swapping a version's different limit, pinned (the
    golden pins the whole prompt; this names the rule so a rewrite has to keep it)."""
    text = " ".join(
        (Path(__file__).parents[2] / "gaggiclanker" / "prompts" / "chat-recipe.yaml")
        .read_text()
        .split()
    )
    assert (
        "A version has one different limit at a time, so to swap the one in force for another "
        "(for the same expectation or another), `propose_signature_override` cannot: ask with "
        "`replace_override`."
    ) in text


def test_the_recipe_prompt_lets_the_person_skip_the_grade_and_names_the_rule() -> None:
    """The person's word to go ahead without grading, and the rule it is an exception to, in
    the same sentence (the golden pins the whole prompt; this names the rule)."""
    text = " ".join(
        (Path(__file__).parents[2] / "gaggiclanker" / "prompts" / "chat-recipe.yaml")
        .read_text()
        .split()
    )
    assert (
        "do it, even though the rule is that this version's own prediction is graded before you "
        "propose the next change"
    ) in text
    assert "passing `skip_grading` with their words" in text
    assert (
        "Never suggest un-discarding a shot, or rating one, only so that a grade can go through."
    ) in text
    assert (
        "When this version has no counted shot, say there is nothing to grade and ask whether "
        "to go ahead without grading."
    ) in text


async def test_the_design_prompt_puts_the_roaster_s_numbers_before_the_rules(
    prompts: PromptService,
) -> None:
    """With no Recipe of this bean, a light roast was designed at the rules' 94 °C while its
    bag said 90-91 °C: the evidence order had no place for the roaster's advice (the golden
    pins the whole prompt; this names the rule so a rewrite has to keep it)."""
    flat = " ".join(
        (await prompts.load(DESIGN_CHAT_PROMPT, {"scope": SCOPE_MARKER})).system.split()
    )
    assert "THE ROASTER'S NUMBERS FOR THIS BEAN COME BEFORE THE RULES" in flat
    assert (
        "They are about this bean, so they outrank the rules, which are about roast levels and "
        "processes in general, and other beans' Recipes on this grinder. Only the numbers the "
        "person chose and this bean's own Recipes outrank them"
    ) in flat
    assert "A roaster's grind setting is never one of them" in flat


def test_the_starting_point_puts_the_roaster_s_numbers_before_the_roast_level() -> None:
    """The starting point's roast-level ranges are the same generic rule, so the same order."""
    text = " ".join(
        (Path(__file__).parents[2] / "gaggiclanker" / "prompts" / "starting_point.yaml")
        .read_text()
        .split()
    )
    assert "**The roaster's numbers come first, then the roast level, then the process.**" in text
    assert (
        "They are about this bean, so they outrank the roast-level ranges below, the rules and "
        "other beans' Recipes"
    ) in text


def _prompt_text(name: str) -> str:
    path = Path(__file__).parents[2] / "gaggiclanker" / "prompts" / f"{name}.yaml"
    return " ".join(path.read_text().split())


def test_the_recipe_prompt_ranks_the_roaster_s_numbers_below_the_shots() -> None:
    """In a Recipe conversation the shots outrank the roaster; the rules rank below both."""
    text = _prompt_text("chat-recipe")
    assert "THE ROASTER'S NUMBERS ARE ABOUT THE COFFEE, THE SHOTS ARE ABOUT THIS KITCHEN" in text
    assert (
        "Here they rank below this Recipe's shots and the person's ratings, which were brewed "
        "on this kit, and above the generic rules."
    ) in text
    assert "never move a number back to the roaster's against what the shots say" in text


def test_the_general_prompt_says_get_recipe_carries_the_bean() -> None:
    text = _prompt_text("chat-general")
    assert (
        "`get_recipe` also carries the Recipe's bean: its description, often the roaster's text "
        "with their brew numbers, and the person's notes, both whole."
    ) in text


async def test_the_recipe_prompt_grades_a_recorded_outcome_again_when_shots_were_counted_since(
    prompts: PromptService,
) -> None:
    system = " ".join(
        (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system.split()
    )

    assert "is graded again when the record says shots were counted since it was recorded" in system
    assert "accepting it replaces the recorded outcome" in system
    # The old rule is now the otherwise: it must not read as a ban on grading twice.
    assert "Otherwise, if the person has already answered a grade of yours" in system


async def test_the_inconclusive_exception_names_the_rule_it_is_an_exception_to(
    prompts: PromptService,
) -> None:
    system = " ".join(
        (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system.split()
    )
    rule = "propose the outcome first and then the next version in the same answer"

    assert "When your grade is inconclusive, your answer is another shot on this version" in system
    sentence = next(part for part in system.split(". ") if "the one exception to" in part)
    assert rule in sentence
    # And the rule it excepts is still there, so the name points at something.
    assert (
        "Propose its outcome first (`propose_outcome`) and then propose the next version" in system
    )


async def test_the_recipe_prompt_promises_a_recorded_grade_only_for_an_open_outcome(
    prompts: PromptService,
) -> None:
    system = " ".join(
        (await prompts.load(RECIPE_CHAT_PROMPT, {"scope": "", "shot_fields": ""})).system.split()
    )

    assert "accepting that version records the grade you proposed" in system
    assert "This is for a version whose outcome is still open." in system
    assert "accepting a version does not record it" in system
    assert "when you had proposed a grade for this version while its outcome was open" in system
