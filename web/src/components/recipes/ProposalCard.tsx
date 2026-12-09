import { ArrowRight, Check, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ApiClientError } from "@/api/client";
import type { FieldChange, RecipeProposal } from "@/api/types";
import { InlineMarkdown } from "@/components/chat/markdown";
import { acceptedMessage, declinedMessage, useTellAgent } from "@/components/chat/tellAgent";
import { ProfileCurve } from "@/components/profiles/ProfileCurve";
import {
  landsOnNewProfile,
  ProfileStandingLine,
  syncKeyOf,
} from "@/components/profiles/ProfileProposalCard";
import { ProposalNameField, useProposalName } from "@/components/profiles/ProposalName";
import { MajorChoice } from "@/components/recipes/MajorChoice";
import { OutcomeBadge } from "@/components/recipes/OutcomeBadge";
import { restsOnWords } from "@/components/recipes/OutcomePanel";
import { useSyncOwner } from "@/components/sync/SyncOwner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDeviceStatus } from "@/hooks/useDeviceStatus";
import { useDraftStanding } from "@/hooks/useDrafts";
import { useDecideProposal } from "@/hooks/useRecipes";
import { notesVerb } from "@/lib/drinks";
import { attempt } from "@/lib/mutations";
import { formatTime } from "@/lib/shots";
import { syncUnavailableWhy } from "@/lib/sync";

/**
 * A change an agent has proposed, and the two buttons that answer it.
 *
 * One component for both places it appears — the conversation it was argued in
 * and the Recipe page's log — because they are the same question, and a person who
 * reads it in one place and answers it in the other must not be shown two
 * different accounts of what is on offer.
 *
 * What it says, in order, is the order the decision is made in: what would
 * change, why, and what that is expected to do. The prediction is the point.
 * A proposal that has already been answered keeps its card and says how it was
 * answered, so scrolling back through a conversation is reading a record rather
 * than a set of live buttons.
 *
 * **A Recipe's first recipe** (`kind: "design"`) is the same question asked about
 * a Recipe that has no recipe yet, and it is drawn as a recipe rather than as a
 * diff: "not set → 18 g" five times over says less than "18 g in, 36 g out".
 * It has no prediction and nothing it is compared to — a version 1 is a
 * baseline, not a change to anything. Its profile is a draft of its own, and
 * accepting the card approves it with version 1 (and, with Writes on, starts
 * the sync that puts it on the machine): while the draft waits, the profile
 * line is the Name field and the profile's curve, and once it is answered the
 * card says where the profile stands, in the server's words.
 *
 * **Going back to an earlier version** (`kind: "rollback"`) writes no version: the
 * Recipe is on that version again. So it has no prediction, nothing it is compared
 * to and no major or minor; its lines are what brewing that version again changes,
 * and once accepted it points at that version's own conversation, where the
 * person carries on.
 */

export type ProposalCardProps = {
  recipeId: number;
  proposal: RecipeProposal;
  /** The Recipe page links into the chat; the chat's own card does not. */
  showThreadLink?: boolean;
  /** A first recipe: the name the agent gave its profile, from its tool result (the chat only). */
  proposedProfileAs?: string | null;
};

/**
 * The reason the server gives when a proposal changes the drink and the agent did not suggest a
 * major version itself (`DRINK_MAJOR_REASON` in the back end). It is the server's own words, not
 * the agent's, so the card says it as a suggestion of the form's, not "the agent suggests". An
 * agent's own reason can never equal it: those are at least `PREDICTION_MIN_CHARS` (20)
 * characters long and this is 17.
 */
export const SERVER_DRINK_REASON = "the drink changes";

/** What the log's diff rows say when a side is missing. The same words. */
function absent(fromProfile: boolean, side: "before" | "after"): string {
  if (fromProfile) return "no temperature stated";
  return side === "before" ? "not set" : "cleared";
}

/**
 * The drink and its notes first, as the sketch has them: what the cup is comes before the
 * numbers that make the shot for it. The server's order is kept for everything else.
 */
function drinkFirst(changes: FieldChange[]): FieldChange[] {
  const rank = (change: FieldChange) =>
    change.field === "drink" ? 0 : change.field === "drink_notes" ? 1 : 2;
  return [...changes].sort((a, b) => rank(a) - rank(b));
}

/**
 * A change of the drink notes, in the person's words: added as `+ "text"`, removed as
 * `− "text"`, changed as the old text struck through and the new one after it.
 */
