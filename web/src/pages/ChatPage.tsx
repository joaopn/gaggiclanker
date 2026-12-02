import { ChevronLeft, ChevronRight, Download, Send, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { chatTranscriptUrl, downloadFile } from "@/api/client";
import { ChatTranscript } from "@/components/chat/ChatTranscript";
import {
  buildFolders,
  ConversationPicker,
  defaultFolderKey,
  folderKey,
} from "@/components/chat/ConversationPicker";
import {
  ChatRecipeContext,
  ChatThreadContext,
  TellAgentContext,
} from "@/components/chat/tellAgent";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  useCancelChatRun,
  useChatRun,
  useChatThread,
  useChatThreads,
  useChatTools,
  useCreateChatThread,
  useDeleteChatThread,
  useOpenChatThread,
  useSendChatMessage,
} from "@/hooks/useChat";
import { useQueryErrorToast } from "@/hooks/useQueryErrorToast";
import { useRecipes } from "@/hooks/useRecipes";
import { loadChatPosition, saveChatPosition } from "@/lib/chatPosition";
import { contextFooter, latestUsage } from "@/lib/chatUsage";
import { withRecipeParam } from "@/lib/legacyLinks";
import { attempt } from "@/lib/mutations";
import { cn } from "@/lib/utils";

/**
 * The chat, as a page.
 *
 * Four query parameters, and each is a link somebody else's page makes:
 * `?thread=` selects a conversation, `?recipe=` scopes a *new* one, `?recipe=&version=`
 * opens or continues the conversation about that version, and `?ask=` prefills
 * the composer. That is what the Discuss buttons produce — a conversation
 * already pointed at the right experiment with the question typed, because the
 * alternative is the person retyping "how is Recipe 3 going" into a box that has
 * no idea what Recipe 3 is.
 *
 * With none of them — the sidebar's link, the `g c` chord — the page goes back
 * to where the person was in this browser: the conversation that was open and
 * the group they picked (`lib/chatPosition.ts`). Without that, clicking away
 * and back always landed on the newest Recipe with nothing open.
 *
 * `?recipe=` alone creates nothing: it says where a first question would land, and
 * a mis-click leaves no empty conversation behind. `?recipe=&version=` is the
 * other intent — "take me to the room where this change is being argued" — and
 * that room is a thing that exists, so it is opened through the server's own
 * open-or-continue route rather than made afresh.
 *
 * Which Recipe a conversation is about is the first thing picked: from the `md`
 * breakpoint the page is two panes, the conversations by Recipe on the left and the
 * conversation on the right, and below it one pane at a time. The page opens on the
 * newest Recipe's group unless a conversation or a `?recipe=` link says otherwise.
 * `scope` is what a *first question* would be filed under when no conversation is
 * selected — the open group's Recipe — and the conversation's header says so, because
 * a question that quietly became a general one is a question answered without the bag
 * in front of it.
 *
 * The live answer comes off the run's own SSE stream rather than from the
 * thread query: tokens arrive several a second, and writing each into the cache
 * would re-render every consumer of the thread per token. The stored copy
 * replaces it when the run completes.
 */
