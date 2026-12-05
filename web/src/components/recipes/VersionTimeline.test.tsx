import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeVersionDetail } from "@/api/types";
import { VersionTimeline } from "@/components/recipes/VersionTimeline";
import { checksBlock } from "@/test/claimFixtures";
import {
  emptyVersion,
  evidence,
  judgement,
  labelCounts,
  minorDetail,
  outcomeProposal,
  recipeDetail,
  revert,
  version,
  vocabulary,
} from "@/test/recipesFixtures";
import { renderWithQueryClient, setupUser } from "@/test/renderWithQueryClient";
import { LEVER_BADGE, LEVER_WARNINGS } from "@/test/warningFixtures";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  Toaster: () => null,
}));

const {
  getVocabulary,
  setVersionPrediction,
  setVersionOutcome,
  clearVersionOutcome,
  rollbackRecipe,
  getSignatureOverrides,
} = vi.hoisted(() => ({
  getVocabulary: vi.fn(),
  setVersionPrediction: vi.fn(),
  setVersionOutcome: vi.fn(),
  clearVersionOutcome: vi.fn(),
  rollbackRecipe: vi.fn(),
  getSignatureOverrides: vi.fn(),
}));
vi.mock("@/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/client")>()),
  getVocabulary,
  setVersionPrediction,
  setVersionOutcome,
  clearVersionOutcome,
  rollbackRecipe,
  getSignatureOverrides,
}));

beforeEach(() => {
  vi.clearAllMocks();
  getVocabulary.mockResolvedValue(vocabulary);
  getSignatureOverrides.mockResolvedValue({ items: [] });
  setVersionPrediction.mockResolvedValue(version());
  setVersionOutcome.mockResolvedValue(version());
  clearVersionOutcome.mockResolvedValue(version());
  rollbackRecipe.mockResolvedValue(version({ version_major: 3, restores_version_label: "v1" }));
});

