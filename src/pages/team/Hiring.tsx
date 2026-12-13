import { STATUS_TONES } from "@/lib/statusTones";
import { useState } from "react";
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
import { opsHiringApi } from "@/lib/api/ops";
import type { OpsHiringCandidate } from "@/types/ops";
import { Plus, Pencil } from "lucide-react";
import { toast } from "sonner";

const decisionStyles: Record<string, string> = {
  pending:  STATUS_TONES.warning,
  selected: STATUS_TONES.success,
  rejected: STATUS_TONES.danger,
};

const EMPTY: Partial<OpsHiringCandidate> = {
  name: "", email: "", phone: "", assignment_sent: "", assignment_due: "",
  submitted: 0, workflow_bugs: 0, critical_bugs: 0, reporting_quality: 0,
  reasoning_quality: 0, score: 0, decision: "pending", rejection_reason: "", start_date: "", notes: "",
};

const submittedLabel = (candidate: OpsHiringCandidate) => Number(candidate.submitted) ? "Yes" : "No";

const columns: Column<OpsHiringCandidate>[] = [
  { key: "name", label: "Name", sortValue: (c) => c.name, truncate: true, className: "font-medium" },
  { key: "sent", label: "Assignment Sent", sortValue: (c) => c.assignment_sent },
  { key: "due", label: "Due", sortValue: (c) => c.assignment_due },
  { key: "submitted", label: "Submitted", sortValue: submittedLabel, align: "center",
    render: (c) => <span className={cn("text-xs font-medium", Number(c.submitted) ? "text-success-foreground" : "text-muted-foreground")}>{submittedLabel(c)}</span> },
  { key: "workflow", label: "WF Bugs", sortValue: (c) => Number(c.workflow_bugs), align: "center" },
  { key: "critical", label: "Critical", sortValue: (c) => Number(c.critical_bugs), align: "center", className: "font-medium text-danger-foreground" },
  { key: "reporting", label: "Reporting (1-5)", sortValue: (c) => Number(c.reporting_quality), align: "center", render: (c) => `${c.reporting_quality}/5` },
  { key: "score", label: "Score/10", sortValue: (c) => Number(c.score), align: "center", className: "font-medium" },
  { key: "decision", label: "Decision", sortValue: (c) => c.decision,
    render: (c) => <Badge className={cn("border capitalize", decisionStyles[c.decision])}>{c.decision}</Badge> },
  { key: "start", label: "Start Date", sortValue: (c) => c.start_date },
];

