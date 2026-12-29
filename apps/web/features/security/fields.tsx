import { options, useControls, type Props } from "../settings/controls";
import { groups, rules, settings } from "@fernn/contract";
import { FieldGroup, FieldDescription } from "@/components/ui/field";
export function SecurityFields({
  edit,
  data,
  kind,
}: Props & { kind: "raid" | "protection" | "events" | "logs" }) {
  const { t, field, select, area, multiple } = useControls<typeof kind>(edit);
  if (!data.admin) return null;
  const { channels, privateChannels } = data.admin;
  switch (kind) {
    case "protection":
      return (
        <>
          <FieldDescription>{t("protectionHint")}</FieldDescription>
          {select("mode", options(["off", "simulate", "delete"], t))}
          {multiple(
            "filters",
            options(rules, (k) => t(k === "invite" ? "invites" : k)),
          )}
          <FieldDescription>{t("listHint")}</FieldDescription>
          {area("domains")}
          {area("words")}
        </>
      );
    case "raid":
      return (
        <>
          <FieldDescription>{t("raidHint")}</FieldDescription>
          {select("mode", options(["off", "simulate", "active"], t))}
          <FieldGroup className="grid gap-4 board:grid-cols-2">
            {(["joins", "seconds", "ageHours", "minutes"] as const).map((k) =>
              field(k, k, settings.raid.shape[k]),
            )}
          </FieldGroup>
          {multiple("channels", channels)}
        </>
      );
    case "events":
    case "logs":
      return (
        <>
          <FieldDescription>{t("privateHint")}</FieldDescription>
          {select("channel", privateChannels, true)}
          {kind === "events" && multiple("groups", options(groups, t))}
        </>
      );
  }
}
