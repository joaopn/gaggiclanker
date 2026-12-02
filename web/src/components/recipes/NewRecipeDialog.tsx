import { MessageSquare } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type {
  Drink,
  ProfileVersionSummary,
  RecipeCreate,
  RecipeDesignCreate,
  TakenProfileChoice,
} from "@/api/types";
import { DuplicateProfileDialog } from "@/components/drafts/DuplicateProfileDialog";
import { drinkColours } from "@/components/recipes/DrinkBadge";
import { StartingPointStep } from "@/components/recipes/StartingPointStep";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useProfileVersion, useProfileVersions } from "@/hooks/useArchive";
import { useBeans, useGrinders, useVocabulary } from "@/hooks/useCatalog";
import { useSendChatMessage } from "@/hooks/useChat";
import { useCreateRecipe, useProfileChoices, useStartDesign } from "@/hooks/useRecipes";
import { DEFAULT_DRINK, DRINK_NOTES_MAX, drinkLabel } from "@/lib/drinks";
import { attempt } from "@/lib/mutations";
import { beanLabel, beanScaleLabels } from "@/lib/recipes";
import { cn } from "@/lib/utils";

/**
 * Starting a Recipe in one compact window.
 *
 * **The top is shared by all three ways of starting.** Which bean, through which
 * grinder, what it will be called and which drink are the same questions whether the
 * Recipe is worked out in a conversation, taken from a suggestion or written by hand,
 * so they are asked once, above the choice, and every path reads the same draft. The
 * usual espresso grind sits there too (under Optional, folded): the suggestion and the
 * conversation both turn it into a number on the person's dial, and neither needs it
 * to start.
 *
 * **The name is a line, not a field.** It reads "Will be called <name>" and shows what
 * will be sent: "<bean> (<grinder>)" once both are picked (the server's own default, so
 * every path names a Recipe the same way), following later picks until somebody types
 * in it, and the bean alone when there is no grinder. Rename turns the line into the
 * field; a typed name is never replaced.
 *
 * **Three ways to start, one open at a time.** Conversation (work out version 1 with
 * the agent), Suggestions (three first versions from the archive) and Manual (pick the
 * profile and the numbers). Each choice is a disclosure over an always-rendered region;
 * only the open part's contents are mounted, so a closed Suggestions runs no query and
 * cannot start a paid call. Everything typed lives in the one `draft`, so it survives
 * swapping parts, and the grind, dose and yield are one set of values that the
 * conversation keeps as decided and the manual path records. The suggestion run that was
 * asked for is held here, not in the part, so folding and reopening shows the options
 * again instead of an empty part and a second paid call.
 *
 * **Only Manual is a `<form>`.** Enter in the shared fields, or in another part, must
 * never start a Recipe by hand. The intent is asked for there only: version 1 is a
 * baseline, not a change to anything, and the conversation's own question is its goal.
 */

const FIELD = cn(
  "h-8 w-full rounded-md border border-input bg-background px-2 text-sm",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
);

type Draft = {
  name: string;
  beanId: string;
  grinderId: string;
  profileVersionId: string;
  grindSetting: string;
  doseG: string;
  targetYieldG: string;
  intent: string;
  /** The drink the Recipe is for, one of the server's values. Required, Espresso to begin with. */
  drink: Drink;
  /** How the drink is made around the shot, in the person's words; may be empty. */
  drinkNotes: string;
  /**
   * The name the dialog filled in by itself, or "" when it has not. While the
   * name field still holds exactly this, nobody has typed in it, so a new bean
   * or grinder may rename it; anything else in the field is the person's.
   */
  autoName: string;
  /**
   * What they normally grind espresso at. Never sent to `POST /api/recipes` — it
   * is an input to the suggestion and the design, not a fact about the Recipe —
   * which is why `toCreateBody` ignores it.
   */
  usualGrind: string;
  /** "What do you want from it?": the design's brief, and its first message. */
  goal: string;
  /**
   * Which recipe numbers a profile filled, and with what. Kept on the draft
   * rather than in a state of its own so a profile pick reads and writes both
   * in one functional update, never a stale half of either. Not sent either.
   */
  filled: AutoFilled;
};

const EMPTY: Draft = {
  name: "",
  beanId: "",
  grinderId: "",
  profileVersionId: "",
  grindSetting: "",
  doseG: "",
  targetYieldG: "",
  intent: "",
  drink: DEFAULT_DRINK,
  drinkNotes: "",
  autoName: "",
  usualGrind: "",
  goal: "",
  filled: { targetYieldG: null },
};

/** How long the design's goal may be, as the route caps it. */
export const GOAL_MAX = 2000;

/**
 * The first message of a design conversation when no goal was typed.
 *
 * Fixed, so the agent starts by asking: its opening context already holds the
 * bean, the grinder, the fork source and this bean's other Recipes, and a person
 * who had nothing particular to say should not have to invent a sentence.
 */
