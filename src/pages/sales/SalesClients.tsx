import { Skeleton } from "@/components/ui/skeleton";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Building2, CalendarClock, Lock, Search, User } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { opsClientsApi } from "@/lib/api/ops";
import { useClientList } from "@/hooks/useClientList";
import { SalesLayout } from "@/components/sales/SalesLayout";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { formatDate } from "@/components/sales/SalesBits";
import type { OpsClient } from "@/types/ops";
import { cn } from "@/lib/utils";
import { Avatar, Block, Chips, Empty, List, Loading, Pill, Row, SearchBox, usePhoneApp, type Tone } from "@/components/phone/PhoneKit";

/**
 * Clients — the customer records from the admin dashboard, read-only.
 *
 * This is the same `ops_clients` data the dashboard's Clients page shows, not a
 * sales-side copy of it. Nothing here can be edited: a client's details, its
 * project and every figure on it are owned by the dashboard, and one screen
 * quietly disagreeing with another about what a customer has paid is worse than
 * having to switch screens to change it.
 *
 * What sales can still DO with a client lives on its lead — log a call, book a
 * meeting, schedule a follow-up — so a client that came through sales links
 * there. That is an action on the sales record, not an edit of the customer.
 */
const inr = (n: number) =>
  "₹" + Math.round(n).toLocaleString("en-IN");

const healthStyles: Record<string, string> = {
  green: "bg-success-surface phone-skin:bg-emerald-50 text-success-foreground phone-skin:text-emerald-700 border-success-border phone-skin:border-emerald-200",
  yellow: "bg-warning-surface phone-skin:bg-amber-50 text-warning-foreground phone-skin:text-amber-600 border-warning-border phone-skin:border-amber-200",
  red: "bg-danger-surface phone-skin:bg-red-50 text-danger-foreground phone-skin:text-red-600 border-danger-border phone-skin:border-red-200",
};

const paymentStyles: Record<string, string> = {
  paid: "bg-success-surface phone-skin:bg-emerald-50 text-success-foreground phone-skin:text-emerald-700 border-success-border phone-skin:border-emerald-200",
  partial: "bg-warning-surface phone-skin:bg-amber-50 text-warning-foreground phone-skin:text-amber-600 border-warning-border phone-skin:border-amber-200",
  pending: "bg-muted text-muted-foreground border-border",
  overdue: "bg-danger-surface phone-skin:bg-red-50 text-danger-foreground phone-skin:text-red-600 border-danger-border phone-skin:border-red-200",
};

/** One figure. Dashes for absent rather than ₹0, which would be a claim. */
function Money({ label, value, tone }: { label: string; value: number | null; tone?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("truncate text-sm font-semibold tabular-nums", tone ?? "text-card-foreground")}>
        {value === null ? "—" : inr(value)}
      </p>
    </div>
  );
}

function ClientCard({ client }: { client: OpsClient }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-card-foreground">{client.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {client.phone || "no phone"}
            {client.email ? ` · ${client.email}` : ""}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
            healthStyles[client.health] ?? "bg-muted text-muted-foreground border-border",
          )}
        >
          {client.health}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full border bg-muted/60 px-2 py-0.5 text-[11px] text-muted-foreground">
          {client.stage}
        </span>
        {client.payment_status && (
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize",
              paymentStyles[client.payment_status] ?? "",
            )}
          >
            {client.payment_status}
          </span>
        )}
      </div>

      {/* Project */}
      <div className="mt-3 rounded-xl border bg-muted/30 px-3 py-2">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Project</p>
        <p className="truncate text-sm text-card-foreground">
          {client.project_name ?? <span className="text-muted-foreground">No project yet</span>}
        </p>
      </div>

      {/* The money */}
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Money label="Amount" value={client.quoted} />
        <Money label="Paid" value={client.received} tone="text-success-foreground phone-skin:text-emerald-700" />
        <Money
          label="Balance"
          value={client.balance_due}
          tone={client.balance_due && client.balance_due > 0 ? "text-danger-foreground phone-skin:text-red-600" : undefined}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {client.owner && (
          <span className="inline-flex items-center gap-1">
            <User className="h-3 w-3" />
            {client.owner}
          </span>
        )}
        {client.next_followup && (
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-3 w-3" />
            Follow-up {formatDate(client.next_followup.slice(0, 10))}
          </span>
        )}
        {client.days_since_contact !== null && (
          <span>{client.days_since_contact}d since contact</span>
        )}
      </div>

      {client.sales_lead_id && (
        <Link
          to={`/sales/leads/${client.sales_lead_id}`}
          className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
        >
          Open the sales record — call, meeting, follow-up →
        </Link>
      )}
    </div>
  );
}

