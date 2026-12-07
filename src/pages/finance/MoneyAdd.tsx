import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Briefcase, Gift, Plus } from "lucide-react";
import { SalesLayout } from "@/components/sales/SalesLayout";
import { ActionBar, TopBar, usePhoneApp } from "@/components/phone/PhoneKit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { opsFinanceApi, opsProjectsApi } from "@/lib/api/ops";
import { errorMessage } from "@/lib/api/errors";
import { todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OpsPayment, OpsProject } from "@/types/ops";
import { categoryLabel } from "./components/ExpenseBits";
import { categoryColour, categoryIcon } from "./components/MoneyLook";

/*
 * Add to the Money Tracker (/sales/money/add): Expense or Income, as in the
 * Money Manager app. An expense is a tap on its category, then how much; income
 * is a project's payment or other income (a prize, a grant). Saved straight
 * into Finance, so the computer shows it too.
 */

type Kind = "expense" | "income";
const ago = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const nowTime = () => new Date().toTimeString().slice(0, 5);
const PAY_TYPES: { v: OpsPayment["type"]; l: string }[] = [{ v: "advance", l: "Advance" }, { v: "mid", l: "Mid" }, { v: "final", l: "Final" }, { v: "other", l: "Other" }];
const MODES: { v: OpsPayment["mode"]; l: string }[] = [{ v: "upi", l: "UPI" }, { v: "bank_transfer", l: "Bank" }, { v: "cash", l: "Cash" }, { v: "cheque", l: "Cheque" }];

