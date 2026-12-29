"use client";
import { Globe2, ChevronDown } from "lucide-react";
import { Button } from "./ui/button";
import { languages } from "../lib/locales";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "./ui/dropdown-menu";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";

export function LanguageMenu({ compact = false }: { compact?: boolean } = {}) {
  const locale = useLocale(),
    t = useTranslations(),
    path = usePathname();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={compact ? "size-8 p-0 md:size-7" : "max-sm:gap-1 max-sm:px-1 max-sm:text-xs"}
          aria-label={locale.slice(0, 2).toUpperCase() + " · " + t("language")}
        >
          <Globe2 size={18} />
          {!compact && (
            <>
              {locale.slice(0, 2).toUpperCase()}
              <ChevronDown className="max-sm:hidden" size={14} />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-40 p-1.5" align="end">
        <DropdownMenuRadioGroup
          value={locale}
          onValueChange={(key) =>
            window.location.assign(
              path.replace("/" + locale, "/" + key) + window.location.search + window.location.hash,
            )
          }
        >
          {Object.entries(languages).map(([key, name]) => (
            <DropdownMenuRadioItem className="py-2" key={key} value={key}>
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
