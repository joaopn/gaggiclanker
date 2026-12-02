import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ChatThread, RecipeRow } from "@/api/types";
import { DesigningBadge } from "@/components/recipes/Designing";
import { Button } from "@/components/ui/button";
import { type ChatGroups, loadChatGroups, saveChatGroups } from "@/lib/chatGroups";
import { cn } from "@/lib/utils";

/**
 * The conversations, picked by Recipe: a list in the page's left pane, one group per
 * Recipe, and under an open group its conversations, one per line.
 *
 * A conversation's Recipe is not decoration: it decides which archive the answers
 * are about, and two threads with the same question under different Recipes get
 * different answers. So the Recipe is the first thing you pick, and the lines you
 * then read are that Recipe's alone. It replaced a row of badges above the chat,
 * which showed one Recipe's conversations at a time and took height from the
 * conversation for it; a list beside the chat holds every Recipe at once and leaves
 * the conversation the pane to itself.
 *
 * Every Recipe that is not archived gets a group, including the ones nobody has
 * asked about yet — an empty group with a New line in it is the invitation,
 * and a Recipe that only appeared once it had a conversation would be a Recipe nobody
 * ever starts one on. They come in the order the Recipes list serves them, so the
 * Recipe the machine is set up for is first.
 *
 * An archived Recipe with conversations gets a group of its own too, behind the
 * Archived Recipes toggle at the foot of the list: off by default, because a
 * finished bag is not what the page is for, and a group per Recipe rather than one
 * list of every archived conversation, because a question about last winter's
 * decaf is still a question about that decaf.
 *
 * A group's head only folds it: which folder a new conversation starts in is the page's
 * to say (a New line, a conversation picked), and unfolding a group must not move it or
 * fold the group the page had open. What the person chose is kept in this browser; a group
 * they never touched is open when it is General, holds the conversation on screen, or
 * (with none on screen) is the folder the page says is open (see `defaultFolderKey`),
 * so a long list of Recipes does not push the one in use out of sight.
 *
 * A line is one conversation about one version, labelled with it. A version a
 * Recipe went back past is struck through and says "dead end" in words: what was
 * argued there is still readable and is no longer the line being brewed. The
 * server decides that — it is a fact about a Recipe's whole line — and the page
 * renders what it is told.
 *
 * A Recipe still being designed carries the same Designing badge as on the Recipes
 * list: its group holds the conversation the first recipe is being worked out
 * in, and a design left half-way is how a Recipe with no recipe behind it comes
 * about.
 */

/** Where a conversation with no Recipe lives, and where a first question goes. */
export const GENERAL = "general";

export type ThreadFolder = {
  /** Stable across renders: `general`, `recipe-<id>`, or `archived-<id>`. */
  key: string;
  label: string;
  /** The Recipe's drink, for the dot on its head; NULL for General, an archived Recipe and a Recipe with no drink stated. */
  drink: string | null;
  /** The Recipe's current version, shown on its head; NULL for General, an archived Recipe and a Recipe being designed. */
  versionLabel: string | null;
  /** What a new conversation is created with. NULL for General; folders with no New omit it. */
  recipeId: number | null;
  canCreate: boolean;
  /** The folder's Recipe is still being designed. */
  designing: boolean;
  /** The folder's Recipe is archived: shown only behind the Archived Recipes toggle. */
  archived: boolean;
  threads: ChatThread[];
};

export function folderKey(recipeId: number | null): string {
  return recipeId === null ? GENERAL : `recipe-${recipeId}`;
}

/** A thread's Recipe, with "absent" and "null" read as the one thing they mean. */
function recipeOf(thread: ChatThread): number | null {
  return thread.recipe_id ?? null;
}

/**
 * The folders, in the order their groups are drawn.
 *
 * General, then the Recipes in the order they were served, then one per archived
 * Recipe that has conversations, newest conversation first. The Recipes list the page
 * reads leaves archived Recipes out, and deleting a Recipe deletes its conversations,
 * so a conversation whose Recipe is not listed is an archived Recipe's; its group is
 * named from the conversation. An archived Recipe's conversations are still
 * readable: the bag is finished, the questions about it are not wrong.
 */
