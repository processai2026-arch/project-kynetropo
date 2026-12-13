import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type EmptyStateProps = {
  message?: string;
  colSpan?: number;
} & (
  | { variant?: "empty"; onCreate?: () => void; createLabel?: string }
  | { variant: "no-matches"; onClear: () => void }
  | { variant: "error"; onRetry: () => void }
);

export function EmptyState(props: EmptyStateProps) {
  const { colSpan, message } = props;
  let fallback = "No records found";
  let action: { label: string; run: () => void } | undefined;
  switch (props.variant) {
    case "error":
      fallback = "Could not load records";
      action = { label: "Retry", run: props.onRetry };
      break;
    case "no-matches":
      fallback = "No records match these filters";
      action = { label: "Clear filters", run: props.onClear };
      break;
    default:
      if (props.onCreate) action = { label: props.createLabel ?? "Add record", run: props.onCreate };
  }

  const content = (
    <div data-empty-state="" role={props.variant === "error" ? "alert" : undefined}
      className={cn("px-6 py-8 text-center text-sm", props.variant === "error" ? "text-destructive" : "text-muted-foreground")}>
      <p>{message ?? fallback}</p>
      {action && <Button type="button" variant="outline" size="sm" className="mt-3" onClick={action.run}>{action.label}</Button>}
    </div>
  );
  return colSpan ? <tr><td colSpan={colSpan}>{content}</td></tr> : content;
}
