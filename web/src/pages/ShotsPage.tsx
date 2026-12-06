import { Coffee, GitCompare, Layers } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { ShotListRow, ShotSort } from "@/api/types";
import { EmptyState } from "@/components/layout/EmptyState";
import { ColumnChooser } from "@/components/shots/ColumnChooser";
import { CompareDrawer, MAX_COMPARE } from "@/components/shots/CompareDrawer";
import { ImportButton } from "@/components/shots/ImportButton";
import { ImportResults } from "@/components/shots/ImportResults";
import { ProfileAutomatch } from "@/components/shots/ProfileAutomatch";
import { RecipeChatBar } from "@/components/shots/RecipeChatBar";
import { ShotFilters } from "@/components/shots/ShotFilters";
import { ShotsTable } from "@/components/shots/ShotsTable";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfileVersions, useShotsInfinite, useSyncStatus } from "@/hooks/useArchive";
import { useImportFiles } from "@/hooks/useImport";
import { useQueryErrorToast } from "@/hooks/useQueryErrorToast";
import { useRecipe, useRecipes } from "@/hooks/useRecipes";
import { loadHideDiscarded, saveHideDiscarded } from "@/lib/hideDiscarded";
import { withRecipeParam } from "@/lib/legacyLinks";
import {
  loadShotColumns,
  loadShotWidths,
  type ShotColumnId,
  type ShotWidths,
  saveShotColumns,
  saveShotWidths,
  visibleColumns,
} from "@/lib/shotColumns";
import { type CurveChoice, loadShotCurves, saveShotCurves } from "@/lib/shotCurves";
import {
  activeFilterCount,
  fromSearchParams,
  type ShotFilterState,
  toParams,
  toSearchParams,
} from "@/lib/shotFilters";
import { cn } from "@/lib/utils";

/**
 * The archive, and the front page of the whole application.
 *
 * It is a dataset, and it is laid out like one. The filters are behind a
 * button with a count on it rather than spread across the top; the column
 * headers sort; the reader picks which columns to see and the choice sticks in
 * their browser. The list is windowed, because a year of shots is a thousand
 * rows. It refreshes from the server's own events rather than a timer, so a
 * sync started in another tab shows up here.
 *
 * Three pieces of state, in three different places, on purpose. The filters
 * and the sort are in the query string, so a link carries them and the back
 * button undoes them. The visible columns are in `localStorage`, because they
 * are about this reader and not about this list. The selection is component
 * state, because it is about this minute.
 */

const PAGE_SIZE = 50;

