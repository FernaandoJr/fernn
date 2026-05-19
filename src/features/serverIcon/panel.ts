import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  type Guild,
  type InteractionReplyOptions,
  type MessageComponentInteraction,
} from "discord.js";
import { colors } from "../../constants/colors.ts";
import {
  SERVER_ICON_DEFAULT_INTERVAL_MINUTES,
  SERVER_ICON_MAX_IMAGES,
  SERVER_ICON_MAX_INTERVAL_MINUTES,
  SERVER_ICON_MIN_INTERVAL_MINUTES,
} from "../../constants/serverIcon.ts";
import {
  getServerIconRotation,
  pullServerIconImageById,
  upsertServerIconRotation,
  type ServerIconRotationDoc,
} from "../../database/models/ServerIconRotation.ts";
import { getTranslator } from "../../i18n/index.ts";
import { r2DeleteObject, r2PublicUrl } from "../../storage/r2Client.ts";
import { createDefaultEmbed, safeEphemeralReply } from "../../utils/defaultEmbed.ts";

export const SERVERICON_PANEL_PREFIX = "servericon:" as const;

type Translator = ReturnType<typeof getTranslator>;

const INTERVAL_PRESETS = [2, 5, 10, 15, 30, 60] as const;

function clampIntervalMinutes(m: number): number {
  return Math.min(SERVER_ICON_MAX_INTERVAL_MINUTES, Math.max(SERVER_ICON_MIN_INTERVAL_MINUTES, m));
}

function defaultDoc(guildId: string): ServerIconRotationDoc {
  return {
    guildId,
    enabled: false,
    intervalMinutes: SERVER_ICON_DEFAULT_INTERVAL_MINUTES,
    cursor: 0,
    lastRotationAt: null,
    images: [],
  };
}

export async function buildServerIconPanel(
  guild: Guild,
  t: Translator,
  imageIndex = 0,
): Promise<Pick<InteractionReplyOptions, "components" | "embeds">> {
  const raw = await getServerIconRotation(guild.id);
  const doc = raw ?? defaultDoc(guild.id);

  const embed = createDefaultEmbed({ color: colors.info });
  embed.setTitle(t("servericonPanelTitle"));

  const rotationLine = doc.enabled ? t("servericonPanelRotationOn") : t("servericonPanelRotationOff");
  const intervalLine = t("servericonPanelIntervalLine", { minutes: doc.intervalMinutes });
  const libraryLine = t("servericonPanelLibraryLine", { count: doc.images.length, max: SERVER_ICON_MAX_IMAGES });

  const rows: ActionRowBuilder[] = [];

  if (doc.images.length === 0) {
    embed.setDescription([rotationLine, intervalLine, libraryLine, "", t("servericonPanelEmpty")].join("\n"));
  } else {
    // Clamp index defensively in case images were removed since last render
    const idx = Math.max(0, Math.min(imageIndex, doc.images.length - 1));
    const img = doc.images[idx]!;
    const label = img.label ?? t("servericonPanelNoLabel");

    embed.setDescription(
      [
        rotationLine,
        intervalLine,
        libraryLine,
        "",
        t("servericonPanelCounter", { current: idx + 1, total: doc.images.length, label }),
        t("servericonPanelAddedBy", { userId: img.addedByUserId }),
      ].join("\n"),
    );

    embed.setImage(r2PublicUrl(img.r2Key));

    // Row 1 — navigation + toggle
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${SERVERICON_PANEL_PREFIX}prev:${idx}`)
          .setLabel(t("servericonPanelPrev"))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(idx === 0),
        new ButtonBuilder()
          .setCustomId(`${SERVERICON_PANEL_PREFIX}next:${idx}`)
          .setLabel(t("servericonPanelNext"))
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(idx === doc.images.length - 1),
        new ButtonBuilder()
          .setCustomId(`${SERVERICON_PANEL_PREFIX}remove:${idx}`)
          .setLabel(t("servericonPanelRemoveBtn"))
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`${SERVERICON_PANEL_PREFIX}toggle`)
          .setLabel(doc.enabled ? t("servericonPanelToggleOn") : t("servericonPanelToggleOff"))
          .setStyle(doc.enabled ? ButtonStyle.Success : ButtonStyle.Danger),
      ),
    );
  }

  // Row 2 — interval select menu (always present)
  const intervalSelect = new StringSelectMenuBuilder()
    .setCustomId(`${SERVERICON_PANEL_PREFIX}interval`)
    .setPlaceholder(t("servericonPanelSelectInterval"))
    .setMinValues(1)
    .setMaxValues(1);

  for (const m of INTERVAL_PRESETS) {
    if (m < SERVER_ICON_MIN_INTERVAL_MINUTES || m > SERVER_ICON_MAX_INTERVAL_MINUTES) continue;
    intervalSelect.addOptions({
      label: t("servericonPanelIntervalMinutes", { minutes: m }),
      value: String(m),
      default: doc.intervalMinutes === m,
    });
  }

  rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(intervalSelect));

  // Row 2 (empty state) — toggle button alone when there are no images
  if (doc.images.length === 0) {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${SERVERICON_PANEL_PREFIX}toggle`)
          .setLabel(doc.enabled ? t("servericonPanelToggleOn") : t("servericonPanelToggleOff"))
          .setStyle(doc.enabled ? ButtonStyle.Success : ButtonStyle.Danger),
      ),
    );
  }

  return {
    embeds: [embed],
    components: rows as InteractionReplyOptions["components"],
  };
}

