import {
	ChannelType,
	PermissionFlagsBits,
	type Guild,
	type GuildMember,
	type VoiceChannel,
} from "discord.js"

import {
	deleteVoiceChatChannel,
	findOwnedVoiceChannel,
	getVoiceChatChannel,
	saveVoiceChatChannel,
	type VoiceChatChannelDoc,
} from "../../database/models/VoiceChatChannel.ts"
import { getTranslator } from "../../i18n/index.ts"
import { logVoiceEvent } from "./events.ts"

const EMPTY_DELETE_MS = 800

const pendingDeletes = new Map<string, ReturnType<typeof setTimeout>>()

export const deletingChannelIds = new Set<string>()

const creatingForOwner = new Set<string>()

function ownerCreateKey(guildId: string, ownerId: string): string {
	return `${guildId}:${ownerId}`
}

export function botCanManageVoice(guild: Guild): boolean {
	const me = guild.members.me
	if (!me) return false
	return me.permissions.has(
		PermissionFlagsBits.ManageChannels | PermissionFlagsBits.MoveMembers
	)
}

function buildOverwrites(
	guild: Guild,
	ownerId: string,
	allowedRoleIds: string[]
) {
	const rows = [
		{
			id: guild.roles.everyone.id,
			deny: PermissionFlagsBits.ViewChannel,
		},
		{
			id: ownerId,
			allow:
				PermissionFlagsBits.ViewChannel |
				PermissionFlagsBits.Connect |
				PermissionFlagsBits.ManageChannels |
				PermissionFlagsBits.MoveMembers,
		},
	]

	for (const roleId of allowedRoleIds) {
		rows.push({
			id: roleId,
			allow: PermissionFlagsBits.ViewChannel | PermissionFlagsBits.Connect,
		})
	}

	return rows
}

export async function applyVoiceChannelSettings(
	channel: VoiceChannel,
	doc: VoiceChatChannelDoc
): Promise<void> {
	await channel.edit({
		name: doc.name.slice(0, 100),
		userLimit: doc.userLimit,
		permissionOverwrites: buildOverwrites(
			channel.guild,
			doc.ownerId,
			doc.allowedRoleIds
		),
	})
}

export async function createTempVoiceChannel(
	member: GuildMember,
	hubChannelId: string
): Promise<VoiceChannel | null> {
	const guild = member.guild
	if (!botCanManageVoice(guild)) return null

	const hub = guild.channels.cache.get(hubChannelId)
	if (!hub || hub.type !== ChannelType.GuildVoice) return null

	const createKey = ownerCreateKey(guild.id, member.id)
	if (creatingForOwner.has(createKey)) return null

	creatingForOwner.add(createKey)
	try {
		const existing = await findOwnedVoiceChannel(guild.id, member.id)
		if (existing) {
			const cached = guild.channels.cache.get(existing.channelId)
			if (cached?.type === ChannelType.GuildVoice) {
				await member.voice.setChannel(cached).catch(() => {})
				return cached
			}
			await deleteVoiceChatChannel(existing.channelId)
		}

		const t = getTranslator(guild.preferredLocale ?? undefined)
		const name = t("voicechatDefaultChannelName", {
			name: member.displayName.slice(0, 80),
		})

		const doc: VoiceChatChannelDoc = {
			channelId: "",
			guildId: guild.id,
			ownerId: member.id,
			hubChannelId,
			name,
			userLimit: 0,
			allowedRoleIds: [],
		}

		const channel = await guild.channels.create({
			name,
			type: ChannelType.GuildVoice,
			parent: hub.parentId,
			userLimit: 0,
			permissionOverwrites: buildOverwrites(guild, member.id, []),
			reason: `Dynamic voice for ${member.user.tag}`,
		})

		doc.channelId = channel.id
		await saveVoiceChatChannel(doc)
		await logVoiceEvent(guild.id, "room_created", doc, {
			channel,
			actorId: member.id,
		})
		await member.voice.setChannel(channel).catch(() => {})

		return channel
	} finally {
		creatingForOwner.delete(createKey)
	}
}

export function scheduleEmptyChannelCheck(channel: VoiceChannel): void {
	const existing = pendingDeletes.get(channel.id)
	if (existing) clearTimeout(existing)

	pendingDeletes.set(
		channel.id,
		setTimeout(() => {
			pendingDeletes.delete(channel.id)
			void removeIfEmpty(channel)
		}, EMPTY_DELETE_MS)
	)
}

export async function removeIfEmpty(channel: VoiceChannel): Promise<void> {
	if (channel.members.size > 0) return

	const channelId = channel.id
	if (deletingChannelIds.has(channelId)) return

	deletingChannelIds.add(channelId)
	try {
		let deleted = false
		try {
			await channel.delete("Dynamic voice channel empty")
			deleted = true
		} catch (error: unknown) {
			const code =
				error && typeof error === "object" && "code" in error
					? (error as { code: number }).code
					: undefined
			if (code === 10003) {
				deleted = true
			}
		}

		if (!deleted) return

		const doc = await getVoiceChatChannel(channelId)
		if (doc) {
			await logVoiceEvent(channel.guild.id, "room_deleted", doc, { channel })
			await deleteVoiceChatChannel(channelId)
		}
	} finally {
		deletingChannelIds.delete(channelId)
	}
}

export function cancelEmptyDelete(channelId: string): void {
	const t = pendingDeletes.get(channelId)
	if (t) {
		clearTimeout(t)
		pendingDeletes.delete(channelId)
	}
}
