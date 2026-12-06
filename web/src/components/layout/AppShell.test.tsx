import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import { isNavGroup, NAV_LINKS } from "@/lib/navigation";
import { SETTINGS_PAGES } from "@/lib/settingsPages";
import { createTestQueryClient, setupUser } from "@/test/renderWithQueryClient";

const { getHealth, getSettings, getDeviceStatus } = vi.hoisted(() => ({
  getHealth: vi.fn(),
  getSettings: vi.fn(),
  getDeviceStatus: vi.fn(),
}));
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  getHealth,
  getSettings,
  getDeviceStatus,
}));
// The app subscribes to /api/sync/events. There is no server behind jsdom, so
// leave the stream inert rather than letting every test start a reconnect loop
// against a fetch that will never succeed.
vi.mock("@/lib/sse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sse")>()),
  subscribeToEventSource: () => () => {},
}));

function renderApp(path = "/shots") {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AppShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    getHealth.mockResolvedValue({ status: "ok", version: "0.1.0", database: "ok" });
    getSettings.mockResolvedValue({});
    getDeviceStatus.mockResolvedValue({ configured: false, connected: false });
  });

  it.each(["/shots", "/chat", "/profiles", "/device", "/settings/system"])(
    "puts Sync first in the top bar, before the writes switch, on %s",
    (path) => {
      renderApp(path);
      const sync = screen.getByRole("button", { name: "Sync with machine" });
      const header = sync.closest("header") as HTMLElement;
      expect(header).not.toBeNull();
      // Exactly one on the page: no page carries a second one.
      expect(screen.getAllByTestId("pull-button")).toHaveLength(1);
      const group = screen.getByTestId("device-status-pill").parentElement as HTMLElement;
      expect(group.firstElementChild).toContainElement(sync);
      // Writes off: no mode button and no Flush, so the switch comes straight after.
      expect(group.firstElementChild?.nextElementSibling).toContainElement(
        screen.getByTestId("device-writes-switch"),
      );
    },
  );

  it("keeps the top bar's controls tight, so it fits beside the sidebar", () => {
    renderApp();
    const group = screen.getByTestId("device-status-pill").parentElement as HTMLElement;
    expect(group).toHaveClass("gap-1", "sm:gap-2");
    // Shortcuts moved to the foot of the sidebar to make room for the mode button.
    expect(within(group).queryByRole("button", { name: "Shortcuts" })).toBeNull();
  });

  it("orders the top bar Sync, mode, Flush, Writes, status, LLM activity, theme while writes are on", async () => {
    getSettings.mockResolvedValue({
      deviceWritesEnabled: {
        key: "deviceWritesEnabled",
        type: "bool",
        secret: false,
        readonly: false,
        value: true,
        default: false,
        override: true,
        source: "database",
      },
    });
    getDeviceStatus.mockResolvedValue({
      configured: true,
      connected: true,
      host: "gaggimate.local",
      identity: null,
      last_status: { m: 1, ct: 92.4 },
    });
    renderApp();
    await screen.findByRole("button", { name: "Switch to Standby" });
    await screen.findByTestId("flush-button");
    const group = screen.getByTestId("device-status-pill").parentElement as HTMLElement;
    const order = [
      "pull-button",
      "mode-button",
      "flush-button",
      "device-writes-switch",
      "device-status-pill",
      "llm-activity",
      "theme-toggle",
    ].map((id) =>
      Array.from(group.children).findIndex((child) =>
        child.matches(`[data-testid="${id}"]`)
          ? true
          : child.querySelector(`[data-testid="${id}"]`),
      ),
    );
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("puts Shortcuts at the foot of the sidebar, above the fold toggle, and it opens the sheet", async () => {
    const user = setupUser();
    renderApp();
    const sidebar = screen.getByTestId("sidebar");
    const shortcuts = within(sidebar).getByRole("button", { name: "Shortcuts" });
    const fold = within(sidebar).getByRole("button", { name: "Collapse sidebar" });
    expect(shortcuts.nextElementSibling).toBe(fold);
    // Pushed to the bottom: the free space of the rail sits above it.
    expect(shortcuts).toHaveClass("mt-auto");

    await user.click(shortcuts);
    expect(await screen.findByText("Keyboard shortcuts")).toBeInTheDocument();
  });

  it("names Shortcuts on the folded rail", () => {
    window.localStorage.setItem("sidebar.collapsed.v1", "true");
    renderApp();
    expect(
      within(screen.getByTestId("sidebar")).getByRole("button", { name: "Shortcuts" }),
    ).toBeInTheDocument();
  });

  describe("the page's name in the top bar", () => {
    // The description is a tooltip, which no test opens: it is also an sr-only element the
    // title points at with aria-describedby, and that is what these read.
    function topBar() {
      return screen.getByTestId("device-status-pill").closest("header") as HTMLElement;
    }

    it.each([
      [
        "/recipes",
        "Recipes",
        "One bean on one grinder with its own profile, dialled in one version at a time.",
      ],
      [
        "/profiles",
        "Profiles",
        "Every profile, and whether it should be on the machine. Open one for its versions.",
      ],
      [
        "/beans",
        "Beans",
        "Every coffee you have brewed: roaster, origin, process and roast level.",
      ],
      [
        "/hardware",
        "Hardware",
        "The machine that tells you what it is, and the grinders you turn.",
      ],
      ["/device", "Device", "The machine this archive follows."],
    ])(
      "is the heading on %s, with its description reachable from it",
      (path, title, description) => {
        renderApp(path);
        const heading = within(topBar()).getByRole("heading", { level: 1, name: title });
        expect(heading).toHaveAttribute("tabindex", "0");
        const described = document.getElementById(String(heading.getAttribute("aria-describedby")));
        expect(described).toHaveTextContent(description);
        expect(described).toHaveClass("sr-only");
        // Below sm there is no room for it, so it is read out but not drawn.
        expect(heading).toHaveClass("max-sm:sr-only", "truncate", "min-w-0");
      },
    );

    it.each(["/shots", "/chat", "/taste-wheel"])("is the only heading on %s", (path) => {
      renderApp(path);
      expect(within(topBar()).getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    });

    it("is plain text, not a heading, where the page keeps its own header", () => {
      renderApp("/settings/system");
      const title = within(topBar()).getByText("Settings");
      expect(title.tagName).not.toMatch(/^H\d$/);
      expect(within(topBar()).queryByRole("heading")).toBeNull();
      expect(title).not.toHaveAttribute("aria-describedby");
    });

    it("names Settings on Knowledge, as plain text", () => {
      renderApp("/knowledge");
      expect(within(topBar()).getByText("Settings").tagName).toBe("SPAN");
    });

    it("shows nothing on a path with no page", () => {
      renderApp("/nowhere");
      expect(within(topBar()).queryByRole("heading")).toBeNull();
      expect(within(topBar()).queryByText("gaggiclanker")).toBeNull();
    });
  });

  it("lists the six rows in order, and nothing else", () => {
    renderApp();
    const nav = screen.getAllByRole("navigation", { name: "Main" })[0];
    // The label span, not the row: the row's text carries the chord too. The
    // top-level rows only — a group is a disclosure, and its pages are a list
    // of their own under it.
    const rows = Array.from(nav.querySelectorAll(":scope > a, :scope > div > button"));
    const labels = rows.map((row) => row.querySelector("span")?.textContent?.trim());
    expect(labels).toEqual(["Shots", "Chat", "Recipes", "Profiles", "Brew setup", "Settings"]);
  });

  describe("the groups", () => {
    function groupList(name: string | RegExp) {
      const button = within(screen.getByTestId("sidebar")).getByRole("button", { name });
      const list = document.getElementById(String(button.getAttribute("aria-controls")));
      return { button, list: list as HTMLElement };
    }

    it("puts the brew setup's pages under their group", async () => {
      const user = setupUser();
      renderApp("/shots");

      const brew = groupList("Brew setup");
      expect(brew.button).toHaveAttribute("aria-expanded", "false");
      await user.click(brew.button);

      const hrefs = within(brew.list)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"));
      expect(hrefs).toEqual(["/beans", "/hardware", "/taste-wheel"]);
    });

    it("gives Recipes a row of its own, lit on a Recipe's page with no group opened", () => {
      renderApp("/recipes/3");
      const current = within(screen.getByTestId("sidebar")).getAllByRole("link", {
        current: "page",
      });
      expect(current.map((link) => link.textContent)).toEqual(["Recipesg e"]);
      expect(groupList("Brew setup").button).toHaveAttribute("aria-expanded", "false");
    });

    it("has no row for the device or the sync: the top bar holds both", () => {
      renderApp("/shots");
      const sidebar = screen.getByTestId("sidebar");
      const hrefs = within(sidebar)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"));
      expect(hrefs).not.toContain("/device");
      expect(hrefs).not.toContain("/sync");
      expect(within(sidebar).queryByRole("button", { name: "Machine" })).not.toBeInTheDocument();
      // The status pill is the way to the device page from every page.
      expect(screen.getByTestId("device-status-pill")).toHaveAttribute("href", "/device");
    });

    it("opens the group holding the current page, and only that one", () => {
      renderApp("/hardware");
      expect(groupList("Brew setup").button).toHaveAttribute("aria-expanded", "true");
      expect(groupList(/^Settings/).button).toHaveAttribute("aria-expanded", "false");
      const current = within(screen.getByTestId("sidebar")).getAllByRole("link", {
        current: "page",
      });
      expect(current.map((link) => link.textContent)).toEqual(["Hardwareg h"]);
    });

    it("keeps each grouped page's chord", async () => {
      const user = setupUser();
      renderApp("/shots");
      await user.keyboard("ge");
      expect(await screen.findByRole("heading", { name: "Recipes" })).toBeInTheDocument();
      await user.keyboard("gh");
      expect(await screen.findByRole("heading", { name: "Hardware" })).toBeInTheDocument();
    });

    it("remembers a group opened by hand, and forgets it when closed", async () => {
      const user = setupUser();
      const { unmount } = renderApp("/shots");
      await user.click(groupList(/^Settings/).button);
      expect(JSON.parse(window.localStorage.getItem("sidebar.groups.v1") ?? "[]")).toEqual([
        "settings",
      ]);
      unmount();

      renderApp("/shots");
      const settings = groupList(/^Settings/).button;
      expect(settings).toHaveAttribute("aria-expanded", "true");
      expect(groupList("Brew setup").button).toHaveAttribute("aria-expanded", "false");

      await user.click(settings);
      expect(JSON.parse(window.localStorage.getItem("sidebar.groups.v1") ?? "[]")).toEqual([]);
    });

    it("does not record a group that opened because its page is showing", () => {
      renderApp("/beans");
      expect(window.localStorage.getItem("sidebar.groups.v1")).toBeNull();
    });

    it("renders with closed groups when the stored state is unreadable", () => {
      window.localStorage.setItem("sidebar.groups.v1", "{not json");
      renderApp("/shots");
      expect(groupList(/^Settings/).button).toHaveAttribute("aria-expanded", "false");
    });

    it("lists a grouped page's chord in the shortcut sheet", async () => {
      const user = setupUser();
      renderApp();
      await user.keyboard("?");
      expect(await screen.findByText("Go to Recipes")).toBeInTheDocument();
      expect(screen.getByText("Go to Settings")).toBeInTheDocument();
      expect(screen.queryByText("Go to Device")).not.toBeInTheDocument();
    });
  });

  // The retired chords. `g i`, `g d`, `g r` and `g y` used to be Import, Device,
  // Drafts and Sync; the pages they led to are a drop zone, a pill, a section
  // and the device page's cards now, so the letters must be free rather than
  // quietly landing somewhere.
  it.each(["gi", "gd", "gr", "gy"])("does nothing on the retired chord %s", async (chord) => {
    const user = setupUser();
    renderApp("/beans");
    await user.keyboard(chord);
    expect(screen.getByRole("heading", { name: "Beans" })).toBeInTheDocument();
  });

  it("navigates on the `g s` chord", async () => {
    const user = setupUser();
    renderApp("/beans");
    expect(screen.getByRole("heading", { name: "Beans" })).toBeInTheDocument();

    await user.keyboard("gs");

    await waitFor(() => expect(screen.getByRole("heading", { name: "Shots" })).toBeInTheDocument());
  });

  it("navigates to the first settings page on `g ,`", async () => {
    const user = setupUser();
    renderApp("/shots");
    await user.keyboard("g,");
    await waitFor(() => expect(getSettings).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "Machine access" })).toBeInTheDocument();
  });

  describe("the Settings group", () => {
    it("is a closed disclosure away from settings, and opens on a click", async () => {
      const user = setupUser();
      renderApp("/shots");
      const nav = within(screen.getByTestId("sidebar"));

      const settings = nav.getByRole("button", { name: /^Settings/ });
      expect(settings).toHaveAttribute("aria-expanded", "false");
      const list = document.getElementById(String(settings.getAttribute("aria-controls")));
      expect(list).not.toBeVisible();

      await user.click(settings);

      expect(settings).toHaveAttribute("aria-expanded", "true");
      expect(list).toBeVisible();
      const pages = within(list as HTMLElement).getAllByRole("link");
      // The settings pages, with the knowledge base just before Prompts.
      const paths = SETTINGS_PAGES.flatMap((p) =>
        p.id === "prompts" ? ["/knowledge", `/settings/${p.id}`] : [`/settings/${p.id}`],
      );
      expect(pages.map((link) => link.getAttribute("href"))).toEqual(paths);
      // Ordered by how likely a page is to need editing: the two nothing works
      // without first, what most people never touch or do once last.
      expect(pages.map((link) => link.querySelector("span")?.textContent)).toEqual([
        "Machine access",
        "LLM",
        "Authentication",
        "Knowledge",
        "Prompts",
        "Shot information",
        "Profile safety",
        "System",
        "Import",
      ]);
    });

    it("starts open on a settings page, with that page marked", () => {
      renderApp("/settings/llm");
      const nav = within(screen.getByTestId("sidebar"));
      expect(nav.getByRole("button", { name: /^Settings/ })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      const current = nav.getAllByRole("link", { current: "page" });
      expect(current.map((link) => link.textContent)).toEqual(["LLM"]);
    });

    it("goes to a page from the list", async () => {
      const user = setupUser();
      renderApp("/shots");
      const nav = within(screen.getByTestId("sidebar"));
      await user.click(nav.getByRole("button", { name: /^Settings/ }));
      await user.click(nav.getByRole("link", { name: "Profile safety" }));
      expect(await screen.findByRole("heading", { name: "Profile safety" })).toBeInTheDocument();
    });

    it("opens on the knowledge base, which keeps its own address and chord", async () => {
      const user = setupUser();
      renderApp("/shots");
      await user.keyboard("gk");
      expect(await screen.findByRole("heading", { name: "Knowledge" })).toBeInTheDocument();

      const nav = within(screen.getByTestId("sidebar"));
      expect(nav.getByRole("button", { name: /^Settings/ })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      const current = nav.getAllByRole("link", { current: "page" });
      expect(current.map((link) => link.getAttribute("href"))).toEqual(["/knowledge"]);
    });

    it("redirects the bare settings path to the first page", async () => {
      renderApp("/settings");
      expect(await screen.findByRole("heading", { name: "Machine access" })).toBeInTheDocument();
    });
  });

  it("ignores a chord typed into a text field", async () => {
    const user = setupUser();
    getSettings.mockResolvedValue({
      gaggimateHost: {
        key: "gaggimateHost",
        type: "string",
        secret: false,
        value: "",
        default: "",
        override: null,
        source: "default",
        description: "Hostname or IP of the display board.",
      },
    });
    renderApp("/settings/machine#connection");

    const host = await screen.findByLabelText("Gaggimate host");
    await user.click(host);
    await user.keyboard("gs");

    // Still on Settings, and the letters landed in the box: a shortcut that
    // fires mid-sentence is worse than no shortcut at all.
    expect(screen.getByRole("heading", { name: "Machine access" })).toBeInTheDocument();
    expect(host).toHaveValue("gs");
  });

  it("redirects / to the shots page", async () => {
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Shots" })).toBeInTheDocument();
  });

  it("redirects the retired import route to the shots page", async () => {
    // An old bookmark, or a hard refresh on one: the drop zone that replaced
    // that page is on the shots page, so that is where it lands.
    renderApp("/import");
    expect(await screen.findByRole("heading", { name: "Shots" })).toBeInTheDocument();
  });

  it("redirects the retired drafts route to the staged section", async () => {
    // The queue is a section of the profiles page now, and the anchor is what
    // makes the redirect land on it rather than at the top.
    renderApp("/drafts");
    expect(await screen.findByRole("heading", { name: "Profiles" })).toBeInTheDocument();
  });

  it("lays the archive out as a dataset and everything else as a reading column", async () => {
    // The shots table has eleven columns and the ones a reader turns on —
    // a profile name, a sparkline, a note — are the ones that need the room,
    // so the list takes the window rather than the reading measure.
    const list = renderApp("/shots");
    expect(document.querySelector("main")).toHaveClass("max-w-[112rem]");
    expect(document.querySelector("main")).not.toHaveClass("max-w-5xl");
    list.unmount();

    renderApp("/nope");
    expect(await screen.findByText("No such page")).toBeInTheDocument();
    expect(document.querySelector("main")).toHaveClass("max-w-5xl");
  });

  it("shows a 404 page inside the shell for an unknown route", async () => {
    renderApp("/nope");
    expect(await screen.findByText("No such page")).toBeInTheDocument();
    // Still inside the shell, so the user can navigate out of it.
    expect(screen.getAllByRole("navigation", { name: "Main" }).length).toBeGreaterThan(0);
  });

  // ── the rail ──────────────────────────────────────────────────────

  describe("the collapsible rail", () => {
    it("folds to an icon rail on the button and remembers it", async () => {
      const user = setupUser();
      renderApp();

      const sidebar = screen.getByTestId("sidebar");
      expect(sidebar).toHaveAttribute("data-collapsed", "false");
      const collapse = screen.getByRole("button", { name: "Collapse sidebar" });
      expect(collapse).toHaveAttribute("aria-expanded", "true");
      expect(collapse).toHaveAttribute("aria-controls", "sidebar-nav");

      await user.click(collapse);

      expect(sidebar).toHaveAttribute("data-collapsed", "true");
      expect(window.localStorage.getItem("sidebar.collapsed.v1")).toBe("true");
      const expand = screen.getByRole("button", { name: "Expand sidebar" });
      expect(expand).toHaveAttribute("aria-expanded", "false");

      await user.click(expand);

      expect(sidebar).toHaveAttribute("data-collapsed", "false");
      expect(window.localStorage.getItem("sidebar.collapsed.v1")).toBe("false");
    });

    it("starts folded when that is what was stored", () => {
      window.localStorage.setItem("sidebar.collapsed.v1", "true");
      renderApp();
      // Read at mount rather than in an effect, so the first paint is already
      // the right width instead of expanding and then folding.
      expect(screen.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "true");
    });

    it("toggles on the `[` chord", async () => {
      const user = setupUser();
      renderApp();

      await user.keyboard("{[}");
      expect(screen.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "true");

      await user.keyboard("{[}");
      expect(screen.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "false");
    });

    it("keeps every destination named and marked while it is folded", async () => {
      const user = setupUser();
      renderApp("/beans");

      await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));

      const nav = screen.getByTestId("sidebar").querySelector("nav");
      expect(nav).not.toBeNull();
      // Hidden visually, present for assistive tech: the label is still in the
      // accessible name of every entry, with its chord when it has one. A
      // group is a button rather than a link, since it opens its list.
      const named = (entry: { label: string; shortcutLabel?: string }) =>
        entry.shortcutLabel ? `${entry.label} (${entry.shortcutLabel})` : entry.label;
      for (const link of NAV_LINKS) {
        expect(
          within(nav as HTMLElement).getByRole(isNavGroup(link) ? "button" : "link", {
            name: named(link),
          }),
        ).toBeInTheDocument();
      }
      // And the active entry is still the active entry.
      const current = within(nav as HTMLElement).getAllByRole("link", { current: "page" });
      expect(current.map((el) => el.getAttribute("aria-label"))).toEqual(["Beans (g b)"]);
    });

    it("names the settings pages on the rail too", async () => {
      window.localStorage.setItem("sidebar.collapsed.v1", "true");
      renderApp("/settings/system");
      const nav = within(screen.getByTestId("sidebar"));
      for (const page of SETTINGS_PAGES) {
        expect(nav.getByRole("link", { name: page.label })).toBeInTheDocument();
      }
      const current = nav.getAllByRole("link", { current: "page" });
      expect(current.map((el) => el.getAttribute("aria-label"))).toEqual(["System"]);
    });

    it("keeps the nav id unique with the mobile sheet open", async () => {
      // `NavItems` renders twice — the rail and the sheet — and the toggle's
      // `aria-controls` names one of them. Two elements sharing that id would
      // make the reference ambiguous for anything that resolves it.
      const user = setupUser();
      renderApp();

      // The toggle names the rail's nav. Asserted before the sheet opens: the
      // sheet is a modal, so radix hides the rest of the page from the
      // accessibility tree while it is up.
      expect(screen.getByRole("button", { name: "Collapse sidebar" })).toHaveAttribute(
        "aria-controls",
        "sidebar-nav",
      );

      await user.click(screen.getByRole("button", { name: "Open navigation" }));
      await screen.findByRole("dialog");

      expect(document.querySelectorAll("#sidebar-nav")).toHaveLength(1);
      // And the one that is left is the rail's, which is what the toggle names.
      expect(screen.getByTestId("sidebar").querySelector("#sidebar-nav")).not.toBeNull();
      // The sheet still renders every destination; it just does not claim the id.
      const sheetNav = within(screen.getByRole("dialog")).getByRole("navigation", {
        name: "Main",
      });
      expect(sheetNav).not.toHaveAttribute("id");
      expect(sheetNav).toHaveTextContent("Shots");
    });

    it("lists the fold chord in the shortcut sheet", async () => {
      const user = setupUser();
      renderApp();
      await user.keyboard("?");
      expect(await screen.findByText(/Fold the sidebar to an icon rail/)).toBeInTheDocument();
    });
  });
});
