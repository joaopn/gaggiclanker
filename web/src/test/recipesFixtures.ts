import type {
  BeanRow,
  FlavorPicks,
  GrinderRow,
  MeasureSpread,
  OutcomeProposal,
  RecipeDetailData,
  RecipeProposal,
  RecipeRevertRow,
  RecipeRow,
  RecipeTrends,
  RecipeVersionDetail,
  RecipeVersionRow,
  ShotJudgement,
  SimilarRecipe,
  SpreadMeasure,
  StartingPointOption,
  StartingPointRun,
  VersionEvidence,
  Vocabulary,
} from "@/api/types";

/**
 * The shapes the Recipe and judgement components are handed, built once.
 *
 * Hand-written rather than captured from the server, unlike the shot-129
 * fixture: these rows carry no derived numbers — no diagnostics — so
 * there is nothing a recording would prove that a literal does not. What
 * matters is that they match the pydantic models field for field, which the
 * generated types enforce at compile time.
 */

export const vocabulary: Vocabulary = {
  drinks: [
    { value: "espresso", label: "Espresso", covers: "the shot as it comes out, any ratio" },
    { value: "americano", label: "Americano", covers: "topped with hot water (long black too)" },
    {
      value: "cappuccino",
      label: "Cappuccino",
      covers: "a little milk: macchiato, cortado, flat white, cappuccino",
    },
    { value: "latte", label: "Latte", covers: "a lot of milk: latte, iced latte, mocha" },
    { value: "other", label: "Other", covers: "anything else: tonic, affogato, shakerato" },
  ],
  roast_levels: [
    { value: "light", label: "light" },
    { value: "medium-light", label: "medium light" },
    { value: "medium", label: "medium" },
    { value: "medium-dark", label: "medium dark" },
    { value: "dark", label: "dark" },
  ],
  processes: [
    { value: "washed", label: "washed" },
    { value: "natural", label: "natural" },
    { value: "honey", label: "honey" },
    { value: "anaerobic", label: "anaerobic" },
    { value: "other", label: "other" },
  ],
  burr_types: [
    { value: "conical", label: "conical" },
    { value: "flat", label: "flat" },
    { value: "unknown", label: "unknown" },
  ],
  step_units: [
    { value: "clicks", label: "clicks" },
    { value: "numbers_lower_finer", label: "numbers (lower is finer)" },
    { value: "numbers_lower_coarser", label: "numbers (lower is coarser)" },
    { value: "microns", label: "microns" },
    { value: "free", label: "free" },
  ],
  balances: [
    { value: "sour", label: "Sour" },
    { value: "balanced", label: "Balanced" },
    { value: "bitter", label: "Bitter" },
  ],
  rating_bands: [
    { value: "good", label: "Good" },
    { value: "neutral", label: "Neutral" },
    { value: "bad", label: "Bad" },
  ],
  origins: [
    { value: "manual", label: "You changed it" },
    { value: "analysis", label: "From an analysis" },
    { value: "chat", label: "From the chat" },
    { value: "starting_point", label: "From the starting-point wizard" },
  ],
  version_outcomes: [
    { value: "held", label: "Held" },
    { value: "partly_held", label: "Partly held" },
    { value: "failed", label: "Failed" },
    { value: "inconclusive", label: "Inconclusive" },
  ],
  // The eight measures the spread and the evidence are reported per, with the
  // unit each one is read in — the server's list, not a copy typed here.
  spread_measures: [
    { value: "shot_time_s", label: "Shot time", unit: "s", decimals: 1, difference_decimals: 2 },
    {
      value: "cup_first_drip_s",
      label: "First drip",
      unit: "s",
      decimals: 1,
      difference_decimals: 2,
    },
    {
      value: "first_drip_s",
      label: "First puck flow",
      unit: "s",
      decimals: 1,
      difference_decimals: 2,
    },
    { value: "yield_g", label: "Yield", unit: "g", decimals: 1, difference_decimals: 2 },
    {
      value: "peak_pressure_bar",
      label: "Peak pressure",
      unit: "bar",
      decimals: 2,
      difference_decimals: 3,
    },
    {
      value: "cup_flow_g_s",
      label: "Cup flow",
      unit: "g/s",
      decimals: 2,
      difference_decimals: 3,
    },
    {
      value: "brew_flow_ml_s",
      label: "Puck flow",
      unit: "ml/s",
      decimals: 2,
      difference_decimals: 3,
    },
    { value: "rating", label: "Rating", unit: "", decimals: 1, difference_decimals: 2 },
  ],
  outcome_states: [
    { value: "no_prediction", label: "No prediction" },
    { value: "open", label: "Open" },
    { value: "held", label: "Held" },
    { value: "partly_held", label: "Partly held" },
    { value: "failed", label: "Failed" },
    { value: "inconclusive", label: "Inconclusive" },
  ],
  // The shot styles, served from the same endpoint for the same reason: the
  // Knowledge page renders these words.
  shot_styles: [
    { value: "classic", label: "Classic" },
    { value: "bloom", label: "Bloom" },
    { value: "lever", label: "Lever" },
  ],
  rule_categories: [
    { value: "dial_in_order", label: "dial in order" },
    { value: "increments", label: "increments" },
  ],
  rule_confidences: [
    { value: "expert", label: "Expert heuristic" },
    { value: "calibrated", label: "Calibrated on real shots" },
  ],
  // A slice of the wheel, not all 110 notes: every tier, a category whose
  // group and category share a label, and a group with no notes outside it.
  flavor_wheel: [
    {
      value: "floral",
      label: "Floral",
      children: [
        { value: "floral.black_tea", label: "Black tea", children: [] },
        {
          value: "floral.floral",
          label: "Floral",
          children: [{ value: "floral.floral.jasmine", label: "Jasmine", children: [] }],
        },
      ],
    },
    {
      value: "fruity",
      label: "Fruity",
      children: [
        {
          value: "fruity.berry",
          label: "Berry",
          children: [
            { value: "fruity.berry.blackberry", label: "Blackberry", children: [] },
            { value: "fruity.berry.raspberry", label: "Raspberry", children: [] },
          ],
        },
        {
          value: "fruity.citrus_fruit",
          label: "Citrus fruit",
          children: [{ value: "fruity.citrus_fruit.lemon", label: "Lemon", children: [] }],
        },
      ],
    },
    {
      value: "sour_fermented",
      label: "Sour/Fermented",
      children: [
        {
          value: "sour_fermented.sour",
          label: "Sour",
          children: [
            { value: "sour_fermented.sour.citric_acid", label: "Citric acid", children: [] },
          ],
        },
      ],
    },
    {
      value: "other",
      label: "Other",
      children: [
        {
          value: "other.chemical",
          label: "Chemical",
          children: [
            { value: "other.chemical.bitter", label: "Bitter", children: [] },
            { value: "other.chemical.salty", label: "Salty", children: [] },
          ],
        },
      ],
    },
    {
      value: "nutty_cocoa",
      label: "Nutty/Cocoa",
      children: [
        {
          value: "nutty_cocoa.cocoa",
          label: "Cocoa",
          children: [{ value: "nutty_cocoa.cocoa.chocolate", label: "Chocolate", children: [] }],
        },
      ],
    },
    {
      value: "sweet",
      label: "Sweet",
      children: [
        {
          value: "sweet.brown_sugar",
          label: "Brown sugar",
          children: [{ value: "sweet.brown_sugar.honey", label: "Honey", children: [] }],
        },
        { value: "sweet.vanilla", label: "Vanilla", children: [] },
      ],
    },
  ],
};

