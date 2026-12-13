import { SortableHeader } from "@/components/shared/SortableHeader";
import type { Column } from "@/components/shared/ListShell";
import type { SortDir } from "@/types/common";

export function ListTableHeaders<T>({ columns, sort, dir, toggleSort }: {
  columns: ReadonlyArray<Column<T>>;
  sort: string;
  dir: SortDir;
  toggleSort: (key: string) => void;
}) {
  return columns.map((column) => (
    <SortableHeader key={column.key} label={column.label} sortKey={column.sortKey ?? (column.sortValue ? column.key : undefined)}
      activeSort={sort} dir={dir} onSort={toggleSort} align={column.align} fill={column.fill} className="whitespace-nowrap" />
  ));
}
