"use client";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, useRef, type ReactNode } from "react";
import {
  createColumnHelper,
  FlexRender,
  tableFeatures,
  useTable,
  createPaginatedRowModel,
  columnVisibilityFeature,
  rowPaginationFeature,
} from "@tanstack/react-table";
import { AltArrowLeftLineDuotone } from "@icons-d2/react/icons/alt-arrow-left-line-duotone";
import { AltArrowRightLineDuotone } from "@icons-d2/react/icons/alt-arrow-right-line-duotone";
import { ArrowDownLineDuotone } from "@icons-d2/react/icons/arrow-down-line-duotone";
import { ArrowUpLineDuotone } from "@icons-d2/react/icons/arrow-up-line-duotone";
import { Columns3LineDuotone } from "@icons-d2/react/icons/columns-3-line-duotone";
import { FileDownloadLineDuotone } from "@icons-d2/react/icons/file-download-line-duotone";
import { MenuDotsLineDuotone } from "@icons-d2/react/icons/menu-dots-line-duotone";
import { SortVerticalLineDuotone } from "@icons-d2/react/icons/sort-vertical-line-duotone";
import { toast } from "sonner";
import { useTablePreferences } from "@/stores/preferences";
import { downloadCsv } from "@/features/dashboard/csv";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Label } from "./ui/label";
import { Input } from "./ui/input";
import { Switch } from "./ui/switch";
import { Choice } from "./choice";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
} from "./ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetHeader } from "./ui/sheet";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "./ui/table";

