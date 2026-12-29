import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Discord } from "../../components/navigation";
import { Showcase } from "../../components/showcase";
import { language, translate, type Params } from "../../lib/locales";
import { invite } from "../../lib/invite";
export default async function Home({ params }: Params) {
  const locale = language((await params).locale),
    t = translate(locale);
  return (
    <main>
      <section className="hero">
        <div className="scene" />
        <div className="wrap heroBody">
          <h1>
            {t("heroTop")}
            <br />
            <em>{t("heroEnd")}</em>
          </h1>
          <p>{t("description")}</p>
          <div className="ctas">
            <Button className="btn primary" asChild>
              <a href={invite}>
                <Discord />
                {t("invite")}
              </a>
            </Button>
            <Button variant="outline" className="btn glass" asChild>
              <Link href={"/" + locale + "/demo"}>
                {t("seePanel")}
                <ArrowRight size={19} />
              </Link>
            </Button>
          </div>
        </div>
      </section>
      <Showcase />
    </main>
  );
}