function NotesChange({ change }: { change: FieldChange }) {
  const verb = notesVerb(change);
  return (
    <>
      <span className="shrink-0 text-muted-foreground">Notes</span>
      {verb === "added" ? (
        <span className="min-w-0 break-words font-medium">+ “{change.after}”</span>
      ) : verb === "removed" ? (
        <span className="min-w-0 break-words line-through opacity-60">− “{change.before}”</span>
      ) : (
        <>
          <span className="min-w-0 break-words line-through opacity-60">“{change.before}”</span>
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words font-medium">“{change.after}”</span>
        </>
      )}
    </>
  );
}

/** Where a waiting first recipe's profile can also be answered on its own. */
const DRAFTS_HREF = "/profiles#staged";

/** How long a turn-down may be, as the route caps it. */
const NOTE_MAX = 500;

/**
 * The recipe a first-recipe card would fill version 1 with, read off its diff.
 *
 * The server draws every proposal as a diff against the version it would
 * change, and for a design that version is empty, so each field's `after` side
 * *is* the recipe. Read from there rather than asked for separately, so the
 * card cannot say something the accept would not write. The server keeps
 * drawing a first recipe against the empty version it filled, so an accepted
 * card still shows the recipe it set.
 */
export function designVersionFields(changes: FieldChange[]) {
  const after = (field: string) => changes.find((change) => change.field === field)?.after ?? null;
  const dose = after("dose_g");
  const target = after("target_yield_g");
  const doseG = dose === null ? Number.NaN : Number.parseFloat(dose);
  const yieldG = target === null ? Number.NaN : Number.parseFloat(target);
  return {
    profile: after("profile_version_id"),
    temperature: after("profile_temperature_c"),
    grind: after("grind_setting"),
    // A grind with no number behind it is words relative to the person's usual
    // setting: nothing anchored a position on this grinder's dial.
    grindIsAbsolute: after("grind_value") !== null,
    dose,
    target,
    ratio: doseG > 0 && yieldG > 0 ? `1:${(yieldG / doseG).toFixed(1)}` : null,
  };
}

/**
 * The first recipe, as the numbers it would put on version 1.
 *
 * The grind is the one figure rendered differently, for the same reason as on
 * the starting-point card: a grind the agent could not anchor on this grinder
 * is words relative to the usual setting, and reading "two finer" as a dial
 * position loses a bag finding out.
 */