export default function SalesClients() {
  const phone = usePhoneApp();
  const list = useClientList<OpsClient>(
    async () => (await opsClientsApi.list()).data ?? [],
    {
      searchText: (c) => [c.name, c.phone, c.email, c.client_code, c.owner],
      filters: {
        stage: (c, v) => c.stage === v,
      },
    },
  );

  // Stages come from the loaded data rather than a fixed list, so a stage
  // renamed in the dashboard does not quietly disappear from this filter.
  const stages = useMemo(
    () => [...new Set(list.source.map((c) => c.stage).filter(Boolean))].sort(),
    [list.source],
  );

  const totals = useMemo(
    () =>
      list.allRows.reduce(
        (a, c) => ({
          quoted: a.quoted + (c.quoted ?? 0),
          received: a.received + (c.received ?? 0),
          balance: a.balance + (c.balance_due ?? 0),
        }),
        { quoted: 0, received: 0, balance: 0 },
      ),
    [list.allRows],
  );


  // The phone app (Diamond Fencing's phone design): round search, stages as chips, the totals,
  // then the clients as chat rows — tap one to open its sales record.
  if (phone) {
    // Newest customer first by its number (CL-0011, CL-0010…), the code on every row.
    const codeNo = (c: OpsClient) => Number(String(c.client_code ?? "").replace(/\D/g, "")) || 0;
    const ordered = [...list.allRows].sort((a, b) => codeNo(b) - codeNo(a) || b.id - a.id);
    const PAY_TONE: Record<string, Tone> = { paid: "success", partial: "warning", pending: "muted", overdue: "danger" };
    return (
      <SalesLayout>
        <div className="space-y-3">
          <PageHeader title="Clients" subtitle="Read-only — edited in the admin dashboard" />
          <SearchBox value={list.search} onChange={list.setSearch} placeholder="Search name, phone, e-mail" />
          {stages.length > 1 && (
            <Chips value={list.filters.stage ?? ""} onChange={(v) => list.setFilter("stage", v)}
              options={[{ value: "", label: "All" }, ...stages.map((st) => ({ value: st, label: st }))]} />
          )}
          {list.initialLoading ? <Loading /> : list.allRows.length === 0 ? (
            <Empty icon={Building2} text={list.isFiltered ? "No clients match these filters." : "No clients yet."} />
          ) : (
            <>
              <Block>
                <div className="grid grid-cols-3 gap-3 p-4">
                  <Money label="Amount" value={totals.quoted} />
                  <Money label="Paid" value={totals.received} tone="text-success-foreground phone-skin:text-emerald-700" />
                  <Money label="Balance" value={totals.balance} tone={totals.balance > 0 ? "text-danger-foreground phone-skin:text-red-600" : undefined} />
                </div>
              </Block>
              <List title={`${list.allRows.length} client${list.allRows.length === 1 ? "" : "s"}`}>
                {ordered.map((c) => (
                  <Row key={c.id} to={c.sales_lead_id ? `/sales/leads/${c.sales_lead_id}` : undefined}
                    avatar={<Avatar name={c.name} />} title={c.name}
                    meta={c.client_code || undefined}
                    sub={<>
                      {[c.company || c.project_name, c.stage].filter(Boolean).join(" · ")}
                      {c.balance_due ? <span className={cn(c.balance_due > 0 && "text-danger-foreground phone-skin:text-red-600")}> · {inr(c.balance_due)} due</span> : null}
                    </>}
                    end={c.payment_status ? <Pill tone={PAY_TONE[c.payment_status] ?? "muted"}>{c.payment_status}</Pill> : null} />
                ))}
              </List>
            </>
          )}
        </div>
      </SalesLayout>
    );
  }

  return (
    <SalesLayout>
      <RecordListPage>
        <PageHeader title="Clients" />

        <p className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
          <Lock className="h-3 w-3 shrink-0" />
          Read-only — client details and figures are edited in the admin dashboard.
        </p>

        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-12 pl-9"
              placeholder="Search name, email, phone…"
              value={list.search}
              onChange={(e) => list.setSearch(e.target.value)}
            />
          </div>

          {stages.length > 1 && (
            <Select value={list.filters.stage ?? ""} onValueChange={(v) => list.setFilter("stage", v)}>
              <SelectTrigger className="h-12">
                <SelectValue placeholder="All stages" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">All stages</SelectItem>
                {stages.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {list.initialLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-52 w-full rounded-2xl" />
            ))}
          </div>
        ) : list.allRows.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-card/50 p-10 text-center">
            <Building2 className="mx-auto h-7 w-7 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">
              {list.isFiltered ? "No clients match these filters." : "No clients yet."}
            </p>
          </div>
        ) : (
          <>
            <div className="rounded-2xl border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">
                {list.allRows.length} client{list.allRows.length === 1 ? "" : "s"}
              </p>
              <div className="mt-2 grid grid-cols-3 gap-3">
                <Money label="Amount" value={totals.quoted} />
                <Money label="Paid" value={totals.received} tone="text-success-foreground phone-skin:text-emerald-700" />
                <Money
                  label="Balance"
                  value={totals.balance}
                  tone={totals.balance > 0 ? "text-danger-foreground phone-skin:text-red-600" : undefined}
                />
              </div>
            </div>

            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-3 md:space-y-0 xl:grid-cols-3">
              {list.allRows.map((c) => (
                <ClientCard key={c.id} client={c} />
              ))}
            </div>
          </>
        )}
      </RecordListPage>
    </SalesLayout>
  );
}
