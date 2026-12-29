import {
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits as P,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type Role,
} from "discord.js";
import { i18n, interactionLanguage } from "../i18n/index.ts";
import { localizedCommand } from "../i18n/discord.ts";
import type { Services } from "../database/session.ts";
import type { Panel } from "../ui/panels.ts";
import { card, type Icons } from "../ui/components.ts";

export const rolesData = localizedCommand((lng) => ({
  name: i18n.t("rolesCommand", { lng }),
  description: i18n.t("rolesDescription", { lng }),
})).setContexts(InteractionContextType.Guild);

// Conferir na configuração e no uso. As permissões de um cargo podem mudar.
const restricted =
  P.Administrator |
  P.ManageGuild |
  P.ManageChannels |
  P.ManageRoles |
  P.ManageWebhooks |
  P.ManageMessages |
  P.ManageNicknames |
  P.ManageThreads |
  P.ManageEvents |
  P.ManageGuildExpressions |
  P.KickMembers |
  P.BanMembers |
  P.ModerateMembers |
  P.MuteMembers |
  P.MoveMembers |
  P.DeafenMembers |
  P.ViewAuditLog |
  P.MentionEveryone |
  P.PinMessages |
  P.ViewGuildInsights |
  P.ViewCreatorMonetizationAnalytics |
  P.BypassSlowmode;
export function assignable(guild: Guild, id: string, actor?: GuildMember): Role | undefined {
  const role = guild.roles.cache.get(id);
  const me = guild.members.me;
  if (
    !role ||
    id === guild.id ||
    role.managed ||
    !role.editable ||
    !me?.permissions.has(P.ManageRoles) ||
    role.permissions.any(restricted)
  )
    return;
  if (
    actor &&
    (!actor.permissions.has(P.ManageRoles) ||
      (actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(role) <= 0))
  )
    return;
  for (const channel of guild.channels.cache.values()) {
    if (
      "permissionOverwrites" in channel &&
      channel.permissionOverwrites.cache.get(id)?.allow.any(restricted)
    )
      return;
  }
  return role;
}

export async function openRoles(
  input: ChatInputCommandInteraction,
  open: (input: ChatInputCommandInteraction, spec: Panel) => Promise<void>,
  services: Services,
  icons: Icons,
) {
  const lng = interactionLanguage(input);
  await input.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = input.guild;
  const member = input.member;
  const snapshot = await services.automation?.read(input.guildId!, true);
  if (!guild || !member || !("guild" in member) || !snapshot) {
    await input.editReply(
      card(lng, { tone: "error", body: i18n.t("settingsUnavailable", { lng }) }, icons),
    );
    return;
  }
  const choices = (snapshot.automation.selectable ?? []).flatMap((id) => {
    const role = assignable(guild, id);
    return role ? [{ id, label: role.name, held: member.roles.cache.has(id) }] : [];
  });
  if (!choices.length) {
    await input.editReply(
      card(lng, { tone: "info", body: i18n.t("noSelectableRoles", { lng }) }, icons),
    );
    return;
  }
  const label = (held: boolean) =>
    held ? i18n.t("removeRole", { lng }) : i18n.t("addRole", { lng });
  await open(input, {
    pages: choices.map((item) => ({
      tone: "info",
      label: item.label,
      title: i18n.t("selectableRoles", { lng }),
      body: `${label(item.held)} · <@&${item.id}>`,
    })),
    picker: i18n.t("chooseRole", { lng }),
    confirmLabel: (index) => label(choices[index]!.held),
    saveError: i18n.t("roleFailed", { lng }),
    async save(index, button) {
      const { id, held } = choices[index]!;
      const current = await services.automation?.read(guild.id, true);
      const actor = button.member;
      if (
        !current?.automation.selectable?.includes(id) ||
        !actor ||
        !("guild" in actor) ||
        actor.pending ||
        actor.roles.cache.has(id) !== held ||
        !assignable(guild, id)
      )
        return { tone: "warning", body: i18n.t("roleChanged", { lng }) };
      if (held) await actor.roles.remove(id);
      else await actor.roles.add(id);
      const role = `<@&${id}>`;
      return {
        tone: "success",
        body: held ? i18n.t("roleRemoved", { lng, role }) : i18n.t("roleAdded", { lng, role }),
      };
    },
  });
}
