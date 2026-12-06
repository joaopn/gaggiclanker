import { useId } from "react";
import { useLocation } from "react-router-dom";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { pageTitle } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const TITLE_CLASS = "min-w-0 truncate font-semibold text-lg tracking-tight max-sm:sr-only";

/**
 * The page's name, at the left of the top bar.
 *
 * It is the page's `<h1>` where the page draws no header of its own, and plain
 * text where it does. A page's one-sentence description is a tooltip on the name
 * for a mouse and a keyboard, and also an `sr-only` element the name points at
 * with `aria-describedby`, so a screen reader has it without opening anything.
 * Below `sm` the bar has no room for it, so it is read out but not drawn.
 */
export function PageTitle() {
  const { pathname } = useLocation();
  const descriptionId = useId();
  const page = pageTitle(pathname);
  if (!page) return null;
  const Name = page.heading ? "h1" : "span";
  if (!page.description) return <Name className={TITLE_CLASS}>{page.title}</Name>;
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* Not a control, but focusable: a tooltip a keyboard cannot reach is
              a sentence only a mouse can read. */}
          <Name
            tabIndex={0}
            aria-describedby={descriptionId}
            className={cn(TITLE_CLASS, "cursor-help")}
          >
            {page.title}
          </Name>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{page.description}</TooltipContent>
      </Tooltip>
      <span id={descriptionId} className="sr-only">
        {page.description}
      </span>
    </>
  );
}
