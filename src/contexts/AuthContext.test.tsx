import type { ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthProvider, type useAuth } from "./AuthContext";

vi.hoisted(() => {
  vi.stubEnv("VITE_USE_MOCK_API", "false");
  vi.stubEnv("VITE_API_BASE_URL", "/api");
});

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => [initial, vi.fn()],
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => unknown) => { effects.push(effect); },
}));

const { clearQueries } = vi.hoisted(() => ({ clearQueries: vi.fn() }));
const effects: (() => unknown)[] = [];
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ clear: clearQueries }),
}));

afterEach(() => {
  effects.length = 0;
  clearQueries.mockClear();
  vi.unstubAllGlobals();
});

function storedSession(session: Record<string, unknown>) {
  const key = "erp_admin_auth";
  const sessions = new Map([[key, JSON.stringify(session)]]);
  vi.stubGlobal("localStorage", {
    getItem: (name: string) => sessions.get(name) ?? null,
    setItem: (name: string, value: string) => sessions.set(name, value),
    removeItem: (name: string) => sessions.delete(name),
  });
  return () => JSON.parse(sessions.get(key) ?? "null");
}

it("rotates an expired session and signs out with the new token pair", async () => {
  const read = storedSession({ email: "qa@example.test", token: "old-access", refresh_token: "old-refresh", expires_at: 1 });
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ success: true, data: { token: "new-access", refresh_token: "new-refresh" } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: null }));
  vi.stubGlobal("fetch", fetch);
  const provider: ReactElement<{ value: ReturnType<typeof useAuth> }> = AuthProvider({ children: null });
  effects[0]();

  await vi.waitFor(() => expect(read()).toMatchObject({
    email: "qa@example.test", token: "new-access", refresh_token: "new-refresh",
  }));
  expect(Number(read().expires_at)).toBeGreaterThan(Date.now());
  expect(fetch).toHaveBeenNthCalledWith(1, "/api/auth/refresh", expect.objectContaining({
    method: "POST", body: JSON.stringify({ refresh_token: "old-refresh" }),
  }));

  provider.props.value.logout();
  expect(fetch).toHaveBeenNthCalledWith(2, "/api/auth/logout", expect.objectContaining({
    method: "POST", body: JSON.stringify({ refresh_token: "new-refresh" }),
    headers: expect.objectContaining({ Authorization: "Bearer new-access" }),
  }));
  expect(read()).toBeNull();
  expect(clearQueries).toHaveBeenCalledOnce();
});

it("drops an expired session when the server rejects refresh", async () => {
  const read = storedSession({ token: "expired-access", refresh_token: "revoked-refresh", expires_at: 1 });
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ success: false, message: "Refresh token revoked" }, { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  AuthProvider({ children: null });
  effects[0]();

  await vi.waitFor(() => expect(read()).toBeNull());
  expect(fetch).toHaveBeenCalledOnce();
});

it("sends the current refresh token and clears the session even if logout fails", async () => {
  const sessions = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => sessions.get(key) ?? null,
    removeItem: (key: string) => sessions.delete(key),
  });
  const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("Offline"));
  vi.stubGlobal("fetch", fetch);
  const provider: ReactElement<{ value: ReturnType<typeof useAuth> }> = AuthProvider({ children: null });
  sessions.set("erp_admin_auth", JSON.stringify({ token: "test-access", refresh_token: "test-current-refresh" }));

  provider.props.value.logout();

  expect(fetch).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({
    method: "POST",
    body: JSON.stringify({ refresh_token: "test-current-refresh" }),
    headers: expect.objectContaining({ Authorization: "Bearer test-access" }),
  }));
  expect(sessions.has("erp_admin_auth")).toBe(false);
  expect(clearQueries).toHaveBeenCalledOnce();
  await Promise.allSettled(fetch.mock.results.map((result) => result.value));
});