const features = tableFeatures({
  columnVisibilityFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
});
type Value = string | number;
export type RecordItem = {
  id: string;
  values: Value[];
  cells?: ReactNode[];
  detail?: () => ReactNode;
  exportable?: boolean;
};
const helper = createColumnHelper<typeof features, RecordItem>();
const plain = (v: Value) => String(v).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
type Props = {
  title: string;
  headers: string[];
  items: RecordItem[];
  filter?: number;
  authorize?: () => Promise<boolean>;
};
export function RecordTable({ title, headers, items, filter, authorize }: Props) {
  const t = useTranslations(),
    locale = useLocale();
  const { compact, setCompact } = useTablePreferences();
  const [query, setQuery] = useState(""),
    [value, setValue] = useState("");
  const [sort, setSort] = useState<{ column: number; desc: boolean }>();
  const [hidden, setHidden] = useState<number[]>([]),
    [ids, setIds] = useState<string[]>([]);
  const [current, open] = useState<string>(),
    [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const focus = useRef<HTMLButtonElement | null>(null);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });
  function reset() {
    setPagination({ ...pagination, pageIndex: 0 });
    setIds([]);
  }
  const rows = useMemo(() => {
    const q = plain(query.trim());
    const list = items.filter(
      (r) =>
        (!value || filter === undefined || String(r.values[filter]) === value) &&
        (!q || r.values.some((v) => plain(v).includes(q))),
    );
    if (sort) {
      const collator = new Intl.Collator(locale, { numeric: true });
      list.sort(
        (a, b) =>
          collator.compare(String(a.values[sort.column]), String(b.values[sort.column])) *
          (sort.desc ? -1 : 1),
      );
    }
    return list;
  }, [query, value, sort, items, filter, locale]);
  const last = Math.max(0, Math.ceil(rows.length / pagination.pageSize) - 1);
  if (pagination.pageIndex > last) setPagination({ ...pagination, pageIndex: last });
  const active = rows.find((r) => r.id === current);
  const eligible = rows.filter((r) => r.exportable !== false);
  const selected = eligible.filter((r) => ids.includes(r.id));
  const output = selected.length ? selected : eligible;
  const visible = headers.map((_, i) => i).filter((i) => !hidden.includes(i));
  async function csv(data: RecordItem[]) {
    if (busy || !data.length) return;
    setBusy(true);
    try {
      if (authorize && !(await authorize())) throw Error();
      if (root.current)
        downloadCsv(title, [
          visible.map((i) => headers[i]!),
          ...data.map((r) => visible.map((i) => r.values[i]!)),
        ]);
    } catch {
      if (root.current) toast.error(t("retryRefresh"));
    } finally {
      setBusy(false);
    }
  }
  const columns = helper.columns(
    headers.flatMap((header, i) =>
      hidden.includes(i)
        ? []
        : [
            helper.accessor((row) => row.values[i] ?? "", {
              id: String(i),
              header,
              cell: ({ row }) => row.original.cells?.[i] ?? row.original.values[i],
            }),
          ],
    ),
  );
  const table = useTable({
    features,
    data: rows,
    columns,
    state: { pagination },
    getRowId: (row) => row.id,
    onPaginationChange: setPagination,
  });
  return (
    <div ref={root} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        <Label className="text-xs text-muted-foreground">
          {t("viewCompact")}
          <Switch
            checked={compact}
            onCheckedChange={(v) => {
              setCompact(v);
              toast.success(t(v ? "densityCompact" : "densityNormal"), {
                id: "density",
                duration: 1800,
              });
            }}
          />
        </Label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={query}
          aria-label={t("searchTable")}
          placeholder={t("searchTable")}
          className="min-w-36 flex-1 md:max-w-72"
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
        />
        {filter !== undefined && (
          <Choice
            compact
            label={t("filterValue") + " · " + headers[filter]}
            value={value}
            emptyLabel={t("allValues")}
            options={[...new Set(items.map((r) => String(r.values[filter])))]
              .filter(Boolean)
              .map((id) => ({ id, name: id }))}
            onChange={(v) => {
              setValue(v);
              reset();
            }}
          />
        )}
        {(value || query || sort) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setQuery("");
              setValue("");
              setSort(undefined);
              reset();
            }}
          >
            {t("filtersReset")}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="md:ml-auto">
              <Columns3LineDuotone />
              {t("showColumns")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {headers.map((h, i) => (
              <DropdownMenuCheckboxItem
                key={h}
                checked={!hidden.includes(i)}
                disabled={i === 0}
                onCheckedChange={(v) =>
                  setHidden(v ? hidden.filter((j) => i !== j) : [...hidden, i])
                }
              >
                {h}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !output.length}
          onClick={() => void csv(output)}
        >
          <FileDownloadLineDuotone />
          {t(selected.length ? "exportSelected" : "downloadCsv")} ({output.length})
        </Button>
      </div>
      <div className="overflow-hidden rounded-lg border border-border">
        <Table aria-label={title} className="min-w-max [&_tr]:border-border">
          <TableHeader className="bg-muted">
            {table.getHeaderGroups().map((g) => (
              <TableRow key={g.id}>
                <TableHead className="w-10 pl-3">
                  <Checkbox
                    aria-label={t("selectRows")}
                    disabled={!eligible.length}
                    checked={
                      !!eligible.length && selected.length === eligible.length
                        ? true
                        : selected.length
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={(v) => setIds(v ? eligible.map((r) => r.id) : [])}
                  />
                </TableHead>
                {g.headers.map((h) => {
                  const i = Number(h.column.id),
                    dir = sort?.column === i ? (sort.desc ? "descending" : "ascending") : "none",
                    Icon =
                      dir === "none"
                        ? SortVerticalLineDuotone
                        : dir === "ascending"
                          ? ArrowUpLineDuotone
                          : ArrowDownLineDuotone;
                  return (
                    <TableHead key={h.id} aria-sort={dir}>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="-ml-2"
                        onClick={() => {
                          setSort({ column: i, desc: dir === "ascending" });
                          setPagination({ ...pagination, pageIndex: 0 });
                        }}
                      >
                        <FlexRender header={h} />
                        <Icon className="size-3.5" />
                      </Button>
                    </TableHead>
                  );
                })}
                <TableHead className="w-10">
                  <span className="sr-only">{t("rowActions")}</span>
                </TableHead>
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => {
              const r = row.original;
              return (
                <TableRow
                  key={r.id}
                  data-state={ids.includes(r.id) ? "selected" : undefined}
                  className={compact ? "[&>td]:py-1" : "[&>td]:py-3"}
                >
                  <TableCell className="pl-3">
                    <Checkbox
                      aria-label={t("selectRows") + " · " + r.id}
                      checked={ids.includes(r.id)}
                      disabled={r.exportable === false}
                      onCheckedChange={(v) =>
                        setIds(v ? [...ids, r.id] : ids.filter((id) => id !== r.id))
                      }
                    />
                  </TableCell>
                  {row.getVisibleCells().map((cell, j) => (
                    <TableCell key={cell.id}>
                      {j === 0 ? (
                        <Button
                          variant="link"
                          className="h-auto max-w-60 justify-start truncate p-0 text-foreground"
                          onClick={(e) => {
                            focus.current = e.currentTarget;
                            open(r.id);
                          }}
                        >
                          <FlexRender cell={cell} />
                        </Button>
                      ) : (
                        <FlexRender cell={cell} />
                      )}
                    </TableCell>
                  ))}
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={t("rowActions") + " · " + r.id}
                          onClick={(e) => {
                            focus.current = e.currentTarget;
                          }}
                        >
                          <MenuDotsLineDuotone />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => open(r.id)}>
                          {t("recordsView")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={busy || r.exportable === false}
                          onSelect={() => void csv([r])}
                        >
                          {t("downloadCsv")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={columns.length + 2} className="h-24 text-center">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
        <span className="mr-auto" aria-live={query || selected.length ? "polite" : "off"}>
          {t(selected.length ? "selectedRows" : "loadedRows", {
            count: selected.length || rows.length,
          })}
        </span>
        {table.getPageCount() > 1 && (
          <>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("previousPage")}
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
            >
              <AltArrowLeftLineDuotone />
            </Button>
            <span>
              {pagination.pageIndex + 1} / {table.getPageCount()}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("nextPage")}
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
            >
              <AltArrowRightLineDuotone />
            </Button>
          </>
        )}
      </div>
      <Sheet
        open={!!active}
        onOpenChange={(v) => {
          if (!v) open(undefined);
        }}
      >
        <SheetContent
          className="w-full overflow-y-auto border-border sm:max-w-lg"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focus.current?.focus({ preventScroll: true });
          }}
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{t("detailPanel")}</SheetDescription>
          </SheetHeader>
          {active && (
            <div className="space-y-4 px-4 pb-6">
              <dl className="divide-y divide-border text-sm">
                {headers.map((h, i) => (
                  <div className="flex justify-between gap-3 py-3" key={h}>
                    <dt className="text-muted-foreground">{h}</dt>
                    <dd className="text-right wrap-anywhere">{active.values[i]}</dd>
                  </div>
                ))}
              </dl>
              {active.detail?.()}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
