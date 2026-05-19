import mongoose, { type Document, Schema } from "mongoose"

export type VoiceChatEventType =
	| "room_created"
	| "room_deleted"
	| "room_renamed"
	| "limit_changed"
	| "roles_changed"
	| "member_joined"

export type VoiceChatEventSnapshot = {
	channelId: string
	ownerId: string
	name: string
	userLimit: number
	allowedRoleIds: string[]
	memberCount?: number
}

export type VoiceChatEventDoc = {
	guildId: string
	channelId: string
	type: VoiceChatEventType
	ownerId: string
	actorId?: string
	snapshot: VoiceChatEventSnapshot
	previousName?: string
}

type VoiceChatEventDocument = VoiceChatEventDoc &
	Document & {
		createdAt?: Date
	}

const VoiceChatEventSchema = new Schema(
	{
		guildId: { type: String, required: true, index: true },
		channelId: { type: String, required: true, index: true },
		type: {
			type: String,
			required: true,
			enum: [
				"room_created",
				"room_deleted",
				"room_renamed",
				"limit_changed",
				"roles_changed",
				"member_joined",
			],
		},
		ownerId: { type: String, required: true, index: true },
		actorId: { type: String, default: null },
		snapshot: {
			channelId: String,
			ownerId: String,
			name: String,
			userLimit: Number,
			allowedRoleIds: [String],
			memberCount: Number,
		},
		previousName: { type: String, default: null },
	},
	{ timestamps: { createdAt: true, updatedAt: false }, collection: "voicechatevents" }
)

VoiceChatEventSchema.index({ guildId: 1, createdAt: -1 })

export const VoiceChatEventModel =
	(mongoose.models.VoiceChatEvent as
		| mongoose.Model<VoiceChatEventDocument>
		| undefined) ??
	mongoose.model<VoiceChatEventDocument>("VoiceChatEvent", VoiceChatEventSchema)

export async function recordVoiceChatEvent(
	event: VoiceChatEventDoc
): Promise<void> {
	await VoiceChatEventModel.create(event)
}

export async function listVoiceChatEvents(
	guildId: string,
	options: { limit?: number; before?: Date } = {}
): Promise<(VoiceChatEventDoc & { createdAt: Date })[]> {
	const limit = Math.min(options.limit ?? 50, 100)
	const filter: Record<string, unknown> = { guildId }
	if (options.before) {
		filter.createdAt = { $lt: options.before }
	}

	const docs = await VoiceChatEventModel.find(filter)
		.sort({ createdAt: -1 })
		.limit(limit)
		.lean()
		.exec()

	return docs.map((doc) => ({
		guildId: doc.guildId,
		channelId: doc.channelId,
		type: doc.type as VoiceChatEventType,
		ownerId: doc.ownerId,
		actorId: doc.actorId ?? undefined,
		snapshot: {
			channelId: doc.snapshot.channelId,
			ownerId: doc.snapshot.ownerId,
			name: doc.snapshot.name,
			userLimit: doc.snapshot.userLimit,
			allowedRoleIds: doc.snapshot.allowedRoleIds ?? [],
			memberCount: doc.snapshot.memberCount,
		},
		previousName: doc.previousName ?? undefined,
		createdAt: doc.createdAt!,
	}))
}
