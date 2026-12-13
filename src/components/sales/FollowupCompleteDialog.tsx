import { useEffect, useState } from "react";
import {
  CheckCircle2, HandCoins, LifeBuoy, PhoneMissed, Smile, Sparkles, ThumbsDown, ThumbsUp, XCircle, type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { salesFollowupsApi } from "@/lib/api/sales";
import { useSalesAccess } from "@/hooks/useSalesAccess";
import { subjectLabel } from "@/components/sales/SalesBits";
import { PersonSelect, QuickDates, dateAhead } from "@/components/sales/FollowupBits";
import type { FollowupOutcome, SalesFollowup } from "@/types/sales";
import { cn } from "@/lib/utils";

/**
 * Completing a follow-up, with the answer recorded as an answer.
 *
 * "Complete" on its own says the box was ticked, not what happened — and a
 * sentence typed into a notes field cannot be counted, filtered or shown on a
 * card. So the outcome is asked for first, and each outcome then asks for the
 * one thing it actually needs: a reason when they said no, a retry date when
 * nobody answered, a next step when they said yes.
 *
 * A lead still being chased and a customer (a client, or a lead already
 * converted or onboarding) are asked different questions: "interested?" means
 * nothing to someone who has already bought.
 */

interface OutcomeSpec {
  value: FollowupOutcome;
  label: string;
  /** One line under the label, so the choice is clear without reading on. */
  hint: string;
  icon: LucideIcon;
  /** Selected colours. */
  tone: string;
  notesLabel: string;
  notesHint: string;
  notesRequired: boolean;
  nextLabel: string;
  nextRequired: boolean;
  /** Days ahead the next follow-up is pencilled in, or null to leave it blank. */
  nextDefaultDays: number | null;
  nextPurpose: string;
}

const GREEN = "border-success-border phone-skin:border-emerald-500 bg-success-foreground/10 phone-skin:bg-emerald-500/10 text-success-foreground phone-skin:text-emerald-800 dark:phone-skin:text-emerald-300";
const RED = "border-danger-border phone-skin:border-rose-500 bg-danger-foreground/10 phone-skin:bg-rose-500/10 text-danger-foreground phone-skin:text-rose-800 dark:phone-skin:text-rose-300";
const AMBER = "border-warning-border phone-skin:border-amber-500 bg-warning-foreground/10 phone-skin:bg-amber-500/10 text-warning-foreground phone-skin:text-amber-900 dark:phone-skin:text-amber-300";
const BLUE = "border-primary bg-primary/10 text-primary";
const VIOLET = "border-accent-violet-border phone-skin:border-violet-500 bg-accent-violet-foreground/10 phone-skin:bg-violet-500/10 text-accent-violet-foreground phone-skin:text-violet-800 dark:phone-skin:text-violet-300";

const NOT_PICKED_UP: OutcomeSpec = {
  value: "not_picked_up", label: "Not picked up", hint: "Try again later", icon: PhoneMissed, tone: AMBER,
  notesLabel: "Anything to note? (optional)", notesHint: "Rang out, switched off, asked to call later…", notesRequired: false,
  nextLabel: "When will you try again?", nextRequired: true, nextDefaultDays: 1, nextPurpose: "Try again — no answer",
};

/** For a lead still being chased. */
const LEAD_OUTCOMES: OutcomeSpec[] = [
  {
    value: "interested", label: "Interested", hint: "Keep going", icon: ThumbsUp, tone: GREEN,
    notesLabel: "What are they interested in?", notesHint: "Requirement, budget, timeline, who else decides…", notesRequired: false,
    nextLabel: "Next follow-up", nextRequired: false, nextDefaultDays: 2, nextPurpose: "Continue — they are interested",
  },
  {
    value: "not_interested", label: "Not interested", hint: "Say why", icon: ThumbsDown, tone: RED,
    notesLabel: "Why aren't they interested?", notesHint: "Price, timing, they have something already…", notesRequired: true,
    nextLabel: "Check back later (optional)", nextRequired: false, nextDefaultDays: null, nextPurpose: "Check back later",
  },
  NOT_PICKED_UP,
  {
    value: "completed", label: "Done", hint: "Nothing more to add", icon: CheckCircle2, tone: BLUE,
    notesLabel: "What happened? (optional)", notesHint: "What was done, and anything the next person should know.", notesRequired: false,
    nextLabel: "Next follow-up (optional)", nextRequired: false, nextDefaultDays: null, nextPurpose: "",
  },
];

/** For a customer: a client, or a converted / onboarding lead. */
const CUSTOMER_OUTCOMES: OutcomeSpec[] = [
  {
    value: "all_good", label: "All good", hint: "Happy, nothing needed", icon: Smile, tone: GREEN,
    notesLabel: "Anything they said? (optional)", notesHint: "Feedback, a referral, how the work is going…", notesRequired: false,
    nextLabel: "Next check-in (optional)", nextRequired: false, nextDefaultDays: null, nextPurpose: "Check in",
  },
  {
    value: "payment_promised", label: "Will pay", hint: "Promised a payment", icon: HandCoins, tone: BLUE,
    notesLabel: "How much, and how? (optional)", notesHint: "₹10,000 by UPI on Friday…", notesRequired: false,
    nextLabel: "When to collect it", nextRequired: true, nextDefaultDays: 3, nextPurpose: "Collect the payment",
  },
  {
    value: "needs_help", label: "Needs help", hint: "A problem to fix", icon: LifeBuoy, tone: RED,
    notesLabel: "What do they need help with?", notesHint: "The issue, the screen, who reported it…", notesRequired: true,
    nextLabel: "Check it is fixed (optional)", nextRequired: false, nextDefaultDays: 1, nextPurpose: "Check the issue is fixed",
  },
  {
    value: "more_work", label: "Wants more", hint: "New work or a module", icon: Sparkles, tone: VIOLET,
    notesLabel: "What do they want?", notesHint: "The new module, change or project…", notesRequired: false,
    nextLabel: "Next follow-up", nextRequired: false, nextDefaultDays: 2, nextPurpose: "Send a quote for the new work",
  },
  NOT_PICKED_UP,
];

const ALL_OUTCOMES = [...LEAD_OUTCOMES, ...CUSTOMER_OUTCOMES];

interface FormProps {
  followup: SalesFollowup;
  /** Fires once the server has accepted it, so the caller can reload. */
  onCompleted: (outcome: FollowupOutcome, scheduledNext: boolean) => void;
  /** Shows a Cancel button beside Complete (the dialog has one; the follow-up page does not). */
  onCancel?: () => void;
  /** Offers "Not needed? Close it" for one that will not happen. */
  onCloseInstead?: () => void;
  /** Big buttons for the phone app. */
  large?: boolean;
}

/**
 * The completing form on its own: the dialog wraps it, and the phone app's
 * follow-up page shows it in the page, so the answer and the next follow-up are
 * recorded where the follow-up is being read.
 *
 * The answer is big buttons rather than a drop-down: every choice is visible
 * at once, and on a phone a drop-down's list can open half off the screen.
 */
export function FollowupCompleteForm({ followup, onCompleted, onCancel, onCloseInstead, large }: FormProps) {
  const { can } = useSalesAccess();
  const customer = followup.is_customer === true;
  const outcomes = customer ? CUSTOMER_OUTCOMES : LEAD_OUTCOMES;
  const [outcome, setOutcome] = useState<FollowupOutcome | "">("");
  const [notes, setNotes] = useState("");
  const [nextDate, setNextDate] = useState("");
  const [nextTime, setNextTime] = useState("");
  const [nextPurpose, setNextPurpose] = useState("");
  const [nextBy, setNextBy] = useState("");
  const [moveLead, setMoveLead] = useState(true);
  const [saving, setSaving] = useState(false);

  const spec = outcomes.find((o) => o.value === outcome) ?? null;

  // Moving the lead is a lead edit; without that permission the server refuses
  // it, so the offer is not made. A customer is never moved.
  const canEditLead = can("sales.leads.edit") && !customer && !!followup.lead_id;

  // Reset on open. The form can book a second follow-up and move a lead, so a
  // value left behind from the last one would do both to the wrong person.
  useEffect(() => {
    setOutcome("");
    setNotes("");
    setNextDate("");
    setNextTime(followup.due_time ? followup.due_time.slice(0, 5) : "");
    setNextPurpose("");
    setNextBy("");
    setMoveLead(true);
    setSaving(false);
  }, [followup]);

  /** Picking an answer pencils in the date that answer usually implies. */
  const chooseOutcome = (value: FollowupOutcome) => {
    setOutcome(value);
    const next = outcomes.find((o) => o.value === value);
    if (!next) return;
    setNextDate(next.nextDefaultDays !== null ? dateAhead(next.nextDefaultDays) : "");
    setNextPurpose(next.nextPurpose);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spec) return;

    // Checked here as well as on the server, so the answer comes back at once.
    if (spec.notesRequired && notes.trim() === "") {
      toast.error(`${spec.notesLabel.replace("?", "")} — please write it.`);
      return;
    }
    if (spec.nextRequired && nextDate === "") {
      toast.error(`Pick a date: ${spec.nextLabel.toLowerCase()}.`);
      return;
    }
    if (nextDate === "" && nextPurpose.trim() !== "" && nextPurpose.trim() !== spec.nextPurpose) {
      toast.error("Pick a date for the next follow-up, or clear what to do next.");
      return;
    }

    setSaving(true);
    try {
      await salesFollowupsApi.complete(followup.id, {
        outcome: spec.value,
        outcome_notes: notes.trim() || undefined,
        next_followup_date: nextDate || undefined,
        next_followup_time: nextDate && nextTime ? nextTime : undefined,
        next_followup_purpose: nextDate ? nextPurpose.trim() || undefined : undefined,
        next_assigned_to: nextDate && nextBy ? Number(nextBy) : undefined,
        mark_lead_lost: spec.value === "not_interested" && moveLead && canEditLead ? true : undefined,
        mark_lead_hot: spec.value === "interested" && moveLead && canEditLead ? true : undefined,
      });
      toast.success(nextDate ? `Saved — next follow-up ${nextDate}` : "Follow-up completed");
      onCompleted(spec.value, nextDate !== "");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not complete the follow-up");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>{customer ? "How is the customer?" : "How did it go?"}</Label>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How did it go?">
          {outcomes.map((o, i) => {
            const Icon = o.icon;
            const on = outcome === o.value;
            return (
              <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => chooseOutcome(o.value)}
                className={cn("flex items-center gap-2.5 rounded-xl border-2 px-3 text-left transition-colors",
                  large ? "min-h-14 py-2" : "min-h-12 py-1.5",
                  // An odd last one spans the row rather than leaving a hole.
                  outcomes.length % 2 === 1 && i === outcomes.length - 1 && "col-span-2",
                  on ? o.tone : "border-border bg-card text-foreground hover:bg-muted/50")}>
                <Icon className={cn("h-5 w-5 shrink-0", !on && "text-muted-foreground")} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-tight">{o.label}</span>
                  <span className={cn("block truncate text-xs", on ? "opacity-80" : "text-muted-foreground")}>{o.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Nothing else is asked until there is an answer to ask about. */}
      {spec && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`fu-notes-${followup.id}`}>
              {spec.notesLabel}{spec.notesRequired && <span className="text-destructive"> *</span>}
            </Label>
            <Textarea id={`fu-notes-${followup.id}`} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={spec.notesHint} />
          </div>

          {canEditLead && spec.value === "not_interested" && (
            <label className="flex items-start gap-2.5 rounded-xl bg-muted/50 p-3 text-sm">
              <Checkbox checked={moveLead} onCheckedChange={(v) => setMoveLead(v === true)} className="mt-0.5" />
              <span>
                Mark this lead as lost
                <span className="mt-0.5 block text-xs text-muted-foreground">It leaves the working pipeline, with your reason on its timeline.</span>
              </span>
            </label>
          )}
          {canEditLead && spec.value === "interested" && (
            <label className="flex items-start gap-2.5 rounded-xl bg-muted/50 p-3 text-sm">
              <Checkbox checked={moveLead} onCheckedChange={(v) => setMoveLead(v === true)} className="mt-0.5" />
              <span>
                Mark this lead hot
                <span className="mt-0.5 block text-xs text-muted-foreground">It moves to the top of everyone&apos;s list.</span>
              </span>
            </label>
          )}

          <div className="space-y-2.5 rounded-xl border p-3">
            <Label>
              {spec.nextLabel}
              {spec.nextRequired && <span className="text-destructive"> *</span>}
            </Label>
            <QuickDates value={nextDate} onChange={setNextDate} />
            <div className="grid grid-cols-2 gap-3">
              <Input type="date" aria-label="Next follow-up date" min={dateAhead()} value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
              <Input type="time" aria-label="Next follow-up time" value={nextTime} onChange={(e) => setNextTime(e.target.value)} />
            </div>
            {nextDate && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor={`fu-next-${followup.id}`}>What to do next</Label>
                  <Input id={`fu-next-${followup.id}`} placeholder="Send the quotation, show a demo, call the owner…" maxLength={200}
                    value={nextPurpose} onChange={(e) => setNextPurpose(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`fu-by-${followup.id}`}>Who does it</Label>
                  <PersonSelect id={`fu-by-${followup.id}`} value={nextBy} onChange={setNextBy}
                    fallbackLabel={followup.assigned_to_name ? `${followup.assigned_to_name} (same as now)` : "Same person as now"} />
                </div>
              </>
            )}
          </div>
        </>
      )}

      <div className={cn("flex gap-2", large ? "" : "justify-end")}>
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" disabled={saving || !spec} className={large ? "h-12 flex-1 text-base" : undefined}>
          <CheckCircle2 className="mr-1.5 h-4 w-4" />
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>

      {onCloseInstead && (
        <button type="button" onClick={onCloseInstead}
          className="flex w-full items-center justify-center gap-1.5 pt-1 text-sm text-muted-foreground hover:text-destructive">
          <XCircle className="h-4 w-4" />Not needed any more? Close it instead
        </button>
      )}
    </form>
  );
}

interface Props {
  /** The follow-up being completed, or null when the dialog is closed. */
  followup: SalesFollowup | null;
  onClose: () => void;
  /** Fires once the server has accepted it, so the caller can reload. */
  onCompleted: (outcome: FollowupOutcome, scheduledNext: boolean) => void;
  /** Offers closing it instead (opens the close dialog). */
  onCloseInstead?: (f: SalesFollowup) => void;
}

export function FollowupCompleteDialog({ followup, onClose, onCompleted, onCloseInstead }: Props) {
  return (
    <Dialog open={followup !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Complete follow-up</DialogTitle>
        </DialogHeader>

        {followup && (
          <>
            {(subjectLabel(followup) !== "—" || followup.purpose) && (
              <p className="text-sm text-muted-foreground">
                {[subjectLabel(followup), followup.purpose].filter(Boolean).join(" — ")}
              </p>
            )}
            <FollowupCompleteForm
              followup={followup}
              onCancel={onClose}
              onCloseInstead={onCloseInstead ? () => { const f = followup; onClose(); onCloseInstead(f); } : undefined}
              onCompleted={(outcome, next) => { onCompleted(outcome, next); onClose(); }}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The outcome as a badge — the same colours wherever a follow-up is shown. */
export function OutcomeBadge({ value, className }: { value?: string | null; className?: string }) {
  const spec = ALL_OUTCOMES.find((o) => o.value === value);
  if (!spec) return null;
  const tone =
    spec.tone === GREEN ? "bg-success-surface phone-skin:bg-emerald-100 text-success-foreground phone-skin:text-emerald-800"
      : spec.tone === RED ? "bg-danger-surface phone-skin:bg-rose-100 text-danger-foreground phone-skin:text-rose-800"
        : spec.tone === AMBER ? "bg-warning-surface phone-skin:bg-amber-100 text-warning-foreground phone-skin:text-amber-900"
          : spec.tone === VIOLET ? "bg-accent-violet-surface phone-skin:bg-violet-100 text-accent-violet-foreground phone-skin:text-violet-800"
            : "bg-muted text-muted-foreground";
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tone} ${className ?? ""}`}>
      {spec.label}
    </span>
  );
}
