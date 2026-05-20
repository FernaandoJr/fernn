import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	MessageFlags,
	ModalBuilder,
	PermissionFlagsBits,
	RoleSelectMenuBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	type Guild,
	type InteractionReplyOptions,
	type MessageComponentInteraction,
	type ModalSubmitInteraction,
} from "discord.js"

import {
	countActiveVoiceChannels,
	findOwnedVoiceChannel,
	getVoiceChatChannel,
	updateVoiceChatChannel,
} from "../../database/models/VoiceChatChannel.ts"
import {
	disableVoiceChat,
	getVoiceChatSettings,
	setVoiceChatHub,
} from "../../database/models/VoiceChatSettings.ts"
import { colors } from "../../constants/colors.ts"
import { getTranslator } from "../../i18n/index.ts"
import { createDefaultEmbed, safeEphemeralReply } from "../../utils/defaultEmbed.ts"
import {
	applyVoiceChannelSettings,
	botCanManageVoice,
} from "./channels.ts"
import { logVoiceEvent } from "./events.ts"
import { isVoiceRoomControlContext } from "./voiceRoomContext.ts"

export const VOICECHAT_PANEL_PREFIX = "voicechat:" as const

const LIMIT_OPTIONS = ["0", "2", "3", "5", "10", "15", "20"] as const

type Translator = ReturnType<typeof getTranslator>

export async function buildVoiceChatAdminPanel(
	guild: Guild,
	t: Translator
): Promise<Pick<InteractionReplyOptions, "components" | "embeds">> {
	const settings = await getVoiceChatSettings(guild.id)
	const active = await countActiveVoiceChannels(guild.id)
	const hubMention = settings?.hubChannelId
		? `<#${settings.hubChannelId}>`
		: t("voicechatPanelHubUnset")

	const status = settings?.enabled
		? t("voicechatPanelStatusOn")
		: t("voicechatPanelStatusOff")

	const description = [
		status,
		"",
		t("voicechatPanelHubLine", { hub: hubMention }),
		t("voicechatPanelActiveLine", { count: active }),
		"",
		t("voicechatPanelHowItWorks"),
	].join("\n")

	const embed = createDefaultEmbed({
		color: colors.info,
		title: t("voicechatPanelAdminTitle"),
		description,
	})

	const channelSelect = new ChannelSelectMenuBuilder()
		.setCustomId(`${VOICECHAT_PANEL_PREFIX}hub`)
		.setPlaceholder(t("voicechatPanelSelectHub"))
		.setChannelTypes(ChannelType.GuildVoice)
		.setMinValues(1)
		.setMaxValues(1)

	if (settings?.hubChannelId) {
		channelSelect.setDefaultChannels(settings.hubChannelId)
	}

	const rows: ActionRowBuilder[] = [
		new ActionRowBuilder().addComponents(channelSelect),
	]

	if (settings?.enabled) {
		rows.push(
			new ActionRowBuilder().addComponents(
				new ButtonBuilder()
					.setCustomId(`${VOICECHAT_PANEL_PREFIX}disable`)
					.setLabel(t("voicechatPanelDisableButton"))
					.setStyle(ButtonStyle.Danger)
			)
		)
	}

	return {
		embeds: [embed],
		components: rows as InteractionReplyOptions["components"],
	}
}

export async function buildVoiceChatInfoPanel(
	guild: Guild,
	t: Translator
): Promise<Pick<InteractionReplyOptions, "components" | "embeds">> {
	const settings = await getVoiceChatSettings(guild.id)
	const hubMention = settings?.hubChannelId
		? `<#${settings.hubChannelId}>`
		: t("voicechatPanelHubUnset")

	const description = settings?.enabled
		? [
				t("voicechatPanelInfoEnabled", { hub: hubMention }),
				"",
				t("voicechatPanelInfoSteps"),
			].join("\n")
		: t("voicechatPanelInfoDisabled")

	const embed = createDefaultEmbed({
		color: colors.info,
		title: t("voicechatPanelInfoTitle"),
		description,
	})

	return { embeds: [embed], components: [] }
}

