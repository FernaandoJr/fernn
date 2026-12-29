"use client";
import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuthAction } from "@/features/auth/use-auth";
import { Discord } from "./discord";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { DropdownMenuItem } from "./ui/dropdown-menu";
export function Login({ logout = false, menu = false }: { logout?: boolean; menu?: boolean }) {
  const t = useTranslations();
  const { mutate: enter, isPending, isError } = useAuthAction(logout);
  return (
    <>
      {menu ? (
        <DropdownMenuItem
          disabled={isPending}
          onSelect={(e) => {
            e.preventDefault();
            enter();
          }}
        >
          <LogOut />
          {t("logout")}
        </DropdownMenuItem>
      ) : (
        <Button
          size="lg"
          className="h-12 w-full text-base"
          disabled={isPending}
          onClick={() => {
            enter();
          }}
        >
          {logout ? <LogOut /> : <Discord />}
          {logout ? t("logout") : t("discordLogin")}
        </Button>
      )}
      {isError && (
        <Alert variant="destructive">
          <AlertDescription>{t("network")}</AlertDescription>
        </Alert>
      )}
    </>
  );
}
