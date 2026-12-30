"use client";
import { BrandIcon } from "./brand";
import { Button } from "./ui/button";
import { Progress } from "./ui/progress";
import { useTranslations, useLocale } from "next-intl";
import { Card } from "./ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import Link from "next/link";
import { ArrowRightUpLineDuotone } from "@icons-d2/react/icons/arrow-right-up-line-duotone";
import { HandHeartLineDuotone } from "@icons-d2/react/icons/hand-heart-line-duotone";
import { ShieldCheckLineDuotone } from "@icons-d2/react/icons/shield-check-line-duotone";
import { SoundwaveLineDuotone } from "@icons-d2/react/icons/soundwave-line-duotone";
import { StarsLineDuotone } from "@icons-d2/react/icons/stars-line-duotone";
import { TagLineDuotone } from "@icons-d2/react/icons/tag-line-duotone";
import { VolumeLoudLineDuotone } from "@icons-d2/react/icons/volume-loud-line-duotone";
const tabs = {
  xp: StarsLineDuotone,
  welcome: HandHeartLineDuotone,
  moderation: ShieldCheckLineDuotone,
  roles: TagLineDuotone,
  voice: SoundwaveLineDuotone,
};
export function Showcase() {
  const t = useTranslations(),
    locale = useLocale();
  const keys = Object.keys(tabs) as (keyof typeof tabs)[];
  return (
    <section className="mx-auto w-11/12 max-w-295 pt-12 pb-12 nav:pb-24" id="features">
      <h2 className="text-center text-[clamp(2rem,3.25vw,3.25rem)] leading-tight font-semibold tracking-tight">
        {t("featureTitle")}
      </h2>
      <Tabs defaultValue="xp">
        <TabsList
          aria-label={t("featureTitle")}
          className="mx-auto my-6 h-auto w-full flex-wrap justify-center gap-2 bg-transparent nav:my-9 nav:gap-3"
        >
          {keys.map((key) => {
            const Icon = tabs[key];
            return (
              <TabsTrigger
                key={key}
                value={key}
                className="h-10 flex-none cursor-pointer gap-2 rounded-full border-border px-3 nav:h-12 nav:px-5 nav:text-base dark:data-[state=active]:border-violet-400/50 dark:data-[state=active]:bg-accent dark:data-[state=active]:text-primary"
              >
                <Icon size={20} />
                {t(key)}
              </TabsTrigger>
            );
          })}
        </TabsList>
        {keys.map((active) => (
          <TabsContent
            key={active}
            value={active}
            className="grid items-center gap-6 rounded-3xl border border-border bg-linear-to-br from-card to-background p-6 data-[state=inactive]:hidden motion-safe:animate-in motion-safe:fade-in sm:p-8 nav:grid-cols-2 nav:gap-[6%] lg:p-12"
          >
            <div>
              <h3 className="text-4xl font-semibold tracking-tight">{t(active)}</h3>
              <p className="my-4 text-lg text-muted-foreground">{t(active + "Text")}</p>
              <Button variant="link" className="px-0! text-base" asChild>
                <Link href={"/" + locale + "/guides#" + active}>
                  {t("guides")} <ArrowRightUpLineDuotone size={16} />
                </Link>
              </Button>
            </div>
            <div className="grid min-h-48 place-items-center rounded-2xl bg-[url('/vale.webp')] bg-cover bg-position-[center_78%] nav:min-h-63">
              <Card className="w-9/10 gap-2 border-white/20 bg-background/80 p-5 backdrop-blur-lg sm:w-4/5 sm:p-6">
                {active === "xp" ? (
                  <>
                    <div className="flex items-center justify-between gap-2 [&_span]:text-primary">
                      <b>✦ {t("nickname")}</b>
                      <span>
                        {t("level")} {12}
                      </span>
                    </div>
                    <Progress className="mt-2" aria-label={t("unit")} value={480 / 7} />
                    <small>
                      {(4980).toLocaleString(locale)} / {(5200).toLocaleString(locale)} {t("unit")}
                    </small>
                  </>
                ) : active === "welcome" ? (
                  <>
                    <b className="flex items-center gap-2">
                      <BrandIcon />
                      {t("branding")}
                    </b>
                    <p>{t("greet")}</p>
                  </>
                ) : active === "roles" ? (
                  <>
                    <b>{t("choose")}</b>
                    <p>{t("interest")}</p>
                  </>
                ) : active === "voice" ? (
                  <div className="flex items-center justify-between gap-2 [&_span]:text-primary">
                    <VolumeLoudLineDuotone />
                    {t("room")}
                    <span>
                      {3} / {5}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 [&_span]:text-primary">
                    {t("spam")}
                    <span>{t("simulate")}</span>
                  </div>
                )}
              </Card>
            </div>
          </TabsContent>
        ))}{" "}
      </Tabs>
    </section>
  );
}
