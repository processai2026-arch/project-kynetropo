import { useEffect } from "react";
import { useQuery, type QueryFunction } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { getTenantSlug } from "@/lib/api/client";
import { moneyKey, type MoneyLedger } from "@/lib/api/moneyCache";
import { opsFinanceApi } from "@/lib/api/ops";
import { queryClient } from "@/lib/queryClient";

const requireList = <T,>({ data }: { data: T[] }) => {
  if (!Array.isArray(data)) throw new Error("Incomplete ledger data");
  return data;
};

function useMoneyQuery<T>(
  ledger: MoneyLedger | "summary",
  month: string | undefined,
  queryFn: QueryFunction<T>,
) {
  const { adminEmail, isAuthenticated } = useAuth();
  return useQuery<T>({
    queryKey: moneyKey(getTenantSlug(), adminEmail, ledger, month),
    queryFn,
    enabled: isAuthenticated,
    retry: false,
  });
}

export const usePaymentsQuery = (month?: string) => useMoneyQuery("payments", month,
  async ({ signal }) => requireList(await opsFinanceApi.payments(month ? { month } : undefined, true, signal)));

export const useExpensesQuery = (month?: string) => useMoneyQuery("expenses", month,
  async ({ signal }) => requireList(await opsFinanceApi.expenses(month ? { month } : undefined, true, signal)));

export const useOtherIncomeQuery = () => useMoneyQuery("other-income", undefined,
  async ({ signal }) => requireList(await opsFinanceApi.otherIncome(undefined, true, signal)));

export const useFinanceSummaryQuery = (month: string) => useMoneyQuery("summary", month, async ({ signal }) => {
  const { data } = await opsFinanceApi.summary({ month }, true, signal);
  if (!data || !Array.isArray(data.by_project)) throw new Error("Incomplete finance summary");
  return data;
});

/** Refresh active all-time ledgers when returning to the app after a break. */
export function useMoneyVisibilityRefresh() {
  useEffect(() => {
    let hiddenAt = 0;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else {
        if (hiddenAt && Date.now() - hiddenAt > 15_000) {
          void queryClient.refetchQueries({
            queryKey: ["money"], type: "active",
            predicate: ({ queryKey }) => queryKey[4] === null,
          }, { cancelRefetch: false });
        }
        hiddenAt = 0;
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);
}
