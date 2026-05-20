import {
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
	SlashCommandBuilder,
} from "discord.js"

import {
	findOwnedVoiceChannel,
	getVoiceChatChannel,
} from "../../../database/models/VoiceChatChannel.ts"
import { botCanManageVoice } from "../../../features/voiceChat/channels.ts"
import {
	buildVoiceChatAdminPanel,
	buildVoiceChatInfoPanel,
	buildVoiceChatOwnerPanel,
} from "../../../features/voiceChat/panel.ts"
import { resolveVoiceRoomChannelId } from "../../../features/voiceChat/voiceRoomContext.ts"
import { getTranslator } from "../../../i18n/index.ts"
import type { SlashCommand } from "../../../types/command.ts"
import { replyIfNotInGuild } from "../../../utils/interactionGuards.ts"

export const voiceChatCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName("voice-chat")
		.setDescription("Configure dynamic voice channels (server admins).")
		.setContexts(InteractionContextType.Guild),
	async execute(interaction) {
		const t = getTranslator(interaction.locale)
		if (!(await replyIfNotInGuild(interaction))) return

		const guild = interaction.guild!

		if (interaction.channel?.isTextBased()) {
			const roomVoiceId = resolveVoiceRoomChannelId(interaction.channel)
			if (roomVoiceId) {
				const roomDoc = await getVoiceChatChannel(roomVoiceId)
				if (roomDoc?.ownerId === interaction.user.id) {
					const panel = await buildVoiceChatOwnerPanel(
						guild,
						interaction.user.id,
						t,
						roomVoiceId
					)
					if (panel) {
						await interaction.reply(panel)
						return
					}
				}
			}
		}

		const canManage = interaction.memberPermissions?.has(
			PermissionFlagsBits.ManageGuild
		)

		if (canManage) {
			if (!botCanManageVoice(guild)) {
				await interaction.reply({
					content: t("errorVoicechatBotCannotManage"),
					flags: MessageFlags.Ephemeral,
				})
				return
			}
			await interaction.reply({
				...(await buildVoiceChatAdminPanel(guild, t)),
				flags: MessageFlags.Ephemeral,
			})
			return
		}

		const owned = await findOwnedVoiceChannel(guild.id, interaction.user.id)
		if (owned) {
			await interaction.reply({
				content: t("voicechatCommandUseRoomChat", {
					channel: `<#${owned.channelId}>`,
				}),
				flags: MessageFlags.Ephemeral,
			})
			return
		}

		await interaction.reply({
			...(await buildVoiceChatInfoPanel(guild, t)),
			flags: MessageFlags.Ephemeral,
		})
	},
}
