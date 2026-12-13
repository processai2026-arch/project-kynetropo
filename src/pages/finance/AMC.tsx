import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { rowOpenProps, ROW_OPEN_CLASS } from "@/lib/rowNav";
import { Button } from "@/components/ui/button";
import { pluralize } from "@/lib/format";
import { TableSkeleton } from "@/components/shared/TableSkeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { ListCard } from "@/components/shared/ListCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListActions } from "@/components/shared/ListActions";
import { ListTableHeaders } from "@/components/shared/ListTableHeaders";
import type { Column } from "@/components/shared/ListShell";
import { useTableSort } from "@/hooks/useListSort";
import { opsAmcApi } from "@/lib/api/ops";
import { formatDate } from "@/lib/format";
import type { OpsAmcRecord } from "@/types/ops";
import { Plus, Pencil, CheckCircle, FileText, Trash2, Users } from "lucide-react";
import { ActionDialog } from "@/components/shared/ActionDialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { RowActionsMenu } from "@/components/shared/RowActionsMenu";
import { usePagedRows } from "@/hooks/usePagedRows";
import { AmcCollectDialog, AmcPriceParts, AmcSheetDialog, AmcStatusBadge, AmcUsageDialog, AmcYearBadge, amcPlanLabel, dueText } from "./components/AmcDialogs";

const columns: Column<OpsAmcRecord>[] = [
  { key: "client", label: "Client", sortValue: (a) => a.client_name },
  { key: "project", label: "Project", sortValue: (a) => a.project_name },
  { key: "annual", label: "Per year", sortValue: (a) => Number(a.amount) },
  { key: "this-year", label: "This year", sortValue: (a) => !a.term_paid ? "Not paid" : a.in_free_year ? "1st year free" : "Paid" },
  { key: "renewal", label: "Renewal", sortValue: (a) => a.renewal_date },
  { key: "due", label: "Next due", sortValue: (a) => a.due_date },
  { key: "status", label: "Status", sortValue: (a) => a.status === "due" ? "Due soon" : a.status },
];
const colCount = columns.length + 1;

