import {
	InteractionContextType,
	PermissionFlagsBits,
	SlashCommandBuilder,
} from "discord.js"

import { findOwnedVoiceChannel } from "../../../database/models/VoiceChatChannel.ts"
import {
	buildVoiceChatAdminPanel,
	buildVoiceChatInfoPanel,
	buildVoiceChatOwnerPanel,
} from "../../../features/voiceChat/panel.ts"
import { botCanManageVoice } from "../../../features/voiceChat/channels.ts"
import { getTranslator } from "../../../i18n/index.ts"
import type { SlashCommand } from "../../../types/command.ts"
import { replyIfNotInGuild } from "../../moderation/guards.ts"

export const voiceChatCommand: SlashCommand = {
	data: new SlashCommandBuilder()
		.setName("voice-chat")
		.setDescription(
			"Configure dynamic voice channels or customize your personal voice room."
		)
		.setContexts(InteractionContextType.Guild),
	async execute(interaction) {
		const t = getTranslator(interaction.locale)
		if (!(await replyIfNotInGuild(interaction))) return

		const guild = interaction.guild!
		const canManage = interaction.memberPermissions?.has(
			PermissionFlagsBits.ManageGuild
		)

		if (canManage) {
			if (!botCanManageVoice(guild)) {
				await interaction.reply({
					content: t("errorVoicechatBotCannotManage"),
					ephemeral: true,
				})
				return
			}
			await interaction.reply({
				...(await buildVoiceChatAdminPanel(guild, t)),
				ephemeral: true,
			})
			return
		}

		const owned = await findOwnedVoiceChannel(guild.id, interaction.user.id)
		if (owned) {
			const panel = await buildVoiceChatOwnerPanel(
				guild,
				interaction.user.id,
				t
			)
			if (panel) {
				await interaction.reply({ ...panel, ephemeral: true })
				return
			}
		}

		await interaction.reply({
			...(await buildVoiceChatInfoPanel(guild, t)),
			ephemeral: true,
		})
	},
}
