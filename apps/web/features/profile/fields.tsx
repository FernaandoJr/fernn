import { options, useControls, type Props } from "../settings/controls";
import { Button } from "@/components/ui/button";
import { languages } from "@/lib/locales";
import { themes } from "@fernn/contract";
import { Player } from "@/components/player";
export function ProfileFields({
  kind,
  edit,
  data,
  picture,
  upload,
}: Props & { picture: string | undefined; upload: React.ReactNode } & {
  kind: "language" | "card";
}) {
  const { t, form, field, value, select } = useControls<"language" | "card">(edit);
  if (kind === "language")
    return select(
      "locale",
      options(Object.keys(languages), (key) => languages[key as keyof typeof languages]),
      true,
      "language",
    );
  if (kind === "card")
    return (
      <>
        <Player
          player={data.player}
          card={{
            theme: themes.find((theme) => theme === form.theme) ?? "auto",
            accent: value("accent") || null,
            image: picture,
          }}
        />
        {select(
          "theme",
          options(themes, (key) => t("theme" + key.charAt(0).toUpperCase() + key.slice(1))),
        )}
        {field("accent", "accent", "color")}
        <Button
          variant="ghost"
          type="button"
          className="self-start text-primary"
          onClick={() => edit("accent", null)}
        >
          {t("auto")}
        </Button>
        {upload}
      </>
    );
}
