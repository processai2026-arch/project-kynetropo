import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CalendarDays, FolderKanban, FolderPlus, Hash, IndianRupee, List, ShieldCheck, Wallet } from "lucide-react";
import { RecordFormPage, FormLayout, FormSectionCard, IconInput } from "@/components/shared/RecordFormPage";
import { ComboboxWithAdd } from "@/components/shared/ComboboxWithAdd";
import { ClientCreateDialog } from "./components/ClientCreateDialog";
import { Field, NativeSelect } from "@/components/shared/Field";
import { SavingButton } from "@/components/shared/SavingButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { opsAmcApi, opsClientsApi, opsProjectsApi } from "@/lib/api/ops";
import { errorMessage } from "@/lib/api/errors";
import type { OpsAmcRecord, OpsClient } from "@/types/ops";
import { HEALTH_OPTIONS, PRIORITY_OPTIONS } from "./components/crm";
import { AmcPlanFields, amcDraft, amcDraftBody, amcDraftProblem, draftBreakdown, yearAfter, type AmcDraft } from "@/pages/finance/components/AmcDialogs";
import { rupees } from "@/pages/crm/components/crm";

import { LoadError } from "@/components/shared/LoadError";
import { useEditLoad } from "@/hooks/useEditLoad";
import { useGoBack } from "@/hooks/useGoBack";
const EMPTY = {
  project_code: "",
  name: "",
  client_id: "",
  owner: "",
  quoted: "",
  start_date: "",
  deadline: "",
  health: "green",
  priority: "medium",
  next_collection_trigger: "",
  collection_target_date: "",
};

