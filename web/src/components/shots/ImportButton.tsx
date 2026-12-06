import type { UseMutationResult } from "@tanstack/react-query";
import { FileJson } from "lucide-react";
import { type ChangeEvent, type DragEvent, useRef, useState } from "react";
import type { ImportSummary } from "@/api/types";
import { Button } from "@/components/ui/button";
import type { ImportRequest } from "@/hooks/useImport";
import { cn } from "@/lib/utils";

/**
 * The other way in: files.
 *
 * The machine keeps about 300 KB of history and deletes its oldest shots to
 * make room, so for anything from before this box existed the exports somebody
 * saved out of the machine's own web UI are the only copy left. A button on the
 * list's own control line, beside Sync in the top bar, because "get my shots
 * in" is one question with two answers; a strip of its own spent a row of the
 * list's height on a sentence that is read once.
 *
 * Files dropped on the button import too, for somebody who has the folder open
 * beside the window. The mutation belongs to the page, which shows the
 * per-file outcome under the header: the report is long, and a button on a
 * control line has no room to unfold it.
 */

/** Shot exports, profile exports, and zips of either. `.slog` is the raw file. */
const ACCEPT = ".json,.slog,.zip,application/json,application/zip";

export function ImportButton({
  importFiles,
}: {
  importFiles: UseMutationResult<ImportSummary, Error, ImportRequest>;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // `dragenter`/`dragleave` fire for every child the pointer crosses, so a
  // boolean flickers the highlight off and on as the file passes over the
  // icon and the label. Counting entries against leaves is the standard
  // answer: the button is "dragged over" while the depth is positive.
  const depth = useRef(0);

  function setDepth(next: number) {
    depth.current = Math.max(0, next);
    setDragging(depth.current > 0);
  }

  function send(files: File[]) {
    if (files.length === 0) return;
    importFiles.mutate({ files });
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDepth(0);
    send(Array.from(event.dataTransfer.files));
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    send(Array.from(event.target.files ?? []));
    // Cleared, so choosing the same file twice fires a change event both
    // times — which here is a deliberate retry, not a mistake.
    event.target.value = "";
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="shots-import"
        title="Import exported shots or profiles (.json, .slog or a zip)"
        onClick={() => inputRef.current?.click()}
        disabled={importFiles.isPending}
        onDrop={onDrop}
        onDragEnter={() => setDepth(depth.current + 1)}
        onDragOver={(event) => {
          // Without this the browser refuses the drop; it says nothing about
          // the highlight, which the enter/leave pair owns.
          event.preventDefault();
        }}
        onDragLeave={() => setDepth(depth.current - 1)}
        className={cn(dragging && "border-primary bg-muted/50")}
      >
        <FileJson className="size-3.5" aria-hidden="true" />
        {importFiles.isPending ? "Importing…" : "Import"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={onPick}
        data-testid="shots-import-input"
        aria-label="Export files to import"
      />
    </>
  );
}
