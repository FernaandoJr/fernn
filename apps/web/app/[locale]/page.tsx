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
      <section className="relative isolate">
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[url('/vale.webp')] bg-cover bg-position-[78%_center] max-nav:h-[clamp(300px,71vw,420px)] nav:bg-position-[center_43%]"
        >
          <div className="absolute inset-0 bg-linear-to-t from-background to-transparent to-25% nav:to-20%" />
          <div className="absolute inset-0 hidden bg-linear-to-r from-background/80 to-transparent to-60% nav:block" />
        </div>
        <div className="mx-auto flex min-h-[clamp(555px,45vw,790px)] w-11/12 max-w-295 flex-col items-center justify-center pt-[clamp(260px,62vw,360px)] pb-8 text-center nav:items-start nav:pt-16 nav:pb-22 nav:text-left">
          <h1 className="text-[clamp(2.75rem,11.5vw,3.94rem)] leading-[1.06] font-[650] tracking-[-0.045em] nav:text-[clamp(3.375rem,6.1vw,5.875rem)]">
            {t("heroTop")}
            <br />
            <em className="bg-linear-to-r from-violet-300 to-purple-200 bg-clip-text text-transparent not-italic">
              {t("heroEnd")}
            </em>
          </h1>
          <p className="mt-6 mb-8 max-w-100 text-[clamp(1.125rem,1.5vw,1.375rem)] leading-relaxed text-pretty text-violet-100 lg:max-w-119">
            {t("description")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 max-sm:w-full nav:justify-start">
            <Button
              size="lg"
              className="h-13 rounded-xl bg-linear-to-br from-purple-200 to-violet-400 text-base font-semibold shadow-xl shadow-violet-400/10 hover:brightness-110 max-sm:w-full"
              asChild
            >
              <a href={invite}>
                <Discord />
                {t("invite")}
              </a>
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-13 rounded-xl border-white/20 text-base font-semibold backdrop-blur-md max-sm:w-full dark:bg-white/5"
              asChild
            >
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
