import { STATUS_TONES } from "@/lib/statusTones";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { ListShell, type Column } from "@/components/shared/ListShell";
import { ListActions } from "@/components/shared/ListActions";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { listSubtitle, useClientList } from "@/hooks/useClientList";
import { opsEmployeesApi } from "@/lib/api/ops";
import type { OpsEmployee } from "@/types/ops";
import { Plus, Pencil } from "lucide-react";
import { toast } from "sonner";

const roleLabels: Record<string, string> = {
  founder: "Founder", qa_tester: "QA Tester", sales_caller: "Sales Caller",
  trainer: "Trainer", developer: "Developer", other: "Other",
};
const accessLabels: Record<string, string> = {
  full: "Full Access", bugs_only: "Bugs Only",
  clients_readonly: "Clients (Read)", clients_followups: "Clients + Follow-ups",
};
const statusStyles: Record<string, string> = {
  active:   STATUS_TONES.success,
  inactive: STATUS_TONES.neutral,
};

const EMPTY: Partial<OpsEmployee> = {
  name: "", phone: "", email: "", role: "other", access_level: "clients_readonly",
  monthly_pay: 0, start_date: "", status: "active", notes: "",
};

const columns: Column<OpsEmployee>[] = [
  { key: "name", label: "Name", sortValue: (e) => e.name, truncate: true, className: "font-medium" },
  { key: "phone", label: "Phone", sortValue: (e) => e.phone || null },
  { key: "email", label: "Email", sortValue: (e) => e.email || null, truncate: true },
  { key: "role", label: "Role", sortValue: (e) => roleLabels[e.role] ?? e.role,
    render: (e) => <Badge variant="outline" className="text-xs capitalize">{roleLabels[e.role] ?? e.role}</Badge> },
  { key: "access", label: "Access Level", sortValue: (e) => accessLabels[e.access_level] ?? e.access_level, className: "text-xs" },
  { key: "pay", label: "Monthly Pay", align: "right", sortValue: (e) => e.monthly_pay > 0 ? Number(e.monthly_pay) : null,
    render: (e) => e.monthly_pay > 0 ? "—" + Number(e.monthly_pay).toLocaleString("en-IN") : "—" },
  { key: "start", label: "Start Date", sortValue: (e) => e.start_date },
  { key: "status", label: "Status", sortValue: (e) => e.status,
    render: (e) => <Badge className={cn("border capitalize", statusStyles[e.status] ?? "bg-muted text-muted-foreground")}>{e.status}</Badge> },
];

export default function Employees() {
  const list = useClientList(async (filters) => (await opsEmployeesApi.list(filters)).data, {
    columns,
    searchText: e => [e.name, e.phone, e.email, roleLabels[e.role] ?? e.role, accessLabels[e.access_level] ?? e.access_level, e.status],
    serverFilters: true,
    initialFilters: { status: "active" },
  });
  const [formOpen, setFormOpen]   = useState(false);
  const [editing, setEditing]     = useState<OpsEmployee | null>(null);
  const [form, setForm]           = useState<Partial<OpsEmployee>>(EMPTY);
  const [saving, setSaving]       = useState(false);


  const set = (k: keyof OpsEmployee, v: unknown) => setForm(f => ({ ...f, [k]: v }));
  const openCreate = () => { setEditing(null); setForm(EMPTY); setFormOpen(true); };
  const openEdit   = (e: OpsEmployee) => { setEditing(e); setForm({ ...e }); setFormOpen(true); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name?.trim()) { toast.error("Name required"); return; }
    setSaving(true);
    try {
      if (editing) { await opsEmployeesApi.update(editing.id, form); toast.success("Employee updated"); }
      else         { await opsEmployeesApi.create(form);              toast.success("Employee added"); }
      setFormOpen(false); list.reload();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Save failed"); }
    finally       { setSaving(false); }
  };

  return (
    <RecordListPage>
      <PageHeader
        title="Employees"
        subtitle={listSubtitle(list, "employee")}
        primaryAction={<Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add Employee</Button>}
        secondaryActions={<ListActions filename="employees" rows={list.error || list.loading ? [] : list.allRows} columns={columns} />}
      />

      <ListShell
        list={list} columns={columns} itemLabel="employee" searchPlaceholder="Search employees…"
        empty="No employees found" onCreate={openCreate} createLabel="Add Employee"
        filters={<>
          <Select value={list.filters.status || "all"} onValueChange={(value) => list.setFilter("status", value === "all" ? "" : value)}>
            <SelectTrigger aria-label="Status" className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </>}
        rowLabel={(e) => e.name}
        rowActions={(e) => <DropdownMenuItem onSelect={() => openEdit(e)}><Pencil className="h-4 w-4" /> Edit employee</DropdownMenuItem>}
      />

      <Dialog open={formOpen} onOpenChange={v => { if (!saving) setFormOpen(v); }}>
        <DialogContent className="max-w-lg" onInteractOutside={e => e.preventDefault()}>
          <DialogHeader><DialogTitle>{editing ? "Edit Employee" : "Add Employee"}</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 col-span-2">
                <Label>Full Name *</Label>
                <Input value={form.name ?? ""} onChange={e => set("name", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={form.phone ?? ""} onChange={e => set("phone", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input type="email" value={form.email ?? ""} onChange={e => set("email", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Role</Label>
                <Select value={form.role ?? "other"} onValueChange={v => set("role", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(roleLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Access Level</Label>
                <Select value={form.access_level ?? "clients_readonly"} onValueChange={v => set("access_level", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(accessLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Monthly Pay (₹)</Label>
                <Input type="number" value={form.monthly_pay ?? ""} onChange={e => set("monthly_pay", Number(e.target.value))} />
              </div>
              <div className="space-y-1.5">
                <Label>Start Date</Label>
                <Input type="date" value={form.start_date ?? ""} onChange={e => set("start_date", e.target.value)} />
              </div>
              {editing && (
                <div className="space-y-1.5">
                  <Label>Status</Label>
                  <Select value={form.status ?? "active"} onValueChange={v => set("status", v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5 col-span-2">
                <Label>Notes</Label>
                <Textarea value={form.notes ?? ""} onChange={e => set("notes", e.target.value)} rows={2} />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Update" : "Add Employee"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </RecordListPage>
  );
}
