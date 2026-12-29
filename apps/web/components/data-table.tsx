"use client";
import { toast } from "sonner";
import {
  createColumnHelper,
  FlexRender,
  tableFeatures,
  useTable,
  createPaginatedRowModel,
  columnVisibilityFeature,
  rowPaginationFeature,
} from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { useTablePreferences } from "@/stores/preferences";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import type { Snapshot } from "@fernn/contract";
const features = tableFeatures({
  columnVisibilityFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
});
const columnHelper = createColumnHelper<typeof features, Snapshot["ranking"][number]>();
export function DataTable({ data }: { data: Snapshot["ranking"] }) {
  const t = useTranslations(),
    locale = useLocale();
  const { compact, setCompact } = useTablePreferences();
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  const lastPage = Math.max(0, Math.ceil(data.length / pagination.pageSize) - 1);
  if (pagination.pageIndex > lastPage) setPagination({ ...pagination, pageIndex: lastPage });
  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("place", {
          header: t("position"),
          cell: ({ row }) => <Badge variant="outline">#{row.original.place}</Badge>,
        }),
        columnHelper.accessor("name", {
          header: t("memberName"),
          cell: ({ row }) => (
            <span className="block truncate font-medium" title={row.original.name}>
              {row.original.name}
            </span>
          ),
        }),
        columnHelper.accessor("total", {
          header: t("unit"),
          cell: ({ row }) => row.original.total.toLocaleString(locale),
        }),
      ]),
    [t, locale],
  );
  const table = useTable({
    features,
    data,
    columns,
    state: { pagination },
    getRowId: (row) => row.id,
    onPaginationChange: setPagination,
  });
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("ranking")}</h2>
        <Label className="text-xs text-muted-foreground">
          {t("viewCompact")}
          <Switch
            checked={compact}
            onCheckedChange={(next) => {
              setCompact(next);
              toast.success(t(next ? "densityCompact" : "densityNormal"), {
                id: "density",
                duration: 1800,
              });
            }}
          />
        </Label>
      </div>
      <div className="overflow-hidden rounded-lg border border-border">
        <Table
          className="table-fixed [&_tr]:border-border [&_tr>:first-child]:w-22 [&_tr>:last-child]:w-24 [&_tr>:last-child]:text-right"
          aria-label={t("ranking")}
        >
          <TableHeader className="bg-muted">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  return (
                    <TableHead key={header.id} colSpan={header.colSpan}>
                      {header.isPlaceholder ? null : <FlexRender header={header} />}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell className={compact ? "py-1" : "py-3"} key={cell.id}>
                      <FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {table.getPageCount() > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={t("previousPage")}
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <IconChevronLeft />
          </Button>
          <span className="text-sm">
            {pagination.pageIndex + 1} / {table.getPageCount()}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label={t("nextPage")}
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <IconChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
}
