import {
	ChannelType,
	type Guild,
	type MessageComponentInteraction,
	type ModalSubmitInteraction,
	type TextBasedChannel,
} from "discord.js"

/** Voice channel id when the user is in that room's text chat (voice channel or its thread). */
export function resolveVoiceRoomChannelId(
	channel: TextBasedChannel
): string | null {
	if (channel.type === ChannelType.GuildVoice) {
		return channel.id
	}
	if (channel.isThread()) {
		const parent = channel.parent
		if (parent?.type === ChannelType.GuildVoice) {
			return parent.id
		}
	}
	return null
}

export function resolveVoiceRoomChannelIdFromGuild(
	guild: Guild,
	channelId: string
): string | null {
	const channel = guild.channels.cache.get(channelId)
	if (!channel?.isTextBased()) return null
	return resolveVoiceRoomChannelId(channel)
}

/** Owner panel controls only from the room's text chat (or a thread under that voice channel). */
export function isVoiceRoomControlContext(
	interaction: MessageComponentInteraction | ModalSubmitInteraction,
	roomChannelId: string
): boolean {
	if (interaction.message?.channelId === roomChannelId) return true
	if (interaction.channelId === roomChannelId) return true
	if (interaction.channel?.isTextBased()) {
		const voiceId = resolveVoiceRoomChannelId(interaction.channel)
		if (voiceId === roomChannelId) return true
	}
	if (interaction.guild && interaction.message?.channelId) {
		const voiceId = resolveVoiceRoomChannelIdFromGuild(
			interaction.guild,
			interaction.message.channelId
		)
		if (voiceId === roomChannelId) return true
	}
	return false
}
