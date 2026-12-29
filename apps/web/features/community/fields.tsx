import { options, useControls, type Props } from "../settings/controls";

import { formats, settings } from "@fernn/contract";
import { Choice } from "@/components/choice";
import { FieldGroup } from "@/components/ui/field";
export function CommunityFields({
  edit,
  data,
  post,
  setMode,
  kind,
}: Props & {
  kind: "levels" | "roles" | "voice" | "reaction";
  post: string;
  setMode: (mode: string) => void;
}) {
  const { t, check, field, select, multiple } = useControls<typeof kind>(edit);
  const { admin } = data;
  if (!admin) return null;
  const { channels, roles, hubs } = admin;
  switch (kind) {
    case "levels":
      return (
        <>
          {check("enabled")}
          {check("colors")}
          {select(
            "format",
            options(formats, (id) => id.replace("{level}", "2")),
          )}
          {select("announce", channels, true)}
          <FieldGroup className="grid gap-4 board:grid-cols-2">
            {(["message", "voice", "max", "daily", "cooldown"] as const).map((key) =>
              field(key, key === "voice" ? "voiceXp" : key, settings.levels.shape[key]),
            )}
          </FieldGroup>
        </>
      );
    case "voice":
      return select("channel", hubs, true);
    case "roles":
      return (
        <>
          {multiple("humans", roles)}
          {multiple("bots", roles)}
          {multiple("selectable", roles)}
        </>
      );
    case "reaction":
      return (
        <>
          <Choice
            label={t("reactionMode")}
            value={post}
            options={options(["newPost", "existing"], t)}
            onChange={setMode}
          />
          {select("channel", channels, true)}
          {post === "existing" ? field("message", "messageId") : field("title")}
          {field("emoji")}
          {select("role", roles, true)}
        </>
      );
  }
}
