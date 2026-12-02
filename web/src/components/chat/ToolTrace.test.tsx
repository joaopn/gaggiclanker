import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { proposalFrom } from "@/components/chat/ProposeCard";
import { ToolTrace } from "@/components/chat/ToolTrace";
import type { TraceEntry } from "@/hooks/useChat";
import { renderWithQueryClient, setupUser } from "@/test/renderWithQueryClient";

const { getRecipeProposals } = vi.hoisted(() => ({ getRecipeProposals: vi.fn() }));
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  getRecipeProposals,
}));

beforeEach(() => {
  vi.clearAllMocks();
  getRecipeProposals.mockResolvedValue({ items: [] });
});

const PERMISSIONS = { propose_recipe_version: "propose", get_recipe: "read" };

function trace(name: string) {
  return [{ id: "1", name, arguments: {}, ok: true, content: "{}", durationMs: 3 }];
}

describe("the permission label on a tool call", () => {
  it("says proposal for the tool under its current name", () => {
    render(
      <MemoryRouter>
        <ToolTrace entries={trace("propose_recipe_version")} permissions={PERMISSIONS} />
      </MemoryRouter>,
    );
    expect(screen.getByText("proposal")).toBeInTheDocument();
  });

  it("says proposal for a call stored under the name the tool had before the rename", () => {
    render(
      <MemoryRouter>
        <ToolTrace entries={trace("propose_set_version")} permissions={PERMISSIONS} />
      </MemoryRouter>,
    );
    expect(screen.getByText("propose_set_version")).toBeInTheDocument();
    expect(screen.getByText("proposal")).toBeInTheDocument();
  });

  it("labels a stored read call with nothing", () => {
    render(
      <MemoryRouter>
        <ToolTrace entries={trace("get_set")} permissions={PERMISSIONS} />
      </MemoryRouter>,
    );
    expect(screen.queryByText("proposal")).toBeNull();
  });
});

function read(id: string, name: string, args: Record<string, unknown>, extra = {}): TraceEntry {
  return { id, name, arguments: args, ok: true, content: "{}", durationMs: 3, ...extra };
}

describe("reading calls folded into one line", () => {
  const READS = [
    read("1", "get_shot", { shot_id: 412 }),
    read("2", "get_recipe", {}),
    read("3", "get_shot", { shot_id: 412 }),
  ];

  it("lists each phrase once and shows no row until it is opened", async () => {
    const user = setupUser();
    renderWithQueryClient(<ToolTrace entries={READS} permissions={PERMISSIONS} />);

    const line = screen.getByRole("button", { name: "Looked at shot 412, the Recipe" });
    expect(line).toHaveAttribute("aria-expanded", "false");
    // The rows are in the page for aria-controls but not visible, and not three.
    expect(screen.queryByRole("button", { name: /get_shot/ })).toBeNull();

    await user.click(line);

    expect(line).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("button", { name: /get_shot/ })).toHaveLength(2);
    expect(screen.getByRole("button", { name: /get_recipe/ })).toBeVisible();
  });

  it("says on the closed line how many calls failed", () => {
    const entries = [
      read("1", "get_shot", { shot_id: 412 }),
      read("2", "get_shot", { shot_id: 9 }, { ok: false, content: "boom" }),
    ];
    renderWithQueryClient(<ToolTrace entries={entries} permissions={PERMISSIONS} />);

    expect(
      screen.getByRole("button", { name: "Looked at shot 412, shot 9 · 1 failed" }),
    ).toBeInTheDocument();
  });

  it("says how many calls have no result once the trace is not live", () => {
    const entries = [read("1", "get_recipe", {}, { ok: undefined, content: undefined })];
    renderWithQueryClient(<ToolTrace entries={entries} permissions={PERMISSIONS} />);

    expect(
      screen.getByRole("button", { name: "Looked at the Recipe · 1 with no result" }),
    ).toBeInTheDocument();
  });

  it("reads Looking at while the calls are still arriving, with a spinner", () => {
    const entries = [read("1", "get_recipe", {}, { ok: undefined, content: undefined })];
    renderWithQueryClient(<ToolTrace entries={entries} permissions={PERMISSIONS} live />);

    const line = screen.getByRole("button", { name: "Looking at the Recipe" });
    expect(line.querySelector("svg.animate-spin")).not.toBeNull();
  });
});

describe("a call that proposes is never folded", () => {
  const PROPOSED = read(
    "p1",
    "propose_recipe_version",
    { reason: "finer" },
    {
      content: JSON.stringify({
        proposal_id: 5,
        recipe_id: 3,
        status: "proposed",
        changed: ["the dose"],
        change_summary: "Dose 18 g → 18.5 g",
      }),
    },
  );

  it("yields a card from the output, whatever the permissions say", () => {
    expect(proposalFrom(PROPOSED)).toMatchObject({ kind: "recipe_version", proposalId: 5 });
  });

  it("shows its card with nothing opened, even when the tool list does not know the tool", () => {
    renderWithQueryClient(<ToolTrace entries={[PROPOSED]} permissions={{}} />);

    expect(screen.getByTestId("propose-card-recipe_version")).toBeVisible();
    // Its own row, as today: the tag follows the permission class, which is unknown here.
    expect(screen.getByRole("button", { name: /propose_recipe_version/ })).toBeVisible();
    // Nothing but the proposal: no folded line to open.
    expect(screen.queryByRole("button", { name: /Looked at/ })).toBeNull();
  });

  it("keeps the card out of the fold when reads come before it", () => {
    renderWithQueryClient(
      <ToolTrace
        entries={[read("1", "get_recipe", {}), PROPOSED]}
        permissions={{ ...PERMISSIONS, propose_recipe_version: "propose" }}
      />,
    );

    expect(screen.getByRole("button", { name: "Looked at the Recipe" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByTestId("propose-card-recipe_version")).toBeVisible();
  });
});