export function ChatPage() {
  const [rawParams, setParams] = useSearchParams();
  // A link made before the rename names the Recipe `set=`: it is read as `recipe=` and the
  // address is rewritten in place.
  const moved = useMemo(() => withRecipeParam(rawParams), [rawParams]);
  const params = moved ?? rawParams;
  useEffect(() => {
    if (moved) setParams(moved, { replace: true });
  }, [moved, setParams]);
  const threadParam = params.get("thread");
  const setParam = params.get("recipe");
  const versionParam = params.get("version");
  const askParam = params.get("ask");

  const threads = useChatThreads();
  const recipes = useRecipes();
  useQueryErrorToast(threads.error, "conversations");

  // Read once, at mount, and only when no link says where to go.
  const [remembered] = useState(() =>
    threadParam || setParam || versionParam || askParam ? null : loadChatPosition(),
  );
  const [selected, setSelected] = useState<number | null>(
    threadParam ? Number(threadParam) : (remembered?.thread ?? null),
  );
  const [draft, setDraft] = useState(askParam ?? "");
  const [runId, setRunId] = useState<number | null>(null);
  // The group the person opened, over the page's own choice (`defaultFolderKey`).
  // Seeded by a `?recipe=` link, which is somebody else's page picking for them.
  const [pickedFolder, setPickedFolder] = useState<string | null>(
    setParam ? folderKey(Number(setParam)) : (remembered?.folder ?? null),
  );

  const thread = useChatThread(selected);
  const createThread = useCreateChatThread();
  const openThread = useOpenChatThread();
  const deleteThread = useDeleteChatThread();
  const send = useSendChatMessage();
  const cancel = useCancelChatRun();
  const live = useChatRun(runId, selected);

  // A remembered conversation may have been deleted since (another tab, the
  // Recipe page). Fetching it is the check, since the page fetches it anyway: a
  // failure forgets it and opens as if nothing was remembered, and only once
  // it has loaded does the URL name it, so a reload never asks for a missing
  // one by link.
  const [checking, setChecking] = useState<number | null>(remembered?.thread ?? null);
  useEffect(() => {
    if (checking === null) return;
    if (selected !== checking) {
      setChecking(null);
    } else if (thread.isSuccess) {
      setChecking(null);
      const next = new URLSearchParams(params);
      next.set("thread", String(checking));
      setParams(next, { replace: true });
    } else if (thread.isError) {
      setChecking(null);
      setSelected(null);
    }
  }, [checking, selected, thread.isSuccess, thread.isError, params, setParams]);
  useEffect(() => {
    saveChatPosition({ thread: selected, folder: pickedFolder });
  }, [selected, pickedFolder]);

  const recipeRows = recipes.data?.items;
  const folders = useMemo(
    () => buildFolders(threads.data ?? [], recipeRows ?? []),
    [threads.data, recipeRows],
  );
  // Archived Recipes' groups are behind a toggle, off by default. Opening a
  // conversation about an archived Recipe (a link, a reload) turns it on once for
  // that conversation, so its group is on screen; turning it off again is the
  // person's call. Reset during render, keyed by the conversation (see the web
  // rules on state that follows a prop).
  const [showArchived, setShowArchived] = useState(false);
  const [archivedShownFor, setArchivedShownFor] = useState<number | null>(null);
  const selectedFolder =
    selected === null
      ? null
      : (folders.find((folder) => folder.threads.some((row) => row.id === selected)) ?? null);
  if (selectedFolder?.archived && archivedShownFor !== selected) {
    setArchivedShownFor(selected);
    setShowArchived(true);
  }
  const shownFolders = showArchived ? folders : folders.filter((folder) => !folder.archived);
  const openFolderKey =
    pickedFolder !== null && shownFolders.some((folder) => folder.key === pickedFolder)
      ? pickedFolder
      : defaultFolderKey({
          folders: shownFolders,
          recipes: recipeRows ?? [],
          selectedId: selected,
          linkedRecipeId: setParam ? Number(setParam) : null,
        });
  // A first question lands in the open group's Recipe. An archived Recipe has no
  // New, so a first question there is a general one, and the card below says so.
  const openFolder = shownFolders.find((folder) => folder.key === openFolderKey) ?? null;
  const scope = openFolder?.canCreate ? openFolder.recipeId : null;

  // The top New conversation starts in the open group. An archived Recipe has no New
  // of its own, so there the page's choice without the conversation on screen stands in:
  // a link's Recipe, else the newest, else General.
  const newConversationTarget =
    openFolder?.canCreate === true
      ? openFolder
      : (shownFolders.find(
          (folder) =>
            folder.key ===
            defaultFolderKey({
              folders: shownFolders,
              recipes: recipeRows ?? [],
              selectedId: null,
              linkedRecipeId: setParam ? Number(setParam) : null,
            }),
        ) ?? null);

  // Below `md` the page shows one pane at a time: the conversation, until the
  // person asks for the list. Picking from the list sends them back.
  const [pane, setPane] = useState<"list" | "chat">("chat");

  const [downloading, setDownloading] = useState(false);
  async function saveTranscript(id: number) {
    setDownloading(true);
    try {
      await downloadFile(chatTranscriptUrl(id), `chat-${id}.json`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The log could not be downloaded");
    } finally {
      setDownloading(false);
    }
  }

  // Which surface this conversation has: the selected thread's, or — with
  // nothing selected — the one a first question would be filed under. Asked of
  // the server per kind; the page never filters a list of its own.
  //
  // NULL while a selected conversation is still loading. Falling back to
  // "general" there would be a guess, and the guess is on screen: the archive's
  // tool list would flash beside a Recipe's chat and then be replaced.
  const kind: "general" | "recipe" | null =
    selected === null
      ? scope === null
        ? "general"
        : "recipe"
      : thread.data === undefined
        ? null
        : thread.data.thread.recipe_id === null
          ? "general"
          : "recipe";
  // Whether that Recipe is still being designed, which is a third tool list: the
  // design tools, and none that change a recipe it does not have yet. Read off
  // the Recipes list the folders already need rather than off the thread, so an
  // accepted first recipe — which invalidates that list — switches the tools
  // on the next render. NULL until the list has arrived, for the same reason
  // as the kind: the ordinary Recipe list flashing beside a design would be a guess.
  const conversationRecipe = selected === null ? scope : (thread.data?.thread.recipe_id ?? null);
  const designing: boolean | null =
    kind !== "recipe"
      ? false
      : recipes.isPending
        ? null
        : Boolean(
            (recipes.data?.items ?? []).find((row) => row.id === conversationRecipe)?.designing,
          );
  const tools = useChatTools(designing === null ? null : kind, designing ?? false);

  const permissions = useMemo(() => {
    const map: Record<string, string> = {};
    for (const tool of tools.data?.tools ?? []) map[tool.name] = tool.permission;
    return map;
  }, [tools.data]);

  // `?recipe=&version=` is Discuss: open or continue that version's conversation,
  // once. The guard is a ref written inside the effect rather than state: two
  // passes of an effect that has already fired would be two rooms about one
  // change, and the answer is not a render's worth of state.
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!setParam || !versionParam) return;
    const key = `${setParam}:${versionParam}`;
    if (openedFor.current === key) return;
    openedFor.current = key;
    void openThread
      .mutateAsync({ recipeId: Number(setParam), recipeVersionId: Number(versionParam) })
      .then((row) => {
        setSelected(row.id);
        setRunId(null);
        const next = new URLSearchParams(params);
        next.set("thread", String(row.id));
        next.delete("recipe");
        next.delete("version");
        next.delete("ask");
        setParams(next, { replace: true });
      });
    // The draft is state by now, so dropping `ask` from the URL keeps the
    // typed question on screen.
  }, [setParam, versionParam, openThread, params, setParams]);

  // A thread that is still running when the page loads — another tab, or a
  // reload mid-answer. Following it is what makes a refresh harmless.
  useEffect(() => {
    const running = (thread.data?.runs ?? []).find((run) => run.status === "running");
    if (running && runId === null) setRunId(running.id);
  }, [thread.data, runId]);

  // Once the run is over the stored message is authoritative; dropping the id
  // is what takes the live bubble off the screen.
  useEffect(() => {
    if (live.status === "completed" || live.status === "error" || live.status === "cancelled") {
      setRunId(null);
    }
  }, [live.status]);

  // Keep the newest turn in view as tokens arrive. Both values are read inside
  // the effect as well as listed as dependencies: they are what changed, and an
  // effect that only names them in the array reads as a mistake to a linter and
  // to the next person.
  const scrollAnchor = useRef<HTMLDivElement | null>(null);
  const liveText = live.text;
  const messageCount = thread.data?.messages?.length ?? 0;
  useEffect(() => {
    if (liveText === "" && messageCount === 0) return;
    scrollAnchor.current?.scrollIntoView({ block: "end" });
  }, [liveText, messageCount]);

  const select = (id: number) => {
    setPane("chat");
    // The group follows the conversation: one picked from the list keeps it
    // open, and one opened from elsewhere opens its own.
    const holding = folders.find((folder) => folder.threads.some((row) => row.id === id));
    if (holding) setPickedFolder(holding.key);
    setSelected(id);
    setRunId(null);
    const next = new URLSearchParams(params);
    next.set("thread", String(id));
    next.delete("recipe");
    next.delete("ask");
    setParams(next, { replace: true });
  };

  const startThread = async (recipeId: number | null) => {
    // The group decides the scope, and it decides it now rather than at the
    // first question: pressing New under a Recipe is somebody saying what they are
    // about to ask about.
    setPickedFolder(folderKey(recipeId));
    const created = await createThread.mutateAsync({ recipeId });
    select(created.id);
  };

  //: The Recipe a first question would be filed under, for the composer to say so
  //: — with the version it would land on, which is the Recipe's current one.
  const scopeRecipe = (recipes.data?.items ?? []).find((row) => row.id === scope) ?? null;

  const submit = async () => {
    const message = draft.trim();
    if (!message) return;
    let threadId = selected;
    if (threadId === null) {
      // Asking without having pressed "New conversation" is the common case,
      // so the first question creates the thread rather than refusing.
      const created = await createThread.mutateAsync({ recipeId: scope });
      threadId = created.id;
      setSelected(created.id);
    }
    setDraft("");
    const result = await send.mutateAsync({ threadId, message });
    setRunId(result.run.id);
  };

  // What a button in the transcript asked to say to the agent — an Accept on a
  // card it proposed. Sent as the person's next message, so the agent answers
  // it like any other turn and the transcript shows what it was answering.
  // Held while a run is still going: the card is live in the answer being
  // written, and a second run in the same conversation would be answered
  // without the first one's end in its history. Held in a ref and taken out
  // of it before sending, so it goes out exactly once: a piece of state cleared
  // in the effect can still be read as set by the effect's next run (a render
  // with the new run id and the old message was seen), and only the run guard
  // would then stand between it and a second send. The counter is only what
  // wakes the effect. It waits for its own conversation to be on screen with
  // nothing running: the run id is only ever the selected conversation's, so a
  // move to another one would otherwise release it into a run still going.
  const heldForAgent = useRef<{ threadId: number; message: string } | null>(null);
  const [toldCount, setToldCount] = useState(0);
  const tellAgent = useCallback(
    (message: string) => {
      if (selected === null) return;
      heldForAgent.current = { threadId: selected, message };
      setToldCount((count) => count + 1);
    },
    [selected],
  );
  const sendMessage = send.mutateAsync;
  useEffect(() => {
    if (toldCount === 0 || runId !== null) return;
    const told = heldForAgent.current;
    if (told === null || told.threadId !== selected) return;
    heldForAgent.current = null;
    void attempt(() => sendMessage(told)).then((result) => {
      if (result) setRunId(result.run.id);
    });
  }, [toldCount, runId, sendMessage, selected]);

  const busy = runId !== null;

  // Footer line under the composer: what the agent can do here and how big the
  // conversation is, folded because it is read once, not on every message.
  const toolNames = (tools.data?.tools ?? []).map((tool) => tool.name);
  const footerKind = designing === null ? null : kind;

  return (
    <div className="space-y-4">
      <PageHeader title="Chat" />

      {/* Two panes from `md`, sized to the window so the page itself does not
          scroll there: 11rem is what sits above them in the app shell — the top bar
          (3.56rem), the main area's padding (3rem), this header (3.06rem) and the gap
          below it (1rem) — with a little to spare. Below `md` the page flows and
          scrolls as any other, one pane at a time. */}
      <div className="flex min-w-0 gap-4 md:h-[calc(100dvh-11rem)] md:min-h-96">
        <aside
          aria-label="Conversations"
          className={cn(
            "min-h-0 min-w-0 flex-col max-md:max-h-[70vh] max-md:flex-1 md:flex md:w-64 md:shrink-0",
            pane === "list" ? "flex" : "hidden",
          )}
        >
          {threads.isLoading || recipes.isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <ConversationPicker
              folders={folders}
              openKey={openFolderKey}
              selectedId={selected}
              onSelect={select}
              onNewConversation={() => {
                if (newConversationTarget) void startThread(newConversationTarget.recipeId);
              }}
              onNew={(recipeId) => void startThread(recipeId)}
              onDelete={(id) => {
                void deleteThread.mutateAsync(id).then(() => {
                  if (id === selected) setSelected(null);
                });
              }}
              showArchived={showArchived}
              onToggleArchived={() => setShowArchived((shown) => !shown)}
              busy={createThread.isPending}
            />
          )}
        </aside>

        <Card
          data-testid="chat-conversation"
          className={cn(
            "min-w-0 flex-1 gap-0 py-0 md:flex md:h-full md:min-h-0",
            pane === "chat" ? "flex" : "hidden",
          )}
        >
          <div className="flex items-center gap-2 border-border border-b px-4 py-3">
            <Button
              variant="ghost"
              size="icon"
              className="-ml-2 size-8 shrink-0 md:hidden"
              aria-label="Conversations"
              onClick={() => setPane("list")}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <div className="min-w-0 flex-1">
              <CardTitle className="truncate text-base">
                {selected === null
                  ? "New conversation"
                  : thread.data?.thread.title || "New conversation"}
              </CardTitle>
              <CardDescription className="mt-1 truncate text-xs">
                {selected !== null
                  ? thread.data?.thread.recipe_name
                    ? `About ${[thread.data.thread.recipe_name, thread.data.thread.recipe_version_label].filter(Boolean).join(" ")}` +
                      (thread.data.thread.dead_end ? " — a dead end the Recipe went back past" : "")
                    : "General"
                  : // Nothing selected: the first question creates the conversation,
                    // and this is the only place that says where it will land.
                    scopeRecipe
                    ? `A new conversation about ${scopeRecipe.name} ${scopeRecipe.current_version_label}`
                    : "General"}
              </CardDescription>
            </div>
            {/* The log is of what is stored, so only a stored conversation has one.
                A button, not a link: the token is a bearer header, so a bare href
                would be a 401 with sign-in on. One file, JSON, always. */}
            {selected === null ? null : (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label="Download log"
                title="Download log"
                disabled={downloading}
                onClick={() => void saveTranscript(selected)}
              >
                <Download className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>

          <div className="min-h-40 flex-1 overflow-y-auto px-4 py-3 max-md:max-h-[60vh] md:min-h-0">
            {selected === null ? (
              <p className="text-muted-foreground text-sm">
                Ask something below. "How is this Recipe going?", "did the grind change in v3 fix
                the channeling?", "why does flow deviation matter more than pressure overshoot?"
              </p>
            ) : thread.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <ChatThreadContext.Provider value={selected}>
                <ChatRecipeContext.Provider value={thread.data?.thread.recipe_id ?? null}>
                  <TellAgentContext.Provider value={tellAgent}>
                    <ChatTranscript
                      messages={thread.data?.messages ?? []}
                      runs={thread.data?.runs ?? []}
                      permissions={permissions}
                      live={live}
                    />
                  </TellAgentContext.Provider>
                </ChatRecipeContext.Provider>
              </ChatThreadContext.Provider>
            )}
            <div ref={scrollAnchor} />
          </div>

          <form
            className="flex items-end gap-2 border-border border-t px-4 py-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Textarea
              aria-label="Message"
              placeholder="Ask about a shot, a Recipe, or espresso in general…"
              value={draft}
              rows={2}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Enter sends, shift+Enter is a newline: this is a chat box,
                // and a Send button nobody can reach from the keyboard is not.
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submit();
                }
              }}
            />
            {busy ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (runId !== null) void cancel.mutateAsync(runId);
                }}
              >
                <Square className="size-4" aria-hidden="true" />
                Stop
              </Button>
            ) : (
              <Button type="submit" disabled={!draft.trim() || send.isPending}>
                <Send className="size-4" aria-hidden="true" />
                Send
              </Button>
            )}
          </form>

          <ToolsAndUsage
            tools={toolNames}
            kind={footerKind}
            designing={designing ?? false}
            runs={thread.data?.runs ?? []}
          />
        </Card>
      </div>
    </div>
  );
}

