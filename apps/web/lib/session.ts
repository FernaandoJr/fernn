import { headers } from "next/headers";
import { z } from "zod";
import { snowflake } from "@fernn/contract";
import { currentGuilds } from "./http/discord.server";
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
// A stale tab may have a different account from the shared browser cookie.
// Only Better Auth establishes identity. This optional guard can only reject a request.
export async function requestIdentity(request: Request) {
  const user = await identity();
  const expected = request.headers.get("X-Fernn-Actor");
  return expected === null || expected === user?.actor ? user : null;
}
const servers = z.array(
  z.object({
    id: snowflake,
    name: z.string(),
    permissions: z.string().regex(/^\d+$/),
    owner: z.boolean(),
    icon: z
      .string()
      .regex(/^(?:a_)?[\da-f]{32}$/)
      .nullish()
      .catch(null),
  }),
);
export async function listGuilds(user: NonNullable<Awaited<ReturnType<typeof identity>>>) {
  const { auth, pool } = backend();
  const { accessToken } = await auth.api.getAccessToken({
    headers: user.headers,
    body: { accountId: user.account },
  });
  const guilds = servers.parse(await currentGuilds(accessToken));
  const heartbeat = await pool.query<{ guilds: string[] }>(
    "SELECT guilds FROM bridge.heartbeat WHERE seen>now()-interval '60 seconds'",
  );
  if (!heartbeat.rows[0]) throw Error("bot.offline");
  const installed = new Set(heartbeat.rows[0].guilds);
  return guilds
    .map(({ id, name, permissions, owner, icon }) => ({
      id,
      name,
      ...(icon
        ? { icon: "https://cdn.discordapp.com/icons/" + id + "/" + icon + ".webp?size=64" }
        : {}),
      installed: installed.has(id),
      invite: owner || (BigInt(permissions) & 40n) !== 0n,
    }))
    .filter((g) => g.installed || g.invite)
    .sort((a, b) => Number(b.installed) - Number(a.installed));
}
