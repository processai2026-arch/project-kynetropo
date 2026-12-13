import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ListCard } from "@/components/shared/ListCard";
import { ListText } from "@/components/shared/ListCells";
import { ListTableHeaders } from "@/components/shared/ListTableHeaders";
import { TableSkeleton } from "@/components/shared/TableSkeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { RowActionsMenu } from "@/components/shared/RowActionsMenu";
import { SearchInput } from "@/components/shared/SearchInput";
import { Button } from "@/components/ui/button";
import { ROW_OPEN_CLASS, rowOpenProps } from "@/lib/rowNav";
import { dash } from "@/lib/format";
import type { ListState } from "@/hooks/useClientList";
import type { SortValue } from "@/hooks/useListSort";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  label: string;
  sortKey?: string;
  sortValue?: (row: T) => SortValue;
  align?: "left" | "right" | "center";
  className?: string;
  /** Give this column the remaining table width in the enterprise skin. */
  fill?: boolean;
  /** Clamp a text value to one line and expose the full value on hover. */
  truncate?: boolean;
  render?: (row: T) => ReactNode;
}

/**
 * The list-page register: mpTV-erp's Operators pattern — one card holding the
 * filter bar, a scrollable table with sortable headers, 5 skeleton rows, the
 * empty row, rows that open the record, an optional ⋮ actions column, and the
 * pager. Put it inside `RecordListPage` so `record-list.css` gives it the
 * register's row height, type scale, discs and pills.
 */
export function ListShell<T extends { id?: number | string }>({
  list,
  columns,
  searchPlaceholder,
  filters,
  rowHref,
  onRowClick,
  rowActions,
  rowLabel,
  empty = "No records found",
  onCreate,
  createLabel,
  itemLabel = "record",
  toolbar,
  rowClassName,
}: {
  list: ListState<T>;
  columns: Column<T>[];
  searchPlaceholder?: string;
  filters?: ReactNode;
  rowHref?: (row: T) => string | null;
  /** For records with no page of their own: the row opens a preview instead. */
  onRowClick?: (row: T) => void;
  /** Menu items (DropdownMenuItem) for the row's ⋮ menu; null for none. */
  rowActions?: (row: T) => ReactNode;
  /** Names a row for the ⋮ button's screen-reader label. */
  rowLabel?: (row: T) => string;
  empty?: string;
  onCreate?: () => void;
  createLabel?: string;
  itemLabel?: string;
  toolbar?: ReactNode;
  rowClassName?: (row: T) => string | undefined;
}) {
  const navigate = useNavigate();
  const p = list.pagination;
  const colCount = columns.length + (rowActions ? 1 : 0);
  return (
    <ListCard
      inlineScroll
      filters={(filters || searchPlaceholder !== undefined || list.isFiltered) && (
        <>
          {filters}
          {searchPlaceholder !== undefined && (
            <SearchInput
              placeholder={searchPlaceholder}
              value={list.search}
              onChange={(e) => list.setSearch(e.target.value)}
              containerClassName="w-full sm:w-auto sm:min-w-[15rem] sm:flex-1"
            />
          )}
          {list.isFiltered && (
            <Button variant="ghost" size="sm" aria-label="Clear filters" onClick={list.clearFilters}>
              Clear
            </Button>
          )}
        </>
      )}
      toolbar={toolbar}
      refreshing={list.loading && !list.initialLoading}
      footer={!list.error && p && (list.initialLoading || list.rows.length > 0) && (
        <div className={cn(list.initialLoading && "hidden enterprise:block enterprise:invisible")} aria-hidden={list.initialLoading || undefined}>
          <PaginationBar
            page={list.page}
            totalPages={p.total_pages}
            total={p.total}
            onPage={list.setPage}
            perPage={list.perPage}
            onPerPage={list.setPerPage}
            itemLabel={itemLabel}
            loading={list.loading}
          />
        </div>
      )}
    >
      <table data-list-table="" className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/50">
            <ListTableHeaders columns={columns} sort={list.sort} dir={list.dir} toggleSort={list.toggleSort} />
            {rowActions && <th data-list-actions="" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {list.initialLoading ? (
            <TableSkeleton cols={colCount} />
          ) : list.error ? (
            <EmptyState variant="error" colSpan={colCount} message={list.error} onRetry={list.reload} />
          ) : list.rows.length === 0 ? (
            list.isFiltered
              ? <EmptyState variant="no-matches" colSpan={colCount} onClear={list.clearFilters} />
              : <EmptyState colSpan={colCount} message={empty} onCreate={onCreate} createLabel={createLabel} />
          ) : (
            list.rows.map((row, i) => {
              const href = rowHref?.(row);
              const actions = rowActions?.(row);
              const open = href ? () => navigate(href) : onRowClick ? () => onRowClick(row) : null;
              return (
                <tr
                  key={String(row.id ?? i)}
                  className={cn("border-b hover:bg-muted/30 transition-colors", open && ROW_OPEN_CLASS, rowClassName?.(row), list.loading && "phone-skin:opacity-70")}
                  {...(open ? rowOpenProps(open) : {})}
                >
                  {columns.map((c) => {
                    const value = c.render ? c.render(row) : dash(c.sortValue?.(row));
                    return (
                      <td
                        key={c.key}
                        className={cn(
                          "py-3 px-4 text-card-foreground align-top",
                          c.align === "right" && "text-right tabular-nums",
                          c.align === "center" && "text-center",
                          c.className,
                        )}
                      >
                        {typeof value === "string" && (c.truncate || c.fill) ? <ListText text={value} /> : value}
                      </td>
                    );
                  })}
                  {rowActions && (
                    <td data-list-actions="">
                      {actions && <RowActionsMenu ariaLabel={`Actions for ${rowLabel?.(row) ?? "this row"}`}>{actions}</RowActionsMenu>}
                    </td>
                  )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </ListCard>
  );
}

export default ListShell;
