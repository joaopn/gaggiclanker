import { describe, expect, it } from "vitest";
import { contentMaxWidth, pageTitle, WIDE_MAX_WIDTH } from "@/lib/navigation";

/**
 * Which pages are laid out as a dataset and which as something to read. The
 * shell asks this on every render, so it is a string in, a class out.
 */
describe("contentMaxWidth", () => {
  it("gives the archive the window, less the shell's gutters and a cap", () => {
    expect(contentMaxWidth("/shots")).toBe(WIDE_MAX_WIDTH);
    // A trailing slash is the same route to the router, so it is here too.
    expect(contentMaxWidth("/shots/")).toBe(WIDE_MAX_WIDTH);
  });

  it("keeps a reading column everywhere else, one shot included", () => {
    // A shot is a page of prose, charts and a form; only the list is a table.
    for (const path of ["/shots/129", "/recipes", "/chat", "/settings/llm", "/nope", "/"]) {
      expect(contentMaxWidth(path), path).toBe("max-w-5xl");
    }
  });
});

/** What the top bar names a route, read from the sidebar's own labels. */
describe("pageTitle", () => {
  it("is the page's heading on a page that has no header of its own", () => {
    for (const [path, title] of [
      ["/shots", "Shots"],
      ["/chat", "Chat"],
      ["/recipes", "Recipes"],
      ["/profiles", "Profiles"],
      ["/beans", "Beans"],
      ["/hardware", "Hardware"],
      ["/taste-wheel", "Taste wheel"],
      ["/device", "Device"],
    ] as const) {
      expect(pageTitle(path), path).toMatchObject({ title, heading: true });
    }
    expect(pageTitle("/shots/")).toMatchObject({ title: "Shots", heading: true });
  });

  it("carries each page's description, and none for a page that keeps its own header", () => {
    expect(pageTitle("/device")?.description).toBe("The machine this archive follows.");
    expect(pageTitle("/shots")?.description).toMatch(/^Every shot in the archive\./);
    expect(pageTitle("/chat")?.description).toMatch(/^Talk to the agent about your shots/);
    expect(pageTitle("/shots/129")?.description).toBeUndefined();
  });

  it("names the list on a detail page and a group on its pages, without a heading", () => {
    expect(pageTitle("/shots/129")).toEqual({ title: "Shots", heading: false });
    expect(pageTitle("/recipes/7")).toEqual({ title: "Recipes", heading: false });
    expect(pageTitle("/settings/llm")).toEqual({ title: "Settings", heading: false });
    expect(pageTitle("/knowledge")).toEqual({ title: "Settings", heading: false });
  });

  it("is null for a redirect and for an unknown path", () => {
    for (const path of ["/", "/settings", "/sync", "/drafts", "/chat/1", "/nope"]) {
      expect(pageTitle(path), path).toBeNull();
    }
  });
});
