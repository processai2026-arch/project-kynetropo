import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, clearApiCache } from "./client";

vi.hoisted(() => {
  vi.stubEnv("VITE_USE_MOCK_API", "false");
  vi.stubEnv("VITE_API_BASE_URL", "/api");
});

beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null }));
afterEach(() => {
  clearApiCache();
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("throws the PHP error envelope message and retries a failed GET", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ success: false, message: "API could not load this record" }, { status: 422 }))
      .mockResolvedValueOnce(Response.json({ success: true, data: { id: 4 } }));
    vi.stubGlobal("fetch", fetch);

    await expect(apiFetch("/records/4")).rejects.toThrow(/^API could not load this record$/);
    await expect(apiFetch("/records/4")).resolves.toEqual({ success: true, data: { id: 4 } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("deduplicates in-flight GETs with the same path and query", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json({ data: [4] }));
    vi.stubGlobal("fetch", fetch);

    const [first, second] = await Promise.all([apiFetch("/records?open=1"), apiFetch("/records?open=1")]);
    expect(first).toEqual({ data: [4] });
    expect(second).toEqual(first);
    expect(fetch).toHaveBeenCalledOnce();

    await apiFetch("/records?open=0");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps cached reads after a failed write and fetches fresh after a successful write", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json({ data: { name: "Before" } }))
      .mockResolvedValueOnce(Response.json({ success: false, message: "Name is required" }, { status: 422 }))
      .mockResolvedValueOnce(Response.json({ data: { name: "After" } }))
      .mockResolvedValueOnce(Response.json({ data: { name: "After" } }));
    vi.stubGlobal("fetch", fetch);
    const path = "/records/4";

    await expect(apiFetch(path)).resolves.toEqual({ data: { name: "Before" } });
    await expect(apiFetch(path, { method: "PUT", body: "{}" })).rejects.toThrow("Name is required");
    await expect(apiFetch(path)).resolves.toEqual({ data: { name: "Before" } });
    expect(fetch).toHaveBeenCalledTimes(2);

    await apiFetch(path, { method: "PUT", body: JSON.stringify({ name: "After" }) });
    await expect(apiFetch(path)).resolves.toEqual({ data: { name: "After" } });
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
