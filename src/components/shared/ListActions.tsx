import type { ReactNode } from "react";
import { Download, MoreVertical } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Column } from "@/components/shared/ListShell";

type Cell = string | number | null | undefined;

export function ListActions<T>({
  filename, rows, columns, children,
}: {
  filename: string;
  rows: T[];
  columns: ReadonlyArray<Pick<Column<T>, "label" | "sortValue">>;
  children?: ReactNode;
}) {
  const exportRows = async () => {
    try {
      const { utils, writeFile } = await import("xlsx");
      const sheet = utils.aoa_to_sheet<Cell>([
        columns.map((column) => column.label),
        ...rows.map((row) => columns.map((column) => column.sortValue?.(row) ?? null)),
      ]);
      const workbook = utils.book_new();
      utils.book_append_sheet(workbook, sheet, "Records");
      writeFile(workbook, `${filename}.xlsx`);
    } catch {
      toast.error("Could not export records");
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="More actions">
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={rows.length === 0} onSelect={() => void exportRows()}>
          <Download className="h-4 w-4" /> Export
        </DropdownMenuItem>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
