import { PermissionFlagsBits as P, type GuildMember } from "discord.js";
import type { Action } from "@fernn/contract";
export function canAccess(actor: GuildMember, kind: Action["kind"]) {
  return (
    !actor.user.bot &&
    !actor.pending &&
    (["read", "language", "card"].includes(kind) || actor.permissions.has(P.Administrator))
  );
}