describe("VersionTimeline", () => {
  it("reads newest first and shows the diff against the parent", () => {
    const detail = recipeDetail();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const entries = screen.getAllByTestId("version-entry");
    expect(entries.map((entry) => entry.dataset.version)).toEqual(["v2", "v1"]);

    // The diff is the point of the page: a version on its own is a list of
    // numbers.
    const changes = screen.getByTestId("version-changes");
    expect(changes).toHaveTextContent("Grind");
    expect(changes).toHaveTextContent("22");
    expect(changes).toHaveTextContent("21");
    expect(screen.getByTestId("version-intent")).toHaveTextContent(
      "one click finer, chasing the sourness out",
    );
  });

  /** The newest entry, as a version that predicted something. */
  function predicting(overrides: Partial<RecipeVersionDetail> = {}) {
    const detail = recipeDetail();
    detail.versions[0] = {
      ...detail.versions[0],
      version: version({
        ...detail.versions[0].version,
        prediction: "less bitter, a shorter shot",
        outcome_state: "open",
      }),
      evidence: evidence(),
      ...overrides,
    };
    return detail;
  }

  it("offers the evidence only where there is a prediction to be evidence for", () => {
    const detail = predicting();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const disclosures = screen.getAllByTestId("version-evidence");
    expect(disclosures).toHaveLength(1);
    expect(disclosures[0].dataset.version).toBe("v2");
  });

  it("opens the evidence of a prediction nobody has graded yet", () => {
    const detail = predicting();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // The one entry in the log that is still a live question.
    expect(screen.getByRole("button", { name: "Evidence" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByTestId("evidence-table")).toBeInTheDocument();
  });

  it("leaves the evidence closed once the prediction has been graded", () => {
    const detail = predicting();
    detail.versions[0] = {
      ...detail.versions[0],
      version: version({
        ...detail.versions[0].version,
        outcome: "held",
        outcome_state: "held",
      }),
    };
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    expect(screen.getByRole("button", { name: "Evidence" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("leaves the evidence closed on an open prediction with nothing to grade yet", () => {
    const counts = evidence();
    const detail = predicting({
      evidence: evidence({ this: { ...counts.this, shots: 0 } }),
    });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    expect(screen.getByRole("button", { name: "Evidence" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("calls version one a starting point rather than six changes", () => {
    const detail = recipeDetail();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    expect(screen.getByTestId("version-baseline")).toHaveTextContent("The starting point.");
  });

  it("says where a version came from, in the server's own words", async () => {
    const detail = recipeDetail();
    detail.versions[0].version.origin = "analysis";
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // A version an accepted analysis suggestion made keeps saying so. The label
    // comes from /api/vocab like every other closed vocabulary here;
    // the slug is what shows while that is in flight.
    expect(screen.getByText("analysis")).toBeInTheDocument();
    expect(await screen.findByText("From an analysis")).toBeInTheDocument();
  });

  it("says a field was cleared rather than drawing an em dash", async () => {
    const detail = recipeDetail();
    detail.versions[0].changes = [
      {
        field: "target_yield_g",
        label: "Target yield",
        before: "36 g",
        after: null,
        from_profile: false,
      },
      { field: "dose_g", label: "Dose", before: null, after: "18 g", from_profile: false },
    ];
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // "36 g → —" reads as a rendering bug; unsetting a field is a deliberate
    // change and the word is what makes it one.
    const changes = await screen.findByTestId("version-changes");
    expect(changes).toHaveTextContent("36 g");
    expect(changes).toHaveTextContent("cleared");
    expect(changes).toHaveTextContent("not set");
  });

  it("says a temperature change came with the profile", async () => {
    const detail = recipeDetail();
    detail.versions[0].changes = [
      {
        field: "profile_version_id",
        label: "Profile",
        before: "9 Bar Espresso",
        after: "9 Bar Espresso hotter",
        from_profile: false,
      },
      {
        field: "profile_temperature_c",
        label: "Temperature",
        before: "93 °C",
        after: "94 °C",
        from_profile: true,
      },
    ];
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // There is no Temperature field on the form, so a line that did not say
    // where it came from would read as a bug. In words, not in a colour.
    const carried = await screen.findByTestId("change-from-profile");
    expect(carried).toHaveTextContent("Temperature");
    expect(carried).toHaveTextContent("93 °C");
    expect(carried).toHaveTextContent("94 °C");
    expect(carried).toHaveTextContent("from the profile");
    // The profile change itself is nobody's but the person's.
    expect(screen.getAllByTestId("change-from-profile")).toHaveLength(1);
  });

  it("does not call a profile with no temperature a cleared field", async () => {
    const detail = recipeDetail();
    detail.versions[0].changes = [
      {
        field: "profile_temperature_c",
        label: "Temperature",
        before: "93 °C",
        after: null,
        from_profile: true,
      },
    ];
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // Nobody cleared anything: the profile this version switched to states no
    // temperature, and "cleared" would accuse somebody of an edit.
    const carried = await screen.findByTestId("change-from-profile");
    expect(carried).toHaveTextContent("no temperature stated");
    expect(carried).not.toHaveTextContent("cleared");
  });

  it("lists the shots under the version they were pulled with", () => {
    const detail = recipeDetail();
    detail.versions[0].shots = [
      {
        id: 41,
        device_id: "000141",
        source: "device",
        started_at: "2026-04-03T08:15:00.000Z",
        start_epoch: 1_775_000_000,
        duration_ms: 28_000,
        profile_version_id: 7,
        profile_id_on_device: "9bar",
        profile_name_on_device: "9 Bar Espresso",
        profile_label: "9 Bar Espresso",
        final_weight_g: 36,
        volume_g: 36,
        index_rating: null,
        index_avg_temp_c: null,
        index_max_pressure_bar: null,
        index_avg_flow_ml_s: null,
        sample_count: 118,
        scale_connected: true,
        has_scale: true,
        incomplete: false,
        quarantined: false,
        quarantine_reason: null,
        deleted_on_device: false,
        rating: null,
        has_notes: false,
        has_judgement: true,
        discarded: false,
        rating_band: "good",
        recipe_version_id: 22,
        recipe_badge: { recipe_id: 3, recipe_name: "Guji on the Niche", version_label: "v2" },
        synced_at: "2026-04-03T08:16:00.000Z",
        checks: { badge: LEVER_BADGE, entries: LEVER_WARNINGS, state: "entries" },
        review: { state: "unreviewed", entries: [] },
      },
    ];
    // A shot that passed and one nothing was checked for draw nothing here: Pass and Unchecked
    // belong to the shots table's cell alone.
    const [lever] = detail.versions[0].shots;
    detail.versions[0].shots.push(
      { ...lever, id: 42, device_id: "000142", checks: checksBlock({ state: "pass" }) },
      { ...lever, id: 43, device_id: "000143", checks: checksBlock({ state: "unchecked" }) },
    );
    // The judgement's rating wins over the device's: the archive's copy is the
    // one the user edits.
    detail.judgements = { "41": judgement({ shot_id: 41, rating: 5 }) };

    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const shots = screen.getByTestId("version-shots");
    expect(shots).toHaveTextContent("9 Bar Espresso");
    expect(screen.getByTestId("rating-stars")).toHaveAttribute("data-rating", "5");
    // The stars take the band the server served for the shot, in the log as everywhere.
    expect(screen.getByTestId("rating-stars")).toHaveAttribute("data-band", "good");
    expect(screen.getByTestId("rating-stars").querySelector("svg.fill-status-good")).not.toBeNull();
    // The same badge as the shots table's Curve check column, and never the review's.
    expect(within(shots).getAllByTestId("check-badge")).toHaveLength(1);
    expect(within(shots).getByTestId("check-badge")).toHaveTextContent("ramp: fast flow +2");
    expect(within(shots).queryByTestId("check-pass")).toBeNull();
    expect(within(shots).queryByTestId("check-unchecked")).toBeNull();
    expect(within(shots).queryByTestId("review-badge")).toBeNull();
  });

  it("reads as an experiment: prediction, labels, outcome, restores", async () => {
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      parent_version_id: 21,
      shot_count: 3,
      prediction: "less bitter, a shorter shot",
      compares_to_version_id: 21,
      compares_to_version_label: "v1",
      restores_version_id: 21,
      restores_version_label: "v1",
      outcome: "partly_held",
      outcome_note: "shorter, still sharp",
      outcome_state: "partly_held",
    });
    detail.versions[0].labels = labelCounts({ good: 2, bad: 1 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const entry = screen.getAllByTestId("version-entry")[0];
    expect(entry).toHaveTextContent("less bitter, a shorter shot");
    expect(entry).toHaveTextContent("compared to v1");
    expect(entry).toHaveTextContent("2 Good · 1 Bad");
    expect(entry).toHaveTextContent("Restores v1");
    expect(screen.getAllByTestId("version-outcome")[0]).toHaveAttribute(
      "data-state",
      "partly_held",
    );
    // The word comes from the served vocabulary, like every other closed set.
    expect(await screen.findByText("Partly held")).toBeInTheDocument();
    expect(entry).toHaveTextContent("shorter, still sharp");
    // A version with shots offers no prediction editor: the server refuses it.
    expect(screen.queryByRole("button", { name: "Edit prediction" })).not.toBeInTheDocument();
  });

  describe("a grade the agent proposed for a version", () => {
    function withProposal(over: Parameters<typeof outcomeProposal>[0] = {}) {
      const detail = recipeDetail();
      detail.versions[0].version = version({
        id: 22,
        version_major: 2,
        parent_version_id: 21,
        shot_count: 3,
        prediction: "less bitter, a shorter shot",
        outcome_state: "open",
      });
      detail.versions[0].labels = labelCounts({ good: 2, bad: 1 });
      detail.versions[0].outcome_proposal = outcomeProposal(over);
      return detail;
    }

    it("is shown beside the outcome and never as one, with a way into its conversation", () => {
      const detail = withProposal();
      renderWithQueryClient(
        <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
      );

      const outcome = screen.getAllByTestId("version-outcome")[0];
      // The recorded outcome is untouched: it is still open.
      expect(outcome).toHaveAttribute("data-state", "open");
      const line = screen.getByTestId("version-outcome-proposed");
      expect(line).toHaveTextContent("The agent proposed Partly held on 3 counted shots.");
      expect(line).toHaveTextContent("Nothing is recorded until you accept it");
      expect(screen.getByTestId("version-outcome-proposed-link")).toHaveAttribute(
        "href",
        "/chat?thread=9",
      );
    });

    it("says when it differs from what is recorded", () => {
      const detail = withProposal({ outcome: "failed", version_outcome: "held" });
      detail.versions[0].version = {
        ...detail.versions[0].version,
        outcome: "held",
        outcome_state: "held",
      };
      renderWithQueryClient(
        <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
      );
      expect(screen.getByTestId("version-outcome-proposed")).toHaveTextContent(
        "It differs from what is recorded.",
      );
    });

    it("has no link when the conversation it came from is gone", () => {
      const detail = withProposal({ thread_id: null });
      renderWithQueryClient(
        <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
      );
      expect(screen.getByTestId("version-outcome-proposed")).toBeInTheDocument();
      expect(screen.queryByTestId("version-outcome-proposed-link")).not.toBeInTheDocument();
    });

    it("says nothing when no grade is waiting", () => {
      const detail = recipeDetail();
      renderWithQueryClient(
        <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
      );
      expect(screen.queryByTestId("version-outcome-proposed")).not.toBeInTheDocument();
    });
  });

  it("reads a version whose only difference is the brew as 'Brew changed', not as 'Foo → Foo'", () => {
    const detail = recipeDetail();
    // A Recipe brews one profile: the diff the server computes for a version that brews another
    // version of it names no before and after.
    detail.versions[0].changes = [
      {
        field: "profile_version_id",
        label: "Brew changed",
        before: null,
        after: null,
        from_profile: false,
      },
    ];
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const changes = screen.getByTestId("version-changes");
    expect(within(changes).getByTestId("brew-changed")).toHaveTextContent("Brew changed");
    expect(changes).not.toHaveTextContent("→");
    expect(screen.queryByText(/Nothing in the recipe changed/)).not.toBeInTheDocument();
  });

  it("shows no profile on a version: the Recipe's profile is in its header", () => {
    const detail = recipeDetail();
    detail.versions[0].version.profile_label = "9 Bar Espresso";
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    expect(screen.queryByText("9 Bar Espresso")).not.toBeInTheDocument();
  });

  it("links a version's shot count at that version's shots", () => {
    const detail = recipeDetail();
    detail.versions[0].version = version({ id: 22, version_major: 2, shot_count: 3 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // The count beside it is this version's, so the link has to be too.
    expect(screen.getAllByRole("link", { name: /3 shots/ })[0]).toHaveAttribute(
      "href",
      "/shots?recipe=3&version=22",
    );
  });

  it("links each version at the conversation where that change is argued", () => {
    const detail = recipeDetail();
    detail.versions[0].version = version({ id: 22, version_major: 2 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // The version, not the Recipe: there is one conversation per change, and the
    // Chat page opens or continues that one.
    expect(screen.getByRole("link", { name: "Chat about v2" })).toHaveAttribute(
      "href",
      "/chat?recipe=3&version=22",
    );
  });

  it("mutes a version the Recipe went back past, and still shows it", () => {
    const detail = recipeDetail();
    detail.versions[0].dead_end = true;
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const entries = screen.getAllByTestId("version-entry");
    expect(entries[0]).toHaveAttribute("data-dead-end", "yes");
    expect(entries[1]).toHaveAttribute("data-dead-end", "no");
    expect(screen.getByTestId("dead-end")).toBeInTheDocument();
    // Muted, not hidden: it was a real attempt.
    expect(entries[0]).toHaveTextContent("one click finer, chasing the sourness out");
  });

  it("records a prediction while the version has no shots", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      parent_version_id: 21,
      shot_count: 0,
    });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getAllByRole("button", { name: "Add a prediction" })[0]);
    await user.type(screen.getByLabelText("Version prediction"), "less sour");
    await user.selectOptions(screen.getByLabelText("Compared to"), "21");
    await user.click(screen.getByRole("button", { name: "Save the prediction" }));

    await waitFor(() => expect(setVersionPrediction).toHaveBeenCalled());
    expect(setVersionPrediction.mock.calls[0]).toEqual([
      3,
      22,
      { prediction: "less sour", compares_to_version_id: 21 },
    ]);
  });

  describe("the count a recorded outcome rests on", () => {
    function recorded(
      over: Parameters<typeof version>[0],
      labels: Parameters<typeof labelCounts>[0],
    ) {
      const detail = recipeDetail();
      detail.versions[0].version = version({
        id: 22,
        version_major: 2,
        prediction: "less bitter",
        outcome: "inconclusive",
        outcome_state: "inconclusive",
        ...over,
      });
      detail.versions[0].labels = labelCounts(labels);
      return renderWithQueryClient(
        <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
      );
    }

    it("says how many counted shots the outcome was recorded on", () => {
      recorded({ outcome_counted_shots: 1 }, { good: 1 });
      expect(screen.getAllByTestId("outcome-count")[0]).toHaveTextContent("on 1 counted shot");
      expect(screen.getAllByTestId("outcome-count")[0]).not.toHaveTextContent("more counted since");
      expect(screen.getAllByRole("button", { name: "Change the outcome" })[0]).toBeEnabled();
    });

    it("says a grade recorded on no rated shot rests on the curves only", () => {
      recorded({ outcome_counted_shots: 0 }, { unrated: 1 });
      expect(screen.getAllByTestId("outcome-count")[0]).toHaveTextContent(
        "on the curves only, no shot rated",
      );
    });

    it("says nothing about a count that is not known, with the same shots", () => {
      // Half one: with the count known the line is there.
      const first = recorded({ outcome_counted_shots: 1 }, { good: 1 });
      expect(screen.queryAllByTestId("outcome-count")).toHaveLength(1);
      first.unmount();

      recorded({ outcome_counted_shots: null }, { good: 1 });
      expect(screen.queryAllByTestId("outcome-count")).toHaveLength(0);
      expect(screen.getAllByRole("button", { name: "Change the outcome" })[0]).toBeEnabled();
    });

    it("says nothing for an open outcome", () => {
      recorded({ outcome: null, outcome_state: "open", outcome_counted_shots: 1 }, { good: 1 });
      expect(screen.queryAllByTestId("outcome-count")).toHaveLength(0);
    });

    it("says how many were counted since, and offers to grade again", () => {
      recorded({ outcome_counted_shots: 1 }, { good: 1, neutral: 1, bad: 1 });
      expect(screen.getAllByTestId("outcome-count")[0]).toHaveTextContent(
        "on 1 counted shot · 2 more counted since",
      );
      expect(screen.getAllByRole("button", { name: "Grade again" })[0]).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Change the outcome" })).toBeNull();
    });

    it("counts a Neutral shot, and never a discarded or an unrated one", () => {
      recorded({ outcome_counted_shots: 2 }, { good: 1, neutral: 1, discarded: 3, unrated: 2 });
      // Two counted now, two recorded on: nothing since, whatever else is filed.
      expect(screen.getAllByTestId("outcome-count")[0]).toHaveTextContent("on 2 counted shots");
      expect(screen.getAllByTestId("outcome-count")[0]).not.toHaveTextContent("since");
      expect(screen.queryByRole("button", { name: "Grade again" })).toBeNull();
    });

    it("says nothing since when fewer shots count now than it was recorded on", () => {
      recorded({ outcome_counted_shots: 3 }, { good: 1 });
      expect(screen.getAllByTestId("outcome-count")[0]).not.toHaveTextContent("since");
      expect(screen.queryByRole("button", { name: "Grade again" })).toBeNull();
    });

    it("offers Clear alone, not Grade again, when recording is not allowed", () => {
      // Half one: the line says shots were counted since.
      const first = recorded({ outcome_counted_shots: 1 }, { good: 2 });
      expect(screen.getAllByTestId("outcome-count")[0]).toHaveTextContent("1 more counted since");
      first.unmount();

      // Half two: with no prediction the server refuses a record, so the button says Clear.
      recorded({ outcome_counted_shots: 1, prediction: "" }, { good: 2 });
      expect(screen.getAllByTestId("outcome-count")[0]).toHaveTextContent("1 more counted since");
      expect(screen.queryByRole("button", { name: "Grade again" })).toBeNull();
      expect(screen.getAllByRole("button", { name: "Clear the outcome" })[0]).toBeEnabled();
    });

    it("opens the same panel under Grade again and records through the Recipe page's route", async () => {
      const user = setupUser();
      recorded({ outcome_counted_shots: 1, outcome_note: "one shot" }, { good: 3 });

      await user.click(screen.getAllByRole("button", { name: "Grade again" })[0]);
      expect(screen.getByTestId("outcome-choices")).toBeInTheDocument();
      expect(screen.getByLabelText("Why")).toHaveValue("one shot");
      await user.click(await screen.findByRole("button", { name: "Held" }));
      await user.click(screen.getByRole("button", { name: "Save the outcome" }));

      await waitFor(() =>
        expect(setVersionOutcome).toHaveBeenCalledWith(3, 22, {
          outcome: "held",
          note: "one shot",
        }),
      );
    });
  });

  it("will not offer a grade when there is nothing to grade, and says why in text", async () => {
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      prediction: "less bitter",
      outcome_state: "open",
    });
    detail.versions[0].labels = labelCounts({ discarded: 1 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const buttons = screen.getAllByRole("button", { name: "Record the outcome" });
    expect(buttons[0]).toBeDisabled();
    // The reason is text on the page tied to the button, not a `title` on a
    // control nothing can focus.
    const described = document.getElementById(buttons[0].getAttribute("aria-describedby") ?? "");
    expect(described).toHaveTextContent("No shot of this version counts yet");
    expect(described).toHaveTextContent("a discarded, quarantined or incomplete one does not");
    // And on the version that predicted nothing, the reason is the other one.
    const other = document.getElementById(buttons[1].getAttribute("aria-describedby") ?? "");
    expect(other).toHaveTextContent("states no prediction");
  });

  it("offers a grade on the curves alone when a shot counts and none is rated", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      prediction: "less bitter",
      outcome_state: "open",
    });
    detail.versions[0].labels = labelCounts({ unrated: 1, counted: 1 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const trigger = screen.getAllByRole("button", { name: "Record the outcome" })[0];
    expect(trigger).toBeEnabled();
    await user.click(trigger);
    expect(screen.getByTestId("outcome-curves-only")).toHaveTextContent(
      "No shot is rated yet: this outcome will rest on the curves only.",
    );
    expect(screen.getByTestId("outcome-choices")).toBeInTheDocument();
  });

  it("still lets a grade be cleared once its shots are gone", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      prediction: "less bitter",
      outcome: "held",
      outcome_state: "held",
    });
    // The shot that was graded has since been unfiled: the server will still
    // clear the grade, and refuses to change it.
    detail.versions[0].labels = labelCounts();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // Named for what it offers: "Change" would promise a control the server
    // refuses on a version with nothing left to grade.
    const trigger = screen.getAllByRole("button", { name: "Clear the outcome" })[0];
    expect(trigger).toBeEnabled();
    await user.click(trigger);

    expect(screen.getByTestId("outcome-clear-only")).toHaveTextContent("can still be taken back");
    expect(screen.queryByRole("button", { name: "Save the outcome" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));

    await waitFor(() => expect(clearVersionOutcome).toHaveBeenCalledWith(3, 22));
  });

  it("names the group the four grades belong to", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      prediction: "less bitter",
      outcome_state: "open",
    });
    detail.versions[0].labels = labelCounts({ good: 1 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getAllByRole("button", { name: "Record the outcome" })[0]);

    expect(
      await screen.findByRole("group", { name: "How did the prediction turn out?" }),
    ).toBeInTheDocument();
  });

  it("defaults an untouched comparison to the parent, not to nothing", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    // v2, no prediction yet: the stored comparison is null because there is no
    // prediction, and seeding the select from it would save "compared to
    // nothing" without anybody choosing that.
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      parent_version_id: 21,
      shot_count: 0,
    });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getAllByRole("button", { name: "Add a prediction" })[0]);
    expect(screen.getByLabelText("Compared to")).toHaveValue("21");
    await user.type(screen.getByLabelText("Version prediction"), "less sour");
    await user.click(screen.getByRole("button", { name: "Save the prediction" }));

    await waitFor(() => expect(setVersionPrediction).toHaveBeenCalled());
    expect(setVersionPrediction.mock.calls[0][2]).toEqual({
      prediction: "less sour",
      compares_to_version_id: 21,
    });
  });

  it("has nothing to default to on the first version", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions = [detail.versions[1]];
    detail.versions[0].version = version({ id: 21, version_major: 1, shot_count: 0 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getByRole("button", { name: "Add a prediction" }));
    expect(screen.getByLabelText("Compared to")).toHaveValue("");
    await user.type(screen.getByLabelText("Version prediction"), "a clean 1:2");
    await user.click(screen.getByRole("button", { name: "Save the prediction" }));

    await waitFor(() => expect(setVersionPrediction).toHaveBeenCalled());
    expect(setVersionPrediction.mock.calls[0][2]).toEqual({
      prediction: "a clean 1:2",
      compares_to_version_id: null,
    });
  });

  it("keeps a stored 'Nothing' when an existing prediction is edited", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      parent_version_id: 21,
      shot_count: 0,
      prediction: "a clean 1:2",
      compares_to_version_id: null,
    });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getAllByRole("button", { name: "Edit prediction" })[0]);

    // Somebody chose "Nothing" for this one; editing the wording must not
    // quietly move it onto the parent.
    expect(screen.getByLabelText("Compared to")).toHaveValue("");
  });

  it("offers no prediction editor while a grade stands, and says why", async () => {
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      shot_count: 0,
      prediction: "less bitter",
      outcome: "held",
      outcome_state: "held",
    });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // The server answers this write with a conflict, so the button does not
    // pretend otherwise — and the way out is text a reader can reach.
    const button = screen.getByRole("button", { name: "Edit prediction" });
    expect(button).toBeDisabled();
    const described = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(described).toHaveTextContent("Clear the outcome first");
  });

  it("sends an explicit null when the prediction is compared to nothing", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      parent_version_id: 21,
      shot_count: 0,
    });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getAllByRole("button", { name: "Add a prediction" })[0]);
    // Opening the editor moves focus into it: the button that opened it is gone.
    expect(screen.getByLabelText("Version prediction")).toHaveFocus();
    await user.type(screen.getByLabelText("Version prediction"), "  a clean 1:2  ");
    await user.selectOptions(screen.getByLabelText("Compared to"), "");
    await user.click(screen.getByRole("button", { name: "Save the prediction" }));

    await waitFor(() => expect(setVersionPrediction).toHaveBeenCalled());
    // Null, not omitted: omitted would fall back to the parent, which is the
    // opposite of what "Nothing" says. And the text arrives trimmed.
    expect(setVersionPrediction.mock.calls[0][2]).toEqual({
      prediction: "a clean 1:2",
      compares_to_version_id: null,
    });
  });

  it("records, changes and clears an outcome", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      prediction: "less bitter",
      outcome_state: "open",
    });
    detail.versions[0].labels = labelCounts({ good: 1 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getAllByRole("button", { name: "Record the outcome" })[0]);
    await user.click(await screen.findByRole("button", { name: "Held" }));
    await user.type(screen.getByLabelText("Why"), "exactly that");
    await user.click(screen.getByRole("button", { name: "Save the outcome" }));

    await waitFor(() => expect(setVersionOutcome).toHaveBeenCalled());
    expect(setVersionOutcome.mock.calls[0]).toEqual([
      3,
      22,
      { outcome: "held", note: "exactly that" },
    ]);
  });

  it("clears a grade that was already given", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    detail.versions[0].version = version({
      id: 22,
      version_major: 2,
      prediction: "less bitter",
      outcome: "held",
      outcome_state: "held",
    });
    detail.versions[0].labels = labelCounts({ good: 1 });
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getAllByRole("button", { name: "Change the outcome" })[0]);
    await user.click(await screen.findByRole("button", { name: "Clear" }));

    await waitFor(() => expect(clearVersionOutcome).toHaveBeenCalledWith(3, 22));
  });

  it("asks before a roll back and says the machine is not written", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    // Only on an old version: the newest one is where you already are.
    const triggers = screen.getAllByRole("button", { name: "Go back to this version" });
    expect(triggers).toHaveLength(1);

    await user.click(triggers[0]);
    expect(screen.getByTestId("rollback-confirm")).toHaveTextContent(
      "your next change continues from it",
    );
    expect(screen.getByTestId("rollback-confirm")).toHaveTextContent(
      "the next sync puts that on the machine",
    );
    await user.click(screen.getByRole("button", { name: "Go back to v1" }));

    await waitFor(() => expect(rollbackRecipe).toHaveBeenCalled());
    // The note and nothing else: a revert takes no prediction.
    expect(rollbackRecipe.mock.calls[0]).toEqual([3, { to_version_id: 21, note: "" }]);
  });

  it("forgets a note typed and cancelled", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getByRole("button", { name: "Go back to this version" }));
    await user.type(screen.getByLabelText("Why? (optional)"), "changed my mind");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Go back to this version" }));
    expect(screen.getByLabelText("Why? (optional)")).toHaveValue("");
  });

  it("sends the note the person typed, and still no prediction", async () => {
    const user = setupUser();
    const detail = recipeDetail();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    await user.click(screen.getByRole("button", { name: "Go back to this version" }));
    await user.type(screen.getByLabelText("Why? (optional)"), "  too bitter  ");
    await user.click(screen.getByRole("button", { name: "Go back to v1" }));

    await waitFor(() => expect(rollbackRecipe).toHaveBeenCalled());
    expect(rollbackRecipe.mock.calls[0][1]).toEqual({ to_version_id: 21, note: "too bitter" });
    expect(Object.keys(rollbackRecipe.mock.calls[0][1]).sort()).toEqual(["note", "to_version_id"]);
  });
});

