import chalk from "chalk"
import mongoose from "mongoose"
import { Client, Events, GatewayIntentBits } from "discord.js"

import { commandMap } from "./commands/index.ts"
import { config } from "./config.ts"
import { connectDatabase } from "./database/connect.ts"
import {
	handleServerIconPanelInteraction,
	SERVERICON_PANEL_PREFIX,
} from "./features/serverIcon/panel.ts"
import {
	handleServerLogPanelInteraction,
	SERVERLOG_PANEL_PREFIX,
} from "./features/serverLog/panel.ts"
import { registerServerLogListeners } from "./features/serverLog/register.ts"
import {
	handleVoiceChatModal,
	handleVoiceChatPanelInteraction,
	VOICECHAT_PANEL_PREFIX,
} from "./features/voiceChat/panel.ts"
import { registerVoiceChatListeners } from "./features/voiceChat/register.ts"
import { getTranslator, initializeI18n } from "./i18n/index.ts"
import { safeEphemeralReply } from "./utils/defaultEmbed.ts"
import {
	logChatCommandExecuted,
	logChatCommandFailed,
} from "./utils/interactionLog.ts"
import { startServerIconRotationScheduler } from "./features/serverIcon/scheduler.ts"
import { startPresenceCycle } from "./utils/startPresenceCycle.ts"

const client = new Client({
	intents: [
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildVoiceStates,
		GatewayIntentBits.GuildMembers,
		GatewayIntentBits.GuildModeration,
		GatewayIntentBits.GuildMessages,
	],
})

let stopPresence: (() => void) | undefined
let stopScheduler: (() => void) | undefined

async function shutdown() {
	stopPresence?.()
	stopScheduler?.()
	client.destroy()
	await mongoose.disconnect()
	process.exit(0)
}

process.once("SIGINT", shutdown)
process.once("SIGTERM", shutdown)

client.once(Events.ClientReady, (readyClient) => {
	console.log(
		`${chalk.cyan("Logged in as")} ${chalk.white(readyClient.user.username)}`
	)
	stopPresence = startPresenceCycle(readyClient)
	stopScheduler = startServerIconRotationScheduler(readyClient)
})

client.on(Events.InteractionCreate, async (interaction) => {
	if (
		(interaction.isStringSelectMenu() ||
			interaction.isChannelSelectMenu() ||
			interaction.isButton()) &&
		interaction.customId.startsWith(SERVERLOG_PANEL_PREFIX)
	) {
		try {
			await handleServerLogPanelInteraction(interaction)
		} catch (error) {
			console.error(error)
			if (!interaction.replied && !interaction.deferred) {
				const t = getTranslator(interaction.locale)
				await safeEphemeralReply(interaction, t("errorCommandFailed"))
			}
		}
		return
	}

	if (
		(interaction.isStringSelectMenu() ||
			interaction.isChannelSelectMenu() ||
			interaction.isRoleSelectMenu() ||
			interaction.isButton()) &&
		interaction.customId.startsWith(VOICECHAT_PANEL_PREFIX)
	) {
		try {
			await handleVoiceChatPanelInteraction(interaction)
		} catch (error) {
			console.error(error)
			if (!interaction.replied && !interaction.deferred) {
				const t = getTranslator(interaction.locale)
				await safeEphemeralReply(interaction, t("errorCommandFailed"))
			}
		}
		return
	}

	if (interaction.isModalSubmit() && interaction.customId.startsWith(VOICECHAT_PANEL_PREFIX)) {
		try {
			await handleVoiceChatModal(interaction)
		} catch (error) {
			console.error(error)
			if (!interaction.replied && !interaction.deferred) {
				const t = getTranslator(interaction.locale)
				await safeEphemeralReply(interaction, t("errorCommandFailed"))
			}
		}
		return
	}

	if (
		(interaction.isStringSelectMenu() || interaction.isButton()) &&
		interaction.customId.startsWith(SERVERICON_PANEL_PREFIX)
	) {
		try {
			await handleServerIconPanelInteraction(interaction)
		} catch (error) {
			console.error(error)
			if (!interaction.replied && !interaction.deferred) {
				const t = getTranslator(interaction.locale)
				await safeEphemeralReply(interaction, t("errorCommandFailed"))
			}
		}
		return
	}

	if (!interaction.isChatInputCommand()) {
		return
	}

	const t = getTranslator(interaction.locale)
	const command = commandMap.get(interaction.commandName)

	if (!command) {
		await interaction.reply({
			content: t("errorCommandUnavailable"),
			ephemeral: true,
		})
		return
	}

	try {
		await command.execute(interaction)
		logChatCommandExecuted(interaction)
	} catch (error) {
		logChatCommandFailed(interaction, error)

		const reply = {
			content: t("errorCommandFailed"),
			ephemeral: true,
		}

		if (interaction.replied || interaction.deferred) {
			await interaction.followUp(reply)
			return
		}

		await interaction.reply(reply)
	}
})

await initializeI18n()
await connectDatabase()
registerServerLogListeners(client)
registerVoiceChatListeners(client)
await client.login(config.token)
