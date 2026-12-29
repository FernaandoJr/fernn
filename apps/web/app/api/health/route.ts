import { health } from "../../../lib/health";
export const dynamic = "force-dynamic";
export async function GET() {
  const state = await health();
  return Response.json(state, {
    status: state.bot ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
