/* eslint-disable react-refresh/only-export-components */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTeamMembers, namesakeHint } from "@/hooks/useTeamMembers";
import { cn } from "@/lib/utils";

/*
 * Pieces every follow-up form shares: who does it, and when — so booking one
 * from a lead, a client, the new-lead form or after a call looks and works the
 * same everywhere.
 */

/** A date `days` from today by the local clock, as YYYY-MM-DD. */
export function dateAhead(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const QUICK = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "In 2 days", days: 2 },
  { label: "Next week", days: 7 },
];

/** One tap for the usual dates, instead of opening the calendar. */
export function QuickDates({ value, onChange, className }: { value: string; onChange: (date: string) => void; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {QUICK.map((q) => {
        const d = dateAhead(q.days);
        return (
          <button key={q.label} type="button" onClick={() => onChange(d)} aria-pressed={value === d}
            className={cn("h-8 rounded-full border px-3 text-xs font-medium transition-colors",
              value === d ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted")}>
            {q.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Who does the follow-up. Empty means the usual person (`fallbackLabel`, e.g.
 * "Lead owner" or "Me"); choosing someone gives it to them, and they are told.
 */
export function PersonSelect({ id, value, onChange, fallbackLabel }: {
  id?: string; value: string; onChange: (userId: string) => void; fallbackLabel: string;
}) {
  const people = useTeamMembers();
  return (
    <Select value={value || "default"} onValueChange={(v) => onChange(v === "default" ? "" : v)}>
      <SelectTrigger id={id}><SelectValue placeholder={fallbackLabel} /></SelectTrigger>
      <SelectContent>
        <SelectItem value="default">{fallbackLabel}</SelectItem>
        {people.map((p) => (
          <SelectItem key={p.user_id} value={String(p.user_id)}>
            {p.name}{namesakeHint(p) && <span className="ml-1.5 text-xs text-muted-foreground">{namesakeHint(p)}</span>}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
