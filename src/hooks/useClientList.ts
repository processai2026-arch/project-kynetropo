import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/errors";
import { pluralize } from "@/lib/format";
import { sortRows, useListSort, type SortValue } from "@/hooks/useListSort";
import { toast } from "sonner";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, type PaginationMeta, type SortDir } from "@/types/common";

/** The current list view and the controls used by ListShell. */
export interface ListState<T> {
  /** The current page of rows. */
  rows: T[];
  /** Every row that passes search and filters, across all pages. */
  allRows: T[];
  /** Every row loaded, before search and filters — e.g. to build a filter's options. */
  source: T[];
  pagination: PaginationMeta | null;
  loading: boolean;
  initialLoading: boolean;
  error: string | null;
  search: string;
  setSearch: (value: string) => void;
  filters: Record<string, string>;
  setFilter: (key: string, value: string) => void;
  setFilters: (patch: Record<string, string>) => void;
  sort: string;
  dir: SortDir;
  toggleSort: (key: string) => void;
  page: number;
  setPage: (page: number) => void;
  perPage: number;
  setPerPage: (size: number) => void;
  reload: () => void;
  isFiltered: boolean;
  clearFilters: () => void;
}

export interface ClientListOptions<T> {
  /** Text the search box matches against (case-insensitive). */
  searchText?: (row: T) => Array<SortValue>;
  /** Column sort keys → the value to sort by. */
  sorts?: Record<string, (row: T) => SortValue>;
  columns?: ReadonlyArray<{ key: string; sortValue?: (row: T) => SortValue }>;
  /** Pass active filters to the loader and fetch again when they change. */
  serverFilters?: boolean;
  initialFilters?: Record<string, string>;
  defaultSort?: string;
  defaultDir?: SortDir;
  /** Filter keys → does this row pass that value? A blank value passes everything. */
  filters?: Record<string, (row: T, value: string) => boolean>;
}

export function listSubtitle(
  list: Pick<ListState<unknown>, "loading" | "error" | "pagination" | "isFiltered">,
  itemLabel: string,
  status: Array<string | false> = [],
): string | undefined {
  if (list.loading || list.error || !list.pagination) return undefined;
  const count = pluralize(list.pagination.total, itemLabel);
  return [list.isFiltered ? `${count} matching` : count, ...status.filter(Boolean)].join(" · ");
}

const SIZE_KEY = "eco_page_size";

/** The rows-per-page last chosen on any list, so every list opens at the same size. */
export function storedSize(): number {
  try {
    const n = Number(localStorage.getItem(SIZE_KEY));
    return (PAGE_SIZES as readonly number[]).includes(n) ? n : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

export function rememberSize(size: number): void {
  try { localStorage.setItem(SIZE_KEY, String(size)); } catch { /* private mode: keep it for this page only */ }
}

export function useClientList<T>(load: (filters: Record<string, string>) => Promise<T[]>, options: ClientListOptions<T> = {}): ListState<T> {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearchState] = useState("");
  const [filters, setFilterState] = useState<Record<string, string>>(options.initialFilters ?? {});
  const serverFilters = options.serverFilters ? filters : null;
  const [loadedFilters, setLoadedFilters] = useState(serverFilters);
  const { sort, dir, toggleSort: changeSort } = useListSort(options.defaultSort, options.defaultDir);
  const [page, setPage] = useState(1);
  const [perPage, setPerPageState] = useState(storedSize);

  // The loader and options are usually inline closures; keep the latest without re-fetching on every render.
  const loadRef = useRef(load);
  loadRef.current = load;
  const optsRef = useRef(options);
  optsRef.current = options;

  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    const params = Object.fromEntries(Object.entries(serverFilters ?? {}).filter(([, value]) => value !== ""));
    void Promise.resolve().then(() => loadRef.current(params))
      .then((rows) => {
        if (!Array.isArray(rows)) throw new Error("Invalid list response");
        if (alive) setData(rows);
      })
      .catch((e) => {
        if (!alive) return;
        const message = errorMessage(e, "Failed to load");
        setError(message);
        // Existing phone consumers display their own list and use the toast.
        if (!optsRef.current.columns) toast.error(message);
      })
      .finally(() => {
        if (!alive) return;
        setLoadedFilters(serverFilters);
        setLoading(false);
        setInitialLoading(false);
      });
    return () => { alive = false; };
  }, [tick, serverFilters]);

  const filterPending = loadedFilters !== serverFilters;
  const allRows = useMemo(() => {
    if (filterPending) return [];
    const { searchText, filters: tests, sorts, columns } = optsRef.current;
    const q = search.trim().toLowerCase();
    let rows = data;
    if (q && searchText) {
      rows = rows.filter((r) => searchText(r).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(q)));
    }
    for (const [key, value] of Object.entries(filters)) {
      const test = tests?.[key];
      if (value && test) rows = rows.filter((r) => test(r, value));
    }
    const by = sort ? sorts?.[sort] ?? columns?.find((c) => c.key === sort)?.sortValue : undefined;
    return by ? sortRows(rows, by, dir) : rows;
  }, [data, search, filters, sort, dir, filterPending]);

  const totalPages = Math.max(1, Math.ceil(allRows.length / perPage));
  const current = Math.min(page, totalPages);
  const rows = useMemo(() => allRows.slice((current - 1) * perPage, current * perPage), [allRows, current, perPage]);

  const setSearch = useCallback((value: string) => { setSearchState(value); setPage(1); }, []);
  const setFilter = useCallback((key: string, value: string) => { setFilterState((f) => ({ ...f, [key]: value })); setPage(1); }, []);
  const setFilters = useCallback((patch: Record<string, string>) => { setFilterState((f) => ({ ...f, ...patch })); setPage(1); }, []);
  const toggleSort = useCallback((key: string) => {
    changeSort(key);
    setPage(1);
  }, [changeSort]);
  const setPerPage = useCallback((size: number) => {
    setPerPageState(size);
    setPage(1);
    rememberSize(size);
  }, []);

  const isFiltered = search.trim() !== "" || Object.values(filters).some(Boolean);
  const clearFilters = useCallback(() => { setSearchState(""); setFilterState({}); setPage(1); }, []);

  return {
    rows,
    allRows,
    source: filterPending || (error && serverFilters) ? [] : data,
    pagination: { page: current, per_page: perPage, total: allRows.length, total_pages: totalPages },
    loading: loading || filterPending,
    initialLoading: initialLoading || filterPending,
    error: filterPending ? null : error,
    search,
    setSearch,
    filters,
    setFilter,
    setFilters,
    sort,
    dir,
    toggleSort,
    page: current,
    setPage,
    perPage,
    setPerPage,
    reload,
    isFiltered,
    clearFilters,
  };
}
