/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Scale, TrendingDown, TrendingUp } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { opsFinanceApi } from "@/lib/api/ops";
import { cn } from "@/lib/utils";
import type { OpsExpense, OpsOtherIncome, OpsPayment } from "@/types/ops";

/*
 * The money in and out, shared by Profit & Loss (computer and phone) and the
 * phone's Home: project payments, AMC and other income in; expenses out.
 */

/** "−₹1,200" for a loss, "₹1,200" otherwise. */
export const money = (n: number) => (n < 0 ? "−₹" : "₹") + Math.abs(Math.round(n)).toLocaleString("en-IN");

export interface MoneyMonth { month: string; project: number; amc: number; other: number; income: number; spent: number; profit: number }

/** Every payment, other income and expense, loaded once. */
export function useMoney() {
  const [payments, setPayments] = useState<OpsPayment[]>([]);
  const [expenses, setExpenses] = useState<OpsExpense[]>([]);
  const [other, setOther] = useState<OpsOtherIncome[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, e, o] = await Promise.all([opsFinanceApi.payments(), opsFinanceApi.expenses(), opsFinanceApi.otherIncome()]);
      setPayments(p.data ?? []);
      setExpenses(e.data ?? []);
      setOther(o.data ?? []);
    } catch { toast.error("Could not load the money"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // Back in the app after a while (something may have been added on the
  // computer): load again, quietly, so the phone and the ERP show the same.
  useEffect(() => {
    let hidden = 0;
    const seen = () => {
      if (document.visibilityState === "hidden") { hidden = Date.now(); return; }
      if (hidden && Date.now() - hidden > 15_000) {
        Promise.all([opsFinanceApi.payments(), opsFinanceApi.expenses(), opsFinanceApi.otherIncome()])
          .then(([p, e, o]) => { setPayments(p.data ?? []); setExpenses(e.data ?? []); setOther(o.data ?? []); })
          .catch(() => undefined);
      }
    };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);
  return { payments, expenses, other, loading, reload: load };
}

/** Month by month, newest first. */
export function moneyByMonth(payments: OpsPayment[], expenses: OpsExpense[], other: OpsOtherIncome[]): MoneyMonth[] {
  const m = new Map<string, MoneyMonth>();
  const at = (k: string) => m.get(k) ?? { month: k, project: 0, amc: 0, other: 0, income: 0, spent: 0, profit: 0 };
  for (const p of payments) {
    const v = at(p.payment_date.slice(0, 7));
    if (p.type === "amc") v.amc += Number(p.amount); else v.project += Number(p.amount);
    m.set(v.month, v);
  }
  for (const o of other) {
    const v = at(o.date.slice(0, 7));
    v.other += Number(o.amount);
    m.set(v.month, v);
  }
  for (const e of expenses) {
    const v = at(e.date.slice(0, 7));
    v.spent += Number(e.amount);
    m.set(v.month, v);
  }
  return [...m.values()]
    .map((v) => ({ ...v, income: v.project + v.amc + v.other, profit: v.project + v.amc + v.other - v.spent }))
    .sort((a, b) => b.month.localeCompare(a.month));
}

/** Sums months into one: what came in, what went out, what is left. */
export const totalOf = (months: MoneyMonth[]) => months.reduce(
  (s, m) => ({ project: s.project + m.project, amc: s.amc + m.amc, other: s.other + m.other, income: s.income + m.income, spent: s.spent + m.spent, profit: s.profit + m.profit }),
  { project: 0, amc: 0, other: 0, income: 0, spent: 0, profit: 0 });

/**
 * The computer's three cards, all time, as Money Manager shows them: total
 * income, total expenses, and the balance left.
 */
export function MoneyCards() {
  const { payments, expenses, other, loading } = useMoney();
  const t = totalOf(moneyByMonth(payments, expenses, other));
  const show = (n: number) => (loading ? "…" : money(n));
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <StatCard title="Total income" value={show(t.income)} subtitle={`All time · projects, AMC and other income`} icon={TrendingUp} accent="emerald" subtitleColor="muted" />
      <StatCard title="Total expenses" value={show(t.spent)} subtitle="All time · everything spent" icon={TrendingDown} accent="rose" subtitleColor="muted" />
      <StatCard title="Balance" value={show(t.profit)} subtitle="Income − expenses" icon={Scale} accent={t.profit >= 0 ? "sky" : "rose"} subtitleColor="muted" />
    </div>
  );
}

/** The phone's three cards: income, expenses, balance. Each opens where its money is. */
export function PhoneMoneyCards({ income, spent, loading, links = true }: { income: number; spent: number; loading?: boolean; links?: boolean }) {
  const balance = income - spent;
  const cards = [
    { label: "Income", value: income, tone: "text-emerald-700", bg: "bg-emerald-50 dark:bg-emerald-500/10", to: "/sales/money?tab=charts&kind=income&month=all" },
    { label: "Expenses", value: spent, tone: "text-red-600", bg: "bg-red-50 dark:bg-red-500/10", to: "/sales/money?tab=charts&month=all" },
    { label: "Balance", value: balance, tone: balance >= 0 ? "text-sky-700" : "text-red-600", bg: "bg-sky-50 dark:bg-sky-500/10", to: "/sales/money?tab=reports" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {cards.map((c) => {
        const body = (
          <>
            <p className="text-xs font-medium text-muted-foreground">{c.label}</p>
            <p className={cn("mt-1 truncate text-base font-bold tabular-nums leading-tight", c.tone)}>{loading ? "…" : money(c.value)}</p>
          </>
        );
        return links
          ? <Link key={c.label} to={c.to} className={cn("min-w-0 rounded-2xl px-3 py-3 active:opacity-80", c.bg)}>{body}</Link>
          : <div key={c.label} className={cn("min-w-0 rounded-2xl px-3 py-3", c.bg)}>{body}</div>;
      })}
    </div>
  );
}
