import Link from "next/link";
import { BrandIcon } from "@/components/brand";
import { Navigation } from "@/components/navigation";
import { language, translate, type Params } from "@/lib/locales";

export default async function SiteLayout({
  children,
  params,
}: Params & { children: React.ReactNode }) {
  const locale = language((await params).locale);
  const t = translate(locale);
  return (
    <>
      {" "}
      <Navigation />
      {children}
      <footer className="mx-auto flex w-11/12 max-w-295 flex-wrap items-center gap-4 border-t border-border py-9 text-sm text-muted-foreground sm:gap-6">
        <strong className="mr-auto flex items-center gap-2 text-lg text-primary max-sm:w-full">
          <BrandIcon />
          {t("branding")}
        </strong>
        {(["privacy", "status", "guides", "commands"] as const).map((key) => (
          <Link className="hover:text-primary" href={"/" + locale + "/" + key} key={key}>
            {t(key)}
          </Link>
        ))}
      </footer>
    </>
  );
}