describe("VersionTimeline, minor versions", () => {
  it("names each version by its name, never by its ordinal", () => {
    const detail = minorDetail();
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={detail.versions} judgements={detail.judgements} />,
    );

    const entries = screen.getAllByTestId("version-entry");
    expect(entries.map((entry) => entry.querySelector(".font-medium")?.textContent)).toEqual([
      "v1.2",
      "v1.1",
      "v1",
    ]);
    const timeline = screen.getByTestId("version-timeline");
    expect(timeline).toHaveTextContent("compared to v1.1");
    expect(timeline).toHaveTextContent("Chat about v1.2");
    expect(timeline).not.toHaveTextContent(/\bv3\b/);
    expect(timeline).not.toHaveTextContent(/\bv2\b/);
  });
});

/**
 * v1, v1.1, v2, v2.1 made in that order; the Recipe went back to v1.1 (from v2.1)
 * and then made v1.2 from it. Newest made first, the order the server sends.
 */
function revertedLog() {
  const make = (id: number, major: number, minor: number, day: number, parent: number | null) =>
    version({
      id,
      version_major: major,
      version_minor: minor,
      parent_version_id: parent,
      parent_version_label: parent ? `v${parent === 21 ? "1" : parent === 22 ? "1.1" : "2"}` : null,
      created_at: `2026-04-${String(day).padStart(2, "0")}T00:00:00.000Z`,
    });
  const entry = (row: RecipeVersionDetail["version"], dead_end = false): RecipeVersionDetail => ({
    version: row,
    changes: [],
    shots: [],
    dead_end,
    labels: labelCounts(),
  });
  const v12 = { ...make(25, 1, 2, 12, 22), is_current: true };
  return [
    entry(v12),
    entry(make(24, 2, 1, 6, 23), true),
    entry(make(23, 2, 0, 5, 21), true),
    entry(make(22, 1, 1, 3, 21)),
    entry(make(21, 1, 0, 1, null)),
  ];
}

