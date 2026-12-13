import { Fragment, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { FileUp, Plus, Receipt, Tag, TrendingDown } from "lucide-react";
import { LoadError } from "@/components/shared/LoadError";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { ListCard } from "@/components/shared/ListCard";
import { pluralize } from "@/lib/format";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListActions } from "@/components/shared/ListActions";
import { ListTableHeaders } from "@/components/shared/ListTableHeaders";
import type { Column } from "@/components/shared/ListShell";
import { useTableSort } from "@/hooks/useListSort";
import { StatCard } from "@/components/shared/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableSkeleton } from "@/components/shared/TableSkeleton";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SalesLayout } from "@/components/sales/SalesLayout";
import { Avatar, Chips, Empty, Fab, List, Loading, Row, SearchBox, TopBar, usePhoneApp } from "@/components/phone/PhoneKit";
import { useSalesOnly } from "@/hooks/useSalesOnly";
import { usePagedRows } from "@/hooks/usePagedRows";
import { useExpensesQuery } from "@/hooks/useMoneyQueries";
import { formatDate } from "@/lib/format";
import { rowOpenProps, ROW_OPEN_CLASS } from "@/lib/rowNav";
import { cn } from "@/lib/utils";
import type { OpsExpense } from "@/types/ops";
import { categoryLabel, monthLabel, timeLabel } from "./components/ExpenseBits";
import { ImportExpensesDialog } from "./components/ImportExpenses";
import { MoneyCards } from "./components/MoneyBits";

const ALL = "all";
const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const expenseColumns: Column<OpsExpense>[] = [
  { key: "date", label: "Date", sortValue: (e) => e.date },
  { key: "time", label: "Time", sortValue: (e) => e.time },
  { key: "category", label: "Category", sortValue: (e) => categoryLabel(e.category) },
  { key: "what", label: "What for / notes", sortValue: (e) => [e.description, e.notes].filter(Boolean).join(" · ") },
  { key: "amount", label: "Amount", align: "right", sortValue: (e) => Math.round(Number(e.amount)) },
  { key: "project", label: "Project / event", sortValue: (e) => e.project_name ?? e.pitch_name },
  { key: "by", label: "Added by", sortValue: (e) => e.added_by },
];
const monthColumns: Column<ReturnType<typeof byMonth>[number]>[] = [
  { key: "month", label: "Month", sortValue: (m) => m.month },
  { key: "count", label: "Expenses", align: "right", sortValue: (m) => m.n },
  { key: "spent", label: "Spent", align: "right", sortValue: (m) => Math.round(m.total) },
  { key: "biggest", label: "Biggest", sortValue: (m) => categoryLabel(m.top) },
];

const EMPTY_EXPENSES: OpsExpense[] = [];

/** Month by month: how many and how much, newest first. */
function byMonth(items: OpsExpense[]) {
  const m = new Map<string, { n: number; total: number; cats: Map<string, number> }>();
  for (const e of items) {
    const k = e.date.slice(0, 7);
    const v = m.get(k) ?? { n: 0, total: 0, cats: new Map() };
    v.n++; v.total += Number(e.amount);
    v.cats.set(e.category, (v.cats.get(e.category) ?? 0) + Number(e.amount));
    m.set(k, v);
  }
  return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, v]) => ({
    month, n: v.n, total: v.total, top: [...v.cats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "",
  }));
}

