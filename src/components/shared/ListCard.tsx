import type { ReactNode } from "react";
import { RefreshLoader } from "@/components/ui/loader";
import { ScrollableX } from "@/components/ui/scrollable-x";
import { cn } from "@/lib/utils";

/** Shared frame for registers, including tables with custom rows and totals. */
export function ListCard({
  title, subtitle, filters, toolbar, footer, children, className, refreshing = false, inlineScroll = false,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  filters?: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  refreshing?: boolean;
  inlineScroll?: boolean;
}) {
  return (
    <div data-list-card="" className={cn("relative bg-card rounded-xl border shadow-sm", className)}>
      {(title || subtitle) && (
        <div data-list-heading="" className="border-b px-4 py-3">
          {title && <h2 className="font-semibold text-card-foreground">{title}</h2>}
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      )}
      {(filters || toolbar) && (
        <div data-list-filters="" className="flex flex-wrap items-center gap-3 border-b p-4">
          {filters}
          {toolbar && <div className="ml-auto flex items-center gap-2">{toolbar}</div>}
        </div>
      )}
      <RefreshLoader show={refreshing} />
      {inlineScroll ? <div data-list-scroll="">{children}</div> : <ScrollableX>{children}</ScrollableX>}
      {footer && <div className="border-t p-4">{footer}</div>}
    </div>
  );
}
