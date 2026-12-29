import { identity } from "@/lib/session";

export const dynamic = "force-dynamic";
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const session = await identity();
    return session
      ? Response.json({ actor: session.actor }, { headers })
      : new Response(null, { status: 401, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
