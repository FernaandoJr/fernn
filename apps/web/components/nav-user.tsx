"use client";
import { AltArrowRightLineDuotone } from "@icons-d2/react/icons/alt-arrow-right-line-duotone";
import { BookLineDuotone } from "@icons-d2/react/icons/book-line-duotone";
import { Grid2x2LineDuotone } from "@icons-d2/react/icons/grid-2x2-line-duotone";
import { MoonLineDuotone } from "@icons-d2/react/icons/moon-line-duotone";
import { QuestionCircleLineDuotone } from "@icons-d2/react/icons/question-circle-line-duotone";
import { TranslationLineDuotone } from "@icons-d2/react/icons/translation-line-duotone";
import { UserIdLineDuotone } from "@icons-d2/react/icons/user-id-line-duotone";
import { UserRoundedLineDuotone } from "@icons-d2/react/icons/user-rounded-line-duotone";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { Login } from "./login";
import { Avatar, AvatarFallback, AvatarImage, avatarSquircle } from "./ui/avatar";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "./ui/dropdown-menu";
import { Switch } from "./ui/switch";
import { useSidebar } from "./ui/sidebar";
import { usePanelTheme } from "@/features/dashboard/theme";
import type { Section } from "@/features/dashboard/sections";

export type Account = { id: string; name: string; avatar: string | null };
function Picture({ user, large = false }: { user: Account; large?: boolean }) {
  return (
    <Avatar
      aria-hidden
      className={cn(avatarSquircle, large ? "size-9" : "ring-1 ring-inset ring-border")}
    >
      <AvatarImage src={user.avatar ?? undefined} alt="" />
      <AvatarFallback>
        {user.name.trim().slice(0, 2).toUpperCase() || <UserRoundedLineDuotone />}
      </AvatarFallback>
    </Avatar>
  );
}
export function NavUser({
  user,
  onSelect,
  available,
}: {
  user: Account;
  onSelect: (s: Section) => void;
  available: boolean;
}) {
  const { isMobile } = useSidebar(),
    t = useTranslations(),
    locale = useLocale(),
    { night, toggle } = usePanelTheme();
  const options = (["profile", "card", "language"] as const).map((key, i) => {
    const Icon = [UserRoundedLineDuotone, UserIdLineDuotone, TranslationLineDuotone][i]!;
    return (
      <DropdownMenuItem key={key} onSelect={() => onSelect(key)}>
        <Icon />
        {t(key)}
      </DropdownMenuItem>
    );
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={avatarSquircle}
          aria-label={t("accountMenu")}
        >
          <Picture user={user} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 rounded-xl border-border [&_[role=menuitem]]:min-h-7 [&_[role=menuitem]]:py-1"
      >
        <DropdownMenuLabel className="flex items-center gap-3 py-2">
          <Picture user={user} large />
          <span className="truncate">
            {user.name}
            <span className="block text-xs font-normal text-muted-foreground">Discord</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {available && (
          <>
            {isMobile ? (
              <>
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  {t("openAccount")}
                </DropdownMenuLabel>
                {options}
              </>
            ) : (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="gap-2 py-1">
                  <UserRoundedLineDuotone className="size-4 text-muted-foreground" />
                  {t("openAccount")}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-60 border-border">
                  {options}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuItem onSelect={() => onSelect("overview")}>
              <Grid2x2LineDuotone />
              {t("overview")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem asChild>
          <Link href={"/" + locale}>
            <AltArrowRightLineDuotone />
            {t("backSite")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={"/" + locale + "/commands"}>
            <QuestionCircleLineDuotone />
            {t("commands")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={"/" + locale + "/guides"}>
            <BookLineDuotone />
            {t("guides")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            toggle();
          }}
          role="menuitemcheckbox"
          aria-checked={night}
          aria-label={t("nightMode")}
        >
          <MoonLineDuotone />
          {t("nightMode")}
          <Switch
            checked={night}
            disabled
            tabIndex={-1}
            aria-hidden
            className="ml-auto pointer-events-none disabled:opacity-100"
          />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <Login logout menu />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
