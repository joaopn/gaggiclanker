import { screen, waitFor, within } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileChoice, ProfileVersionSummary } from "@/api/types";
import {
  designName,
  fillFromProfile,
  followName,
  NewRecipeDialog,
} from "@/components/recipes/NewRecipeDialog";
import {
  bean,
  grinder,
  recipeRow,
  startingPointRun,
  version,
  vocabulary,
} from "@/test/recipesFixtures";
import { renderWithQueryClient, setupUser } from "@/test/renderWithQueryClient";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  Toaster: () => null,
}));

const {
  getVocabulary,
  getBeans,
  getGrinders,
  getMachines,
  getProfileVersions,
  getProfileChoices,
  createRecipe,
  getSimilarRecipes,
  createStartingPoint,
  designRecipe,
  sendChatMessage,
  getProfileVersion,
  previewProfileDraft,
  duplicateProfile,
} = vi.hoisted(() => ({
  getVocabulary: vi.fn(),
  getBeans: vi.fn(),
  getGrinders: vi.fn(),
  getMachines: vi.fn(),
  getProfileVersions: vi.fn(),
  getProfileChoices: vi.fn(),
  createRecipe: vi.fn(),
  getSimilarRecipes: vi.fn(),
  createStartingPoint: vi.fn(),
  designRecipe: vi.fn(),
  sendChatMessage: vi.fn(),
  getProfileVersion: vi.fn(),
  previewProfileDraft: vi.fn(),
  duplicateProfile: vi.fn(),
}));
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  getVocabulary,
  getBeans,
  getGrinders,
  getMachines,
  getProfileVersions,
  getProfileChoices,
  createRecipe,
  getSimilarRecipes,
  createStartingPoint,
  designRecipe,
  sendChatMessage,
  getProfileVersion,
  previewProfileDraft,
  duplicateProfile,
}));

function profileVersion(overrides: Partial<ProfileVersionSummary>): ProfileVersionSummary {
  return {
    id: 7,
    content_hash: "abc",
    label: "9 Bar Espresso",
    type: "standard",
    utility: false,
    source: "device",
    created_at: "2026-03-01T00:00:00.000Z",
    mirrored: true,
    shot_count: 12,
    temperature_c: null,
    target_yield_g: null,
    // A profile no Recipe has, by the version it has active: what a new Recipe may take.
    board_id: overrides.id ?? 7,
    is_active: true,
    recipe: null,
    ...overrides,
    profile_name: overrides.profile_name ?? overrides.label ?? "9 Bar Espresso",
  };
}

function choice(id: number, label: string): ProfileChoice {
  return { profile_version_id: id, label };
}

beforeEach(() => {
  vi.clearAllMocks();
  getVocabulary.mockResolvedValue(vocabulary);
  getBeans.mockResolvedValue({ items: [bean()] });
  getGrinders.mockResolvedValue({ items: [grinder()] });
  getMachines.mockResolvedValue({
    items: [
      {
        machine: {
          id: 1,
          host: "kitchen.local",
          name: "kitchen",
          hardware_string: null,
          display_version: null,
          controller_version: null,
          has_pressure: true,
          has_dimming: false,
          has_gear_pump: false,
          has_led: false,
          temperature_offset_c: null,
          pid: null,
          brew_delay_ms: null,
          identity: null,
          settings: null,
          notes: "",
          first_seen_at: "2026-04-01T00:00:00.000Z",
          last_seen_at: "2026-04-01T00:00:00.000Z",
          created_at: "2026-04-01T00:00:00.000Z",
        },
        counts: {
          total: 10,
          quarantined: 0,
          deleted_on_device: 0,
          incomplete: 0,
          samples: 1000,
          needs_recipe: 0,
        },
      },
    ],
  });
  getProfileVersions.mockResolvedValue({
    items: [
      profileVersion({ id: 7, label: "9 Bar Espresso", temperature_c: 93, target_yield_g: 36 }),
      profileVersion({ id: 8, label: "Adaptive v2", temperature_c: 94, target_yield_g: 38 }),
      // A profile that heats the group but stops on nothing: no yield to offer.
      profileVersion({ id: 9, label: "Turbo by time", temperature_c: 90, target_yield_g: null }),
    ],
    total: 3,
    limit: 200,
    offset: 0,
  });
  getProfileChoices.mockResolvedValue({
    items: [choice(7, "9 Bar Espresso"), choice(8, "Adaptive v2"), choice(9, "Turbo by time")],
  });
  createRecipe.mockResolvedValue(recipeRow());
  getSimilarRecipes.mockResolvedValue({ bean_id: 1, grinder_id: 1, items: [] });
  createStartingPoint.mockResolvedValue(startingPointRun({ status: "running", output: null }));
  designRecipe.mockResolvedValue({
    recipe: recipeRow({ id: 6, name: "Ethiopia Guji (Niche Zero)", designing: true }),
    version: version({ id: 60, recipe_id: 6, profile_version_id: null, shot_count: 0 }),
    thread_id: 12,
  });
  sendChatMessage.mockResolvedValue({
    run: {
      id: 31,
      thread_id: 12,
      status: "running",
      provider: "anthropic",
      model: "claude",
      error: null,
      usage: null,
      tool_rounds: 0,
      tool_calls: 0,
      started_at: "2026-04-02T00:00:00.000Z",
      finished_at: null,
    },
    message: null,
  });
});

