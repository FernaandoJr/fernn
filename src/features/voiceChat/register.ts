import { ChannelType, Events, type Client, type VoiceChannel } from "discord.js"

import { handleVoiceChatRoomMessage } from "./roomChat.ts"

import {
	deleteVoiceChatChannel,
	getVoiceChatChannel,
} from "../../database/models/VoiceChatChannel.ts"
import { getVoiceChatSettings } from "../../database/models/VoiceChatSettings.ts"
import {
	cancelEmptyDelete,
	createTempVoiceChannel,
	deletingChannelIds,
	removeIfEmpty,
	scheduleEmptyChannelCheck,
} from "./channels.ts"
import { logVoiceEvent } from "./events.ts"

export function registerVoiceChatListeners(client: Client): void {
	client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
		const guild = newState.guild ?? oldState.guild
		if (!guild) return

		const settings = await getVoiceChatSettings(guild.id)
		if (!settings?.enabled || !settings.hubChannelId) return

		const joinedHub =
			newState.channelId === settings.hubChannelId &&
			oldState.channelId !== settings.hubChannelId

		if (joinedHub && newState.member) {
			await createTempVoiceChannel(newState.member, settings.hubChannelId)
			return
		}

		if (
			newState.channelId &&
			newState.channelId !== settings.hubChannelId &&
			oldState.channelId !== newState.channelId &&
			newState.member
		) {
			const joinedDoc = await getVoiceChatChannel(newState.channelId)
			if (joinedDoc) {
				const joinedChannel = guild.channels.cache.get(newState.channelId)
				if (joinedChannel?.type === ChannelType.GuildVoice) {
					await logVoiceEvent(guild.id, "member_joined", joinedDoc, {
						channel: joinedChannel,
						actorId: newState.member.id,
					})
				}
			}
		}

		const leftChannelId = oldState.channelId
		if (!leftChannelId) return

		const leftDoc = await getVoiceChatChannel(leftChannelId)
		if (!leftDoc) return

		const channel = guild.channels.cache.get(leftChannelId)
		if (channel?.type === ChannelType.GuildVoice) {
			if (newState.channelId === leftChannelId) {
				cancelEmptyDelete(leftChannelId)
			} else {
				scheduleEmptyChannelCheck(channel as VoiceChannel)
			}
		}
	})

	client.on(Events.MessageCreate, (message) => {
		void handleVoiceChatRoomMessage(message).catch((error) => {
			console.error("[voice-chat] MessageCreate:", error)
		})
	})

	client.on(Events.ChannelDelete, async (channel) => {
		if (channel.type !== ChannelType.GuildVoice) return
		if (deletingChannelIds.has(channel.id)) return

		const doc = await getVoiceChatChannel(channel.id)
		if (!doc) return
		await logVoiceEvent(channel.guildId!, "room_deleted", doc)
		await deleteVoiceChatChannel(channel.id)
	})
}
