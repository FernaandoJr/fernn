import {
  PermissionFlagsBits as P,
  RESTJSONErrorCodes,
  type Guild,
  type GuildMember,
  type Role,
} from "discord.js";
import type { Automation } from "../database/automation.ts";
import type { Services } from "../database/session.ts";
import type { LevelRole, Profile, XpStore } from "../database/xp.ts";
import { i18n, serverLanguage } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { appearance, levelOf, roleLimit } from "./levels.ts";

// A Fernn usa uma única instância. A criação e a limpeza disputam a mesma fila.
const pending = new WeakMap<Guild, Promise<unknown>>();
export async function withLevelRoles<T>(guild: Guild, fn: () => Promise<T>) {
  const prior = pending.get(guild) ?? Promise.resolve();
  const work = prior.then(fn, fn);
  pending.set(guild, work);
  try {
    return await work;
  } finally {
    if (pending.get(guild) === work) pending.delete(guild);
  }
}
function untouched(guild: Guild, saved: LevelRole, config: Automation, actor?: GuildMember) {
  const role = guild.roles.cache.get(saved.roleId);
  if (
    !role ||
    !role.editable ||
    role.managed ||
    role.mentionable ||
    role.hoist ||
    role.permissions.bitfield !== 0n ||
    role.name !== saved.name ||
    role.colors.primaryColor !== saved.color ||
    role.colors.secondaryColor ||
    role.colors.tertiaryColor ||
    role.icon ||
    role.unicodeEmoji ||
    (actor && actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(role) <= 0)
  )
    return;
  if (
    [config.humans, config.bots, config.selectable, config.protection?.roles].some((list) =>
      list?.includes(role.id),
    ) ||
    config.reactions?.some((post) => post.pairs.some((pair) => pair.role === role.id))
  )
    return;
  for (const channel of guild.channels.cache.values())
    if ("permissionOverwrites" in channel && channel.permissionOverwrites.cache.has(role.id))
      return;
  return role;
}
function order(guild: Guild, all: LevelRole[], config: Automation) {
  const roles = all.map((row) => untouched(guild, row, config)).filter((r): r is Role => !!r);
  const positions = roles.map((r) => r.position).sort((a, b) => a - b);
  if (roles.some((r, i) => r.position !== positions[i]))
    return guild.roles.setPositions(roles.map((role, i) => ({ role, position: positions[i]! })));
}
const reason = (guild: Guild) => i18n.t("levelTitle", { lng: serverLanguage(guild.id) });
async function getRole(
  guild: Guild,
  store: XpStore,
  all: LevelRole[],
  config: Automation,
  level: number,
) {
  const saved = all.find((item) => item.level === level);
  const style = appearance(config.levels!, level);
  let role = saved ? untouched(guild, saved, config) : undefined;
  if (saved && !role && guild.roles.cache.has(saved.roleId)) return;
  if (!role || saved?.name !== style.name || saved.color !== style.color) {
    // Nunca adotar por nome nem criar uma cópia de um cargo manual.
    if ([...guild.roles.cache.values()].some((r) => r.name === style.name && r.id !== role?.id))
      return;
    const options = {
      name: style.name,
      colors: { primaryColor: style.color },
      reason: reason(guild),
    };
    if (role) role = await role.edit(options);
    else {
      if (guild.roles.cache.size >= roleLimit) return;
      role = await guild.roles.create({
        ...options,
        permissions: 0n,
        hoist: false,
        mentionable: false,
      });
    }
    const row = { guildId: guild.id, level, roleId: role.id, ...style };
    await store.remember(row);
    if (saved) Object.assign(saved, row);
    else {
      all.push(row);
      all.sort((a, b) => a.level - b.level);
    }
  }
  await order(guild, all, config);
  return untouched(
    guild,
    all.find((item) => item.level === level)!,
    config,
  );
}
async function reconcile(guild: Guild, store: XpStore, row: Profile, config: Automation) {
  const member = await guild.members
    .fetch({ user: row.userId, force: true })
    .catch((error: unknown) => {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === RESTJSONErrorCodes.UnknownMember
      )
        return;
      throw error;
    });
  if (!member || member.user.bot || member.pending) return true;
  if (!guild.members.me?.permissions.has(P.ManageRoles)) return false;
  const level = Math.min(levelOf(row.total), config.levels!.max);
  const all = await store.list(guild.id);
  const next = level ? await getRole(guild, store, all, config, level) : undefined;
  if (level && !next) return false;
  const grants = new Set(row.grants);
  if (next && !member.roles.cache.has(next.id)) {
    await member.roles.add(next.id, reason(guild));
    grants.add(next.id);
    // Se a remoção falhar, a próxima tentativa sabe quais IDs pertencem à Fernn.
    await store.grants(row, [...grants]);
  }
  let complete = true;
  let removed = false;
  for (const id of row.grants) {
    if (id === next?.id) continue;
    if (member.roles.cache.has(id)) {
      const saved = all.find((r) => r.roleId === id);
      if (!saved || !untouched(guild, saved, config)) {
        complete = false;
        continue;
      }
      await member.roles.remove(id, reason(guild));
    }
    grants.delete(id);
    removed = true;
  }
  if (removed) await store.grants(row, [...grants]);
  return complete;
}
export function syncLevel(guild: Guild, userId: string, services: Services, log: Log) {
  return withLevelRoles(guild, async () => {
    const store = services.xp;
    const row = await store?.get(guild.id, userId);
    if (!store || !row?.syncAt) return;
    const config = (await services.automation?.read(guild.id, true))?.automation;
    if (!config?.levels?.enabled) return;
    let done = false;
    try {
      done = await reconcile(guild, store, row, config);
      if (!done) log("xp.role_blocked", { guildId: guild.id, level: levelOf(row.total) });
    } catch (error) {
      log("xp.role_failed", failure(error));
    }
    await store.finish(row, !done);
    return done;
  });
}
export async function emptyRoles(
  guild: Guild,
  config: Automation,
  store: XpStore,
  actor: GuildMember,
) {
  if (!guild.members.me?.permissions.has(P.ManageRoles) || !actor.permissions.has(P.ManageRoles))
    return [];
  const counts = await guild.roles.fetchMemberCounts();
  const list = await store.list(guild.id);
  const empty: Role[] = [];
  for (const saved of list) {
    const role = untouched(guild, saved, config, actor);
    if (role && counts.get(role.id) === 0 && !role.members.size) empty.push(role);
  }
  return empty.slice(0, 10);
}
export function cleanRoles(
  guild: Guild,
  services: Services,
  actor: GuildMember,
  revision: number,
  ids: string[],
) {
  return withLevelRoles(guild, async () => {
    const snapshot = await services.automation?.read(guild.id, true);
    if (!snapshot || snapshot.revision !== revision || !services.xp) return;
    const choices = await emptyRoles(guild, snapshot.automation, services.xp, actor);
    let total = 0;
    for (const role of choices) {
      if (!ids.includes(role.id) || role.members.size) continue;
      await role.delete(reason(guild) + " · " + actor.id);
      await services.xp.forget(guild.id, role.id);
      total++;
    }
    return total;
  });
}