/** What the shot panel offers, in wheel order: a short list per row. */
export function flavorPicks(overrides: Partial<FlavorPicks> = {}): FlavorPicks {
  return {
    taste: ["fruity.berry", "other.chemical.bitter", "nutty_cocoa.cocoa.chocolate"],
    aroma: ["floral", "fruity.berry"],
    ...overrides,
  };
}

export function bean(overrides: Partial<BeanRow> = {}): BeanRow {
  return {
    id: 1,
    name: "Ethiopia Guji",
    roaster: "Hasbean",
    origin: "Ethiopia",
    process: "natural",
    roast_level: "light",
    decaf: false,
    acidity: null,
    intensity: null,
    sweetness: null,
    description: "blueberry, jasmine",
    notes: "",
    archived: false,
    created_at: "2026-04-01T00:00:00.000Z",
    recipe_count: 1,
    ...overrides,
  };
}

export function grinder(overrides: Partial<GrinderRow> = {}): GrinderRow {
  return {
    id: 1,
    name: "Niche Zero",
    model: "NZ",
    burr_type: "conical",
    step_unit: "numbers_lower_finer",
    notes: "",
    created_at: "2026-04-01T00:00:00.000Z",
    recipe_count: 1,
    ...overrides,
  };
}

export function recipeRow(overrides: Partial<RecipeRow> = {}): RecipeRow {
  return {
    id: 3,
    name: "Guji on the Niche",
    bean_id: 1,
    bean_name: "Ethiopia Guji",
    grinder_id: 1,
    grinder_name: "Niche Zero",
    archived: false,
    designing: false,
    created_at: "2026-04-02T00:00:00.000Z",
    current_version_id: 22,
    current_version_label: "v2",
    drink: null,
    drink_notes: "",
    next_minor_label: "v2.1",
    next_major_label: "v3",
    version_count: 2,
    shot_count: 4,
    profile_version_id: 7,
    board_id: 1,
    profile_label: "9 Bar Espresso",
    ...overrides,
  };
}

