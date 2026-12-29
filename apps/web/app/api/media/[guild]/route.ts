import { compactDecrypt, generateKeyPair, exportSPKI } from "jose";
import { mediaRequest, snowflake } from "@fernn/contract";
import { z } from "zod";
import { backend } from "../../../../lib/auth";
import { requestIdentity } from "../../../../lib/session";
import { dispatch } from "../../../../lib/bridge";

const codes = { invalid: 400, denied: 403, conflict: 409, limited: 429, unavailable: 503 };
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
function reject(error: keyof typeof codes) {
  return Response.json({ error }, { status: codes[error], headers });
}
const preview = z.object({
  url: z.url(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  mime: z.enum(["image/webp", "image/png", "image/jpeg", "image/gif"]),
  size: z.int().min(512).max(5242880),
});
async function handle(request: Request, { params }: { params: Promise<{ guild: string }> }) {
  try {
    const { pool, options } = backend();
    const { guild } = await params;
    if (!snowflake.safeParse(guild).success) return reject("invalid");
    const get = request.method === "GET";
    if (
      get
        ? request.headers.get("sec-fetch-site") !== "same-origin"
        : request.headers.get("origin") !== options.baseURL
    )
      return reject("denied");
    if (
      !get &&
      (request.headers.get("content-type") !== "application/json" ||
        Number(request.headers.get("content-length") ?? Infinity) > 1024)
    )
      return reject("invalid");
    const query = new URL(request.url).searchParams;
    const parsed = mediaRequest.safeParse(
      get
        ? {
            operation: "preview",
            purpose: query.get("purpose"),
            revision: Number(query.get("revision") ?? -1),
          }
        : await request.json().catch(() => null),
    );
    if (!parsed.success || get !== (parsed.data.operation === "preview")) return reject("invalid");
    const user = await requestIdentity(request);
    if (!user) return Response.json({ error: "denied" }, { status: 401, headers });
    const { publicKey, privateKey } = await generateKeyPair("ECDH-ES", { crv: "P-256" });
    const recipient = (await exportSPKI(publicKey))
      .replace(/-----[^-]+-----|\s/g, "")
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "");
    const reply = await dispatch(pool, user.actor, guild, {
      kind: "media",
      recipient,
      request: parsed.data,
    });
    if (!reply.ok) return reject(reply.error);
    const { plaintext } = await compactDecrypt(reply.sealed, privateKey, {
      keyManagementAlgorithms: ["ECDH-ES"],
      contentEncryptionAlgorithms: ["A256GCM"],
    });
    const value: unknown = JSON.parse(new TextDecoder().decode(plaintext));
    if (parsed.data.operation === "upload")
      return Response.json(z.object({ id: z.uuid(), token: z.string().min(1) }).parse(value), {
        headers,
      });
    if (parsed.data.operation === "status")
      return Response.json(z.object({ ready: z.boolean() }).parse(value), { headers });
    const file = preview.parse(value);
    const url = new URL(file.url);
    if (url.origin !== "https://files.squarecloud.dev") return reject("unavailable");
    const data = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!data.ok || !data.body) return reject("unavailable");
    const reader = data.body.getReader();
    const bytes = new Uint8Array(file.size);
    let offset = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.length > file.size) {
        await reader.cancel();
        return reject("unavailable");
      }
      bytes.set(chunk.value, offset);
      offset += chunk.value.length;
    }
    if (
      offset !== file.size ||
      Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex") !== file.sha256
    )
      return reject("unavailable");
    return new Response(bytes, { headers: { ...headers, "Content-Type": file.mime } });
  } catch {
    return reject("unavailable");
  }
}
export { handle as GET, handle as POST };
