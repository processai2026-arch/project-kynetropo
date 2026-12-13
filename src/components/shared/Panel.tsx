import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function Panel({
  title, subtitle, icon: Icon, actions, footer, flush = false,
  className, bodyClassName, sectionStyle = false, children,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  actions?: ReactNode;
  footer?: ReactNode;
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  /** Keep the original section spacing on shared screens used by the phone app. */
  sectionStyle?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-panel="" className={cn("bg-card rounded-xl border shadow-sm", !sectionStyle && "overflow-hidden", className)}>
      {(title || subtitle || Icon || actions) && (
        <div data-panel-head="" className={cn("flex items-center justify-between gap-3 border-b", sectionStyle ? "p-4" : "flex-wrap px-4 py-3")}>
          <div className={cn("min-w-0", Icon && "flex items-center gap-2.5")}>
            {Icon && (
              <span data-panel-icon="" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
                <Icon className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-base font-semibold text-card-foreground truncate">{title}</h2>}
              {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className={cn("shrink-0", !sectionStyle && "flex flex-wrap items-center gap-2")}>{actions}</div>}
        </div>
      )}
      <div data-panel-body="" data-panel-flush={flush ? "" : undefined} className={cn(!flush && "p-4", bodyClassName)}>
        {children}
      </div>
      {footer !== undefined && (
        <div className="border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">{footer}</div>
      )}
    </div>
  );
}