export default function Hiring() {
  const list = useClientList(async (filters) => (await opsHiringApi.list(filters)).data, {
    columns,
    searchText: c => [c.name, c.decision, c.assignment_sent, c.assignment_due, c.start_date],
    serverFilters: true,
  });
  const items = list.allRows;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing]   = useState<OpsHiringCandidate | null>(null);
  const [form, setForm]         = useState<Partial<OpsHiringCandidate>>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving]     = useState(false);


  const set = (k: keyof OpsHiringCandidate, v: unknown) => setForm(f => ({ ...f, [k]: v }));
  const openCreate = () => { setEditing(null); setForm(EMPTY); setErrors({}); setSaveError(null); setFormOpen(true); };
  const openEdit   = (c: OpsHiringCandidate) => { setEditing(c); setForm({ ...c }); setErrors({}); setSaveError(null); setFormOpen(true); };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const local: Record<string, string> = {};
    if (!form.name?.trim()) local.name = "Name is required";
    setErrors(local);
    setSaveError(null);
    if (Object.keys(local).length) return;
    const body = { ...form, assignment_sent: form.assignment_sent || null, assignment_due: form.assignment_due || null, start_date: form.start_date || null };
    setSaving(true);
    try {
      if (editing) {
        await opsHiringApi.update(editing.id, body);
        if (form.decision === "selected" && editing.decision !== "selected") {
          toast.success("Candidate selected — employee record created automatically");
        } else {
          toast.success("Candidate updated");
        }
      } else {
        await opsHiringApi.create(body);
        toast.success("Candidate added");
      }
      setFormOpen(false); list.reload();
    } catch (err) { setSaveError(errorMessage(err, "Save failed")); }
    finally       { setSaving(false); }
  };

  const counts = {
    pending:  items.filter(c => c.decision === "pending").length,
    selected: items.filter(c => c.decision === "selected").length,
    rejected: items.filter(c => c.decision === "rejected").length,
  };

  return (
    <RecordListPage>
      <PageHeader
        title="Hiring"
        subtitle={listSubtitle(list, "candidate", [
          counts.pending > 0 && `${counts.pending} pending`,
          counts.selected > 0 && `${counts.selected} selected`,
          counts.rejected > 0 && `${counts.rejected} rejected`,
        ])}
        primaryAction={<Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add Candidate</Button>}
        secondaryActions={<ListActions filename="hiring" rows={list.error || list.loading ? [] : list.allRows} columns={columns} />}
      />

      <ListShell
        list={list} columns={columns} itemLabel="candidate" searchPlaceholder="Search candidates…"
        empty="No candidates yet" onCreate={openCreate} createLabel="Add Candidate"
        filters={<>
          <Select value={list.filters.decision || "all"} onValueChange={(value) => list.setFilter("decision", value === "all" ? "" : value)}>
            <SelectTrigger aria-label="Decisions" className="w-[160px]"><SelectValue placeholder="All decisions" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="selected">Selected</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        </>}
        rowLabel={(c) => c.name}
        rowActions={(c) => <DropdownMenuItem onSelect={() => openEdit(c)}><Pencil className="h-4 w-4" /> Edit candidate</DropdownMenuItem>}
      />

      <Dialog open={formOpen} onOpenChange={v => { if (!saving) setFormOpen(v); }}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto" onInteractOutside={e => e.preventDefault()}>
          <DialogHeader><DialogTitle>{editing ? "Edit Candidate" : "Add Candidate"}</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="candidate-name" required error={errors.name} className="sm:col-span-2">
                <Input id="candidate-name" value={form.name ?? ""} onChange={e => set("name", e.target.value)} />
              </Field>
              <Field label="Email" htmlFor="candidate-email">
                <Input id="candidate-email" type="email" value={form.email ?? ""} onChange={e => set("email", e.target.value)} />
              </Field>
              <Field label="Phone" htmlFor="candidate-phone">
                <Input id="candidate-phone" value={form.phone ?? ""} onChange={e => set("phone", e.target.value)} />
              </Field>
              <Field label="Assignment Sent" htmlFor="candidate-assignment-sent">
                <Input id="candidate-assignment-sent" type="date" value={form.assignment_sent ?? ""} onChange={e => set("assignment_sent", e.target.value)} />
              </Field>
              <Field label="Assignment Due" htmlFor="candidate-assignment-due">
                <Input id="candidate-assignment-due" type="date" value={form.assignment_due ?? ""} onChange={e => set("assignment_due", e.target.value)} />
              </Field>
              <Field label="Submitted?" htmlFor="candidate-submitted">
                <NativeSelect id="candidate-submitted" value={String(form.submitted ?? 0)} onChange={v => set("submitted", Number(v))}
                  options={[{ value: "0", label: "No" }, { value: "1", label: "Yes" }]} />
              </Field>
              <Field label="Score (/10)" htmlFor="candidate-score">
                <Input id="candidate-score" type="number" min="0" max="10" step="0.5" value={form.score ?? ""} onChange={e => set("score", Number(e.target.value))} />
              </Field>
              <Field label="Workflow Bugs Found" htmlFor="candidate-workflow-bugs">
                <Input id="candidate-workflow-bugs" type="number" min="0" value={form.workflow_bugs ?? ""} onChange={e => set("workflow_bugs", Number(e.target.value))} />
              </Field>
              <Field label="Critical Bugs Found" htmlFor="candidate-critical-bugs">
                <Input id="candidate-critical-bugs" type="number" min="0" value={form.critical_bugs ?? ""} onChange={e => set("critical_bugs", Number(e.target.value))} />
              </Field>
              <Field label="Reporting Quality (1-5)" htmlFor="candidate-reporting-quality">
                <Input id="candidate-reporting-quality" type="number" min="1" max="5" value={form.reporting_quality || ""} onChange={e => set("reporting_quality", Number(e.target.value))} />
              </Field>
              <Field label="Reasoning Quality (1-5)" htmlFor="candidate-reasoning-quality">
                <Input id="candidate-reasoning-quality" type="number" min="1" max="5" value={form.reasoning_quality || ""} onChange={e => set("reasoning_quality", Number(e.target.value))} />
              </Field>
              <Field label="Decision" htmlFor="candidate-decision">
                <NativeSelect id="candidate-decision" value={form.decision ?? "pending"} onChange={v => set("decision", v)}
                  options={[{ value: "pending", label: "Pending" }, { value: "selected", label: "Selected" }, { value: "rejected", label: "Rejected" }]} />
              </Field>
              <Field label="Start Date (if selected)" htmlFor="candidate-start-date">
                <Input id="candidate-start-date" type="date" value={form.start_date ?? ""} onChange={e => set("start_date", e.target.value)} />
              </Field>
              {form.decision === "rejected" && (
                <Field label="Rejection Reason" htmlFor="candidate-rejection-reason" className="sm:col-span-2">
                  <Textarea id="candidate-rejection-reason" value={form.rejection_reason ?? ""} onChange={e => set("rejection_reason", e.target.value)} rows={2} placeholder="Why was this candidate rejected?" />
                </Field>
              )}
              <Field label="Notes" htmlFor="candidate-notes" className="sm:col-span-2">
                <Textarea id="candidate-notes" value={form.notes ?? ""} onChange={e => set("notes", e.target.value)} rows={2} />
              </Field>
            </div>
            {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
              <SavingButton saving={saving} label={editing ? "Update" : "Add Candidate"} />
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </RecordListPage>
  );
}