export async function handleServerIconPanelInteraction(interaction: MessageComponentInteraction): Promise<void> {
  if (!interaction.customId.startsWith(SERVERICON_PANEL_PREFIX)) return;
  if (!interaction.inGuild() || !interaction.guild) return;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    const t = getTranslator(interaction.locale);
    await safeEphemeralReply(interaction, t("errorServericonNoPanelPermission"));
    return;
  }

  const guild = interaction.guild;
  const t = getTranslator(interaction.locale);
  // Slice off the prefix to get e.g. "toggle", "interval", "prev:2", "next:0", "remove:1"
  const suffix = interaction.customId.slice(SERVERICON_PANEL_PREFIX.length);

  try {
    if (interaction.isButton()) {
      if (suffix === "toggle") {
        const current = await getServerIconRotation(guild.id);
        const wasEnabled = current?.enabled ?? false;
        await upsertServerIconRotation(guild.id, {
          enabled: !wasEnabled,
          ...(!wasEnabled ? { lastRotationAt: new Date() } : {}),
        });
        await interaction.update(await buildServerIconPanel(guild, t));
        return;
      }

      if (suffix.startsWith("prev:") || suffix.startsWith("next:")) {
        const isPrev = suffix.startsWith("prev:");
        const parsedIndex = Number.parseInt(suffix.slice(5), 10);
        const doc = await getServerIconRotation(guild.id);
        const total = doc?.images.length ?? 0;
        const current = Number.isFinite(parsedIndex) ? parsedIndex : 0;
        const newIndex = isPrev ? Math.max(0, current - 1) : Math.min(Math.max(0, total - 1), current + 1);
        await interaction.update(await buildServerIconPanel(guild, t, newIndex));
        return;
      }

      if (suffix.startsWith("remove:")) {
        const parsedIndex = Number.parseInt(suffix.slice(7), 10);
        const doc = await getServerIconRotation(guild.id);
        if (doc && Number.isFinite(parsedIndex)) {
          const entry = doc.images[parsedIndex];
          if (entry) {
            try {
              await r2DeleteObject(entry.r2Key);
            } catch {
              /* best effort */
            }
            await pullServerIconImageById(guild.id, entry.id);
          }
        }
        const remainingCount = Math.max(0, (doc?.images.length ?? 1) - 1);
        const safeIndex = Math.max(0, Math.min(Number.isFinite(parsedIndex) ? parsedIndex : 0, remainingCount - 1));
        await interaction.update(await buildServerIconPanel(guild, t, safeIndex));
        return;
      }
    }

    if (interaction.isStringSelectMenu() && suffix === "interval") {
      const rawMinutes = interaction.values[0];
      const minutes = rawMinutes ? Number.parseInt(rawMinutes, 10) : NaN;
      const clamped = clampIntervalMinutes(Number.isFinite(minutes) ? minutes : SERVER_ICON_DEFAULT_INTERVAL_MINUTES);
      await upsertServerIconRotation(guild.id, { intervalMinutes: clamped });
      await interaction.update(await buildServerIconPanel(guild, t));
      return;
    }
  } catch {
    await safeEphemeralReply(interaction, t("errorCommandFailed"));
  }
}
