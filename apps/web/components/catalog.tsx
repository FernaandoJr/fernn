"use client";
import { Input } from "./ui/input";
import { Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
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
          <b>{name}</b> {cmd.description[locale]}
        </>
      );
    return cmd.children.length ? (
      <details key={name}>
        <summary>{label}</summary>
        {cmd.children.map((child) => item(child, name + " "))}
      </details>
    ) : (
      <p key={name}>{label}</p>
    );
  }
  return (
    <>
      <label className="search">
        <Search size={18} />
        <Input
          className="border-0 shadow-none"
          aria-label={t("search")}
          placeholder={t("search")}
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        {list.length}
      </label>
      <div className="catalog">{list.length ? list.map((cmd) => item(cmd, "/")) : t("empty")}</div>
    </>
  );
}
