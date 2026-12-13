import { useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useGoBack } from "@/hooks/useGoBack";
import { toast } from "sonner";
import { ArrowLeft, ChevronDown, FileText, Home, ListOrdered, PieChart, Plus, Search, X } from "lucide-react";
import { SalesLayout } from "@/components/sales/SalesLayout";
import { Empty, Loading, usePhoneApp } from "@/components/phone/PhoneKit";
import { useSalesOnly } from "@/hooks/useSalesOnly";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/shared/ConfirmDialog";
import { opsFinanceApi } from "@/lib/api/ops";
import { errorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/utils";
import type { OpsExpense, OpsOtherIncome, OpsPayment } from "@/types/ops";
import { categoryLabel, timeLabel } from "./components/ExpenseBits";
import { moneyByMonth, totalOf, useMoney, type MoneyMonth } from "./components/MoneyBits";
import { LoadError } from "@/components/shared/LoadError";
import { categoryColour, categoryIcon, INCOME_ICON } from "./components/MoneyLook";

/*
 * The Money Tracker, in the phone app (/sales/money): the company's money the
 * way the Money Manager app shows it. A month at a time, day by day; charts of
 * where it went and came from; a report of every month; one big + to add.
 * It reads and writes the same income, expenses and other income as Finance
 * on the computer, so the two always agree.
 */

type Tab = "records" | "charts" | "reports";
const ALL = "all";

/** Rupees without the sign: "1,04,772", or "36,630.60" when there are paise. */
const amt = (n: number) => Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const signed = (n: number) => (n < 0 ? "−" : "") + amt(n);
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthName = (ym: string, style: "long" | "short" = "short") => new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: style });
const dayTitle = (d: string) => {
  const date = new Date(`${d}T00:00:00`);
  return { day: date.toLocaleDateString("en-IN", { month: "short", day: "numeric" }), weekday: date.toLocaleDateString("en-IN", { weekday: "long" }) };
};

const PAYMENT_TYPE: Record<OpsPayment["type"], string> = { advance: "Advance", mid: "Mid payment", final: "Final payment", amc: "AMC", other: "Payment" };

/** One line in the tracker: an expense (money out) or income (money in). */
interface Entry {
  key: string;
  kind: "expense" | "project" | "amc" | "other";
  id: number;
  date: string;
  time: string | null;
  title: string;
  sub: string;
  /** What it is grouped under in the charts. */
  group: string;
  /** An expense's category as stored, for opening Expenses filtered to it. */
  raw?: string;
  /** Positive in, negative out. */
  amount: number;
  notes: string | null;
}

function entriesOf(payments: OpsPayment[], expenses: OpsExpense[], other: OpsOtherIncome[]): Entry[] {
  const out: Entry[] = [];
  for (const e of expenses) out.push({
    key: `e${e.id}`, kind: "expense", id: e.id, date: e.date, time: e.time ?? null,
    title: e.description?.trim() || categoryLabel(e.category),
    sub: [categoryLabel(e.category), e.project_name].filter(Boolean).join(" · "),
    group: categoryLabel(e.category), raw: e.category, amount: -Number(e.amount), notes: e.notes ?? null,
  });
  for (const p of payments) out.push({
    key: `p${p.id}`, kind: p.type === "amc" ? "amc" : "project", id: p.id, date: p.payment_date, time: null,
    title: p.project_name || p.client_name || "Payment",
    sub: [PAYMENT_TYPE[p.type], p.client_name].filter(Boolean).join(" · "),
    group: p.type === "amc" ? "AMC" : (p.project_name || p.client_name || "Projects"), amount: Number(p.amount), notes: p.notes,
  });
  for (const o of other) out.push({
    key: `o${o.id}`, kind: "other", id: o.id, date: o.date, time: null,
    title: o.source, sub: "Other income", group: o.source, amount: Number(o.amount), notes: o.notes,
  });
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? "").localeCompare(a.time ?? "") || b.id - a.id);
}