/**
 * What the agent can do in this conversation and how big the conversation is, as one
 * folded line under the composer.
 *
 * Closed it reads "<what it can do> · <context>"; opened (not remembered: it is read
 * once and the next conversation starts folded again) it gives the full sentence with the
 * tool names, and the context line under it.
 *
 * The tool list comes from the server, per kind, and is not filtered here: a Recipe's
 * conversation cannot query the archive and a general one cannot change a Recipe,
 * and the page promising otherwise would be the page lying.
 *
 * The context is read from the newest run that reported a size, not summed over the
 * thread: a sum of billed input counts every re-sent copy of the conversation and says
 * nothing about its size. The wording is in `lib/chatUsage`.
 */
function ToolsAndUsage({
  tools,
  kind,
  designing,
  runs,
}: {
  tools: string[];
  kind: "general" | "recipe" | null;
  designing: boolean;
  runs: Array<{ usage?: Record<string, unknown> | null }>;
}) {
  const [open, setOpen] = useState(false);
  // Nothing at all until the kind is known: a line that says the wrong thing
  // for a moment is worse than a line that arrives a moment later.
  if (kind === null || tools.length === 0) return null;
  const short =
    kind === "recipe"
      ? designing
        ? "It is designing this Recipe's version 1 with you"
        : "It can see this Recipe only"
      : "It can read the whole archive and change no Recipe";
  const context = contextFooter(latestUsage(runs));
  return (
    <div className="border-border border-t px-4 py-2 text-muted-foreground text-xs">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className="flex w-full items-start gap-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn("mt-0.5 size-3 shrink-0 transition-transform", open && "rotate-90")}
        />
        {open ? (
          <span data-testid="chat-tools">
            {kind === "recipe"
              ? designing
                ? "It is designing this Recipe's version 1 with you and can propose it as one card. Tools here: "
                : "It can see this Recipe only. Tools here: "
              : "It can read the whole archive and change no Recipe. Tools here: "}
            {tools.join(", ")}
          </span>
        ) : (
          <span className="min-w-0 truncate">
            {short}
            {context === null ? "" : ` · ${context}`}
          </span>
        )}
      </button>
      {open && context !== null ? (
        <p className="mt-1 pl-4" data-testid="chat-usage">
          {context}
        </p>
      ) : null}
    </div>
  );
}
