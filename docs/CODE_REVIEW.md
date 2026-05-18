# Code Review — fernn Discord Bot

> Reviewed against the full source tree. Each section rates severity as
> 🔴 **Critical** · 🟠 **High** · 🟡 **Medium** · 🟢 **Low / Polish**

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [What Is Already Good](#2-what-is-already-good)
3. [Critical Issues](#3-critical-issues-🔴)
4. [High-Priority Issues](#4-high-priority-issues-🟠)
5. [Medium Issues](#5-medium-issues-🟡)
6. [Low / Polish](#6-low--polish-🟢)
7. [Missing Pieces](#7-missing-pieces)
8. [Quick-Win Checklist](#8-quick-win-checklist)

---

## 1. Project Overview

| Property  | Value                             |
| --------- | --------------------------------- |
| Runtime   | Bun                               |
| Language  | TypeScript (strict)               |
| Framework | discord.js v14                    |
| Database  | MongoDB via Mongoose              |
| Storage   | Cloudflare R2 (AWS S3-compatible) |
| i18n      | i18next — EN · ES · PT-BR         |
| Commands  | 12 slash commands                 |
| Features  | Server log, Server icon rotation  |

---

## 2. What Is Already Good

These are genuinely well-done parts of the codebase that should be kept and used as a reference standard.

- **Graceful shutdown** — `SIGINT`/`SIGTERM` handlers clean up timers, destroy the client, and disconnect Mongoose before exiting (`src/index.ts`).
- **Environment validation at startup** — `config.ts` throws immediately with a readable message if a required variable is missing or has an invalid value.
- **Centralised moderation guards** — `guards.ts` groups all common guard checks (self-target, bot-target, owner-target, `kickable`, `bannable`, etc.) so individual commands stay thin.
- **Command registry via `Map`** — `commandMap` in `commands/index.ts` keeps `O(1)` lookups and avoids a `switch/case` block in the interaction handler.
- **Lean Mongoose queries** — every read in the database models uses `.lean().exec()`, avoiding Mongoose hydration overhead.
- **Deterministic `ship` score** — using FNV-1a32 on the sorted pair key means the score is always the same for the same two users, which is the correct design for this feature.
- **`safeEphemeralReply` helper** — prevents double-reply crashes by checking `deferred`/`replied` before choosing `reply` vs `followUp`.
- **Multi-stage Docker build** — production image only carries `node_modules` installed with `--production`, keeping the image lean.
- **Constants are isolated** — `colors`, `presenceCycle`, `serverIcon` constants are each in their own file, not scattered through command files.

---

## 3. Critical Issues 🔴

### 3.1 Database connection has no error handling or logging

```fernn/src/database/connect.ts#L1-6
import mongoose from "mongoose"
import { config } from "../config.ts"

export async function connectDatabase(): Promise<void> {
	await mongoose.connect(config.mongoUri)
}
```

**Problem:** If Mongoose fails to connect the `await` rejects, and the top-level `await connectDatabase()` in `src/index.ts` propagates an unhandled rejection that crashes the process with no contextual message. There is also no success log, so during startup you cannot confirm the database is up.

**Fix:**

```fernn/src/database/connect.ts#L1-6
export async function connectDatabase(): Promise<void> {
  try {
    await mongoose.connect(config.mongoUri, {
      serverSelectionTimeoutMS: 5_000,
    })
    console.log(chalk.green("Database connected"))
  } catch (error) {
    console.error(chalk.red("Database connection failed:"), error)
    process.exit(1)
  }
}
```

---

### 3.2 Silent error swallowing in all server-log event listeners

Every listener in `src/features/serverLog/register.ts` has a bare `catch {}`:

```fernn/src/features/serverLog/register.ts#L84-88
	client.on(Events.GuildMemberAdd, async (member) => {
		try {
			// ...
		} catch {}   // ← errors are completely invisible
	})
```

**Problem:** Any runtime error (malformed data, DB timeout, Discord API error, missing permission) disappears without a trace. Bugs become impossible to diagnose in production.

**Fix:** Replace every `catch {}` with at minimum `catch (error) { console.error("[server-log] <event>:", error) }`.

---

### 3.3 Non-null assertion on `targetMember` can silently panic

In `mute`, `kick`, and `nickname` commands:

```fernn/src/commands/moderation/mute/index.ts#L68-69
		await targetMember!.timeout(durationMs, reason)
```

**Problem:** `ensureModerationTarget` returns `true` and the flow continues — but `targetMember` can still be `null` if `memberOptional: true` was passed (as it is in the ban command). In `mute` and `kick` it is not, but using `!` silences TypeScript instead of proving correctness. If any future refactor reorders the guard call, this becomes a crash.

**Fix:** Add an explicit guard:

```fernn/src/commands/moderation/mute/index.ts#L68-74
		if (!targetMember) {
			await interaction.reply({ content: t("errorMemberNotInGuild"), ephemeral: true })
			return
		}
		await targetMember.timeout(durationMs, reason)
```

---

## 4. High-Priority Issues 🟠

### 4.1 `InteractionCreate` routing is a fragile if-chain

```fernn/src/index.ts#L58-91
client.on(Events.InteractionCreate, async (interaction) => {
	if (
		(interaction.isStringSelectMenu() || ...) &&
		interaction.customId.startsWith(SERVERLOG_PANEL_PREFIX)
	) { ... }

	if (
		(interaction.isStringSelectMenu() || ...) &&
		interaction.customId.startsWith(SERVERICON_PANEL_PREFIX)
	) { ... }
	// ...
```

**Problem:** Every new panel feature requires manually editing `index.ts` with another `if` block. Order of checks matters and is easy to get wrong. There is no centralized registry.

**Recommended pattern — component handler registry:**

```fernn/src/index.ts#L1-15
// src/types/componentHandler.ts
export interface ComponentHandler {
  prefix: string
  types: ('button' | 'stringSelect' | 'channelSelect')[]
  handle(interaction: MessageComponentInteraction): Promise<void>
}

// src/components/index.ts
export const componentHandlers: ComponentHandler[] = [
  serverLogHandler,
  serverIconHandler,
]

// Then in index.ts:
const handler = componentHandlers.find(
  h => interaction.customId.startsWith(h.prefix)
)
if (handler) await handler.handle(interaction)
```

---

### 4.2 `presenceCycle.ts` has broken streaming entry

```fernn/src/constants/presenceCycle.ts#L22-27
	{
		name: "Grand Theft Auto VI",
		type: ActivityType.Playing,
		url: "https://www.youtube.com/watch?v=Fs98GQnPnFU",
	},
```

**Problem:** The `url` field is only consumed when `type` is `ActivityType.Streaming`. With `ActivityType.Playing` the URL is ignored and dead code. The comment/intent suggests it was meant to be `Streaming`, but `Streaming` with a non-Twitch URL is rejected by Discord.

Also, two entries use `ActivityType.Custom` but Discord's custom status type is display-only and not meant for bots — bots cannot set `Custom` status and the entry is silently ignored or errors at the API level.

**Fix:** Remove the `url` from the `Playing` entry and replace `ActivityType.Custom` with `ActivityType.Watching` or `ActivityType.Listening`.

---

### 4.3 `replyIfNotInGuild` lives in `moderation/guards.ts` but is used everywhere

```fernn/src/commands/general/ship/index.ts#L10-10
import { replyIfNotInGuild } from "../../moderation/guards.ts"
```

Non-moderation commands (`ship`, `server-info`, `user-info`, `uptime`) import from a file conceptually scoped to moderation. This creates an unintuitive dependency and makes it harder to split features.

**Fix:** Move `replyIfNotInGuild` (and optionally `resolveMember`) to `src/utils/guardUtils.ts` or `src/utils/interactionGuards.ts`.

---

### 4.4 `GuildMemberAdd` fires a DB query on every join without early-exit

```fernn/src/features/serverLog/register.ts#L84-98
	client.on(Events.GuildMemberAdd, async (member) => {
		try {
			// immediately calls sendServerLogEmbed which does the settings lookup
		} catch {}
	})
```

Compared to `GuildMemberRemove` which fetches settings first and returns early if disabled, `GuildMemberAdd` always calls into `sendServerLogEmbed` which fetches settings. The result is functionally the same but the pattern is inconsistent and the intent is unclear to a reader.

**Fix:** Apply the same early-exit pattern from `GuildMemberRemove` to all listener functions for consistency.

---

### 4.5 `mute` command shows duration in raw seconds

```fernn/src/commands/moderation/mute/index.ts#L53-56
		embed.addFields(
			{ name: t("muteFieldDuration"), value: t("muteDuration", { seconds: durationSeconds }) },
		)
```

If a moderator sets a timeout of 3600 seconds, the embed shows `3600 seconds`. This is very unfriendly. Discord's own UI shows "1 hour".

**Fix:** Add a `formatDuration` utility that converts seconds to a human-readable string like `1h 30m`.

```fernn/src/utils/formatDuration.ts#L1-15
export function formatDuration(totalSeconds: number): string {
  const d = Math.floor(totalSeconds / 86_400)
  const h = Math.floor((totalSeconds % 86_400) / 3_600)
  const m = Math.floor((totalSeconds % 3_600) / 60)
  const s = totalSeconds % 60
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, (!d && !h && !m) && `${s}s`]
    .filter(Boolean).join(' ')
}
```

---

## 5. Medium Issues 🟡

### 5.1 Missing `.env.example`

The project requires 9 environment variables but there is no `.env.example`, `.env.sample`, or equivalent. A developer cloning the repo has to read `config.ts` and guess the variable names.

**Fix:** Add a `.env.example` at the root:

```fernn/.env.example#L1-12
DISCORD_TOKEN=your_discord_bot_token
DISCORD_CLIENT_ID=your_application_id
DISCORD_GUILD_ID=optional_guild_id_for_testing
ENVIRONMENT=G             # G = guild-scoped (dev), P = global (prod)
MONGODB_URI=mongodb://localhost:27017/fernn
R2_ACCOUNT_ID=your_cf_account_id
R2_ACCESS_KEY_ID=your_r2_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret
R2_BUCKET_NAME=your_bucket
# R2_ENDPOINT is optional – defaults to https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com
```

---

### 5.2 `localizations.ts` unsafely casts arrays to `string`

```fernn/src/i18n/localizations.ts#L8-11
export function nameLocalizations(key: CommonKey): Partial<Record<Locale, string>> {
  return {
    [Locale.SpanishES]: esCommon[key] as string,
    [Locale.PortugueseBR]: ptBrCommon[key] as string,
  }
}
```

Keys like `shipVeryLow` are arrays of strings in the locale files. Casting them to `string` will produce `[object Object]` or a comma-joined string in Discord's localization fields.

**Fix:** Either filter to only call `nameLocalizations` with scalar keys, or add a runtime guard:

```fernn/src/i18n/localizations.ts#L1-10
const val = esCommon[key]
if (typeof val !== 'string') return {}
```

---

### 5.3 `ENVIRONMENT` variable uses cryptic single-letter codes

```fernn/src/config.ts#L14-20
if (environment !== "P" && environment !== "G") {
  throw new Error(
    `Invalid ENVIRONMENT "${process.env.ENVIRONMENT}"; use P (global/production) or G (guild-scoped).`,
  )
}
```

`P` and `G` are undiscoverable. Standard naming conventions use `production`/`development` or `global`/`guild`. This causes confusion for anyone who hasn't read `config.ts`.

**Fix:** Accept `global`/`guild` (or `production`/`development`) and keep backward-compat single-letter as an alias, or rename the variable to `DEPLOY_SCOPE`.

---

### 5.4 `warnedGuilds` set in `logChannel.ts` is process-scoped memory

```fernn/src/features/serverLog/logChannel.ts#L12-12
const warnedGuilds = new Set<string>()
```

The "already warned" state is lost on restart. This means on every bot restart, permission warning logs reappear for all affected guilds. For bots in many guilds this produces noisy logs on startup.

This is acceptable for small bots but worth being aware of at scale.

---

### 5.5 No `HEALTHCHECK` in the Dockerfile

```fernn/Dockerfile#L1-18
FROM oven/bun:1 AS deps
# ...
CMD ["bun", "run", "start"]
```

Without a `HEALTHCHECK`, container orchestrators (Docker Compose, Kubernetes) cannot distinguish a running container from a crashed-but-restarting one.

**Fix:**

```fernn/Dockerfile#L1-3
HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD pgrep -f "bun run start" || exit 1
```

---

### 5.6 `deploy-commands.ts` always clears guild commands even when deploying globally

```fernn/src/deploy-commands.ts#L9-13
if (config.guildId) {
	await rest.put(guildRoute, { body: [] })
}
```

When deploying globally (`ENVIRONMENT=P`) with a `DISCORD_GUILD_ID` set, this silently clears the guild-scoped commands as a "cleanup" step. This is useful but undocumented, and could confuse someone who sees their guild commands vanish unexpectedly.

**Fix:** Add a log message and/or a comment explaining this is intentional.

---

### 5.7 `VoiceStateUpdate` queries the database on every single voice event

Unlike `GuildMemberRemove`, the voice state listener does not fetch settings before processing. `sendServerLogEmbed` eventually does the check, but the function call stack is deeper and the intent less clear. For a busy server with many users in voice, this is an extra DB round-trip per event even when logging is disabled.

**Fix:** Fetch settings at the top of the voice listener and return early if `!settings?.enabled || !settings.events.voice`.

---

## 6. Low / Polish 🟢

### 6.1 Inconsistent code style: `i18n/index.ts` uses 2-space indent, all other files use tabs

`src/i18n/index.ts` and `src/i18n/localizations.ts` use 2-space indentation. Every other TypeScript file uses tabs. This is a cosmetic inconsistency that will be magnified if a linter is ever added.

**Fix:** Add a `biome.json` or `.editorconfig` and run `bun x biome format --write .` once to unify style.

---

### 6.2 `kick/index.ts` destructs `interaction` while all other commands do not

```fernn/src/commands/moderation/kick/index.ts#L22-23
		const { options, locale } = interaction
		const t = getTranslator(locale)
```

Every other command accesses `interaction.options` and `interaction.locale` directly. Minor inconsistency but causes friction when reading across files.

---

### 6.3 `GTA VI` presence entry comment inconsistency

```fernn/src/constants/presenceCycle.ts#L22-26
	{
		name: "Grand Theft Auto VI",
		type: ActivityType.Playing,
		url: "https://www.youtube.com/watch?v=Fs98GQnPnFU",
	},
```

This looks like placeholder content that was never cleaned up. "Visit our official server!" also looks like development placeholder text. These should be updated to actual server-specific content or removed.

---

### 6.4 `serverInfo/index.ts` switch statement ignores some channel types

```fernn/src/commands/utility/serverInfo/index.ts#L14-30
	return guild.channels.cache.reduce(
		(acc, ch) => {
			switch (ch.type) {
				case ChannelType.GuildText: acc.text++; break
				// ...
			}
			return acc
		},
		// ...
	)
```

Channel types like `GuildDirectory`, `GuildStore`, `PublicThread`, `PrivateThread`, and `AnnouncementThread` are not counted and silently fall through the `default` (no default). The count will be inaccurate for servers that use threads heavily.

---

### 6.5 `countGuildChannels` return object has no `total` field

When building the embed, each channel type is listed individually. A quick `total` field would make the output more scannable for users without having to add up the numbers.

---

### 6.6 `ServerIconRotation` and `ServerLogSettings` models duplicate the "model-already-registered" check

```fernn/src/database/models/ServerLogSettings.ts#L44-49
export const ServerLogSettingsModel =
  (mongoose.models.ServerLogSettings as ... | undefined) ??
  mongoose.model<...>("ServerLogSettings", ...)
```

This same pattern appears in both model files. It is a workaround for module hot-reload (common with Bun `--watch`). It is correct but noisy. Extract it to a helper:

```fernn/src/database/models/ServerLogSettings.ts#L1-4
function getOrCreateModel<T>(name: string, schema: Schema) {
  return (mongoose.models[name] as mongoose.Model<T> | undefined)
    ?? mongoose.model<T>(name, schema)
}
```

---

## 7. Missing Pieces

These are features or infrastructure items that are absent and would meaningfully improve the project.

| Item                            | Priority  | Notes                                                                                                                                |
| ------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **`.env.example`**              | 🔴 High   | Absolutely needed for onboarding                                                                                                     |
| **Linting (Biome or ESLint)**   | 🟠 High   | No linter at all; style drifts already visible                                                                                       |
| **Test suite**                  | 🟠 High   | Zero tests; pure functions like `fnv1a32`, `shipPercentFromPairKey`, `formatUptimeSeconds` are trivially testable                    |
| **`CHANGELOG.md`**              | 🟡 Medium | Useful for tracking versions                                                                                                         |
| **Command cooldowns**           | 🟡 Medium | No per-user rate limiting; power users can spam `/ship`                                                                              |
| **Structured logging**          | 🟡 Medium | `chalk` + raw `console.log` is fine for a small bot, but structured JSON logs (e.g. via `pino`) would help with production debugging |
| **`HEALTHCHECK` in Dockerfile** | 🟡 Medium | Already noted above                                                                                                                  |
| **`GuildMessageUpdate` event**  | 🟢 Low    | ServerLog tracks delete and bulk-delete but not message edits, which is a common moderation use-case                                 |
| **Unban command**               | 🟢 Low    | The server log detects unbans via audit log but there is no `/unban` command                                                         |

---

## 8. Quick-Win Checklist

Copy this and use it as a to-do list. Items are ordered roughly from highest to lowest impact.

- [ ] Add `catch (error) { console.error(...) }` to every bare `catch {}` in `register.ts`
- [ ] Add error handling and a success log to `connectDatabase()`
- [ ] Replace `targetMember!` assertions in `mute`, `kick`, `nickname` with explicit null checks
- [ ] Create `.env.example` with all required variables
- [ ] Move `replyIfNotInGuild` to `src/utils/interactionGuards.ts`
- [ ] Fix or remove the dead `url` on the `Playing` presence entry
- [ ] Replace `ActivityType.Custom` with `ActivityType.Watching` / `ActivityType.Listening`
- [ ] Add a `formatDuration` helper and use it in the mute command embed
- [ ] Add a type guard to `localizations.ts` before casting to `string`
- [ ] Rename `ENVIRONMENT` to `DEPLOY_SCOPE` (or accept `global`/`guild`)
- [ ] Unify indentation by adding `biome.json` or `.editorconfig`
- [ ] Add `HEALTHCHECK` to `Dockerfile`
- [ ] Add a component handler registry to replace the `if-chain` in `index.ts`
- [ ] Write at least unit tests for `shipPair.ts` functions
- [ ] Add early-exit settings check to `VoiceStateUpdate` and `GuildMemberAdd` listeners
