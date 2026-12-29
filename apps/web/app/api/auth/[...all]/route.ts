import { backend } from "../../../../lib/auth";
const allowed = new Set([
  "POST /api/auth/sign-in/social",
  "GET /api/auth/callback/discord",
  "POST /api/auth/sign-out",
  "GET /api/auth/get-session",
]);
async function handle(request: Request) {
  if (!allowed.has(request.method + " " + new URL(request.url).pathname))
    return new Response(null, { status: 404 });
  try {
    const { auth, options } = backend();
    if (request.method === "POST" && request.headers.get("origin") !== options.baseURL)
      return new Response(null, { status: 403 });
    return await auth.handler(request);
  } catch {
    return new Response(null, { status: 503 });
  }
}
export { handle as GET, handle as POST };