function RecipeFigures({
  proposal,
  draftWaiting,
  nameFieldShown,
}: {
  proposal: RecipeProposal;
  /** The card's draft is still a proposal: it can be linked. */
  draftWaiting: boolean;
  /** The profile line is the Name field above the figures instead. */
  nameFieldShown: boolean;
}) {
  const versionFields = designVersionFields(proposal.changes);
  if (proposal.changes.length === 0) return null;
  return (
    <dl className="mb-2 grid gap-x-3 gap-y-1 text-sm sm:grid-cols-2" data-testid="proposal-recipe">
      {nameFieldShown ? null : (
        <Figure label="Profile">
          {versionFields.profile ?? "none named"}
          {proposal.draft_id && draftWaiting ? (
            <>
              {" · "}
              <Link
                to={DRAFTS_HREF}
                className="underline underline-offset-2"
                data-testid="proposal-draft-link"
              >
                a new draft
              </Link>
            </>
          ) : null}
          {versionFields.temperature ? (
            <span className="text-muted-foreground"> · {versionFields.temperature}</span>
          ) : null}
        </Figure>
      )}
      <Figure label="Grind">
        {versionFields.grind ?? "not set"}
        {versionFields.grind && !versionFields.grindIsAbsolute ? (
          <span className="ml-1 text-muted-foreground" data-testid="proposal-grind-relative">
            (relative to your usual setting — nothing anchors a number on your dial)
          </span>
        ) : null}
      </Figure>
      <Figure label="Dose">{versionFields.dose ?? "not set"}</Figure>
      <Figure label="Yield">
        {versionFields.target ?? "not set"}
        {versionFields.ratio ? (
          <span className="text-muted-foreground"> ({versionFields.ratio})</span>
        ) : null}
      </Figure>
    </dl>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 gap-1.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/**
 * What the person does by hand to brew an accepted change, read off its diff.
 *
 * Accepting records a version and sends nothing to the machine, and "nothing
 * is sent" on its own left a person looking for a push that does not exist
 * after a grind change (and the agent, asked, invented one). So the card says
 * what *is* done instead: the grind, the dose and the yield are each set at the
 * grinder or the machine. (A change of brew is a draft of the Recipe's profile, not
 * a proposal.) Read from the same diff the card shows, so the step cannot name a
 * value the accept did not record.
 */
export function handSteps(changes: FieldChange[]): string[] {
  const after = (field: string) => changes.find((change) => change.field === field)?.after;
  const steps: string[] = [];
  // The words win over the number: "2 clicks finer" is what the person dials,
  // and the number is only there when one anchors the words on this grinder.
  const grind = after("grind_setting") ?? after("grind_value");
  if (grind) steps.push(`set the grinder to ${grind}`);
  const dose = after("dose_g");
  if (dose) steps.push(`dose ${dose}`);
  const target = after("target_yield_g");
  if (target) steps.push(`stop at ${target} out`);
  return steps;
}

/** "a", "a and b", "a, b and c". */
function joinSteps(steps: string[]): string {
  if (steps.length <= 1) return steps.join("");
  return `${steps.slice(0, -1).join(", ")} and ${steps[steps.length - 1]}`;
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The line under a waiting change's buttons: what Accept records, what it does
 * not send, and what the person does instead.
 */
export function acceptHint(changes: FieldChange[]): string {
  const steps = handSteps(changes);
  const base =
    "Accepting records a new version of this Recipe. Nothing is sent to the machine either way";
  if (steps.length === 0) return `${base}.`;
  return `${base}: to brew it, you ${joinSteps(steps)} yourself — the profile stays as it is, so there is nothing to push.`;
}

/**
 * How a first recipe was answered.
 *
 * Accepted is the one that has a next step, and the card says where it stands: the Recipe has its
 * version 1 and the profile was approved with it, so the line under it is the profile's own
 * standing, in the server's words (waiting for a sync, syncing, on the machine, or what stopped
 * it). Shots brewed on the profile find the Recipe once it is on the machine and selected.
 */
function DecidedDesign({
  proposal,
  proposedAs,
}: {
  proposal: RecipeProposal;
  proposedAs: string | null;
}) {
  if (proposal.status === "accepted") {
    return (
      <div data-testid="proposal-decided">
        <p className="text-sm">
          Accepted:{" "}
          <Link
            to={`/recipes/${proposal.recipe_id}`}
            className="font-medium underline underline-offset-2"
          >
            version 1
          </Link>{" "}
          is set; shots brewed on its profile are filed here.{" "}
          <span className="text-muted-foreground">{formatTime(proposal.decided_at ?? null)}</span>
        </p>
        {proposal.draft_id ? (
          <ProfileStandingLine draftId={proposal.draft_id} proposedAs={proposedAs} />
        ) : null}
      </div>
    );
  }
  if (proposal.status === "declined") {
    return (
      <p className="text-sm" data-testid="proposal-decided">
        Declined{proposal.decline_note ? `: “${proposal.decline_note}”` : "."} Its draft was
        discarded, unless it had already been put on the machine.
      </p>
    );
  }
  return (
    <p className="text-sm" data-testid="proposal-decided">
      A newer card replaced this one, or version 1 was recorded another way first, so it was never
      applied. Its draft was discarded, unless it had already been put on the machine.
    </p>
  );
}

/**
 * Whether an accept was refused because the card's draft is gone.
 *
 * The one refusal a first recipe has of its own: somebody discarded the draft
 * on the Profiles page, or it was replaced. The card cannot be accepted any
 * more, and the way on is in words — decline it and ask for another — rather
 * than in a toast that has faded by the time anybody reads the card again.
 */
function draftClosed(error: Error | null): boolean {
  return error instanceof ApiClientError && error.code === "PROPOSAL_DRAFT_CLOSED";
}

/**
 * An accepted going-back: the Recipe is on that version again, and the person carries on in that
 * version's own conversation, through the same open-or-continue link the log uses.
 */
function DecidedRollback({ proposal }: { proposal: RecipeProposal }) {
  const label = proposal.to_version_label ?? "";
  return (
    <div className="space-y-1 text-sm" data-testid="proposal-decided">
      <p>
        The Recipe is on {label} again.{" "}
        <span className="text-muted-foreground">on {formatTime(proposal.decided_at ?? null)}</span>
      </p>
      {proposal.to_version_id != null ? (
        <p data-testid="proposal-rollback-chat">
          <Link
            to={`/chat?recipe=${proposal.recipe_id}&version=${proposal.to_version_id}`}
            className="underline underline-offset-2"
          >
            Chat about {label}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function Decided({ proposal }: { proposal: RecipeProposal }) {
  if (proposal.status === "accepted" && proposal.kind === "rollback") {
    return <DecidedRollback proposal={proposal} />;
  }
  if (proposal.status === "accepted") {
    const steps = handSteps(proposal.changes);
    const version = proposal.resulting_version_label ?? "a new version";
    return (
      <div className="space-y-1 text-sm" data-testid="proposal-decided">
        <p>
          Accepted as{" "}
          <Link
            to={`/recipes/${proposal.recipe_id}`}
            className="font-medium underline underline-offset-2"
          >
            {version}
          </Link>{" "}
          <span className="text-muted-foreground">
            on {formatTime(proposal.decided_at ?? null)}
          </span>
        </p>
        {/* The next step is the person's, and nothing else on the screen says
            it: without it, a grind change reads as a push that never came. */}
        {steps.length > 0 ? (
          <p data-testid="proposal-next-step">
            {`Nothing goes to the machine: the profile is unchanged, so there is nothing to push. ${capitalised(joinSteps(steps))} and brew; the next shots on this profile are filed under ${version} by themselves.`}
          </p>
        ) : null}
      </div>
    );
  }
  if (proposal.status === "declined") {
    return (
      <p className="text-sm" data-testid="proposal-decided">
        Declined{proposal.decline_note ? `: “${proposal.decline_note}”` : "."}
      </p>
    );
  }
  return (
    <p className="text-sm" data-testid="proposal-decided">
      Nobody answered it: the Recipe moved on to another version first, so it was never applied.
    </p>
  );
}

export function ProposalCard({
  recipeId,
  proposal,
  showThreadLink = false,
  proposedProfileAs = null,
}: ProposalCardProps) {
  const decide = useDecideProposal();
  // Recipe inside a conversation only: an answer there is also said to the agent —
  // an accept, so it sends the person to a new conversation, and a decline,
  // with the reason, so it does not propose the same thing again.
  const tellAgent = useTellAgent();
  const noteId = useId();
  const fieldId = useId();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  // The person's answer to "Major change", once they have given one. Until
  // then the box shows what the card suggests: major when the agent suggested
  // it, minor otherwise.
  const [majorChoice, setMajorChoice] = useState<boolean | null>(null);
  // The name typed on a first recipe's Name field; `null` until the person touches it.
  const [typedName, setTypedName] = useState<string | null>(null);
  // One accept per press, however fast the second comes.
  const accepting = useRef(false);
  const owner = useSyncOwner();
  const device = useDeviceStatus();
  // The name the agent gave the profile, once the person has accepted it under another.
  const [renamedFrom, setRenamedFrom] = useState<string | null>(null);
  // The card is re-used for whatever proposal it is handed, and a half-typed
  // turn-down must not follow one proposal onto the next. Held in state and
  // reset during render rather than in a ref: StrictMode's double render and a
  // discarded transition both write a ref and then see it equal.
  const [shownFor, setShownFor] = useState(proposal.id);
  if (shownFor !== proposal.id) {
    setShownFor(proposal.id);
    setDeclining(false);
    setNote("");
    setMajorChoice(null);
    setTypedName(null);
    setRenamedFrom(null);
  }
  // What the server said to the last press on this card, before the lists it
  // invalidated have been read again. Shown straight away: on the Recipe page the
  // waiting card leaves the page with that refetch, and the answer — above all
  // "version 1 is set, and the profile is a draft" — would go with it.
  const answered =
    decide.data?.proposal.id === proposal.id && !decide.isPending ? decide.data.proposal : null;
  const shown = answered ?? proposal;
  const waiting = shown.status === "proposed";
  const design = shown.kind === "design";
  const rollback = shown.kind === "rollback";
  const goBackTo = `Go back to ${shown.to_version_label ?? "an earlier version"}`;
  const refusedForDraft =
    design && decide.variables?.proposalId === proposal.id && draftClosed(decide.error);
  const major = majorChoice ?? proposal.suggest_major;
  const resulting = major ? proposal.next_major_label : proposal.next_minor_label;

  // A first recipe approves its profile with it, so the card reads where that profile stands:
  // while the draft still waits, Accept also approves it (and syncs, with Writes on), and a new
  // profile has a Name field. Anything else about the draft was settled elsewhere and is left.
  const draftStanding = useDraftStanding(
    design && waiting ? (shown.draft_id ?? undefined) : undefined,
  );
  const standing = draftStanding.data;
  const draftWaiting = standing?.state === "waiting";
  const namesProfile = draftWaiting && standing !== undefined && landsOnNewProfile(standing);
  const proposedName = standing?.draft.draft_label ?? "";
  const nameText = typedName ?? proposedName;
  const name = useProposalName(shown.draft_id ?? 0, nameText, namesProfile);
  const nameBlocked = namesProfile && (name.problem !== null || name.checking);
  // The click starts a sync only with Writes on and a machine to reach (the top bar's own test).
  const configured = device.data?.configured ?? true;
  const connected = device.data?.connected ?? true;
  const writesOn = draftWaiting && standing?.writes_enabled === true;
  const willSync = writesOn && configured && connected;
  const noSyncWhy = writesOn ? syncUnavailableWhy(configured, connected) : null;
  const acceptWords = design
    ? willSync
      ? "Accept and sync"
      : "Accept"
    : rollback
      ? goBackTo
      : `Accept as ${resulting}`;

  const accept = async () => {
    if (accepting.current || nameBlocked) return;
    accepting.current = true;
    try {
      const result = await attempt(() =>
        decide.mutateAsync({
          recipeId,
          proposalId: proposal.id,
          decision: "accept",
          kind: proposal.kind,
          threadId: proposal.records_outcome?.thread_id ?? proposal.thread_id,
          recordsOutcome: Boolean(proposal.records_outcome),
          // Always said on a change: the box shows an answer, and what is sent is what it shows.
          // Going back writes no version, so it has no box.
          ...(design || rollback ? {} : { major }),
          // The sync reports itself; a first recipe's toast is only the fact that it was accepted.
          quiet: design && willSync,
          // Only for a draft that is still waiting and would be a profile of its own: a name for
          // an answered draft is refused, even the same one.
          ...(namesProfile ? { profileLabel: name.trimmed } : {}),
        }),
      );
      if (!result) return;
      const renamed =
        namesProfile && name.trimmed !== proposedName
          ? { name: name.trimmed, proposedAs: proposedName }
          : undefined;
      if (renamed) setRenamedFrom(renamed.proposedAs);
      const message = acceptedMessage(result, renamed);
      if (message && tellAgent) tellAgent(message);
      // The sync is the person's click on Accept and sync, and only after the accept succeeded.
      if (willSync && result.profile_draft_id != null) {
        await owner.startSync(syncKeyOf(result.profile_draft_id));
      }
    } finally {
      accepting.current = false;
    }
  };

  return (
    <div
      className="rounded-lg border border-primary/40 bg-primary/5 p-3"
      data-testid="proposal-card"
      data-status={shown.status}
      data-kind={shown.kind}
    >
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium text-sm">
          {rollback
            ? goBackTo
            : design
              ? waiting
                ? "Version 1 is waiting for you"
                : "A version 1 that was proposed"
              : waiting
                ? "A change is waiting for you"
                : "A change that was proposed"}
        </span>
        <div className="flex items-center gap-2">
          {waiting && !shown.base_is_current ? (
            // The accept will be refused, and saying so before the press is
            // kinder than the toast that follows it.
            <Badge variant="outline" data-testid="proposal-stale">
              the Recipe has moved on since
            </Badge>
          ) : null}
          <span className="text-muted-foreground text-xs">{formatTime(proposal.created_at)}</span>
        </div>
      </div>

      {!proposal.readable ? (
        <p className="mb-2 text-sm" data-testid="proposal-unreadable">
          The change stored with this proposal cannot be read, so there is nothing to show and
          nothing to accept.
        </p>
      ) : null}

      {design ? (
        <>
          {namesProfile ? (
            <div className="mb-2">
              <ProposalNameField typed={nameText} onChange={setTypedName} problem={name.problem} />
            </div>
          ) : null}
          <RecipeFigures
            proposal={shown}
            draftWaiting={draftWaiting}
            nameFieldShown={namesProfile}
          />
          {draftWaiting && standing?.profile ? (
            <div className="mb-2 min-w-0" data-testid="proposal-profile-curve">
              <ProfileCurve profile={standing.profile} title="Proposed" />
            </div>
          ) : null}
        </>
      ) : proposal.changes.length > 0 ? (
        <>
          {rollback ? (
            <p className="mb-1 text-muted-foreground text-xs">What changes back</p>
          ) : null}
          <ul className="mb-2 flex flex-wrap gap-2" data-testid="proposal-changes">
            {drinkFirst(proposal.changes).map((change) => (
              <li
                key={change.field}
                data-field={change.field}
                className="inline-flex max-w-full items-center gap-1 rounded-md bg-background/70 px-2 py-0.5 text-xs"
              >
                {change.field === "drink_notes" ? (
                  <NotesChange change={change} />
                ) : (
                  <>
                    <span className="text-muted-foreground">{change.label}</span>
                    <span className="tabular-nums line-through opacity-60">
                      {change.before ?? absent(change.from_profile, "before")}
                    </span>
                    <ArrowRight className="size-3" aria-hidden="true" />
                    <span className="font-medium tabular-nums">
                      {change.after ?? absent(change.from_profile, "after")}
                    </span>
                    {change.from_profile ? (
                      <span className="text-muted-foreground">· from the profile</span>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {proposal.reason ? (
        <p className="mb-2 text-sm">
          <InlineMarkdown text={proposal.reason} />
        </p>
      ) : null}

      {/* No prediction on a first recipe: a version 1 is the baseline later
          versions are predicted against, and "compared to nothing" would be
          a line saying so at length. */}
      {design || rollback ? null : (
        <p className="mb-2 text-sm" data-testid="proposal-prediction">
          <span className="text-muted-foreground text-xs">
            Prediction
            {proposal.compares_to_version_label
              ? ` · compared to ${proposal.compares_to_version_label}`
              : " · compared to nothing"}
          </span>
          <br />
          {proposal.prediction}
        </p>
      )}

      {/* Going back takes the profile with it: the version it goes back to may brew another
          version of the Recipe's profile than the active one. */}
      {waiting && rollback && shown.activates_profile_name ? (
        <p className="mb-2 text-sm" data-testid="proposal-activates">
          Also makes {shown.activates_profile_name} {shown.activates_profile_version_label} active
          again: the machine gets it at the next sync with Writes on.
        </p>
      ) : null}

      {/* One click when the grade and the next version come together: the
          agent's grade of the version this change was made to is waiting, and
          accepting this records it first, in the same step. Said before the
          buttons, because that is what the press does beyond the version. */}
      {waiting && !design && shown.records_outcome ? (
        <p className="mb-2 text-sm" data-testid="proposal-records-outcome">
          Accepting also records {shown.records_outcome.version_label}'s outcome:{" "}
          <OutcomeBadge state={shown.records_outcome.outcome} />
          <span className="block text-muted-foreground text-xs">
            as the agent graded it on {restsOnWords(shown.records_outcome.counted_shots)}.
          </span>
        </p>
      ) : null}

      {/* The person's own words told the agent to go on past a version nobody graded:
          said before the buttons, because Accept leaves that version ungraded. */}
      {waiting && !design && shown.skips_grading ? (
        <p className="mb-2 text-sm" data-testid="proposal-skips-grading">
          Accepting leaves the current version ungraded: you said “{shown.skips_grading}”.
          <span className="block text-muted-foreground text-xs">
            You can still grade it on the Recipe page.
          </span>
        </p>
      ) : null}

      {proposal.combined_reason ? (
        <p className="mb-2 text-muted-foreground text-xs" data-testid="proposal-combined">
          Two things move together: {proposal.combined_reason} The prediction cannot say which of
          them did anything.
        </p>
      ) : null}

      {waiting ? (
        <>
          {/* A first recipe fills version 1 whichever way, so it is no major or
              minor of anything; an unreadable change has nothing to name. */}
          {!design && !rollback && proposal.readable ? (
            <div className="mb-2">
              <MajorChoice
                checked={major}
                onChange={setMajorChoice}
                minorLabel={proposal.next_minor_label}
                majorLabel={proposal.next_major_label}
                reason={
                  proposal.suggest_major && proposal.major_reason !== SERVER_DRINK_REASON
                    ? proposal.major_reason
                    : ""
                }
                suggested={
                  proposal.suggest_major && proposal.major_reason === SERVER_DRINK_REASON
                    ? SERVER_DRINK_REASON
                    : ""
                }
                disabled={decide.isPending}
              />
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {/* No Accept on a proposal nobody can read: there is no change to
                record, and the route refuses it. Declining still works, which
                is how it stops being in the way. */}
            {proposal.readable ? (
              <Button
                size="sm"
                // Not `disabled`: a second press of a double click must not drop focus to the
                // page; the guard in `accept` sends one request either way.
                aria-disabled={decide.isPending || nameBlocked}
                className="h-auto min-w-0 max-w-full shrink whitespace-normal text-left aria-disabled:opacity-50"
                data-testid="accept-proposal"
                onMouseDown={(event) => {
                  if (decide.isPending || nameBlocked) event.preventDefault();
                }}
                onClick={() => void accept()}
              >
                <Check className="size-3.5" aria-hidden="true" />
                {acceptWords}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              disabled={decide.isPending}
              aria-expanded={declining}
              aria-controls={noteId}
              onClick={() => setDeclining((open) => !open)}
            >
              <X className="size-3.5" aria-hidden="true" />
              Decline
            </Button>
          </div>

          {/* Rendered always and toggled with `hidden`, so `aria-controls`
              names something a reader can reach. The note is optional and it
              is the useful half of a decline: it is what the next conversation
              is told about what you did not want. */}
          <form
            id={noteId}
            hidden={!declining}
            className="mt-2 space-y-1"
            data-testid="decline-note"
            onSubmit={(event) => {
              event.preventDefault();
              const reason = note.trim();
              void attempt(() =>
                decide.mutateAsync({
                  recipeId,
                  proposalId: proposal.id,
                  decision: "decline",
                  note: reason,
                  kind: proposal.kind,
                  threadId: proposal.thread_id,
                }),
              ).then((result) => {
                if (result && tellAgent) tellAgent(declinedMessage(reason));
              });
            }}
          >
            <label htmlFor={fieldId} className="block text-muted-foreground text-xs">
              Why not? Optional, and the next conversation is told it.
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={fieldId}
                maxLength={NOTE_MAX}
                value={note}
                placeholder="the dose is not the problem"
                className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onChange={(event) => setNote(event.target.value)}
                onKeyDown={(event) => {
                  // Escape closes the field and declines nothing. It stops
                  // here rather than travelling: a card inside a page with its
                  // own Escape handler must not lose a half-typed note to one.
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    setDeclining(false);
                    setNote("");
                  }
                }}
              />
              <Button type="submit" size="sm" variant="outline" disabled={decide.isPending}>
                Decline it
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDeclining(false);
                  setNote("");
                }}
              >
                Cancel
              </Button>
            </div>
          </form>

          {refusedForDraft ? (
            <p className="mt-2 text-destructive text-sm" data-testid="proposal-draft-closed">
              This card's profile draft was discarded or replaced on the Profiles page, so it can no
              longer be accepted. Decline this card and ask the agent for a new one.
            </p>
          ) : null}

          {/* Going back records no new version, so the change's hint does not fit it: the
              lines above say what it does. */}
          {rollback && proposal.readable ? null : (
            <p className="mt-2 text-muted-foreground text-xs">
              {!proposal.readable
                ? "The change stored with this one is damaged and cannot be read, so there is nothing to accept. Decline it and ask in the conversation again."
                : design
                  ? draftWaiting
                    ? `Accepting makes this the Recipe's version 1 and approves its profile, which is switched on. ${
                        !writesOn
                          ? "Writes are off (top bar), so the profile goes to the machine at the first sync after you turn them on"
                          : willSync
                            ? "It also starts a sync"
                            : (noSyncWhy ?? "")
                      }; you select it on the machine yourself.`
                    : "Accepting makes this the Recipe's version 1, with the profile as it stands."
                  : acceptHint(proposal.changes)}
            </p>
          )}
        </>
      ) : design ? (
        <DecidedDesign proposal={shown} proposedAs={renamedFrom ?? proposedProfileAs} />
      ) : (
        <Decided proposal={shown} />
      )}

      {showThreadLink && proposal.thread_id ? (
        <p className="mt-2 text-xs" data-testid="proposal-thread">
          <Link
            to={`/chat?thread=${proposal.thread_id}`}
            className="text-muted-foreground underline underline-offset-2"
          >
            Read the conversation this came from
          </Link>
        </p>
      ) : null}
    </div>
  );
}
