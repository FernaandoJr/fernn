import { action, snowflake, type Reply } from "@fernn/contract";
import { backend } from "../../../../lib/auth";
import { requestIdentity } from "../../../../lib/session";
import { dispatch } from "../../../../lib/bridge";
const codes = { invalid: 400, denied: 403, limited: 429, unavailable: 503, conflict: 409 };
function respond(value: Reply) {
  return Response.json(value, {
    status: value.ok ? 200 : codes[value.error],
    headers: {
      "Cache-Control": "no-store",
      ...(!value.ok && value.error === "limited" ? { "Retry-After": "60" } : {}),
    },
  });
}
export async function POST(request: Request, { params }: { params: Promise<{ guild: string }> }) {
  const { guild } = await params;
  if (
    !snowflake.safeParse(guild).success ||
    request.headers.get("content-type") !== "application/json" ||
    Number(request.headers.get("content-length") ?? Infinity) > 65536
  )
    return respond({ ok: false, error: "invalid" });
  try {
    const { pool, options } = backend();
    if (request.headers.get("origin") !== options.baseURL)
      return respond({ ok: false, error: "denied" });
    const user = await requestIdentity(request);
    if (!user)
      return Response.json(
        { ok: false, error: "denied" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    const body = action.safeParse(await request.json().catch(() => null));
    if (!body.success) return respond({ ok: false, error: "invalid" });
    return respond(await dispatch(pool, user.actor, guild, body.data));
  } catch {
    return respond({ ok: false, error: "unavailable" });
  }
}