/**
 * "v1", "v1.1": the server's label, spelled here only so a fixture that states
 * its numbers gets the name the server would serve with them.
 */
function labelOf(major: number, minor: number): string {
  return minor === 0 ? `v${major}` : `v${major}.${minor}`;
}

export function version(overrides: Partial<RecipeVersionRow> = {}): RecipeVersionRow {
  // The label follows the major and minor a test states, as the server's does.
  const major = overrides.version_major ?? 1;
  const minor = overrides.version_minor ?? 0;
  return {
    id: 21,
    recipe_id: 3,
    version_major: major,
    version_minor: minor,
    version_label: labelOf(major, minor),
    parent_version_id: null,
    parent_version_label: null,
    is_current: false,
    profile_version_id: 7,
    profile_label: "9 Bar Espresso",
    grind_setting: "22",
    grind_value: 22,
    dose_g: 18,
    target_yield_g: 36,
    drink: null,
    drink_notes: "",
    profile_temperature_c: 93,
    intent: "",
    origin: "manual",
    origin_analysis_id: null,
    prediction: "",
    compares_to_version_id: null,
    compares_to_version_label: null,
    restores_version_id: null,
    restores_version_label: null,
    prediction_at: null,
    outcome: null,
    outcome_note: "",
    outcome_at: null,
    outcome_state: "no_prediction",
    created_at: "2026-04-02T00:00:00.000Z",
    shot_count: 2,
    ...overrides,
  };
}

export function judgement(overrides: Partial<ShotJudgement> = {}): ShotJudgement {
  return {
    shot_id: 1,
    rating: 4,
    balance: "sour",
    taste_notes: ["sour_fermented.sour"],
    aroma_notes: ["fruity.berry"],
    dose_in_g: 18,
    dose_out_g: 36,
    notes: "sharp at the end",
    discarded: false,
    seeded_from_device_note: false,
    device_synced_at: null,
    updated_at: "2026-04-03T08:00:00.000Z",
    ratio: 2,
    ...overrides,
  };
}

export function recipeDetail(overrides: Partial<RecipeDetailData> = {}): RecipeDetailData {
  return {
    recipe: recipeRow(),
    versions: [
      {
        version: version({
          id: 22,
          version_major: 2,
          is_current: true,
          parent_version_id: 21,
          parent_version_label: "v1",
          grind_setting: "21",
          grind_value: 21,
          intent: "one click finer, chasing the sourness out",
        }),
        changes: [
          {
            field: "grind_setting",
            label: "Grind",
            before: "22",
            after: "21",
            from_profile: false,
          },
        ],
        shots: [],
        dead_end: false,
        labels: labelCounts(),
        outcome_proposal: null,
      },
      {
        version: version(),
        changes: [],
        shots: [],
        dead_end: false,
        labels: labelCounts(),
        outcome_proposal: null,
      },
    ],
    judgements: {},
    track_record: trackRecord(),
    spread: spreadReport(),
    rollback_target_version_id: null,
    reverts: [],
    proposal: null,
    outcome_proposal: null,
    pins: [],
    ...overrides,
  };
}

