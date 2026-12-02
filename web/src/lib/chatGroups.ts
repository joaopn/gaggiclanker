/**
 * Which groups of the Chat page's conversation list the person folded or unfolded,
 * remembered in this browser.
 *
 * A map from a group's key (`general`, `recipe-<id>`, `archived-<id>`) to whether it is
 * open. Only a group the person touched is in it: one with no entry is open or folded by
 * the page's own rule, which moves with the conversation on screen, so recording that
 * rule's answers would freeze them. In `localStorage` like the Chat page's position;
 * every access is guarded, and anything unparseable is read as "nothing chosen".
 */
export const CHAT_GROUPS_KEY = "chat.groups.v1";

export type ChatGroups = Record<string, boolean>;

export function loadChatGroups(storage: Storage | undefined = safeStorage()): ChatGroups {
  let stored: unknown;
  try {
    stored = JSON.parse(storage?.getItem(CHAT_GROUPS_KEY) ?? "null");
  } catch {
    return {};
  }
  if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return {};
  // Entry by entry: one bad value leaves the groups around it as they were.
  const groups: ChatGroups = {};
  for (const [key, open] of Object.entries(stored)) {
    if (typeof open === "boolean") groups[key] = open;
  }
  return groups;
}

export function saveChatGroups(
  groups: ChatGroups,
  storage: Storage | undefined = safeStorage(),
): void {
  try {
    storage?.setItem(CHAT_GROUPS_KEY, JSON.stringify(groups));
  } catch {
    // A fold nobody can store is still a fold for this session.
  }
}

/** `localStorage`, or nothing — reading the property itself can throw. */
function safeStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