describe("VersionTimeline, the revert line and the current marker", () => {
  it("lists by date: v1.2, the revert, v2.1, v2, v1.1, v1; the marker on v1.2", () => {
    renderWithQueryClient(
      <VersionTimeline
        recipeId={3}
        versions={revertedLog()}
        judgements={{}}
        reverts={[revert({ created_at: "2026-04-10T00:00:00.000Z" })]}
      />,
    );

    const lines = screen.getByTestId("version-timeline").children;
    const names = Array.from(lines).map((li) =>
      li.getAttribute("data-testid") === "revert-entry"
        ? "revert"
        : li.getAttribute("data-version"),
    );
    expect(names).toEqual(["v1.2", "revert", "v2.1", "v2", "v1.1", "v1"]);
    expect(screen.getByTestId("revert-entry")).toHaveTextContent("Went back to v1.1 (from v2.1)");
    // The two versions the Recipe went back past are dimmed, and only they are.
    const dead = Array.from(lines)
      .filter((li) => li.getAttribute("data-dead-end") === "yes")
      .map((li) => li.getAttribute("data-version"));
    expect(dead).toEqual(["v2.1", "v2"]);
    // Exactly one marker, on the version the Recipe is on.
    expect(screen.getAllByTestId("current-version")).toHaveLength(1);
    expect(
      screen.getByTestId("current-version").closest("[data-testid='version-entry']"),
    ).toHaveAttribute("data-version", "v1.2");
  });

  it("names each entry's parent, and the first version none", () => {
    renderWithQueryClient(
      <VersionTimeline recipeId={3} versions={revertedLog()} judgements={{}} reverts={[]} />,
    );

    const parents = screen
      .getAllByTestId("version-entry")
      .map((li) => li.querySelector("[data-testid='version-parent']")?.textContent ?? null);
    expect(parents).toEqual(["from v1.1", "from v2", "from v1", "from v1", null]);
  });

  it("puts the marker where is_current says, not on the newest or the first", () => {
    const log = revertedLog();
    log[0].version = { ...log[0].version, is_current: false };
    log[3].version = { ...log[3].version, is_current: true };
    renderWithQueryClient(<VersionTimeline recipeId={3} versions={log} judgements={{}} />);

    expect(
      screen.getByTestId("current-version").closest("[data-testid='version-entry']"),
    ).toHaveAttribute("data-version", "v1.1");
    // The way back is offered on every version but that one, including the newest.
    const without = screen
      .getAllByTestId("version-entry")
      .filter((li) => li.querySelector("[data-testid='rollback']") === null)
      .map((li) => li.dataset.version);
    expect(without).toEqual(["v1.1"]);
  });

  it("renders in the order served, not by id: ids and creation order disagree", () => {
    // Served newest made first: id 5 was made last, id 9 first of these three.
    const entry = (id: number, major: number, day: number): RecipeVersionDetail => ({
      version: version({
        id,
        version_major: major,
        created_at: `2026-04-0${day}T00:00:00.000Z`,
      }),
      changes: [],
      shots: [],
      dead_end: false,
      labels: labelCounts(),
    });
    renderWithQueryClient(
      <VersionTimeline
        recipeId={3}
        versions={[entry(5, 3, 7), entry(9, 2, 5), entry(7, 1, 2)]}
        judgements={{}}
      />,
    );
    expect(screen.getAllByTestId("version-entry").map((li) => li.dataset.version)).toEqual([
      "v3",
      "v2",
      "v1",
    ]);
  });

  it("offers the way back on every entry but the current one, even the newest", () => {
    const log = revertedLog();
    renderWithQueryClient(<VersionTimeline recipeId={3} versions={log} judgements={{}} />);

    // v1.2 is both the newest and the current: it alone has no button.
    const without = screen
      .getAllByTestId("version-entry")
      .filter((li) => li.querySelector("[data-testid='rollback']") === null)
      .map((li) => li.dataset.version);
    expect(without).toEqual(["v1.2"]);
  });

  it("shows the note a revert carries, and a revert with none shows no note", () => {
    renderWithQueryClient(
      <VersionTimeline
        recipeId={3}
        versions={revertedLog()}
        judgements={{}}
        reverts={[revert({ note: "too bitter" })]}
      />,
    );
    expect(screen.getByTestId("revert-note")).toHaveTextContent("too bitter");
  });

  it("keeps two reverts to the same version as two lines, newest first", () => {
    renderWithQueryClient(
      <VersionTimeline
        recipeId={3}
        versions={revertedLog()}
        judgements={{}}
        reverts={[
          revert({ id: 1, created_at: "2026-04-08T00:00:00.000Z", note: "first" }),
          revert({ id: 2, created_at: "2026-04-09T00:00:00.000Z", note: "second" }),
        ]}
      />,
    );
    expect(screen.getAllByTestId("revert-note").map((n) => n.textContent)).toEqual([
      "second",
      "first",
    ]);
  });
});