export default function MoneyAdd() {
  const phone = usePhoneApp();
  const navigate = useNavigate();
  const { userName } = useAuth();
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("type") === "income" ? "income" : "expense";
  const setKind = (k: Kind) => setParams((p) => { const n = new URLSearchParams(p); if (k === "income") n.set("type", "income"); else n.delete("type"); return n; }, { replace: true });

  const [categories, setCategories] = useState<string[]>([]);
  const [projects, setProjects] = useState<OpsProject[]>([]);
  const [category, setCategory] = useState("");
  const [typingCategory, setTypingCategory] = useState(false);
  const [source, setSource] = useState<"project" | "other">("project");
  const [projectId, setProjectId] = useState("");
  const [payType, setPayType] = useState<OpsPayment["type"]>("advance");
  const [mode, setMode] = useState<OpsPayment["mode"]>("upi");
  const [otherSource, setOtherSource] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  // A month picked in the tracker opens the form on that month; otherwise today.
  const [date, setDate] = useState(() => { const d = params.get("date"); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayIso() ? d : todayIso(); });
  const [time, setTime] = useState(nowTime);
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    opsFinanceApi.expenseCategories().then((r) => setCategories(r.data ?? [])).catch(() => undefined);
    opsProjectsApi.list().then((r) => setProjects(r.data ?? [])).catch(() => undefined);
  }, []);

  if (!phone) return <Navigate to={kind === "income" ? "/finance" : "/finance/expenses/new"} replace />;

  const pick = (c: string) => {
    setCategory(c);
    setTypingCategory(false);
    // Straight on to the amount, as the app this copies does.
    setTimeout(() => amountRef.current?.focus(), 50);
  };

  const save = async () => {
    const n = Number(amount);
    if (kind === "expense" && !category.trim()) { toast.error("Tap a category"); return; }
    if (kind === "income" && source === "project" && !projectId) { toast.error("Choose the project"); return; }
    if (kind === "income" && source === "other" && !otherSource.trim()) { toast.error("Say where the money came from"); return; }
    if (!(n > 0)) { toast.error("Enter the amount"); amountRef.current?.focus(); return; }
    if (!date) { toast.error("Enter the date"); return; }
    setSaving(true);
    try {
      if (kind === "expense") {
        await opsFinanceApi.addExpense({ amount: n, date, time: time || null, category: category.trim(), description: note.trim(), notes: "", project_id: null, added_by: userName ?? "" });
        toast.success(`Expense ₹${n.toLocaleString("en-IN")} added`);
      } else if (source === "project") {
        const p = projects.find((x) => String(x.id) === projectId);
        await opsFinanceApi.addPayment({ client_id: p?.client_id, project_id: Number(projectId), amount: n, type: payType, mode, payment_date: date, notes: note.trim(), recorded_by: userName ?? "" });
        toast.success(`Payment ₹${n.toLocaleString("en-IN")} recorded`);
      } else {
        await opsFinanceApi.addOtherIncome({ amount: n, date, source: otherSource.trim(), notes: note.trim() || null });
        toast.success(`Income ₹${n.toLocaleString("en-IN")} added`);
      }
      navigate(`/sales/money?month=${date.slice(0, 7)}`, { replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const chip = (on: boolean) => cn("h-9 shrink-0 rounded-full px-4 text-sm font-medium", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground");

  return (
    <SalesLayout>
      <TopBar title="Add" back="/sales/money" />
      <div className="mb-4 grid grid-cols-2 rounded-full bg-muted p-1">
        {(["expense", "income"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
            className={cn("h-11 rounded-full text-base font-semibold", kind === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground")}>
            {k === "expense" ? "Expense" : "Income"}
          </button>
        ))}
      </div>

      {kind === "expense" ? (
        <div className="grid grid-cols-4 gap-x-2 gap-y-4">
          {categories.map((c) => {
            const Icon = categoryIcon(c);
            const on = category.toLowerCase() === c.toLowerCase();
            return (
              <button key={c} type="button" onClick={() => pick(c)} aria-pressed={on} className="flex flex-col items-center gap-1.5 text-center">
                <span className={cn("flex h-14 w-14 items-center justify-center rounded-full transition-colors", on ? cn(categoryColour(c).bg, "text-white ring-4 ring-primary/25") : "bg-muted text-foreground")}>
                  <Icon className="h-6 w-6" />
                </span>
                <span className={cn("line-clamp-2 text-xs leading-tight", on ? "font-semibold text-foreground" : "text-muted-foreground")}>{categoryLabel(c)}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => { setTypingCategory(true); setCategory(""); }} className="flex flex-col items-center gap-1.5 text-center">
            <span className={cn("flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed", typingCategory ? "border-primary text-primary" : "text-muted-foreground")}>
              <Plus className="h-6 w-6" />
            </span>
            <span className="text-xs leading-tight text-muted-foreground">New</span>
          </button>
          {typingCategory && (
            <Input autoFocus className="col-span-4" placeholder="New category, e.g. Office rent" maxLength={60} value={category} onChange={(e) => setCategory(e.target.value)} />
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {([["project", "From a project", Briefcase], ["other", "Other income", Gift]] as const).map(([v, l, Icon]) => (
              <button key={v} type="button" onClick={() => setSource(v)} aria-pressed={source === v}
                className={cn("flex items-center gap-2 rounded-2xl border p-3 text-left text-sm font-semibold", source === v ? "border-primary bg-primary/10 text-primary" : "bg-card text-muted-foreground")}>
                <Icon className="h-5 w-5" />{l}
              </button>
            ))}
          </div>
          {source === "project" ? (
            <section className="space-y-3 rounded-2xl border bg-card p-4">
              <label className="block text-sm font-medium" htmlFor="ma-project">Project</label>
              <select id="ma-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-base">
                <option value="">Choose the project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.client_name ? ` · ${p.client_name}` : ""}</option>)}
              </select>
              <div className="eco-noscrollbar -mx-1 flex gap-2 overflow-x-auto px-1">{PAY_TYPES.map((t) => <button key={t.v} type="button" className={chip(payType === t.v)} onClick={() => setPayType(t.v)}>{t.l}</button>)}</div>
              <div className="eco-noscrollbar -mx-1 flex gap-2 overflow-x-auto px-1">{MODES.map((t) => <button key={t.v} type="button" className={chip(mode === t.v)} onClick={() => setMode(t.v)}>{t.l}</button>)}</div>
            </section>
          ) : (
            <section className="space-y-2 rounded-2xl border bg-card p-4">
              <label className="block text-sm font-medium" htmlFor="ma-source">Where it came from</label>
              <Input id="ma-source" placeholder="e.g. Hackathon prize" value={otherSource} onChange={(e) => setOtherSource(e.target.value)} />
            </section>
          )}
        </div>
      )}

      <section className="mt-5 space-y-4 rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-2 border-b pb-3">
          <span className={cn("text-3xl font-bold", kind === "expense" ? "text-foreground" : "text-emerald-700")}>₹</span>
          <input ref={amountRef} inputMode="decimal" aria-label="Amount" placeholder="0" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            className="min-w-0 flex-1 bg-transparent text-3xl font-bold tabular-nums outline-none placeholder:text-muted-foreground/50" />
        </div>
        <Input aria-label="What for" placeholder={kind === "expense" ? "What for? e.g. Madurai lunch" : "Note (optional)"} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={chip(date === todayIso())} onClick={() => setDate(todayIso())}>Today</button>
          <button type="button" className={chip(date === ago(1))} onClick={() => setDate(ago(1))}>Yesterday</button>
          <Input type="date" aria-label="Date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-auto flex-1 rounded-full" />
          {kind === "expense" && <Input type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} className="h-9 w-28 rounded-full" />}
        </div>
      </section>

      <ActionBar>
        <Button className="h-12 w-full text-base" disabled={saving} onClick={() => void save()}>
          {saving ? "Saving…" : kind === "expense" ? `Add expense${category ? ` · ${categoryLabel(category)}` : ""}` : "Add income"}
        </Button>
      </ActionBar>
    </SalesLayout>
  );
}
