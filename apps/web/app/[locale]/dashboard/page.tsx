import { identity, listGuilds } from "../../../lib/session";
import { language, translate, type Params } from "../../../lib/locales";
import { Login } from "../../../components/navigation";
import { Dashboard } from "../../../components/dashboard";
export const dynamic = "force-dynamic";
export default async function Page({
  params,
  searchParams,
}: Params & { searchParams: Promise<{ error?: string }> }) {
  const t = translate(language((await params).locale));
  const user = await identity().catch(() => undefined);
  const servers = user ? await listGuilds(user).catch(() => null) : null;
  const error = user === undefined || !!(await searchParams).error || (!!user && !servers);
  if (user && servers) return <Dashboard guilds={servers} />;
  return (
    <main className="wrap article">
      <h1>{t("panel")}</h1>
      <p>{error ? t("network") : t("signIn")}</p>
      <Login logout={!!user} />
    </main>
  );
}
