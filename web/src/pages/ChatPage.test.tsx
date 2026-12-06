import {
  act,
  cleanup,
  getDefaultNormalizer,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPage } from "@/pages/ChatPage";
import { renderWithQueryClient, setupUser } from "@/test/renderWithQueryClient";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  Toaster: () => null,
}));

// The stream is the one thing a jsdom test cannot have: `useSse` opens a real
// fetch and reads a body that never ends. Stubbed at the hook, so the page's
// own wiring — which run it follows, and when it stops — is still under test.
const { useSse } = vi.hoisted(() => ({ useSse: vi.fn() }));
vi.mock("@/hooks/useSse", () => ({ useSse }));

const {
  getChatThreads,
  getChatThread,
  getChatTools,
  createChatThread,
  openChatThread,
  deleteChatThread,
  sendChatMessage,
  cancelChatRun,
  getRecipes,
  getRecipeProposals,
  acceptRecipeProposal,
  declineRecipeProposal,
  downloadFile,
} = vi.hoisted(() => ({
  getChatThreads: vi.fn(),
  getChatThread: vi.fn(),
  getChatTools: vi.fn(),
  createChatThread: vi.fn(),
  openChatThread: vi.fn(),
  deleteChatThread: vi.fn(),
  sendChatMessage: vi.fn(),
  cancelChatRun: vi.fn(),
  getRecipes: vi.fn(),
  getRecipeProposals: vi.fn(),
  acceptRecipeProposal: vi.fn(),
  declineRecipeProposal: vi.fn(),
  downloadFile: vi.fn(),
}));
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  getChatThreads,
  getChatThread,
  getChatTools,
  createChatThread,
  openChatThread,
  deleteChatThread,
  sendChatMessage,
  cancelChatRun,
  getRecipes,
  getRecipeProposals,
  acceptRecipeProposal,
  declineRecipeProposal,
  downloadFile,
}));

const THREAD = {
  id: 1,
  title: "Why is Guji sour?",
  recipe_id: 3,
  recipe_name: "Guji on the Niche",
  recipe_version_id: 30,
  recipe_version_label: "v4",
  dead_end: false,
  message_count: 2,
  created_at: "2026-03-01T10:00:00.000Z",
  updated_at: "2026-03-01T10:01:00.000Z",
};

/** Another conversation, with whatever the test needs changed. */
function thread(over: Partial<typeof THREAD> & { id: number }) {
  return { ...THREAD, title: `Conversation ${over.id}`, ...over };
}

/**
 * The two Recipes the Recipes list serves, in the order the API sorts them.
 *
 * Kenya is the newer Recipe and is served second (Guji is matched automatically,
 * which the API sorts first), so "the newest Recipe" and "the first group" are
 * two different answers and a test can tell which one the page used.
 */
const RECIPES = [
  {
    id: 3,
    name: "Guji on the Niche",
    current_version_id: 30,
    current_version_label: "v4",
    created_at: "2026-02-01T09:00:00.000Z",
  },
  {
    id: 4,
    name: "Kenya AA on the Niche",
    current_version_id: 40,
    current_version_label: "v1",
    created_at: "2026-03-05T09:00:00.000Z",
  },
];

/**
 * A group's head in the conversation list, by the name it shows.
 *
 * Matched as a prefix: the head's accessible name carries the current version after
 * the label.
 */
function folder(name: string) {
  return screen.getByRole("button", {
    name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
  });
}

/**
 * A group's conversations and its New line, open or folded.
 *
 * The section is always there; what is under its head is drawn only while it is open.
 */
function region(name: string) {
  return screen.getByRole("region", { name: `Conversations in ${name}` });
}

/** Press a group's head and hand back its region. */
async function opened(user: ReturnType<typeof setupUser>, name: string) {
  await user.click(folder(name));
  return region(name);
}

/** The conversation's own pane: its header, transcript and composer. */
function conversation() {
  return screen.getByTestId("chat-conversation");
}

