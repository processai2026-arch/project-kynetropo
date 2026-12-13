import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarClock, CheckCircle2, ChevronRight, Pencil, Phone, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { salesFollowupsApi } from "@/lib/api/sales";
import { useSalesAccess } from "@/hooks/useSalesAccess";
import { SalesLayout } from "@/components/sales/SalesLayout";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { LogCallDialog } from "@/components/sales/LogCallDialog";
import {
  FollowupEditDialog,
  FollowupEditNote,
  canEditFollowup,
} from "@/components/sales/FollowupEditDialog";
import { CommentButton, CommentThreadDialog } from "@/components/sales/CommentThread";
import { FollowupDetailDialog } from "@/components/sales/FollowupDetailDialog";
import { FollowupCompleteDialog, OutcomeBadge } from "@/components/sales/FollowupCompleteDialog";
import { FollowupCloseDialog } from "@/components/sales/FollowupCloseDialog";
import { TemperatureBadge, formatDate, formatTime, humanise, subjectLabel, subjectPath } from "@/components/sales/SalesBits";
import type { FollowupBucket, SalesFollowup } from "@/types/sales";
import { cn } from "@/lib/utils";
import { Avatar, Chips, Empty, HeroAvatar, HeroBar, List, Loading, Pill, Row, usePhoneApp } from "@/components/phone/PhoneKit";
import { TempPill, dueAt } from "./phone/SalesPhoneHome";
import { dateAhead } from "@/components/sales/FollowupBits";

const BUCKETS: { key: FollowupBucket; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "overdue", label: "Overdue" },
  { key: "upcoming", label: "Upcoming" },
  // Completed and closed ones both: the finished follow-ups.
  { key: "completed", label: "Done" },
];

/**
 * Which bucket a follow-up now belongs to after an edit. Only a hint for
 * keeping the list steady — the server stays the authority on bucketing, so
 * anything that no longer fits triggers a reload.
 */
function belongsToBucket(f: SalesFollowup, bucket: FollowupBucket): boolean {
  if (f.status !== "pending") return bucket === "completed";
  // The phone's own date: toISOString() is UTC, a day behind before 5:30am in India.
  const today = dateAhead();
  if (bucket === "today") return f.due_date === today;
  if (bucket === "overdue") return f.due_date < today;
  if (bucket === "upcoming") return f.due_date > today;
  return false;
}

