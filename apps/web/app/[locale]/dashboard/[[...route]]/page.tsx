import { period } from "@/features/dashboard/period";
import { notFound, redirect } from "next/navigation";
import { snowflake } from "@fernn/contract";
import { isSection } from "@/features/dashboard/sections";
import { cookies } from "next/headers";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { identity, listGuilds } from "@/lib/session";
import { language, translate } from "@/lib/locales";
import { Login } from "@/components/login";
import { Dashboard } from "@/components/dashboard";
import { BrandIcon } from "@/components/brand";
import { LanguageMenu } from "@/components/language-menu";
export const dynamic = "force-dynamic";
type RouteParams = Promise<{ locale: string; route?: string[] }>;
export async function generateMetadata({ params }: { params: RouteParams }) {
  const { locale, route } = await params;
  const t = translate(language(locale));
  const section = route?.[1];
  const title = section && isSection(section) ? t(section) : t("panel");
  return { title: title + " · " + t("branding"), robots: { index: false, follow: false } };
}
export default async function Page({
  params,
  searchParams,
}: {
  params: RouteParams;
  searchParams: Promise<{ error?: string; range?: string | string[] }>;
}) {
  const { route } = await params;
  if (
    route &&
    (!snowflake.safeParse(route[0]).success ||
      route.length > 2 ||
      (route[1] && !isSection(route[1])))
  )
    notFound();
  const locale = language((await params).locale),
    t = translate(locale);
  const paramsQuery = await searchParams;
  const filter = paramsQuery.range;
  if (filter !== undefined && !paramsQuery.error) {
    const validated = period(typeof filter === "string" ? filter : null);
    if (validated.key !== "custom" && filter !== validated.key)
      redirect("/" + [locale, "dashboard", ...(route ?? [])].join("/") + "?range=30d");
  }
  const user = await identity().catch(() => undefined);
  const servers = user ? await listGuilds(user).catch(() => null) : null;
  const error = user === undefined || !!paramsQuery.error || (!!user && !servers);
  const prefs = await cookies();
  if (user && servers && !route) {
    const [last, actor] = prefs.get("fernn_server")?.value.split(".") ?? [];
    if (last && actor === user.actor)
      servers.sort((a, b) => Number(b.id === last) - Number(a.id === last));
  }
  if (user && servers)
    return (
      <Dashboard
        guilds={servers}
        account={{ id: user.actor, name: user.name, avatar: user.avatar }}
        defaultOpen={
          prefs.has("sidebar_state") ? prefs.get("sidebar_state")?.value !== "false" : undefined
        }
        initialNight={prefs.get("fernn_theme")?.value === "dark"}
      />
    );
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-8 p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <Link
            href={"/" + locale}
            title={t("backSite")}
            className="flex items-center gap-2 text-xl font-bold tracking-tight"
          >
            <BrandIcon className="size-10" />
            {t("branding")}
          </Link>
          <LanguageMenu />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 pb-10">
          <div className="space-y-2">
            <h1 className="text-4xl font-semibold tracking-tight text-balance">
              {t("dashboardTitle")}
            </h1>
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{t("network")}</AlertDescription>
              </Alert>
            ) : (
              <p className="text-muted-foreground">{t("signIn")}</p>
            )}
          </div>
          <Login logout={!!user} />
          <div className="flex justify-center gap-5 text-sm text-muted-foreground">
            <Link className="hover:text-primary" href={"/" + locale}>
              {t("backSite")}
            </Link>
            <Link className="hover:text-primary" href={"/" + locale + "/privacy"}>
              {t("privacy")}
            </Link>
          </div>
        </div>
      </div>
      <div
        aria-hidden
        className="my-3 mr-3 hidden rounded-2xl bg-[url('/vale.webp')] bg-cover bg-position-[78%_center] lg:block"
      />
    </main>
  );
}
