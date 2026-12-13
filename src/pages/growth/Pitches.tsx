import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { ListShell, type Column } from "@/components/shared/ListShell";
import { ListText } from "@/components/shared/ListCells";
import { ListActions } from "@/components/shared/ListActions";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { listSubtitle, useClientList } from "@/hooks/useClientList";
import { StatCard } from "@/components/shared/StatCard";
import { opsPitchesApi } from "@/lib/api/ops";
import type { OpsPitch } from "@/types/ops";
import { CalendarDays, IndianRupee, Plus, Pencil, Trash2, TrendingUp, Users } from "lucide-react";
import { PITCH_TYPES, PitchDeleteDialog, PitchFormDialog, RoiText, inr } from "./components/PitchDialogs";

const columns: Column<OpsPitch>[] = [
  { key: "event", label: "Event", sortValue: (p) => p.name, fill: true, render: (p) => <>
    <div className="font-medium text-card-foreground"><ListText text={p.name} /></div>
    <div className="text-xs text-muted-foreground">{PITCH_TYPES[p.type] ?? p.type}</div>
  </> },
  { key: "date", label: "Date", sortValue: (p) => p.date, className: "whitespace-nowrap" },
  { key: "city", label: "City", sortValue: (p) => p.city, truncate: true },
  { key: "spend", label: "Spend", sortValue: (p) => Math.round(Number(p.spend)), align: "right", render: (p) => inr(p.spend) },
  { key: "leads", label: "Leads", sortValue: (p) => Number(p.leads_count), align: "right" },
  { key: "quoted", label: "Quoted", sortValue: (p) => p.quoted_count ? Math.round(Number(p.quoted_value)) : null,
    align: "right", className: "whitespace-nowrap",
    render: (p) => p.quoted_count ? <>{inr(p.quoted_value)} <span className="text-xs text-muted-foreground">({p.quoted_count})</span></> : "—" },
  { key: "won", label: "Won", sortValue: (p) => Number(p.converted), align: "right", className: "whitespace-nowrap",
    render: (p) => <>{p.converted} <span className="text-xs text-muted-foreground">({p.conversion_pct}%)</span></> },
  { key: "revenue", label: "Revenue", sortValue: (p) => Math.round(Number(p.revenue)), align: "right",
    className: "font-medium text-success-foreground", render: (p) => inr(p.revenue) },
  { key: "roi", label: "ROI", sortValue: (p) => p.roi == null ? null : Number(p.roi),
    align: "right", render: (p) => <RoiText roi={p.roi} /> },
];

export default function Pitches() {
  const list = useClientList(async (filters) => (await opsPitchesApi.list()).data, {
    columns,
    searchText: p => [p.name, PITCH_TYPES[p.type] ?? p.type, p.date, p.city],
  });
  const items = list.source;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing]   = useState<OpsPitch | null>(null);
  const [removing, setRemoving] = useState<OpsPitch | null>(null);


  const openCreate = () => { setEditing(null); setFormOpen(true); };
  const openEdit   = (p: OpsPitch) => { setEditing(p); setFormOpen(true); };

  const totalSpend   = items.reduce((s, p) => s + p.spend, 0);
  const totalRevenue = items.reduce((s, p) => s + p.revenue, 0);
  const totalLeads   = items.reduce((s, p) => s + p.leads_count, 0);
  const totalWon     = items.reduce((s, p) => s + p.converted, 0);
  const totalRoi     = totalSpend > 0 ? Math.round((totalRevenue - totalSpend) / totalSpend * 1000) / 10 : null;

  return (
    <RecordListPage>
      <PageHeader
        title="Pitches &amp; Marketing"
        subtitle={listSubtitle(list, "pitch event")}
        primaryAction={<Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add Pitch</Button>}
        secondaryActions={<ListActions filename="pitches" rows={list.error || list.loading ? [] : list.allRows} columns={columns} />}
      />

      {!list.loading && !list.error && items.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard title="Total Events" value={String(items.length)} icon={CalendarDays} accent="sky" subtitleColor="muted" />
          <StatCard title="Total Leads" value={String(totalLeads)} subtitle={`${totalWon} won`} icon={Users} accent="violet" subtitleColor="muted" />
          <StatCard title="Total Spend" value={inr(totalSpend)} icon={IndianRupee} accent="amber" subtitleColor="muted" />
          <StatCard title="Total Revenue" value={inr(totalRevenue)}
            subtitle={totalRoi != null ? `ROI ${totalRoi >= 0 ? "+" : ""}${totalRoi}%` : undefined} icon={TrendingUp} accent="emerald" subtitleColor="muted" />
        </div>
      )}

      <ListShell
        list={list} columns={columns} itemLabel="pitch event" searchPlaceholder="Search pitch events…"
        empty="No pitch events yet" onCreate={openCreate} createLabel="Add Pitch"
        rowHref={(p) => `/pitches/${p.id}`} rowLabel={(p) => p.name}
        rowActions={(p) => <>
          <DropdownMenuItem onSelect={() => openEdit(p)}><Pencil className="h-4 w-4" /> Edit pitch</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(p)}>
            <Trash2 className="h-4 w-4" /> Delete pitch
          </DropdownMenuItem>
        </>}
      />

      <PitchFormDialog open={formOpen} onOpenChange={setFormOpen} editing={editing} onSaved={() => list.reload()} />
      <PitchDeleteDialog pitch={removing} onOpenChange={(v) => { if (!v) setRemoving(null); }} onDeleted={() => { setRemoving(null); list.reload(); }} />
    </RecordListPage>
  );
}
