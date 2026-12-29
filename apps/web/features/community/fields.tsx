import { options, useControls, type Props } from "../settings/controls";
import { Button } from "@/components/ui/button";
import { formats } from "@fernn/contract";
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
              field(key, key === "voice" ? "voiceXp" : key, "number"),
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
          {admin.reactions.map((r) => (
            <Button
              asChild
              variant="link"
              className="h-auto justify-start whitespace-normal wrap-anywhere"
              key={r.message}
            >
              <a
                href={
                  "https://discord.com/channels/" +
                  data.server.id +
                  "/" +
                  r.channel +
                  "/" +
                  r.message
                }
              >
                {r.pairs.map((p) => p.emoji).join(" ")} · {r.message}
              </a>
            </Button>
          ))}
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