/** The selects render before their queries answer, so the option is the signal. */
async function pickBean() {
  const user = setupUser();
  await screen.findByRole("option", { name: /Ethiopia Guji/ });
  await user.selectOptions(screen.getByLabelText("Bean"), "1");
}

/** The choice a person makes below the shared top; picking the open one would fold it. */
async function openPart(part: "design" | "suggest" | "manual") {
  const toggle = await screen.findByTestId(`part-${part}`);
  if (toggle.getAttribute("aria-expanded") !== "true") await setupUser().click(toggle);
}

async function openManual() {
  await openPart("manual");
}

/** The profile picker of whichever part is open: Profile in Manual, Fork from in Conversation. */
async function pickProfile(id: string, label = "Profile") {
  const user = setupUser();
  await screen.findByRole("option", { name: "9 Bar Espresso" });
  await user.selectOptions(screen.getByLabelText(label), id);
}

async function openOptional() {
  const toggle = await screen.findByTestId("optional-toggle");
  if (toggle.getAttribute("aria-expanded") !== "true") await setupUser().click(toggle);
}

/** Rename, type the name, and finish with Enter as a person can. */
async function typeName(text: string) {
  const user = setupUser();
  if (!screen.queryByLabelText("Name")) {
    await user.click(screen.getByRole("button", { name: "Rename" }));
  }
  const field = screen.getByLabelText("Name");
  await user.clear(field);
  await user.type(field, `${text}{Enter}`);
}

const nameLine = () => screen.getByTestId("new-recipe-name-line");

