import { describe, expect, it } from "vitest";
import { tracePhrase } from "@/lib/toolWords";

function phrase(name: string, args: Record<string, unknown> = {}) {
  return tracePhrase({ name, arguments: args });
}

describe("tracePhrase", () => {
  it.each([
    ["get_recipe", {}, "the Recipe"],
    ["list_recipe_shots", {}, "the Recipe's shots"],
    ["list_recipes", {}, "your Recipes"],
    ["get_shot", { shot_id: 412 }, "shot 412"],
    ["get_shot_extended", { shot_id: 7 }, "shot 7"],
    ["get_shot_full", { shot_id: 8 }, "shot 8"],
    ["get_shot", { shot_id: "412" }, "a shot"],
    ["get_shot", {}, "a shot"],
    ["compare_shots", { shot_ids: [3, 9] }, "shots 3, 9 side by side"],
    ["compare_shots", {}, "shots side by side"],
    ["query_shots", { sql: "select 1" }, "a query of the archive"],
    ["describe_schema", {}, "the archive's layout"],
    ["list_beans", {}, "your beans"],
    ["list_grinders", {}, "your grinders"],
    ["list_profiles", {}, "your profiles"],
    ["get_profile", { profile_id: 2 }, "a profile"],
    ["search_knowledge", { query: "  channeling  " }, 'the knowledge base for "channeling"'],
    ["get_knowledge_chunk", { chunk_id: "x" }, "a knowledge page"],
    ["get_rules", {}, "the diagnostic rules"],
    ["get_insights", {}, "the insights"],
  ])("%s %j reads %s", (name, args, expected) => {
    expect(phrase(name, args)).toBe(expected);
  });

  it("cuts a long search query to 40 characters with an ellipsis", () => {
    const query = "a".repeat(60);
    expect(phrase("search_knowledge", { query })).toBe(
      `the knowledge base for "${"a".repeat(40)}…"`,
    );
  });

  it("names a tool it does not know by the name itself", () => {
    expect(phrase("brand_new_tool", { x: 1 })).toBe("brand_new_tool");
  });

  it("reads a name stored before the rename as the tool is called now", () => {
    expect(phrase("get_set")).toBe("the Recipe");
    expect(phrase("list_set_shots")).toBe("the Recipe's shots");
    expect(phrase("list_sets")).toBe("your Recipes");
  });
});
