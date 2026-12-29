"use client";
import { Alert, AlertDescription } from "./ui/alert";
import {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuLink,
  NavigationMenuItem,
} from "./ui/navigation-menu";
import { Button } from "./ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "./ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "./ui/dropdown-menu";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { Globe2, Menu, ChevronDown, ArrowUpRight } from "lucide-react";
import { languages } from "../lib/locales";
export function Discord() {
  return (
    <svg width="21" height="18" viewBox="0 0 24 20" fill="currentColor" aria-hidden>
      <path d="M20.3 2.2A19 19 0 0 0 15.5.7l-.6 1.2a18 18 0 0 0-5.8 0L8.5.7a19 19 0 0 0-4.8 1.5C.7 6.6-.1 11 .2 15.3a19 19 0 0 0 6 3l1.2-2a11 11 0 0 1-1.9-.9l.5-.4a14 14 0 0 0 12 0l.5.4-1.9.9 1.2 2a19 19 0 0 0 6-3c.5-5.1-.9-9.5-3.5-13.1ZM8 13c-1.2 0-2.1-1.1-2.1-2.5S6.8 8 8 8s2.2 1.1 2.1 2.5S9.2 13 8 13Zm8 0c-1.2 0-2.1-1.1-2.1-2.5S14.8 8 16 8s2.2 1.1 2.1 2.5S17.2 13 16 13Z" />
    </svg>
  );
}
export function Login({ logout = false }: { logout?: boolean }) {
  const t = useTranslations(),
    locale = useLocale();
  const [state, set] = useState("idle");
  async function enter() {
    set("busy");
    try {
      const response = await fetch(logout ? "/api/auth/sign-out" : "/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          logout
            ? {}
            : {
                provider: "discord",
                callbackURL: "/" + locale + "/dashboard",
                errorCallbackURL: "/" + locale + "/dashboard?error=login",
              },
        ),
      });
      if (response.ok) {
        if (logout) {
          window.location.assign("/" + locale);
          return;
        }
        const { url } = (await response.json()) as { url?: unknown };
        if (typeof url === "string" && new URL(url).origin === "https://discord.com") {
          window.location.assign(url);
          return;
        }
      }
    } catch {}
    set("error");
  }
  return (
    <>
      <Button
        variant="secondary"
        className="rounded-xl border border-white/15 nav:h-10 nav:px-4"
        disabled={state === "busy"}
        onClick={() => {
          void enter();
        }}
      >
        {logout ? t("logout") : t("login")}
        <ArrowUpRight size={17} />
      </Button>
      {state === "error" && (
        <Alert variant="destructive">
          <AlertDescription>{t("network")}</AlertDescription>
        </Alert>
      )}
    </>
  );
}
export function Navigation() {
  const t = useTranslations(),
    locale = useLocale(),
    path = usePathname();
  const links = (["features", "commands", "guides", "changes"] as const).map((key) => (
    <Link key={key} href={"/" + locale + "/" + (key === "features" ? "#features" : key)}>
      {t(key)}
    </Link>
  ));
  return (
    <header className="relative z-10 border-b border-white/5 bg-background">
      <div className="mx-auto flex h-16 w-11/12 max-w-295 items-center justify-between nav:h-20">
        <Link
          className="flex items-center gap-1.5 text-2xl font-bold tracking-tight nav:gap-2.5 nav:text-3xl"
          href={"/" + locale}
        >
          <span className="size-8 bg-[url('/fox.svg')] bg-contain bg-center bg-no-repeat nav:size-9" />
          {t("branding")}
        </Link>
        <NavigationMenu className="hidden nav:flex" viewport={false}>
          <NavigationMenuList className="gap-1 lg:gap-5">
            {links.map((link) => (
              <NavigationMenuItem key={link.key}>
                <NavigationMenuLink asChild className="font-medium lg:text-[0.9375rem]">
                  {link}
                </NavigationMenuLink>
              </NavigationMenuItem>
            ))}
          </NavigationMenuList>
        </NavigationMenu>
        <div className="flex items-center gap-1 sm:gap-3 lg:gap-6">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="max-sm:gap-1 max-sm:px-1 max-sm:text-xs"
                aria-label={locale.slice(0, 2).toUpperCase() + " · " + t("language")}
              >
                <Globe2 size={18} />
                {locale.slice(0, 2).toUpperCase()}
                <ChevronDown className="max-sm:hidden" size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-40 p-1.5" align="end">
              <DropdownMenuRadioGroup
                value={locale}
                onValueChange={(key) =>
                  window.location.assign(
                    path.replace("/" + locale, "/" + key) + window.location.hash,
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
          <Button
            className="rounded-xl border border-white/15 nav:h-10 nav:px-4"
            variant="secondary"
            asChild
          >
            {path.endsWith("/dashboard") ? (
              <Link href={"/" + locale + "/demo"}>{t("demo")}</Link>
            ) : (
              <Link href={"/" + locale + "/dashboard"}>
                {t("login")}
                <ArrowUpRight size={17} />
              </Link>
            )}
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button className="nav:hidden" variant="ghost" size="icon" aria-label={t("menu")}>
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent
              className="border-border p-7 [&_a]:py-2 [&_a]:text-muted-foreground [&_a:hover]:text-primary"
              closeLabel={t("close")}
              aria-describedby={undefined}
            >
              <SheetTitle>{t("menu")}</SheetTitle>
              {links.map((link) => (
                <SheetClose key={link.key} asChild>
                  {link}
                </SheetClose>
              ))}
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
export { NextIntlClientProvider } from "next-intl";
