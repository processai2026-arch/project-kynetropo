import { apiFetch } from "@/lib/api/client";
import { writeMoney } from "@/lib/api/moneyCache";
import { normalizePayment, type PaymentPayload } from "@/lib/api/apiShape";
import type {
  OpsClient, OpsClientDetail, OpsProject, OpsMeeting, OpsBug,
  OpsPayment, OpsExpense, OpsAmcRecord, OpsAmcCreateBody, OpsAmcCollectBody, OpsAmcPlanBody, OpsPitch, OpsEmployee,
  OpsHiringCandidate, OpsDashboardStats, OpsFinanceSummary, OpsProjectDetail,
  OpsPaymentDetail, OpsFinanceProject, OpsAmcDetail, OpsOtherIncome,
} from "@/types/ops";

export interface ExpenseImportRow { date: string; time?: string | null; category: string; amount: number; description: string; notes?: string }

function qs(p?: Record<string, string>) {
  if (!p || !Object.keys(p).length) return "";
  return "?" + new URLSearchParams(p).toString();
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
export const opsDashboardApi = {
  stats: () => apiFetch<{ data: OpsDashboardStats }>("/admin/ops/dashboard-stats"),
  /** Separate from stats so the numbers never wait on the AI. */
  ai: () => apiFetch<{ data: { recommendations: string[]; cached: boolean } }>("/admin/ops/dashboard-ai"),
};

// ─── Clients ─────────────────────────────────────────────────────────────────
export const opsClientsApi = {
  list:         (p?: Record<string, string>) => apiFetch<{ data: OpsClient[] }>(`/admin/ops/clients${qs(p)}`),
  get:          (id: number) => apiFetch<{ data: OpsClientDetail }>(`/admin/ops/clients/${id}`),
  create:       (body: Partial<OpsClient>) => apiFetch<{ data: OpsClient }>("/admin/ops/clients", { method: "POST", body: JSON.stringify(body) }),
  update:       (id: number, body: Partial<OpsClient>) => apiFetch<{ data: OpsClient }>(`/admin/ops/clients/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  advanceStage: (id: number, stage: string, done_by: string, notes?: string) =>
    apiFetch<{ data: OpsClient }>(`/admin/ops/clients/${id}/stage`, { method: "POST", body: JSON.stringify({ stage, done_by, notes }) }),
  checklistUpdate: (clientId: number, itemId: number, is_done: boolean, completed_by?: string) =>
    apiFetch<{ data: { updated: boolean } }>(`/admin/ops/clients/${clientId}/checklist/${itemId}`, { method: "PUT", body: JSON.stringify({ is_done, completed_by }) }),
  /** Permanently deletes the client with its projects, payments, meetings and bugs. */
  remove:       (id: number) => writeMoney<void>(`/admin/ops/clients/${id}`, { method: "DELETE" }, "payments", "expenses"),
};

// ─── Projects ─────────────────────────────────────────────────────────────────
export const opsProjectsApi = {
  list:   (p?: Record<string, string>) => apiFetch<{ data: OpsProject[] }>(`/admin/ops/projects${qs(p)}`),
  get:    (id: number) => apiFetch<{ data: OpsProjectDetail }>(`/admin/ops/projects/${id}`),
  /** `amc` sets the project's AMC: from the 2nd year, from the 1st year, or none. */
  create: (body: Partial<OpsProject> & { amc?: OpsAmcPlanBody }) => writeMoney<{ data: OpsProject }>("/admin/ops/projects", { method: "POST", body: JSON.stringify(body) }, "payments"),
  update: (id: number, body: Partial<OpsProject> & { amc?: OpsAmcPlanBody }) => writeMoney<{ data: OpsProject }>(`/admin/ops/projects/${id}`, { method: "PUT", body: JSON.stringify(body) }, "payments"),
  /** Permanently deletes the project with its payments, bugs and meetings. */
  remove: (id: number) => writeMoney<void>(`/admin/ops/projects/${id}`, { method: "DELETE" }, "payments", "expenses"),
};

// ─── Bugs ─────────────────────────────────────────────────────────────────────
export const opsBugsApi = {
  list:       (p?: Record<string, string>) => apiFetch<{ data: OpsBug[] }>(`/admin/ops/bugs${qs(p)}`),
  get:        (id: number) => apiFetch<{ data: OpsBug }>(`/admin/ops/bugs/${id}`),
  create:     (body: Partial<OpsBug>) => apiFetch<{ data: OpsBug }>("/admin/ops/bugs", { method: "POST", body: JSON.stringify(body) }),
  update:     (id: number, body: Partial<OpsBug>) => apiFetch<{ data: OpsBug }>(`/admin/ops/bugs/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  addComment: (id: number, comment: string, added_by: string) =>
    apiFetch<{ data: unknown }>(`/admin/ops/bugs/${id}/comments`, { method: "POST", body: JSON.stringify({ comment, added_by }) }),
  uploadScreenshot: (id: number, file: File) => {
    const body = new FormData();
    body.append("file", file);
    return apiFetch<{ data: NonNullable<OpsBug["screenshots"]> }>(`/admin/ops/bugs/${id}/screenshots`, { method: "POST", body });
  },
  viewScreenshot: (id: number, screenshotId: number, signal: AbortSignal) =>
    apiFetch<Blob>(`/admin/ops/bugs/${id}/screenshots/${screenshotId}`, { responseType: "blob", signal }),
  deleteScreenshot: (id: number, screenshotId: number) =>
    apiFetch<{ data: NonNullable<OpsBug["screenshots"]> }>(`/admin/ops/bugs/${id}/screenshots/${screenshotId}`, { method: "DELETE" }),
  remove:     (id: number) => apiFetch<void>(`/admin/ops/bugs/${id}`, { method: "DELETE" }),
};

// ─── Meetings ─────────────────────────────────────────────────────────────────
export const opsMeetingsApi = {
  list:   (p?: Record<string, string>) => apiFetch<{ data: OpsMeeting[] }>(`/admin/ops/meetings${qs(p)}`),
  get:    (id: number) => apiFetch<{ data: OpsMeeting }>(`/admin/ops/meetings/${id}`),
  create: (body: Partial<OpsMeeting>) => apiFetch<{ data: OpsMeeting }>("/admin/ops/meetings", { method: "POST", body: JSON.stringify(body) }),
  update: (id: number, body: Partial<OpsMeeting>) => apiFetch<{ data: OpsMeeting }>(`/admin/ops/meetings/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  remove: (id: number) => apiFetch<void>(`/admin/ops/meetings/${id}`, { method: "DELETE" }),
};

// ─── Finance ──────────────────────────────────────────────────────────────────
export const opsFinanceApi = {
  summary:        (p?: Record<string, string>, skipCache = false, signal?: AbortSignal) => apiFetch<{ data: OpsFinanceSummary }>(`/admin/ops/finance/summary${qs(p)}`, { skipCache, signal, cache: skipCache ? "no-store" : undefined }),
  payments: async (p?: Record<string, string>, skipCache = false, signal?: AbortSignal) => {
    const res = await apiFetch<{ data: PaymentPayload[] }>(`/admin/ops/finance/payments${qs(p)}`, { skipCache, signal, cache: skipCache ? "no-store" : undefined });
    if (!Array.isArray(res.data)) throw new Error("Incomplete payment list");
    return { ...res, data: res.data.map((payment) => normalizePayment(payment)) };
  },
  payment: async (id: number) => {
    const res = await apiFetch<{ data: PaymentPayload<OpsPaymentDetail> }>(`/admin/ops/finance/payments/${id}`);
    return { ...res, data: normalizePayment(res.data) };
  },
  expense:        (id: number) => apiFetch<{ data: OpsExpense }>(`/admin/ops/finance/expenses/${id}`),
  updateExpense:  (id: number, body: Partial<OpsExpense>) => writeMoney<{ data: OpsExpense }>(`/admin/ops/finance/expenses/${id}`, { method: "PUT", body: JSON.stringify(body) }, "expenses"),
  /** Many expenses at once; ones already there (same date, amount, what for) are skipped. */
  importExpenses: (rows: ExpenseImportRow[], dryRun = false) =>
    (dryRun ? apiFetch : writeMoney)<{ data: { added: number; added_amount: number; skipped: { row: number; reason: string }[]; dry_run: boolean } }>(
      "/admin/ops/finance/expenses/import", { method: "POST", body: JSON.stringify({ rows, dry_run: dryRun }) }, "expenses"),
  /** The usual categories, then every one added. */
  expenseCategories: () => apiFetch<{ data: string[] }>("/admin/ops/finance/expense-categories"),
  /** A project's money: payments, AMC, expenses. */
  project: async (id: number) => {
    const res = await apiFetch<{ data: Omit<OpsFinanceProject, "payments"> & { payments: PaymentPayload[] } }>(`/admin/ops/finance/projects/${id}`);
    return { ...res, data: { ...res.data, payments: res.data.payments.map((payment) => normalizePayment(payment)) } };
  },
  addPayment: async (body: Partial<OpsPayment>) => {
    const res = await writeMoney<{ data: PaymentPayload }>("/admin/ops/finance/payments", { method: "POST", body: JSON.stringify(body) }, "payments");
    return { ...res, data: normalizePayment(res.data) };
  },
  updatePayment: async (id: number, body: Partial<OpsPayment>) => {
    const res = await writeMoney<{ data: PaymentPayload }>(`/admin/ops/finance/payments/${id}`, { method: "PUT", body: JSON.stringify(body) }, "payments");
    return { ...res, data: normalizePayment(res.data) };
  },
  deletePayment:  (id: number) => writeMoney<void>(`/admin/ops/finance/payments/${id}`, { method: "DELETE" }, "payments"),
  expenses:       (p?: Record<string, string>, skipCache = false, signal?: AbortSignal) => apiFetch<{ data: OpsExpense[] }>(`/admin/ops/finance/expenses${qs(p)}`, { skipCache, signal, cache: skipCache ? "no-store" : undefined }),
  addExpense:     (body: Partial<OpsExpense>) => writeMoney<{ data: OpsExpense }>("/admin/ops/finance/expenses", { method: "POST", body: JSON.stringify(body) }, "expenses"),
  deleteExpense:  (id: number) => writeMoney<void>(`/admin/ops/finance/expenses/${id}`, { method: "DELETE" }, "expenses"),
  /** Money in that is not a project payment: a hackathon prize, a grant. */
  otherIncome:        (p?: Record<string, string>, skipCache = false, signal?: AbortSignal) => apiFetch<{ data: OpsOtherIncome[] }>(`/admin/ops/finance/other-income${qs(p)}`, { skipCache, signal, cache: skipCache ? "no-store" : undefined }),
  addOtherIncome:     (body: Partial<OpsOtherIncome>) => writeMoney<{ data: OpsOtherIncome }>("/admin/ops/finance/other-income", { method: "POST", body: JSON.stringify(body) }, "other-income"),
  updateOtherIncome:  (id: number, body: Partial<OpsOtherIncome>) => writeMoney<{ data: OpsOtherIncome }>(`/admin/ops/finance/other-income/${id}`, { method: "PUT", body: JSON.stringify(body) }, "other-income"),
  deleteOtherIncome:  (id: number) => writeMoney<void>(`/admin/ops/finance/other-income/${id}`, { method: "DELETE" }, "other-income"),
};

// ─── AMC ──────────────────────────────────────────────────────────────────────
export const opsAmcApi = {
  list:   (p?: Record<string, string>) => apiFetch<{ data: OpsAmcRecord[] }>(`/admin/ops/amc${qs(p)}`),
  /** One AMC with every payment it has had. */
  get:    (id: number) => apiFetch<{ data: OpsAmcDetail }>(`/admin/ops/amc/${id}`),
  /** Undo the latest collection: its payment leaves Finance and the AMC goes back. */
  revert: (id: number, recorded_by?: string) =>
    writeMoney<{ data: OpsAmcRecord; message?: string }>(`/admin/ops/amc/${id}/revert`, { method: "POST", body: JSON.stringify({ recorded_by }) }, "payments"),
  create: (body: OpsAmcCreateBody) => writeMoney<{ data: OpsAmcRecord }>("/admin/ops/amc", { method: "POST", body: JSON.stringify(body) }, "payments"),
  /** Anything can change; the first year's Finance payment follows. */
  update: (id: number, body: OpsAmcPlanBody & { recorded_by?: string }) =>
    writeMoney<{ data: OpsAmcRecord }>(`/admin/ops/amc/${id}`, { method: "PUT", body: JSON.stringify(body) }, "payments"),
  /** Records this year's AMC payment in Finance; a paid year rolls on to the next. */
  collect: (id: number, body: OpsAmcCollectBody) =>
    writeMoney<{ data: OpsAmcRecord }>(`/admin/ops/amc/${id}/collect`, { method: "POST", body: JSON.stringify(body) }, "payments"),
  remove: (id: number) => writeMoney<void>(`/admin/ops/amc/${id}`, { method: "DELETE" }, "payments"),
  /** Users now per category and storage used: the yearly price, and Finance, follow. */
  usage: (id: number, body: { users: Record<string, number>; storage_used_gb?: number | null; recorded_by?: string }) =>
    writeMoney<{ data: OpsAmcRecord }>(`/admin/ops/amc/${id}/usage`, { method: "PUT", body: JSON.stringify(body) }, "payments"),
};

// ─── Pitches ──────────────────────────────────────────────────────────────────
export const opsPitchesApi = {
  list:   (p?: Record<string, string>) => apiFetch<{ data: OpsPitch[] }>(`/admin/ops/pitches${qs(p)}`),
  get:    (id: number) => apiFetch<{ data: OpsPitch }>(`/admin/ops/pitches/${id}`),
  create: (body: Partial<OpsPitch>) => apiFetch<{ data: OpsPitch }>("/admin/ops/pitches", { method: "POST", body: JSON.stringify(body) }),
  update: (id: number, body: Partial<OpsPitch>) => apiFetch<{ data: OpsPitch }>(`/admin/ops/pitches/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  remove: (id: number) => apiFetch<void>(`/admin/ops/pitches/${id}`, { method: "DELETE" }),
};

// ─── Hiring ───────────────────────────────────────────────────────────────────
export const opsHiringApi = {
  list:   (p?: Record<string, string>) => apiFetch<{ data: OpsHiringCandidate[] }>(`/admin/ops/hiring${qs(p)}`),
  create: (body: Partial<OpsHiringCandidate>) => apiFetch<{ data: OpsHiringCandidate }>("/admin/ops/hiring", { method: "POST", body: JSON.stringify(body) }),
  update: (id: number, body: Partial<OpsHiringCandidate>) => apiFetch<{ data: OpsHiringCandidate }>(`/admin/ops/hiring/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  remove: (id: number) => apiFetch<void>(`/admin/ops/hiring/${id}`, { method: "DELETE" }),
};

// ─── Employees ────────────────────────────────────────────────────────────────
export const opsEmployeesApi = {
  list:   (p?: Record<string, string>) => apiFetch<{ data: OpsEmployee[] }>(`/admin/ops/employees${qs(p)}`),
  get:    (id: number) => apiFetch<{ data: OpsEmployee }>(`/admin/ops/employees/${id}`),
  create: (body: Partial<OpsEmployee>) => apiFetch<{ data: OpsEmployee }>("/admin/ops/employees", { method: "POST", body: JSON.stringify(body) }),
  update: (id: number, body: Partial<OpsEmployee>) => apiFetch<{ data: OpsEmployee }>(`/admin/ops/employees/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  remove: (id: number) => apiFetch<void>(`/admin/ops/employees/${id}`, { method: "DELETE" }),
};
