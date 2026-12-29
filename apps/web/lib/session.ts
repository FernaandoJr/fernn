import { headers } from "next/headers";
import { z } from "zod";
import { snowflake } from "@fernn/contract";
import { backend } from "./auth";
export async function identity() {
  const { auth, pool } = backend();
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const result = await pool.query<{ id: string; account: string }>(
    'SELECT id AS account,"accountId" AS id FROM web.account WHERE "userId"=$1 AND "providerId"=$2',
    [session.user.id, "discord"],
  );
  const actor = snowflake.parse(result.rows[0]?.id);
  return {
    actor,
    account: result.rows[0]!.account,
    name: session.user.name,
    avatar: session.user.image?.startsWith("https://cdn.discordapp.com/")
      ? session.user.image
      : null,
    headers: requestHeaders,
  };
}
const servers = z.array(
  z.object({
    id: snowflake,
    name: z.string(),
    permissions: z.string().regex(/^\d+$/),
    owner: z.boolean(),
  }),
);
export async function listGuilds(user: NonNullable<Awaited<ReturnType<typeof identity>>>) {
  const { auth, pool } = backend();
  const { accessToken } = await auth.api.getAccessToken({
    headers: user.headers,
    body: { accountId: user.account },
  });
  const response = await fetch("https://discord.com/api/v10/users/@me/guilds?limit=200", {
    headers: { Authorization: "Bearer " + accessToken },
    cache: "no-store",
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw Error("discord.guilds");
  const guilds = servers.parse(await response.json());
  const heartbeat = await pool.query<{ guilds: string[] }>(
    "SELECT guilds FROM bridge.heartbeat WHERE seen>now()-interval '60 seconds'",
  );
  if (!heartbeat.rows[0]) throw Error("bot.offline");
  const installed = new Set(heartbeat.rows[0].guilds);
  return guilds
    .map(({ id, name, permissions, owner }) => ({
      id,
      name,
      installed: installed.has(id),
      invite: owner || (BigInt(permissions) & 40n) !== 0n,
    }))
    .filter((g) => g.installed || g.invite)
    .sort((a, b) => Number(b.installed) - Number(a.installed));
}
