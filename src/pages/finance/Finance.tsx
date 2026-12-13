import { STATUS_TONES } from "@/lib/statusTones";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { StatCard } from "@/components/shared/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { TableLoaderRow } from "@/components/ui/loader";
import { TableSkeleton } from "@/components/shared/TableSkeleton";
import { cn } from "@/lib/utils";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { ListCard } from "@/components/shared/ListCard";
import { pluralize } from "@/lib/format";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListActions } from "@/components/shared/ListActions";
import { ListTableHeaders } from "@/components/shared/ListTableHeaders";
import type { Column } from "@/components/shared/ListShell";
import { useTableSort } from "@/hooks/useListSort";
import { opsProjectsApi } from "@/lib/api/ops";
import { useExpensesQuery, useFinanceSummaryQuery, useOtherIncomeQuery, usePaymentsQuery } from "@/hooks/useMoneyQueries";
import { formatDate } from "@/lib/format";
import { rowOpenProps, ROW_OPEN_CLASS } from "@/lib/rowNav";
import type { OpsPayment, OpsFinanceSummary, OpsProject, OpsOtherIncome } from "@/types/ops";
import { IndianRupee, Plus, Receipt, Scale, ShieldCheck, TrendingUp, TrendingDown, Wallet, Clock } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { usePagedRows } from "@/hooks/usePagedRows";
import { PaymentDialog } from "@/pages/crm/components/PaymentDialog";
import { OtherIncomeDialog } from "./components/OtherIncomeDialog";
import { MoneyCards } from "./components/MoneyBits";

const payStatusStyles: Record<string, string> = {
  paid:    STATUS_TONES.success,
  partial: STATUS_TONES.warning,
  pending: STATUS_TONES.neutral,
  overdue: STATUS_TONES.danger,
};

const TABS = ["summary", "payments", "other"] as const;
const TAB_LABEL: Record<Tab, string> = { summary: "By project", payments: "Payments", other: "Other income" };
type Tab = typeof TABS[number];

const moneyByProject: Column<OpsFinanceSummary["by_project"][number]>[] = [
  { key: "project", label: "Project", sortValue: (p) => p.name },
  { key: "client", label: "Client", sortValue: (p) => p.client_name },
  { key: "quoted", label: "Quoted", align: "right", sortValue: (p) => p.quoted },
  { key: "received", label: "Received", align: "right", sortValue: (p) => p.received },
  { key: "balance", label: "Balance", align: "right", sortValue: (p) => p.balance },
  { key: "status", label: "Status", sortValue: (p) => p.payment_status },
  { key: "amc", label: "AMC a year", align: "right", sortValue: (p) => p.amc_per_year || null },
  { key: "due", label: "AMC next due", sortValue: (p) => p.amc_next_due },
  { key: "spent", label: "Spent", align: "right", sortValue: (p) => p.expenses || null },
];

const paymentColumns: Column<OpsPayment>[] = [
  { key: "date", label: "Date", sortValue: (p) => p.payment_date },
  { key: "client", label: "Client", sortValue: (p) => [p.client_code, p.client_name].filter(Boolean).join(" ") },
  { key: "project", label: "Project", sortValue: (p) => [p.project_code, p.project_name].filter(Boolean).join(" ") },
  { key: "amount", label: "Amount", align: "right", sortValue: (p) => Number(p.amount) },
  { key: "type", label: "For", sortValue: (p) => p.type === "amc" ? "AMC" : p.type },
  { key: "mode", label: "Mode", sortValue: (p) => p.mode.replace("_", " ") },
  { key: "reference", label: "Reference", sortValue: (p) => p.reference },
  { key: "by", label: "Recorded by", sortValue: (p) => p.recorded_by },
];

const incomeColumns: Column<OpsOtherIncome>[] = [
  { key: "date", label: "Date", sortValue: (i) => i.date },
  { key: "from", label: "From", sortValue: (i) => i.source },
  { key: "amount", label: "Amount", align: "right", sortValue: (i) => Number(i.amount) },
  { key: "notes", label: "Notes", sortValue: (i) => i.notes },
  { key: "by", label: "Added by", sortValue: (i) => i.added_by },
];