export function proposal(overrides: Partial<RecipeProposal> = {}): RecipeProposal {
  return {
    id: 5,
    recipe_id: 3,
    kind: "change",
    thread_id: 9,
    base_version_id: 22,
    base_version_label: "v2",
    base_is_current: true,
    changes: [
      { field: "dose_g", label: "Dose", before: "18 g", after: "18.5 g", from_profile: false },
    ],
    changed: ["the dose"],
    readable: true,
    reason: "Half a gram more, to carry the finish.",
    prediction: "Compared to v2: a touch more body and no slower.",
    compares_to_version_id: 22,
    compares_to_version_label: "v2",
    combined_reason: "",
    suggest_major: false,
    major_reason: "",
    next_minor_label: "v2.1",
    next_major_label: "v3",
    status: "proposed",
    decline_note: "",
    resulting_version_id: null,
    resulting_version_label: null,
    records_outcome: null,
    skips_grading: null,
    created_at: "2026-03-01T09:00:00.000Z",
    decided_at: null,
    ...overrides,
  };
}

/** A grade an agent proposed for v2 of Recipe 3 that nobody has answered. */
export function outcomeProposal(overrides: Partial<OutcomeProposal> = {}): OutcomeProposal {
  const row: Omit<OutcomeProposal, "version_counted_now"> = {
    id: 11,
    recipe_id: 3,
    recipe_version_id: 22,
    version_label: "v2",
    thread_id: 9,
    outcome: "partly_held",
    note: "Time held at 31 s against 28 s; the sourness did not move.",
    counted_shots: 3,
    counted_shots_now: 3,
    status: "proposed",
    recorded_outcome: null,
    decision_note: "",
    version_outcome: null,
    version_outcome_note: "",
    version_outcome_counted_shots: null,
    version_has_prediction: true,
    newest_for_version: true,
    created_at: "2026-03-01T09:00:00.000Z",
    decided_at: null,
    ...overrides,
  };
  // The version's counted shots, rated or not, default to its rated ones; a test pins a
  // different number by passing it.
  return { ...row, version_counted_now: overrides.version_counted_now ?? row.counted_shots_now };
}

/** A Recipe still being designed: a bean and a grinder, and a version 1 with no recipe. */
export function designingRecipe(overrides: Partial<RecipeRow> = {}): RecipeRow {
  return recipeRow({
    id: 6,
    name: "Ethiopia Guji (Niche Zero)",
    designing: true,
    design_brief: {
      fork_profile_version_id: 7,
      usual_grind: "22",
      goal: "more body",
      grind_setting: "",
      drink_notes: "",
    },
    current_version_id: 60,
    current_version_label: "v1",
    version_count: 1,
    shot_count: 0,
    profile_version_id: null,
    board_id: null,
    profile_label: null,
    ...overrides,
  });
}

/** The version 1 of a Recipe being designed, before anything has filled it. */
export function emptyVersion(overrides: Partial<RecipeVersionRow> = {}): RecipeVersionRow {
  return version({
    id: 60,
    recipe_id: 6,
    profile_version_id: null,
    profile_label: null,
    grind_setting: null,
    grind_value: null,
    dose_g: null,
    target_yield_g: null,
    profile_temperature_c: null,
    shot_count: 0,
    ...overrides,
  });
}

/** The Recipe page of a Recipe being designed, with nothing proposed yet. */
export function designingDetail(overrides: Partial<RecipeDetailData> = {}): RecipeDetailData {
  return recipeDetail({
    recipe: designingRecipe(),
    versions: [
      { version: emptyVersion(), changes: [], shots: [], dead_end: false, labels: labelCounts() },
    ],
    spread: [],
    ...overrides,
  });
}

/**
 * A Recipe's first recipe, waiting: drawn by the server as a diff against the
 * empty version 1, so every field's `after` side is the recipe itself.
 */
export function designProposal(overrides: Partial<RecipeProposal> = {}): RecipeProposal {
  return proposal({
    id: 8,
    recipe_id: 6,
    kind: "design",
    draft_id: 14,
    thread_id: 12,
    base_version_id: 60,
    base_version_label: "v1",
    changes: [
      {
        field: "profile_version_id",
        label: "Profile",
        before: null,
        after: "Guji Bloom",
        from_profile: false,
      },
      { field: "grind_setting", label: "Grind", before: null, after: "20", from_profile: false },
      {
        field: "grind_value",
        label: "Grind value",
        before: null,
        after: "20",
        from_profile: false,
      },
      { field: "dose_g", label: "Dose", before: null, after: "18 g", from_profile: false },
      {
        field: "target_yield_g",
        label: "Target yield",
        before: null,
        after: "40 g",
        from_profile: false,
      },
      {
        field: "profile_temperature_c",
        label: "Temperature",
        before: null,
        after: "94 °C",
        from_profile: true,
      },
    ],
    changed: ["the profile", "the grind", "the dose", "the target yield"],
    reason: "A bloom to open up a light natural, a longer ratio for sweetness.",
    prediction: "",
    compares_to_version_id: null,
    compares_to_version_label: null,
    ...overrides,
  });
}

