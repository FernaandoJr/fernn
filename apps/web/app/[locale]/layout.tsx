import "../style.css";
import Link from "next/link";
import { NextIntlClientProvider } from "../../components/navigation";
import { Navigation } from "../../components/navigation";
import { language, messages, translate, languages, type Params } from "../../lib/locales";
export function generateStaticParams() {
  return Object.keys(languages).map((locale) => ({ locale }));
}
export async function generateMetadata({ params }: Params) {
  const t = translate(language((await params).locale));
  return { title: "Fernn • " + t("heroTop") + " " + t("heroEnd"), description: t("description") };
}
export default async function Layout({ children, params }: Params & { children: React.ReactNode }) {
  const locale = language((await params).locale);
  const t = translate(locale);
  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
          <Navigation />
          {children}
          <footer className="wrap">
            <strong>✦ Fernn</strong>
            {(["privacy", "status", "guides", "commands"] as const).map((key) => (
              <Link href={"/" + locale + "/" + key} key={key}>
                {t(key)}
              </Link>
            ))}
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
