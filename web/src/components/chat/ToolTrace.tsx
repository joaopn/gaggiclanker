import { ChevronDown, ChevronRight, Loader2, TriangleAlert, Wrench } from "lucide-react";
import { useId, useState } from "react";
import { ProposeCard, proposalFrom } from "@/components/chat/ProposeCard";
import { Badge } from "@/components/ui/badge";
import type { TraceEntry } from "@/hooks/useChat";
import { currentToolName } from "@/lib/legacyTools";
import { tracePhrase } from "@/lib/toolWords";

/**
 * What the model actually did, between the question and the answer.
 *
 * Reading calls fold into one line ("Looked at shot 412, the Recipe") because the
 * trace is the thing that makes an answer checkable and also the thing nobody
 * wants to read every time. The line still says what it hides: failed calls and
 * calls with no result are counted on it. What is *never* folded is a call that
 * proposes: it keeps its own row, labelled "proposal", with its card under it,
 * because a reader skimming past must not miss that something was written.
 */

export type ToolTraceProps = {
  entries: TraceEntry[];
  /** Tool name -> permission class, from `GET /api/chat/tools`. */
  permissions: Record<string, string>;
  /** Shown while the calls are still arriving. */
  live?: boolean;
};

export function ToolTrace({ entries, permissions, live = false }: ToolTraceProps) {
  if (entries.length === 0) return null;

  // A call proposes by its permission class or by what it produced: the tool
  // list may not know a tool (an old conversation, a tool since renamed), but a
  // card the output yields is a write somebody still has to decide about.
  const folded: TraceEntry[] = [];
  const proposing: TraceEntry[] = [];
  for (const entry of entries) {
    const permission = permissions[currentToolName(entry.name)] ?? "read";
    (permission === "propose" || proposalFrom(entry) !== null ? proposing : folded).push(entry);
  }

  return (
    <ul className="space-y-1" data-testid="tool-trace">
      {folded.length > 0 ? <FoldedCalls entries={folded} live={live} /> : null}
      {proposing.map((entry) => (
        <ToolTraceRow
          key={entry.id}
          entry={entry}
          permission={permissions[currentToolName(entry.name)] ?? "read"}
          live={live}
        />
      ))}
    </ul>
  );
}

/** The reading calls of one answer as a single closed line that opens to their rows. */
function FoldedCalls({ entries, live }: { entries: TraceEntry[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const phrases = [...new Set(entries.map(tracePhrase))];
  const failed = entries.filter((entry) => entry.ok === false).length;
  // While the run is live a missing result just means "not back yet".
  const unanswered = live ? 0 : entries.filter((entry) => entry.ok === undefined).length;

  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-2 px-1 py-1 text-left text-muted-foreground text-xs"
        aria-expanded={open}
        aria-controls={regionId}
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        {live ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : null}
        <span className="min-w-0">
          {live ? "Looking at " : "Looked at "}
          {phrases.join(", ")}
          {failed > 0 ? <span className="text-destructive">{` · ${failed} failed`}</span> : null}
          {unanswered > 0 ? ` · ${unanswered} with no result` : null}
        </span>
      </button>
      {/* Always rendered so aria-controls resolves; the rows keep their own
          detail unmounted until each is opened. */}
      <ul id={regionId} hidden={!open} className="mt-1 space-y-1">
        {entries.map((entry) => (
          <ToolTraceRow key={entry.id} entry={entry} permission="read" live={live} />
        ))}
      </ul>
    </li>
  );
}

function ToolTraceRow({
  entry,
  permission,
  live,
}: {
  entry: TraceEntry;
  permission: string;
  live: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pending = entry.ok === undefined;
  const failed = entry.ok === false;
  const proposal = proposalFrom(entry);

  return (
    <li className="rounded-md border border-border/70 bg-muted/30">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs"
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
        )}
        {failed ? (
          <TriangleAlert className="size-3.5 shrink-0 text-destructive" aria-hidden="true" />
        ) : (
          <Wrench className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <span className="font-mono">{entry.name}</span>
        {permission === "propose" ? (
          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
            proposal
          </Badge>
        ) : null}
        <span className="ml-auto text-muted-foreground">
          {pending
            ? live
              ? "running…"
              : "no result"
            : failed
              ? "failed"
              : `${entry.durationMs ?? 0} ms`}
        </span>
      </button>

      {open ? (
        <div className="space-y-2 border-border/70 border-t px-2 py-2">
          <Field label="Input" body={JSON.stringify(entry.arguments, null, 2)} />
          {entry.content !== undefined ? <Field label="Output" body={entry.content} /> : null}
        </div>
      ) : null}

      {/* Outside the collapse on purpose: something was created, and the link
          to it is the point of a proposal rather than a detail of it. */}
      {proposal ? <ProposeCard proposal={proposal} /> : null}
    </li>
  );
}

function Field({ label, body }: { label: string; body: string }) {
  return (
    <div>
      <div className="mb-0.5 font-medium text-[11px] text-muted-foreground uppercase">{label}</div>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-background p-1.5 font-mono text-[11px]">
        {body}
      </pre>
    </div>
  );
}
