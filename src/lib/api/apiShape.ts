import type { OpsPayment } from "@/types/ops";

/** Earlier payment responses used MySQL DECIMAL strings for amounts. */
export type PaymentPayload<T extends OpsPayment = OpsPayment> = Omit<T, "amount"> & { amount: number | string };

export function normalizePayment<T extends { amount: string | number }>(payment: T): Omit<T, "amount"> & { amount: number } {
  const raw = payment?.amount;
  const amount = typeof raw === "string" && raw.trim() ? Number(raw) : raw;
  if (typeof amount !== "number" || !Number.isFinite(amount)) throw new Error("Incomplete payment data");
  return { ...payment, amount };
}