export const DESIGN_OPENER = "Help me design this Recipe.";

/**
 * The name the dialog fills in: "<bean> (<grinder>)".
 *
 * The server's rule (`recipe_name`), so a Recipe started from the form, the design
 * or a suggestion is called the same thing: the grinder is what tells two Recipes
 * of one bean apart. Null until both are picked.
 */
export function designName(
  beanName: string | undefined,
  grinderName: string | undefined,
): string | null {
  const bean = beanName?.trim();
  const grinder = grinderName?.trim();
  if (!bean || !grinder) return null;
  return `${bean} (${grinder})`.slice(0, 200);
}

/**
 * The name field after a bean or grinder pick: filled in while nobody has typed in it.
 *
 * Empty, or still holding what the dialog put there, it takes "<bean>
 * (<grinder>)" — and goes back to empty when one of the two is unpicked, since
 * the old name would then be about kit the Recipe no longer has. A name the
 * person typed is never touched. Pure and exported so the rule is testable
 * without a dialog.
 */
export function followName(
  draft: Pick<Draft, "name" | "autoName">,
  beanName: string | undefined,
  grinderName: string | undefined,
): Pick<Draft, "name" | "autoName"> {
  if (draft.name !== "" && draft.name !== draft.autoName) return draft;
  const name = designName(beanName, grinderName) ?? "";
  return { name, autoName: name };
}

/**
 * `POST /api/recipes/design`, from the same draft the form holds.
 *
 * The name as the field holds it; emptied by hand, it is left to the server,
 * which gives the same "<bean> (<grinder>)". The profile picker is read
 * as the one to fork from. The grind, dose and yield go when they are filled
 * in, as the person's own numbers for the agent to keep; empty, they are what
 * the conversation works out. The intent is not sent: the design asks for the
 * goal instead.
 */
export function toDesignBody(draft: Draft): RecipeDesignCreate {
  return {
    bean_id: Number(draft.beanId),
    grinder_id: Number(draft.grinderId),
    name: draft.name.trim() || null,
    fork_profile_version_id: draft.profileVersionId ? Number(draft.profileVersionId) : null,
    usual_grind: draft.usualGrind.trim(),
    goal: draft.goal.trim(),
    grind_setting: draft.grindSetting.trim(),
    dose_g: toNumber(draft.doseG),
    target_yield_g: toNumber(draft.targetYieldG),
    drink: draft.drink,
    drink_notes: draft.drinkNotes.trim(),
  };
}