const DETAIL = {
  thread: THREAD,
  messages: [
    {
      id: 1,
      thread_id: 1,
      run_id: 1,
      role: "user",
      content: "Why is Guji sour?",
      tool_calls: [],
      tool_results: [],
      usage: null,
      created_at: "2026-03-01T10:00:00.000Z",
    },
    {
      id: 2,
      thread_id: 1,
      run_id: 1,
      role: "assistant",
      content: "Grind two clicks finer.",
      tool_calls: [],
      tool_results: [],
      usage: { prompt_tokens: 1200, completion_tokens: 80 },
      created_at: "2026-03-01T10:00:20.000Z",
    },
  ],
  runs: [
    {
      id: 1,
      thread_id: 1,
      status: "ok",
      provider: "anthropic",
      model: "claude",
      error: null,
      usage: { prompt_tokens: 1200, completion_tokens: 80 },
      tool_rounds: 0,
      tool_calls: 0,
      started_at: "2026-03-01T10:00:00.000Z",
      finished_at: "2026-03-01T10:00:20.000Z",
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  useSse.mockReturnValue({ connected: true });
  getChatThreads.mockResolvedValue([THREAD]);
  getChatThread.mockResolvedValue(DETAIL);
  getChatTools.mockResolvedValue({
    tools: [
      { name: "get_shot", permission: "read", description: "one shot" },
      { name: "propose_recipe_version", permission: "propose", description: "a version" },
    ],
  });
  createChatThread.mockResolvedValue({ ...THREAD, id: 2, title: "", message_count: 0 });
  openChatThread.mockResolvedValue({ ...THREAD, id: 5, title: "v4, argued" });
  deleteChatThread.mockResolvedValue({ deleted: true });
  sendChatMessage.mockResolvedValue({
    run: { ...DETAIL.runs[0], id: 9, status: "running" },
    message: DETAIL.messages[0],
  });
  cancelChatRun.mockResolvedValue({ ...DETAIL.runs[0], id: 9, status: "cancelled" });
  getRecipes.mockResolvedValue({ items: RECIPES });
  getRecipeProposals.mockResolvedValue({ items: [] });
});

describe("ChatPage folders", () => {
  it("labels a conversation with the version it is about, and mutes a dead end", async () => {
    getChatThreads.mockResolvedValue([
      thread({ id: 1, title: "the live one", recipe_version_label: "v4" }),
      thread({ id: 2, title: "the abandoned one", recipe_version_label: "v2", dead_end: true }),
    ]);
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    const rows = within(region("Guji on the Niche")).getAllByTestId("thread-row");

    expect(rows[0]).toHaveTextContent("v4");
    expect(rows[0]).toHaveTextContent("the live one");
    expect(rows[0]).toHaveAttribute("data-dead-end", "no");
    // In words as well as in grey: what was argued there is not the line being
    // brewed any more.
    expect(rows[1]).toHaveAttribute("data-dead-end", "yes");
    expect(rows[1]).toHaveTextContent("dead end");
  });

  it("names a minor version by its name, never by its ordinal", async () => {
    // The Recipe's third version is v1.2: two dial-in changes after v1.
    getChatThreads.mockResolvedValue([
      thread({ id: 1, title: "the live one", recipe_version_label: "v1.2" }),
    ]);
    getChatThread.mockResolvedValue({
      ...DETAIL,
      thread: thread({
        id: 1,
        title: "the live one",
        recipe_version_label: "v1.2",
      }),
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    const row = within(region("Guji on the Niche")).getAllByTestId("thread-row")[0];
    expect(row).toHaveTextContent("v1.2");
    expect(row).not.toHaveTextContent(/\bv3/);
    expect(await screen.findByText(/About Guji on the Niche v1\.2/)).toBeInTheDocument();
    expect(screen.queryByText(/Guji on the Niche v3/)).not.toBeInTheDocument();
  });

  it("draws General and a group per Recipe, including a Recipe nobody has asked about", async () => {
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    // Every non-archived Recipe, in the order the Recipes list served them, so the
    // Recipe the machine is set up for comes first; each with its current version and
    // no count of its conversations.
    const heads = screen.getAllByTestId("chat-group-head").map((head) => head.textContent);
    expect(heads).toEqual(["General", "Guji on the Nichev4", "Kenya AA on the Nichev1"]);
    // Kenya has no conversation yet and is a group all the same: a New line under its
    // head is how you start one.
    expect(
      within(region("Kenya AA on the Niche")).getByRole("button", { name: "New here" }),
    ).toBeInTheDocument();
  });

  it("files a conversation under its Recipe's folder and not under General", async () => {
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    expect(region("Guji on the Niche")).toHaveTextContent("Why is Guji sour?");
    expect(region("General")).not.toHaveTextContent("Why is Guji sour?");
    // Nor under another Recipe's folder: a folder holds its own Recipe's questions only.
    expect(region("Kenya AA on the Niche")).not.toHaveTextContent("Why is Guji sour?");
  });

  it("orders a folder's conversations newest first", async () => {
    getChatThreads.mockResolvedValue([
      thread({ id: 1, title: "the older one", updated_at: "2026-03-01T10:00:00.000Z" }),
      thread({ id: 2, title: "the newer one", updated_at: "2026-03-02T10:00:00.000Z" }),
    ]);
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    const titles = within(region("Guji on the Niche"))
      .getAllByRole("listitem")
      .map((item) => item.textContent ?? "");
    expect(titles[0]).toContain("the newer one");
    expect(titles[1]).toContain("the older one");
  });

  it("keeps archived Recipes behind a toggle, as a group per Recipe and not one list", async () => {
    const user = setupUser();
    getChatThreads.mockResolvedValue([
      thread({ id: 7, title: "the finished bag", recipe_id: 99, recipe_name: "Finished Ethiopia" }),
      thread({ id: 8, title: "last winter", recipe_id: 98, recipe_name: "Old decaf" }),
      thread({ id: 9, title: "more about last winter", recipe_id: 98, recipe_name: "Old decaf" }),
    ]);
    renderWithQueryClient(<ChatPage />);

    const toggle = await screen.findByRole("button", { name: "Archived Recipes (2)" });
    // Off by default: no archived Recipe's group, and none of their conversations.
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /^Finished Ethiopia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Old decaf/ })).toBeNull();
    expect(screen.queryByText("the finished bag")).toBeNull();

    await user.click(toggle);

    expect(screen.getByRole("button", { name: "Archived Recipes (2)" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    // One group per archived Recipe, each holding its own conversations only, and
    // folded until the person opens it.
    expect(folder("Old decaf")).toHaveAttribute("aria-expanded", "false");
    const decaf = await opened(user, "Old decaf");
    expect(decaf).toHaveTextContent("last winter");
    expect(decaf).toHaveTextContent("more about last winter");
    expect(decaf).not.toHaveTextContent("the finished bag");
    // The bag is finished; the questions about it are not wrong, but there is
    // no starting a new one.
    expect(within(decaf).queryByRole("button", { name: /^New/ })).not.toBeInTheDocument();
    const finished = await opened(user, "Finished Ethiopia");
    expect(finished).toHaveTextContent("the finished bag");
    expect(finished).not.toHaveTextContent("last winter");

    // Off again: the groups go, and the open folder falls back to the newest Recipe.
    await user.click(screen.getByRole("button", { name: "Archived Recipes (2)" }));
    expect(screen.queryByRole("button", { name: /^Finished Ethiopia/ })).toBeNull();
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "true");
  });

  it("shows an archived Recipe's group when its conversation is the one opened", async () => {
    getChatThreads.mockResolvedValue([
      thread({ id: 7, title: "the finished bag", recipe_id: 99, recipe_name: "Finished Ethiopia" }),
    ]);
    getChatThread.mockResolvedValue({
      ...DETAIL,
      thread: thread({
        id: 7,
        title: "the finished bag",
        recipe_id: 99,
        recipe_name: "Finished Ethiopia",
      }),
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=7"] });

    expect(await screen.findByRole("button", { name: /^Finished Ethiopia/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("button", { name: "Archived Recipes (1)" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("shows no archived toggle when no archived Recipe has a conversation", async () => {
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    expect(screen.queryByRole("button", { name: /Archived Recipes/ })).not.toBeInTheDocument();
  });

  it("has no flavour text and no header of its own", async () => {
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    expect(screen.queryByRole("heading", { name: "Chat" })).toBeNull();
    expect(screen.queryByText(/Ask about the archive/)).toBeNull();
  });

  it("is just General when there are no Recipes at all", async () => {
    getRecipes.mockResolvedValue({ items: [] });
    getChatThreads.mockResolvedValue([]);
    renderWithQueryClient(<ChatPage />);

    expect(await screen.findByRole("button", { name: /^General/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Niche/ })).not.toBeInTheDocument();
  });

  it("creates in the group's scope and selects what it made", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^Kenya AA on the Niche/ });
    await user.click(
      within(region("Kenya AA on the Niche")).getByRole("button", { name: "New here" }),
    );

    await waitFor(() => expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: 4 }));
    // Selected: the transcript pane is now that conversation's.
    await waitFor(() => expect(getChatThread).toHaveBeenCalledWith(2));
  });

  it("creates with no Recipe from General", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    await user.click(within(region("General")).getByRole("button", { name: "New here" }));

    await waitFor(() =>
      expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: null }),
    );
  });

  it("starts the top New conversation in the open group", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    await user.click(screen.getByRole("button", { name: "New conversation" }));

    await waitFor(() => expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: 3 }));
  });

  it("starts the top New conversation in the newest Recipe when the open group is archived", async () => {
    const user = setupUser();
    getChatThreads.mockResolvedValue([
      thread({ id: 7, title: "the finished bag", recipe_id: 99, recipe_name: "Finished Ethiopia" }),
    ]);
    getChatThread.mockResolvedValue({
      ...DETAIL,
      thread: thread({ id: 7, recipe_id: 99, recipe_name: "Finished Ethiopia" }),
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=7"] });

    await screen.findByRole("button", { name: /^Finished Ethiopia/ });
    await user.click(screen.getByRole("button", { name: "New conversation" }));

    await waitFor(() => expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: 4 }));
  });

  it("folds and unfolds a group from its head", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    const kenya = folder("Kenya AA on the Niche");
    // Folded: nothing under the head, not even its New line.
    expect(kenya).toHaveAttribute("aria-expanded", "false");
    expect(
      within(region("Kenya AA on the Niche")).queryByRole("button", { name: "New here" }),
    ).toBeNull();

    await user.click(kenya);

    expect(kenya).toHaveAttribute("aria-expanded", "true");
    expect(
      within(region("Kenya AA on the Niche")).getByRole("button", { name: "New here" }),
    ).toBeInTheDocument();
    // General was never touched and stays as it was.
    expect(folder("General")).toHaveAttribute("aria-expanded", "true");
    await user.click(kenya);
    expect(kenya).toHaveAttribute("aria-expanded", "false");
  });

  it("remembers a fold in this browser, over the page's own rule", async () => {
    const user = setupUser();
    // The newest Recipe would open by itself, and General always does.
    window.localStorage.setItem(
      "chat.groups.v1",
      JSON.stringify({ "recipe-4": false, general: false, "recipe-3": true }),
    );
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "false");
    expect(folder("General")).toHaveAttribute("aria-expanded", "false");
    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "true");

    await user.click(folder("Kenya AA on the Niche"));
    expect(JSON.parse(window.localStorage.getItem("chat.groups.v1") ?? "{}")).toEqual({
      "recipe-4": true,
      general: false,
      "recipe-3": true,
    });
  });

  it("opens General and the group holding the conversation on screen, and folds the rest", async () => {
    getChatThreads.mockResolvedValue([
      thread({ id: 1, title: "in Guji", recipe_id: 3 }),
      thread({ id: 2, title: "in Kenya", recipe_id: 4, recipe_name: "Kenya AA on the Niche" }),
    ]);
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    expect(folder("General")).toHaveAttribute("aria-expanded", "true");
    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "true");
    // The newest Recipe is not open just for being the newest: the conversation decides.
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("in Kenya")).toBeNull();
  });

  it("lists the open group's conversations one per line, with the version first and no count", async () => {
    getChatThreads.mockResolvedValue([
      thread({ id: 1, title: "the live one", recipe_version_label: "v4", message_count: 6 }),
      thread({ id: 2, title: "the one before", recipe_version_label: "v3", message_count: 2 }),
      { ...thread({ id: 3, title: "a general one" }), recipe_id: null, recipe_name: null },
    ]);
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    const rows = within(region("Guji on the Niche")).getAllByTestId("thread-row");
    expect(rows.map((row) => row.textContent)).toEqual(["v4the live one", "v3the one before"]);
    expect(region("Guji on the Niche")).not.toHaveTextContent("a general one");
    expect(screen.queryByText(/messages/)).toBeNull();
  });

  it("opens the newest Recipe when nothing else says otherwise", async () => {
    const user = setupUser();
    getChatThreads.mockResolvedValue([]);
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    // Kenya was made last; Guji is only first in the Recipes list's order.
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "false");
    // A first question lands there too, and the conversation's header says so.
    expect(
      screen.getByText("A new conversation about Kenya AA on the Niche v1"),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Message"), "how is it going?");
    await user.click(screen.getByRole("button", { name: /send/i }));
    await waitFor(() => expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: 4 }));
  });

  it("opens General when there are no Recipes", async () => {
    getRecipes.mockResolvedValue({ items: [] });
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    expect(folder("General")).toHaveAttribute("aria-expanded", "true");
  });

  it("sends a first question to the group a New line was pressed in", async () => {
    const user = setupUser();
    getChatThreads.mockResolvedValue([]);
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    // Unfolding a group only shows it: the question still goes to the open folder.
    await opened(user, "Guji on the Niche");
    expect(
      screen.getByText("A new conversation about Kenya AA on the Niche v1"),
    ).toBeInTheDocument();

    await user.click(within(region("General")).getByRole("button", { name: "New here" }));
    await waitFor(() =>
      expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: null }),
    );
  });

  it("leaves the open group open when another is unfolded, and keeps the scope", async () => {
    const user = setupUser();
    getChatThreads.mockResolvedValue([]);
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "true");

    await user.click(folder("Guji on the Niche"));

    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(folder("General")).toHaveAttribute("aria-expanded", "true");
    await user.type(screen.getByLabelText("Message"), "how is it going?");
    await user.click(screen.getByRole("button", { name: /send/i }));
    await waitFor(() => expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: 4 }));
  });

  it("opens the group holding the selected conversation, over the newest Recipe", async () => {
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the group an old ?set= link names, and rewrites the address in place", async () => {
    function Where() {
      const location = useLocation();
      return <output data-testid="where">{location.pathname + location.search}</output>;
    }
    renderWithQueryClient(
      <>
        <ChatPage />
        <Where />
      </>,
      { initialEntries: ["/chat?set=3"] },
    );

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/chat?recipe=3"));
  });

  it("opens the newest Recipe when a ?recipe= link names a Recipe that is not listed", async () => {
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=99"] });

    await screen.findByRole("button", { name: /^Kenya AA on the Niche/ });
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "true");
  });

  it("puts the conversation list beside the conversation, before it", async () => {
    renderWithQueryClient(<ChatPage />);

    const list = await screen.findByRole("navigation", { name: "Conversations by Recipe" });
    expect(
      list.compareDocumentPosition(screen.getByLabelText("Message")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("ChatPage", () => {
  it("offers one download of the selected conversation, and nothing before one is open", async () => {
    const user = setupUser();
    downloadFile.mockResolvedValue("saved.json");
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await screen.findByText("Why is Guji sour?");
    expect(screen.queryByRole("button", { name: /Download log/ })).toBeNull();

    await user.click(screen.getByText("Why is Guji sour?"));
    await user.click(await screen.findByRole("button", { name: /Download log/ }));

    expect(downloadFile).toHaveBeenCalledTimes(1);
    expect(downloadFile).toHaveBeenCalledWith("/api/chat/threads/1/transcript", "chat-1.json");
    // One file, one button: no second format to choose.
    expect(screen.queryByRole("button", { name: "JSON" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Download|JSON/ })).toHaveLength(1);
  });

  it("disables the button while a download is in flight", async () => {
    const user = setupUser();
    let finish: (name: string) => void = () => {};
    downloadFile.mockReturnValue(new Promise<string>((resolve) => (finish = resolve)));
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await user.click(await screen.findByText("Why is Guji sour?"));
    await user.click(await screen.findByRole("button", { name: /Download log/ }));

    expect(screen.getByRole("button", { name: /Download log/ })).toBeDisabled();

    await act(async () => finish("chat-1.json"));

    await waitFor(() => expect(screen.getByRole("button", { name: /Download log/ })).toBeEnabled());
  });

  it("says so when the log cannot be downloaded", async () => {
    const user = setupUser();
    downloadFile.mockRejectedValue(new Error("No chat thread 1"));
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await user.click(await screen.findByText("Why is Guji sour?"));
    await user.click(await screen.findByRole("button", { name: /Download log/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No chat thread 1"));
  });

  it("opens a thread and shows its transcript and usage", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await user.click(await screen.findByText("Why is Guji sour?"));

    expect(await screen.findByTestId("chat-transcript")).toHaveTextContent(
      "Grind two clicks finer.",
    );
    // Old-shaped usage (billed totals only) has no size: no footer, no invented one.
    expect(screen.queryByTestId("chat-usage")).not.toBeInTheDocument();
  });

  it("footers the latest run's context with its window and cached share", async () => {
    const withUsage = {
      ...DETAIL,
      runs: [
        {
          ...DETAIL.runs[0],
          usage: {
            prompt_tokens: 382_000,
            completion_tokens: 9600,
            context_tokens: 55_000,
            context_window: 200_000,
            requests: 10,
            per_request: [
              { context: 28_000, cache_read: 20_000, out: 100 },
              { context: 55_000, cache_read: 50_600, out: 90 },
            ],
          },
        },
      ],
    };
    getChatThread.mockResolvedValue(withUsage);
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?recipe=3"] });

    await user.click(await screen.findByText("Why is Guji sour?"));

    // Folded, the line says what it can do and how big the conversation is.
    const line = await screen.findByRole("button", { name: /^It can see this Recipe only/ });
    expect(line).toHaveTextContent(
      "It can see this Recipe only · Context 55k of 200k tokens (92% cached)",
    );
    await user.click(line);
    expect(screen.getByTestId("chat-usage")).toHaveTextContent(
      /^Context 55k of 200k tokens \(92% cached\)$/,
    );
    expect(screen.getByTestId("answer-usage")).toHaveTextContent(
      "10 requests · context 28k → 55k · 9.6k out",
    );
  });

  it("sends a question and follows the run it was given", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByTestId("chat-transcript");
    await user.type(screen.getByLabelText("Message"), "what changed in v3?");
    await user.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => expect(sendChatMessage).toHaveBeenCalledWith(1, "what changed in v3?"));
    // The composer is cleared and the button becomes Stop: the run is in flight.
    expect(await screen.findByRole("button", { name: /stop/i })).toBeInTheDocument();
  });

  it("creates a thread on the first question rather than refusing", async () => {
    const user = setupUser();
    getChatThreads.mockResolvedValue([]);
    renderWithQueryClient(<ChatPage />);

    await user.type(await screen.findByLabelText("Message"), "what is a 1:2 ratio?");
    await user.click(screen.getByRole("button", { name: /send/i }));

    await waitFor(() => expect(createChatThread).toHaveBeenCalled());
    await waitFor(() => expect(sendChatMessage).toHaveBeenCalledWith(2, "what is a 1:2 ratio?"));
  });

  it("follows a run that is already going when it loads", async () => {
    // What the New Recipe dialog's design path relies on: it sends the first
    // message, then comes here, and the answer is already being written.
    getChatThread.mockResolvedValue({
      ...DETAIL,
      runs: [...DETAIL.runs, { ...DETAIL.runs[0], id: 31, status: "running", finished_at: null }],
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    expect(await screen.findByRole("button", { name: /stop/i })).toBeInTheDocument();
    await waitFor(() =>
      expect(useSse).toHaveBeenCalledWith(
        expect.stringContaining("/chat/runs/31/stream"),
        expect.any(Function),
      ),
    );
  });

  it("cancels the run in flight", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByTestId("chat-transcript");
    await user.type(screen.getByLabelText("Message"), "go");
    await user.click(screen.getByRole("button", { name: /send/i }));
    await user.click(await screen.findByRole("button", { name: /stop/i }));

    await waitFor(() => expect(cancelChatRun).toHaveBeenCalledWith(9));
  });

  it("prefills the composer and the scope from a Discuss in chat link", async () => {
    const user = setupUser();
    getChatThreads.mockResolvedValue([]);
    renderWithQueryClient(<ChatPage />, {
      initialEntries: ["/chat?recipe=3&ask=How%20is%20Guji%20going%3F"],
    });

    expect(await screen.findByLabelText("Message")).toHaveValue("How is Guji going?");
    // The folder the question will land in is open, and the composer's card
    // says so — with the version it would land on, which is the Recipe's current.
    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("A new conversation about Guji on the Niche v4")).toBeInTheDocument();
    // A Recipe link on its own creates nothing until something is sent.
    expect(openChatThread).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /send/i }));

    // And the first question creates it in that Recipe, not as a general one.
    await waitFor(() => expect(createChatThread).toHaveBeenCalledWith({ title: "", recipe_id: 3 }));
  });

  it("says a first question with no scope is a general conversation", async () => {
    getChatThreads.mockResolvedValue([]);
    getRecipes.mockResolvedValue({ items: [] });
    renderWithQueryClient(<ChatPage />);

    expect(await within(conversation()).findByText("General")).toBeInTheDocument();
  });

  it("opens or continues a version's conversation from a Discuss link", async () => {
    getChatThreads.mockResolvedValue([]);
    renderWithQueryClient(<ChatPage />, {
      initialEntries: ["/chat?recipe=3&version=30&ask=What%20now%3F"],
    });

    await waitFor(() => expect(openChatThread).toHaveBeenCalledWith(3, 30));
    // The room it opened is the one on screen, and the typed question survived
    // the round trip.
    await waitFor(() => expect(getChatThread).toHaveBeenCalledWith(5));
    expect(screen.getByLabelText("Message")).toHaveValue("What now?");
  });

  it("says which version the open conversation is about", async () => {
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    expect(await screen.findByText("About Guji on the Niche v4")).toBeInTheDocument();
  });

  it("leaves no trailing space when the conversation names no version", async () => {
    getChatThread.mockResolvedValue({
      ...DETAIL,
      thread: { ...DETAIL.thread, recipe_version_label: null },
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    // The default normalizer trims, which would hide the very space this is about.
    const exact = getDefaultNormalizer({ trim: false, collapseWhitespace: false });
    expect(
      await screen.findByText("About Guji on the Niche", { normalizer: exact }),
    ).toBeInTheDocument();
  });

  it("asks for the tool list of the kind of conversation it is showing", async () => {
    const user = setupUser();
    getChatTools.mockResolvedValue({
      tools: [
        { name: "list_recipe_shots", permission: "read", description: "this Recipe's shots" },
        { name: "propose_recipe_version", permission: "propose", description: "a version" },
      ],
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByTestId("chat-transcript");
    await waitFor(() => expect(getChatTools).toHaveBeenCalledWith("recipe"));
    // One folded line under the composer, which opens to the full sentence.
    expect(screen.queryByTestId("chat-tools")).toBeNull();
    await user.click(await screen.findByRole("button", { name: /^It can see this Recipe only/ }));
    expect(screen.getByTestId("chat-tools")).toHaveTextContent("list_recipe_shots");
    expect(screen.getByTestId("chat-tools")).toHaveTextContent("It can see this Recipe only");
  });

  it("shows no tool list until it knows what kind of conversation it is", async () => {
    // The thread never arrives: the page is selecting one and does not yet
    // know whether it is a Recipe's or a general one.
    getChatThread.mockReturnValue(new Promise(() => {}));
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await screen.findByRole("button", { name: /^General/ });

    expect(screen.queryByTestId("chat-tools")).not.toBeInTheDocument();
    // And it did not guess: no list was asked for at all.
    expect(getChatTools).not.toHaveBeenCalled();
  });

  it("asks for the general tool list when nothing is selected and General is open", async () => {
    getChatThreads.mockResolvedValue([]);
    getRecipes.mockResolvedValue({ items: [] });
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^General/ });
    await waitFor(() => expect(getChatTools).toHaveBeenCalledWith("general"));
  });

  it("deletes a conversation from inside its list", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await user.click(await screen.findByRole("button", { name: /delete why is guji sour/i }));

    await waitFor(() => expect(deleteChatThread).toHaveBeenCalledWith(1));
  });
});

describe("ChatPage, a Recipe being designed", () => {
  const DESIGNING = [
    ...RECIPES,
    {
      id: 6,
      name: "Guji on the DF64",
      designing: true,
      current_version_id: 60,
      current_version_label: "v1",
    },
  ];
  const DESIGN_THREAD = thread({
    id: 12,
    title: "Help me design this Recipe.",
    recipe_id: 6,
    recipe_name: "Guji on the DF64",
    recipe_version_id: 60,
    recipe_version_label: "v1",
  });

  it("marks the group of a Recipe being designed, and no other", async () => {
    getRecipes.mockResolvedValue({ items: DESIGNING });
    renderWithQueryClient(<ChatPage />);

    await screen.findByRole("button", { name: /^Guji on the DF64/ });
    expect(within(folder("Guji on the DF64")).getByTestId("recipe-designing")).toHaveTextContent(
      "Designing",
    );
    expect(within(folder("Guji on the Niche")).queryByTestId("recipe-designing")).toBeNull();
    expect(within(folder("General")).queryByTestId("recipe-designing")).toBeNull();
  });

  it("asks for the design tools for a conversation on a Recipe being designed", async () => {
    const user = setupUser();
    getRecipes.mockResolvedValue({ items: DESIGNING });
    getChatThreads.mockResolvedValue([DESIGN_THREAD]);
    getChatThread.mockResolvedValue({ ...DETAIL, thread: DESIGN_THREAD });
    getChatTools.mockResolvedValue({
      tools: [{ name: "propose_initial_recipe", permission: "propose", description: "v1" }],
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=12"] });

    await waitFor(() => expect(getChatTools).toHaveBeenCalledWith("recipe", { designing: true }));
    // Only that list: the ordinary Recipe list would be tools the agent does not have.
    expect(getChatTools).not.toHaveBeenCalledWith("recipe");
    await user.click(
      await screen.findByRole("button", {
        name: /^It is designing this Recipe's version 1 with you/,
      }),
    );
    expect(await screen.findByTestId("chat-tools")).toHaveTextContent("propose_initial_recipe");
    expect(screen.getByTestId("chat-tools")).toHaveTextContent("designing this Recipe's version 1");
  });

  it("asks without it for a Recipe that has its recipe", async () => {
    getRecipes.mockResolvedValue({ items: DESIGNING });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    await waitFor(() => expect(getChatTools).toHaveBeenCalledWith("recipe"));
    expect(getChatTools).not.toHaveBeenCalledWith("recipe", { designing: true });
  });

  it("switches to the Recipe tools once the Recipes list says the design is over", async () => {
    getRecipes.mockResolvedValue({ items: DESIGNING });
    getChatThreads.mockResolvedValue([DESIGN_THREAD]);
    getChatThread.mockResolvedValue({ ...DETAIL, thread: DESIGN_THREAD });
    const { queryClient } = renderWithQueryClient(<ChatPage />, {
      initialEntries: ["/chat?thread=12"],
    });
    await waitFor(() => expect(getChatTools).toHaveBeenCalledWith("recipe", { designing: true }));

    // Accepting the first recipe clears the flag and invalidates the list.
    getRecipes.mockResolvedValue({
      items: DESIGNING.map((row) => (row.id === 6 ? { ...row, designing: false } : row)),
    });
    await queryClient.invalidateQueries({ queryKey: ["recipes", "list"] });

    await waitFor(() => expect(getChatTools).toHaveBeenCalledWith("recipe"));
  });

  it("waits for the Recipes before asking which tools a Recipe conversation has", async () => {
    getRecipes.mockReturnValue(new Promise(() => {}));
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    // The conversation is on screen, so the page knows it is a Recipe's: only the
    // Recipes list, which says whether that Recipe is being designed, is missing.
    expect(await screen.findByText("Grind two clicks finer.")).toBeInTheDocument();
    expect(getChatTools).not.toHaveBeenCalled();
    expect(screen.queryByTestId("chat-tools")).not.toBeInTheDocument();
  });
});

/**
 * A card the agent proposed, answered from inside the conversation.
 *
 * The accept route knows nothing about chats, so without this the agent went on
 * as if the card were still waiting, and nobody told the person that the new
 * version is brewed and analysed in a new conversation. The page sends the
 * button's message as the next turn, and holds it while an answer is still
 * being written.
 */
/** The event handler the page gave the (stubbed) stream of one run, latest first. */
function streamHandler(runId: number): (message: { data: unknown }) => void {
  const calls = [...useSse.mock.calls].reverse();
  const call = calls.find((args) => String(args[0]).includes(`/chat/runs/${runId}/stream`));
  if (!call) throw new Error(`the page never followed run ${runId}`);
  return call[1] as (message: { data: unknown }) => void;
}

describe("ChatPage, accepting a card in the conversation", () => {
  const PROPOSED = {
    ...DETAIL,
    messages: [
      ...DETAIL.messages,
      {
        ...DETAIL.messages[1],
        id: 3,
        content: "",
        tool_calls: [{ id: "c1", name: "propose_recipe_version", arguments: {} }],
      },
      {
        ...DETAIL.messages[1],
        id: 4,
        role: "tool",
        content: "",
        usage: null,
        tool_results: [
          {
            id: "c1",
            name: "propose_recipe_version",
            ok: true,
            content: JSON.stringify({ proposal_id: 5, recipe_id: 3, changed: ["the dose"] }),
          },
        ],
      },
    ],
  };
  const WAITING = {
    id: 5,
    recipe_id: 3,
    kind: "change",
    thread_id: 1,
    base_version_id: 30,
    base_version_label: "v4",
    base_is_current: true,
    changes: [
      { field: "dose_g", label: "Dose", before: "18 g", after: "18.5 g", from_profile: false },
    ],
    changed: ["the dose"],
    combined_reason: "",
    reason: "Half a gram more.",
    prediction: "Compared to v4, a touch more body.",
    compares_to_version_id: 30,
    compares_to_version_label: "v4",
    suggest_major: false,
    major_reason: "",
    next_minor_label: "v4.1",
    next_major_label: "v5",
    status: "proposed",
    readable: true,
    draft_id: null,
    decline_note: "",
    resulting_version_id: null,
    resulting_version_label: null,
    created_at: "2026-03-01T10:00:10.000Z",
    decided_at: null,
  };

  beforeEach(() => {
    getChatThread.mockResolvedValue(PROPOSED);
    getRecipeProposals.mockResolvedValue({ items: [WAITING] });
    acceptRecipeProposal.mockResolvedValue({
      proposal: {
        ...WAITING,
        status: "accepted",
        resulting_version_label: "v4.1",
      },
      version: { version_label: "v4.1" },
    });
  });

  it("tells the agent what was accepted, and follows its answer", async () => {
    const user = setupUser();
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    const card = await screen.findByTestId("proposal-card");
    await user.click(within(card).getByRole("button", { name: /Accept/ }));

    await waitFor(() => expect(acceptRecipeProposal).toHaveBeenCalledWith(3, 5, { major: false }));
    await waitFor(() =>
      expect(sendChatMessage).toHaveBeenCalledWith(
        1,
        "Accepted: your proposed change (Dose 18 g → 18.5 g) is now v4.1 of this Recipe.",
      ),
    );
    expect(sendChatMessage).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: /stop/i })).toBeInTheDocument();
  });

  it("tells the agent a decline, with the reason", async () => {
    const user = setupUser();
    declineRecipeProposal.mockResolvedValue({
      proposal: { ...WAITING, status: "declined", decline_note: "too long already" },
      version: null,
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    const card = await screen.findByTestId("proposal-card");
    await user.click(within(card).getByRole("button", { name: /^Decline$/ }));
    await user.type(within(card).getByLabelText(/Why not/), "too long already");
    await user.click(within(card).getByRole("button", { name: /Decline it/ }));

    await waitFor(() => expect(declineRecipeProposal).toHaveBeenCalled());
    await waitFor(() =>
      expect(sendChatMessage).toHaveBeenCalledWith(1, "Declined: too long already"),
    );
    expect(sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it("holds the message until the answer being written has finished", async () => {
    const user = setupUser();
    getChatThread.mockResolvedValue({
      ...PROPOSED,
      runs: [
        ...PROPOSED.runs,
        { ...PROPOSED.runs[0], id: 31, status: "running", finished_at: null },
      ],
    });
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    const card = await screen.findByTestId("proposal-card");
    await screen.findByRole("button", { name: /stop/i });
    await user.click(within(card).getByRole("button", { name: /Accept/ }));
    await waitFor(() => expect(acceptRecipeProposal).toHaveBeenCalled());
    // Give the page every chance to send it early.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sendChatMessage).not.toHaveBeenCalled();

    // The run in flight ends; the stored transcript no longer has it running.
    getChatThread.mockResolvedValue(PROPOSED);
    const onEvent = streamHandler(31);
    act(() => onEvent({ data: { seq: 1, kind: "completed" } }));

    await waitFor(() =>
      expect(sendChatMessage).toHaveBeenCalledWith(
        1,
        "Accepted: your proposed change (Dose 18 g → 18.5 g) is now v4.1 of this Recipe.",
      ),
    );

    // And only once, however many times the run it started ends.
    const followed = streamHandler(9);
    act(() => followed({ data: { seq: 1, kind: "completed" } }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sendChatMessage).toHaveBeenCalledTimes(1);
  });

  it("keeps it for its own conversation when the person moves to another", async () => {
    const user = setupUser();
    const running = {
      ...PROPOSED,
      runs: [
        ...PROPOSED.runs,
        { ...PROPOSED.runs[0], id: 31, status: "running", finished_at: null },
      ],
    };
    const other = thread({ id: 2 });
    getChatThreads.mockResolvedValue([THREAD, other]);
    getChatThread.mockImplementation(async (id: number) =>
      id === 2 ? { ...DETAIL, thread: other, messages: [], runs: [] } : running,
    );
    renderWithQueryClient(<ChatPage />, { initialEntries: ["/chat?thread=1"] });

    const card = await screen.findByTestId("proposal-card");
    await screen.findByRole("button", { name: /stop/i });
    await user.click(within(card).getByRole("button", { name: /Accept/ }));
    await waitFor(() => expect(acceptRecipeProposal).toHaveBeenCalled());

    // Somewhere else, nothing is running there, and the message is not its.
    await user.click(await screen.findByText("Conversation 2"));
    await waitFor(() => expect(screen.queryByTestId("proposal-card")).not.toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sendChatMessage).not.toHaveBeenCalled();

    // Back, with the answer that was being written now finished.
    getChatThread.mockImplementation(async (id: number) =>
      id === 2 ? { ...DETAIL, thread: other, messages: [], runs: [] } : PROPOSED,
    );
    await user.click(screen.getByText("Why is Guji sour?"));

    await waitFor(() =>
      expect(sendChatMessage).toHaveBeenCalledWith(
        1,
        "Accepted: your proposed change (Dose 18 g → 18.5 g) is now v4.1 of this Recipe.",
      ),
    );
    expect(sendChatMessage).toHaveBeenCalledTimes(1);
  });
});

describe("ChatPage, coming back to it", () => {
  /** The URL the page left behind, read where a person would read it. */
  function Location() {
    const location = useLocation();
    return <output data-testid="location">{location.pathname + location.search}</output>;
  }

  /** The conversation card's title: the open conversation's, or "New conversation". */
  function conversationTitle() {
    const titles = document.querySelectorAll('[data-slot="card-title"]');
    return titles[titles.length - 1]?.textContent;
  }

  /** The chat and one other page, with the sidebar's own link back: a bare `/chat`. */
  function app(initial: string) {
    return renderWithQueryClient(
      <>
        <Link to="/chat">Chat</Link>
        <Link to="/shots">Shots</Link>
        <Routes>
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/shots" element={<p>The shots</p>} />
        </Routes>
        <Location />
      </>,
      { initialEntries: [initial] },
    );
  }

  it("reopens the conversation that was open when the person clicked away", async () => {
    const user = setupUser();
    app("/chat");
    // Guji's group starts folded: Kenya is the newest Recipe.
    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    await opened(user, "Guji on the Niche");
    await user.click(await screen.findByText("Why is Guji sour?"));
    expect(await screen.findByTestId("chat-transcript")).toHaveTextContent(
      "Grind two clicks finer.",
    );

    await user.click(screen.getByRole("link", { name: "Shots" }));
    await screen.findByText("The shots");
    await user.click(screen.getByRole("link", { name: "Chat" }));

    expect(await screen.findByTestId("chat-transcript")).toHaveTextContent(
      "Grind two clicks finer.",
    );
    expect(conversationTitle()).toBe("Why is Guji sour?");
    // The URL says so too, so a reload or a copied link opens the same one.
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/chat?thread=1"));
  });

  it("reopens the folder remembered when no conversation was open", async () => {
    // Left by a New line whose conversation was never made: only that, and a picked
    // conversation, move the open folder.
    window.localStorage.setItem(
      "chat.position.v1",
      JSON.stringify({ thread: null, folder: "recipe-3" }),
    );
    app("/chat");

    await screen.findByRole("button", { name: /^Guji on the Niche/ });
    expect(folder("Guji on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "false");
    expect(conversationTitle()).toBe("New conversation");
  });

  it("forgets a conversation that is gone, and opens as if nothing was remembered", async () => {
    const user = setupUser();
    app("/chat?thread=1");
    expect(await screen.findByTestId("chat-transcript")).toHaveTextContent(
      "Grind two clicks finer.",
    );
    await user.click(screen.getByRole("link", { name: "Shots" }));
    await screen.findByText("The shots");

    // Deleted meanwhile, in another tab.
    getChatThreads.mockResolvedValue([]);
    getChatThread.mockRejectedValue(new Error("No such conversation"));
    await user.click(screen.getByRole("link", { name: "Chat" }));

    await waitFor(() => expect(conversationTitle()).toBe("New conversation"));
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("location")).toHaveTextContent(/^\/chat$/);

    // And it stays forgotten: the next visit does not ask for it again.
    getChatThread.mockClear();
    await user.click(screen.getByRole("link", { name: "Shots" }));
    await screen.findByText("The shots");
    await user.click(screen.getByRole("link", { name: "Chat" }));
    await screen.findByRole("button", { name: /^Kenya AA on the Niche/ });
    expect(getChatThread).not.toHaveBeenCalled();
  });

  it("lets a link say where to go over what was remembered", async () => {
    const user = setupUser();
    app("/chat?thread=1");
    expect(await screen.findByTestId("chat-transcript")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Shots" }));
    await screen.findByText("The shots");
    getChatThread.mockClear();

    // A "Chat about" link from somewhere else, in a fresh tab.
    cleanup();
    app("/chat?recipe=4");

    await screen.findByRole("button", { name: /^Kenya AA on the Niche/ });
    expect(folder("Kenya AA on the Niche")).toHaveAttribute("aria-expanded", "true");
    expect(conversationTitle()).toBe("New conversation");
    expect(getChatThread).not.toHaveBeenCalled();
  });
});
