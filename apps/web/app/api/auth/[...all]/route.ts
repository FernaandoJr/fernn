import { z } from "zod";
import { backend } from "../../../../lib/auth";
const signIn = z.strictObject({
  provider: z.literal("discord"),
  callbackURL: z.string().regex(/^\/(?:pt-BR|en-US|es-ES)\/dashboard$/),
  errorCallbackURL: z
    .string()
    .regex(/^\/(?:pt-BR|en-US|es-ES)\/dashboard\?error=login$/)
    .optional(),
});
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
    if (request.method === "POST") {
      if (
        request.headers.get("content-type") !== "application/json" ||
        Number(request.headers.get("content-length") ?? Infinity) > 4096
      )
        return new Response(null, { status: 400 });
      const schema = new URL(request.url).pathname.endsWith("/social")
        ? signIn
        : z.strictObject({});
      if (
        !schema.safeParse(
          await request
            .clone()
            .json()
            .catch(() => null),
        ).success
      )
        return new Response(null, { status: 400 });
    }
    return await auth.handler(request);
  } catch {
    return new Response(null, { status: 503 });
  }
}
export { handle as GET, handle as POST };