function toNumber(value: string): number | null {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function toCreateBody(draft: Draft): RecipeCreate {
  return {
    name: draft.name.trim(),
    bean_id: Number(draft.beanId),
    grinder_id: draft.grinderId ? Number(draft.grinderId) : null,
    version: {
      profile_version_id: draft.profileVersionId ? Number(draft.profileVersionId) : null,
      grind_setting: draft.grindSetting.trim() || null,
      grind_value: toNumber(draft.grindSetting),
      dose_g: toNumber(draft.doseG),
      target_yield_g: toNumber(draft.targetYieldG),
      intent: draft.intent,
      drink: draft.drink,
      drink_notes: draft.drinkNotes.trim(),
      // The starting point is not an experiment against anything, so it
      // states no prediction; one is added from the Recipe page when it is.
      prediction: "",
      origin: "manual",
      origin_analysis_id: null,
    },
  };
}

/** A taken profile's option value: kept apart from the version ids a Recipe may start on. */
function takenValue(choice: TakenProfileChoice): string {
  return `taken:${choice.profile_version_id}`;
}

/** The recipe fields a profile can fill, and what each was last filled with, by which profile.
 *
 * One field, and it used to be two: a profile also states a brew temperature,
 * but there is nowhere on a Recipe to put it any more — the machine brews at the
 * profile's, so it is shown rather than copied.
 */
type RecipeKey = "targetYieldG";
export type AutoFilled = Record<RecipeKey, { value: string; from: string } | null>;

/**
 * Fill the recipe from a picked profile version, never over a person's value.
 *
 * A field takes the profile's number when it is empty or still holds exactly
 * what the previous profile put there; anything else was typed and is left
 * alone. `filled` remembers the value each field was given, so switching from
 * one profile to another replaces the first profile's numbers rather than
 * treating them as typed. A profile that does not state a number leaves that
 * field, and the memory of who filled it, untouched. Picking no profile
 * (`version` undefined) changes nothing: clearing the match is not a statement
 * about the recipe.
 *
 * Pure and exported so the rule is testable without a dialog.
 */
export function fillFromProfile(
  draft: Pick<Draft, RecipeKey>,
  filled: AutoFilled,
  version: Pick<ProfileVersionSummary, "profile_name" | "target_yield_g"> | undefined,
): { values: Pick<Draft, RecipeKey>; filled: AutoFilled } {
  const values = { targetYieldG: draft.targetYieldG };
  const next = { ...filled };
  if (!version) return { values, filled: next };
  const offered: Record<RecipeKey, number | null | undefined> = {
    targetYieldG: version.target_yield_g,
  };
  for (const key of ["targetYieldG"] as const) {
    const number = offered[key];
    if (number === null || number === undefined) continue;
    const current = values[key];
    if (current === "" || current === filled[key]?.value) {
      values[key] = String(number);
      next[key] = { value: values[key], from: version.profile_name };
    } else {
      // Typed by hand: it is the person's now, whatever filled it before.
      next[key] = null;
    }
  }
  return { values, filled: next };
}

/**
 * The brew temperature, where the Temperature field used to be.
 *
 * Read-only on purpose, and rendered in the recipe grid rather than tucked into
 * a footnote: the machine heats to what the profile says, so the number belongs
 * beside the dose and the yield — it just is not one of the things this form
 * sets. A version that names no profile has no temperature to show, which is a
 * fact about the recipe rather than a gap in the form.
 *
 * Shared by both forms that record a recipe, like `fillFromProfile` beside it,
 * so the two cannot drift into saying different things about the same number.
 */
export function ProfileTemperature({ version }: { version: ProfileVersionSummary | undefined }) {
  // A `fieldset` and its `legend`, which is how a group of form content carries
  // a name without a control to hang a `<label>` on: the value is read out as
  // "Temperature, 93 °C" rather than as a bare number, and "—" on its own says
  // nothing at all to somebody who cannot see the column it sits in.
  return (
    <fieldset data-testid="profile-temperature">
      <legend className="mb-1 block text-muted-foreground text-xs">Temperature (°C)</legend>
      <p className="flex h-8 items-center text-sm tabular-nums">
        {version?.temperature_c ? `${version.temperature_c} °C` : "—"}
      </p>
    </fieldset>
  );
}

/** The one line under the recipe numbers about the temperature, given the picked profile. */
export function temperatureLine(version: ProfileVersionSummary | undefined): string {
  if (!version) return "The temperature is the profile's.";
  if (!version.temperature_c) {
    return `${version.profile_name} states no brew temperature, so none is recorded.`;
  }
  return `Brews at ${version.temperature_c} °C: the temperature is the profile's.`;
}

/** Which way of starting is open below the choice, if any. */
type Part = "design" | "suggest" | "manual";

export function NewRecipeDialog({
  open,
  onOpenChange,
  onCreated,
  initialBeanId,
  onDraftCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (recipeId: number) => void;
  /**
   * Pre-select a bag. The Beans page's "Start a Recipe from this bean" shortcut
   * passes it, so the person who has just typed a bag in does not have to find
   * it again in a picker.
   */
  initialBeanId?: number;
  /** Where to send the person when an accepted option left a draft to approve. */
  onDraftCreated?: (draftId: number) => void;
}) {
  const beans = useBeans();
  const grinders = useGrinders();
  const vocab = useVocabulary();
  // The server says what a Recipe may start on; the versions only say what a picked one brews, so
  // a profile older than the newest of them fills nothing.
  const choices = useProfileChoices();
  const versions = useProfileVersions({ limit: 200 });
  const create = useCreateRecipe();
  const design = useStartDesign();
  const send = useSendChatMessage();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [part, setPart] = useState<Part | null>(null);
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [intentOpen, setIntentOpen] = useState(false);
  // A profile that has a Recipe, picked to duplicate: Duplicate Profile opens on its active version
  // once that version's document is read. The draft's own pick is left as it was until the
  // duplicate is saved, so Cancel leaves the picker where it was.
  const [duplicating, setDuplicating] = useState<TakenProfileChoice | null>(null);
  const duplicateSource = useProfileVersion(duplicating?.profile_version_id);
  // The duplicate just saved, waiting for the profile versions to list it so the recipe fills
  // from it as from any pick (the save awaits that refresh, so this is one render at most).
  const [savedPick, setSavedPick] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `pickProfile` reads the versions this render has; the effect runs when they or the saved pick change.
  useEffect(() => {
    if (savedPick === null) return;
    if (!versions.data?.items.some((item) => String(item.id) === savedPick)) return;
    pickProfile(savedPick);
    setSavedPick(null);
  }, [savedPick, versions.data]);
  // The starting-point run this dialog is following, if any. Held here rather
  // than inside the suggestion part so folding it and opening it again
  // shows the options again instead of an empty part and a second paid call.
  const [runId, setRunId] = useState<number | undefined>(undefined);

  // A bag handed in by the Beans page shortcut. An effect rather than a
  // `useState` initialiser, because the dialog is mounted once and re-opened
  // many times — an initialiser would take the first bean it ever saw. Through
  // `withPick`, so a grinder already picked names the Recipe as a bean pick does.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `withPick` only looks the names up; the effect is about the handed-in bean, and a list that loads later must not re-run it.
  useEffect(() => {
    if (!open) return;
    setDraft((current) =>
      initialBeanId === undefined || current.beanId
        ? current
        : withPick(current, "beanId", String(initialBeanId)),
    );
  }, [open, initialBeanId]);
  const ids = {
    name: useId(),
    bean: useId(),
    grinder: useId(),
    profile: useId(),
    grind: useId(),
    dose: useId(),
    yield: useId(),
    intent: useId(),
    notes: useId(),
    usual: useId(),
    goal: useId(),
    optionalRegion: useId(),
    designRegion: useId(),
    suggestRegion: useId(),
    manualRegion: useId(),
  };

  // Focus follows the control that replaced the one clicked, which would otherwise take focus
  // with it. A callback ref that never changes runs only when the element mounts, so a part
  // that is folded and opened again does not steal focus.
  const focusName = useCallback((element: HTMLInputElement | null) => element?.focus(), []);
  const focusIntentOnMount = useRef(false);
  const focusIntent = useCallback((element: HTMLInputElement | null) => {
    if (element && focusIntentOnMount.current) {
      focusIntentOnMount.current = false;
      element.focus();
    }
  }, []);
  const renameButton = useRef<HTMLButtonElement>(null);
  const focusRenameAgain = useRef(false);
  useEffect(() => {
    if (renaming || !focusRenameAgain.current) return;
    focusRenameAgain.current = false;
    renameButton.current?.focus();
  }, [renaming]);
  // An opened part may sit below the fold of a small window; bring it into view. Absent in jsdom.
  const partsEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (part) partsEnd.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [part]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  /** A bean or grinder pick, and the name that follows it while nobody has typed one. */
  function withPick(current: Draft, key: "beanId" | "grinderId", value: string): Draft {
    const next = { ...current, [key]: value };
    const bean = beans.data?.items.find((item) => String(item.id) === next.beanId);
    const grinder = grinders.data?.items.find((item) => String(item.id) === next.grinderId);
    return { ...next, ...followName(next, bean?.name, grinder?.name) };
  }

  function pick(key: "beanId" | "grinderId", value: string) {
    setDraft((current) => withPick(current, key, value));
  }

  function pickProfile(versionId: string) {
    const version = versions.data?.items.find((item) => String(item.id) === versionId);
    setDraft((current) => {
      const result = fillFromProfile(current, current.filled, version);
      return { ...current, ...result.values, filled: result.filled, profileVersionId: versionId };
    });
  }

  function reset() {
    setDraft(EMPTY);
    setPart(null);
    setOptionalOpen(false);
    setRenaming(false);
    setIntentOpen(false);
    setRunId(undefined);
    setDuplicating(null);
    setSavedPick(null);
  }

  async function startDesign() {
    if (!draft.beanId || !draft.grinderId || design.isPending || send.isPending) return;
    const created = await attempt(() => design.mutateAsync(toDesignBody(draft)));
    // Refused — a stale bean, grinder or profile id is the usual cause — and
    // the dialog keeps the draft, exactly as the form's own submit does.
    if (!created) return;
    // Through the chat's own send path, so the Chat page finds a run already
    // going when it loads and follows it. A send that fails still goes on:
    // the Recipe and its conversation exist, and the composer is right there.
    await attempt(() =>
      send.mutateAsync({
        threadId: created.thread_id,
        message: draft.goal.trim() || DESIGN_OPENER,
      }),
    );
    reset();
    onOpenChange(false);
    navigate(`/chat?thread=${created.thread_id}`);
  }

  function togglePart(next: Part) {
    setPart((current) => (current === next ? null : next));
  }

  const chosenBean = beans.data?.items.find((bean) => String(bean.id) === draft.beanId);
  const chosenGrinder = grinders.data?.items.find(
    (grinder) => String(grinder.id) === draft.grinderId,
  );
  // What the form sends when the field was emptied by hand: the server's own
  // rule, which is the bean alone for pre-ground coffee with no grinder.
  const name =
    draft.name.trim() ||
    designName(chosenBean?.name, chosenGrinder?.name) ||
    chosenBean?.name.trim() ||
    "";

  const fromProfile = recipeHint(draft, draft.filled);
  const chosenProfile = versions.data?.items.find(
    (item) => String(item.id) === draft.profileVersionId,
  );
  // Until the vocabulary arrives the line holds the one drink it was handed, so it never shows
  // no badge at all or a picked drink with nothing to press.
  const drinks = vocab.data?.drinks ?? [{ value: draft.drink, label: "", covers: "" }];
  const filledOptional = [
    draft.drinkNotes.trim(),
    draft.usualGrind.trim() ? `usual grind ${draft.usualGrind.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  /** The profile picker both the conversation (as the one to fork) and Manual show. */
  function profilePicker(label: string, firstOption: string) {
    return (
      <Labelled id={ids.profile} label={label}>
        <select
          id={ids.profile}
          className={FIELD}
          value={draft.profileVersionId}
          onChange={(event) => {
            const value = event.target.value;
            const taken = (choices.data?.taken ?? []).find(
              (choice) => takenValue(choice) === value,
            );
            if (taken) setDuplicating(taken);
            else pickProfile(value);
          }}
        >
          <option value="">{firstOption}</option>
          {(choices.data?.items ?? []).map((choice) => (
            <option key={choice.profile_version_id} value={String(choice.profile_version_id)}>
              {choice.label}
            </option>
          ))}
          {(choices.data?.taken ?? []).length > 0 ? (
            <optgroup label="Has a Recipe: picking one duplicates it" data-testid="taken-profiles">
              {(choices.data?.taken ?? []).map((choice) => (
                <option key={takenValue(choice)} value={takenValue(choice)}>
                  {choice.label} ({choice.recipe_name})
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </Labelled>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        data-testid="new-recipe-dialog"
      >
        <DialogHeader>
          <DialogTitle>Start a Recipe</DialogTitle>
          <DialogDescription className="sr-only">
            Pick a bean and a grinder, then choose how to start the Recipe.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3" data-testid="new-recipe-top">
          <div className="grid gap-3 sm:grid-cols-2">
            <Labelled id={ids.bean} label="Bean">
              <select
                id={ids.bean}
                className={FIELD}
                value={draft.beanId}
                onChange={(event) => pick("beanId", event.target.value)}
              >
                <option value="">Pick a bean</option>
                {(beans.data?.items ?? []).map((bean) => (
                  <option key={bean.id} value={String(bean.id)}>
                    {beanLabel(bean)}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled id={ids.grinder} label="Grinder">
              <select
                id={ids.grinder}
                className={FIELD}
                value={draft.grinderId}
                onChange={(event) => pick("grinderId", event.target.value)}
              >
                <option value="">Not recorded</option>
                {(grinders.data?.items ?? []).map((grinder) => (
                  <option key={grinder.id} value={String(grinder.id)}>
                    {grinder.name}
                  </option>
                ))}
              </select>
            </Labelled>
          </div>
          {chosenBean ? (
            <p className="text-muted-foreground text-xs" data-testid="new-recipe-bean-facts">
              {[
                chosenBean.roast_level,
                chosenBean.process,
                chosenBean.origin,
                ...beanScaleLabels(chosenBean),
              ]
                .filter(Boolean)
                .join(" · ") || "Nothing recorded about this coffee yet."}
            </p>
          ) : (
            <p className="text-muted-foreground text-xs">
              No coffee here yet? Add one on the Beans page first — the roast level and process are
              what the chat reasons from.
            </p>
          )}

          {renaming ? (
            <div className="flex gap-2" data-testid="new-recipe-name-edit">
              <input
                ref={focusName}
                id={ids.name}
                aria-label="Name"
                className={FIELD}
                maxLength={200}
                value={draft.name}
                placeholder="Autofilled when bean and grinder are selected"
                onChange={(event) => set("name", event.target.value)}
                onKeyDown={(event) => {
                  // Enter finishes the rename; it never submits anything.
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  focusRenameAgain.current = true;
                  setRenaming(false);
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  focusRenameAgain.current = true;
                  setRenaming(false);
                }}
              >
                Done
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2" data-testid="new-recipe-name-line">
              <span className="text-sm">
                {name ? (
                  <>
                    Will be called <b className="[overflow-wrap:anywhere]">{name}</b>
                  </>
                ) : (
                  <span className="text-muted-foreground">
                    Named after the bean and grinder once you pick them.
                  </span>
                )}
              </span>
              <Button
                ref={renameButton}
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => setRenaming(true)}
              >
                Rename
              </Button>
            </div>
          )}

          <fieldset className="min-w-0" data-testid="drink-badges">
            <legend className="sr-only">Drink</legend>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-muted-foreground text-xs" aria-hidden="true">
                Drink
              </span>
              {drinks.map((option) => {
                const picked = draft.drink === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={picked}
                    title={option.covers}
                    data-drink={option.value}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      picked
                        ? "font-semibold"
                        : "border-input bg-transparent text-muted-foreground hover:border-foreground hover:text-foreground",
                    )}
                    style={picked ? drinkColours(option.value) : undefined}
                    onClick={() => set("drink", option.value as Drink)}
                  >
                    {drinkLabel(vocab.data?.drinks, option.value)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <button
              type="button"
              className="text-left text-sm [overflow-wrap:anywhere]"
              aria-expanded={optionalOpen}
              aria-controls={ids.optionalRegion}
              data-testid="optional-toggle"
              onClick={() => setOptionalOpen((current) => !current)}
            >
              <span aria-hidden="true">{optionalOpen ? "▾" : "▸"}</span> Optional: drink notes, your
              usual espresso grind
              {!optionalOpen && filledOptional ? (
                <span className="text-muted-foreground"> · {filledOptional}</span>
              ) : null}
            </button>
            {/* Always in the document so `aria-controls` resolves; `hidden` wins over the grid
                class because Tailwind's preflight makes `[hidden]` `display: none !important`. */}
            <div
              id={ids.optionalRegion}
              className="mt-2 grid gap-3 sm:grid-cols-2"
              hidden={!optionalOpen}
              data-testid="optional-region"
            >
              <Labelled id={ids.notes} label="Drink notes">
                <input
                  id={ids.notes}
                  className={FIELD}
                  maxLength={DRINK_NOTES_MAX}
                  value={draft.drinkNotes}
                  placeholder="oat milk (Oatly Barista), ~150 ml; 1 pump vanilla"
                  onChange={(event) => set("drinkNotes", event.target.value)}
                />
              </Labelled>
              <Labelled
                id={ids.usual}
                label={`Usual espresso grind${chosenGrinder ? ` on the ${chosenGrinder.name}` : ""}`}
              >
                <input
                  id={ids.usual}
                  className={FIELD}
                  value={draft.usualGrind}
                  placeholder="22"
                  onChange={(event) => set("usualGrind", event.target.value)}
                />
              </Labelled>
              <p className="text-muted-foreground text-xs sm:col-span-2">
                The usual grind lets the AI give a number on your dial instead of "a little finer".
              </p>
            </div>
          </div>
        </div>

        <fieldset className="min-w-0 space-y-2 border-t pt-3" data-testid="new-recipe-choices">
          <legend className="float-left mb-2 w-full font-medium text-sm">
            How do you want to start?
          </legend>
          <div className="grid clear-both gap-2 sm:grid-cols-3">
            <PartChoice
              open={part === "design"}
              regionId={ids.designRegion}
              testId="part-design"
              ai
              title="Conversation"
              text="Work out version 1 with the agent. Nothing exists until you accept its card."
              onClick={() => togglePart("design")}
            />
            <PartChoice
              open={part === "suggest"}
              regionId={ids.suggestRegion}
              testId="part-suggest"
              ai
              title="Suggestions"
              text="Three first versions from your archive. Take one and the Recipe exists."
              onClick={() => togglePart("suggest")}
            />
            <PartChoice
              open={part === "manual"}
              regionId={ids.manualRegion}
              testId="part-manual"
              ai={false}
              title="Manual"
              text="You pick the profile and the numbers."
              onClick={() => togglePart("manual")}
            />
          </div>

          <div ref={partsEnd}>
            {/* Each region is always in the document so `aria-controls` names an element that
                exists; only the open part's contents mount, so a closed Suggestions runs no
                query and cannot start a paid call. */}
            <div
              id={ids.designRegion}
              className="mt-2"
              hidden={part !== "design"}
              data-testid="design-region"
            >
              {part === "design" ? (
                <DesignWithAgent
                  ids={ids}
                  grinderChosen={Boolean(draft.grinderId)}
                  beanChosen={Boolean(draft.beanId)}
                  picker={profilePicker("Fork from (optional)", NO_FORK)}
                  draft={draft}
                  set={set}
                  pending={design.isPending || send.isPending}
                  onStart={() => void startDesign()}
                />
              ) : null}
            </div>
            <div
              id={ids.suggestRegion}
              className="mt-2"
              hidden={part !== "suggest"}
              data-testid="suggest-region"
            >
              {part === "suggest" ? (
                <StartingPointStep
                  beanId={draft.beanId ? Number(draft.beanId) : undefined}
                  grinderId={draft.grinderId ? Number(draft.grinderId) : null}
                  usualGrind={draft.usualGrind}
                  doseHint={draft.doseG}
                  drink={draft.drink}
                  drinkNotes={draft.drinkNotes}
                  runId={runId}
                  onRunStarted={setRunId}
                  onAccepted={(choice) => {
                    // Accepting created the Recipe already — this dialog's job is over.
                    reset();
                    onOpenChange(false);
                    // One destination, not two. Both callbacks navigate, and a draft
                    // waiting for approval is the more urgent of the two places to be:
                    // the Recipe is fine to look at later, the profile is not on the
                    // machine until somebody approves it.
                    if (choice.draftId !== null && onDraftCreated) {
                      onDraftCreated(choice.draftId);
                      return;
                    }
                    onCreated?.(choice.recipeId);
                  }}
                />
              ) : null}
            </div>
            <div
              id={ids.manualRegion}
              className="mt-2"
              hidden={part !== "manual"}
              data-testid="manual-region"
            >
              {part === "manual" ? (
                <form
                  className="space-y-3 rounded-lg border p-3"
                  data-testid="new-recipe-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (!draft.beanId || !draft.profileVersionId || create.isPending) return;
                    const row = await attempt(() =>
                      create.mutateAsync(toCreateBody({ ...draft, name })),
                    );
                    // The dialog stays open and keeps the draft when the server refuses
                    // — a stale bean id in the picker is the usual cause, and retyping
                    // the whole form to fix it would be absurd.
                    if (!row) return;
                    reset();
                    onOpenChange(false);
                    onCreated?.(row.id);
                  }}
                >
                  {profilePicker("Profile", "Pick a profile")}
                  <p
                    className="text-muted-foreground text-xs"
                    data-testid="new-recipe-profile-help"
                  >
                    A profile has one Recipe, and shots pulled with it join that Recipe on their
                    own. Picking a profile that already has a Recipe duplicates it under a new name.
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Labelled id={ids.grind} label="Grind">
                      <input
                        id={ids.grind}
                        className={FIELD}
                        value={draft.grindSetting}
                        placeholder="22"
                        onChange={(event) => set("grindSetting", event.target.value)}
                      />
                    </Labelled>
                    <Labelled id={ids.dose} label="Dose (g)">
                      <input
                        id={ids.dose}
                        className={FIELD}
                        inputMode="decimal"
                        value={draft.doseG}
                        onChange={(event) => set("doseG", event.target.value)}
                      />
                    </Labelled>
                    <Labelled id={ids.yield} label="Target yield (g)">
                      <input
                        id={ids.yield}
                        className={FIELD}
                        inputMode="decimal"
                        value={draft.targetYieldG}
                        onChange={(event) => set("targetYieldG", event.target.value)}
                      />
                    </Labelled>
                    <ProfileTemperature version={chosenProfile} />
                  </div>
                  <p
                    className="text-muted-foreground text-xs"
                    data-testid="temperature-from-profile"
                  >
                    {temperatureLine(chosenProfile)}
                  </p>
                  {fromProfile ? (
                    <p className="text-muted-foreground text-xs" data-testid="recipe-from-profile">
                      {fromProfile} Change it and it stays yours.
                    </p>
                  ) : null}
                  {intentOpen ? (
                    <Labelled id={ids.intent} label="What are you trying? (optional)">
                      <input
                        ref={focusIntent}
                        id={ids.intent}
                        className={FIELD}
                        value={draft.intent}
                        placeholder="starting point from the roaster's card"
                        onChange={(event) => set("intent", event.target.value)}
                      />
                    </Labelled>
                  ) : (
                    <p>
                      <button
                        type="button"
                        className="text-primary text-xs underline"
                        data-testid="add-intent"
                        onClick={() => {
                          focusIntentOnMount.current = true;
                          setIntentOpen(true);
                        }}
                      >
                        ＋ Add what you're trying (optional)
                      </button>
                    </p>
                  )}
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={create.isPending || !draft.beanId || !draft.profileVersionId}
                    >
                      {create.isPending ? "Starting…" : "Start the Recipe"}
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>
          </div>
        </fieldset>

        {duplicating && duplicateSource.isError ? (
          <p className="text-destructive text-xs" role="alert" data-testid="duplicate-source-error">
            {duplicating.label} could not be read. Pick it again to retry.
          </p>
        ) : null}
        {duplicating && duplicateSource.data ? (
          <DuplicateProfileDialog
            open
            onOpenChange={(next) => {
              if (!next) setDuplicating(null);
            }}
            baseVersionId={duplicating.profile_version_id}
            label={duplicating.label}
            document={duplicateSource.data.profile as Record<string, unknown>}
            onSaved={(row) => {
              const id = String(row.current_version_id);
              setDraft((current) => ({ ...current, profileVersionId: id }));
              setSavedPick(id);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** What the fork picker's empty choice says: the agent has nothing to start from. */
const NO_FORK = "No profile: the agent writes a new one from scratch";

/**
 * One of the three ways to start, as a disclosure.
 *
 * The "AI" badge sits at the top of the two that call a model, and a spacer of the same height
 * keeps the three titles on one line where they sit side by side.
 */
function PartChoice({
  open,
  regionId,
  testId,
  ai,
  title,
  text,
  onClick,
}: {
  open: boolean;
  regionId: string;
  testId: string;
  ai: boolean;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={regionId}
      data-testid={testId}
      className={cn(
        "relative grid content-start gap-1 rounded-lg border bg-background p-2.5 text-left hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        open ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border",
      )}
      onClick={onClick}
    >
      {ai ? (
        <span className="w-fit rounded-full bg-primary px-1.5 py-[3px] font-bold text-[10px] text-primary-foreground uppercase leading-none tracking-wider">
          AI
        </span>
      ) : (
        <span className="hidden h-4 sm:block" aria-hidden="true" />
      )}
      <span className="pr-4 font-semibold text-sm">{title}</span>
      <span className="absolute top-2.5 right-3 text-muted-foreground" aria-hidden="true">
        {open ? "▾" : "▸"}
      </span>
      <span className="text-muted-foreground text-xs">{text}</span>
    </button>
  );
}

/**
 * The conversation part: design it with the agent.
 *
 * Opens the Recipe's own conversation, where version 1 is worked out. It reads the shared top
 * (name, bean, grinder, drink, usual grind) and adds what only it asks: the profile to fork, the
 * numbers already decided and what the person wants from the coffee. The grind, dose and yield are
 * the draft's own, the same values Manual records, so what is typed in one shows in the other.
 *
 * **The grinder is required here** and nowhere else in the dialog. A grind is only ever a number on
 * one grinder's dial, and the design is where the number gets worked out; pre-ground coffee has
 * Manual and Suggestions, and the part says so rather than leaving a disabled button to explain
 * itself.
 */
function DesignWithAgent({
  ids,
  beanChosen,
  grinderChosen,
  picker,
  draft,
  set,
  pending,
  onStart,
}: {
  ids: { grind: string; dose: string; yield: string; goal: string };
  beanChosen: boolean;
  grinderChosen: boolean;
  /** The profile picker, read here as the one to fork from. */
  picker: React.ReactNode;
  draft: Draft;
  set: <K extends keyof Draft>(key: K, value: Draft[K]) => void;
  pending: boolean;
  onStart: () => void;
}) {
  return (
    <div className="space-y-3 rounded-lg border p-3" data-testid="design-step">
      <p className="text-muted-foreground text-xs">
        Opens this Recipe's own conversation, where the agent works out version 1 with you: it reads
        your other Recipes on this bean, similar Recipes on this grinder and the profile you fork,
        if any, asks what it needs, and proposes a profile of its own with the grind, dose and yield
        as one card. Nothing exists until you accept it.
      </p>
      <div data-testid="design-fork">{picker}</div>
      <fieldset className="min-w-0">
        <legend className="mb-1 block text-muted-foreground text-xs">
          Already decided? (optional: the agent keeps these instead of working them out)
        </legend>
        <div className="grid grid-cols-3 gap-3">
          <Labelled id={ids.grind} label="Grind">
            <input
              id={ids.grind}
              className={FIELD}
              value={draft.grindSetting}
              placeholder="22"
              onChange={(event) => set("grindSetting", event.target.value)}
            />
          </Labelled>
          <Labelled id={ids.dose} label="Dose (g)">
            <input
              id={ids.dose}
              className={FIELD}
              inputMode="decimal"
              value={draft.doseG}
              onChange={(event) => set("doseG", event.target.value)}
            />
          </Labelled>
          <Labelled id={ids.yield} label="Target yield (g)">
            <input
              id={ids.yield}
              className={FIELD}
              inputMode="decimal"
              value={draft.targetYieldG}
              onChange={(event) => set("targetYieldG", event.target.value)}
            />
          </Labelled>
        </div>
      </fieldset>
      <div>
        <label htmlFor={ids.goal} className="mb-1 block text-muted-foreground text-xs">
          What do you want from it? (optional)
        </label>
        <textarea
          id={ids.goal}
          rows={3}
          maxLength={GOAL_MAX}
          className={cn(FIELD, "h-auto py-1.5")}
          value={draft.goal}
          placeholder="more body than my other Recipe of this bean, and try a bloom"
          onChange={(event) => set("goal", event.target.value)}
        />
        <p className="mt-1 text-muted-foreground text-xs">
          Sent as your first message. Left empty, the conversation opens with "{DESIGN_OPENER}" and
          the agent starts by asking.
        </p>
      </div>
      {grinderChosen ? null : (
        <p className="text-muted-foreground text-xs" data-testid="design-needs-grinder">
          Pick a grinder above to design with the agent: a grind is only a number on one grinder's
          dial. For pre-ground coffee, use Manual or Suggestions.
        </p>
      )}
      <Button
        type="button"
        size="sm"
        className="w-full gap-1.5"
        data-testid="start-designing"
        disabled={!beanChosen || !grinderChosen || pending}
        onClick={onStart}
      >
        <MessageSquare className="size-3.5" aria-hidden="true" />
        {pending ? "Starting…" : "Start designing"}
      </Button>
    </div>
  );
}

/**
 * "Target yield 36 g from 9 Bar Espresso."
 *
 * Only a field still holding the profile's number is named: once a person has
 * typed over it, saying it came from the profile would be false.
 */
export function recipeHint(draft: Pick<Draft, RecipeKey>, filled: AutoFilled): string {
  const yieldG = filled.targetYieldG;
  if (!yieldG || draft.targetYieldG !== yieldG.value) return "";
  return `Target yield ${yieldG.value} g from ${yieldG.from}.`;
}

function Labelled({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-muted-foreground text-xs">
        {label}
      </label>
      {children}
    </div>
  );
}