export function buildFolders(threads: ChatThread[], recipes: RecipeRow[]): ThreadFolder[] {
  const newestFirst = [...threads].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const live = new Set(recipes.map((row) => row.id));
  const folders: ThreadFolder[] = [
    {
      key: GENERAL,
      label: "General",
      drink: null,
      versionLabel: null,
      recipeId: null,
      canCreate: true,
      designing: false,
      archived: false,
      threads: newestFirst.filter((thread) => recipeOf(thread) === null),
    },
    ...recipes.map((row) => ({
      key: folderKey(row.id),
      label: row.name,
      drink: row.drink ?? null,
      // A Recipe being designed has a version 1 with no recipe yet: its head
      // says Designing instead of naming a version nobody can brew.
      versionLabel: row.designing ? null : (row.current_version_label ?? null),
      recipeId: row.id,
      canCreate: true,
      designing: row.designing ?? false,
      archived: false,
      threads: newestFirst.filter((thread) => recipeOf(thread) === row.id),
    })),
  ];
  const archived = new Map<number, ThreadFolder>();
  for (const thread of newestFirst) {
    const recipeId = recipeOf(thread);
    if (recipeId === null || live.has(recipeId)) continue;
    let folder = archived.get(recipeId);
    if (folder === undefined) {
      folder = {
        key: `archived-${recipeId}`,
        label: thread.recipe_name || `Recipe ${recipeId}`,
        drink: null,
        versionLabel: null,
        recipeId,
        // No New: a Recipe you have finished with is not one to start asking about.
        canCreate: false,
        designing: false,
        archived: true,
        threads: [],
      };
      archived.set(recipeId, folder);
    }
    folder.threads.push(thread);
  }
  return [...folders, ...archived.values()];
}

/**
 * The newest Recipe: the one made last, which is the bag being brewed now.
 *
 * By when the Recipe was made, not by the Recipes list's order (that puts the Recipes
 * the machine matches automatically first) and not by the newest conversation
 * (a question asked about last month's bag would then decide what today's
 * Chat page opens on). NULL when there are no Recipes.
 */
export function latestRecipeId(recipes: RecipeRow[]): number | null {
  let latest: RecipeRow | null = null;
  for (const row of recipes) {
    if (
      latest === null ||
      row.created_at > latest.created_at ||
      (row.created_at === latest.created_at && row.id > latest.id)
    ) {
      latest = row;
    }
  }
  return latest?.id ?? null;
}

/**
 * Which group is open when the person has not picked one.
 *
 * The conversation on screen wins — its group is where you came from. Then the
 * Recipe a `?recipe=` link named, then the newest Recipe, and General only when there
 * are no Recipes at all. A key that names no folder (a `?recipe=` for an archived
 * Recipe) is passed over rather than leaving nothing open. `folders` is what is
 * on screen: an archived Recipe's group counts only while the toggle shows it.
 */
export function defaultFolderKey({
  folders,
  recipes,
  selectedId,
  linkedRecipeId,
}: {
  folders: ThreadFolder[];
  recipes: RecipeRow[];
  selectedId: number | null;
  linkedRecipeId: number | null;
}): string {
  const exists = (key: string) => folders.some((folder) => folder.key === key);
  if (selectedId !== null) {
    const holding = folders.find((folder) =>
      folder.threads.some((thread) => thread.id === selectedId),
    );
    if (holding) return holding.key;
  }
  if (linkedRecipeId !== null && exists(folderKey(linkedRecipeId)))
    return folderKey(linkedRecipeId);
  const latest = latestRecipeId(recipes);
  if (latest !== null && exists(folderKey(latest))) return folderKey(latest);
  return GENERAL;
}

/**
 * Whether a group is open: the person's own choice when they made one, else the page's
 * rule. The conversation on screen decides when it is in a group; with none on screen
 * (or one the list does not hold yet, just made) the page's open folder stands in, so a
 * new conversation's group does not fold while the list catches up.
 */
export function groupIsOpen({
  folder,
  choices,
  selectedKey,
  openKey,
}: {
  folder: ThreadFolder;
  choices: ChatGroups;
  selectedKey: string | null;
  openKey: string;
}): boolean {
  const chosen = choices[folder.key];
  if (chosen !== undefined) return chosen;
  if (folder.key === GENERAL) return true;
  return selectedKey === null ? folder.key === openKey : folder.key === selectedKey;
}