export async function buildVoiceChatOwnerPanel(
	guild: Guild,
	ownerId: string,
	t: Translator,
	voiceChannelId?: string
): Promise<Pick<InteractionReplyOptions, "components" | "embeds"> | null> {
	const doc = voiceChannelId
		? await getVoiceChatChannel(voiceChannelId)
		: await findOwnedVoiceChannel(guild.id, ownerId)
	if (!doc || doc.ownerId !== ownerId) return null

	const channel = guild.channels.cache.get(doc.channelId)
	const limitLabel =
		doc.userLimit === 0
			? t("voicechatPanelLimitUnlimited")
			: String(doc.userLimit)

	const rolesLine =
		doc.allowedRoleIds.length === 0
			? t("voicechatPanelRolesEveryone")
			: doc.allowedRoleIds.map((id) => `<@&${id}>`).join(", ")

	const description = [
		t("voicechatPanelOwnerChannel", {
			channel: channel ? `<#${doc.channelId}>` : doc.name,
		}),
		t("voicechatPanelOwnerLimit", { limit: limitLabel }),
		t("voicechatPanelOwnerRoles", { roles: rolesLine }),
		"",
		t("voicechatPanelOwnerHint"),
	].join("\n")

	const embed = createDefaultEmbed({
		color: colors.primary,
		title: t("voicechatPanelOwnerTitle"),
		description,
	})

	const limitSelect = new StringSelectMenuBuilder()
		.setCustomId(`${VOICECHAT_PANEL_PREFIX}limit`)
		.setPlaceholder(t("voicechatPanelSelectLimit"))
		.addOptions(
			LIMIT_OPTIONS.map((value) => ({
				label:
					value === "0"
						? t("voicechatPanelLimitUnlimited")
						: t("voicechatPanelLimitUsers", { count: value }),
				value,
				default: String(doc.userLimit) === value,
			}))
		)

	const rows: ActionRowBuilder[] = [
		new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setCustomId(`${VOICECHAT_PANEL_PREFIX}rename`)
				.setLabel(t("voicechatPanelRenameButton"))
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder()
				.setCustomId(`${VOICECHAT_PANEL_PREFIX}refresh`)
				.setLabel(t("voicechatPanelRefreshButton"))
				.setStyle(ButtonStyle.Secondary)
		),
		new ActionRowBuilder().addComponents(limitSelect),
	]

	const member = await guild.members.fetch(ownerId).catch(() => null)
	const canPickRoles =
		member?.permissions.has(PermissionFlagsBits.ManageRoles) ||
		member?.permissions.has(PermissionFlagsBits.ManageChannels)

	if (canPickRoles) {
		const roleSelect = new RoleSelectMenuBuilder()
			.setCustomId(`${VOICECHAT_PANEL_PREFIX}roles`)
			.setPlaceholder(t("voicechatPanelSelectRoles"))
			.setMinValues(0)
			.setMaxValues(10)

		if (doc.allowedRoleIds.length > 0) {
			roleSelect.setDefaultRoles(...doc.allowedRoleIds)
		}

		rows.push(new ActionRowBuilder().addComponents(roleSelect))
	}

	return {
		embeds: [embed],
		components: rows as InteractionReplyOptions["components"],
	}
}

export function buildRenameModal(
	channelName: string,
	t: Translator
): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(`${VOICECHAT_PANEL_PREFIX}rename-modal`)
		.setTitle(t("voicechatRenameModalTitle"))
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId("name")
					.setLabel(t("voicechatRenameModalLabel"))
					.setStyle(TextInputStyle.Short)
					.setMinLength(1)
					.setMaxLength(100)
					.setRequired(true)
					.setValue(channelName.slice(0, 100))
			)
		)
}

type OwnerChannelContext = {
	doc: NonNullable<Awaited<ReturnType<typeof findOwnedVoiceChannel>>>
	channel: NonNullable<ReturnType<Guild["channels"]["cache"]["get"]>>
}

async function ownerChannelForInteraction(
	interaction: MessageComponentInteraction | ModalSubmitInteraction
): Promise<OwnerChannelContext | "not_owner" | "wrong_channel"> {
	if (!interaction.inGuild() || !interaction.guild) return "not_owner"
	const doc = await findOwnedVoiceChannel(interaction.guild.id, interaction.user.id)
	if (!doc) return "not_owner"
	if (!isVoiceRoomControlContext(interaction, doc.channelId)) return "wrong_channel"
	const channel = interaction.guild.channels.cache.get(doc.channelId)
	if (!channel || channel.type !== ChannelType.GuildVoice) return "not_owner"
	return { doc, channel }
}

async function replyIfNotOwnerInRoomChat(
	interaction: MessageComponentInteraction | ModalSubmitInteraction,
	owned: OwnerChannelContext | "not_owner" | "wrong_channel",
	t: ReturnType<typeof getTranslator>
): Promise<boolean> {
	if (owned === "not_owner") {
		await safeEphemeralReply(interaction, t("errorVoicechatNotOwner"))
		return false
	}
	if (owned === "wrong_channel") {
		await safeEphemeralReply(interaction, t("errorVoicechatUseRoomChat"))
		return false
	}
	return true
}

