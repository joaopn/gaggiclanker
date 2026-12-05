"""Which tools exist in a conversation, and what each one may touch.

A conversation is one of two kinds and the kind is a **limit**, not a hint.
A Recipe conversation has a third surface while its Recipe is being designed.

A **Recipe** conversation is about one version of one Recipe, and every tool it has
is bounded by that Recipe: it reads that Recipe's versions, shots, predictions and
outcomes, the knowledge tiers, and nothing else. There is no archive-wide SQL
in it, no list of other Recipes, and no way to ask about a shot filed somewhere
else — not because a prompt asks nicely, but because the tool that would answer
is not offered and would be refused if it were called anyway.

A **General** conversation is the other half: the whole archive, read-only. It
answers "which beans did I like most" and "what does pre-infusion do", and it
cannot change a Recipe, because changing a Recipe is an argument that belongs in that
Recipe's own room where the prediction ledger is in front of the model.

A Recipe **being designed** has no recipe yet, so its conversation is neither: it
has no shots to read and no recipe to change, and what it does is work out the
first recipe with the person and propose it whole. Its surface is
:data:`DESIGN_TOOLS`. Whether a Recipe is being designed is read from the archive
at the start of every turn (:meth:`ToolScope.resolve`), so the turn after the
initial recipe is accepted is an ordinary Recipe conversation in the same thread.

**This module is the single source.** Three consumers ask it the same question:
the function-calling schemas the runner sends a provider, the dispatcher that
decides whether a call runs, and the stdio MCP server the ``claude_code``
provider spawns — which is handed the scope in its environment because its tool
loop runs inside the CLI, out of the dispatcher's reach. A second list anywhere
(a switch in the runner, a filter in the web, an "allowed tools" constant in the
MCP entry point) is how one of the three comes to offer something the other two
refuse, and the refusal then reads as a bug in the model rather than as the rule
it is.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from gaggiclanker.db.connection import Database

__all__ = [
    "DESIGN_RULE",
    "DESIGN_TOOLS",
    "GENERAL_TOOLS",
    "RECIPE_TOOLS",
    "ChatKind",
    "ToolScope",
]

#: What a conversation is about. Exactly two, because there are exactly two
#: things an agent can be pointed at here: one experiment, or the archive.
type ChatKind = Literal["general", "recipe"]

#: The tools a Recipe conversation has. Everything here is bounded by the Recipe:
#: ``get_recipe`` and ``propose_recipe_version`` refuse another Recipe's id, the three
#: shot tools (``get_shot``, ``get_shot_extended``, ``get_shot_full``) and
#: ``compare_shots`` refuse a shot filed elsewhere, and ``list_recipe_shots`` — the
#: shot search — takes no Recipe at all: it reads the one this conversation is about.
#:
#: What is deliberately absent is as much of the design as what is here.
#: ``query_shots`` and ``describe_schema`` would be a way around the scope in
#: one SELECT; ``list_recipes``, ``list_beans`` and ``list_grinders`` would name
#: other coffees.
RECIPE_TOOLS: frozenset[str] = frozenset(
    {
        "compare_shots",
        "draft_profile",
        "get_insights",
        "get_knowledge_chunk",
        "get_rules",
        "get_profile",
        "get_recipe",
        "get_shot",
        "get_shot_extended",
        "get_shot_full",
        "list_profiles",
        "list_recipe_shots",
        "propose_insight_deletion",
        "propose_outcome",
        "propose_recipe_version",
        "propose_rollback",
        "propose_signature",
        "propose_signature_override",
        "record_insight",
        "request_general_insight",
        "request_signature_change",
        "search_knowledge",
    }
)

#: The tools a conversation about a Recipe **being designed** has. Its recipe does
#: not exist yet, so every tool that reads shots or changes a recipe is absent:
#: there are no shots, ``propose_recipe_version`` and ``draft_profile`` change a
#: recipe that is not there (their refusal points at the tool that is), and
#: ``record_insight`` would be a lesson drawn from nothing brewed. A design has no Recipe
#: insights to propose deleting, so ``propose_insight_deletion`` is here for a *general* insight
#: only, on the person's own words. What is here
#: is what designing needs — the Recipe and its brief, the profile library and any
#: one profile's whole document, the knowledge tiers — and
#: ``propose_initial_recipe``, which proposes the whole first recipe as one card.
#: No archive-wide read: the other Recipes the design may learn from are in the
#: opening context as a snapshot, and nothing here browses them.
DESIGN_TOOLS: frozenset[str] = frozenset(
    {
        "get_insights",
        "get_knowledge_chunk",
        "get_profile",
        "get_rules",
        "get_recipe",
        "list_profiles",
        "propose_initial_recipe",
        "propose_insight_deletion",
        "propose_signature",
        "request_general_insight",
        "request_signature_change",
        "search_knowledge",
    }
)

#: The tools a General conversation has: every read of the archive, plus the two
#: proposals that belong to no Recipe — a starting point for a bean nobody has
#: brewed yet, and a profile draft, which waits for a person on its card either way.
#:
#: ``propose_insight_deletion`` is here for a general insight only, on the person's own words.
#:
#: Absent: ``propose_recipe_version`` and ``record_insight``, because a Recipe is
#: changed and learned about in its own folder, where the ledger and the
#: evidence are in front of the model; and ``list_recipe_shots``, which has no
#: Recipe to list.
GENERAL_TOOLS: frozenset[str] = frozenset(
    {
        "compare_shots",
        "describe_schema",
        "draft_profile",
        "get_insights",
        "get_knowledge_chunk",
        "get_profile",
        "get_rules",
        "get_recipe",
        "get_shot",
        "get_shot_extended",
        "get_shot_full",
        "list_beans",
        "list_grinders",
        "list_profiles",
        "list_recipes",
        "propose_insight_deletion",
        "query_shots",
        "request_general_insight",
        "search_knowledge",
    }
)


#: What a conversation about a Recipe being designed is told when it reaches for a
#: tool that changes or reads a recipe. One sentence for every such refusal —
#: the scope's, `propose_recipe_version`'s and `draft_profile`'s — because they are
#: one rule, and a model that met it phrased three ways would read three.
DESIGN_RULE = (
    "This Recipe is being designed: its version 1 does not exist yet, so there is nothing to "
    "change and there are no shots to read. propose_initial_recipe is how version 1 is "
    "proposed."
)

#: Why one particular tool is not here, where the kind's own rule would say
#: something untrue. Keyed by name because each of these is refused for the
#: same reason wherever it is called.
_REASONS: dict[str, str] = {
    "list_recipe_shots": (
        "It lists the shots of the one Recipe a conversation is about, and this one is about "
        "the archive. query_shots reads any Recipe's shots here."
    ),
}


@dataclass(frozen=True, slots=True)
class ToolScope:
    """One conversation's kind and, when it has one, the experiment it is about.

    Frozen: a scope is decided when a turn starts, from the thread, and nothing
    downstream may widen it. The default is General, which is the weaker of the
    two in the direction that matters — it can read everything and change no
    Recipe — so a caller that forgets to pass one cannot accidentally get a Recipe's
    proposal tools pointed at the wrong Recipe.
    """

    kind: ChatKind = "general"
    #: The Recipe a Recipe conversation is about, and ``None`` in a General one. Tools
    #: that take a ``recipe_id`` read it from here and refuse any other.
    recipe_id: int | None = None
    #: The version being argued. Not a limit — the whole Recipe's history is what a
    #: grade is made against — but it is what the opening context is built from.
    recipe_version_id: int | None = None
    #: The Recipe has no recipe yet and this conversation is designing one. Only
    #: ever true in a Recipe conversation, and read from the Recipe itself by
    #: :meth:`resolve` — never passed along from an earlier turn.
    designing: bool = False

    @classmethod
    def for_thread(
        cls, recipe_id: int | None, recipe_version_id: int | None = None, *, designing: bool = False
    ) -> ToolScope:
        """The scope of a conversation, from the thread's two columns and the Recipe's flag.

        For a caller that already knows whether the Recipe is being designed.
        Everything that serves a conversation asks :meth:`resolve` instead,
        which reads the flag from the archive.
        """
        if recipe_id is None:
            return cls()
        return cls(
            kind="recipe",
            recipe_id=recipe_id,
            recipe_version_id=recipe_version_id,
            designing=designing,
        )

    @classmethod
    async def resolve(
        cls, db: Database, recipe_id: int | None, recipe_version_id: int | None = None
    ) -> ToolScope:
        """The scope of a conversation **now**: the thread's columns plus the Recipe's flag.

        The one way a scope is built for a turn, used by the chat runner and by
        the stdio MCP server the ``claude_code`` provider spawns — so the
        schemas a provider is sent, the calls the dispatcher allows and the
        tools the CLI's own loop can see are the same surface. Read on every
        turn rather than stored on the thread: the turn after the initial
        recipe is accepted must already be an ordinary Recipe conversation.

        A Recipe that does not exist answers as not being designed; whoever asked
        about it refuses it on their own terms (the stdio server exits, the
        runner's tools refuse the id).
        """
        if recipe_id is None:
            return cls()
        from gaggiclanker.db.repos.recipes import RecipesRepository

        row = await RecipesRepository(db).get(recipe_id)
        return cls.for_thread(
            recipe_id, recipe_version_id, designing=row is not None and row.designing
        )

    @property
    def tools(self) -> frozenset[str]:
        """The names that exist here. The one mapping from a kind to a surface."""
        if self.kind != "recipe":
            return GENERAL_TOOLS
        return DESIGN_TOOLS if self.designing else RECIPE_TOOLS

    def allows(self, name: str) -> bool:
        return name in self.tools

    def refusal(self, name: str) -> str:
        """What the model is told when it calls something that is not here.

        Names the rule and then the way out, because a model that is told "not
        available" and nothing else asks for it again with different arguments.
        It says nothing about any other Recipe: which Recipes exist is exactly what a
        Recipe conversation does not get to learn.

        One tool gets a reason of its own rather than the rule of the kind it
        was called in, because the rule would be the wrong sentence: a tool
        that lists one Recipe's shots is not missing from a general conversation
        because of anything to do with changing a Recipe.
        """
        offered = ", ".join(sorted(self.tools))
        if self.designing:
            # One rule for everything a design conversation lacks: there is no
            # recipe and no shot yet, whatever the tool wanted to do with them.
            return (
                f"{name!r} is not available in a conversation designing a Recipe. "
                f"{DESIGN_RULE} Call one of: {offered}."
            )
        reason = _REASONS.get(name)
        if reason is None:
            reason = (
                "This conversation can see this Recipe only."
                if self.kind == "recipe"
                else "Changing a Recipe happens in that Recipe's own conversation."
            )
        here = (
            "a conversation about one Recipe" if self.kind == "recipe" else "a general conversation"
        )
        return f"{name!r} is not available in {here}. {reason} Call one of: {offered}."