/**
 * Going back from v2 of Recipe 3 to v1.1, waiting: the lines are v1.1 against v2, it writes no
 * version, and nothing on the profile list moves unless a test says so.
 */
export function rollbackProposal(overrides: Partial<RecipeProposal> = {}): RecipeProposal {
  return proposal({
    id: 15,
    kind: "rollback",
    to_version_id: 21,
    to_version_label: "v1.1",
    changes: [
      { field: "grind_setting", label: "Grind", before: "20", after: "22", from_profile: false },
    ],
    changed: [],
    reason: "v1.1 was the sweetest cup; the finer grind since only added bitterness.",
    prediction: "",
    compares_to_version_id: null,
    compares_to_version_label: null,
    activates_profile_name: null,
    activates_profile_version_id: null,
    activates_profile_version_label: null,
    ...overrides,
  });
}

export function labelCounts(
  overrides: Partial<RecipeVersionDetail["labels"]> = {},
): RecipeVersionDetail["labels"] {
  const filed = { good: 0, neutral: 0, bad: 0, discarded: 0, unrated: 0, ...overrides };
  // Counted (not discarded, quarantined or incomplete) defaults to every shot that is not
  // discarded; a test pins a different number by passing it.
  return {
    counted: filed.good + filed.neutral + filed.bad + filed.unrated,
    ...filed,
  };
}

export function trackRecord(
  overrides: Partial<RecipeDetailData["track_record"]> = {},
): RecipeDetailData["track_record"] {
  return {
    no_prediction: 0,
    open: 0,
    held: 0,
    partly_held: 0,
    failed: 0,
    inconclusive: 0,
    graded: 0,
    ...overrides,
  };
}

/** One line of the Spread block. Nothing recorded and nothing repeated by default. */
export function measureSpread(
  measure: SpreadMeasure,
  floor: number,
  overrides: Partial<MeasureSpread> = {},
): MeasureSpread {
  return {
    measure,
    value: null,
    measured: false,
    shots: 0,
    degrees_of_freedom: 0,
    recorded: 0,
    floor,
    ...overrides,
  };
}

/**
 * A Recipe's spread: shot time measured, first drip recorded but never repeated,
 * and the three the archive holds nothing for.
 *
 * The three states a line can be in, in one fixture, because the page's job is
 * to tell them apart: a measured number with its basis, "not measured yet" with
 * the floor that stands in for it, and a measure that is left out entirely.
 */
export function spreadReport(
  overrides: Partial<Record<SpreadMeasure, Partial<MeasureSpread>>> = {},
) {
  const base: Array<[SpreadMeasure, number, Partial<MeasureSpread>]> = [
    [
      "shot_time_s",
      2,
      { value: 1.8, measured: true, shots: 9, degrees_of_freedom: 5, recorded: 9 },
    ],
    ["cup_first_drip_s", 1, {}],
    ["first_drip_s", 1, { recorded: 4 }],
    ["yield_g", 1, { value: 0.4, shots: 4, degrees_of_freedom: 2, recorded: 4 }],
    ["peak_pressure_bar", 0.3, {}],
    ["cup_flow_g_s", 0.2, {}],
    ["brew_flow_ml_s", 0.2, {}],
    ["rating", 0.5, { value: 0.5, measured: true, shots: 9, degrees_of_freedom: 5, recorded: 9 }],
  ];
  return base.map(([measure, floor, preset]) =>
    measureSpread(measure, floor, { ...preset, ...(overrides[measure] ?? {}) }),
  );
}