export async function handleVoiceChatPanelInteraction(
	interaction: MessageComponentInteraction
): Promise<void> {
	if (!interaction.customId.startsWith(VOICECHAT_PANEL_PREFIX)) return
	if (!interaction.inGuild() || !interaction.guild) return

	const guild = interaction.guild
	const t = getTranslator(interaction.locale)

	try {
		if (
			interaction.isChannelSelectMenu() &&
			interaction.customId === `${VOICECHAT_PANEL_PREFIX}hub`
		) {
			if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
				await safeEphemeralReply(interaction, t("errorVoicechatNoPermission"))
				return
			}
			if (!botCanManageVoice(guild)) {
				await safeEphemeralReply(interaction, t("errorVoicechatBotCannotManage"))
				return
			}
			const hubId = interaction.values[0]
			if (!hubId) return
			await setVoiceChatHub(guild.id, hubId)
			await interaction.update(await buildVoiceChatAdminPanel(guild, t))
			return
		}

		if (
			interaction.isButton() &&
			interaction.customId === `${VOICECHAT_PANEL_PREFIX}disable`
		) {
			if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
				await safeEphemeralReply(interaction, t("errorVoicechatNoPermission"))
				return
			}
			await disableVoiceChat(guild.id)
			await interaction.update({
				content: t("voicechatDisableSuccess"),
				embeds: [],
				components: [],
			})
			return
		}

		if (
			interaction.isButton() &&
			interaction.customId === `${VOICECHAT_PANEL_PREFIX}rename`
		) {
			const owned = await ownerChannelForInteraction(interaction)
			if (!(await replyIfNotOwnerInRoomChat(interaction, owned, t))) return
			await interaction.showModal(buildRenameModal(owned.doc.name, t))
			return
		}

		if (
			interaction.isButton() &&
			interaction.customId === `${VOICECHAT_PANEL_PREFIX}refresh`
		) {
			const owned = await ownerChannelForInteraction(interaction)
			if (!(await replyIfNotOwnerInRoomChat(interaction, owned, t))) return
			const panel = await buildVoiceChatOwnerPanel(
				guild,
				interaction.user.id,
				t
			)
			if (panel) await interaction.update(panel)
			return
		}

		if (
			interaction.isStringSelectMenu() &&
			interaction.customId === `${VOICECHAT_PANEL_PREFIX}limit`
		) {
			const owned = await ownerChannelForInteraction(interaction)
			if (!(await replyIfNotOwnerInRoomChat(interaction, owned, t))) return
			const userLimit = Number.parseInt(interaction.values[0] ?? "0", 10)
			const updated = await updateVoiceChatChannel(owned.channel.id, {
				userLimit: Number.isFinite(userLimit) ? userLimit : 0,
			})
			if (updated) {
				await applyVoiceChannelSettings(owned.channel, updated)
				await logVoiceEvent(guild.id, "limit_changed", updated, {
					channel: owned.channel,
					actorId: interaction.user.id,
				})
			}
			const panel = await buildVoiceChatOwnerPanel(
				guild,
				interaction.user.id,
				t
			)
			if (panel) await interaction.update(panel)
			return
		}

		if (
			interaction.isRoleSelectMenu() &&
			interaction.customId === `${VOICECHAT_PANEL_PREFIX}roles`
		) {
			const owned = await ownerChannelForInteraction(interaction)
			if (!(await replyIfNotOwnerInRoomChat(interaction, owned, t))) return
			const allowedRoleIds = interaction.values
			const updated = await updateVoiceChatChannel(owned.channel.id, {
				allowedRoleIds,
			})
			if (updated) {
				await applyVoiceChannelSettings(owned.channel, updated)
				await logVoiceEvent(guild.id, "roles_changed", updated, {
					channel: owned.channel,
					actorId: interaction.user.id,
				})
			}
			const panel = await buildVoiceChatOwnerPanel(
				guild,
				interaction.user.id,
				t
			)
			if (panel) await interaction.update(panel)
		}
	} catch {
		await safeEphemeralReply(interaction, t("errorCommandFailed"))
	}
}

export async function handleVoiceChatModal(
	interaction: ModalSubmitInteraction
): Promise<void> {
	if (interaction.customId !== `${VOICECHAT_PANEL_PREFIX}rename-modal`) return
	if (!interaction.inGuild() || !interaction.guild) return

	const t = getTranslator(interaction.locale)
	const owned = await ownerChannelForInteraction(interaction)
	if (owned === "not_owner" || owned === "wrong_channel") {
		await interaction.reply({
			content: t(
				owned === "wrong_channel"
					? "errorVoicechatUseRoomChat"
					: "errorVoicechatNotOwner"
			),
			flags: MessageFlags.Ephemeral,
		})
		return
	}

	const name = interaction.fields.getTextInputValue("name").trim()
	if (!name) {
		await interaction.reply({
			content: t("errorVoicechatInvalidName"),
			flags: MessageFlags.Ephemeral,
		})
		return
	}

	const previousName = owned.doc.name
	const updated = await updateVoiceChatChannel(owned.channel.id, { name })
	if (updated) {
		await applyVoiceChannelSettings(owned.channel, updated)
		await logVoiceEvent(interaction.guild.id, "room_renamed", updated, {
			channel: owned.channel,
			actorId: interaction.user.id,
			previousName,
		})
	}

	await interaction.reply({
		content: t("voicechatRenameSuccess"),
		flags: MessageFlags.Ephemeral,
	})
}