describe("NewRecipeDialog", () => {
  it("offers what the server says a Recipe may start on: profiles with no Recipe, then machine files", async () => {
    getProfileChoices.mockResolvedValue({
      items: [choice(7, "9 Bar Espresso"), choice(14, "Switched off"), choice(20, "A file")],
    });
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
    await openManual();

    await screen.findByRole("option", { name: "9 Bar Espresso" });

    const options = within(screen.getByLabelText("Profile")).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Pick a profile",
      "9 Bar Espresso",
      "Switched off",
      "A file",
    ]);
    expect(screen.getByTestId("new-recipe-profile-help")).toHaveTextContent(
      "Picking a profile that already has a Recipe duplicates it under a new name.",
    );
    expect(screen.queryByText(/Any profile/)).not.toBeInTheDocument();
  });

  describe("a profile that already has a Recipe", () => {
    const TAKEN = {
      profile_version_id: 30,
      label: "Lever 6 bar",
      recipe_id: 4,
      recipe_name: "Kenya",
    };

    beforeEach(() => {
      getProfileChoices.mockResolvedValue({
        items: [choice(7, "9 Bar Espresso")],
        taken: [TAKEN],
      });
      getProfileVersion.mockResolvedValue({
        id: 30,
        label: "Lever 6 bar",
        profile: { label: "Lever 6 bar", type: "pro", phases: [] },
      });
      previewProfileDraft.mockResolvedValue({
        valid: true,
        schema_errors: [],
        violations: [],
        clamp_changes: [],
        stop_condition_changes: [],
        profile: {},
      });
    });

    it("is offered after the free ones, under a heading saying a pick duplicates it", async () => {
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      const taken = await screen.findByRole("option", { name: "Lever 6 bar (Kenya)" });

      expect(taken.closest("optgroup")).toHaveAttribute(
        "label",
        "Has a Recipe: picking one duplicates it",
      );
      const options = within(screen.getByLabelText("Profile")).getAllByRole("option");
      expect(options.map((option) => option.textContent)).toEqual([
        "Pick a profile",
        "9 Bar Espresso",
        "Lever 6 bar (Kenya)",
      ]);
    });

    it("opens Duplicate Profile on its active version, and Cancel leaves the pick as it was", async () => {
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();
      await pickProfile("7");

      await user.selectOptions(screen.getByLabelText("Profile"), "taken:30");

      expect(await screen.findByText("Duplicate Lever 6 bar")).toBeInTheDocument();
      expect(getProfileVersion).toHaveBeenCalledWith(30);
      expect(screen.getByTestId("duplicate-profile-name")).toHaveValue("");
      await user.click(screen.getByRole("button", { name: "Cancel" }));

      await waitFor(() =>
        expect(screen.queryByText("Duplicate Lever 6 bar")).not.toBeInTheDocument(),
      );
      expect(screen.getByLabelText("Profile")).toHaveValue("7");
      expect(duplicateProfile).not.toHaveBeenCalled();
    });

    it("selects the saved duplicate and fills the recipe from it", async () => {
      const user = setupUser();
      duplicateProfile.mockImplementation(async () => {
        // What the server answers once the duplicate is on the list.
        getProfileChoices.mockResolvedValue({
          items: [choice(7, "9 Bar Espresso"), choice(41, "Lever for Guji")],
          taken: [TAKEN],
        });
        getProfileVersions.mockResolvedValue({
          items: [
            profileVersion({ id: 7, label: "9 Bar Espresso", target_yield_g: 36 }),
            profileVersion({ id: 41, label: "Lever for Guji", target_yield_g: 40 }),
          ],
          total: 2,
          limit: 200,
          offset: 0,
        });
        return { id: 12, label: "Lever for Guji", current_version_id: 41 };
      });
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();
      await screen.findByRole("option", { name: "Lever 6 bar (Kenya)" });

      await user.selectOptions(screen.getByLabelText("Profile"), "taken:30");
      await screen.findByTestId("editor-valid");
      await user.type(screen.getByTestId("duplicate-profile-name"), "Lever for Guji");
      await user.click(screen.getByTestId("save-duplicate"));

      await waitFor(() => expect(screen.getByLabelText("Profile")).toHaveValue("41"));
      expect(duplicateProfile).toHaveBeenCalledWith(
        30,
        expect.objectContaining({ name: "Lever for Guji" }),
      );
      await waitFor(() => expect(screen.getByLabelText("Target yield (g)")).toHaveValue("40"));
      expect(screen.queryByText("Duplicate Lever 6 bar")).not.toBeInTheDocument();
    });
  });

  it("starts a Recipe by hand from the Manual part", async () => {
    const user = setupUser();
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);

    // Nothing is asked until a way of starting is picked, and Enter up here starts nothing.
    expect(await screen.findByTestId("part-manual")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("new-recipe-form")).not.toBeInTheDocument();
    await openManual();
    const form = await screen.findByTestId("new-recipe-form");
    for (const label of ["Profile", "Grind", "Dose (g)", "Target yield (g)"]) {
      expect(within(form).getByLabelText(label)).toBeInTheDocument();
    }
    // The shared top is outside the form: Enter in it never starts a Recipe by hand.
    expect(form).not.toContainElement(screen.getByLabelText("Bean"));
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    expect(form).toContainElement(screen.getByRole("button", { name: "Start the Recipe" }));
    // The intent is one link away, not a field in the way.
    expect(screen.queryByLabelText("What are you trying? (optional)")).not.toBeInTheDocument();

    // The bean and the profile are what a Recipe cannot start without.
    expect(screen.getByRole("button", { name: "Start the Recipe" })).toBeDisabled();
    await pickBean();
    expect(screen.getByRole("button", { name: "Start the Recipe" })).toBeDisabled();
    // What the coffee is, not how old a bag of it is: a bean is a type.
    expect(screen.getByTestId("new-recipe-bean-facts")).toHaveTextContent("light");

    await screen.findByRole("option", { name: "Niche Zero" });
    await user.selectOptions(screen.getByLabelText("Grinder"), "1");
    await pickProfile("7");
    await user.type(screen.getByLabelText("Grind"), "22");
    await user.type(screen.getByLabelText("Dose (g)"), "18");
    await user.click(screen.getByRole("button", { name: "＋ Add what you're trying (optional)" }));
    const intent = screen.getByLabelText("What are you trying? (optional)");
    expect(intent).toHaveFocus();
    await user.type(intent, "baseline");

    await user.click(screen.getByRole("button", { name: "Start the Recipe" }));

    await waitFor(() => expect(createRecipe).toHaveBeenCalled());
    expect(createRecipe.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        // Filled in once the bean and the grinder were both picked.
        name: "Ethiopia Guji (Niche Zero)",
        bean_id: 1,
        grinder_id: 1,
        version: expect.objectContaining({
          profile_version_id: 7,
          grind_setting: "22",
          dose_g: 18,
          target_yield_g: 36,
          intent: "baseline",
          origin: "manual",
        }),
      }),
    );
  });

  describe("the name", () => {
    it("is a line saying what it will be called, and Rename opens the field", async () => {
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);

      // Nothing to name it after yet.
      expect(await screen.findByTestId("new-recipe-name-line")).toHaveTextContent(
        "Named after the bean and grinder once you pick them.",
      );
      expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();

      // A bean alone is named for the bean, as the server will name it.
      await pickBean();
      expect(nameLine()).toHaveTextContent("Will be called Ethiopia Guji");

      await user.click(screen.getByRole("button", { name: "Rename" }));
      const name = screen.getByLabelText("Name");
      expect(name).toHaveFocus();
      expect(name).toHaveValue("");
      expect(name).toHaveAttribute("maxlength", "200");
      expect(name).toHaveAttribute("placeholder", "Autofilled when bean and grinder are selected");
    });

    it("fills in once the bean and the grinder are picked, and follows a new grinder", async () => {
      const user = setupUser();
      getGrinders.mockResolvedValue({
        items: [grinder(), grinder({ id: 2, name: "Mazzer Mini" })],
      });
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);

      await pickGrinder();
      expect(nameLine()).toHaveTextContent("Named after the bean and grinder once you pick them.");
      await pickBean();
      expect(nameLine()).toHaveTextContent("Will be called Ethiopia Guji (Niche Zero)");

      await user.selectOptions(screen.getByLabelText("Grinder"), "2");
      expect(nameLine()).toHaveTextContent("Will be called Ethiopia Guji (Mazzer Mini)");

      // Unpicked, the grinder takes its part of the name with it.
      await user.selectOptions(screen.getByLabelText("Grinder"), "");
      expect(nameLine()).toHaveTextContent("Will be called Ethiopia Guji");
      expect(nameLine()).not.toHaveTextContent("Mazzer");
      await user.click(screen.getByRole("button", { name: "Rename" }));
      expect(screen.getByLabelText("Name")).toHaveValue("");
    });

    it("never replaces a name typed by hand, and Enter in the field starts nothing", async () => {
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);

      await pickBean();
      await pickGrinder();
      await user.click(screen.getByRole("button", { name: "Rename" }));
      expect(screen.getByLabelText("Name")).toHaveValue("Ethiopia Guji (Niche Zero)");
      await typeName("Guji, the long one");
      // Enter turned the field back into the line, and nothing was created.
      expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
      expect(nameLine()).toHaveTextContent("Will be called Guji, the long one");
      expect(createRecipe).not.toHaveBeenCalled();

      await user.selectOptions(screen.getByLabelText("Grinder"), "");
      await user.selectOptions(screen.getByLabelText("Grinder"), "1");
      expect(nameLine()).toHaveTextContent("Will be called Guji, the long one");

      // Done does the same as Enter.
      await user.click(screen.getByRole("button", { name: "Rename" }));
      await user.click(screen.getByRole("button", { name: "Done" }));
      expect(nameLine()).toHaveTextContent("Will be called Guji, the long one");
    });

    it("fills in for a bean handed in by the Beans page once a grinder is picked", async () => {
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} initialBeanId={1} />);

      await screen.findByRole("option", { name: /Ethiopia Guji/ });
      expect(nameLine()).not.toHaveTextContent("Niche Zero");
      await pickGrinder();

      expect(nameLine()).toHaveTextContent("Will be called Ethiopia Guji (Niche Zero)");
    });

    it("is the bean's name for pre-ground coffee left unnamed", async () => {
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);

      await pickBean();
      await openManual();
      await pickProfile("7");
      await user.click(screen.getByRole("button", { name: "Start the Recipe" }));

      await waitFor(() => expect(createRecipe).toHaveBeenCalled());
      expect(createRecipe.mock.calls[0][0]).toEqual(
        expect.objectContaining({ name: "Ethiopia Guji", grinder_id: null }),
      );
    });
  });

  it("says the picked coffee's taste scales that are set, and only those", async () => {
    getBeans.mockResolvedValue({ items: [bean({ acidity: 4, intensity: 2 })] });
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);

    await pickBean();

    expect(screen.getByTestId("new-recipe-bean-facts")).toHaveTextContent(
      "light · natural · Ethiopia · acidity 4/5 · intensity 2/5",
    );
  });

  it("pre-selects the bag the Beans page shortcut named", async () => {
    renderWithQueryClient(<NewRecipeDialog open initialBeanId={1} onOpenChange={() => {}} />);

    await screen.findByRole("option", { name: /Ethiopia Guji/ });
    expect(screen.getByLabelText("Bean")).toHaveValue("1");
    await openManual();
    await pickProfile("7");
    expect(screen.getByRole("button", { name: "Start the Recipe" })).toBeEnabled();
  });

  it("keeps the dialog and the draft when the server refuses", async () => {
    const user = setupUser();
    const onOpenChange = vi.fn();
    createRecipe.mockRejectedValueOnce(new Error("no such bean"));
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={onOpenChange} />);

    await pickBean();
    await openManual();
    await pickProfile("7");
    await user.type(screen.getByLabelText("Dose (g)"), "18");
    await user.click(screen.getByRole("button", { name: "Start the Recipe" }));

    await waitFor(() => expect(createRecipe).toHaveBeenCalled());
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Dose (g)")).toHaveValue("18");
  });

  it("hands the new Recipe's id to the caller so the page can open it", async () => {
    const user = setupUser();
    const onCreated = vi.fn();
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} onCreated={onCreated} />);

    await pickBean();
    await openManual();
    await pickProfile("7");
    await user.click(screen.getByRole("button", { name: "Start the Recipe" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(3));
  });

  describe("the starting-point shortcut", () => {
    it("is not mounted until its choice is picked", async () => {
      renderWithQueryClient(<NewRecipeDialog open initialBeanId={1} onOpenChange={() => {}} />);

      const user = setupUser();
      const toggle = await screen.findByTestId("part-suggest");
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      // The controlled region exists unpicked too, so `aria-controls` resolves.
      const region = screen.getByTestId("suggest-region");
      expect(toggle.getAttribute("aria-controls")).toBe(region.id);
      expect(region).not.toBeVisible();
      expect(region).toBeEmptyDOMElement();
      expect(screen.queryByTestId("starting-point-step")).not.toBeInTheDocument();
      // Unpicked, it costs nothing: not even the free similar-Recipe query runs.
      await screen.findByRole("option", { name: "Niche Zero" });
      await user.selectOptions(screen.getByLabelText("Grinder"), "1");
      expect(getSimilarRecipes).not.toHaveBeenCalled();
      expect(createStartingPoint).not.toHaveBeenCalled();

      await user.click(toggle);
      expect(toggle).toHaveAttribute("aria-expanded", "true");
      expect(document.getElementById(toggle.getAttribute("aria-controls") ?? "")).toBe(region);
      expect(region).toBeVisible();
      expect(await screen.findByTestId("starting-point-step")).toBeInTheDocument();
    });

    it("asks with the bean and grinder from the form, without creating anything", async () => {
      const user = setupUser();
      const onCreated = vi.fn();
      renderWithQueryClient(
        <NewRecipeDialog open initialBeanId={1} onOpenChange={() => {}} onCreated={onCreated} />,
      );

      await screen.findByRole("option", { name: "Niche Zero" });
      await user.selectOptions(screen.getByLabelText("Grinder"), "1");
      await openPart("suggest");
      expect(screen.getByTestId("part-suggest")).toHaveAttribute("aria-expanded", "true");

      // The button is rendered disabled until the bag has resolved — a
      // suggestion with nothing to anchor it could only be general.
      const ask = await screen.findByTestId("ask-for-suggestions");
      await waitFor(() => expect(ask).toBeEnabled());
      await user.click(ask);

      await waitFor(() => expect(createStartingPoint).toHaveBeenCalled());
      expect(createStartingPoint.mock.calls[0][0]).toEqual(
        expect.objectContaining({ bean_id: 1, grinder_id: 1 }),
      );
      // Nothing exists until somebody takes one of the three: the dialog has
      // not created a Recipe and has not closed.
      expect(createRecipe).not.toHaveBeenCalled();
      expect(onCreated).not.toHaveBeenCalled();
    });
  });

  describe("the recipe fills in from the profile", () => {
    it("fills the target yield when a profile is picked", async () => {
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      await pickProfile("7");

      expect(screen.getByLabelText("Target yield (g)")).toHaveValue("36");
      expect(screen.getByTestId("recipe-from-profile")).toHaveTextContent(
        "Target yield 36 g from 9 Bar Espresso.",
      );
    });

    it("replaces the number a previous profile filled when the profile changes", async () => {
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      await pickProfile("7");
      await pickProfile("8");

      expect(screen.getByLabelText("Target yield (g)")).toHaveValue("38");
      expect(screen.getByTestId("recipe-from-profile")).toHaveTextContent("from Adaptive v2");
    });

    it("never overwrites a value typed by hand", async () => {
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      await pickProfile("7");
      const yieldField = screen.getByLabelText("Target yield (g)");
      await user.clear(yieldField);
      await user.type(yieldField, "40");
      await pickProfile("8");

      // The typed yield stays, and the hint stops claiming it came from a profile.
      expect(screen.getByLabelText("Target yield (g)")).toHaveValue("40");
      expect(screen.queryByTestId("recipe-from-profile")).not.toBeInTheDocument();
    });

    it("never overwrites a value typed before any profile was picked", async () => {
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      await user.type(await screen.findByLabelText("Target yield (g)"), "50");
      await pickProfile("7");

      expect(screen.getByLabelText("Target yield (g)")).toHaveValue("50");
    });

    it("shows the picked profile's temperature, read-only, and follows a new pick", async () => {
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      // Nothing to type into: the machine brews at the profile's temperature.
      expect(screen.queryByRole("textbox", { name: "Temperature (°C)" })).not.toBeInTheDocument();
      // Read out with its own name, like every field beside it.
      const cell = () => screen.getByRole("group", { name: "Temperature (°C)" });
      await waitFor(() => expect(cell()).toHaveTextContent("—"));
      expect(screen.getByTestId("temperature-from-profile")).toHaveTextContent(
        "The temperature is the profile's.",
      );

      await pickProfile("7");

      expect(cell()).toHaveTextContent("93 °C");
      expect(screen.getByTestId("temperature-from-profile")).toHaveTextContent(
        "Brews at 93 °C: the temperature is the profile's.",
      );

      // A second pick moves it: this number is the profile's, and switching
      // profiles is the only way it ever changes.
      await pickProfile("8");
      expect(cell()).toHaveTextContent("94 °C");
      expect(screen.getByTestId("temperature-from-profile")).toHaveTextContent("Brews at 94 °C");
    });

    it("sends no temperature when the Recipe is created", async () => {
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      await pickBean();
      await pickProfile("7");
      await user.click(screen.getByRole("button", { name: "Start the Recipe" }));

      await waitFor(() => expect(createRecipe).toHaveBeenCalled());
      const body = createRecipe.mock.calls[0][0];
      // Not "is null": the key is gone from the API, and a body carrying it
      // would be refused by the model behind `POST /api/recipes`.
      expect(Object.keys(body.version)).not.toContain("target_temperature_c");
      expect(JSON.stringify(body)).not.toContain("temperature");
      expect(body.version).toEqual(
        expect.objectContaining({ profile_version_id: 7, target_yield_g: 36 }),
      );
    });

    it("says so when the picked profile states no temperature", async () => {
      getProfileVersions.mockResolvedValue({
        items: [profileVersion({ id: 7, label: "Says nothing", temperature_c: null })],
        total: 1,
        limit: 200,
        offset: 0,
      });
      getProfileChoices.mockResolvedValue({ items: [choice(7, "Says nothing")] });
      const user = setupUser();
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      await screen.findByRole("option", { name: "Says nothing" });
      await user.selectOptions(screen.getByLabelText("Profile"), "7");

      expect(screen.getByTestId("profile-temperature")).toHaveTextContent("—");
      expect(screen.getByTestId("temperature-from-profile")).toHaveTextContent(
        "Says nothing states no brew temperature",
      );
    });

    it("leaves the yield alone when the profile states none", async () => {
      renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
      await openManual();

      await pickProfile("7");
      await pickProfile("9");

      // No volumetric stop: the yield from the previous pick stays, and still
      // says where it came from.
      expect(screen.getByLabelText("Target yield (g)")).toHaveValue("36");
      expect(screen.getByTestId("recipe-from-profile")).toHaveTextContent(
        "Target yield 36 g from 9 Bar Espresso.",
      );
    });
  });
});

