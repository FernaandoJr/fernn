import {
  ActionRowBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  RoleSelectMenuBuilder,
  PermissionFlagsBits as P,
  UserSelectMenuBuilder,
  type ChatInputCommandInteraction,
  type GuildMember,
} from "discord.js";
import type { Snapshot } from "../database/automation.ts";
import type { Services } from "../database/session.ts";
import { record } from "../discord/audit.ts";
import { cleanRoles, emptyRoles, withLevelRoles } from "../discord/level-roles.ts";
import {
  appearance,
  formats,
  levelDefaults,
  levelOf,
  roleLimit,
  type LevelConfig,
} from "../discord/levels.ts";
import { i18n, interactionLanguage, serverLanguage } from "../i18n/index.ts";
import { button, buttons, selection, type Row } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";

const ranges = {
  message: [0, 100],
  voice: [0, 30],
  cooldown: [15, 600],
  daily: [50, 10000],
  max: [1, 240],
} as const;
const keys = Object.keys(ranges) as (keyof typeof ranges)[];
export function levelPanel(
  input: ChatInputCommandInteraction,
  services: Services,
  snapshot: Snapshot,
  home: () => Panel,
): Panel {
  const guild = input.guild!;
  const lng = interactionLanguage(input);
  const title = i18n.t("levelTitle", { lng });
  const back = i18n.t("reactionBack", { lng });
  const cleanup = i18n.t("levelClean", { lng });
  const invalid = i18n.t("invalidPanelInput", { lng });
  const conflict = i18n.t("settingsConflict", { lng });
  const manage = i18n.t("levelManage", { lng });
  const initial = snapshot.automation.levels ?? levelDefaults();
  const permission = P.ManageGuild | P.ManageRoles;
  const store = services.xp;
  const warn = (body: string) => ({ tone: "warning" as const, body });
  const success = (body: string) => ({ tone: "success" as const, body });
  const labels = {
    message: i18n.t("levelMessage", { lng }),
    voice: i18n.t("levelVoice", { lng }),
    cooldown: i18n.t("levelCooldown", { lng }),
    daily: i18n.t("levelDaily", { lng }),
    max: i18n.t("levelMax", { lng }),
  };
  const nav = (prefix: string) => buttons(button(prefix + "nav-back", back));
  function authorized(actor: unknown): actor is GuildMember {
    return (
      !!actor &&
      typeof actor === "object" &&
      "guild" in actor &&
      actor.guild === guild &&
      "id" in actor &&
      actor.id === input.user.id &&
      (actor as GuildMember).permissions.has(permission)
    );
  }
  function adjustment(id: string, previous: number, total?: number): Panel {
    const score = (xp: number) =>
      xp.toLocaleString(lng) + " XP · " + i18n.t("levelNumber", { lng, level: levelOf(xp) });
    const body =
      "<@" +
      id +
      ">\n" +
      score(previous) +
      (total !== undefined ? " → **" + score(total) + "**" : "") +
      "\n" +
      i18n.t("levelAdjustHint", { lng });
    const panel: Panel = {
      permission,
      pages: [{ label: manage, title: manage, tone: "warning", body }],
      rows: (prefix) => [nav(prefix)],
      form: {
        title: manage,
        button: manage,
        fields: [
          {
            key: "total",
            label: i18n.t("levelAmount", { lng }),
            max: 8,
            value: String(total ?? previous),
          },
        ],
      },
      navigate(action, _, fields) {
        if (action === "nav-back") return view(initial);
        if (action === "submit") {
          const value = fields.get("total")!;
          if (!/^\d{1,8}$/.test(value)) return invalid;
          return adjustment(id, previous, Number(value));
        }
      },
    };
    if (total !== undefined)
      panel.save = async (_, confirm) => {
        if (!authorized(confirm.member) || !guild.members.me?.permissions.has(P.ManageRoles))
          return warn(i18n.t("levelAccess", { lng }));
        const member = await guild.members.fetch({ user: id, force: true });
        if (member.user.bot || member.pending) return warn(i18n.t("targetUnavailable", { lng }));
        const updated = await store?.credit(guild.id, id, snapshot.revision, {
          source: "set",
          expected: previous,
          total,
        });
        if (!updated) return warn(conflict);
        await record(services, guild, "moderation", {
          id: "xp:" + confirm.id,
          action: "levels",
          actor: input.user.id,
          target: id,
          body: i18n.t("levelAdjusted", {
            lng: serverLanguage(guild.id),
            user: "<@" + id + ">",
            previous,
            total,
          }),
        }).catch(() => undefined);
        return success(
          i18n.t("levelAdjusted", { lng, user: "<@" + id + ">", previous, total }) +
            "\n" +
            i18n.t("levelQueued", { lng }),
        );
      };
    return panel;
  }
  async function previewClean(): Promise<Panel | string> {
    if (!store || !authorized(input.member)) return i18n.t("levelAccess", { lng });
    const empty = await emptyRoles(guild, snapshot.automation, store, input.member);
    if (!empty.length) return i18n.t("levelNone", { lng });
    return {
      permission,
      pages: [
        {
          label: cleanup,
          title: cleanup,
          tone: "warning",
          body:
            i18n.t("levelDelete", { lng }) +
            "\n" +
            empty.map((role) => "<@&" + role.id + ">").join(" "),
        },
      ],
      rows: (prefix) => [nav(prefix)],
      navigate: (action) => (action === "nav-back" ? view(initial) : undefined),
      async save(_, confirm) {
        if (!authorized(confirm.member)) return warn(i18n.t("levelAccess", { lng }));
        const total = await cleanRoles(
          guild,
          services,
          confirm.member,
          snapshot.revision,
          empty.map((role) => role.id),
        );
        return total === undefined
          ? warn(conflict)
          : success(i18n.t("levelCleaned", { lng, total }));
      },
    };
  }
  function destination(id: string, actor: GuildMember) {
    const channel = guild.channels.cache.get(id);
    const me = guild.members.me;
    const required = P.ViewChannel | P.SendMessages | P.AttachFiles;
    return (
      channel?.type === ChannelType.GuildText &&
      me &&
      channel.permissionsFor(me).has(required) &&
      channel.permissionsFor(actor).has(required)
    );
  }
  const options = i18n.t("xpOptions", { lng });
  const notice = i18n.t("xpNotice", { lng });
  const channels = i18n.t("xpChannels", { lng });
  const roles = i18n.t("xpRoles", { lng });
  const denied = i18n.t("xpChannelDenied", { lng });
  const types = [
    ChannelType.GuildText,
    ChannelType.GuildVoice,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildForum,
    ChannelType.GuildMedia,
    ChannelType.GuildCategory,
  ];
  function preferences(cfg: LevelConfig): Panel {
    const enabled = cfg.announce;
    const channelIds = cfg.ignoredChannels ?? [],
      roleIds = cfg.ignoredRoles ?? [];
    const off = i18n.t("off", { lng });
    return {
      permission,
      pages: [
        {
          title: options,
          label: options,
          tone: "info",
          body: [
            "**" + notice + "** · " + (enabled ? "<#" + enabled + ">" : off),
            "**" + channels + "** · " + (channelIds.map((id) => "<#" + id + ">").join(" ") || off),
            "**" + roles + "** · " + (roleIds.map((id) => "<@&" + id + ">").join(" ") || off),
            i18n.t("xpOptionsHint", { lng }),
          ].join("\n\n"),
        },
      ],
      rows(prefix) {
        const announce = new ChannelSelectMenuBuilder()
          .setCustomId(prefix + "nav-notice")
          .setPlaceholder(notice)
          .setChannelTypes(ChannelType.GuildText)
          .setMinValues(0)
          .setMaxValues(1);
        if (enabled && guild.channels.cache.has(enabled)) announce.setDefaultChannels(enabled);
        const ignored = new ChannelSelectMenuBuilder()
          .setCustomId(prefix + "nav-ignore")
          .setPlaceholder(channels)
          .setChannelTypes(...types)
          .setMinValues(0)
          .setMaxValues(25)
          .setDefaultChannels(...channelIds.filter((id) => guild.channels.cache.has(id)));
        const groups = new RoleSelectMenuBuilder()
          .setCustomId(prefix + "nav-roles")
          .setPlaceholder(roles)
          .setMinValues(0)
          .setMaxValues(25)
          .setDefaultRoles(...roleIds.filter((id) => guild.roles.cache.has(id)));
        return [
          new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(announce),
          new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(ignored),
          new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(groups),
          nav(prefix),
        ];
      },
      navigate(action, values) {
        if (action === "nav-back") return view(cfg);
        if (
          values.length > 25 ||
          new Set(values).size !== values.length ||
          !authorized(input.member)
        )
          return invalid;
        if (action === "nav-notice" && values.length <= 1) {
          if (values[0] && !destination(values[0], input.member)) return denied;
          return view({ ...cfg, announce: values[0] ?? null }, true);
        }
        if (
          action === "nav-ignore" &&
          values.every((id) => {
            const ch = guild.channels.cache.get(id);
            return (
              ch &&
              types.includes(ch.type) &&
              ch.permissionsFor(input.member as GuildMember)?.has(P.ViewChannel)
            );
          })
        )
          return view({ ...cfg, ignoredChannels: [...values] }, true);
        if (
          action === "nav-roles" &&
          values.every((id) => id !== guild.id && guild.roles.cache.has(id))
        )
          return view({ ...cfg, ignoredRoles: [...values] }, true);
        return invalid;
      },
    };
  }
  function view(cfg: LevelConfig, detailed = false): Panel {
    const dirty = JSON.stringify(cfg) !== JSON.stringify(initial);
    const allowed = !!guild.members.me?.permissions.has(P.ManageRoles);
    const preview = [...new Set([1, 2, 10, 25, 50, 75, 100, cfg.max])].filter((n) => n <= cfg.max);
    const examples = preview.map((n) => {
      const dot = !cfg.colors
        ? ""
        : n >= 100
          ? "🟡 "
          : n >= 75
            ? "🟠 "
            : n >= 50
              ? "🟣 "
              : n >= 25
                ? "🔵 "
                : n >= 10
                  ? "🟢 "
                  : "⚪ ";
      return dot + "`" + appearance(cfg, n).name + "`";
    });
    const body = [
      "**" +
        (cfg.enabled ? i18n.t("auditEnabled", { lng }) : i18n.t("off", { lng })) +
        "** · " +
        i18n.t("levelSlots", { lng, total: Math.max(0, roleLimit - guild.roles.cache.size) }),
      examples.join("  "),
      i18n.t("levelRates", {
        lng,
        message: cfg.message,
        voice: cfg.voice,
        seconds: cfg.cooldown,
        daily: cfg.daily,
      }),
      i18n.t("levelHint", { lng, max: cfg.max }),
      !allowed && i18n.t("levelAccess", { lng }),
    ]
      .filter(Boolean)
      .join("\n\n");
    const panel: Panel = detailed
      ? preferences(cfg)
      : {
          permission,
          pages: [{ label: title, title, tone: dirty ? "warning" : "info", body }],
          form: {
            title,
            button: i18n.t("guardLimits", { lng }),
            fields: keys.map((key) => ({
              key,
              label: labels[key] + " (" + ranges[key].join("–") + ")",
              max: 5,
              value: String(cfg[key]),
            })),
          },
          rows(prefix) {
            const controls = nav(prefix).addComponents(
              button(
                prefix + "nav-enable",
                cfg.enabled ? i18n.t("disableFeature", { lng }) : i18n.t("levelEnable", { lng }),
                cfg.enabled ? ButtonStyle.Secondary : ButtonStyle.Success,
              ),
              button(
                prefix + "nav-color",
                cfg.colors ? i18n.t("levelPlain", { lng }) : i18n.t("levelColors", { lng }),
              ),
            );
            controls.addComponents(button(prefix + "nav-options", options));
            if (!dirty && allowed) controls.addComponents(button(prefix + "nav-clean", cleanup));
            const rows: Row[] = [
              selection(
                prefix + "nav-format",
                i18n.t("levelFormat", { lng }),
                formats.map((value) => ({ value, label: value.replace("{level}", "2") })),
                cfg.format,
              ),
            ];
            if (cfg.enabled && !dirty && allowed)
              rows.push(
                new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
                  new UserSelectMenuBuilder()
                    .setCustomId(prefix + "nav-person")
                    .setPlaceholder(manage),
                ),
              );
            rows.push(controls);
            return rows;
          },
          navigate(action, values, fields) {
            if (action === "nav-back") return home();
            if (action === "nav-options") return view(cfg, true);
            if (action === "nav-enable") return view({ ...cfg, enabled: !cfg.enabled });
            if (action === "nav-color") return view({ ...cfg, colors: !cfg.colors });
            if (action === "nav-clean" && !dirty && allowed) return previewClean();
            if (action === "nav-format" && values.length === 1) {
              const format = formats.find((f) => f === values[0]);
              if (format) return view({ ...cfg, format });
            }
            if (
              action === "nav-person" &&
              cfg.enabled &&
              !dirty &&
              allowed &&
              store &&
              values.length === 1 &&
              /^[1-9]\d{16,19}$/.test(values[0]!)
            ) {
              const id = values[0]!;
              return store.get(guild.id, id).then((row) => adjustment(id, row?.total ?? 0));
            }
            if (action === "submit") {
              const draft = { ...cfg };
              for (const key of keys) {
                const raw = fields.get(key)!;
                const [lo, hi] = ranges[key];
                if (!/^\d+$/.test(raw) || Number(raw) < lo || Number(raw) > hi) return invalid;
                draft[key] = Number(raw);
              }
              return view(draft);
            }
          },
        };
    if (dirty && (!cfg.enabled || allowed))
      panel.save = async (_, confirm) => {
        if (
          !authorized(confirm.member) ||
          (cfg.enabled && !guild.members.me?.permissions.has(P.ManageRoles))
        )
          return warn(i18n.t("levelAccess", { lng }));
        if (!store) return warn(i18n.t("dbRequired", { lng }));
        if (cfg.enabled && cfg.announce && !destination(cfg.announce, confirm.member))
          return warn(denied);
        const saved = await withLevelRoles(guild, () => store.configure(guild.id, snapshot, cfg));
        if (!saved) return warn(conflict);
        services.automation?.invalidate(guild.id);
        return success(
          i18n.t("settingsSaved", { lng }) +
            " · " +
            (cfg.enabled ? i18n.t("levelQueued", { lng }) : i18n.t("off", { lng })),
        );
      };
    return panel;
  }
  return view(initial);
}
