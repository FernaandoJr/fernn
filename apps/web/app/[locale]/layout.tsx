import "../style.css";
import localFont from "next/font/local";
import { brandIcon } from "../../components/brand";
import { NextIntlClientProvider } from "../../components/intl";
import { language, messages, translate, languages, type Params } from "../../lib/locales";
const outfit = localFont({ src: "../../public/Outfit.ttf", weight: "100 900", display: "swap" });
export function generateStaticParams() {
  return Object.keys(languages).map((locale) => ({ locale }));
}
export async function generateMetadata({ params }: Params) {
  const t = translate(language((await params).locale));
  return {
    icons: { icon: { url: brandIcon, type: "image/webp", sizes: "370x370" } },
    title: t("branding") + " • " + t("heroTop") + " " + t("heroEnd"),
    description: t("description"),
  };
}
export default async function Layout({ children, params }: Params & { children: React.ReactNode }) {
  const locale = language((await params).locale);
  return (
    <html lang={locale} className="dark scheme-dark motion-safe:scroll-smooth">
      <body
        className={
          outfit.className +
          " bg-background text-foreground [&_button:enabled]:cursor-pointer motion-reduce:**:animate-none motion-reduce:**:transition-none"
        }
      >
        <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
          {children}{" "}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