describe("NewRecipeDialog, the drink", () => {
  const drinkBadges = () => within(screen.getByRole("group", { name: "Drink" }));

  it("offers the server's drinks as one line of badges, Espresso pressed, one at a time", async () => {
    const user = setupUser();
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);

    await screen.findByRole("button", { name: "Latte" });
    expect(
      drinkBadges()
        .getAllByRole("button")
        .map((badge) => badge.textContent),
    ).toEqual(vocabulary.drinks.map((drink) => drink.label));
    expect(drinkBadges().getByRole("button", { name: "Espresso" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(drinkBadges().getByRole("button", { name: "Cappuccino" }));
    expect(drinkBadges().getByRole("button", { name: "Cappuccino" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(drinkBadges().getByRole("button", { name: "Espresso" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    // The picked one is filled in its own drink's colours.
    expect(drinkBadges().getByRole("button", { name: "Cappuccino" }).style.backgroundColor).toBe(
      "var(--drink-cappuccino-bg, var(--drink-other-bg))",
    );
    expect(drinkBadges().getByRole("button", { name: "Espresso" }).style.backgroundColor).toBe("");
  });

  it("carries each drink's covers line on its badge as a title", async () => {
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
    await screen.findByRole("button", { name: "Latte" });
    const titles = drinkBadges()
      .getAllByRole("button")
      .map((badge) => badge.getAttribute("title"));
    expect(titles).toEqual(vocabulary.drinks.map((drink) => drink.covers));
  });

  it("keeps the drink notes under Optional, which says what was filled while closed", async () => {
    const user = setupUser();
    renderWithQueryClient(<NewRecipeDialog open initialBeanId={1} onOpenChange={() => {}} />);
    const toggle = await screen.findByTestId("optional-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const region = screen.getByTestId("optional-region");
    expect(toggle.getAttribute("aria-controls")).toBe(region.id);
    expect(region).not.toBeVisible();

    await openOptional();
    expect(region).toBeVisible();
    expect(screen.getByLabelText("Drink notes")).toHaveAttribute("maxlength", "500");
    expect(screen.getByLabelText("Usual espresso grind")).toBeInTheDocument();
    await pickGrinder();
    await user.type(screen.getByLabelText("Usual espresso grind on the Niche Zero"), "20");
    await user.type(screen.getByLabelText("Drink notes"), "oat milk");

    await user.click(toggle);
    expect(region).not.toBeVisible();
    expect(toggle).toHaveTextContent("· oat milk · usual grind 20");
  });

  it("sends the chosen drink and notes to POST /api/recipes", async () => {
    const user = setupUser();
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
    await pickBean();
    await openManual();
    await pickProfile("7");
    await user.click(drinkBadges().getByRole("button", { name: "Latte" }));
    await openOptional();
    await user.type(screen.getByLabelText("Drink notes"), "  oat milk, ~150 ml ");
    await user.click(screen.getByRole("button", { name: "Start the Recipe" }));

    await waitFor(() => expect(createRecipe).toHaveBeenCalled());
    expect(createRecipe.mock.calls[0][0].version).toEqual(
      expect.objectContaining({ drink: "latte", drink_notes: "oat milk, ~150 ml" }),
    );
  });

  it("sends Espresso and no notes when the person touched neither", async () => {
    const user = setupUser();
    renderWithQueryClient(<NewRecipeDialog open onOpenChange={() => {}} />);
    await pickBean();
    await openManual();
    await pickProfile("7");
    await user.click(screen.getByRole("button", { name: "Start the Recipe" }));
    await waitFor(() => expect(createRecipe).toHaveBeenCalled());
    expect(createRecipe.mock.calls[0][0].version).toEqual(
      expect.objectContaining({ drink: "espresso", drink_notes: "" }),
    );
  });

  it("sends them to the design brief too", async () => {
    const user = setupUser();
    renderWithQueryClient(<NewRecipeDialog open initialBeanId={1} onOpenChange={() => {}} />);
    await screen.findByRole("option", { name: "Niche Zero" });
    await user.selectOptions(screen.getByLabelText("Grinder"), "1");
    await user.click(await screen.findByRole("button", { name: "Americano" }));
    await openOptional();
    await user.type(screen.getByLabelText("Drink notes"), "90 ml of hot water");
    await openPart("design");
    await user.click(screen.getByTestId("start-designing"));

    await waitFor(() => expect(designRecipe).toHaveBeenCalled());
    expect(designRecipe.mock.calls[0][0]).toEqual(
      expect.objectContaining({ drink: "americano", drink_notes: "90 ml of hot water" }),
    );
  });

  it("hands them to the starting point", async () => {
    const user = setupUser();
    renderWithQueryClient(<NewRecipeDialog open initialBeanId={1} onOpenChange={() => {}} />);
    await screen.findByRole("option", { name: "Niche Zero" });
    await user.selectOptions(screen.getByLabelText("Grinder"), "1");
    await user.click(await screen.findByRole("button", { name: "Cappuccino" }));
    await openOptional();
    await user.type(screen.getByLabelText("Drink notes"), "whole milk");
    await openPart("suggest");
    const ask = await screen.findByTestId("ask-for-suggestions");
    await waitFor(() => expect(ask).toBeEnabled());
    await user.click(ask);

    await waitFor(() => expect(createStartingPoint).toHaveBeenCalled());
    expect(createStartingPoint.mock.calls[0][0]).toEqual(
      expect.objectContaining({ drink: "cappuccino", drink_notes: "whole milk" }),
    );
  });
});

describe("fillFromProfile", () => {
  const empty = { targetYieldG: "" };
  const none = { targetYieldG: null };
  const nineBar = { profile_name: "9 Bar", target_yield_g: 36 };

  it("fills an empty field and remembers what it filled", () => {
    expect(fillFromProfile(empty, none, nineBar)).toEqual({
      values: { targetYieldG: "36" },
      filled: { targetYieldG: { value: "36", from: "9 Bar" } },
    });
  });

  it("changes nothing for Any profile", () => {
    const draft = { targetYieldG: "36" };
    expect(fillFromProfile(draft, none, undefined)).toEqual({ values: draft, filled: none });
  });

  it("gives a decimal back as the profile wrote it", () => {
    const lever = { profile_name: "Lever", target_yield_g: 36.5 };
    expect(fillFromProfile(empty, none, lever).values.targetYieldG).toBe("36.5");
  });
});

/** Where the dialog sent the person, for a test to read. */
function Location() {
  const location = useLocation();
  return <p data-testid="location">{`${location.pathname}${location.search}`}</p>;
}

/** The dialog on a page, beside a readout of where the router is. */
function onPage(props: Partial<React.ComponentProps<typeof NewRecipeDialog>> = {}) {
  return renderWithQueryClient(
    <Routes>
      <Route
        path="*"
        element={
          <>
            <NewRecipeDialog open onOpenChange={() => {}} {...props} />
            <Location />
          </>
        }
      />
    </Routes>,
    { initialEntries: ["/recipes"] },
  );
}

async function pickGrinder() {
  const user = setupUser();
  await screen.findByRole("option", { name: "Niche Zero" });
  await user.selectOptions(screen.getByLabelText("Grinder"), "1");
}

async function openDesign() {
  await openPart("design");
  return screen.findByTestId("design-step");
}

describe("NewRecipeDialog, designing it with the agent", () => {
  it("is not mounted until its choice is picked", async () => {
    onPage({ initialBeanId: 1 });

    const toggle = await screen.findByTestId("part-design");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const region = screen.getByTestId("design-region");
    expect(toggle.getAttribute("aria-controls")).toBe(region.id);
    expect(region).not.toBeVisible();
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByLabelText("What do you want from it? (optional)")).not.toBeInTheDocument();

    await openDesign();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(region).toBeVisible();
    expect(screen.getByLabelText("What do you want from it? (optional)")).toHaveAttribute(
      "maxlength",
      "2000",
    );
  });

  it("needs a grinder, and says what pre-ground coffee uses instead", async () => {
    onPage({ initialBeanId: 1 });
    await screen.findByRole("option", { name: /Ethiopia Guji/ });
    await openDesign();

    expect(screen.getByTestId("start-designing")).toBeDisabled();
    expect(screen.getByTestId("design-needs-grinder")).toHaveTextContent("Pick a grinder above");
    expect(screen.getByTestId("design-needs-grinder")).toHaveTextContent(
      "use Manual or Suggestions",
    );

    await pickGrinder();

    expect(screen.getByTestId("start-designing")).toBeEnabled();
    expect(screen.queryByTestId("design-needs-grinder")).not.toBeInTheDocument();
  });

  it("says a design with no profile to fork is written from scratch", async () => {
    onPage({ initialBeanId: 1 });
    await screen.findByRole("option", { name: /Ethiopia Guji/ });
    await openDesign();

    const fork = screen.getByTestId("design-fork");
    expect(within(fork).getByLabelText("Fork from (optional)")).toHaveValue("");
    expect(fork).toHaveTextContent("the agent writes a new one from scratch");
    expect(fork).not.toHaveTextContent("library");
  });

  it("posts the form's own fields, sends the goal to the new thread and goes there", async () => {
    const user = setupUser();
    const onOpenChange = vi.fn();
    onPage({ onOpenChange });

    await pickBean();
    await pickGrinder();
    await openManual();
    await pickProfile("7");
    // The recipe fields are one set of values: the person's own numbers, for the agent to keep.
    // The yield is the profile's 36 g, which is on screen and so filled in too.
    await user.type(screen.getByLabelText("Grind"), " 22 ");
    await user.type(screen.getByLabelText("Dose (g)"), "18");
    await user.click(screen.getByRole("button", { name: "＋ Add what you're trying (optional)" }));
    await user.type(screen.getByLabelText("What are you trying? (optional)"), "baseline");
    // Swapping to the conversation keeps what was typed, and its fork is the profile picked.
    await openDesign();
    expect(screen.queryByTestId("new-recipe-form")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Fork from (optional)")).toHaveValue("7");
    expect(screen.getByLabelText("Grind")).toHaveValue(" 22 ");
    expect(screen.getByLabelText("Dose (g)")).toHaveValue("18");
    expect(screen.getByLabelText("Target yield (g)")).toHaveValue("36");
    await openOptional();
    await user.type(screen.getByLabelText("Usual espresso grind on the Niche Zero"), "21");
    await user.type(
      screen.getByLabelText("What do you want from it? (optional)"),
      "more body, and try a bloom",
    );
    await user.click(screen.getByTestId("start-designing"));

    await waitFor(() => expect(designRecipe).toHaveBeenCalled());
    // Exactly these keys: the intent is not the design's to send.
    expect(designRecipe.mock.calls[0][0]).toEqual({
      bean_id: 1,
      grinder_id: 1,
      // What the name field filled in by itself.
      name: "Ethiopia Guji (Niche Zero)",
      fork_profile_version_id: 7,
      usual_grind: "21",
      goal: "more body, and try a bloom",
      grind_setting: "22",
      dose_g: 18,
      target_yield_g: 36,
      drink: "espresso",
      drink_notes: "",
    });
    await waitFor(() =>
      expect(sendChatMessage).toHaveBeenCalledWith(12, "more body, and try a bloom"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/chat?thread=12"),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(createRecipe).not.toHaveBeenCalled();
  });

  it("sends a typed name, and the fixed opener when there is no goal", async () => {
    const user = setupUser();
    onPage({ initialBeanId: 1 });

    await screen.findByRole("option", { name: /Ethiopia Guji/ });
    await typeName("Ethiopia Guji bloom trial");
    await pickGrinder();
    await openDesign();
    await user.click(screen.getByTestId("start-designing"));

    await waitFor(() => expect(designRecipe).toHaveBeenCalled());
    expect(designRecipe.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        bean_id: 1,
        name: "Ethiopia Guji bloom trial",
        fork_profile_version_id: null,
        goal: "",
        // Nothing filled in: the agent works all three out.
        grind_setting: "",
        dose_g: null,
        target_yield_g: null,
      }),
    );
    await waitFor(() =>
      expect(sendChatMessage).toHaveBeenCalledWith(12, "Help me design this Recipe."),
    );
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/chat?thread=12"),
    );
  });

  it("names nothing of its own: the name is the line at the top", async () => {
    onPage({ initialBeanId: 1 });

    await screen.findByRole("option", { name: /Ethiopia Guji/ });
    const step = await openDesign();
    await pickGrinder();

    expect(nameLine()).toHaveTextContent("Will be called Ethiopia Guji (Niche Zero)");
    expect(step).not.toHaveTextContent(/unless you name it|Called “/);
    expect(step).toHaveTextContent("the agent keeps these instead of working them out");
  });

  it("keeps the dialog and the draft when the server refuses", async () => {
    const user = setupUser();
    const onOpenChange = vi.fn();
    designRecipe.mockRejectedValueOnce(new Error("No such grinder"));
    onPage({ initialBeanId: 1, onOpenChange });

    await screen.findByRole("option", { name: /Ethiopia Guji/ });
    await pickGrinder();
    await openDesign();
    await user.type(screen.getByLabelText("What do you want from it? (optional)"), "more body");
    await user.click(screen.getByTestId("start-designing"));

    await waitFor(() => expect(designRecipe).toHaveBeenCalled());
    expect(sendChatMessage).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByTestId("location")).toHaveTextContent("/recipes");
    expect(screen.getByLabelText("What do you want from it? (optional)")).toHaveValue("more body");
    expect(screen.getByLabelText("Grinder")).toHaveValue("1");
  });

  it("still goes to the conversation when the first message fails to send", async () => {
    const user = setupUser();
    const onOpenChange = vi.fn();
    sendChatMessage.mockRejectedValueOnce(new Error("No provider is configured"));
    onPage({ initialBeanId: 1, onOpenChange });

    await screen.findByRole("option", { name: /Ethiopia Guji/ });
    await pickGrinder();
    await openDesign();
    await user.click(screen.getByTestId("start-designing"));

    await waitFor(() => expect(sendChatMessage).toHaveBeenCalled());
    // The Recipe and its conversation exist; the composer is where to try again.
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/chat?thread=12"),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("followName", () => {
  it("fills an empty field and remembers what it filled", () => {
    expect(followName({ name: "", autoName: "" }, "Guji", "Niche")).toEqual({
      name: "Guji (Niche)",
      autoName: "Guji (Niche)",
    });
  });

  it("follows a new pick while the field holds what it filled, and empties with one unpicked", () => {
    const filled = { name: "Guji (Niche)", autoName: "Guji (Niche)" };
    expect(followName(filled, "Guji", "Mazzer").name).toBe("Guji (Mazzer)");
    expect(followName(filled, "Guji", undefined)).toEqual({ name: "", autoName: "" });
  });

  it("leaves a typed name alone, even one typed over a filled one", () => {
    const typed = { name: "Mine", autoName: "Guji (Niche)" };
    expect(followName(typed, "Guji", "Mazzer")).toBe(typed);
    expect(followName({ name: "Mine", autoName: "" }, "Guji", "Niche").name).toBe("Mine");
  });
});

/** The name the dialog fills in: the server's `recipe_name`. */
describe("designName", () => {
  it("trims the bean and the grinder, and keeps the spaces inside them", () => {
    expect(designName("  Ethiopia Guji  ", " Niche Zero ")).toBe("Ethiopia Guji (Niche Zero)");
  });

  it("caps the name at the 200 characters a Recipe's name may have", () => {
    const bean = "b".repeat(150);
    const grinder = "g".repeat(100);
    const name = designName(bean, grinder);

    expect(name).toHaveLength(200);
    expect(name).toBe(`${bean} (${grinder})`.slice(0, 200));
  });

  it("says nothing until both the bean and the grinder are picked", () => {
    expect(designName("Ethiopia Guji", undefined)).toBeNull();
    expect(designName(undefined, "Niche Zero")).toBeNull();
    expect(designName("  ", "Niche Zero")).toBeNull();
  });
});
