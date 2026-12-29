import { z } from "zod";
import type { MediaPurpose, MediaRequest } from "@fernn/contract";

export function previewUrl(guild: string, purpose: MediaPurpose, revision: number) {
  return "/api/media/" + guild + "?" + new URLSearchParams({ purpose, revision: String(revision) });
}

async function request(guild: string, body: MediaRequest, signal: AbortSignal): Promise<unknown> {
  const result = await fetch("/api/media/" + guild, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data: unknown = await result.json();
  if (!result.ok)
    throw Error(
      z
        .object({ error: z.enum(["limited", "invalid", "unavailable", "conflict", "denied"]) })
        .parse(data).error,
    );
  return data;
}

export async function uploadImage(
  guild: string,
  purpose: MediaPurpose,
  revision: number,
  file: File,
  signal: AbortSignal,
) {
  const { id, token } = z
    .object({ id: z.uuid(), token: z.string() })
    .parse(await request(guild, { operation: "upload", purpose, revision }, signal));
  const data = new FormData();
  data.set("file", file, "upload." + file.name.split(".").at(-1)!.toLowerCase());
  const sent = await fetch("https://blob.squarecloud.app/v1/objects?name=upload", {
    method: "POST",
    headers: { Authorization: token },
    body: data,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal,
  });
  if (!sent.ok)
    throw Error(sent.status === 429 ? "limited" : sent.status === 400 ? "invalid" : "unavailable");
  for (let attempt = 0; attempt < 12; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, Math.min(attempt * 650, 3000)));
    const { ready } = z
      .object({ ready: z.boolean() })
      .parse(await request(guild, { operation: "status", id, purpose, revision }, signal));
    if (ready) return id;
  }
  throw Error("unavailable");
}
