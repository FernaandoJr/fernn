import {
  ActionRowBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits as P,
  RoleSelectMenuBuilder,
  type Guild,
  type Message,
  type GuildMember,
} from "discord.js";
import type { ReactionPost, Snapshot } from "../database/automation.ts";
import type { Services } from "../database/session.ts";
import { emojiKey, reactionEmoji } from "../discord/reactions.ts";
import { i18n, serverLanguage, type Language } from "../i18n/index.ts";
import { button, buttons, selection, type Card, type Row } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { assignable } from "./roles.ts";
import { safe } from "./details.ts";

const snowflake = /^[1-9]\d{16,19}$/;
const messageLink =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d{17,20})\/(\d{17,20})\/(\d{17,20})\/?$/;
const limit = 20;
type Draft = {
  managed: boolean;
  channel: string;
  message: string;
  title: string;
  roles: string[];
  emojis: string[];
};

function link(guild: Guild, post: Pick<ReactionPost, "channel" | "message">) {
  return "https://discord.com/channels/" + guild.id + "/" + post.channel + "/" + post.message;
}
function list(post: ReactionPost) {
  return post.pairs.map((pair) => pair.emoji + "  ·  <@&" + pair.role + ">").join("\n");
}
function resolveReaction(message: Message, emoji: string) {
  return message.reactions.resolve(emojiKey(emoji)) ?? message.reactions.resolve(emoji);
}
async function cleanup(message: Message, post: ReactionPost) {
  if (post.managed) {
    if (message.author.id === message.client.user.id) await message.delete();
    return;
  }
  for (const pair of post.pairs) {
    if (pair.seeded)
      await resolveReaction(message, pair.emoji)?.users.remove(message.client.user.id);
  }
}

