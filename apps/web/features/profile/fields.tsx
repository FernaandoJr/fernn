import { options, useControls, type Props } from "../settings/controls";
import dynamic from "next/dynamic";
import { languages } from "@/lib/locales";
import { themes } from "@fernn/contract";
import { cardPalette, Player } from "@/components/player";
const AccentField = dynamic(() => import("./accent-field"));
export function ProfileFields({
  kind,
  edit,
  data,
  picture,
  upload,
}: Props & { picture: string | undefined; upload: React.ReactNode } & {
  kind: "language" | "card";
}) {
  const { t, form, value, select } = useControls<"language" | "card">(edit);
  if (kind === "language")
    return select(
      "locale",
      options(Object.keys(languages), (key) => languages[key as keyof typeof languages]),
      true,
      "language",
    );
  const currentTheme = themes.find((theme) => theme === form.theme) ?? "auto";
  const accent = value("accent") || null;
  return (
    <>
      <Player
        player={data.player}
        card={{
          theme: currentTheme,
          accent,
          image: picture,
        }}
      />
      {select(
        "theme",
        options(themes, (key) => t("theme" + key.charAt(0).toUpperCase() + key.slice(1))),
      )}
      <AccentField
        value={accent}
        fallback={cardPalette[currentTheme][1]}
        onChange={(next) => edit("accent", next)}
      />
      {upload}
    </>
  );
}
