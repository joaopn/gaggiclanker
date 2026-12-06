import type { LucideIcon } from "lucide-react";
import {
  Bean,
  BookOpen,
  Coffee,
  Cpu,
  Donut,
  FlaskConical,
  Layers,
  MessageSquare,
  Settings as SettingsIcon,
  SlidersHorizontal,
} from "lucide-react";
import { SETTINGS_PAGES, settingsPath } from "@/lib/settingsPages";

/** A destination: a row of its own, or a row inside a group. */
export type NavPage = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** The keyboard chord that jumps here, as tinykeys spells it. */
  shortcut?: string;
  /** Human form of `shortcut`, for the shortcut sheet and the tooltip. */
  shortcutLabel?: string;
  /** Extra path prefixes that should light this entry up (detail routes). */
  activePaths?: string[];
  /**
   * The sentence that says what the page is for. It is not drawn on the page:
   * the top bar shows it when the page's name is hovered or focused
   * (`pageTitle`), and reads it out for assistive tech.
   */
  description?: string;
};

/**
 * A disclosure row whose pages are listed under it. The row opens the list; it
 * is not a link. A group may still have a chord of its own, which goes to `to`
 * (Settings: `/settings`, which redirects to its first page).
 */
export type NavGroup = {
  /** Names the group in the stored open/closed state; never shown. */
  id: string;
  label: string;
  icon: LucideIcon;
  children: NavPage[];
  to?: string;
  shortcut?: string;
  shortcutLabel?: string;
};

export type NavItem = NavPage | NavGroup;

export function isNavGroup(item: NavItem): item is NavGroup {
  return "children" in item;
}

/**
 * The sidebar, in order. One table drives the sidebar, the mobile sheet, the
 * `g <key>` shortcuts and the shortcut sheet, so adding a page is one entry
 * here plus one `<Route>` in App.tsx.
 *
 * Six rows rather than a dozen. What you open every day — the archive, the
 * chat, the Recipes you are dialling in and the profiles the machine brews with —
 * is a row of its own. Recipes is a row rather than a page under Brew setup
 * because it is the one idea the app adds: a bean dialled in on its own
 * profile, version by version, and the place every shot is filed. What a Recipe
 * names (the bean and the hardware) and the notes it is tasted with are under
 * Brew setup; what is set up once and then mostly left alone is under
 * Settings. A page inside a group keeps its own chord, so `g b` is still one
 * step from anywhere.
 *
 * Not every route is here. Importing files is the drop zone on the shots
 * page; staging a profile is a section of the profiles page. The machine
 * itself — what it is, what the last sync did, every write this box made to
 * it — is the Device page, which the status pill in the top bar opens from
 * every page, right beside the Sync button; a sidebar row would be a second
 * door to it. A destination earns a row by being somewhere you decide to go,
 * not by existing.
 */
/**
 * The knowledge base, listed under Settings just before Prompts: its rules and
 * documents ship with the app and are tuned rarely, like the prompts. It stays
 * a page of its own at `/knowledge` rather than becoming a settings page — it
 * is a tabbed reader every review and chat citation links into — and keeps
 * its chord.
 */
const KNOWLEDGE: NavPage = {
  to: "/knowledge",
  label: "Knowledge",
  icon: BookOpen,
  shortcut: "g k",
  shortcutLabel: "g k",
};