export default function Finance() {
  const navigate = useNavigate();
  // The tab and month live in the address, so coming back from a payment or
  // expense lands on the same tab and month.
  const [params, setParams] = useSearchParams();
  const activeTab: Tab = (TABS as readonly string[]).includes(params.get("tab") ?? "") ? params.get("tab") as Tab : "summary";
  // Expenses and P&L have their own pages now; an old ?tab= link goes there.
  useEffect(() => {
    if (params.get("tab") === "expenses") navigate("/finance/expenses", { replace: true });
    if (params.get("tab") === "pl") navigate("/finance/profit-loss", { replace: true });
  }, [params, navigate]);
  const currentMonth = new Date().toISOString().slice(0, 7);
  const month = params.get("month") || currentMonth;
  const setParam = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(k, v); return n; }, { replace: true });

  const clearMonth = () => setParams((p) => { const n = new URLSearchParams(p); n.delete("month"); return n; }, { replace: true });

  const summaryQuery = useFinanceSummaryQuery(month);
  const paymentsQuery = usePaymentsQuery(month);
  const expensesQuery = useExpensesQuery(month);
  const otherQuery = useOtherIncomeQuery();
  const summary = summaryQuery.data;
  const payments = paymentsQuery.data ?? [];
  const expenses = expensesQuery.data ?? [];
  const other = otherQuery.data ?? [];
  const queries = [summaryQuery, paymentsQuery, expensesQuery, otherQuery];
  const loading = queries.some((query) => query.data === undefined);
  const refreshing = !loading && queries.some((query) => query.isFetching);
  const error = queries.some((query) => query.isError && !(query.isFetching && query.data === undefined))
    ? "Could not load finance data for this month" : null;
  const loadAll = () => Promise.all(queries.map((query) => query.refetch({ cancelRefetch: false })));

  const [projects, setProjects] = useState<OpsProject[]>([]);
  const [payOpen, setPayOpen] = useState(false);
  // null adds a new entry; undefined closes the dialog.
  const [otherEdit, setOtherEdit] = useState<OpsOtherIncome | null | undefined>(undefined);
  const summaryTable = useTableSort(summary?.by_project ?? [], moneyByProject);
  const paymentTable = useTableSort(payments, paymentColumns);
  const incomeTable = useTableSort(other, incomeColumns);
  const pagedPayments = usePagedRows(loading ? [] : paymentTable.rows, "payment");

  useEffect(() => {
    opsProjectsApi.list().then(r => setProjects(r.data ?? [])).catch(() => {});
  }, []);

  const fmt = (n: number | null | undefined) => "₹" + Number(n ?? 0).toLocaleString("en-IN");
  const monthName = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const monthShort = new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });

  const exportMenu = <T,>(rows: T[], columns: Column<T>[]) => (
    <ListActions filename={`finance-${activeTab}-${month}`} rows={loading ? [] : rows} columns={columns}>
      {activeTab === "other" && <DropdownMenuItem onSelect={() => setOtherEdit(null)}><Plus className="h-4 w-4" /> Add other income</DropdownMenuItem>}
      <DropdownMenuItem onSelect={() => navigate("/finance/expenses")}><Receipt className="h-4 w-4" /> Expenses</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => navigate("/finance/profit-loss")}><Scale className="h-4 w-4" /> Profit &amp; Loss</DropdownMenuItem>
    </ListActions>
  );

  return (
    <RecordListPage>
      <PageHeader
        title="Income"
        subtitle={loading || error ? undefined : `${pluralize(payments.length, "payment")} · ${monthName}`}
        primaryAction={<>
          <Input type="month" value={month} onChange={e => e.target.value && setParam("month", e.target.value)} className="w-[160px]" aria-label="Month" />
          <Button onClick={() => setPayOpen(true)}><Plus className="h-4 w-4" /> Add Payment</Button>
        </>}
        secondaryActions={activeTab === "summary" ? exportMenu(summaryTable.rows, moneyByProject)
          : activeTab === "payments" ? exportMenu(paymentTable.rows, paymentColumns)
          : exportMenu(incomeTable.rows, incomeColumns)}
      />

      <MoneyCards />

      {error && <ListCard><EmptyState variant="error" message={error} onRetry={() => void loadAll()} /></ListCard>}
      {(!error || !loading) && <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard loading={loading} title="Collected" value={summary && fmt(summary.total_collected_month)}
            subtitle={!loading && summary ? `Projects ${fmt(summary?.project_collected_month)} · AMC ${fmt(summary?.amc_collected_month)}${summary?.other_income_month ? ` · Other ${fmt(summary.other_income_month)}` : ""}` : undefined} icon={Wallet} subtitleColor="muted" />
          <StatCard loading={loading} title="Expenses" value={summary && fmt(summary.total_expenses_month)} subtitle={loading ? undefined : `${expenses.length} in ${monthShort}`} icon={TrendingDown} accent="rose" subtitleColor="muted" />
          <StatCard loading={loading} title="Net profit" value={summary && fmt(summary.net_profit_month)} subtitle={`${monthShort}: in − out`} icon={TrendingUp}
            accent={(summary?.net_profit_month ?? 0) >= 0 ? "emerald" : "rose"} subtitleColor="muted" />
          <StatCard loading={loading} title="Projects due" value={summary && fmt(summary.total_pending)} subtitle="Still to collect on projects" icon={Clock} accent="amber" subtitleColor="muted" />
          <StatCard loading={loading} title="AMC due" value={summary && fmt(summary.amc_due)} subtitle="Within 30 days or overdue" icon={ShieldCheck} accent="violet" subtitleColor="muted" />
      </div>

      <div className="flex gap-1 bg-muted/40 rounded-lg p-1 w-fit">
        {TABS.map(tab => (
          <button key={tab} onClick={() => setParam("tab", tab)}
            className={cn("px-4 py-1.5 text-xs font-medium rounded-md transition-colors",
              activeTab === tab ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {TAB_LABEL[tab]}
          </button>
        ))}
      </div>

      {activeTab === "summary" && (
        <ListCard refreshing={refreshing} title="Money by project" subtitle="Every project — open one to see its payments, AMC and expenses">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <ListTableHeaders columns={moneyByProject} {...summaryTable} />
              </tr>
            </thead>
            <tbody>
              {loading && <TableSkeleton cols={9} />}
              {!loading && summaryTable.rows.length === 0 && (
                <EmptyState colSpan={9} message="No projects" />
              )}
              {!loading && summaryTable.rows.map(p => (
                <tr key={p.id} className={cn("border-b hover:bg-muted/30 transition-colors", ROW_OPEN_CLASS)} {...rowOpenProps(() => navigate(`/finance/projects/${p.id}`))}>
                  <td className="py-3 px-4">
                    <div className="font-medium text-card-foreground">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{[p.project_code, p.stage].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="py-3 px-4 text-card-foreground">{p.client_name ?? "—"}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-card-foreground">{fmt(p.quoted)}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-success-foreground font-medium">
                    {fmt(p.received)} <span className="text-xs font-normal text-muted-foreground">{p.pct_collected}%</span>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-danger-foreground font-medium">{fmt(p.balance)}</td>
                  <td className="py-3 px-4">
                    <Badge className={cn("border capitalize text-xs", payStatusStyles[p.payment_status] ?? "bg-muted text-muted-foreground")}>
                      {p.payment_status}
                    </Badge>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-card-foreground">{p.amc_per_year ? fmt(p.amc_per_year) : "—"}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {p.amc_next_due ? <span className={cn((p.amc_due ?? 0) > 0 ? "text-warning-foreground font-medium" : "text-card-foreground")}>{formatDate(p.amc_next_due)}</span> : "—"}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums text-card-foreground">{p.expenses ? fmt(p.expenses) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ListCard>
      )}

      {activeTab === "payments" && (
        <ListCard refreshing={refreshing} title={`Payments — ${monthName}`} subtitle="Open a payment to see it, change it or delete it" footer={pagedPayments.pager}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <ListTableHeaders columns={paymentColumns} {...paymentTable} />
              </tr>
            </thead>
            <tbody>
              {loading && <TableSkeleton cols={8} />}
              {!loading && payments.length === 0 && (
                month !== currentMonth
                  ? <EmptyState colSpan={8} variant="no-matches" message={`No payments in ${monthName}`} onClear={clearMonth} />
                  : <EmptyState colSpan={8} message={`No payments in ${monthName}`} onCreate={() => setPayOpen(true)} createLabel="Add payment" />
              )}
              {!loading && pagedPayments.rows.map(p => (
                <tr key={p.id} className={cn("border-b hover:bg-muted/30 transition-colors", ROW_OPEN_CLASS)} {...rowOpenProps(() => navigate(`/finance/payments/${p.id}`))}>
                  <td className="py-3 px-4 text-card-foreground whitespace-nowrap">{formatDate(p.payment_date)}</td>
                  <td className="py-3 px-4 text-card-foreground">
                    {p.client_code && <span className="mr-1 font-mono text-xs text-muted-foreground">{p.client_code}</span>}{p.client_name ?? "—"}
                  </td>
                  <td className="py-3 px-4 text-card-foreground">
                    {p.project_code && <span className="mr-1 font-mono text-xs text-muted-foreground">{p.project_code}</span>}{p.project_name ?? "—"}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium text-success-foreground">{fmt(p.amount)}</td>
                  <td className="py-3 px-4">
                    {p.type === "amc" ? <Badge variant="outline" className="border-accent-violet-border bg-accent-violet-surface text-accent-violet-foreground">AMC</Badge> : <span className="capitalize text-card-foreground">{p.type}</span>}
                  </td>
                  <td className="py-3 px-4 capitalize text-card-foreground">{p.mode.replace("_"," ")}</td>
                  <td className="py-3 px-4 text-card-foreground">{p.reference || "—"}</td>
                  <td className="py-3 px-4 text-card-foreground">{p.recorded_by || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ListCard>
      )}

      {activeTab === "other" && (
        <ListCard refreshing={refreshing} title={loading ? "Other income" : `Other income — ${pluralize(other.length, "record")} · ${fmt(other.reduce((s, o) => s + Number(o.amount), 0))}`}
          subtitle="Other income such as prizes and grants. Open a record to change or delete it.">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50"><ListTableHeaders columns={incomeColumns} {...incomeTable} /></tr>
            </thead>
            <tbody>
              {loading && <TableLoaderRow colSpan={5} className="h-10 min-h-0 py-0" />}
              {!loading && other.length === 0 && (
                <EmptyState colSpan={5} message="No other income yet" onCreate={() => setOtherEdit(null)} createLabel="Add income" />
              )}
              {!loading && incomeTable.rows.map(o => (
                <tr key={o.id} className={cn("border-b hover:bg-muted/30 transition-colors", ROW_OPEN_CLASS, o.date.startsWith(month) && "bg-primary/5")}
                  {...rowOpenProps(() => setOtherEdit(o))}>
                  <td className="py-3 px-4 text-card-foreground whitespace-nowrap">{formatDate(o.date)}</td>
                  <td className="py-3 px-4 font-medium text-card-foreground">{o.source}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-medium text-success-foreground">{fmt(o.amount)}</td>
                  <td className="py-3 px-4 text-muted-foreground max-w-xs truncate">{o.notes || "—"}</td>
                  <td className="py-3 px-4 text-card-foreground">{o.added_by || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ListCard>
      )}

      </>}
      <OtherIncomeDialog income={otherEdit} onOpenChange={(v) => { if (!v) setOtherEdit(undefined); }} />

      <PaymentDialog open={payOpen} onOpenChange={setPayOpen}
        projects={projects.map((p) => ({ id: p.id, client_id: p.client_id, name: `${p.name}${p.client_name ? ` — ${p.client_name}` : ""}`, project_code: p.project_code, balance: p.balance }))} />
    </RecordListPage>
  );
}
