import { UserFlags, type ChatInputCommandInteraction, type User } from "discord.js";
import { i18n, interactionLanguage, type Language } from "../i18n/index.ts";
import type { Card, Icons } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { date, line, safe } from "./details.ts";

const badges = [
  [UserFlags.Staff, "discordstaff"],
  [UserFlags.Partner, "discordpartner"],
  [UserFlags.Hypesquad, "hypesquadevents"],
  [UserFlags.BugHunterLevel1, "bughunter1"],
  [UserFlags.BugHunterLevel2, "bughunter2"],
  [UserFlags.HypeSquadOnlineHouse1, "hypesquadbravery"],
  [UserFlags.HypeSquadOnlineHouse2, "hypesquadbrilliance"],
  [UserFlags.HypeSquadOnlineHouse3, "hypesquadbalance"],
  [UserFlags.PremiumEarlySupporter, "earlysupporter"],
  [UserFlags.VerifiedBot, "verifiedbot"],
  [UserFlags.VerifiedDeveloper, "verifiedbotdeveloper"],
  [UserFlags.CertifiedModerator, "certifiedmoderator"],
] as const;

function profile(input: ChatInputCommandInteraction) {
  const target = input.options.getUser("user");
  const user = target ?? input.user;
  const member =
    target && target.id !== input.user.id ? input.options.getMember("user") : input.member;
  return { user, member: member && "joinedTimestamp" in member ? member : null };
}

function imagePage(lng: Language, user: User, label: string, image: string) {
  return {
    tone: "info" as const,
    title: label,
    label,
    image,
    body: `<@${user.id}>  ·  [${i18n.t("openImage", { lng })}](${image})`,
  };
}

export function avatars(input: ChatInputCommandInteraction): Panel {
  const { user, member } = profile(input);
  const lng = interactionLanguage(input);
  const pages = [
    imagePage(lng, user, i18n.t("globalAvatar", { lng }), user.displayAvatarURL({ size: 1024 })),
  ];
  const local = member?.avatarURL({ size: 1024 });
  if (local) pages.push(imagePage(lng, user, i18n.t("guildAvatar", { lng }), local));
  return { pages };
}

export async function banner(input: ChatInputCommandInteraction): Promise<Card> {
  const lng = interactionLanguage(input);
  const target = input.options.getUser("user") ?? input.user;
  const user = await input.client.users.fetch(target.id, { force: true });
  const url = user.bannerURL({ size: 1024 });
  const title = i18n.t("profileBanner", { lng });
  return url
    ? imagePage(lng, user, title, url)
    : { tone: "info", title, body: `<@${user.id}>\n${i18n.t("noBanner", { lng })}` };
}

export function account(input: ChatInputCommandInteraction, icons: Icons): Card {
  const { user, member } = profile(input);
  const lng = interactionLanguage(input);
  const lines = [
    `<@${user.id}>  ·  **${safe(user.username)}**`,
    line(i18n.t("identifier", { lng }), user.id),
    line(i18n.t("accountCreated", { lng }), date(user.createdTimestamp)),
  ];
  const shown = badges.flatMap(([flag, key]) => {
    const icon = icons.get(key);
    return user.flags?.has(flag) && icon ? [`<:${key}:${icon}>`] : [];
  });
  if (shown.length) lines.push(line(i18n.t("badges", { lng }), shown.join(" ")));
  if (member) {
    if (member.joinedTimestamp)
      lines.push(line(i18n.t("joinedServer", { lng }), date(member.joinedTimestamp)));
    const roles = [...member.roles.cache.values()]
      .filter((r) => r.id !== input.guildId)
      .sort((a, b) => b.position - a.position);
    const list = roles.slice(0, 12).map((r) => `<@&${r.id}>`);
    if (roles.length > list.length)
      list.push(i18n.t("moreRoles", { lng, total: roles.length - list.length }));
    if (list.length) lines.push(line(i18n.t("roles", { lng }), list.join(" ")));
  }
  return { tone: "info", title: i18n.t("accountDetails", { lng }), body: lines.join("\n") };
}
