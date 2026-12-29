import { ArticleLayout } from "@/components/article";
import { notFound } from "next/navigation";
import { Catalog } from "../../../components/catalog";
import commands from "../../../lib/commands.json";
import { language, translate } from "../../../lib/locales";
const pages = ["commands", "guides", "changes", "privacy"] as const;
export function generateStaticParams() {
  return pages.map((article) => ({ article }));
}
export default async function Article({
  params,
}: {
  params: Promise<{ locale: string; article: string }>;
}) {
  const { locale, article } = await params,
    t = translate(language(locale));
  const key = pages.find((p) => p === article);
  if (!key) notFound();
  return (
    <ArticleLayout title={t(key)}>
      {key === "commands" ? (
        <Catalog commands={commands} />
      ) : key === "guides" ? (
        (["start", "xp", "welcome", "moderation", "voice", "roles"] as const).map((id) => (
          <section key={id} id={id}>
            <h2 className="mt-10 mb-4 text-3xl font-semibold tracking-tight text-primary">
              {t(id)}
            </h2>
            <p>
              {t(
                (
                  {
                    start: "startText",
                    xp: "helpXp",
                    moderation: "helpModeration",
                    welcome: "helpWelcome",
                    voice: "helpVoice",
                    roles: "helpRoles",
                  } as const
                )[id],
              )}
            </p>
          </section>
        ))
      ) : (
        <p>{t(key === "changes" ? "release" : "privacyText")}</p>
      )}
    </ArticleLayout>
  );
}