/** A version's evidence: this version's shots against the compared version's. */
export function evidence(overrides: Partial<VersionEvidence> = {}): VersionEvidence {
  return {
    version_id: 22,
    compares_to_version_id: 21,
    measures: [
      {
        measure: "shot_time_s",
        this: { mean: 34.2, n: 3 },
        other: { mean: 29.1, n: 4 },
        difference: 5.13,
        verdict: "beyond",
        yardstick: 2.41,
      },
      {
        measure: "first_drip_s",
        this: { mean: 6.4, n: 3 },
        other: { mean: 6.1, n: 4 },
        difference: 0.28,
        verdict: "inside",
        yardstick: 1,
      },
      {
        measure: "yield_g",
        this: { mean: 36.2, n: 3 },
        other: { mean: 36, n: 4 },
        difference: 0.17,
        verdict: "inside",
        yardstick: 1,
      },
      {
        measure: "peak_pressure_bar",
        this: { mean: null, n: 0 },
        other: { mean: null, n: 0 },
        difference: null,
        verdict: "no_data",
        yardstick: null,
      },
      {
        measure: "brew_flow_ml_s",
        this: { mean: null, n: 0 },
        other: { mean: null, n: 0 },
        difference: null,
        verdict: "no_data",
        yardstick: null,
      },
      {
        measure: "rating",
        this: { mean: 4.3, n: 3 },
        other: { mean: 3, n: 4 },
        difference: 1.33,
        verdict: "beyond",
        yardstick: 0.5,
      },
    ],
    this: {
      version_id: 22,
      version_label: "v2",
      shots: 3,
      sour: 0,
      balanced: 2,
      bitter: 1,
      good: 2,
      neutral: 0,
      bad: 1,
      unrated: 0,
    },
    other: {
      version_id: 21,
      version_label: "v1",
      shots: 4,
      sour: 3,
      balanced: 1,
      bitter: 0,
      good: 0,
      neutral: 0,
      bad: 3,
      unrated: 1,
    },
    ...overrides,
  };
}

export function trends(overrides: Partial<RecipeTrends> = {}): RecipeTrends {
  return {
    recipe_id: 3,
    versions: [
      {
        recipe_version_id: 21,
        version_label: "v1",
        intent: "",
        origin: "manual",
        created_at: "2026-04-02T00:00:00.000Z",
        shots: 2,
        counted_shots: 2,
        averaged_over: { duration_s: 2, yield_g: 0, ratio: 2, rating: 2, first_drip_s: 0 },
        avg_duration_s: 27,
        avg_ratio: 2,
        avg_rating: 3,
      },
      {
        recipe_version_id: 22,
        version_label: "v2",
        intent: "one click finer",
        origin: "manual",
        created_at: "2026-04-03T00:00:00.000Z",
        shots: 2,
        counted_shots: 2,
        averaged_over: { duration_s: 2, yield_g: 0, ratio: 2, rating: 2, first_drip_s: 0 },
        avg_duration_s: 29,
        avg_ratio: 2,
        avg_rating: 5,
      },
    ],
    shots: [
      point(1, 21, 1, { rating: 3 }),
      point(2, 21, 1, { rating: null }),
      point(3, 22, 2, { rating: 5 }),
      point(4, 22, 2, { rating: 5 }),
    ],
    ...overrides,
  };
}

export function point(
  id: number,
  versionId: number,
  versionNo: number,
  overrides: Partial<RecipeTrends["shots"][number]> = {},
): RecipeTrends["shots"][number] {
  return {
    shot_id: id,
    device_id: String(id).padStart(6, "0"),
    recipe_version_id: versionId,
    version_label: `v${versionNo}`,
    started_at: "2026-04-03T08:00:00.000Z",
    duration_s: 28,
    ratio: 2,
    rating: 4,
    ...overrides,
  };
}

// ── the starting-point wizard ───────────────────────────────────────

export function similarRecipe(overrides: Partial<SimilarRecipe> = {}): SimilarRecipe {
  return {
    recipe_id: 3,
    recipe_name: "Kenya AA on the Niche",
    recipe_version_id: 21,
    version_label: "v1",
    created_at: "2026-03-01T00:00:00.000Z",
    score: 8.2,
    attribute_score: 6,
    outcome_score: 2.2,
    roast_match: "same",
    process_match: true,
    origin_match: true,
    decaf_match: true,
    bean_id: 2,
    bean_name: "Kenya AA",
    roast_level: "light",
    process: "washed",
    origin: "Kenya",
    decaf: false,
    grinder_id: 1,
    grinder_name: "Niche Zero",
    grind_setting: "21",
    grind_value: 21,
    dose_g: 18,
    target_yield_g: 45,
    drink: null,
    drink_notes: "",
    profile_temperature_c: 94,
    ratio: 2.5,
    profile_version_id: 7,
    profile_label: "9 Bar Espresso",
    outcome: {
      shots: 5,
      mean_rating: 4.4,
      mean_ratio: 2.5,
      mean_duration_s: 28,
    },
    ...overrides,
  };
}

