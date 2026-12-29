import { options, useControls, type Props } from "../settings/controls";
import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
export function Greeting({
  kind,
  edit,
  data,
  picture,
  upload,
}: Props & { picture: string | undefined; upload: React.ReactNode } & {
  kind: "welcome" | "farewell";
}) {
  const { t, value, select, area, multiple } = useControls<"welcome" | "farewell">(edit);
  const channels = data.admin?.channels ?? [];
  return (
    <>
      {select("channel", channels, true)}
      {area("text")}
      <div className="flex flex-wrap gap-1.5 [&_button]:bg-muted [&_button]:text-primary">
        {["{user}", "{server}", "{memberCount}"].map((token) => (
          <Button
            variant="ghost"
            type="button"
            key={token}
            onClick={() => edit("text", value("text") + token)}
          >
            {token}
          </Button>
        ))}
      </div>
      {kind === "farewell" && multiple("reasons", options(["leave", "kick", "ban"], t))}
      {upload}
      <Card data-testid="greeting-preview" className="gap-2 bg-muted p-5">
        <CardDescription>{t("preview")}</CardDescription>
        <p>
          {value("text")
            .replaceAll("{user}", "@" + data.player.name)
            .replaceAll("{server}", data.server.name)
            .replaceAll("{memberCount}", String(data.server.members))}
        </p>
        {picture && (
          <img className="max-h-75 rounded-xl object-contain" alt={t("preview")} src={picture} />
        )}
      </Card>
    </>
  );
}
