import {
  AttachmentBuilder,
  MessageFlags,
  PermissionFlagsBits as P,
  type ChatInputCommandInteraction,
  type User,
} from "discord.js";
import type { Services } from "../database/session.ts";
import { rankAvatar, rankBackground } from "../discord/rank-assets.ts";
import { threshold } from "../discord/levels.ts";
import { interactionLanguage, i18n } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { button, buttons, selection, profileCard } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";
import { colors, defaultStyle, progress, themes, type Style, type Rank } from "../ui/rank-art.ts";
import { safe } from "./details.ts";

type Input = ChatInputCommandInteraction;
const fileName = "fernn-rank.png";
function avatar(user: User) {
  return user.displayAvatarURL({ extension: "png", forceStatic: true, size: 256 });
}
async function getRank(input: Input, user: User, services: Services): Promise<Rank> {
  const id = input.guildId!;
  const total = (await services.xp?.get(id, user.id))?.total ?? 0;
  const rank = total && services.xp ? await services.xp.rank(id, total) : null;
  return { name: user.displayName, total, rank, lng: interactionLanguage(input) };
}
async function image(rank: Rank, style: Style, photo: Buffer | null) {
  const { renderRank } = await import("../ui/rank-image.ts");
  return renderRank(rank, style, photo);
}
export async function showRank(input: Input, services: Services, log: Log) {
  const lng = interactionLanguage(input);
  const user = input.options.getUser("user") ?? input.user;
  const id = input.guildId!;
  const config = (await services.automation?.read(id))?.automation.levels;
  if (!services.xp || !config?.enabled || user.bot) {
    await input.reply({
      content: user.bot ? i18n.t("targetUnavailable", { lng }) : i18n.t("levelOff", { lng }),
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await input.deferReply();
  const rank = await getRank(input, user, services);
  const p = progress(rank);
  if (input.appPermissions?.has(P.AttachFiles) !== false) {
    try {
      const [style, photo] = await Promise.all([
        Promise.resolve(services.cards?.read(id, user.id)).catch(async (error: unknown) => {
          log("rank.background_failed", failure(error));
          const card = await services.cards?.metadata(id, user.id);
          return card && { ...card, background: null };
        }),
        rankAvatar(avatar(user)).catch(() => null),
      ]);
      const buffer = await image(rank, style ?? defaultStyle, photo);
      const file = new AttachmentBuilder(buffer, { name: fileName, description: p.description });
      await input.editReply({ files: [file], allowedMentions: { parse: [] } });
      return;
    } catch (error) {
      log("rank.image_failed", failure(error));
    }
  }
  const title = safe(rank.name);
  const result = profileCard({
    title,
    avatar: avatar(user),
    image: "",
    body:
      title +
      "  ·  " +
      p.place +
      "\n**" +
      p.label +
      "**  ·  " +
      p.xp +
      "\n" +
      p.fraction +
      "  ·  " +
      p.percent,
    details: p.next,
  });
  result.components[0]!.accent_color = Number.parseInt(
    colors(defaultStyle, p.level).accent.slice(1),
    16,
  );
  await input.editReply({ ...result, attachments: [] });
}

const samples = [1, 10, 25, 50, 75, 100];
export async function customize(
  input: Input,
  services: Services,
  open: (input: Input, panel: Panel) => Promise<void>,
  log: Log,
) {
  const lng = interactionLanguage(input);
  await input.deferReply({ flags: MessageFlags.Ephemeral });
  if (input.appPermissions?.has(P.AttachFiles) === false) {
    await input.editReply(i18n.t("bannerPermissions", { lng }));
    return;
  }
  const id = input.guildId!,
    user = input.user,
    store = services.cards;
  const [settings, saved, actual, photo] = await Promise.all([
    services.automation?.read(id),
    Promise.resolve(store?.read(id, user.id)).catch((error: unknown) => {
      log("rank.preview_failed", failure(error));
      return null;
    }),
    getRank(input, user, services),
    rankAvatar(avatar(user)).catch(() => null),
  ]);
  if (saved === null) {
    await input.editReply(i18n.t("rankPreviewError", { lng }));
    return;
  }
  const enabled = !!settings?.automation.levels?.enabled;
  const title = i18n.t("rankEditor", { lng });
  const labels = {
    auto: i18n.t("rankAuto", { lng }),
    moon: i18n.t("rankMoon", { lng }),
    lagoon: i18n.t("rankLagoon", { lng }),
    azure: i18n.t("rankAzure", { lng }),
    sakura: i18n.t("rankSakura", { lng }),
    ember: i18n.t("rankEmber", { lng }),
    gold: i18n.t("rankGold", { lng }),
    minimal: i18n.t("rankMinimal", { lng }),
  };
  const original: Style = saved
    ? { theme: saved.theme, accent: saved.accent, background: saved.background }
    : defaultStyle;
  const edit = i18n.t("rankEdit", { lng });
  const sampleLabel = i18n.t("rankPreview", { lng });
  const current = i18n.t("rankCurrent", { lng });
  async function view(style: Style, level: number | null): Promise<Panel> {
    const rank =
      level === null
        ? actual
        : { ...actual, rank: 3, total: threshold(level) + Math.floor((100 + 50 * level) * 0.68) };
    const file = await image(rank, style, photo);
    const dirty =
      style.theme !== original.theme ||
      style.accent !== original.accent ||
      style.background !== original.background;
    const body = [
      level !== null && i18n.t("rankExample", { lng }),
      !enabled && i18n.t("rankPreviewOnly", { lng }),
      enabled && i18n.t("rankVisibility", { lng }),
      style.background && i18n.t("rankPhotoHint", { lng }),
    ]
      .filter(Boolean)
      .join("\n");
    const panel: Panel = {
      pages: [{ title, label: title, tone: "info", body, image: "attachment://" + fileName, file }],
      form: {
        title: edit,
        button: edit,
        fields: [
          {
            kind: "color",
            key: "accent",
            label: i18n.t("rankAccent", { lng }),
            description: i18n.t("rankAccentHint", { lng }),
            value: style.accent ? Number.parseInt(style.accent.slice(1), 16) : null,
          },
        ],
        upload: {
          key: "background",
          label: i18n.t("rankBackground", { lng }),
          description: i18n.t("bannerFormats", { lng }),
        },
      },
      rows(prefix) {
        const nav = buttons(button(prefix + "nav-reset", i18n.t("rankReset", { lng })));
        if (style.background)
          nav.addComponents(button(prefix + "nav-remove", i18n.t("rankRemove", { lng })));
        return [
          selection(
            prefix + "nav-theme",
            i18n.t("rankTheme", { lng }),
            themes.map((value) => ({ value, label: labels[value] })),
            style.theme,
          ),
          selection(
            prefix + "nav-sample",
            sampleLabel,
            [
              { label: current, value: "current" },
              ...samples.map((n) => ({
                label: sampleLabel + " · " + i18n.t("levelNumber", { lng, level: n }),
                value: String(n),
              })),
            ],
            String(level ?? "current"),
          ),
          nav,
        ];
      },
      async navigate(action, values, fields, upload) {
        if (action === "nav-reset") return view(defaultStyle, level);
        if (action === "nav-remove" && style.background)
          return view({ ...style, background: null }, level);
        if (action === "nav-sample" && values.length === 1) {
          if (values[0] === "current") return view(style, null);
          const n = samples.find((n) => String(n) === values[0]);
          if (n !== undefined) return view(style, n);
        }
        if (action === "nav-theme" && values.length === 1) {
          const theme = themes.find((t) => t === values[0]);
          if (theme) return view({ ...style, theme }, level);
        }
        if (action === "submit") {
          const accent = fields.get("accent") ?? null;
          const background = upload
            ? await rankBackground(upload).catch(() => undefined)
            : style.background;
          if (background === undefined) return i18n.t("bannerUnavailable", { lng });
          return view({ ...style, accent, background }, level);
        }
      },
    };
    if (enabled && dirty && store)
      panel.save = async (_, confirm) => {
        if (
          confirm.user.id !== user.id ||
          confirm.guildId !== id ||
          !(await services.automation?.read(id, true))?.automation.levels?.enabled
        )
          return { tone: "warning", body: i18n.t("settingsConflict", { lng }) };
        const ok = await store
          .save(id, user.id, saved?.revision ?? 0, style)
          .catch((error: unknown) => {
            log("rank.save_failed", failure(error));
            return null;
          });
        if (ok === null) return { tone: "warning", body: i18n.t("bannerUnavailable", { lng }) };
        return ok
          ? { tone: "success", body: i18n.t("rankSaved", { lng }) }
          : { tone: "warning", body: i18n.t("settingsConflict", { lng }) };
      };
    return panel;
  }
  try {
    await open(input, await view(original, enabled ? null : 25));
  } catch (error) {
    log("rank.preview_failed", failure(error));
    await input.editReply(i18n.t("rankPreviewError", { lng }));
  }
}
