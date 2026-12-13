import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/shared/Field";
import { SavingButton } from "@/components/shared/SavingButton";
import { errorMessage } from "@/lib/api/errors";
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
import { opsBugsApi, opsProjectsApi, opsEmployeesApi } from "@/lib/api/ops";
import type { OpsBug, OpsProject, OpsEmployee } from "@/types/ops";
import { Plus, Pencil } from "lucide-react";
import { toast } from "sonner";

import { priorityLabels, priorityStyles, statusStyles } from "./bugTones";

const EMPTY: Partial<OpsBug> = {
  description: "", project_id: undefined, module: "", type: "bug",
  priority: "p2_medium", status: "open", reported_by: "", steps_to_repro: "",
  target_date: "", developer_id: undefined, qa_id: undefined,
};

const bugStatus = (status: string) => status.replace("_", " ").replace(/^./, (letter) => letter.toUpperCase());

const columns: Column<OpsBug>[] = [
  { key: "id", label: "#", sortValue: (b) => b.id, className: "font-mono text-xs text-muted-foreground", render: (b) => `#${b.id}` },
  { key: "description", label: "Description", sortValue: (b) => b.description, fill: true, className: "font-medium" },
  { key: "project", label: "Project", sortValue: (b) => b.project_name, truncate: true },
  { key: "module", label: "Module", sortValue: (b) => b.module || null, truncate: true },
  { key: "priority", label: "Priority", sortValue: (b) => priorityLabels[b.priority],
    render: (b) => <Badge className={cn("border text-xs", priorityStyles[b.priority])}>{priorityLabels[b.priority]}</Badge> },
  { key: "status", label: "Status", sortValue: (b) => bugStatus(b.status),
    render: (b) => <Badge className={cn("border text-xs", statusStyles[b.status])}>{bugStatus(b.status)}</Badge> },
  { key: "reported", label: "Reported By", sortValue: (b) => b.reported_by || null, truncate: true },
  { key: "assigned", label: "Assigned To", sortValue: (b) => b.developer_name, truncate: true },
  { key: "target", label: "Target Date", sortValue: (b) => b.target_date },
];

