import type { MediaPurpose } from "@fernn/contract";

export function previewUrl(guild: string, purpose: MediaPurpose, revision: number) {
  return "/api/media/" + guild + "?" + new URLSearchParams({ purpose, revision: String(revision) });
}
