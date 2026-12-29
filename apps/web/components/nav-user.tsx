"use client";
import {
  BookOpen,
  ChevronRight,
  CircleQuestionMark,
  LayoutGrid,
  Moon,
  UserRound,
  Languages,
  IdCard,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { LanguageOptions } from "./language-menu";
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
      <AvatarFallback>{user.name.trim().slice(0, 2).toUpperCase() || <UserRound />}</AvatarFallback>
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
    const Icon = [UserRound, IdCard, Languages][i]!;
    return (
      <DropdownMenuItem key={key} onSelect={() => onSelect(key)}>
        <Icon />
        {t(key === "language" ? "botLanguage" : key)}
      </DropdownMenuItem>
    );
  });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className={cn(avatarSquircle, "max-md:size-12")}
          aria-label={t("accountMenu")}
        >
          <Picture user={user} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 rounded-xl border-border [&_[role=menuitem]]:min-h-8 max-md:[&_[role=menuitem]]:min-h-12 [&_[role=menuitem]]:py-1"
      >
        <DropdownMenuLabel className="flex items-center gap-3 py-2">
          <Picture user={user} large />
          <span className="truncate">
            {user.name}
            <span className="block text-xs font-normal text-muted-foreground">Discord</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {isMobile && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="gap-2 min-h-12">
              <Languages />
              {t("siteLanguage")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <LanguageOptions />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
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
                  <UserRound className="size-4 text-muted-foreground" />
                  {t("openAccount")}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-60 border-border">
                  {options}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuItem onSelect={() => onSelect("overview")}>
              <LayoutGrid />
              {t("overview")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem asChild>
          <Link href={"/" + locale}>
            <ChevronRight />
            {t("backSite")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={"/" + locale + "/commands"}>
            <CircleQuestionMark />
            {t("commands")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={"/" + locale + "/guides"}>
            <BookOpen />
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
          <Moon />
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
