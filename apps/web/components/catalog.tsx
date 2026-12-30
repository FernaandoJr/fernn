"use client";
import { InputGroup, InputGroupInput, InputGroupAddon } from "./ui/input-group";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "./ui/collapsible";
import { Empty } from "./ui/empty";
import { Item, ItemGroup } from "./ui/item";
import { AltArrowDownLineDuotone } from "@icons-d2/react/icons/alt-arrow-down-line-duotone";
import { MagnifierLineDuotone } from "@icons-d2/react/icons/magnifier-line-duotone";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { Locale } from "../lib/locales";
type Command = {
  name: Record<Locale, string>;
  description: Record<Locale, string>;
  children: Command[];
};
export function Catalog({ commands }: { commands: Command[] }) {
  const locale = useLocale() as Locale,
    t = useTranslations();
  const [q, set] = useState("");
  useEffect(() => {
    const cmd = commands.find(
      (c) => encodeURIComponent(c.name[locale]) === window.location.hash.slice(1),
    );
    if (cmd) set("/" + cmd.name[locale]);
  }, [commands, locale]);
  const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  function matches(cmd: Command): boolean {
    return (
      normalize("/" + cmd.name[locale] + " " + cmd.description[locale]).includes(
        normalize(q.trim()),
      ) || cmd.children.some(matches)
    );
  }
  const list = commands.filter(matches);
  function item(cmd: Command, path: string): React.ReactNode {
    const name = path + cmd.name[locale],
      label = (
        <>
          <b className="mr-2 font-semibold text-primary">{name}</b> {cmd.description[locale]}
        </>
      );
    return cmd.children.length ? (
      <Collapsible role="listitem" key={name}>
        <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 py-4 text-left hover:text-foreground">
          <span>{label}</span>
          <AltArrowDownLineDuotone className="size-4 shrink-0 group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ItemGroup className="pl-5">
            {cmd.children.map((child) => item(child, name + " "))}
          </ItemGroup>
        </CollapsibleContent>
      </Collapsible>
    ) : (
      <Item role="listitem" key={name} className="block px-0 text-base text-muted-foreground">
        {label}
      </Item>
    );
  }
  return (
    <>
      <InputGroup className="mb-6 h-14 rounded-xl px-2">
        <InputGroupAddon>
          <MagnifierLineDuotone size={18} />
        </InputGroupAddon>
        <InputGroupInput
          aria-label={t("search")}
          placeholder={t("search")}
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <InputGroupAddon align="inline-end" aria-live="polite">
          {list.length}
        </InputGroupAddon>
      </InputGroup>
      {list.length ? (
        <ItemGroup className="divide-y divide-border">
          {list.map((cmd) => item(cmd, "/"))}
        </ItemGroup>
      ) : (
        <Empty>{t("empty")}</Empty>
      )}
    </>
  );
}
