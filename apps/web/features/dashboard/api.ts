import { measure } from "@/lib/http/metrics";
import { reply, type Action, type Snapshot } from "@fernn/contract";
import { postJSON } from "@/lib/http/client";
import { ApiError } from "@/lib/http/errors";
export type Scope = { actorId: string; guildId: string };
export type WriteAction = Exclude<Action, { kind: "read" }>;
export async function requestDashboard(
  { actorId, guildId }: Scope,
  action: Action,
  signal?: AbortSignal,
): Promise<Snapshot> {
  return measure(
    action.kind,
    async () => {
      const parsed = reply.safeParse(
        await postJSON(`dashboard/${guildId}`, action, signal, actorId),
      );
      if (!parsed.success) throw new ApiError("malformed");
      const value = parsed.data;
      if (!value.ok) throw new ApiError(value.error);
      if (value.data.server.id !== guildId || value.data.player.id !== actorId)
        throw new ApiError("denied");
      return value.data;
    },
    (result) => action.kind === "moderate" && result.admin?.operation?.status === "unknown",
  );
}
