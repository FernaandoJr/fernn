import "../style.css";
import localFont from "next/font/local";
import Link from "next/link";
import { NextIntlClientProvider } from "../../components/navigation";
import { Navigation } from "../../components/navigation";
import { language, messages, translate, languages, type Params } from "../../lib/locales";
const outfit = localFont({ src: "../../public/Outfit.ttf", weight: "100 900", display: "swap" });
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
    <html lang={locale} className="dark scheme-dark motion-safe:scroll-smooth">
      <body
        className={
          outfit.className +
          " bg-background text-foreground [&_button:enabled]:cursor-pointer motion-reduce:**:animate-none motion-reduce:**:transition-none"
        }
      >
        <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
          <Navigation />
          {children}
          <footer className="mx-auto flex w-11/12 max-w-295 flex-wrap items-center gap-4 border-t border-border py-9 text-sm text-muted-foreground sm:gap-6">
            <strong className="mr-auto text-lg text-primary max-sm:w-full">✦ Fernn</strong>
            {(["privacy", "status", "guides", "commands"] as const).map((key) => (
              <Link className="hover:text-primary" href={"/" + locale + "/" + key} key={key}>
                {t(key)}
              </Link>
            ))}
          </footer>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
