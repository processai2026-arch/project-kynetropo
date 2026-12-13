import { apiFetch, getTenantSlug, type ApiInit } from "@/lib/api/client";
import { queryClient } from "@/lib/queryClient";

export type MoneyLedger = "payments" | "expenses" | "other-income";
export const moneyKey = (tenant: string, account: string, ledger: MoneyLedger | "summary", month?: string) =>
  ["money", tenant, account, ledger, month ?? null] as const;

/** A confirmed write changes its ledger and the server's monthly summary. */
export async function writeMoney<T>(path: string, init: ApiInit, ...ledgers: MoneyLedger[]): Promise<T> {
  const tenant = getTenantSlug();
  const result = await apiFetch<T>(path, init);
  const affected = {
    queryKey: ["money", tenant],
    predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
      queryKey[3] === "summary" || ledgers.some((ledger) => ledger === queryKey[3]),
  };
  // A read started before the write committed may still be in flight, including an initial read.
  await queryClient.cancelQueries(affected);
  void queryClient.invalidateQueries(affected, { cancelRefetch: false });
  return result;
}