export default function AMC() {
  const navigate = useNavigate();
  const [items, setItems]       = useState<OpsAmcRecord[]>([]);

  const [loading, setLoading]   = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const table = useTableSort(items, columns);
  const paged = usePagedRows(loading || error ? [] : table.rows, "AMC record");
  const [statusFilter, setStatusFilter] = useState("all");
  const [collecting, setCollecting] = useState<OpsAmcRecord | null>(null);
  /** Users or storage changed: the yearly price follows. */
  const [usageOf, setUsageOf] = useState<OpsAmcRecord | null>(null);
  /** The AMC sheet being previewed for the client. */
  const [sheetOf, setSheetOf] = useState<OpsAmcRecord | null>(null);
  const [removing, setRemoving]     = useState<OpsAmcRecord | null>(null);

  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = {};
      if (statusFilter !== "all") params.status = statusFilter;
      const { data } = await opsAmcApi.list(params);
      if (!Array.isArray(data)) throw new Error("Incomplete AMC data");
      if (current === request.current) setItems(data);
    } catch {
      if (current === request.current) setError("Failed to load AMC records");
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
    const sequence = request;
    return () => { sequence.current++; };
  }, [load]);
  // Add and edit are pages, so the long form scrolls with the page.
  const openCreate = () => navigate("/amc/new");
  const openEdit   = (a: OpsAmcRecord) => navigate(`/amc/${a.id}/edit`);

  const counts = {
    due:     items.filter(a => a.status === "due").length,
    overdue: items.filter(a => a.status === "overdue").length,
  };
  const subtitle = loading || error ? undefined : [
    pluralize(items.length, "AMC record"),
    counts.overdue > 0 && `${counts.overdue} overdue`,
    counts.due > 0 && `${counts.due} due soon`,
  ].filter(Boolean).join(" · ");

  return (
    <RecordListPage>
      <PageHeader
        title="AMC"
        subtitle={subtitle}
        primaryAction={<Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add AMC</Button>}
        secondaryActions={<ListActions filename="amc" rows={loading || error ? [] : table.rows} columns={columns} />}
      />

      <ListCard title="AMC Records" footer={paged.pager}
        filters={
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Status" className="w-[160px]"><SelectValue placeholder="All statuses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="due">Due Soon</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
          </SelectContent>
        </Select>
        }
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50">
              <ListTableHeaders columns={columns} {...table} />
              <th data-list-actions="" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && <TableSkeleton cols={colCount} />}
            {!loading && error && <EmptyState colSpan={colCount} variant="error" message={error} onRetry={() => void load()} />}
            {!loading && !error && items.length === 0 && (statusFilter === "all"
              ? <EmptyState colSpan={colCount} message="No AMC records found" onCreate={openCreate} createLabel="Add AMC" />
              : <EmptyState colSpan={colCount} variant="no-matches" onClear={() => setStatusFilter("all")} />)}
            {!loading && paged.rows.map(a => {
              const rowColor = a.status === "overdue" ? "bg-danger-surface/40" : a.status === "due" ? "bg-warning-surface/40" : "";
              return (
                <tr key={a.id} className={cn("border-b hover:bg-muted/30 transition-colors", ROW_OPEN_CLASS, rowColor)} {...rowOpenProps(() => navigate(`/amc/${a.id}`))}>
                  <td className="py-3 px-4">
                    <Link to={`/clients/${a.client_id}`} className="font-medium text-card-foreground hover:text-primary">{a.client_name}</Link>
                    {a.client_company && <div className="text-xs text-muted-foreground">{a.client_company}</div>}
                  </td>
                  <td className="py-3 px-4">
                    <Link to={`/projects/${a.project_id}`} className="text-card-foreground hover:text-primary">{a.project_name}</Link>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-medium text-card-foreground">₹{Number(a.amount).toLocaleString("en-IN")}</div>
                    <div className="text-xs text-muted-foreground">{amcPlanLabel(a)}</div>
                    <AmcPriceParts amc={a} />
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <AmcYearBadge amc={a} />
                    <div className="text-xs text-muted-foreground mt-0.5">from {formatDate(a.start_date)}</div>
                  </td>
                  <td className="py-3 px-4 text-card-foreground whitespace-nowrap">{formatDate(a.renewal_date)}</td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="text-card-foreground">{formatDate(a.due_date)}</div>
                    <div className="text-xs">{dueText(a.days_until_due)}</div>
                  </td>
                  <td className="py-3 px-4"><AmcStatusBadge status={a.status} /></td>
                  <td data-list-actions="">
                    <RowActionsMenu ariaLabel={`Actions for AMC of ${a.project_name}`}>
                      <DropdownMenuItem onSelect={() => openEdit(a)}><Pencil className="h-4 w-4" /> Edit AMC</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setSheetOf(a)}><FileText className="h-4 w-4" /> AMC sheet</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setCollecting(a)}>
                        <CheckCircle className="h-4 w-4" /> {a.term_paid ? "Collect renewal" : "Collect this year's AMC"}
                      </DropdownMenuItem>
                      {((a.user_plans?.length ?? 0) > 0 || a.storage_gb) ? (
                        <DropdownMenuItem onSelect={() => setUsageOf(a)}><Users className="h-4 w-4" /> Update users and storage</DropdownMenuItem>
                      ) : null}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(a)}>
                        <Trash2 className="h-4 w-4" /> Delete AMC
                      </DropdownMenuItem>
                    </RowActionsMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ListCard>

      <AmcSheetDialog amc={sheetOf} onClose={() => setSheetOf(null)} />
      <AmcUsageDialog
        open={usageOf !== null}
        onOpenChange={(v) => { if (!v) setUsageOf(null); }}
        amc={usageOf}
        onSaved={() => void load()}
      />
      <AmcCollectDialog
        open={collecting !== null}
        onOpenChange={(v) => { if (!v) setCollecting(null); }}
        amc={collecting}
        onSaved={load}
      />
      <ActionDialog
        open={removing !== null}
        onOpenChange={(v) => { if (!v) setRemoving(null); }}
        title="Delete this AMC?"
        destructive
        confirmLabel="Delete AMC"
        description={removing && <p>
          {removing.client_name} · {removing.project_name}, ₹{Number(removing.amount).toLocaleString("en-IN")} a year.
          {!removing.renewed && removing.payment_id ? " Its first-year payment is taken out of Finance too." : " Payments already recorded stay in Finance."}
        </p>}
        onConfirm={async () => { if (removing) { await opsAmcApi.remove(removing.id); await load(); } }}
        successMessage="AMC deleted"
      />
    </RecordListPage>
  );
}
