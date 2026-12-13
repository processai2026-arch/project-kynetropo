import { Loader } from "@/components/ui/loader";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Ban, Globe, Inbox, Mail, Phone, RotateCcw, Search, ShieldAlert, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { SalesLayout } from "@/components/sales/SalesLayout";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { ScrollableX } from "@/components/ui/scrollable-x";
import { formatDateTime } from "@/components/sales/SalesBits";
import { useSalesAccess } from "@/hooks/useSalesAccess";
import { errorMessage } from "@/lib/api/errors";
import {
  ENQUIRY_KIND_LABELS,
  salesEnquiriesApi,
  type EnquiryCounts,
  type EnquiryKind,
  type EnquiryStatus,
  type WebsiteEnquiry,
} from "@/lib/api/salesEnquiries";
import { cn } from "@/lib/utils";

/**
 * Website enquiries: what the public websites collected (pricing unlock, demo
 * request, contact form, a meeting booked on Cal.com), waiting for someone to
 * turn it into a sales lead or set it aside.
 *
 * Converting makes the lead the same way "Add lead" does — owned by whoever
 * converts it, source Website, the enquiry in its notes — and links the two,
 * so converting again only opens the lead already made.
 */
const TABS: { value: EnquiryStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "converted", label: "Converted" },
  { value: "dismissed", label: "Dismissed" },
  { value: "spam", label: "Spam" },
];

const KIND_TONE: Record<EnquiryKind, string> = {
  price_unlock: "bg-warning-surface phone-skin:bg-amber-50 text-warning-foreground phone-skin:text-amber-700 border-warning-border phone-skin:border-amber-200",
  demo_request: "bg-accent-violet-surface phone-skin:bg-violet-50 text-accent-violet-foreground phone-skin:text-violet-700 border-accent-violet-border phone-skin:border-violet-200",
  contact: "bg-brand-surface phone-skin:bg-sky-50 text-brand-foreground phone-skin:text-sky-700 border-brand-border phone-skin:border-sky-200",
  meeting_booking: "bg-success-surface phone-skin:bg-emerald-50 text-success-foreground phone-skin:text-emerald-700 border-success-border phone-skin:border-emerald-200",
};

const PAGE_SIZE = 50;

const kindLabel = (e: WebsiteEnquiry) => ENQUIRY_KIND_LABELS[e.kind] ?? e.kind_label;

function KindBadge({ enquiry }: { enquiry: WebsiteEnquiry }) {
  return (
    <span className={cn("inline-flex shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
      KIND_TONE[enquiry.kind] ?? "bg-muted text-muted-foreground border-border")}>
      {kindLabel(enquiry)}
    </span>
  );
}

/** The page the enquiry came from: a path as it is, a full URL shortened to its path. */
function pageLabel(page: string | null): string {
  if (!page) return "";
  if (page.startsWith("/")) return page;
  try {
    const u = new URL(page);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`;
  } catch {
    return page;
  }
}

type Act = (e: WebsiteEnquiry) => void;

/** What can be done with one enquiry, for the card and the table row alike. */
function Actions({ enquiry, busy, canManage, onConvert, onStatus, compact }: {
  enquiry: WebsiteEnquiry;
  busy: boolean;
  canManage: boolean;
  onConvert: Act;
  onStatus: (e: WebsiteEnquiry, status: "new" | "dismissed" | "spam") => void;
  compact?: boolean;
}) {
  if (enquiry.status === "converted" && enquiry.lead_id) {
    return (
      <Button asChild size="sm" variant="outline" className={compact ? "" : "h-10"}>
        <Link to={`/sales/leads/${enquiry.lead_id}`}>
          Open lead{enquiry.lead_code ? ` ${enquiry.lead_code}` : ""}
          <ArrowRight className="ml-1 h-3.5 w-3.5" />
        </Link>
      </Button>
    );
  }
  if (!canManage) return null;

  const size = compact ? "h-8" : "h-10";
  if (enquiry.status === "dismissed" || enquiry.status === "spam") {
    return (
      <Button size="sm" variant="outline" className={size} disabled={busy} onClick={() => onStatus(enquiry, "new")}>
        <RotateCcw className="mr-1 h-3.5 w-3.5" /> Move to New
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" className={size} disabled={busy} onClick={() => onConvert(enquiry)}>
        <UserPlus className="mr-1 h-3.5 w-3.5" /> Convert to lead
      </Button>
      <Button size="sm" variant="outline" className={size} disabled={busy} onClick={() => onStatus(enquiry, "dismissed")}>
        <Ban className="mr-1 h-3.5 w-3.5" /> Dismiss
      </Button>
      <Button size="sm" variant="ghost" className={cn(size, "text-destructive hover:text-destructive")} disabled={busy}
        onClick={() => onStatus(enquiry, "spam")}>
        <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Mark spam
      </Button>
    </div>
  );
}

function EnquiryCard({ enquiry, highlighted, ...actions }: {
  enquiry: WebsiteEnquiry;
  highlighted: boolean;
  busy: boolean;
  canManage: boolean;
  onConvert: Act;
  onStatus: (e: WebsiteEnquiry, status: "new" | "dismissed" | "spam") => void;
}) {
  return (
    <div className={cn("rounded-2xl border bg-card p-4 shadow-sm", highlighted && "border-primary ring-2 ring-primary/30")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-card-foreground">{enquiry.name}</p>
          {enquiry.company && <p className="truncate text-xs text-muted-foreground">{enquiry.company}</p>}
        </div>
        <KindBadge enquiry={enquiry} />
      </div>

      <div className="mt-3 space-y-1 text-sm">
        <a href={`mailto:${enquiry.email}`} className="flex min-w-0 items-center gap-2 text-primary hover:underline">
          <Mail className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{enquiry.email}</span>
        </a>
        {enquiry.phone && (
          <a href={`tel:${enquiry.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 text-primary hover:underline">
            <Phone className="h-3.5 w-3.5 shrink-0" />{enquiry.phone}
          </a>
        )}
        {enquiry.page && (
          <p className="flex min-w-0 items-center gap-2 text-muted-foreground" title={enquiry.page}>
            <Globe className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{pageLabel(enquiry.page)}</span>
          </p>
        )}
      </div>

      {enquiry.message && (
        <p className="mt-3 whitespace-pre-wrap break-words rounded-xl border bg-muted/30 px-3 py-2 text-sm text-card-foreground line-clamp-6">
          {enquiry.message}
        </p>
      )}

      <p className="mt-3 text-[11px] text-muted-foreground">
        {formatDateTime(enquiry.created_at)}
        {enquiry.handled_by_name && enquiry.status !== "new" ? ` · ${enquiry.status} by ${enquiry.handled_by_name}` : ""}
      </p>

      <div className="mt-3">
        <Actions enquiry={enquiry} {...actions} />
      </div>
    </div>
  );
}