export const NAV_LINKS: NavItem[] = [
  {
    to: "/shots",
    label: "Shots",
    icon: Coffee,
    shortcut: "g s",
    shortcutLabel: "g s",
    description:
      "Every shot in the archive. Click a row to open it in place, with your judgement and its curves.",
  },
  // Its own entry rather than a panel on a page: a conversation is a place you
  // go back to, and the "Discuss in chat" buttons on a shot and a Recipe both land
  // here with a thread already scoped.
  {
    to: "/chat",
    label: "Chat",
    icon: MessageSquare,
    shortcut: "g c",
    shortcutLabel: "g c",
    description:
      "Talk to the agent about your shots and Recipes. Conversations are grouped by Recipe, with General for the rest.",
  },
  {
    to: "/recipes",
    label: "Recipes",
    icon: Layers,
    shortcut: "g e",
    shortcutLabel: "g e",
    description: "One bean on one grinder with its own profile, dialled in one version at a time.",
  },
  // Profiles owns the staging queue as well as the mirror: a draft is the step
  // between a profile version and the machine, so it lives with the versions it
  // is made from rather than on a page of its own.
  {
    to: "/profiles",
    label: "Profiles",
    icon: SlidersHorizontal,
    shortcut: "g p",
    shortcutLabel: "g p",
    description:
      "Every profile, and whether it should be on the machine. Open one for its versions.",
  },
  {
    id: "brew-setup",
    label: "Brew setup",
    icon: FlaskConical,
    children: [
      {
        to: "/beans",
        label: "Beans",
        icon: Bean,
        shortcut: "g b",
        shortcutLabel: "g b",
        description: "Every coffee you have brewed: roaster, origin, process and roast level.",
      },
      {
        to: "/hardware",
        label: "Hardware",
        icon: Cpu,
        shortcut: "g h",
        shortcutLabel: "g h",
        description: "The machine that tells you what it is, and the grinders you turn.",
      },
      // The flavour wheel, and which of its notes the shot panel offers. Here
      // rather than under Settings: it is chosen the way a bean or a grinder is,
      // for what is being brewed, and revisited when that changes.
      {
        to: "/taste-wheel",
        label: "Taste wheel",
        icon: Donut,
        shortcut: "g w",
        shortcutLabel: "g w",
        description:
          "The SCA flavour wheel. Pick the notes the shot panel offers for taste and for aroma; every click saves.",
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    icon: SettingsIcon,
    to: "/settings",
    shortcut: "g ,",
    shortcutLabel: "g ,",
    children: SETTINGS_PAGES.flatMap((page) => {
      const entry: NavPage = { to: settingsPath(page.id), label: page.label, icon: page.icon };
      return page.id === "prompts" ? [KNOWLEDGE, entry] : [entry];
    }),
  },
];

export type NavShortcut = { to: string; label: string; shortcut: string; shortcutLabel: string };

/** Every chord in the table, in sidebar order: groups' own and their pages'. */
export function navShortcuts(items: readonly NavItem[] = NAV_LINKS): NavShortcut[] {
  const result: NavShortcut[] = [];
  const add = (entry: {
    to?: string;
    label: string;
    shortcut?: string;
    shortcutLabel?: string;
  }) => {
    if (entry.to && entry.shortcut) {
      result.push({
        to: entry.to,
        label: entry.label,
        shortcut: entry.shortcut,
        shortcutLabel: entry.shortcutLabel ?? entry.shortcut,
      });
    }
  };
  for (const item of items) {
    add(item);
    if (isNavGroup(item)) for (const child of item.children) add(child);
  }
  return result;
}

/** The landing route. Shots is the archive, so it is the front page. */
export const DEFAULT_ROUTE = "/shots";

export function isNavActive(link: Pick<NavPage, "to" | "activePaths">, pathname: string): boolean {
  const prefixes = [link.to, ...(link.activePaths ?? [])];
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** A group is where you are when one of its pages is, or its own `to` is. */
export function isGroupActive(group: NavGroup, pathname: string): boolean {
  if (group.to && isNavActive({ to: group.to }, pathname)) return true;
  return group.children.some((child) => isNavActive(child, pathname));
}

/**
 * How wide the page under the shell is allowed to get.
 *
 * Two answers, because the application holds two kinds of page. Most of them
 * are things to read — a Recipe's log, a shot's review, a settings form — and a
 * line of prose that runs the width of a wide monitor is a line nobody
 * finishes; `max-w-5xl` is the reading column those are laid out in.
 *
 * The archive is not one of those. It is a dataset with up to eleven columns,
 * and the columns it cannot show are the ones a reader turned on: a profile
 * name, a sparkline, a note. So the list takes the window, less the shell's
 * own gutters, up to a cap — far past any reading column, but still a margin
 * rather than a table that runs into the edge of a very wide screen.
 *
 * Exact paths, not prefixes: `/shots` is the list and `/shots/:id` is a shot,
 * which is a page to read like any other.
 */
const WIDE_ROUTES: readonly string[] = ["/shots"];

/** The widest the content column gets: the reading measure, or the dataset one. */
export function contentMaxWidth(pathname: string): string {
  // A trailing slash is the same route; react-router matches either.
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return WIDE_ROUTES.includes(path) ? WIDE_MAX_WIDTH : "max-w-5xl";
}

/**
 * The cap on a dataset page, as a class so the drawers a wide page opens line
 * up with the page itself rather than with the reading column.
 */
export const WIDE_MAX_WIDTH = "max-w-[112rem]";

/**
 * The Device page has no sidebar row (the status pill in the top bar is its
 * door), but it is named in the top bar like every other page.
 */
const DEVICE_PAGE: Pick<NavPage, "to" | "label" | "description"> = {
  to: "/device",
  label: "Device",
  description: "The machine this archive follows.",
};

/** Pages with a detail route under them that keeps its own header: `/shots/:id`. */
const DETAIL_ROUTES: readonly string[] = ["/shots", "/recipes"];

/** What the top bar shows for a page. */
export type PageTitle = {
  title: string;
  /** What the page is for; the top bar shows it on hover and focus. */
  description?: string;
  /**
   * Whether the top bar's title is the page's `<h1>`. False where the page draws its own
   * header (a shot, a Recipe, every Settings page and Knowledge).
   */
  heading: boolean;
};

/**
 * The name the top bar shows for a route, read from the sidebar table so there
 * is one list of labels. Null for a route with no page of its own (a redirect,
 * an unknown path): the bar shows nothing.
 */
export function pageTitle(pathname: string): PageTitle | null {
  // A trailing slash is the same route; react-router matches either.
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const named = (page: Pick<NavPage, "label" | "description">): PageTitle => ({
    title: page.label,
    description: page.description,
    heading: true,
  });
  if (path === DEVICE_PAGE.to) return named(DEVICE_PAGE);
  for (const item of NAV_LINKS) {
    if (isNavGroup(item)) {
      const child = item.children.find((page) => page.to === path);
      // Settings and Knowledge keep their own header, so the bar only names the group.
      if (child)
        return item.id === "settings" ? { title: item.label, heading: false } : named(child);
      continue;
    }
    if (item.to === path) return named(item);
    if (DETAIL_ROUTES.includes(item.to) && path.startsWith(`${item.to}/`)) {
      return { title: item.label, heading: false };
    }
  }
  return null;
}
