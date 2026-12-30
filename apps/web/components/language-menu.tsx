"use client";
import { AltArrowDownLineDuotone } from "@icons-d2/react/icons/alt-arrow-down-line-duotone";
import { GlobalLineDuotone } from "@icons-d2/react/icons/global-line-duotone";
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
          className={compact ? "size-7 p-0" : "max-sm:gap-1 max-sm:px-1 max-sm:text-xs"}
          aria-label={locale.slice(0, 2).toUpperCase() + " · " + t("language")}
        >
          <GlobalLineDuotone size={16} />
          {!compact && (
            <>
              {locale.slice(0, 2).toUpperCase()}
              <AltArrowDownLineDuotone className="max-sm:hidden" size={16} />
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