/** Every expense: month by month, by category, with a search; each opens its own page. */
export default function Expenses() {
  const phone = usePhoneApp();
  const navigate = useNavigate();
  // Month and category live in the address, so Back from an expense lands on the same list.
  const [params, setParams] = useSearchParams();
  const month = params.get("month") ?? ALL;
  const category = params.get("category") ?? ALL;
  const setParam = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(k, v); return n; }, { replace: true });
  const { data, isFetching, isError, refetch } = useExpensesQuery();
  const items = data ?? EMPTY_EXPENSES;
  const loading = data === undefined;
  const refreshing = !loading && isFetching;
  const error = isError && !(loading && isFetching) ? "Could not load expenses" : null;
  const reload = () => refetch({ cancelRefetch: false });
  const loadError = error && <LoadError message={error} retry={reload} />;
  const [search, setSearch] = useState("");
  const [importing, setImporting] = useState(false);

  const months = useMemo(() => byMonth(items), [items]);
  const categories = useMemo(() => [...new Set(items.map((e) => e.category))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b))), [items]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((e) =>
      (month === ALL || e.date.startsWith(month)) &&
      (category === ALL || e.category === category) &&
      (!q || [e.description, e.notes, e.category, e.project_name, e.pitch_name, e.added_by].some((v) => (v ?? "").toLowerCase().includes(q))));
  }, [items, month, category, search]);
  const table = useTableSort(shown, expenseColumns);
  const monthTable = useTableSort(months, monthColumns);
  const paged = usePagedRows(loading ? [] : table.rows, "expense");
  const total = shown.reduce((s, e) => s + Number(e.amount), 0);
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of shown) m.set(e.category, (m.get(e.category) ?? 0) + Number(e.amount));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [shown]);
  const period = month === ALL ? "All time" : monthLabel(month);
  // A "sales" user has the Sales app only, on a computer too: its copies under /sales.
  const { salesOnly } = useSalesOnly();
  const base = phone || salesOnly ? "/sales/expenses" : "/finance/expenses";

  if (phone) {
    // Newest month first, each month its own list with its total.
    const groups = byMonth(shown).map((g) => ({ ...g, rows: shown.filter((e) => e.date.startsWith(g.month)) }));
    return (
      <SalesLayout>
        <TopBar title="Expenses" sub={loading || error ? period : `${period} · ${fmt(total)}`} back="/sales/more" />
        <Chips value={month} onChange={(v) => setParam("month", v)}
          options={[{ value: ALL, label: "All" }, ...months.map((m) => ({ value: m.month, label: monthLabel(m.month, true) }))]} />
        <SearchBox value={search} onChange={setSearch} placeholder="Search expenses" />
        {loadError || (loading ? <Loading /> : shown.length === 0 ? (
          <Empty icon={Receipt} text="No expenses here" />
        ) : (
          <div className="space-y-4">
            {groups.map((g) => (
              <List key={g.month} title={`${monthLabel(g.month)} · ${g.n}`} right={<span className="text-xs font-semibold text-red-600">{fmt(g.total)}</span>}>
                {g.rows.map((e) => (
                  <Row key={e.id} to={`${base}/${e.id}`} avatar={<Avatar icon={Receipt} tone="danger" />}
                    title={e.description || categoryLabel(e.category)}
                    meta={<span className="font-semibold text-red-600">{fmt(Number(e.amount))}</span>}
                    sub={[categoryLabel(e.category), formatDate(e.date), timeLabel(e.time)].filter(Boolean).join(" · ")} />
                ))}
              </List>
            ))}
          </div>
        ))}
        <Fab to={`${base}/new`} icon={Plus} label="Add" />
      </SalesLayout>
    );
  }

  const isFiltered = month !== ALL || category !== ALL || search.trim() !== "";
  const clearFilters = () => { setSearch(""); setParams({}, { replace: true }); };
  const openCreate = () => navigate(`${base}/new`);

  return (
    <RecordListPage>
      <PageHeader
        title="Expenses"
        subtitle={loading || error ? undefined : `${pluralize(shown.length, "expense")}${isFiltered ? " matching" : ""} · ${period}`}
        primaryAction={<Button onClick={openCreate}><Plus className="h-4 w-4" /> Add Expense</Button>}
        secondaryActions={
          <ListActions filename="expenses" rows={loading ? [] : table.rows} columns={expenseColumns}>
            <DropdownMenuItem onSelect={() => setImporting(true)}><FileUp className="h-4 w-4" /> Import</DropdownMenuItem>
          </ListActions>
        }
      />

      <MoneyCards />

      {error && <ListCard><EmptyState variant="error" message={error} onRetry={reload} /></ListCard>}
      {(!error || !loading) && <>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <StatCard loading={loading} title="Spent" value={loading ? undefined : fmt(total)} subtitle={period} icon={TrendingDown} accent="rose" subtitleColor="muted" />
        <StatCard loading={loading} title="Expenses" value={loading ? undefined : String(shown.length)} subtitle={category === ALL ? "All categories" : categoryLabel(category)} icon={Receipt} accent="sky" subtitleColor="muted" />
        <StatCard loading={loading} title="Biggest category" value={loading ? undefined : byCategory[0] ? categoryLabel(byCategory[0][0]) : "—"}
          subtitle={loading ? undefined : byCategory[0] ? fmt(byCategory[0][1]) : "Nothing spent"} icon={Tag} accent="amber" subtitleColor="muted" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ListCard title="Month by month" subtitle="Click a month to see its expenses">
          <table className="w-full text-sm">
            <thead><tr className="border-b bg-muted/50"><ListTableHeaders columns={monthColumns} {...monthTable} /></tr></thead>
            <tbody>
              {loading && <TableSkeleton cols={4} rows={1} />}
              {!loading && months.length === 0 && <EmptyState colSpan={4} message="No expenses yet" />}
              {monthTable.rows.map((m) => (
                <tr key={m.month} className={cn("border-b transition-colors hover:bg-muted/30", ROW_OPEN_CLASS, month === m.month && "bg-primary/5")}
                  {...rowOpenProps(() => setParam("month", month === m.month ? ALL : m.month))}>
                  <td className="py-2.5 px-4 font-medium text-card-foreground">{monthLabel(m.month)}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums">{m.n}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums font-medium text-danger-foreground">{fmt(m.total)}</td>
                  <td className="py-2.5 px-4 text-muted-foreground">{categoryLabel(m.top)}</td>
                </tr>
              ))}
            </tbody>
            {months.length > 1 && (
              <tfoot><tr className="font-semibold">
                <td className="py-2.5 px-4">All time</td>
                <td className="py-2.5 px-4 text-right tabular-nums">{items.length}</td>
                <td className="py-2.5 px-4 text-right tabular-nums text-danger-foreground">{fmt(items.reduce((s, e) => s + Number(e.amount), 0))}</td>
                <td />
              </tr></tfoot>
            )}
          </table>
        </ListCard>

        <Panel title="By category" subtitle={period}>
          {byCategory.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Nothing spent</p> : (
            <div className="space-y-2">
              {byCategory.map(([c, amt]) => (
                <button key={c} type="button" onClick={() => setParam("category", category === c ? ALL : c)} className="block w-full text-left">
                  <div className="flex items-center justify-between text-sm">
                    <span className={cn("text-card-foreground", category === c && "font-semibold text-primary")}>{categoryLabel(c)}</span>
                    <span className="tabular-nums font-medium text-card-foreground">{fmt(amt)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-muted">
                    <div className="h-1.5 rounded-full bg-chart-expense" style={{ width: `${total > 0 ? Math.max(2, (amt / total) * 100) : 0}%` }} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <ListCard refreshing={refreshing} title={loading ? period : `${period} — ${pluralize(shown.length, "expense")} · ${fmt(total)}`}
        subtitle="Open an expense to see its notes, change it or delete it" footer={paged.pager}
        filters={<>
          <Select value={month} onValueChange={(v) => setParam("month", v)}>
            <SelectTrigger className="w-[200px]" aria-label="Month"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All time</SelectItem>
              {months.map((m) => <SelectItem key={m.month} value={m.month}>{monthLabel(m.month)} · {fmt(m.total)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={category} onValueChange={(v) => setParam("category", v)}>
            <SelectTrigger className="w-[200px]" aria-label="Category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {categories.map((c) => <SelectItem key={c} value={c}>{categoryLabel(c)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input placeholder="Search what for, notes, project…" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-[280px]" />
          {isFiltered && (
            <Button variant="ghost" size="sm" aria-label="Clear filters" onClick={clearFilters}>Clear</Button>
          )}
        </>}
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <ListTableHeaders columns={expenseColumns} {...table} />
            </tr>
          </thead>
          <tbody>
            {loading && <TableSkeleton cols={7} />}
            {!loading && shown.length === 0 && (
              isFiltered ? <EmptyState colSpan={7} variant="no-matches" onClear={clearFilters} />
                : <EmptyState colSpan={7} message="No expenses here" onCreate={openCreate} createLabel="Add expense" />
            )}
            {!loading && paged.rows.map((e, i) => {
              // With all months shown, each month starts with its own heading and total.
              const m = e.date.slice(0, 7);
              const head = month === ALL && (!table.sort || table.sort === "date") && (i === 0 || paged.rows[i - 1].date.slice(0, 7) !== m);
              const mt = months.find((x) => x.month === m);
              return (
                <Fragment key={e.id}>
                  {head && (
                    <tr className="border-b bg-muted/30">
                      <td colSpan={4} className="py-2 px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{monthLabel(m)} · {mt?.n ?? 0}</td>
                      <td className="py-2 px-4 text-right text-xs font-semibold tabular-nums text-danger-foreground">{fmt(mt?.total ?? 0)}</td>
                      <td colSpan={2} />
                    </tr>
                  )}
                  <tr className={cn("border-b hover:bg-muted/30 transition-colors", ROW_OPEN_CLASS)} {...rowOpenProps(() => navigate(`${base}/${e.id}`))}>
                    <td className="py-3 px-4 whitespace-nowrap text-card-foreground">{formatDate(e.date)}</td>
                    <td className="py-3 px-4 whitespace-nowrap text-muted-foreground">{timeLabel(e.time) || "—"}</td>
                    <td className="py-3 px-4 text-card-foreground">{categoryLabel(e.category)}</td>
                    <td className="py-3 px-4 text-card-foreground">
                      {e.description || "—"}
                      {e.notes && <div className="max-w-xs truncate text-xs text-muted-foreground">{e.notes}</div>}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium text-danger-foreground">{fmt(Number(e.amount))}</td>
                    <td className="py-3 px-4 text-card-foreground">{e.project_name ?? e.pitch_name ?? "—"}</td>
                    <td className="py-3 px-4 text-card-foreground">{e.added_by || "—"}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </ListCard>

      </>}
      <ImportExpensesDialog open={importing} onOpenChange={setImporting} />
    </RecordListPage>
  );
}