export default function SalesEnquiries() {
  const { can } = useSalesAccess();
  const canManage = can("sales.leads.create");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusId = Number(searchParams.get("enquiry")) || null;

  const [status, setStatus] = useState<EnquiryStatus>("new");
  const [kind, setKind] = useState<EnquiryKind | "all">("all");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<WebsiteEnquiry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState<EnquiryCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [focused, setFocused] = useState<WebsiteEnquiry | null>(null);
  const focusHandled = useRef(false);

  // Search as you type, without a request per keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchText.trim()), 300);
    return () => window.clearTimeout(t);
  }, [searchText]);

  const loadCounts = useCallback(() => {
    salesEnquiriesApi.counts({ fresh: true }).then(setCounts).catch(() => undefined);
  }, []);

  const load = useCallback((nextPage = 1) => {
    setLoading(true);
    salesEnquiriesApi
      .list({ status, kind: kind === "all" ? undefined : kind, search: search || undefined, page: nextPage, limit: PAGE_SIZE })
      .then((res) => {
        const rows = res.data ?? [];
        setItems((prev) => (nextPage === 1 ? rows : [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))]));
        setPage(res.pagination?.page ?? nextPage);
        setTotalPages(res.pagination?.total_pages ?? 1);
        setError(null);
      })
      .catch((e: unknown) => {
        const message = errorMessage(e, "Could not load enquiries");
        setError(message);
        toast.error(message);
      })
      .finally(() => setLoading(false));
  }, [status, kind, search]);

  useEffect(() => { load(1); }, [load]);
  useEffect(loadCounts, [loadCounts]);

  // Opened from a notification (?enquiry=12): show its tab and mark it.
  useEffect(() => {
    if (!focusId || focusHandled.current) return;
    focusHandled.current = true;
    salesEnquiriesApi.get(focusId)
      .then((e) => { setFocused(e); setStatus(e.status); })
      .catch(() => toast.error("That enquiry could not be found"));
  }, [focusId]);

  const shown = focused && focused.status === status && !items.some((i) => i.id === focused.id) && !search && kind === "all"
    ? [focused, ...items]
    : items;

  const replace = (updated: WebsiteEnquiry) => {
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setFocused((f) => (f && f.id === updated.id ? updated : f));
  };

  const onConvert = async (e: WebsiteEnquiry) => {
    setBusyId(e.id);
    try {
      const res = await salesEnquiriesApi.convert(e.id);
      // Kept in place with its "Open lead" link until the list is reloaded.
      replace(res.enquiry);
      const code = res.lead.lead_code ? ` ${res.lead.lead_code}` : "";
      toast.success(res.created ? `Lead${code} created` : `Already converted to lead${code}`, {
        action: { label: "Open lead", onClick: () => navigate(`/sales/leads/${res.lead.id}`) },
      });
      loadCounts();
    } catch (err) {
      toast.error(errorMessage(err, "Could not convert the enquiry"));
    } finally {
      setBusyId(null);
    }
  };

  const onStatus = async (e: WebsiteEnquiry, next: "new" | "dismissed" | "spam") => {
    setBusyId(e.id);
    try {
      await salesEnquiriesApi.setStatus(e.id, next);
      setItems((prev) => prev.filter((i) => i.id !== e.id));
      setFocused((f) => (f && f.id === e.id ? null : f));
      toast.success(next === "new" ? "Moved back to New" : next === "spam" ? "Marked as spam" : "Dismissed");
      loadCounts();
    } catch (err) {
      toast.error(errorMessage(err, "Could not update the enquiry"));
    } finally {
      setBusyId(null);
    }
  };

  const actionProps = { canManage, onConvert, onStatus };
  const filtered = Boolean(search) || kind !== "all";
  const emptyText = filtered
    ? "No enquiries match these filters."
    : status === "new"
      ? "No new enquiries. Pricing unlocks, demo requests, contact forms and booked meetings from the website land here."
      : `No ${TABS.find((t) => t.value === status)?.label.toLowerCase()} enquiries.`;

  return (
    <SalesLayout>
      <RecordListPage>
        <PageHeader title="Enquiries" subtitle="Leads from the website, waiting to become sales leads" />

        <Tabs value={status} onValueChange={(v) => setStatus(v as EnquiryStatus)}>
          <TabsList className="grid h-auto w-full grid-cols-4 md:inline-grid md:w-auto">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="h-9 gap-1.5 px-2 md:px-4">
                {t.label}
                {counts && counts[t.value] > 0 && (
                  <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                    t.value === "new" ? "bg-destructive text-white" : "bg-muted-foreground/15")}>
                    {counts[t.value] > 99 ? "99+" : counts[t.value]}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-12 pl-9 md:h-10"
              placeholder="Search name, email, phone, company, message…"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          <Select value={kind} onValueChange={(v) => setKind(v as EnquiryKind | "all")}>
            <SelectTrigger className="h-12 md:h-10 md:w-52" aria-label="Kind">
              <SelectValue placeholder="All kinds" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All kinds</SelectItem>
              {(Object.keys(ENQUIRY_KIND_LABELS) as EnquiryKind[]).map((k) => (
                <SelectItem key={k} value={k}>{ENQUIRY_KIND_LABELS[k]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading && items.length === 0 ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 w-full rounded-2xl" />)}
          </div>
        ) : error && items.length === 0 ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
            {error}
            <div className="mt-3">
              <Button variant="outline" size="sm" onClick={() => load(1)}>Try again</Button>
            </div>
          </div>
        ) : shown.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card/50 p-10 text-center">
            <Inbox className="mx-auto h-7 w-7 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">{emptyText}</p>
          </div>
        ) : (
          <>
            {/* Phone: one card per enquiry. */}
            <div className="space-y-3 md:hidden">
              {shown.map((e) => (
                <EnquiryCard key={e.id} enquiry={e} highlighted={e.id === focusId} busy={busyId === e.id} {...actionProps} />
              ))}
            </div>

            {/* Desktop: a table. */}
            <div className="hidden md:block">
              <Panel flush>
                <ScrollableX>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-muted/50">
                        {["Kind", "Name", "Email", "Phone", "Page", "Received", ""].map((h) => (
                          <th key={h || "actions"} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((e) => (
                        <tr key={e.id} className={cn("border-b align-top transition-colors hover:bg-muted/30", e.id === focusId && "bg-primary/[0.05]")}>
                          <td className="px-4 py-3"><KindBadge enquiry={e} /></td>
                          <td className="max-w-[280px] px-4 py-3">
                            <p className="font-medium text-card-foreground">{e.name}</p>
                            {e.company && <p className="text-xs text-muted-foreground">{e.company}</p>}
                            {e.message && (
                              <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground line-clamp-3" title={e.message}>
                                {e.message}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <a href={`mailto:${e.email}`} className="text-primary hover:underline">{e.email}</a>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {e.phone ? <a href={`tel:${e.phone.replace(/[^\d+]/g, "")}`} className="text-primary hover:underline">{e.phone}</a> : "—"}
                          </td>
                          <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground" title={e.page ?? undefined}>
                            {pageLabel(e.page) || "—"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                            {formatDateTime(e.created_at)}
                            {e.handled_by_name && e.status !== "new" && (
                              <p className="text-[11px]">{e.status} by {e.handled_by_name}</p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <Actions enquiry={e} busy={busyId === e.id} compact {...actionProps} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollableX>
              </Panel>
            </div>

            {page < totalPages && (
              <div className="flex justify-center">
                <Button variant="outline" disabled={loading} onClick={() => load(page + 1)}>
                  {loading ? <><Loader label="Loading enquiries" /><span className="hidden phone-skin:inline">Loading…</span></> : "Load more"}
                </Button>
              </div>
            )}
          </>
        )}
      </RecordListPage>
    </SalesLayout>
  );
}
