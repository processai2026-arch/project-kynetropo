import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { FolderKanban, IndianRupee, List, Receipt, StickyNote, UserRound } from "lucide-react";
import { RecordFormPage, FormLayout, FormSectionCard, IconInput } from "@/components/shared/RecordFormPage";
import { Field, NativeSelect } from "@/components/shared/Field";
import { SavingButton } from "@/components/shared/SavingButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { opsFinanceApi, opsProjectsApi } from "@/lib/api/ops";
import { errorMessage } from "@/lib/api/errors";
import { todayIso } from "@/lib/format";
import type { OpsProject } from "@/types/ops";
import { CategorySelect } from "./components/ExpenseBits";
import { SalesLayout } from "@/components/sales/SalesLayout";
import { ActionBar, Loading, TopBar, usePhoneApp } from "@/components/phone/PhoneKit";
import { useSalesOnly } from "@/hooks/useSalesOnly";

import { LoadError } from "@/components/shared/LoadError";
import { useEditLoad } from "@/hooks/useEditLoad";
import { useGoBack } from "@/hooks/useGoBack";
const nowTime = () => new Date().toTimeString().slice(0, 5);
const EMPTY = { amount: "", date: todayIso(), time: "", category: "", description: "", notes: "", project_id: "", added_by: "" };