/** One option, `recommended` unless told otherwise. */
export function startingPointOption(
  overrides: Partial<StartingPointOption> = {},
): StartingPointOption {
  return {
    option: "recommended",
    headline: "Start here: 1:2.5 at 94 °C, two finer",
    grind_setting: "20",
    grind_is_absolute: true,
    grind_note: "Two numbers finer than your usual 22.",
    dose_g: 18,
    yield_g: 45,
    ratio: 2.5,
    temperature_c: 94,
    profile_version_id: null,
    profile: null,
    profile_note: "",
    rationale: "Light roasts run 93-96 °C and 1:2 to 1:3.",
    rules_used: ["light"],
    excerpts_used: [],
    similar_recipe_version_ids: [21],
    ...overrides,
  };
}

/**
 * A finished run. `status` and `output` are the two fields every test touches:
 * the wizard polls the first and renders the second.
 */
export function startingPointRun(overrides: Partial<StartingPointRun> = {}): StartingPointRun {
  return {
    id: 11,
    bean_id: 1,
    bean_name: "Ethiopia Guji",
    grinder_id: 1,
    grinder_name: "Niche Zero",
    usual_grind: "22",
    dose_hint_g: null,
    provider: "fake",
    model: "fixture-model",
    prompt_name: "starting_point",
    prompt_version: "1",
    input: {},
    output: {
      summary: "A light washed Kenyan.",
      questions_for_user: ["What do you normally grind espresso at?"],
      options: [
        startingPointOption({ option: "conservative", headline: "Safe: 1:2 at 93 °C" }),
        startingPointOption(),
        startingPointOption({ option: "adventurous", headline: "Push it: 1:3 at 95 °C" }),
      ],
    },
    usage: null,
    status: "ok",
    error: null,
    llm_call_id: null,
    accepted_option: null,
    accepted_recipe_id: null,
    accepted_recipe_version_id: null,
    accepted_draft_id: null,
    accepted_at: null,
    created_at: "2026-04-02T00:00:00.000Z",
    finished_at: "2026-04-02T00:00:30.000Z",
    ...overrides,
  };
}

/** One time a Recipe went back to an earlier version, as the Recipe page serves it. */
export function revert(overrides: Partial<RecipeRevertRow> = {}): RecipeRevertRow {
  return {
    id: 1,
    recipe_id: 3,
    from_version_id: 24,
    from_version_label: "v2.1",
    to_version_id: 22,
    to_version_label: "v1.1",
    note: "",
    created_at: "2026-04-10T00:00:00.000Z",
    ...overrides,
  };
}

/**
 * A Recipe whose current version is v1.2 but is its third version: two dial-in
 * changes after v1. The screens that name versions are tested against it, so a
 * screen that still counted versions would say "v3" and fail.
 */
export function minorDetail(): RecipeDetailData {
  const one = version({ id: 21, version_major: 1 });
  const oneOne = version({
    id: 22,
    version_major: 1,
    version_minor: 1,
    parent_version_id: 21,
    parent_version_label: "v1",
    grind_setting: "21",
    grind_value: 21,
  });
  const oneTwo = version({
    id: 23,
    version_major: 1,
    version_minor: 2,
    is_current: true,
    parent_version_id: 22,
    parent_version_label: "v1.1",
    grind_setting: "20",
    grind_value: 20,
    prediction: "Compared to v1.1: a second longer, less sour.",
    compares_to_version_id: 22,
    compares_to_version_label: "v1.1",
    outcome_state: "open",
    shot_count: 0,
  });
  const entry = (row: RecipeVersionRow, before: string | null, after: string | null) => ({
    version: row,
    changes:
      before === null
        ? []
        : [{ field: "grind_setting", label: "Grind", before, after, from_profile: false }],
    shots: [],
    dead_end: false,
    labels: labelCounts(),
  });
  return recipeDetail({
    recipe: recipeRow({
      current_version_id: 23,
      current_version_label: "v1.2",
      next_minor_label: "v1.3",
      next_major_label: "v2",
      version_count: 3,
    }),
    versions: [entry(oneTwo, "21", "20"), entry(oneOne, "22", "21"), entry(one, null, null)],
  });
}
