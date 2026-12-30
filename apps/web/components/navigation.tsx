"use client";
import { BrandIcon } from "./brand";
import { LanguageMenu } from "./language-menu";
import {
  NavigationMenu,
  NavigationMenuList,
  NavigationMenuLink,
  NavigationMenuItem,
} from "./ui/navigation-menu";
import { Button } from "./ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "./ui/sheet";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowRightUpLineDuotone } from "@icons-d2/react/icons/arrow-right-up-line-duotone";
import { HamburgerMenuLineDuotone } from "@icons-d2/react/icons/hamburger-menu-line-duotone";
export function Navigation() {
  const t = useTranslations(),
    locale = useLocale();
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
          <BrandIcon className="size-10 nav:size-12" />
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
          <LanguageMenu />
          <Button
            className="rounded-xl border border-white/15 nav:h-10 nav:px-4"
            variant="secondary"
            asChild
          >
            <Link href={"/" + locale + "/dashboard"}>
              {t("login")}
              <ArrowRightUpLineDuotone size={16} />
            </Link>
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button className="nav:hidden" variant="ghost" size="icon" aria-label={t("menu")}>
                <HamburgerMenuLineDuotone />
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
