# Code Review — fernn (Discord Bot)

**Repository:** `fernn`  
**Date:** 2026-05-19  
**Scope:** `src/index.ts`, `commands/`, `features/`, `database/models/`, `i18n/`  
**Implementation (2026-05-19):** P0 #1, #2, #5 + hub lock + serverLog logging — see [Status](#implementation-status) below.

---

## Implementation Status

| Item | Status |
|------|--------|
| #1 `deletingChannelIds` / no duplicate `room_deleted` | Done |
| #2 Discord delete before DB | Done |
| #5 Panel/modal `safeEphemeralReply` on errors | Done |
| #4 Hub join lock (`creatingForOwner`) | Done |
| #10 serverLog `console.error` in catches | Done |
| Static import in `channels.ts` | Done |
| #3 `disableVoiceChat` purge | Pending |
| #6–#9, #11–#14 | Pending |

---

## Executive Summary

- **Strong foundation:** Clear `SlashCommand` pattern, shared guards/embeds, Mongoose `.lean()` reads, and three feature modules (`serverLog`, `voiceChat`, `serverIcon`) follow a consistent panel + register layout.
- **Highest risk is voice-chat lifecycle:** `room_deleted` can double-log under concurrency; DB is deleted before Discord channel deletion, leaving ghost channels on failure; disabling the feature does not clean up active rooms or MongoDB rows.
- **Heavy duplication across features:** Panel prefixes, permission gates, disable flows, and interaction routing in `index.ts` are copy-pasted — a shared feature-panel abstraction would cut ~200 lines and reduce drift.
- **i18n is response-only:** All keys exist in `en`/`es`/`pt-BR`, but slash command metadata is English-only; `nameLocalizations()` exists but is unused.
- **No automated tests or up-to-date architecture docs:** Zero test files; `docs/PROJECT_OVERVIEW.md` predates `voiceChat` and `serverIcon`.

---

## Critical (Must Fix)

| # | Issue | Location | Recommendation | Effort |
|---|--------|----------|----------------|--------|
| 1 | Voice delete race → duplicate `room_deleted` | `voiceChat/channels.ts`, `voiceChat/register.ts` | `deletingChannelIds: Set<string>`; skip duplicate log in `ChannelDelete` | S |
| 2 | DB deleted before Discord channel | `voiceChat/channels.ts` | Delete Discord channel first; remove DB only after success | M |
| 3 | `disableVoiceChat` leaves orphan channels | `VoiceChatSettings.ts`, `voiceChat/panel.ts` | Purge active rooms + Discord channels on disable | M |
| 4 | Hub join race → duplicate owner channels | `voiceChat/channels.ts`, `register.ts` | Per-owner lock or unique `{ guildId, ownerId }` index | M |
| 5 | Panel errors only `console.error` | `index.ts` | Use `safeEphemeralReply` in catch blocks | S |

---

## Medium (Should Fix)

| # | Issue | Recommendation | Effort |
|---|--------|----------------|--------|
| 6 | Redundant panel boilerplate (serverLog / voiceChat / serverIcon) | `registerFeaturePanels()` helper | L |
| 7 | Two `VoiceStateUpdate` listeners | Single dispatcher or settings cache | M |
| 8 | MongoDB model inconsistencies | Shared lean mappers; TTL on `voicechatevents`; `GuildDelete` cleanup | M |
| 9 | i18n gaps | Wire `nameLocalizations`; use `guildLocale` for config commands | M–L |
| 10 | Empty `catch {}` in serverLog register | Log failures with guildId | S |
| 11 | Permission gaps | Validate hub channel type; validate log text channel | M |
| 12 | TypeScript | Enable `noUnusedLocals`; remove dynamic import in `channels.ts` | S–M |
| 13 | discord.js | `MessageFlags.Ephemeral`; fetch channel on cache miss | M |
| 14 | Missing tests & docs | Vitest harness; update `PROJECT_OVERVIEW.md` | L |

---

## Nice-to-Have

- Skip redundant `member_joined` right after `room_created`
- Cache `getServerLogSettings` per guild
- Make R2 optional when server-icon unused
- `member_left` event type

---

## Priority Roadmap

| Phase | Items | Effort |
|-------|-------|--------|
| **P0** | #1, #2, #5 | 1–2 days |
| **P1** | #3, #4, #11 | 2–3 days |
| **P2** | #6, #7, #9 | ~1 week |
| **P3** | #14, strict TS | Ongoing |

---

## What's Already Good

- Graceful shutdown (`index.ts`)
- `ensureModerationTarget` guards (`commands/moderation/guards.ts`)
- `safeEphemeralReply` utility
- Server log permission warning dedup (`logChannel.ts`)
- Server icon upload rollback on Mongo failure
- i18n keys aligned across 3 locales