export default function Bugs() {
  const [params] = useSearchParams();
  const list = useClientList(async (filters) => (await opsBugsApi.list(filters)).data, {
    columns,
    searchText: b => [b.id, b.description, b.project_name, b.module, priorityLabels[b.priority], bugStatus(b.status), b.reported_by, b.developer_name, b.target_date],
    serverFilters: true,
    initialFilters: { project_id: params.get("project_id") ?? "" },
  });
  const items = list.allRows;
  const [projects, setProjects] = useState<OpsProject[]>([]);
  const [employees, setEmployees] = useState<OpsEmployee[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing]   = useState<OpsBug | null>(null);
  const [form, setForm]         = useState<Partial<OpsBug>>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving]     = useState(false);

  useEffect(() => {
    opsProjectsApi.list().then(r => setProjects(r.data ?? [])).catch(() => {});
    opsEmployeesApi.list().then(r => setEmployees(r.data ?? [])).catch(() => {});
  }, []);

  const set = (k: keyof OpsBug, v: unknown) => setForm(f => ({ ...f, [k]: v }));
  const openCreate = () => { setEditing(null); setForm(EMPTY); setErrors({}); setSaveError(null); setFormOpen(true); };
  const openEdit   = (b: OpsBug) => { setEditing(b); setForm({ ...b }); setErrors({}); setSaveError(null); setFormOpen(true); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const local: Record<string, string> = {};
    if (!form.description?.trim()) local.description = "Description is required";
    if (!form.project_id) local.project_id = "Choose the project";
    setErrors(local);
    setSaveError(null);
    if (Object.keys(local).length) return;
    const body = { ...form, target_date: form.target_date || null };
    setSaving(true);
    try {
      if (editing) { await opsBugsApi.update(editing.id, body); toast.success("Bug updated"); }
      else         { await opsBugsApi.create(body);              toast.success("Bug reported"); }
      setFormOpen(false); list.reload();
    } catch (err) { setSaveError(errorMessage(err, "Save failed")); }
    finally       { setSaving(false); }
  };

  const counts = {
    open:     items.filter(b => b.status === "open").length,
    progress: items.filter(b => b.status === "in_progress").length,
    retest:   items.filter(b => b.status === "retest").length,
    critical: items.filter(b => b.priority === "p0_critical" && b.status !== "closed" && b.status !== "wont_fix").length,
  };

  return (
    <RecordListPage>
      <PageHeader
        title="Bugs"
        subtitle={listSubtitle(list, "bug", [
          counts.critical > 0 && `${counts.critical} critical`,
          counts.open > 0 && `${counts.open} open`,
          counts.progress > 0 && `${counts.progress} in progress`,
          counts.retest > 0 && `${counts.retest} retest`,
        ])}
        primaryAction={<Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Report Bug</Button>}
        secondaryActions={<ListActions filename="bugs" rows={list.error || list.loading ? [] : list.allRows} columns={columns} />}
      />

      <ListShell
        list={list} columns={columns} itemLabel="bug" searchPlaceholder="Search bugs…"
        empty="No bugs found" onCreate={openCreate} createLabel="Report Bug"
        filters={<>
          <Select value={list.filters.project_id || "all"} onValueChange={(value) => list.setFilter("project_id", value === "all" ? "" : value)}>
            <SelectTrigger aria-label="Projects" className="w-[180px]"><SelectValue placeholder="All projects" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Projects</SelectItem>
              {projects.map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={list.filters.status || "all"} onValueChange={(value) => list.setFilter("status", value === "all" ? "" : value)}>
            <SelectTrigger aria-label="Statuses" className="w-[140px]"><SelectValue placeholder="All statuses" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {["open","in_progress","fixed","retest","closed","wont_fix"].map(s => (
                <SelectItem key={s} value={s} className="capitalize">{s.replace("_"," ")}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={list.filters.priority || "all"} onValueChange={(value) => list.setFilter("priority", value === "all" ? "" : value)}>
            <SelectTrigger aria-label="Priorities" className="w-[140px]"><SelectValue placeholder="All priorities" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Priorities</SelectItem>
              {Object.entries(priorityLabels).map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </>}
        rowHref={(b) => `/bugs/${b.id}`} rowLabel={(b) => `bug #${b.id}`}
        rowActions={(b) => <DropdownMenuItem onSelect={() => openEdit(b)}><Pencil className="h-4 w-4" /> Edit bug</DropdownMenuItem>}
      />

      <Dialog open={formOpen} onOpenChange={v => { if (!saving) setFormOpen(v); }}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto" onInteractOutside={e => e.preventDefault()}>
          <DialogHeader><DialogTitle>{editing ? "Edit Bug" : "Report Bug"}</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Description" htmlFor="bug-description" required error={errors.description} className="sm:col-span-2">
                <Input id="bug-description" value={form.description ?? ""} onChange={e => set("description", e.target.value)} placeholder="What went wrong?" />
              </Field>
              <Field label="Project" htmlFor="bug-project-id" required error={errors.project_id}>
                <NativeSelect id="bug-project-id" value={String(form.project_id ?? "")} onChange={v => set("project_id", v ? Number(v) : undefined)} placeholder="Select project"
                  options={projects.map(({ id, name }) => ({ value: id, label: name }))} />
              </Field>
              <Field label="Module" htmlFor="bug-module">
                <Input id="bug-module" value={form.module ?? ""} onChange={e => set("module", e.target.value)} placeholder="e.g. checkout, auth" />
              </Field>
              <Field label="Type" htmlFor="bug-type">
                <NativeSelect id="bug-type" value={form.type ?? "bug"} onChange={v => set("type", v)}
                  options={[{ value: "bug", label: "Bug" }, { value: "feature_request", label: "Feature Request" }, { value: "change_request", label: "Change Request" }]} />
              </Field>
              <Field label="Priority" htmlFor="bug-priority">
                <NativeSelect id="bug-priority" value={form.priority ?? "p2_medium"} onChange={v => set("priority", v)}
                  options={Object.entries(priorityLabels).map(([value, label]) => ({ value, label }))} />
              </Field>
              {editing && (
                <Field label="Status" htmlFor="bug-status">
                  <NativeSelect id="bug-status" value={form.status ?? "open"} onChange={v => set("status", v)}
                    options={["open","in_progress","fixed","retest","closed","wont_fix"].map((value) => ({ value, label: bugStatus(value) }))} />
                </Field>
              )}
              <Field label="Assign to Developer" htmlFor="bug-developer-id">
                <NativeSelect id="bug-developer-id" value={form.developer_id || ""} onChange={v => set("developer_id", Number(v))} placeholder="Unassigned"
                  options={employees.map(({ id, name }) => ({ value: id, label: name }))} />
              </Field>
              <Field label="Assign to QA" htmlFor="bug-qa-id">
                <NativeSelect id="bug-qa-id" value={form.qa_id || ""} onChange={v => set("qa_id", Number(v))} placeholder="Unassigned"
                  options={employees.map(({ id, name }) => ({ value: id, label: name }))} />
              </Field>
              <Field label="Reported By" htmlFor="bug-reported-by">
                <Input id="bug-reported-by" value={form.reported_by ?? ""} onChange={e => set("reported_by", e.target.value)} />
              </Field>
              <Field label="Target Date" htmlFor="bug-target-date">
                <Input id="bug-target-date" type="date" value={form.target_date ?? ""} onChange={e => set("target_date", e.target.value)} />
              </Field>
              <Field label="Steps to Reproduce" htmlFor="bug-steps-to-repro" className="sm:col-span-2">
                <Textarea id="bug-steps-to-repro" value={form.steps_to_repro ?? ""} onChange={e => set("steps_to_repro", e.target.value)} rows={3}
                  placeholder={"1. Go to...\n2. Click...\n3. Expected: — Actual: "} className="font-mono text-sm" />
              </Field>
            </div>
            {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
              <SavingButton saving={saving} label={editing ? "Update" : "Report Bug"} />
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </RecordListPage>
  );
}
