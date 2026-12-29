import { Events, type Client } from "discord.js";
import { lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { eventManager } from "../discord/events.ts";
import { failure, type Log } from "../log.ts";
import { guildActivity as table } from "@fernn/database/schema";
import { utcDay } from "./xp.ts";
import type { DailyActivity } from "@fernn/contract";
type Counts = DailyActivity & { guildId: string };
export function trackActivity(client: Client, db: PgDatabase<PgQueryResultHKT>, log: Log) {
  const events = eventManager(client, log);
  const totals = new Map<string, Counts>();
  let closing = false,
    running: Promise<void> | undefined,
    lastCleanup = -1;
  function add(guildId: string, metric: Exclude<keyof DailyActivity, "day">) {
    const day = utcDay(),
      key = guildId + "/" + day;
    const counts = totals.get(key) ?? {
      guildId,
      day,
      messages: 0,
      joins: 0,
      leaves: 0,
      voiceEntries: 0,
    };
    counts[metric]++;
    totals.set(key, counts);
  }
  events.listen(Events.MessageCreate, (m) => {
    if (m.guildId && !m.author.bot && !m.webhookId && !m.system) add(m.guildId, "messages");
  });
  events.listen(Events.GuildMemberAdd, (m) => {
    if (!m.user.bot) add(m.guild.id, "joins");
  });
  events.listen(Events.GuildMemberRemove, (m) => {
    if (!m.user.bot) add(m.guild.id, "leaves");
  });
  events.listen(Events.VoiceStateUpdate, (before, after) => {
    if (!before.channelId && after.channelId && after.member && !after.member.user.bot)
      add(after.guild.id, "voiceEntries");
  });
  async function flush() {
    const day = utcDay();
    if (lastCleanup !== day) {
      await db.delete(table).where(lt(table.day, day - 179));
      lastCleanup = day;
    }
    for (const [key, counts] of totals) {
      if (counts.day < day - 179) {
        totals.delete(key);
        continue;
      }
      const row = { ...counts };
      await db
        .insert(table)
        .values(row)
        .onConflictDoUpdate({
          target: [table.guildId, table.day],
          set: {
            messages: sql`${table.messages} + ${row.messages}`,
            joins: sql`${table.joins} + ${row.joins}`,
            leaves: sql`${table.leaves} + ${row.leaves}`,
            voiceEntries: sql`${table.voiceEntries} + ${row.voiceEntries}`,
          },
        });
      for (const field of ["messages", "joins", "leaves", "voiceEntries"] as const)
        counts[field] -= row[field];
      if (!(counts.messages + counts.joins + counts.leaves + counts.voiceEntries))
        totals.delete(key);
    }
  }
  const report = (error: unknown) => log("activity.save_failed", failure(error));
  const timer = setInterval(() => {
    if (!closing && !running)
      running = flush()
        .catch(report)
        .finally(() => {
          running = undefined;
        });
  }, 30000).unref();
  return async () => {
    closing = true;
    clearInterval(timer);
    events.dispose();
    await running;
    await flush().catch(report);
  };
}
