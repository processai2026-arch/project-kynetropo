import { describe, expect, it } from "vitest";
import { appRoutes } from "@/routes";

describe("route registry", () => {
  it("declares every path once", () => {
    const paths = appRoutes.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("uses absolute paths", () => {
    for (const route of appRoutes) expect(route.path.startsWith("/"), route.path).toBe(true);
  });

  it("serves exactly the app's pages", () => {
    expect(appRoutes.map((r) => r.path).sort()).toEqual(
      [
        "/",
        "/clients", "/clients/new", "/clients/:id", "/clients/:id/edit",
        "/projects", "/projects/new", "/projects/:id", "/projects/:id/edit",
        "/bugs", "/bugs/:id", "/meetings",
        "/finance", "/finance/projects/:id", "/finance/payments/:id", "/finance/profit-loss",
        "/finance/expenses", "/finance/expenses/new", "/finance/expenses/:id", "/finance/expenses/:id/edit",
        "/amc", "/amc/new", "/amc/:id", "/amc/:id/edit",
        "/pitches", "/pitches/:id",
        "/reports", "/reports/:id",
        "/sales", "/sales/leads", "/sales/leads/new", "/sales/leads/:id", "/sales/leads/:id/edit", "/sales/leads/:id/convert",
        "/sales/clients", "/sales/followups",
        "/sales/meetings", "/sales/tasks", "/sales/challenges", "/sales/challenges/:id",
        "/sales/calls", "/sales/activity", "/sales/assistant", "/sales/access-control", "/sales/more", "/sales/mentions",
        "/sales/enquiries",
        "/sales/expenses", "/sales/expenses/new", "/sales/expenses/:id", "/sales/expenses/:id/edit",
        "/sales/profit-loss", "/sales/money", "/sales/money/add",
        "/hiring", "/employees",
        "/user-management", "/settings",
      ].sort(),
    );
  });

  it("keeps access control, mentions and enquiries outside the colleague view", () => {
    const scoped = appRoutes.filter((r) => r.salesScope).map((r) => r.path);
    expect(scoped.every((p) => p.startsWith("/sales"))).toBe(true);
    expect(scoped).not.toContain("/sales/access-control");
    expect(scoped).not.toContain("/sales/mentions");
    // Company money (expenses, profit & loss, the Money Tracker) is nobody's pipeline: not scoped either.
    expect(scoped.some((p) => p.includes("expenses") || p.includes("money") || p.includes("profit"))).toBe(false);
    expect(scoped).not.toContain("/sales/enquiries");
    expect(scoped).toHaveLength(16);
  });
});