describe("VersionTimeline, a Recipe being designed", () => {
  const empty = [
    { version: emptyVersion(), changes: [], shots: [], dead_end: false, labels: labelCounts() },
  ];

  it("reads version 1 as being designed, not as a row of empty fields", () => {
    renderWithQueryClient(
      <VersionTimeline recipeId={6} versions={empty} judgements={{}} designing />,
    );

    const entry = screen.getByTestId("version-entry");
    expect(entry).toHaveAttribute("data-designing", "yes");
    expect(screen.getByTestId("version-being-designed")).toHaveTextContent(
      "being designed — no numbers yet",
    );
    // None of an experiment's furniture: there is no recipe to have predicted,
    // graded or brewed yet.
    expect(entry).not.toHaveTextContent("nothing recorded yet");
    expect(entry).not.toHaveTextContent("No prediction.");
    expect(entry).not.toHaveTextContent("No shots on this version yet.");
    expect(screen.queryByTestId("version-labels")).not.toBeInTheDocument();
    expect(screen.getByTestId("version-chat").querySelector("a")).toHaveAttribute(
      "href",
      "/chat?recipe=6&version=60",
    );
  });

  it("still counts a shot somebody filed on it by hand", () => {
    const withShot = [{ ...empty[0], version: emptyVersion({ shot_count: 1 }) }];
    renderWithQueryClient(
      <VersionTimeline recipeId={6} versions={withShot} judgements={{}} designing />,
    );

    expect(screen.getByTestId("version-labels")).toHaveTextContent("1 shot filed here by hand");
  });

  it("renders a filled version 1 as any version 1, even before the flag has caught up", () => {
    const filled = [{ ...empty[0], version: emptyVersion({ dose_g: 18, grind_setting: "20" }) }];
    renderWithQueryClient(
      <VersionTimeline recipeId={6} versions={filled} judgements={{}} designing />,
    );

    expect(screen.queryByTestId("version-being-designed")).not.toBeInTheDocument();
    expect(screen.getByTestId("version-entry")).toHaveTextContent("18 g in");
  });

  it("leaves an empty version 1 alone on a Recipe that is not being designed", () => {
    // A hand-made "any profile" Recipe with nothing typed is a Recipe, not a design.
    renderWithQueryClient(<VersionTimeline recipeId={6} versions={empty} judgements={{}} />);

    expect(screen.queryByTestId("version-being-designed")).not.toBeInTheDocument();
    expect(screen.getByTestId("version-entry")).toHaveTextContent("nothing recorded yet");
  });
});
