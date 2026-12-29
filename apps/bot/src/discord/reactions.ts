import {
  Events,
  type Guild,
  type MessageReaction,
  type PartialMessageReaction,
  type User,
  type PartialUser,
} from "discord.js";
import type { Services } from "../database/session.ts";
import { assignable } from "../commands/roles.ts";
import type { eventManager } from "./events.ts";

export function emojiKey(emoji: string) {
  return /^<a?:\w+:(\d+)>$/.exec(emoji)?.[1] ?? emoji.replaceAll("\uFE0F", "");
}

export function reactionEmoji(guild: Guild, value: string) {
  if (/^\p{RGI_Emoji}$/v.test(value) || /^\p{RGI_Emoji}$/v.test(value + "\uFE0F")) return value;
  const id = /^<a?:\w+:(\d+)>$/.exec(value)?.[1];
  const name = /^:(\w+):$/.exec(value)?.[1];
  if (!id && !name) return;
  const custom = id ? guild.emojis.cache.get(id) : guild.emojis.cache.find((e) => e.name === name);
  if (custom?.available) return custom.toString();
}

export function reactionEvents(events: ReturnType<typeof eventManager>, services: Services) {
  const pending = new Map<string, Promise<void>>();
  function handle(
    added: boolean,
    reaction: MessageReaction | PartialMessageReaction,
    user: User | PartialUser,
  ) {
    const message = reaction.message;
    const guild = message.guild;
    const key = reaction.emoji.id ?? emojiKey(reaction.emoji.name ?? "");
    const store = services.automation;
    if (!guild || !key || !store || user.bot || user.id === guild.client.user.id) return;

    // Uma remoção rápida precisa esperar o registro da concessão anterior.
    const queue = guild.id + "/" + user.id;
    const apply = async () => {
      const snapshot = await store.read(guild.id);
      const post = snapshot?.automation.reactions?.find(
        (item) => item.message === message.id && item.channel === message.channelId,
      );
      const pair = post?.pairs.find((item) => emojiKey(item.emoji) === key);
      if (!pair || !assignable(guild, pair.role)) return;
      const member = await guild.members.fetch({ user: user.id, force: true });
      if (member.user.bot || member.pending) return;
      const current = await store.read(guild.id);
      if (current?.revision !== snapshot?.revision || !assignable(guild, pair.role)) return;
      const grant = {
        guildId: guild.id,
        messageId: message.id,
        userId: user.id,
        roleId: pair.role,
      };
      if (added) {
        if (member.roles.cache.has(pair.role)) return;
        await member.roles.add(pair.role);
        try {
          await store.grants.add(grant);
        } catch (error) {
          await member.roles.remove(pair.role);
          throw error;
        }
      } else if (await store.grants.take(grant)) {
        try {
          await member.roles.remove(pair.role);
        } catch (error) {
          await store.grants.add(grant);
          throw error;
        }
      }
    };
    const previous = pending.get(queue);
    const task = previous ? previous.then(apply, apply) : apply();
    pending.set(queue, task);
    return task.finally(() => {
      if (pending.get(queue) === task) pending.delete(queue);
    });
  }
  // Se o cargo for removido manualmente, uma atribuição posterior pertence ao moderador.
  async function forget(guildId: string, userId: string, roles?: string[]) {
    const store = services.automation;
    if (store && (await store.read(guildId))?.automation.reactions?.length)
      await store.grants.forget(guildId, userId, roles);
  }
  events.listen(Events.GuildMemberRemove, (member) => forget(member.guild.id, member.id));
  events.listen(Events.GuildMemberUpdate, (before, after) => {
    if (before.partial) return;
    const removed = [...before.roles.cache.keys()].filter((id) => !after.roles.cache.has(id));
    if (removed.length) return forget(after.guild.id, after.id, removed);
  });
  events.listen(Events.MessageReactionAdd, (reaction, user) => handle(true, reaction, user));
  events.listen(Events.MessageReactionRemove, (reaction, user) => handle(false, reaction, user));
}