/** New project (/projects/new, optionally ?client=ID) and edit project (/projects/:id/edit). */
export default function ProjectForm() {
  const { id } = useParams();
  const editing = id ? Number(id) : null;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { goBack, goUp } = useGoBack();
  const [form, setForm] = useState({ ...EMPTY, client_id: params.get("client") ?? "" });
  const [clients, setClients] = useState<OpsClient[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // The project's AMC: from the 2nd year, from the 1st year, or none. Asked on
  // a new project; on an edit it is sent only when changed.
  const [amc, setAmc] = useState<AmcDraft>(() => amcDraft(null));
  const [amcOriginal, setAmcOriginal] = useState<OpsAmcRecord | null>(null);
  const [amcDirty, setAmcDirty] = useState(false);

  useEffect(() => {
    opsClientsApi.list().then(({ data }) => setClients((current) => {
      const byId = new Map((data ?? []).map((client) => [String(client.id), client]));
      for (const client of current) byId.set(String(client.id), client);
      return [...byId.values()];
    })).catch(() => undefined);
  }, []);

  const applyRecord = useCallback((p: Awaited<ReturnType<typeof opsProjectsApi.get>>["data"]) => {
    setForm({
      project_code: p.project_code ?? "",
      name: p.name,
      client_id: String(p.client_id),
      owner: p.owner ?? "",
      quoted: String(p.quoted ?? ""),
      start_date: p.start_date ?? "",
      deadline: p.deadline ?? "",
      health: p.health,
      priority: p.priority,
      next_collection_trigger: p.next_collection_trigger ?? "",
      collection_target_date: p.collection_target_date ?? "",
    });
    // The reason lives on the project ("no AMC" has no AMC record to carry it).
    setAmc((a) => ({ ...a, reason: a.reason || p.amc_reason || "" }));
  }, []);
  const { ready, error: loadError, retry } = useEditLoad(editing, opsProjectsApi.get, applyRecord);

  useEffect(() => {
    if (!editing) return;
    opsAmcApi.list({ project_id: String(editing) }).then((r) => {
      const current = (r.data ?? [])[0] ?? null;
      setAmcOriginal(current);
      setAmc((a) => current ? amcDraft(current) : { ...amcDraft(null), plan: "none", reason: a.reason });
    }).catch(() => undefined);
  }, [editing]);

  const changeAmc = (next: AmcDraft) => {
    // A new project's AMC usually starts at delivery: take the deadline when the plan is first chosen.
    if (!editing && amc.plan === null && next.plan && next.plan !== "none" && form.deadline && next.start_date === amc.start_date) {
      next = { ...next, start_date: form.deadline, renewal_date: next.renewalTouched ? next.renewal_date : yearAfter(form.deadline) };
    }
    setAmc(next);
    setAmcDirty(true);
    setErrors((e) => ({ ...e, amc: "" }));
  };

  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!ready || saving) return;
    const local: Record<string, string> = {};
    if (!form.name.trim()) local.name = "Project name is required";
    if (!form.client_id) local.client_id = "Choose the client";
    if (editing && !form.project_code.trim()) local.project_code = "Project ID cannot be empty";
    const sendAmc = !editing || amcDirty;
    const amcProblem = sendAmc ? amcDraftProblem(amc) : null;
    if (amcProblem) local.amc = amcProblem;
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    try {
      const body = {
        ...form,
        project_code: form.project_code.trim() || undefined, // blank on a new project: the next number
        client_id: Number(form.client_id),
        quoted: Number(form.quoted || 0),
        health: form.health as "green" | "yellow" | "red",
        priority: form.priority as "low" | "medium" | "high" | "critical",
        ...(sendAmc ? { amc: amcDraftBody(amc) } : {}),
      };
      const res = editing ? await opsProjectsApi.update(editing, body) : await opsProjectsApi.create(body);
      const amcSaved = sendAmc && amc.plan && amc.plan !== "none" ? ` · AMC ${rupees(draftBreakdown(amc).total)} a year` : "";
      toast.success((editing ? "Project updated" : `Project ${res.data.project_code ?? ""} created`) + amcSaved);
      if (editing) goBack(`/projects/${editing}`); else navigate(`/projects/${res.data.id}`, { replace: true });
    } catch (e) {
      const message = errorMessage(e);
      if (/Project ID/i.test(message)) setErrors({ project_code: message });
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const clientOptions = clients.map((c) => ({ value: String(c.id), label: c.name, hint: c.client_code }));

  return (
    <RecordFormPage
      icon={editing ? FolderKanban : FolderPlus}
      title={editing ? "Edit project" : "New project"}
      description={editing ? form.name || undefined : "Work quoted for a client"}
      backLabel="Projects"
      onBack={() => goBack(editing ? `/projects/${editing}` : "/projects")}
      actions={<Button variant="outline" onClick={() => goUp("/projects")}><List className="h-4 w-4" /> View projects</Button>}
      footer={<>
        <SavingButton type="button" saving={saving} onClick={() => void save()} disabled={!ready} label={editing ? "Save changes" : "Create project"} />
        <Button variant="outline" onClick={() => goBack(editing ? `/projects/${editing}` : "/projects")}>Cancel</Button>
      </>}
    >
      {loadError ? <LoadError message={loadError} retry={retry} /> : <FormLayout
        main={<>
          <FormSectionCard icon={FolderKanban} title="Project" description="What is being built, and for whom">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Project ID" htmlFor="project_code" error={errors.project_code}
                hint={editing ? "Must be unique" : "Leave blank for the next number"}>
                <IconInput icon={Hash}><Input id="project_code" className="font-mono uppercase" placeholder={editing ? "" : "Automatic"} value={form.project_code} onChange={(e) => set("project_code", e.target.value)} /></IconInput>
              </Field>
              <Field label="Project name" htmlFor="name" required error={errors.name}>
                <IconInput icon={FolderKanban}><Input id="name" placeholder="e.g. Cable TV CRM Phase 2" value={form.name} onChange={(e) => set("name", e.target.value)} autoFocus={!editing} /></IconInput>
              </Field>
              <Field label="Client" htmlFor="project-client" required error={errors.client_id} className="sm:col-span-2"
                hint={editing ? "Moving the project moves its payments to the new client" : undefined}>
                <ComboboxWithAdd<OpsClient> id="project-client" noun="client" value={form.client_id}
                  placeholder="Choose client" options={clientOptions} disabled={saving}
                  onChange={(value) => set("client_id", value)}
                  onCreated={(client) => setClients((current) => [...current.filter((item) => String(item.id) !== String(client.id)), client])}
                  renderCreate={(props) => <ClientCreateDialog {...props} />} />
              </Field>
              <Field label="Handled by" htmlFor="owner" hint="Who at Kynetropo handles this project">
                <Input id="owner" value={form.owner} onChange={(e) => set("owner", e.target.value)} />
              </Field>
              <Field label="Health">
                <NativeSelect value={form.health} options={HEALTH_OPTIONS} onChange={(v) => set("health", v)} />
              </Field>
              <Field label="Priority">
                <NativeSelect variant="chips" ariaLabel="Priority" value={form.priority} options={PRIORITY_OPTIONS} onChange={(v) => set("priority", v)} />
              </Field>
            </div>
          </FormSectionCard>
          <FormSectionCard icon={CalendarDays} tone="violet" title="Dates">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Start date" htmlFor="start_date"><Input id="start_date" type="date" value={form.start_date} onChange={(e) => set("start_date", e.target.value)} /></Field>
              <Field label="Deadline" htmlFor="deadline"><Input id="deadline" type="date" value={form.deadline} onChange={(e) => set("deadline", e.target.value)} /></Field>
            </div>
          </FormSectionCard>
          <FormSectionCard icon={ShieldCheck} tone="amber" title="AMC" description="Yearly maintenance, separate from the quoted amount">
            <AmcPlanFields draft={amc} onChange={changeAmc} original={amcOriginal} idPrefix="prj-amc" />
            {errors.amc && <p className="mt-2 text-xs text-destructive">{errors.amc}</p>}
          </FormSectionCard>
        </>}
        side={
          <FormSectionCard icon={Wallet} tone="green" title="Money" description="Payments are recorded on the project page">
            <div className="grid grid-cols-1 gap-4">
              <Field label="Quoted amount (₹)" htmlFor="quoted">
                <IconInput icon={IndianRupee}><Input id="quoted" inputMode="decimal" value={form.quoted} onChange={(e) => set("quoted", e.target.value.replace(/[^\d.]/g, ""))} /></IconInput>
              </Field>
              <Field label="Next collection trigger" htmlFor="trigger">
                <Input id="trigger" placeholder="e.g. After delivery" value={form.next_collection_trigger} onChange={(e) => set("next_collection_trigger", e.target.value)} />
              </Field>
              <Field label="Collection target date" htmlFor="target">
                <Input id="target" type="date" value={form.collection_target_date} onChange={(e) => set("collection_target_date", e.target.value)} />
              </Field>
            </div>
          </FormSectionCard>
        }
      />}
    </RecordFormPage>
  );
}