export function reactionPanel(
  guild: Guild,
  lng: Language,
  services: Services,
  snapshot: Snapshot,
  home: () => Panel,
): Panel {
  const posts = snapshot.automation.reactions ?? [];
  const title = i18n.t("reactionRoles", { lng });
  const create = i18n.t("newReactionPost", { lng });
  const existing = i18n.t("existingReactionPost", { lng });
  const back = i18n.t("reactionBack", { lng });
  const unavailable = i18n.t("reactionUnavailable", { lng });
  const conflict = i18n.t("settingsConflict", { lng });
  const warning = (body: string): Card => ({ tone: "warning", body });
  const permission = P.ManageGuild | P.ManageRoles;
  const base = { permission, saveError: unavailable };
  const store = services.automation;
  const success = (body: string): Card => ({ tone: "success", body });

  function manage(post: ReactionPost): Panel {
    const body = [
      link(guild, post),
      list(post),
      post.managed ? i18n.t("removeGeneratedPost", { lng }) : i18n.t("unlinkReactionPost", { lng }),
    ].join("\n\n");
    return {
      ...base,
      pages: [{ label: title, title, tone: "warning", body }],
      rows: (prefix) => [buttons(button(prefix + "nav-back", back))],
      navigate: (action) => (action === "nav-back" ? start() : undefined),
      confirmLabel: () => i18n.t("disableFeature", { lng }),
      async save() {
        const remaining = posts.filter((item) => item.message !== post.message);
        if (
          !store ||
          !(await store.save(guild.id, snapshot.revision, {
            ...snapshot.automation,
            reactions: remaining,
          }))
        )
          return warning(conflict);
        try {
          await store.grants.clear(guild.id, post.message);
          const channel = guild.channels.cache.get(post.channel);
          if (channel?.type === ChannelType.GuildText)
            await cleanup(
              await channel.messages.fetch({ message: post.message, force: true }),
              post,
            );
        } catch {
          return warning(i18n.t("reactionCleanup", { lng }));
        }
        return success(i18n.t("settingsSaved", { lng }));
      },
    };
  }

  function configure(draft: Draft): Panel {
    const { managed, channel, message, roles, emojis } = draft;
    const label = managed ? create : existing;
    const edit = i18n.t("reactionDetails", { lng });
    const ready = channel && roles.length && roles.length === emojis.length;
    const mapping = roles
      .map((id, i) => (emojis[i] ?? String(i + 1)) + "  ·  <@&" + id + ">")
      .join("\n");
    const body = [
      managed ? i18n.t("newReactionGuide", { lng }) : i18n.t("existingReactionGuide", { lng }),
      message ? link(guild, draft) : channel ? "<#" + channel + ">" : "",
      draft.title && safe(draft.title),
      mapping,
      emojis.length && roles.length !== emojis.length ? i18n.t("reactionMismatch", { lng }) : "",
    ]
      .filter(Boolean)
      .join("\n\n");
    const panel: Panel = {
      ...base,
      pages: [{ tone: "info", title: label, label, body }],
      form: {
        title: edit,
        button: edit,
        fields: [
          managed
            ? {
                key: "title",
                label: i18n.t("reactionHeading", { lng }),
                max: 80,
                value: draft.title,
              }
            : {
                key: "link",
                label: i18n.t("reactionLink", { lng }),
                max: 160,
                value: message ? link(guild, draft) : "",
              },
          {
            key: "emojis",
            label: i18n.t("reactionEmojis", { lng }),
            max: 600,
            value: emojis.join(" "),
            placeholder: "🎮 🎵 📚",
          },
        ],
      },
      rows(prefix) {
        const rows: Row[] = [];
        if (managed) {
          const channels = new ChannelSelectMenuBuilder()
            .setCustomId(prefix + "nav-channel")
            .setChannelTypes(ChannelType.GuildText)
            .setPlaceholder(i18n.t("chooseDestination", { lng }));
          if (channel) channels.setDefaultChannels(channel);
          rows.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(channels));
        }
        const select = new RoleSelectMenuBuilder()
          .setCustomId(prefix + "nav-roles")
          .setPlaceholder(i18n.t("chooseRoles", { lng }))
          .setMaxValues(10);
        if (roles.length) select.setDefaultRoles(roles);
        rows.push(
          new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(select),
          buttons(button(prefix + "nav-back", back)),
        );
        return rows;
      },
      navigate(action, values, fields) {
        if (action === "nav-back") return start();
        const value = values[0];
        if (
          action === "nav-channel" &&
          managed &&
          values.length === 1 &&
          value &&
          snowflake.test(value)
        )
          return configure({ ...draft, channel: value });
        if (
          action === "nav-roles" &&
          values.length &&
          values.length <= 10 &&
          new Set(values).size === values.length &&
          values.every((id) => snowflake.test(id))
        )
          return configure({ ...draft, roles: [...values] });
        if (action !== "submit") return;
        const parsed = fields
          .get("emojis")!
          .split(/\s+/)
          .map((input) => reactionEmoji(guild, input));
        if (
          parsed.length > 10 ||
          !parsed.every((item): item is string => !!item) ||
          new Set(parsed.map(emojiKey)).size !== parsed.length
        )
          return i18n.t("reactionInvalid", { lng });
        if (managed) return configure({ ...draft, emojis: parsed, title: fields.get("title")! });
        const match = messageLink.exec(fields.get("link")!);
        if (!match || match[1] !== guild.id) return i18n.t("reactionBadLink", { lng });
        return configure({ ...draft, channel: match[2]!, message: match[3]!, emojis: parsed });
      },
    };
    if (ready)
      panel.save = async (_, input) => {
        if (!input.member || !("guild" in input.member)) return warning(unavailable);
        return publishReaction(
          guild,
          lng,
          services,
          snapshot,
          {
            managed,
            channel,
            message,
            title: draft.title,
            pairs: roles.map((role, i) => ({ role, emoji: emojis[i]! })),
          },
          input.member,
        );
      };
    return panel;
  }

  function start(): Panel {
    return {
      ...base,
      pages: [
        {
          tone: "info",
          title,
          label: title,
          body:
            posts.length >= limit
              ? i18n.t("reactionLimit", { lng })
              : i18n.t("reactionOverview", { lng }),
        },
      ],
      rows(prefix) {
        const rows: Row[] = [];
        if (posts.length < limit)
          rows.push(
            buttons(
              button(prefix + "nav-create", create, ButtonStyle.Primary),
              button(prefix + "nav-existing", existing),
            ),
          );
        if (posts.length)
          rows.push(
            selection(
              prefix + "nav-post",
              i18n.t("reactionManage", { lng }),
              posts.map((item) => ({
                label: (item.title || existing).slice(0, 95),
                value: item.message,
                description:
                  (guild.channels.cache.get(item.channel)?.name ?? item.channel).slice(0, 70) +
                  " · " +
                  item.message,
              })),
            ),
          );
        rows.push(buttons(button(prefix + "nav-home", back)));
        return rows;
      },
      navigate(action, values) {
        if (action === "nav-home") return home();
        if (action === "nav-post" && values.length === 1) {
          const post = posts.find((item) => item.message === values[0]);
          if (post) return manage(post);
        }
        if (
          posts.length < limit &&
          !values.length &&
          (action === "nav-create" || action === "nav-existing")
        ) {
          const managed = action === "nav-create";
          return configure({
            managed,
            channel: "",
            message: "",
            title: managed ? i18n.t("reactionDefaultTitle", { lng: serverLanguage(guild.id) }) : "",
            roles: [],
            emojis: [],
          });
        }
      },
    };
  }
  return start();
}

