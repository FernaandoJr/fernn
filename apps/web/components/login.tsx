"use client";
import { LogoutLineDuotone } from "@icons-d2/react/icons/logout-line-duotone";
import { useTranslations } from "next-intl";
import { useDiscordLogin, useLogout } from "@/features/auth/use-auth";
import { Discord } from "./discord";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { DropdownMenuItem } from "./ui/dropdown-menu";
export function Login({ logout = false, menu = false }: { logout?: boolean; menu?: boolean }) {
  return logout ? <Logout menu={menu} /> : <SignIn />;
}
function Logout({ menu }: { menu: boolean }) {
  const action = useLogout();
  return <AuthButton logout menu={menu} action={action} />;
}
function SignIn() {
  const action = useDiscordLogin();
  return <AuthButton action={action} />;
}
function AuthButton({
  logout = false,
  menu = false,
  action,
}: {
  logout?: boolean;
  menu?: boolean;
  action: ReturnType<typeof useDiscordLogin>;
}) {
  const t = useTranslations();
  const { mutate: enter, isPending, isError } = action;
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
          <LogoutLineDuotone />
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
          {logout ? <LogoutLineDuotone /> : <Discord />}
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