export default function SalesFollowUps() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { can, me } = useSalesAccess();
  const phone = usePhoneApp();

  const initial = (searchParams.get("bucket") as FollowupBucket) ?? "today";
  const [bucket, setBucket] = useState<FollowupBucket>(
    BUCKETS.some((b) => b.key === initial) ? initial : "today",
  );
  const [items, setItems] = useState<SalesFollowup[]>([]);
  const [counts, setCounts] = useState<Record<FollowupBucket, number>>({
    today: 0, overdue: 0, upcoming: 0, completed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [completing, setCompleting] = useState<SalesFollowup | null>(null);
  /** The follow-up being closed as no longer needed. */
  const [closing, setClosing] = useState<SalesFollowup | null>(null);
  /** The follow-up whose call is being logged, without leaving this page. */
  const [callingOn, setCallingOn] = useState<SalesFollowup | null>(null);
  const [editing, setEditing] = useState<SalesFollowup | null>(null);
  const [thread, setThread] = useState<SalesFollowup | null>(null);
  /** The follow-up whose full record is open. */
  const [viewing, setViewing] = useState<SalesFollowup | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await salesFollowupsApi.list(bucket);
      setItems(res.items ?? []);
      setCounts(res.counts);
      setError(null);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not load follow-ups";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [bucket]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSearchParams(bucket === "today" ? {} : { bucket }, { replace: true });
  }, [bucket, setSearchParams]);

  /*
    ?followup=<id> opens that one straight away — where a mention on a
    follow-up lands. It only fires once the list holds the row, and the
    parameter is dropped afterwards so a refresh does not reopen the dialog
    somebody has just closed.
  */
  const deepLink = searchParams.get("followup");
  useEffect(() => {
    if (!deepLink) return;
    const wanted = items.find((f) => String(f.id) === deepLink);
    if (!wanted) return;
    setViewing(wanted);
    const next = new URLSearchParams(searchParams);
    next.delete("followup");
    setSearchParams(next, { replace: true });
  }, [deepLink, items, searchParams, setSearchParams]);

  const dialogs = (
    <>
      <FollowupDetailDialog
        followup={viewing}
        onEdit={phone && can("sales.followups.create") && viewing && canEditFollowup(viewing, me ?? null)
          ? (f) => { setViewing(null); setEditing(f); } : undefined}
        onCloseFollowup={can("sales.followups.complete") ? (f) => { setViewing(null); setClosing(f); } : undefined}
        onCompleted={() => void load()}
        onClose={() => {
          setViewing(null);
          // A comment may have been added from inside it.
          void load();
        }}
      />

      <CommentThreadDialog
        open={thread !== null}
        onOpenChange={(o) => {
          if (!o) {
            setThread(null);
            void load();
          }
        }}
        title={thread ? `Follow-up — ${subjectLabel(thread)}` : "Comments"}
        entityType="followup"
        entityId={thread?.id ?? 0}
      />

      <FollowupEditDialog
        followup={editing}
        onClose={() => setEditing(null)}
        onSaved={(updated) => {
          // Patch in place when the row still belongs in this bucket; otherwise
          // reload, because a reschedule can move it to Today, Overdue or Upcoming.
          if (updated && belongsToBucket(updated, bucket)) {
            setItems((prev) => prev.map((f) => (f.id === updated.id ? { ...f, ...updated } : f)));
          } else {
            void load();
          }
        }}
      />

      <LogCallDialog
        open={callingOn !== null}
        lead={
          callingOn
            ? { id: callingOn.lead_id, name: callingOn.lead_name, company: callingOn.lead_company }
            : null
        }
        onClose={() => setCallingOn(null)}
        onLogged={() => void load()}
      />

      <FollowupCompleteDialog
        followup={completing}
        onClose={() => setCompleting(null)}
        onCompleted={() => void load()}
        onCloseInstead={can("sales.followups.complete") ? setClosing : undefined}
      />

      <FollowupCloseDialog
        followup={closing}
        onClose={() => setClosing(null)}
        onClosed={() => void load()}
      />
    </>
  );

  // The phone app (Diamond Fencing's phone design): the buckets as chips, the follow-ups as
  // chat rows. Tap one for the whole record; the round buttons log the call or complete it.
  if (phone) {
    return (
      <SalesLayout>
        <div className="space-y-3">
          <HeroBar eyebrow={`${counts.today} today · ${counts.overdue} overdue`} title="Follow-Ups"
            right={<HeroAvatar name={me?.name} to="/sales/more" />} />
          <Chips<FollowupBucket> value={bucket} onChange={setBucket}
            options={BUCKETS.map((b) => ({ value: b.key, label: b.label, count: counts[b.key] || undefined }))} />
          {loading ? <Loading /> : error ? (
            <Empty icon={CalendarClock} text={error} action={<Button variant="outline" onClick={() => void load()}>Try again</Button>} />
          ) : items.length === 0 ? (
            <Empty icon={CalendarClock} text={bucket === "overdue" ? "Nothing overdue — well done." : `No ${bucket} follow-ups.`} />
          ) : (
            <List>
              {items.map((f) => {
                const name = subjectLabel(f);
                const pending = f.status === "pending";
                return (
                  <div key={f.id} className="flex items-center">
                    <div className="min-w-0 flex-1">
                      <Row onClick={() => setViewing(f)} avatar={<Avatar name={name} />} title={name}
                        meta={<span className={cn(bucket === "overdue" && "font-medium text-destructive")}>{dueAt(f)}</span>}
                        sub={f.status === "completed" ? (f.outcome_notes || humanise(f.outcome) || "Completed")
                          : f.status === "cancelled" ? (f.outcome_notes || "Closed")
                          : [f.purpose || f.lead_contact_person, f.assigned_to && f.assigned_to !== me?.user_id ? f.assigned_to_name : null].filter(Boolean).join(" · ")}
                        end={f.status === "completed" ? <OutcomeBadge value={f.outcome} />
                          : f.status === "cancelled" ? <Pill icon={XCircle}>Closed</Pill>
                          : <TempPill value={f.lead_temperature} />} />
                    </div>
                    {pending && (
                      <div className="mr-2 flex shrink-0 gap-1">
                        {can("sales.calls.create") && f.lead_id && (
                          <button type="button" aria-label={`Log a call with ${name}`} onClick={() => setCallingOn(f)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary active:bg-primary/20">
                            <Phone className="h-5 w-5" />
                          </button>
                        )}
                        {can("sales.followups.complete") && (
                          <button type="button" aria-label={`Complete the follow-up with ${name}`} onClick={() => setCompleting(f)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-success-foreground/10 phone-skin:bg-emerald-500/10 text-success-foreground phone-skin:text-emerald-700 active:bg-success-foreground/20 phone-skin:active:bg-emerald-500/20">
                            <CheckCircle2 className="h-5 w-5" />
                          </button>
                        )}
                        {/* Close one that is no longer needed, straight from the list. */}
                        {can("sales.followups.complete") && (
                          <button type="button" aria-label={`Close the follow-up with ${name}`} onClick={() => setClosing(f)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground active:bg-muted/70">
                            <XCircle className="h-5 w-5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </List>
          )}
          {dialogs}
        </div>
      </SalesLayout>
    );
  }

  return (
    <SalesLayout>
      <RecordListPage>
      <PageHeader title="Follow-Ups" />

      {/* Bucket tabs — horizontally scrollable on narrow screens. */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {BUCKETS.map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={() => setBucket(b.key)}
            className={cn(
              "shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors",
              bucket === b.key
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {b.label}
            {counts[b.key] > 0 && (
              <span
                className={cn(
                  "ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                  bucket === b.key ? "bg-primary-foreground/20" : "bg-muted",
                  b.key === "overdue" && bucket !== b.key && "bg-destructive/10 text-destructive",
                )}
              >
                {counts[b.key]}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
          {error}
          <div className="mt-3">
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card/50 p-10 text-center">
          <CalendarClock className="mx-auto h-7 w-7 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            {bucket === "overdue" ? "Nothing overdue — well done." : `No ${bucket} follow-ups.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 xl:grid-cols-3">
          {items.map((f) => (
            /*
              The body of the card opens the follow-up. The buttons and the lead
              link inside it stop the click going further — they are shortcuts
              past the dialog, not part of it.
            */
            <div key={f.id} className="rounded-2xl border bg-card p-4 shadow-sm">
              <div
                role="button"
                tabIndex={0}
                aria-label={`Follow-up with ${subjectLabel(f)} on ${formatDate(f.due_date)}`}
                onClick={() => setViewing(f)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setViewing(f);
                  }
                }}
                className="-m-1 cursor-pointer rounded-xl p-1 transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-start justify-between gap-3">
                  <Link
                    to={subjectPath(f)}
                    className="min-w-0 hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <p className="truncate font-semibold text-card-foreground">
                      {subjectLabel(f)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {f.lead_contact_person || f.lead_name || ""}
                      {f.lead_phone ? ` · ${f.lead_phone}` : ""}
                    </p>
                  </Link>
                  <div className="flex shrink-0 items-center gap-2">
                    {f.lead_temperature && <TemperatureBadge value={f.lead_temperature} />}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1",
                      bucket === "overdue" && "font-medium text-destructive",
                    )}
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    {formatDate(f.due_date)}
                    {f.due_time ? ` · ${formatTime(f.due_time)}` : ""}
                  </span>
                  {f.lead_last_outcome && <span>Last: {humanise(f.lead_last_outcome)}</span>}
                  {f.assigned_to_name && <span>{f.assigned_to_name}</span>}
                </div>

                {f.purpose && <p className="mt-2 text-sm text-muted-foreground">{f.purpose}</p>}

                {/* Everyone sees that it moved, who moved it and why — not only
                    the person who owns it. */}
                <FollowupEditNote followup={f} className="mt-2" />
              </div>

              {can("sales.comments.view") && (
                <div className="mt-2">
                  <CommentButton count={f.comment_count ?? 0} onClick={() => setThread(f)} />
                </div>
              )}

              {f.status === "cancelled" ? (
                <div className="mt-3 space-y-1">
                  <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <XCircle className="h-3.5 w-3.5" />
                    Closed {formatDate(f.completed_at)}
                  </p>
                  {f.outcome_notes && (
                    <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                      {f.outcome_notes}
                    </p>
                  )}
                </div>
              ) : f.status === "completed" ? (
                <div className="mt-3 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-success-foreground phone-skin:text-emerald-700">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Completed {formatDate(f.completed_at)}
                    </span>
                    {/* The answer, not just the tick. */}
                    <OutcomeBadge value={f.outcome} />
                  </div>
                  {f.outcome_notes && (
                    <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                      {f.outcome_notes}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {can("sales.calls.create") && (
                    /*
                      Opens here rather than navigating to the lead. Working a
                      list of follow-ups means logging one call after another,
                      and being thrown onto a lead page after each one meant
                      finding your way back before the next.
                    */
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-9"
                      onClick={() => setCallingOn(f)}
                    >
                      <Phone className="mr-1.5 h-3.5 w-3.5" />
                      Log Call
                    </Button>
                  )}
                  {can("sales.followups.complete") && (
                    <Button size="sm" variant="outline" className="h-9" onClick={() => setCompleting(f)}>
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Complete
                    </Button>
                  )}
                  {/* Editing belongs to the person the follow-up is on. The
                      server refuses anyone else, so offering the button to
                      them would only produce a 403. */}
                  {can("sales.followups.create") && canEditFollowup(f, me ?? null) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-9 text-muted-foreground"
                      onClick={() => setEditing(f)}
                    >
                      <Pencil className="mr-1.5 h-3.5 w-3.5" />
                      Edit
                    </Button>
                  )}
                  {can("sales.followups.complete") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-9 text-muted-foreground hover:text-destructive"
                      onClick={() => setClosing(f)}
                    >
                      <XCircle className="mr-1.5 h-3.5 w-3.5" />
                      Close
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {dialogs}
      </RecordListPage>
    </SalesLayout>
  );
}
