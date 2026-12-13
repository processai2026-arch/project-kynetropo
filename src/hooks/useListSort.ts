import { useCallback, useMemo, useState } from "react";
import type { SortDir } from "@/types/common";

export type SortValue = string | number | null | undefined;
type SortColumn<T> = { key: string; sortValue?: (row: T) => SortValue };

export function sortRows<T>(rows: T[], value: (row: T) => SortValue, dir: SortDir): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === y) return 0;
    const blankX = x === null || x === undefined || x === "";
    const blankY = y === null || y === undefined || y === "";
    if (blankX || blankY) return Number(blankX) - Number(blankY);
    return (typeof x === "number" && typeof y === "number"
      ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sign;
  });
}

export function useListSort(defaultSort = "", defaultDir: SortDir = "asc") {
  const [{ sort, dir }, setSorting] = useState({ sort: defaultSort, dir: defaultDir });
  const toggleSort = useCallback((key: string) => {
    setSorting((prev) => ({ sort: key, dir: prev.sort === key && prev.dir === "asc" ? "desc" : "asc" }));
  }, []);
  return { sort, dir, toggleSort };
}

export function useTableSort<T>(rows: T[], columns: ReadonlyArray<SortColumn<T>>) {
  const { sort, dir, toggleSort } = useListSort();
  const ordered = useMemo(() => {
    const value = columns.find((column) => column.key === sort)?.sortValue;
    return value ? sortRows(rows, value, dir) : rows;
  }, [rows, columns, sort, dir]);
  return { rows: ordered, sort, dir, toggleSort };
}
