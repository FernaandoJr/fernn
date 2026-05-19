import mongoose, { type Document, Schema } from "mongoose"

export type VoiceChatChannelDoc = {
	channelId: string
	guildId: string
	ownerId: string
	hubChannelId: string
	name: string
	userLimit: number
	allowedRoleIds: string[]
}

type VoiceChatChannelDocument = VoiceChatChannelDoc &
	Document & {
		createdAt?: Date
		updatedAt?: Date
	}

const VoiceChatChannelSchema = new Schema(
	{
		channelId: { type: String, required: true, unique: true, index: true },
		guildId: { type: String, required: true, index: true },
		ownerId: { type: String, required: true, index: true },
		hubChannelId: { type: String, required: true },
		name: { type: String, required: true },
		userLimit: { type: Number, default: 0 },
		allowedRoleIds: { type: [String], default: [] },
	},
	{ timestamps: true, collection: "voicechatchannels" }
)

VoiceChatChannelSchema.index({ guildId: 1, ownerId: 1 })

export const VoiceChatChannelModel =
	(mongoose.models.VoiceChatChannel as
		| mongoose.Model<VoiceChatChannelDocument>
		| undefined) ??
	mongoose.model<VoiceChatChannelDocument>(
		"VoiceChatChannel",
		VoiceChatChannelSchema
	)

export async function getVoiceChatChannel(
	channelId: string
): Promise<VoiceChatChannelDoc | null> {
	const doc = await VoiceChatChannelModel.findOne({ channelId }).lean().exec()
	if (!doc) return null
	return {
		channelId: doc.channelId,
		guildId: doc.guildId,
		ownerId: doc.ownerId,
		hubChannelId: doc.hubChannelId,
		name: doc.name,
		userLimit: doc.userLimit,
		allowedRoleIds: doc.allowedRoleIds ?? [],
	}
}

export async function findOwnedVoiceChannel(
	guildId: string,
	ownerId: string
): Promise<VoiceChatChannelDoc | null> {
	const doc = await VoiceChatChannelModel.findOne({ guildId, ownerId })
		.sort({ createdAt: -1 })
		.lean()
		.exec()
	if (!doc) return null
	return {
		channelId: doc.channelId,
		guildId: doc.guildId,
		ownerId: doc.ownerId,
		hubChannelId: doc.hubChannelId,
		name: doc.name,
		userLimit: doc.userLimit,
		allowedRoleIds: doc.allowedRoleIds ?? [],
	}
}

export async function saveVoiceChatChannel(
	data: VoiceChatChannelDoc
): Promise<void> {
	await VoiceChatChannelModel.findOneAndUpdate(
		{ channelId: data.channelId },
		{ $set: data },
		{ upsert: true }
	).exec()
}

export async function updateVoiceChatChannel(
	channelId: string,
	patch: Partial<
		Pick<VoiceChatChannelDoc, "name" | "userLimit" | "allowedRoleIds">
	>
): Promise<VoiceChatChannelDoc | null> {
	const updated = await VoiceChatChannelModel.findOneAndUpdate(
		{ channelId },
		{ $set: patch },
		{ new: true }
	)
		.lean()
		.exec()
	if (!updated) return null
	return {
		channelId: updated.channelId,
		guildId: updated.guildId,
		ownerId: updated.ownerId,
		hubChannelId: updated.hubChannelId,
		name: updated.name,
		userLimit: updated.userLimit,
		allowedRoleIds: updated.allowedRoleIds ?? [],
	}
}

export async function deleteVoiceChatChannel(channelId: string): Promise<void> {
	await VoiceChatChannelModel.deleteOne({ channelId }).exec()
}

export async function countActiveVoiceChannels(guildId: string): Promise<number> {
	return VoiceChatChannelModel.countDocuments({ guildId }).exec()
}

export async function listVoiceChannelsForGuild(
	guildId: string,
	limit = 25
): Promise<VoiceChatChannelDoc[]> {
	const docs = await VoiceChatChannelModel.find({ guildId })
		.sort({ createdAt: -1 })
		.limit(limit)
		.lean()
		.exec()
	return docs.map((doc) => ({
		channelId: doc.channelId,
		guildId: doc.guildId,
		ownerId: doc.ownerId,
		hubChannelId: doc.hubChannelId,
		name: doc.name,
		userLimit: doc.userLimit,
		allowedRoleIds: doc.allowedRoleIds ?? [],
	}))
}