export function ShotsPage() {
  // The filters live in the query string, so a link can carry one and the back
  // button undoes one (`lib/shotFilters.ts`).
  const [searchParams, setSearchParams] = useSearchParams();
  // A link made before the rename names the Recipe `set=`: it is read as `recipe=` and the
  // address is rewritten in place.
  const moved = useMemo(() => withRecipeParam(searchParams), [searchParams]);
  useEffect(() => {
    if (moved) setSearchParams(moved, { replace: true });
  }, [moved, setSearchParams]);
  const filters = useMemo(() => fromSearchParams(moved ?? searchParams), [moved, searchParams]);
  const setFilters = (next: ShotFilterState) =>
    setSearchParams(toSearchParams(next), { replace: true });
  const [selected, setSelected] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Read once, lazily: `loadShotColumns` touches storage, which can throw, and
  // doing it in the initialiser keeps that to one call per mount rather than
  // one per render.
  const [columnIds, setColumnIds] = useState<ShotColumnId[]>(() => loadShotColumns());
  const columns = useMemo(() => visibleColumns(columnIds), [columnIds]);

  // The widths the reader dragged, read the same way and stored under a key of
  // their own.
  const [widths, setWidths] = useState<ShotWidths>(() => loadShotWidths());

  // Which curves the Curve column draws, read and stored the same way.
  const [curves, setCurves] = useState<CurveChoice>(() => loadShotCurves());

  function chooseCurves(next: CurveChoice) {
    setCurves(next);
    saveShotCurves(next);
  }

  function chooseColumns(next: ShotColumnId[]) {
    setColumnIds(next);
    saveShotColumns(next);
  }

  // Saved on every step of a drag rather than on release: it is one short
  // string into storage, and a release that never arrives (a tab closed
  // mid-drag) would otherwise lose the width that is already on screen.
  function resizeColumn(id: ShotColumnId, rem: number | null) {
    setWidths((current) => {
      const next = { ...current };
      if (rem === null) delete next[id];
      else next[id] = rem;
      saveShotWidths(next);
      return next;
    });
  }

  function resetWidths() {
    setWidths({});
    saveShotWidths({});
  }

  /**
   * Clicking a header: the active column flips its order, another column
   * takes over descending. Descending because for every one of these — newest,
   * best, longest, highest rated — the interesting end is the top.
   */
  function sortBy(key: ShotSort) {
    if (key === filters.sort) {
      setFilters({ ...filters, order: filters.order === "asc" ? "desc" : "asc" });
      return;
    }
    setFilters({ ...filters, sort: key, order: "desc" });
  }

  // Remembered in this browser, not the query string (`lib/hideDiscarded.ts`).
  const [hideDiscarded, setHideDiscarded] = useState(() => loadHideDiscarded());
  function chooseHideDiscarded(next: boolean) {
    setHideDiscarded(next);
    saveHideDiscarded(next);
  }
  const params = useMemo(
    // Sent only to hide: the server lists every shot unless told otherwise.
    () => ({
      ...toParams(filters, PAGE_SIZE),
      include_discarded: hideDiscarded ? false : undefined,
    }),
    [filters, hideDiscarded],
  );
  const shots = useShotsInfinite(params);
  const sync = useSyncStatus();
  const importFiles = useImportFiles();
  // Both sources, so an imported profile can be filtered on even though no
  // device profile points at it.
  const versions = useProfileVersions({ limit: 200 });
  // The filter popover's Recipe picker, the header's "needs a Recipe" count, and
  // the bar of Recipe conversations above the table.
  const recipes = useRecipes();
  // Only while a version filter is on: the version *number* is not on the Recipe
  // row, and the Recipe's own detail is where it already lives. One request, and
  // only for the reader who arrived from a version's shot count.
  const filteredRecipeId = Number.parseInt(filters.recipe, 10);
  const scopedRecipe = useRecipe(
    filters.version && Number.isFinite(filteredRecipeId) ? filteredRecipeId : undefined,
  );
  const versionLabel = useMemo(() => {
    if (!filters.version) return null;
    const entry = (scopedRecipe.data?.versions ?? []).find(
      (item) => String(item.version.id) === filters.version,
    );
    // The name alone while the detail is in flight, rather than a flash of the
    // raw id: the Recipe is what the reader already knows they asked for.
    const name =
      scopedRecipe.data?.recipe.name ??
      recipes.data?.items.find((row) => row.id === filteredRecipeId)?.name;
    if (!name) return null;
    return entry ? `${name} ${entry.version.version_label}` : name;
  }, [filters.version, filteredRecipeId, scopedRecipe.data, recipes.data]);
  useQueryErrorToast(shots.error, "Could not load shots");

  const rows: ShotListRow[] = useMemo(
    () => (shots.data?.pages ?? []).flatMap((page) => page.items),
    [shots.data],
  );
  const total = shots.data?.pages?.[0]?.total ?? 0;
  const selectedShots = rows.filter((shot) => selected.includes(shot.id));

  function toggleSelected(id: number) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id);
      if (current.length >= MAX_COMPARE) return current;
      const next = [...current, id];
      if (next.length >= 2) setCompareOpen(true);
      return next;
    });
  }

  const counts = sync.data?.counts;
  // A shot with no Recipe is invisible to every trend and to the Recipe's
  // conversations about what has been tried, so the count is a call to action in the header
  // rather than a number buried in the filter bar.
  const needsRecipe = counts?.needs_recipe ?? 0;
  // An empty unfiltered list over a non-empty archive: everything is hidden
  // by the tickbox, and "No shots archived yet" would be untrue.
  const onlyDiscarded = hideDiscarded && (counts?.total ?? 0) > 0;
  // A table is on screen: the top line and the box take its width.
  const hasTable = !shots.isPending && rows.length > 0;

  return (
    // As tall as the window below the top bar, so the list scrolls inside its
    // box and the window does not: 6.125rem is the top bar (3.56rem) and the
    // main area's vertical padding (2 x 1.5rem), less the 0.5rem the page
    // pulls itself up by, with a pixel to spare. The pull-up keeps the page's
    // one top line close to the top bar's own rule, which is the page's
    // separator. The floor lets a very short window scroll as a whole instead
    // of squeezing the list to nothing.
    <div className="-mt-2 flex h-[calc(100dvh-6.125rem)] min-h-[28rem] flex-col gap-3">
      {/* One box for the top line and the list, so the line spans the table and
          ends where its last column does. The box keeps its place in the tree
          whatever the list is doing: a line that moved between parents would
          remount Filters and close it every time a filter change reloads the
          list. With no table to match (loading, nothing to show), it is as wide
          as the page. */}
      <div
        className={cn(
          "flex min-h-0 flex-col gap-3",
          hasTable ? "mx-auto w-fit max-w-full" : "w-full",
        )}
      >
        {/* The Recipes to chat about at the left, the list's controls at the
            right, at least 2rem apart; the controls wrap under the Recipes when
            the two do not fit. `w-0 min-w-full` beside the table: as wide as the
            table and no wider, so the line wraps instead of widening the box. The
            tickbox that decides which shots the list holds comes first among the
            controls, then the buttons, Import last. Sync is in the top bar. */}
        <div
          className={cn(
            "flex shrink-0 flex-wrap items-center gap-x-8 gap-y-2",
            hasTable && "w-0 min-w-full",
          )}
        >
          {/* Drawn only with rows under it, as before: a bar over an empty list
              is a sentence about shots there are none of. */}
          {hasTable ? (
            <RecipeChatBar
              recipes={recipes.data?.items ?? []}
              className="min-w-0 flex-1 basis-64"
            />
          ) : null}
          <div
            className="ml-auto flex flex-wrap items-center justify-end gap-2"
            data-testid="shots-list-controls"
          >
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={hideDiscarded}
                data-testid="hide-discarded"
                onChange={(event) => chooseHideDiscarded(event.target.checked)}
              />
              Hide discarded
            </label>
            <ShotFilters
              value={filters}
              onChange={setFilters}
              versions={versions.data?.items ?? []}
              recipes={recipes.data?.items ?? []}
              versionLabel={versionLabel}
            />
            <ColumnChooser
              visible={columnIds}
              onChange={chooseColumns}
              widthsChanged={Object.keys(widths).length > 0}
              onResetWidths={resetWidths}
            />
            {needsRecipe > 0 && filters.recipe !== "needs" ? (
              <Button
                variant="outline"
                size="sm"
                data-testid="needs-recipe-count"
                onClick={() => setFilters({ ...filters, recipe: "needs" })}
              >
                <Layers className="size-3.5" aria-hidden="true" />
                {needsRecipe} need a Recipe
              </Button>
            ) : null}
            <ProfileAutomatch />
            {selected.length > 0 ? (
              <Button variant="outline" size="sm" onClick={() => setCompareOpen(true)}>
                <GitCompare className="size-3.5" aria-hidden="true" />
                Compare {selected.length}
              </Button>
            ) : null}
            <ImportButton importFiles={importFiles} />
          </div>
        </div>

        {importFiles.data ? (
          <div className={cn("shrink-0", hasTable && "w-0 min-w-full")}>
            <ImportResults summary={importFiles.data} />
          </div>
        ) : null}

        {shots.isPending ? (
          <div className="shrink-0 space-y-2" data-testid="shots-loading">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-10 w-full" />
            ))}
          </div>
        ) : hasTable ? (
          // The list's own columns set the box's width, up to the page; a row of
          // columns wider than the page scrolls sideways. Centred, so the room
          // the columns leave is shared out on both sides.
          <>
            {/* The scroll container is the window `useVirtualRows` measures, so
                it owns a height rather than growing with its content. */}
            <div
              ref={scrollRef}
              data-testid="shots-scroll"
              className="min-h-0 overflow-auto rounded-lg border border-border"
            >
              <ShotsTable
                shots={rows}
                columns={columns}
                selected={selected}
                onToggleSelected={toggleSelected}
                scrollRef={scrollRef}
                maxCompare={MAX_COMPARE}
                sort={filters.sort}
                order={filters.order}
                onSort={sortBy}
                widths={widths}
                onResize={resizeColumn}
                curves={curves}
                onCurves={chooseCurves}
              />
            </div>
            <div className="flex shrink-0 items-center justify-between gap-3">
              <p className="text-muted-foreground text-xs">
                Showing {rows.length} of {total}
              </p>
              {shots.hasNextPage ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => shots.fetchNextPage()}
                  disabled={shots.isFetchingNextPage}
                >
                  {shots.isFetchingNextPage ? "Loading…" : "Load more"}
                </Button>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState
            className="shrink-0"
            icon={Coffee}
            title={
              activeFilterCount(filters) > 0
                ? "No shots match"
                : onlyDiscarded
                  ? "No shots to show"
                  : "No shots archived yet"
            }
            description={
              activeFilterCount(filters) > 0
                ? "Nothing in the archive matches these filters. Clear them to see everything."
                : onlyDiscarded
                  ? "Every shot in the archive is discarded. Untick Hide discarded to see them."
                  : sync.data?.configured
                    ? "Press Sync in the top bar, or press Import."
                    : "Set the machine's address in Settings, or press Import."
            }
          />
        )}
      </div>

      {compareOpen && selectedShots.length > 0 ? (
        <CompareDrawer
          shots={selectedShots}
          onRemove={(id) => setSelected((current) => current.filter((value) => value !== id))}
          onClose={() => setCompareOpen(false)}
        />
      ) : null}
    </div>
  );
}
