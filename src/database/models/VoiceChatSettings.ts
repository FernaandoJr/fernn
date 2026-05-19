import mongoose, { type Document, Schema } from "mongoose"

export type VoiceChatSettingsDoc = {
	guildId: string
	hubChannelId: string | null
	enabled: boolean
}

type VoiceChatSettingsDocument = VoiceChatSettingsDoc &
	Document & {
		createdAt?: Date
		updatedAt?: Date
	}

const VoiceChatSettingsSchema = new Schema(
	{
		guildId: { type: String, required: true, unique: true, index: true },
		hubChannelId: { type: String, default: null },
		enabled: { type: Boolean, default: false },
	},
	{ timestamps: true, collection: "voicechatsettings" }
)

export const VoiceChatSettingsModel =
	(mongoose.models.VoiceChatSettings as
		| mongoose.Model<VoiceChatSettingsDocument>
		| undefined) ??
	mongoose.model<VoiceChatSettingsDocument>(
		"VoiceChatSettings",
		VoiceChatSettingsSchema
	)

export async function getVoiceChatSettings(
	guildId: string
): Promise<VoiceChatSettingsDoc | null> {
	const doc = await VoiceChatSettingsModel.findOne({ guildId }).lean().exec()
	if (!doc) return null
	return {
		guildId: doc.guildId,
		hubChannelId: doc.hubChannelId,
		enabled: doc.enabled,
	}
}

export async function setVoiceChatHub(
	guildId: string,
	hubChannelId: string
): Promise<VoiceChatSettingsDoc> {
	const updated = await VoiceChatSettingsModel.findOneAndUpdate(
		{ guildId },
		{ $set: { hubChannelId, enabled: true } },
		{ new: true, upsert: true }
	)
		.lean()
		.exec()

	return {
		guildId: updated!.guildId,
		hubChannelId: updated!.hubChannelId,
		enabled: updated!.enabled,
	}
}

export async function disableVoiceChat(guildId: string): Promise<void> {
	await VoiceChatSettingsModel.updateOne(
		{ guildId },
		{ $set: { hubChannelId: null, enabled: false } }
	).exec()
}
