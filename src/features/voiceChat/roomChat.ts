import { type Message } from "discord.js"

import { getVoiceChatChannel } from "../../database/models/VoiceChatChannel.ts"
import { getTranslator } from "../../i18n/index.ts"
import { buildVoiceChatOwnerPanel } from "./panel.ts"
import { resolveVoiceRoomChannelId } from "./voiceRoomContext.ts"

/** Owner messages in the room's voice text chat (case-insensitive, trimmed). */
const ROOM_INFO_TRIGGERS = new Set(["info", "!info", "?", "sala", "!sala"])

export async function handleVoiceChatRoomMessage(message: Message): Promise<void> {
	if (message.author.bot || !message.guild) return

	const voiceChannelId = resolveVoiceRoomChannelId(message.channel)
	if (!voiceChannelId) return

	const doc = await getVoiceChatChannel(voiceChannelId)
	if (!doc || message.author.id !== doc.ownerId) return

	const trigger = message.content.trim().toLowerCase()
	if (!ROOM_INFO_TRIGGERS.has(trigger)) return

	const t = getTranslator(message.guild.preferredLocale)
	const panel = await buildVoiceChatOwnerPanel(
		message.guild,
		message.author.id,
		t,
		voiceChannelId
	)
	if (!panel) return

	await message.reply(panel)
}
