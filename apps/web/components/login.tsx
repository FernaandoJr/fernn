"use client";
import { LogOut } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Discord } from "./discord";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { DropdownMenuItem } from "./ui/dropdown-menu";
export function Login({ logout = false, menu = false }: { logout?: boolean; menu?: boolean }) {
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
      {menu ? (
        <DropdownMenuItem
          disabled={state === "busy"}
          onSelect={(e) => {
            e.preventDefault();
            void enter();
          }}
        >
          <LogOut />
          {t("logout")}
        </DropdownMenuItem>
      ) : (
        <Button
          size="lg"
          className="h-12 w-full text-base"
          disabled={state === "busy"}
          onClick={() => {
            void enter();
          }}
        >
          {logout ? <LogOut /> : <Discord />}
          {logout ? t("logout") : t("discordLogin")}
        </Button>
      )}
      {state === "error" && (
        <Alert variant="destructive">
          <AlertDescription>{t("network")}</AlertDescription>
        </Alert>
      )}
    </>
  );
}
