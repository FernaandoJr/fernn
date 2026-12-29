"use client";
import { useLocale, useTranslations } from "next-intl";
import type { Snapshot, Settings } from "@fernn/contract";
import { Card } from "./ui/card";
import { Progress } from "./ui/progress";
import type { CSSProperties } from "react";
export const cardPalette = {
  auto: ["#241039", "#c4a0ff"],
  moon: ["#281760", "#d4afff"],
  lagoon: ["#064d52", "#7ff7cd"],
  azure: ["#083861", "#76caff"],
  sakura: ["#682a55", "#ffbde0"],
  ember: ["#853b24", "#ffac7a"],
  gold: ["#705120", "#ffd17f"],
  minimal: ["#16161e", "#f1edf7"],
} as const;
export function Player({
  player,
  card,
}: {
  player: Snapshot["player"];
  card: Pick<Settings["card"], "theme" | "accent" | "image">;
}) {
  const t = useTranslations(),
    nf = new Intl.NumberFormat(useLocale());
  const [shade, accent] = cardPalette[card.theme];
  const picture = card.image
    ? 'url("' + card.image + '")'
    : card.theme === "minimal"
      ? "none"
      : 'url("/vale.webp")';
  const style: CSSProperties & { "--bar": string } = {
    "--bar": card.accent ?? accent,
    backgroundImage: "linear-gradient(90deg,#0b0719ed," + shade + "94)," + picture,
  };
  return (
    <Card
      className="min-w-0 gap-2 text-white bg-cover bg-center p-5 wrap-anywhere board:p-9"
      style={style}
    >
      <h3 className="text-3xl font-semibold tracking-tight">{player.name}</h3>
      <p>
        {t("level")} {player.level} · {nf.format(player.total)} / {nf.format(player.next)}{" "}
        {t("unit")}
      </p>
      <Progress
        className="mt-2 w-3/5 [&_[data-slot=progress-indicator]]:bg-(--bar)"
        aria-label={t("unit")}
        value={(100 * (player.total - player.base)) / (player.next - player.base)}
      />
    </Card>
  );
}
