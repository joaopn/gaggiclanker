import type { TraceEntry } from "@/hooks/useChat";
import { currentToolName } from "@/lib/legacyTools";

/**
 * What a tool call was, in a few words a person can read after "Looked at".
 *
 * Built from the tool's name and the arguments the model chose, never from the
 * output: the phrase has to be there while the call is still running, and an
 * output is something a reader opens a row to check, not something to be
 * paraphrased on the closed line. A tool this file has never heard of gets its
 * own name, so a new tool still shows up instead of vanishing from the line.
 */

const SEARCH_QUERY_LIMIT = 40;

function shotWords(args: Record<string, unknown>): string {
  return typeof args.shot_id === "number" ? `shot ${args.shot_id}` : "a shot";
}

function sideBySideWords(args: Record<string, unknown>): string {
  const ids = Array.isArray(args.shot_ids)
    ? args.shot_ids.filter((id): id is number => typeof id === "number")
    : [];
  return ids.length > 0 ? `shots ${ids.join(", ")} side by side` : "shots side by side";
}

function searchWords(args: Record<string, unknown>): string {
  const query = typeof args.query === "string" ? args.query.trim() : "";
  if (query === "") return "the knowledge base";
  const shown =
    query.length > SEARCH_QUERY_LIMIT ? `${query.slice(0, SEARCH_QUERY_LIMIT)}…` : query;
  return `the knowledge base for "${shown}"`;
}

export function tracePhrase(entry: Pick<TraceEntry, "name" | "arguments">): string {
  const name = currentToolName(entry.name);
  switch (name) {
    case "get_recipe":
      return "the Recipe";
    case "list_recipe_shots":
      return "the Recipe's shots";
    case "list_recipes":
      return "your Recipes";
    case "get_shot":
    case "get_shot_extended":
    case "get_shot_full":
      return shotWords(entry.arguments);
    case "compare_shots":
      return sideBySideWords(entry.arguments);
    case "query_shots":
      return "a query of the archive";
    case "describe_schema":
      return "the archive's layout";
    case "list_beans":
      return "your beans";
    case "list_grinders":
      return "your grinders";
    case "list_profiles":
      return "your profiles";
    case "get_profile":
      return "a profile";
    case "search_knowledge":
      return searchWords(entry.arguments);
    case "get_knowledge_chunk":
      return "a knowledge page";
    case "get_rules":
      return "the diagnostic rules";
    case "get_insights":
      return "the insights";
    default:
      return name;
  }
}