export async function publishReaction(
  guild: Guild,
  lng: Language,
  services: Services,
  snapshot: Snapshot,
  post: ReactionPost,
  actor: GuildMember,
): Promise<Card> {
  const posts = snapshot.automation.reactions ?? [];
  const store = services.automation;
  const permission = P.ManageGuild | P.ManageRoles;
  const warning = (body: string): Card => ({ tone: "warning", body });
  const success = (body: string): Card => ({ tone: "success", body });
  const unavailable = i18n.t("reactionUnavailable", { lng });
  const conflict = i18n.t("settingsConflict", { lng });
  if (posts.length >= limit) return warning(i18n.t("reactionLimit", { lng }));
  if (!store || actor.guild.id !== guild.id || !actor.permissions.has(permission))
    return warning(unavailable);
  if ((await store.read(guild.id, true))?.revision !== snapshot.revision) return warning(conflict);
  if (posts.some((item) => item.message === post.message))
    return warning(i18n.t("reactionDuplicate", { lng }));
  if (post.pairs.some((pair) => !assignable(guild, pair.role, actor)))
    return warning(i18n.t("unsafeRole", { lng }));
  const channel = guild.channels.cache.get(post.channel);
  const me = guild.members.me;
  const read = P.ViewChannel | P.ReadMessageHistory;
  if (
    !me ||
    channel?.type !== ChannelType.GuildText ||
    !channel.permissionsFor(actor)?.has(read | P.SendMessages) ||
    !channel.permissionsFor(me)?.has(read | P.AddReactions | (post.managed ? P.SendMessages : 0n))
  )
    return warning(i18n.t("reactionPermissions", { lng }));
  const prompt = i18n.t("reactionInstructions", { lng: serverLanguage(guild.id) });
  const message = post.managed
    ? await channel.send({
        content: "## " + safe(post.title) + "\n" + prompt + "\n\n" + list(post),
        allowedMentions: { parse: [] },
      })
    : await channel.messages.fetch({ message: post.message, force: true });
  post.message = message.id;
  try {
    for (const pair of post.pairs) {
      if (resolveReaction(message, pair.emoji)?.me) continue;
      await message.react(pair.emoji);
      pair.seeded = true;
    }
    if (
      await store.save(guild.id, snapshot.revision, {
        ...snapshot.automation,
        reactions: [...posts, post],
      })
    )
      return success(i18n.t("settingsSaved", { lng }) + "\n" + link(guild, post));
  } catch {
    await cleanup(message, post);
    return warning(unavailable);
  }
  await cleanup(message, post);
  return warning(conflict);
}
