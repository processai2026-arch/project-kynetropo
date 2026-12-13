import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/shared/Field";
import { SavingButton } from "@/components/shared/SavingButton";
import { errorMessage } from "@/lib/api/errors";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { ListShell, type Column } from "@/components/shared/ListShell";
import { ListActions } from "@/components/shared/ListActions";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { listSubtitle, useClientList } from "@/hooks/useClientList";
import { opsMeetingsApi, opsClientsApi, opsProjectsApi } from "@/lib/api/ops";
import type { OpsMeeting, OpsClient, OpsProject } from "@/types/ops";
import { Plus, Pencil } from "lucide-react";
import { toast } from "sonner";

const typeLabels: Record<string, string> = {
  google_meet: "Google Meet", in_person: "In-Person",
  phone_call: "Phone Call",  whatsapp_call: "WhatsApp",
};

const EMPTY: Partial<OpsMeeting> = {
  client_id: undefined, project_id: undefined, date: "", type: "google_meet",
  link: "", attendees: "", agenda: "", outcome: "", next_action: "", next_followup: "", booked_by: "",
};

const meetingDate = (date: string) => new Date(date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const meetingType = (m: OpsMeeting) => typeLabels[m.type] ?? m.type;

const columns: Column<OpsMeeting>[] = [
  { key: "date", label: "Date", sortValue: (m) => m.date.slice(0, 10), render: (m) => meetingDate(m.date) },
  { key: "client", label: "Client", sortValue: (m) => m.client_name, truncate: true },
  { key: "project", label: "Project", sortValue: (m) => m.project_name, truncate: true },
  { key: "type", label: "Type", sortValue: meetingType,
    render: (m) => <Badge variant="outline" className="text-xs">{meetingType(m)}</Badge> },
  { key: "outcome", label: "Outcome", sortValue: (m) => m.outcome || null, fill: true },
  { key: "followup", label: "Next Follow-up", sortValue: (m) => m.next_followup },
  { key: "booked", label: "Booked By", sortValue: (m) => m.booked_by || null, truncate: true },
];

export default function Meetings() {
  const list = useClientList(async (filters) => (await opsMeetingsApi.list(filters)).data, {
    columns,
    searchText: m => [meetingDate(m.date), m.client_name, m.project_name, meetingType(m), m.outcome, m.next_followup, m.booked_by],
    serverFilters: true,
  });
  const [clients, setClients]   = useState<OpsClient[]>([]);
  const [projects, setProjects] = useState<OpsProject[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing]   = useState<OpsMeeting | null>(null);
  const [form, setForm]         = useState<Partial<OpsMeeting>>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving]     = useState(false);

  useEffect(() => {
    opsClientsApi.list().then(r => setClients(r.data ?? [])).catch(() => {});
    opsProjectsApi.list().then(r => setProjects(r.data ?? [])).catch(() => {});
  }, []);

  const set = (k: keyof OpsMeeting, v: unknown) => setForm(f => ({ ...f, [k]: v }));
  const clientProjects = form.client_id
    ? projects.filter(p => p.client_id === (form.client_id as number))
    : projects;

  const openCreate = () => { setEditing(null); setForm(EMPTY); setErrors({}); setSaveError(null); setFormOpen(true); };
  const openEdit   = (m: OpsMeeting) => {
    setEditing(m);
    setForm({ client_id: m.client_id ?? undefined, project_id: m.project_id ?? undefined,
              date: m.date?.slice(0,16) ?? "", type: m.type, link: m.link ?? "",
              attendees: m.attendees ?? "", agenda: m.agenda ?? "", outcome: m.outcome ?? "",
              next_action: m.next_action ?? "", next_followup: m.next_followup ?? "", booked_by: m.booked_by });
    setErrors({}); setSaveError(null); setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const local: Record<string, string> = {};
    if (!form.date) local.date = "Date is required";
    setErrors(local);
    setSaveError(null);
    if (Object.keys(local).length) return;
    const body = { ...form, next_followup: form.next_followup || null };
    setSaving(true);
    try {
      if (editing) { await opsMeetingsApi.update(editing.id, body); toast.success("Meeting updated"); }
      else         { await opsMeetingsApi.create(body);              toast.success("Meeting scheduled"); }
      setFormOpen(false); list.reload();
    } catch (err) { setSaveError(errorMessage(err, "Save failed")); }
    finally       { setSaving(false); }
  };

  return (
    <RecordListPage>
      <PageHeader
        title="Meetings"
        subtitle={listSubtitle(list, "meeting")}
        primaryAction={<Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Schedule Meeting</Button>}
        secondaryActions={<ListActions filename="meetings" rows={list.error || list.loading ? [] : list.allRows} columns={columns} />}
      />

      <ListShell
        list={list} columns={columns} itemLabel="meeting" searchPlaceholder="Search meetings…"
        empty="No meetings found" onCreate={openCreate} createLabel="Schedule Meeting"
        filters={<>
          <Select value={list.filters.client_id || "all"} onValueChange={(value) => list.setFilter("client_id", value === "all" ? "" : value)}>
            <SelectTrigger aria-label="Clients" className="w-[200px]"><SelectValue placeholder="All clients" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Clients</SelectItem>
              {clients.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input aria-label="From date" type="date" value={list.filters.date_from ?? ""} onChange={e => list.setFilter("date_from", e.target.value)} className="w-[160px]" />
          <Input aria-label="To date" type="date" value={list.filters.date_to ?? ""}   onChange={e => list.setFilter("date_to", e.target.value)}   className="w-[160px]" />
        </>}
        rowLabel={(m) => m.client_name || `meeting #${m.id}`}
        rowActions={(m) => <DropdownMenuItem onSelect={() => openEdit(m)}><Pencil className="h-4 w-4" /> Edit meeting</DropdownMenuItem>}
      />

      <Dialog open={formOpen} onOpenChange={v => { if (!saving) setFormOpen(v); }}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto" onInteractOutside={e => e.preventDefault()}>
          <DialogHeader><DialogTitle>{editing ? "Edit Meeting" : "Schedule Meeting"}</DialogTitle></DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Client" htmlFor="meeting-client-id">
                <NativeSelect id="meeting-client-id" value={String(form.client_id ?? "")} onChange={v => set("client_id", v ? Number(v) : undefined)} placeholder="No client"
                  options={clients.map(({ id, name }) => ({ value: id, label: name }))} />
              </Field>
              <Field label="Project" htmlFor="meeting-project-id">
                <NativeSelect id="meeting-project-id" value={String(form.project_id ?? "")} onChange={v => set("project_id", v ? Number(v) : undefined)} placeholder="No project"
                  options={clientProjects.map(({ id, name }) => ({ value: id, label: name }))} />
              </Field>
              <Field label="Date &amp; Time" htmlFor="meeting-date" required error={errors.date}>
                <Input id="meeting-date" type="datetime-local" value={form.date ?? ""} onChange={e => set("date", e.target.value)} />
              </Field>
              <Field label="Type" htmlFor="meeting-type">
                <NativeSelect id="meeting-type" value={form.type ?? "google_meet"} onChange={v => set("type", v)}
                  options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))} />
              </Field>
              <Field label="Google Meet Link" htmlFor="meeting-link" className="sm:col-span-2">
                <Input id="meeting-link" value={form.link ?? ""} onChange={e => set("link", e.target.value)} placeholder="https://meet.google.com/..." />
              </Field>
              <Field label="Booked By" htmlFor="meeting-booked-by">
                <Input id="meeting-booked-by" value={form.booked_by ?? ""} onChange={e => set("booked_by", e.target.value)} />
              </Field>
              <Field label="Next Follow-up Date" htmlFor="meeting-next-followup">
                <Input id="meeting-next-followup" type="date" value={form.next_followup ?? ""} onChange={e => set("next_followup", e.target.value)} />
              </Field>
              <Field label="Agenda" htmlFor="meeting-agenda" className="sm:col-span-2">
                <Textarea id="meeting-agenda" value={form.agenda ?? ""} onChange={e => set("agenda", e.target.value)} rows={2} placeholder="Topics to discuss" />
              </Field>
              <Field label="Outcome (fill after meeting)" htmlFor="meeting-outcome" className="sm:col-span-2">
                <Textarea id="meeting-outcome" value={form.outcome ?? ""} onChange={e => set("outcome", e.target.value)} rows={2} placeholder="What was decided…" />
              </Field>
              <Field label="Next Action" htmlFor="meeting-next-action" className="sm:col-span-2">
                <Input id="meeting-next-action" value={form.next_action ?? ""} onChange={e => set("next_action", e.target.value)} placeholder="What needs to happen next" />
              </Field>
            </div>
            {saveError && <p role="alert" className="text-sm text-destructive">{saveError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
              <SavingButton saving={saving} label={editing ? "Update" : "Schedule"} />
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </RecordListPage>
  );
}