/** New expense (/finance/expenses/new, ?project_id= to book it to a project) and edit (/finance/expenses/:id/edit). */
export default function ExpenseForm() {
  const { id } = useParams();
  const editing = id ? Number(id) : null;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { goBack, goUp } = useGoBack();
  const { userName } = useAuth();
  const phone = usePhoneApp();
  // The phone app keeps its own copy of these pages under /sales.
  // A "sales" user has the Sales app only, on a computer too: its copies under /sales.
  const { salesOnly } = useSalesOnly();
  const base = phone || salesOnly ? "/sales/expenses" : "/finance/expenses";
  const [form, setForm] = useState(() => ({ ...EMPTY, time: nowTime(), project_id: params.get("project_id") ?? "", added_by: userName ?? "" }));
  const [projects, setProjects] = useState<OpsProject[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    opsProjectsApi.list().then((r) => setProjects(r.data ?? [])).catch(() => undefined);
  }, []);

  const applyRecord = useCallback((e: Awaited<ReturnType<typeof opsFinanceApi.expense>>["data"]) => {
    setForm({
      amount: String(e.amount), date: e.date, time: e.time ?? "", category: e.category, description: e.description ?? "",
      notes: e.notes ?? "", project_id: e.project_id ? String(e.project_id) : "", added_by: e.added_by ?? "",
    });
  }, []);
  const { ready, loading, error: loadError, retry } = useEditLoad(editing, opsFinanceApi.expense, applyRecord);

  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!ready || saving) return;
    const local: Record<string, string> = {};
    if (!(Number(form.amount) > 0)) local.amount = "Enter the amount";
    if (!form.date) local.date = "Enter the date";
    if (!form.category.trim()) local.category = "Choose or add a category";
    setErrors(local);
    if (Object.keys(local).length) { toast.error(Object.values(local)[0]); return; }
    setSaving(true);
    try {
      const body = {
        amount: Number(form.amount), date: form.date, time: form.time || null, category: form.category.trim(),
        description: form.description.trim(), notes: form.notes.trim(),
        project_id: form.project_id ? Number(form.project_id) : null, added_by: form.added_by.trim(),
      };
      const res = editing ? await opsFinanceApi.updateExpense(editing, body) : await opsFinanceApi.addExpense(body);
      toast.success(editing ? "Expense updated" : "Expense added");
      if (editing) goBack(`${base}/${editing}`); else navigate(`${base}/${res.data.id}`, { replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const amountField = (
    <Field label="Amount (₹)" htmlFor="exp-amount" required error={errors.amount}>
      {(() => {
        const input = <Input id="exp-amount" inputMode="decimal" autoFocus={!editing} value={form.amount} placeholder={phone ? "₹" : undefined}
          onChange={(e) => set("amount", e.target.value.replace(/[^\d.]/g, ""))} />;
        // The phone keeps plain boxes; the leading icon comes with the computer's form styles.
        return phone ? input : <IconInput icon={IndianRupee}>{input}</IconInput>;
      })()}
    </Field>
  );
  const whenFields = (
    <div className="grid grid-cols-2 gap-4">
      <Field label="Date" htmlFor="exp-date" required error={errors.date}>
        <Input id="exp-date" type="date" max={todayIso()} value={form.date} onChange={(e) => set("date", e.target.value)} />
      </Field>
      <Field label="Time" htmlFor="exp-time" hint="Optional">
        <Input id="exp-time" type="time" value={form.time} onChange={(e) => set("time", e.target.value)} />
      </Field>
    </div>
  );
  const categoryField = (
    <Field label="Category" htmlFor="exp-category" required error={errors.category}
      hint="Not in the list? Choose “+ New category…” and type it — it will be there next time">
      <CategorySelect id="exp-category" value={form.category} onChange={(v) => set("category", v)} />
    </Field>
  );
  const whatField = (
    <Field label="What for" htmlFor="exp-desc">
      <Input id="exp-desc" placeholder="e.g. AWS bill for October" value={form.description} onChange={(e) => set("description", e.target.value)} />
    </Field>
  );
  const notesField = <Textarea id="exp-notes" rows={4} placeholder="Bill number, who it was paid to, why…" value={form.notes} onChange={(e) => set("notes", e.target.value)} />;

  if (phone) {
    return (
      <SalesLayout>
        <TopBar title={editing ? "Edit expense" : "New expense"} back={editing ? `${base}/${editing}` : base} />
        {loadError ? <LoadError message={loadError} retry={retry} /> : loading ? <Loading /> : (
          <>
            <div className="space-y-4">
              <section className="space-y-4 rounded-2xl border bg-card p-4">{amountField}{whenFields}</section>
              <section className="space-y-4 rounded-2xl border bg-card p-4">{categoryField}{whatField}</section>
              <section className="space-y-2 rounded-2xl border bg-card p-4">
                <h2 className="text-sm font-semibold text-muted-foreground">Notes</h2>
                {notesField}
              </section>
            </div>
            <ActionBar>
              <Button className="h-12 w-full text-base" disabled={saving || !ready} onClick={() => void save()}>
                {saving ? "Saving…" : editing ? "Save changes" : "Add expense"}
              </Button>
            </ActionBar>
          </>
        )}
      </SalesLayout>
    );
  }

  return (
    <RecordFormPage
      icon={Receipt}
      title={editing ? "Edit expense" : "New expense"}
      description={editing ? form.description || undefined : "Money spent — it comes off this month's profit in Finance"}
      backLabel="Expenses"
      onBack={() => goBack(editing ? `${base}/${editing}` : base)}
      actions={<Button variant="outline" onClick={() => goUp(base)}><List className="h-4 w-4" /> View expenses</Button>}
      footer={<>
        <SavingButton type="button" saving={saving} onClick={() => void save()} disabled={!ready} label={editing ? "Save changes" : "Add expense"} />
        <Button variant="outline" onClick={() => goBack(editing ? `${base}/${editing}` : base)}>Cancel</Button>
      </>}
    >
      {loadError ? <LoadError message={loadError} retry={retry} /> : <FormLayout
        main={<>
          <FormSectionCard icon={IndianRupee} title="Expense" description="How much, when, and what for">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {amountField}
              {whenFields}
              {categoryField}
              {whatField}
            </div>
          </FormSectionCard>
          <FormSectionCard icon={StickyNote} tone="violet" title="Notes" description="Anything more: bill number, who it was paid to, why">
            {notesField}
          </FormSectionCard>
        </>}
        side={
          <FormSectionCard icon={FolderKanban} tone="amber" title="Linked to" description="Book it to a project to see it in that project's money">
            <div className="grid grid-cols-1 gap-4">
              <Field label="Project" hint="Optional">
                <NativeSelect value={form.project_id} placeholder="No project"
                  options={projects.map((p) => ({ value: p.id, label: `${p.project_code ? `${p.project_code} · ` : ""}${p.name}` }))}
                  onChange={(v) => set("project_id", v)} />
              </Field>
              <Field label="Added by" htmlFor="exp-by">
                <IconInput icon={UserRound}><Input id="exp-by" value={form.added_by} onChange={(e) => set("added_by", e.target.value)} /></IconInput>
              </Field>
            </div>
          </FormSectionCard>
        }
      />}
    </RecordFormPage>
  );
}