export function ConversationPicker({
  folders,
  openKey,
  selectedId,
  onSelect,
  onNewConversation,
  onNew,
  onDelete,
  showArchived,
  onToggleArchived,
  busy = false,
}: {
  /** Every folder, archived ones included; the toggle decides which are drawn. */
  folders: ThreadFolder[];
  /** The folder the page says is open: where a new conversation starts, and which group opens unasked. */
  openKey: string;
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** The list's top button: a conversation in the open folder. */
  onNewConversation: () => void;
  /** A group's own last line. */
  onNew: (recipeId: number | null) => void;
  onDelete: (id: number) => void;
  showArchived: boolean;
  onToggleArchived: () => void;
  busy?: boolean;
}) {
  // Read once, at mount, and written on every change; the page does not draw the
  // list until its data is in, so this is not read before there is anything to fold.
  const [choices, setChoices] = useState<ChatGroups>(() => loadChatGroups());
  const archivedCount = folders.filter((folder) => folder.archived).length;
  const selectedKey =
    selectedId === null
      ? null
      : (folders.find((folder) => folder.threads.some((row) => row.id === selectedId))?.key ??
        null);

  const group = (folder: ThreadFolder) => {
    const open = groupIsOpen({ folder, choices, selectedKey, openKey });
    return (
      <FolderGroup
        key={folder.key}
        folder={folder}
        open={open}
        selectedId={selectedId}
        onToggle={() => {
          const next = { ...choices, [folder.key]: !open };
          setChoices(next);
          saveChatGroups(next);
        }}
        onSelect={onSelect}
        onNew={() => onNew(folder.recipeId)}
        onDelete={onDelete}
        busy={busy}
      />
    );
  };

  return (
    <div
      data-testid="chat-conversations"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm"
    >
      <div className="border-border border-b p-2">
        <Button
          type="button"
          size="sm"
          className="w-full"
          disabled={busy}
          onClick={onNewConversation}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          New conversation
        </Button>
      </div>
      <nav aria-label="Conversations by Recipe" className="min-h-0 flex-1 overflow-y-auto p-1">
        {folders.filter((folder) => !folder.archived).map(group)}
        {/* A switch for the archived Recipes' groups, not a list of their
            conversations: it says how many Recipes it would show. */}
        {archivedCount > 0 ? (
          <button
            type="button"
            aria-expanded={showArchived}
            onClick={onToggleArchived}
            data-testid="chat-archived-toggle"
            className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-muted-foreground text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Chevron open={showArchived} />
            Archived Recipes ({archivedCount})
          </button>
        ) : null}
        {showArchived ? folders.filter((folder) => folder.archived).map(group) : null}
      </nav>
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronRight
      aria-hidden="true"
      className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")}
    />
  );
}

function FolderGroup({
  folder,
  open,
  selectedId,
  onToggle,
  onSelect,
  onNew,
  onDelete,
  busy,
}: {
  folder: ThreadFolder;
  open: boolean;
  selectedId: number | null;
  onToggle: () => void;
  onSelect: (id: number) => void;
  onNew: () => void;
  onDelete: (id: number) => void;
  busy: boolean;
}) {
  return (
    <section aria-label={`Conversations in ${folder.label}`} className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        data-testid="chat-group-head"
        title={folder.label}
        className="flex w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left font-medium text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Chevron open={open} />
        {folder.drink ? <DrinkDot drink={folder.drink} /> : null}
        <span className={cn("min-w-0 truncate", folder.archived && "text-muted-foreground")}>
          {folder.label}
        </span>
        {folder.versionLabel ? (
          <span className="shrink-0 font-normal text-muted-foreground tabular-nums">
            {folder.versionLabel}
          </span>
        ) : null}
        {folder.designing ? <DesigningBadge /> : null}
      </button>

      {open ? (
        <div className="min-w-0">
          {folder.threads.length > 0 ? (
            <ul className="min-w-0" aria-label={folder.label}>
              {folder.threads.map((thread) => (
                <li key={thread.id} className="min-w-0">
                  <div
                    className={cn(
                      "group flex min-w-0 items-center gap-1 rounded-md pl-5 hover:bg-accent",
                      thread.id === selectedId && "bg-accent",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(thread.id)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-sm"
                      aria-current={thread.id === selectedId ? "true" : undefined}
                      data-testid="thread-row"
                      data-dead-end={thread.dead_end ? "yes" : "no"}
                    >
                      {/* The version leads the line: a Recipe holds one conversation
                          per change, and "v1.2" is what tells two of them apart.
                          Not truncated with the title, because it is the half that
                          never gets long. */}
                      {thread.recipe_version_label ? (
                        <span className="shrink-0 font-semibold tabular-nums">
                          {thread.recipe_version_label}
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate",
                          thread.dead_end && "text-muted-foreground line-through decoration-1",
                        )}
                      >
                        {thread.title || "New conversation"}
                      </span>
                      {/* In words, not only struck through: the Recipe went back
                          past this version, so what was argued here is not the
                          line being brewed any more. */}
                      {thread.dead_end ? (
                        <span className="shrink-0 text-muted-foreground text-xs">dead end</span>
                      ) : null}
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                      aria-label={`Delete ${thread.title || "conversation"}`}
                      onClick={() => onDelete(thread.id)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {/* A group with nothing in it shows this line and no prose. */}
          {folder.canCreate ? (
            <button
              type="button"
              disabled={busy}
              onClick={onNew}
              className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 pl-7 text-left text-muted-foreground text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
            >
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
              New here
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * The Recipe's drink as a small round dot, in the same theme tokens as the drink badge
 * (`--drink-<value>-bg` with `-border` as its ring); a drink the stylesheet has no set
 * for falls back to Other's. Decoration only: the drink's word is on the Recipe's page.
 */
function DrinkDot({ drink }: { drink: string }) {
  const token = (part: string) => `var(--drink-${drink}-${part}, var(--drink-other-${part}))`;
  return (
    <span
      aria-hidden="true"
      data-testid="chat-group-dot"
      data-drink={drink}
      className="size-2.5 shrink-0 rounded-full border"
      style={{ backgroundColor: token("bg"), borderColor: token("border") }}
    />
  );
}
