"use client";
import { ArrowRightUpLineDuotone } from "@icons-d2/react/icons/arrow-right-up-line-duotone";
import { BellLineDuotone } from "@icons-d2/react/icons/bell-line-duotone";
import { CheckLineDuotone } from "@icons-d2/react/icons/check-line-duotone";
import { useState, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import type { Snapshot } from "@fernn/contract";
import { Button } from "@/components/ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import {
  Sheet,
  SheetTitle,
  SheetHeader,
  SheetDescription,
  SheetContent,
} from "@/components/ui/sheet";
import { Batches } from "./batches";
import { useDashboardMutation } from "./use-dashboard";
import type { Scope } from "./api";
import type { Section } from "./sections";
type Inbox = NonNullable<NonNullable<Snapshot["admin"]>["inbox"]>;
export function Notifications({
  scope,
  mail,
  server,
  select,
}: {
  scope: Scope;
  mail: Inbox;
  server: string;
  select: (s: Section) => void;
}) {
  const t = useTranslations(),
    locale = useLocale();
  const [open, setOpen] = useState(false),
    [history, setHistory] = useState(false),
    [failed, setFailed] = useState(false);
  const origin = useRef<HTMLButtonElement>(null);
  const client = useQueryClient();
  const { save, pending } = useDashboardMutation(scope, "notice");
  async function mark(id: string, all = false) {
    setFailed(false);
    const result = await save({ kind: "notice", id, all });
    if (!result.ok) {
      setFailed(true);
      return;
    }
    await client.invalidateQueries({
      queryKey: ["batch", scope.actorId, scope.guildId, "notices"],
    });
  }
  const latest = mail.items[0];
  function list(items: Inbox["items"]) {
    return (
      <>
        <div className="flex items-center justify-between gap-1 px-3 py-2 text-xs">
          <span>{t("noticeUnread", { count: mail.unread })}</span>
          {latest && (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending || !mail.unread}
              onClick={() => void mark(latest.id, true)}
            >
              {t("noticeAll")}
            </Button>
          )}
        </div>
        {failed && (
          <p role="alert" className="px-3 text-sm text-destructive">
            {t("noticeFailure")}
          </p>
        )}
        <ul className="divide-y divide-border border-y border-border">
          {items.map((n) => (
            <li key={n.id} className="flex items-center gap-1 p-2">
              <Button
                variant="ghost"
                onClick={() => {
                  setOpen(false);
                  setHistory(false);
                  select(n.code === "logAccess" ? "logs" : n.section);
                }}
                className="h-auto min-w-0 flex-1 items-start justify-start px-1 py-2 text-left whitespace-normal"
              >
                <span
                  className={
                    "mt-1.5 size-1.5 shrink-0 rounded-full " +
                    (n.read ? "bg-transparent" : "bg-red-500")
                  }
                />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className={n.read ? "font-normal" : "font-semibold"}>{t(n.code)}</span>
                  <span className="text-xs text-muted-foreground">
                    {t(n.section)} ·{" "}
                    <time dateTime={n.createdAt}>
                      {new Date(n.createdAt).toLocaleString(locale)}
                    </time>
                    {n.resolved ? " · " + t("noticeSolved") : ""}
                  </span>
                </span>
                <ArrowRightUpLineDuotone className="ml-auto" />
              </Button>
              {!n.read && (
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={t("noticeRead") + " · " + t(n.code)}
                  disabled={pending}
                  onClick={() => void mark(n.id)}
                >
                  <CheckLineDuotone />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!items.length && <p className="p-4 text-sm text-muted-foreground">{t("noticeEmpty")}</p>}
      </>
    );
  }
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            ref={origin}
            size="icon-sm"
            variant="ghost"
            aria-label={t("noticeCenter") + " · " + t("noticeUnread", { count: mail.unread })}
            className="relative size-7 rounded-md border-[1px] border-transparent bg-clip-padding data-[state=open]:bg-muted"
          >
            <BellLineDuotone />
            {mail.unread > 0 && (
              <span className="absolute top-0.5 end-0.5 size-1.5 rounded-full bg-red-600 dark:bg-red-400" />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={t("noticeCenter")}
          align="end"
          onCloseAutoFocus={(e) => {
            if (history) e.preventDefault();
          }}
          className="rounded-xl max-h-[80dvh] w-80 max-w-[calc(100vw-1rem)] gap-0 overflow-y-auto border-border p-0"
        >
          <h2 className="px-3 pt-3 text-sm font-semibold">{t("noticeCenter")}</h2>
          <p className="truncate px-3 text-xs text-muted-foreground">{server}</p>
          {list(mail.items.slice(0, 4))}
          <Button
            variant="ghost"
            className="m-1"
            onClick={() => {
              setOpen(false);
              setHistory(true);
            }}
          >
            {t("noticeList")}
          </Button>
        </PopoverContent>
      </Popover>
      <Sheet open={history} onOpenChange={setHistory}>
        <SheetContent
          className="w-full overflow-auto border-border pb-4 sm:max-w-md"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            origin.current?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>{t("noticeList")}</SheetTitle>
            <SheetDescription>{server}</SheetDescription>
          </SheetHeader>
          <Batches source="notices" scope={scope}>
            {(snapshot) => list(snapshot.admin?.inbox?.items ?? [])}
          </Batches>
        </SheetContent>
      </Sheet>
    </>
  );
}
