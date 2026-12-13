import { beforeEach, expect, it, vi } from "vitest";
import { listSubtitle, useClientList } from "./useClientList";

const hooks = vi.hoisted(() => ({
  cursor: 0,
  state: [] as unknown[],
  effect: undefined as (() => () => void) | undefined,
  deps: [] as unknown[],
  cleanup: undefined as (() => void) | undefined,
}));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => {
    const slot = hooks.cursor++;
    if (!(slot in hooks.state)) hooks.state[slot] = typeof initial === "function" ? initial() : initial;
    return [hooks.state[slot], (next: unknown) => {
      hooks.state[slot] = typeof next === "function" ? next(hooks.state[slot]) : next;
    }];
  },
  useRef: (current: unknown) => hooks.state[hooks.cursor++] ??= { current },
  useMemo: (callback: () => unknown) => callback(),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => () => void, deps: unknown[]) => {
    if (deps.length !== hooks.deps.length || deps.some((dep, i) => dep !== hooks.deps[i])) {
      hooks.effect = effect;
      hooks.deps = deps;
    }
  },
}));

beforeEach(() => {
  hooks.state = [];
  hooks.deps = [];
  hooks.cleanup = undefined;
  hooks.effect = undefined;
});

it("formats the number of matching records and waits for a successful load", () => {
  const list = {
    pagination: { page: 1, per_page: 25, total: 1, total_pages: 1 },
    isFiltered: true,
    loading: false,
    error: null,
  };
  expect(listSubtitle(list, "bug", ["1 open", false])).toBe("1 bug matching · 1 open");
  expect(listSubtitle({ ...list, isFiltered: false, pagination: { ...list.pagination, total: 2 } }, "bug")).toBe("2 bugs");
  expect(listSubtitle({ ...list, pagination: { ...list.pagination, total: 0 } }, "bug")).toBe("0 bugs matching");
  expect(listSubtitle({ ...list, loading: true }, "bug")).toBeUndefined();
  expect(listSubtitle({ ...list, error: "Failed to load" }, "bug")).toBeUndefined();
});

it("keeps server filters while searching, sorting and paging, and discards outdated responses", async () => {
  const records = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, label: `Open ${index + 1}` }));
  let resolveOld: (rows: typeof records) => void;
  const oldRequest = new Promise<typeof records>((resolve) => { resolveOld = resolve; });
  const load = vi.fn((filters: Record<string, string>) => filters.status === "closed" ? oldRequest : Promise.resolve(records));
  const ListProbe = () => {
    hooks.cursor = 0;
    const list = useClientList(load, {
      serverFilters: true,
      initialFilters: { status: "closed" },
      columns: [{ key: "label", sortValue: (row) => row.label }],
      searchText: (row) => [row.label],
    });
    if (hooks.effect) {
      hooks.cleanup?.();
      hooks.cleanup = hooks.effect();
      hooks.effect = undefined;
    }
    return list;
  };

  ListProbe();
  ListProbe().setFilter("status", "open");
  expect(ListProbe().initialLoading).toBe(true);
  await vi.waitFor(() => expect(ListProbe().allRows).toHaveLength(60));
  resolveOld([{ id: 99, label: "Closed" }]);
  await oldRequest;
  expect(load.mock.calls).toEqual([[{ status: "closed" }], [{ status: "open" }]]);

  ListProbe().setPerPage(25);
  ListProbe().setPage(2);
  expect(ListProbe().rows[0].id).toBe(26);
  ListProbe().toggleSort("label");
  ListProbe().toggleSort("label");
  expect(ListProbe().rows[0].id).toBe(60);
  expect(ListProbe().page).toBe(1);
  ListProbe().setSearch("open 6");
  expect(ListProbe().allRows.map((row) => row.id)).toEqual([60, 6]);
  expect(load).toHaveBeenCalledTimes(2);
  ListProbe().clearFilters();
  ListProbe();
  await vi.waitFor(() => expect(ListProbe().isFiltered).toBe(false));
  expect(load).toHaveBeenLastCalledWith({});
});
