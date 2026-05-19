import type { VoiceChannel } from "discord.js"

import {
	recordVoiceChatEvent,
	type VoiceChatEventSnapshot,
	type VoiceChatEventType,
} from "../../database/models/VoiceChatEvent.ts"
import type { VoiceChatChannelDoc } from "../../database/models/VoiceChatChannel.ts"

function snapshotFromDoc(
	doc: VoiceChatChannelDoc,
	channel?: VoiceChannel
): VoiceChatEventSnapshot {
	return {
		channelId: doc.channelId,
		ownerId: doc.ownerId,
		name: doc.name,
		userLimit: doc.userLimit,
		allowedRoleIds: doc.allowedRoleIds,
		memberCount: channel?.members.size,
	}
}

export async function logVoiceEvent(
	guildId: string,
	type: VoiceChatEventType,
	doc: VoiceChatChannelDoc,
	options?: {
		channel?: VoiceChannel
		actorId?: string
		previousName?: string
	}
): Promise<void> {
	await recordVoiceChatEvent({
		guildId,
		channelId: doc.channelId,
		type,
		ownerId: doc.ownerId,
		actorId: options?.actorId,
		snapshot: snapshotFromDoc(doc, options?.channel),
		previousName: options?.previousName,
	})
}
