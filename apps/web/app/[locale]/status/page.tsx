import { health } from "../../../lib/health";
import { language, translate, type Params } from "../../../lib/locales";
export const dynamic = "force-dynamic";
export default async function Page({ params }: Params) {
  const state = await health(),
    t = translate(language((await params).locale));
  return (
    <main className="wrap article">
      <h1>{t("status")}</h1>
      {(["site", "database", "bot"] as const).map((k) => (
        <p key={k}>
          {t(k)} · {t(k === "site" || state[k] ? "online" : "offline")}
        </p>
      ))}
    </main>
  );
}
