"use client";
import { Button } from "./ui/button";
import { Progress } from "./ui/progress";
import { useTranslations, useLocale } from "next-intl";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, AudioLines, ShieldCheck, Hand, Tags, Sparkles, Volume2 } from "lucide-react";
const tabs = {
  xp: Sparkles,
  welcome: Hand,
  moderation: ShieldCheck,
  roles: Tags,
  voice: AudioLines,
};
export function Showcase() {
  const t = useTranslations(),
    locale = useLocale();
  const [active, set] = useState<keyof typeof tabs>("xp");
  return (
    <section className="wrap features" id="features">
      <h2>{t("featureTitle")}</h2>
      <div className="tabs">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => {
          const Icon = tabs[key];
          return (
            <Button
              variant="ghost"
              key={key}
              aria-pressed={key === active}
              onClick={() => set(key)}
            >
              <Icon size={19} />
              {t(key)}
            </Button>
          );
        })}
      </div>
      <article className="feature" key={active}>
        <div>
          <h3>{t(active)}</h3>
          <p>{t(active + "Text")}</p>
          <Link href={"/" + locale + "/guides#" + active}>
            {t("guides")} <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="preview">
          <div className="sample">
            {active === "xp" ? (
              <>
                <div className="row">
                  <b>✦ {t("nickname")}</b>
                  <span>
                    {t("level")} {12}
                  </span>
                </div>
                <Progress aria-label={t("unit")} value={480 / 7} />
                <small>
                  {(4980).toLocaleString(locale)} / {(5200).toLocaleString(locale)} {t("unit")}
                </small>
              </>
            ) : active === "welcome" ? (
              <>
                <b>✦ {t("branding")}</b>
                <p>{t("greet")}</p>
              </>
            ) : active === "roles" ? (
              <>
                <b>{t("choose")}</b>
                <p>{t("interest")}</p>
              </>
            ) : active === "voice" ? (
              <div className="row">
                <Volume2 />
                {t("room")}
                <span>
                  {3} / {5}
                </span>
              </div>
            ) : (
              <div className="row">
                {t("spam")}
                <span>{t("simulate")}</span>
              </div>
            )}
          </div>
        </div>
      </article>
    </section>
  );
}