/** The round coloured icon at the start of a line. */
function EntryIcon({ entry, size = "md" }: { entry: Entry; size?: "md" | "lg" }) {
  const Icon = entry.kind === "expense" ? categoryIcon(entry.group) : INCOME_ICON[entry.kind === "amc" ? "amc" : entry.kind === "other" ? "other" : "project"];
  const bg = entry.kind === "expense" ? categoryColour(entry.group) : "var(--chart-category-emerald)";
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full text-white", size === "lg" ? "h-14 w-14" : "h-11 w-11")} style={{ backgroundColor: bg }}>
      <Icon className={size === "lg" ? "h-7 w-7" : "h-5 w-5"} />
    </span>
  );
}

export default function MoneyTracker() {
  const phone = usePhoneApp();
  const { salesOnly, loading: roleLoading } = useSalesOnly();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "records";
  const month = params.get("month") || thisMonth();
  const kind = params.get("kind") === "income" ? "income" : "expenses";
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState<Entry | null>(null);
  const { payments, expenses, other, loading, error, reload } = useMoney();

  const location = useLocation();
  const { goBack } = useGoBack();
  /*
   * Tabs and Back, as in a phone app: Charts or Reports opened from Records
   * is one step, so Back (the arrow or the phone's) returns to Records; moving
   * between Charts and Reports does not add steps.
   */
  const tabbed = !!(location.state as { tabbed?: boolean } | null)?.tabbed;
  const openTab = (t: Tab, extra: Record<string, string | null> = {}) => {
    const changes = { ...extra, tab: t === "records" ? null : t };
    if (t === "records" && tabbed && Object.keys(extra).length === 0) { goBack("/sales/money"); return; }
    if (t === tab && Object.keys(extra).length === 0) return;
    const push = tab === "records" && t !== "records";
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(changes)) { if (v === null) n.delete(k); else n.set(k, v); }
      return n;
    }, push ? { state: { tabbed: true } } : { replace: true, state: t === "records" ? null : location.state });
  };
  const set = (changes: Record<string, string | null>) => setParams((p) => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(changes)) { if (v === null) n.delete(k); else n.set(k, v); }
    return n;
  }, { replace: true, state: location.state }); // a month change keeps the tab's step

  const entries = useMemo(() => entriesOf(payments, expenses, other), [payments, expenses, other]);
  const months = useMemo(() => {
    const m = moneyByMonth(payments, expenses, other);
    // This month is always there to pick, even before anything is in it.
    if (!m.some((x) => x.month === thisMonth())) m.unshift({ month: thisMonth(), project: 0, amc: 0, other: 0, income: 0, spent: 0, profit: 0 });
    return m.sort((a, b) => b.month.localeCompare(a.month));
  }, [payments, expenses, other]);
  const all = useMemo(() => totalOf(months), [months]);
  const current = month === ALL ? all : months.find((m) => m.month === month) ?? { income: 0, spent: 0, profit: 0 };

  // A swipe left or right on the list moves a month, as in the app it copies.
  const touch = useRef<{ x: number; y: number } | null>(null);
  const step = (dir: 1 | -1) => {
    if (month === ALL) return;
    const i = months.findIndex((m) => m.month === month);
    const next = months[i - dir];
    if (next) set({ month: next.month });
  };

  // On a computer, wait for the role: a sales user goes to the /sales copy.
  if (!phone && roleLoading) return <Loading />;
  if (!phone) return <Navigate to={salesOnly ? "/sales/profit-loss" : "/finance/profit-loss"} replace />;

  const shown = query.trim()
    ? entries.filter((e) => `${e.title} ${e.sub} ${e.notes ?? ""} ${Math.abs(e.amount)}`.toLowerCase().includes(query.trim().toLowerCase()))
    : month === ALL ? [] : entries.filter((e) => e.date.startsWith(month));

  const openEntry = (e: Entry) => (e.kind === "expense" ? navigate(`/sales/expenses/${e.id}`) : setOpen(e));

  return (
    <SalesLayout>
      <header className="sticky top-0 z-20 -mx-4 -mt-4 bg-gradient-to-b from-primary to-sky-600 px-2 pb-4 pt-[env(safe-area-inset-top)] text-primary-foreground shadow-sm dark:to-sky-800">
        <div className="flex h-14 items-center gap-1">
          <button type="button" aria-label="Back" onClick={() => (tab !== "records" ? openTab("records") : goBack("/sales"))} className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/20">
            <ArrowLeft className="h-6 w-6" />
          </button>
          <h1 className="flex-1 truncate text-center !text-lg !font-bold !text-primary-foreground">Money Tracker</h1>
          {tab === "reports" ? <span className="w-11" /> : <button type="button" aria-label={searching ? "Close search" : "Search"} onClick={() => { setSearching(!searching); setQuery(""); }}
            className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/20">
            {searching ? <X className="h-6 w-6" /> : <Search className="h-6 w-6" />}
          </button>}
        </div>
        {error ? null : tab === "reports" ? (
          // The balance screen, as Money Manager shows it: the total balance, then what went out and came in.
          <div className="px-2 text-center">
            <p className="text-sm opacity-90">Total balance</p>
            <p className="text-4xl font-bold tabular-nums leading-tight">{loading ? "…" : signed(all.profit)}</p>
            <div className="mt-3 grid grid-cols-2 divide-x divide-white/30">
              <div><p className="text-sm opacity-90">Expenses</p><p className="text-lg font-semibold tabular-nums">{loading ? "…" : amt(all.spent)}</p></div>
              <div><p className="text-sm opacity-90">Income</p><p className="text-lg font-semibold tabular-nums">{loading ? "…" : amt(all.income)}</p></div>
            </div>
          </div>
        ) : searching ? (
          <div className="px-2">
            <input autoFocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search every month: food, server, 560…"
              className="h-12 w-full rounded-full border-0 bg-white px-5 text-base text-foreground outline-none placeholder:text-muted-foreground" />
          </div>
        ) : (
          <div className="flex items-center gap-2 px-2">
            {/* The month: tap to pick another, or every month. A native picker under a plain box. */}
            <label className="relative flex shrink-0 flex-col items-center rounded-xl bg-white/15 px-3 py-1.5 active:bg-white/25">
              <span className="text-[11px] leading-none opacity-85">{month === ALL ? "Every" : month.slice(0, 4)}</span>
              <span className="mt-0.5 flex items-center gap-0.5 text-xl font-bold leading-none">{month === ALL ? "All" : monthName(month)}<ChevronDown className="h-4 w-4" /></span>
              <select aria-label="Month" value={month} onChange={(e) => set({ month: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0">
                <option value={ALL}>All months</option>
                {months.map((m) => <option key={m.month} value={m.month}>{monthName(m.month, "long")} {m.month.slice(0, 4)}</option>)}
              </select>
            </label>
            {/* Tap the figures for the balance screen: every month in one table. */}
            <button type="button" onClick={() => openTab("reports")} aria-label="Total balance, month by month"
              className="grid min-w-0 flex-1 grid-cols-3 gap-1 rounded-xl py-1 text-center active:bg-white/15">
              <Figure label="Expenses" value={loading ? "…" : amt(current.spent)} />
              <Figure label="Income" value={loading ? "…" : amt(current.income)} />
              <Figure label={month === ALL ? "Balance" : "Total balance"} value={loading ? "…" : signed(all.profit)} />
            </button>
          </div>
        )}
      </header>

      <div
        className="min-h-[50vh]"
        onTouchStart={(e) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }}
        onTouchEnd={(e) => {
          const s = touch.current; touch.current = null;
          if (!s || tab !== "records" || query) return;
          const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
          if (Math.abs(dx) > 70 && Math.abs(dy) < 50) step(dx < 0 ? 1 : -1);
        }}
      >
        {error ? <LoadError message={error} retry={reload} /> : loading ? <Loading /> : tab === "charts" ? (
          <Charts entries={entries} months={months} month={month} kind={kind} onMonth={(m) => set({ month: m })} onKind={(k) => set({ kind: k === "income" ? "income" : null })} />
        ) : tab === "reports" ? (
          <MonthTable months={months} onMonth={(m) => openTab("records", { month: m })} />
        ) : month === ALL && !query ? (
          <MonthTable months={months} onMonth={(m) => set({ month: m })} />
        ) : (
          <DayList entries={shown} onOpen={openEntry} searching={!!query.trim()}
            empty={query ? "Nothing matches that" : `Nothing in ${monthName(month, "long")} yet`}
            monthTotal={month !== ALL && !query ? current.profit : null} />
        )}
      </div>

      <IncomeSheet entry={open} onClose={() => setOpen(null)} onDeleted={() => setOpen(null)} />
      <BottomBar tab={tab} onTab={(t) => openTab(t)} addTo={`/sales/money/add${month !== ALL && month !== thisMonth() ? `?date=${month}-01` : ""}`} />
    </SalesLayout>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-xs opacity-85">{label}</p>
      <p className="truncate text-base font-bold tabular-nums leading-tight">{value}</p>
    </div>
  );
}

/** A month's lines, day by day: each day's heading carries what went out and came in that day. */
function DayList({ entries, onOpen, empty, searching, monthTotal }: {
  entries: Entry[]; onOpen: (e: Entry) => void; empty: string; searching: boolean; monthTotal: number | null;
}) {
  const days = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return [...m.entries()];
  }, [entries]);
  if (entries.length === 0) {
    return <Empty icon={FileText} text={empty} action={<Button asChild className="rounded-full"><Link to="/sales/money/add"><Plus className="h-4 w-4" /> Add</Link></Button>} />;
  }
  return (
    <div className="-mx-4">
      {monthTotal !== null && (
        <p className="px-4 pb-1 pt-3 text-right text-xs text-muted-foreground">
          This month: <span className={cn("font-semibold tabular-nums", monthTotal >= 0 ? "text-emerald-700" : "text-red-600")}>{signed(monthTotal)}</span>
        </p>
      )}
      {days.map(([date, list]) => {
        const out = list.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0);
        const inn = list.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
        const t = dayTitle(date);
        return (
          <section key={date}>
            <div className="flex items-baseline gap-2 border-b bg-muted/40 px-4 pb-2 pt-4 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{t.day}</span>
              <span className="flex-1">{searching ? date.slice(0, 4) : t.weekday}</span>
              {out > 0 && <span className="tabular-nums">Expenses: {amt(out)}</span>}
              {inn > 0 && <span className="tabular-nums text-emerald-700">Income: {amt(inn)}</span>}
            </div>
            <div className="divide-y bg-card">
              {list.map((e) => (
                <button key={e.key} type="button" onClick={() => onOpen(e)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-muted/70">
                  <EntryIcon entry={e} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base text-foreground">{e.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{[e.sub, timeLabel(e.time)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <span className={cn("shrink-0 text-base font-medium tabular-nums", e.amount < 0 ? "text-foreground" : "text-emerald-700")}>
                    {e.amount < 0 ? "−" : ""}{amt(e.amount)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Every month in one table — Month, Expenses, Income, Balance — a row opens the month. */
function MonthTable({ months, onMonth }: { months: MoneyMonth[]; onMonth: (m: string) => void }) {
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))];
  return (
    <div className="-mx-4">
      <div className="grid grid-cols-[3.5rem_1fr_1fr_1fr] gap-2 border-b px-4 py-3 text-sm text-muted-foreground">
        <span>Month</span><span className="text-right">Expenses</span><span className="text-right">Income</span><span className="text-right">Balance</span>
      </div>
      {years.map((y) => (
        <section key={y}>
          <p className="px-4 pb-1 pt-4 text-sm text-muted-foreground">{y}</p>
          <div className="divide-y bg-card">
            {months.filter((m) => m.month.startsWith(y)).map((m) => (
              <button key={m.month} type="button" onClick={() => onMonth(m.month)}
                className="grid min-h-14 w-full grid-cols-[3.5rem_1fr_1fr_1fr] items-center gap-2 px-4 text-left tabular-nums active:bg-muted/70">
                <span className="text-base font-medium text-foreground">{monthName(m.month)}</span>
                <span className="text-right">{amt(m.spent)}</span>
                <span className="text-right text-emerald-700">{amt(m.income)}</span>
                <span className={cn("text-right font-medium", m.profit < 0 && "text-red-600")}>{signed(m.profit)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Where the money went (or came from) in a month or in all of them: a ring and a bar for each. */
function Charts({ entries, months, month, kind, onMonth, onKind }: {
  entries: Entry[]; months: MoneyMonth[]; month: string; kind: "expenses" | "income"; onMonth: (m: string) => void; onKind: (k: string) => void;
}) {
  const navigate = useNavigate();
  const { rows, raw } = useMemo(() => {
    const m = new Map<string, number>();
    const r = new Map<string, string>();
    for (const e of entries) {
      if ((kind === "expenses") !== (e.amount < 0)) continue;
      if (month !== ALL && !e.date.startsWith(month)) continue;
      m.set(e.group, (m.get(e.group) ?? 0) + Math.abs(e.amount));
      if (e.raw) r.set(e.group, e.raw);
    }
    return { rows: [...m.entries()].sort((a, b) => b[1] - a[1]), raw: r };
  }, [entries, kind, month]);
  const total = rows.reduce((s, r) => s + r[1], 0);
  const colour = (g: string) => (kind === "expenses" ? categoryColour(g) : categoryColour(`in:${g}`));
  const last = (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; })();

  return (
    <div className="space-y-4 pt-3">
      <div className="grid grid-cols-2 rounded-full bg-muted p-1">
        {(["expenses", "income"] as const).map((k) => (
          <button key={k} type="button" onClick={() => onKind(k)} aria-pressed={kind === k}
            className={cn("h-10 rounded-full text-sm font-semibold", kind === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground")}>
            {k === "expenses" ? "Expenses" : "Income"}
          </button>
        ))}
      </div>
      <div className="eco-noscrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {[{ v: ALL, l: "All time" }, ...months.map((m) => ({ v: m.month, l: m.month === thisMonth() ? "This month" : m.month === last ? "Last month" : `${monthName(m.month)} ${m.month.slice(2, 4)}` }))].map((o) => (
          <button key={o.v} type="button" onClick={() => onMonth(o.v)} aria-pressed={month === o.v}
            className={cn("h-9 shrink-0 rounded-full px-4 text-sm font-medium", month === o.v ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>
            {o.l}
          </button>
        ))}
      </div>

      {rows.length === 0 ? <Empty icon={PieChart} text={kind === "expenses" ? "Nothing spent in this period" : "No income in this period"} /> : (
        <>
          <div className="flex items-center gap-4 rounded-2xl border bg-card p-4">
            <Donut parts={rows.map(([g, v]) => ({ value: v, colour: colour(g) }))} label={amt(total)} />
            <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
              {rows.slice(0, 5).map(([g, v]) => (
                <li key={g} className="flex items-center gap-2">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: colour(g) }} />
                  <span className="min-w-0 flex-1 truncate">{g}</span>
                  <span className="tabular-nums text-muted-foreground">{((v / total) * 100).toFixed(1)}%</span>
                </li>
              ))}
              {rows.length > 5 && <li className="text-xs text-muted-foreground">+{rows.length - 5} more below</li>}
            </ul>
          </div>
          <div className="-mx-4 divide-y border-y bg-card">
            {rows.map(([g, v]) => {
              const Icon = kind === "expenses" ? categoryIcon(g) : g === "AMC" ? INCOME_ICON.amc : INCOME_ICON.project;
              const pct = (v / total) * 100;
              const body = (
                <>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white" style={{ background: colour(g) }}><Icon className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="min-w-0 flex-1 truncate text-base text-foreground">{g}</p>
                      <span className="shrink-0 font-medium tabular-nums">{amt(v)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-muted"><div className="h-2 rounded-full" style={{ width: `${Math.max(2, pct)}%`, background: colour(g) }} /></div>
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{pct.toFixed(1)}%</span>
                    </div>
                  </div>
                </>
              );
              return kind === "expenses" ? (
                <button key={g} type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-muted/70"
                  onClick={() => navigate(`/sales/expenses?category=${encodeURIComponent(raw.get(g) ?? g)}${month !== ALL ? `&month=${month}` : ""}`)}>{body}</button>
              ) : <div key={g} className="flex items-center gap-3 px-4 py-3">{body}</div>;
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** A ring cut into each part's share, the total in the middle. */
function Donut({ parts, label }: { parts: { value: number; colour: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = 42, c = 2 * Math.PI * r;
  let at = 0;
  return (
    <div className="relative h-36 w-36 shrink-0">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="14" className="stroke-muted" />
        {parts.map((p, i) => {
          const len = (p.value / total) * c;
          const el = <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={p.colour} strokeWidth="14" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-at} />;
          at += len;
          return el;
        })}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-base font-bold tabular-nums">{label}</span>
    </div>
  );
}

/** A payment or other income, opened from the list. Other income can be deleted here. */
function IncomeSheet({ entry, onClose, onDeleted }: { entry: Entry | null; onClose: () => void; onDeleted: () => void }) {
  const { salesOnly } = useSalesOnly();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!entry || entry.kind !== "other") return;
    if (!(await confirm({ title: "Delete this income?", description: `${entry.title} · ₹${amt(entry.amount)}`, confirmLabel: "Delete", destructive: true }))) return;
    setBusy(true);
    try { await opsFinanceApi.deleteOtherIncome(entry.id); toast.success("Income deleted"); onDeleted(); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Sheet open={!!entry} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="bottom" className="rounded-t-3xl pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        {entry && (
          <>
            <SheetHeader className="items-center text-center">
              <EntryIcon entry={entry} size="lg" />
              <SheetTitle className="pt-2">{entry.title}</SheetTitle>
              <p className="text-3xl font-bold tabular-nums text-emerald-700">₹{amt(entry.amount)}</p>
            </SheetHeader>
            <dl className="mt-4 divide-y rounded-2xl border text-sm">
              <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted-foreground">Date</dt><dd>{new Date(`${entry.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", weekday: "short" })}</dd></div>
              <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted-foreground">What</dt><dd className="text-right">{entry.sub}</dd></div>
              {entry.notes && <div className="px-4 py-3"><dt className="text-muted-foreground">Notes</dt><dd className="mt-1 whitespace-pre-wrap">{entry.notes}</dd></div>}
            </dl>
            <div className="mt-4 grid gap-2">
              {entry.kind === "other"
                ? <Button variant="outline" className="h-12 text-destructive" disabled={busy} onClick={() => void remove()}>Delete this income</Button>
                : !salesOnly && <Button asChild variant="outline" className="h-12"><Link to={`/finance/payments/${entry.id}`}>Open the payment</Link></Button>}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** The tracker's own tabs, with the big + in the middle and the way back to the Sales app. */
function BottomBar({ tab, onTab, addTo }: { tab: Tab; onTab: (t: Tab) => void; addTo: string }) {
  // "Sales" steps back to Home when Home opened the tracker, rather than stacking another Home.
  const { goUp } = useGoBack();
  const item = (t: Tab, label: string, Icon: typeof Home) => (
    <button type="button" onClick={() => onTab(t)} aria-current={tab === t ? "page" : undefined}
      className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-xs", tab === t ? "font-semibold text-primary" : "font-medium text-muted-foreground")}>
      <Icon className="h-6 w-6" />{label}
    </button>
  );
  return (
    <nav aria-label="Money Tracker" className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid max-w-2xl grid-cols-5 items-end">
        {item("records", "Records", ListOrdered)}
        {item("charts", "Charts", PieChart)}
        <div className="flex justify-center">
          <Link to={addTo} aria-label="Add" className="-mt-7 mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-background active:scale-95">
            <Plus className="h-8 w-8" />
          </Link>
        </div>
        {item("reports", "Reports", FileText)}
        <Link to="/sales" onClick={(e) => { e.preventDefault(); goUp("/sales"); }} className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground">
          <Home className="h-6 w-6" />Sales
        </Link>
      </div>
    </nav>
  );
}
