import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { voiceRooms } from "@fernn/database/schema";

export type Room = typeof voiceRooms.$inferSelect;
export function roomStore(db: PgDatabase<PgQueryResultHKT>) {
  const match = (guild: string, channel: string) =>
    and(eq(voiceRooms.guildId, guild), eq(voiceRooms.channelId, channel));
  return {
    async list(guild: string) {
      return await db.select().from(voiceRooms).where(eq(voiceRooms.guildId, guild));
    },
    async get(guild: string, channel: string) {
      const [row] = await db.select().from(voiceRooms).where(match(guild, channel));
      return row;
    },
    async add(room: Room) {
      await db.insert(voiceRooms).values(room);
    },
    async update(room: Room) {
      const rows = await db
        .update(voiceRooms)
        .set({ ownerId: room.ownerId, access: room.access })
        .where(match(room.guildId, room.channelId))
        .returning({ id: voiceRooms.channelId });
      return rows.length === 1;
    },
    async remove(guild: string, channel: string) {
      await db.delete(voiceRooms).where(match(guild, channel));
    },
  };
}
