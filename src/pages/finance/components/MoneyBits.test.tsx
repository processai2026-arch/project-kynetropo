import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { useExpensesQuery } from "@/hooks/useMoneyQueries";
import { opsFinanceApi } from "@/lib/api/ops";
import { moneyKey } from "@/lib/api/moneyCache";
import { queryClient } from "@/lib/queryClient";
import { MoneyCards, useMoney } from "./MoneyBits";

const account = vi.hoisted(() => {
  vi.stubEnv("VITE_USE_MOCK_API", "false");
  vi.stubEnv("VITE_API_BASE_URL", "/api");
  return { email: "qa@example.test" };
});

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ adminEmail: account.email, isAuthenticated: true }),
}));

// Use actual queries and observers in Node, without requiring a DOM renderer.
vi.mock("@tanstack/react-query", async (load) => {
  const original = await load<typeof import("@tanstack/react-query")>();
  return {
    ...original,
    useQuery: (options: import("@tanstack/react-query").QueryObserverOptions) =>
      new original.QueryObserver(queryClient, options).getCurrentResult(),
  };
});

afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
});

it("shows an error and Retry without partial totals, then reloads the ledgers", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  let offline = true;
  const fetch = vi.fn<typeof globalThis.fetch>(async (resource) => {
    const url = String(resource);
    if (offline && url.endsWith("/expenses")) {
      return new Response(JSON.stringify({ message: "Unavailable" }), { status: 503 });
    }
    const data = url.endsWith("/payments") ? [{ type: "advance", amount: 125, payment_date: "2026-12-01" }] : [];
    return Response.json({ data });
  });
  vi.stubGlobal("fetch", fetch);

  expect(useMoney().loading).toBe(true);
  await useMoney().reload();
  expect(useMoney()).toMatchObject({ loading: false, error: "Could not load the money" });
  const markup = renderToStaticMarkup(<MoneyCards />);
  expect(markup).toContain('role="alert"');
  expect(markup).toContain("Retry");
  expect(markup).not.toContain("₹");

  offline = false;
  await useMoney().reload();
  expect(fetch).toHaveBeenCalledTimes(6);
  expect(useMoney()).toMatchObject({ loading: false, error: null, payments: [{ amount: 125 }] });
});

it("keeps previously loaded totals visible with a retry when a refresh fails", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  let failPayments = false;
  vi.stubGlobal("fetch", vi.fn<typeof globalThis.fetch>(async (resource) => {
    if (String(resource).endsWith("/payments")) {
      return failPayments
        ? Response.json({ success: false, message: "Unavailable" }, { status: 503 })
        : Response.json({ data: [{ type: "advance", amount: 125, payment_date: "2026-12-01" }] });
    }
    return Response.json({ data: [] });
  }));

  await useMoney().reload();
  failPayments = true;
  await useMoney().reload();

  expect(useMoney()).toMatchObject({ hasData: true, error: "Could not load the money" });
  const markup = renderToStaticMarkup(<MoneyCards />);
  expect(markup).toContain('role="alert"');
  expect(markup).toContain("Retry");
  expect(markup).toContain("₹125");
});

it("shares one expense read and invalidates only the affected tenant ledgers after a write", async () => {
  vi.stubGlobal("localStorage", { getItem: (key: string) => key === "kyn_tenant_slug" ? "qa" : null });
  const fetch = vi.fn<typeof globalThis.fetch>(async (_resource, init) =>
    Response.json({ data: init?.method === "POST" ? { id: 1 } : [] }),
  );
  vi.stubGlobal("fetch", fetch);

  const moneyRead = useMoney().reload();
  await Promise.all([moneyRead, useExpensesQuery().refetch({ cancelRefetch: false })]);
  expect(fetch.mock.calls.filter(([url]) => String(url).endsWith("/expenses"))).toHaveLength(1);

  const summary = moneyKey("qa", account.email, "summary", "2026-12");
  const monthly = moneyKey("qa", account.email, "expenses", "2026-12");
  const payments = moneyKey("qa", account.email, "payments");
  const otherTenant = moneyKey("other", account.email, "expenses");
  queryClient.setQueryData(summary, {});
  queryClient.setQueryData(monthly, []);
  queryClient.setQueryData(otherTenant, []);

  await opsFinanceApi.addExpense({ amount: 15 });
  expect(queryClient.getQueryState(summary)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(monthly)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(payments)?.isInvalidated).toBe(false);
  expect(queryClient.getQueryState(otherTenant)?.isInvalidated).toBe(false);

  await useExpensesQuery().refetch();
  expect(fetch.mock.calls.filter(([url, init]) => String(url).endsWith("/expenses") && !init?.method)).toHaveLength(2);
});
