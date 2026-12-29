// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { createQueryClient } from "@/lib/query/client";
import { uploadImage, waitForUpload, validFile, type Upload } from "@/features/media/upload";
import { postJSON } from "@/lib/http/client";
import { sendToBlob } from "@/lib/http/blob";
import { ApiError } from "@/lib/http/errors";

vi.mock("@/lib/http/client", () => ({ postJSON: vi.fn() }));
vi.mock("@/lib/http/blob", () => ({ sendToBlob: vi.fn() }));
const request = vi.mocked(postJSON);
const scope: Upload = {
  actorId: "234567890123456789",
  guildId: "523456789012345678",
  purpose: "welcome",
  revision: 1,
};
const id = "136355d5-92a3-405b-ad73-11b385210070";
const file = new File([new Uint8Array(512)], "welcome.gif", { type: "image/gif" });
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("rejects invalid media before contacting the API", async () => {
  for (const [name, type, size] of [
    ["bad.svg", "image/png", 512],
    ["bad.png", "text/plain", 512],
    ["bad.png", "image/png", 511],
    ["big.gif", "image/gif", 5242881],
  ] as const) {
    const item = new File([new Uint8Array(size)], name, { type });
    expect(validFile(item)).toBe(false);
    await expect(
      uploadImage(createQueryClient(), scope, item, new AbortController().signal, vi.fn()),
    ).rejects.toMatchObject({ code: "invalid" });
  }
  expect(request).not.toHaveBeenCalled();
});
it("sends once and polls until ready without retaining token or file", async () => {
  vi.useFakeTimers();
  const client = createQueryClient();
  const progress = vi.fn();
  request
    .mockResolvedValueOnce({ token: "ephemeral", id })
    .mockResolvedValueOnce({ ready: false })
    .mockResolvedValueOnce({ ready: true });
  const controller = new AbortController();
  const finished = uploadImage(client, scope, file, controller.signal, progress);
  await vi.advanceTimersByTimeAsync(1000);
  await expect(finished).resolves.toBe(id);
  expect(sendToBlob).toHaveBeenCalledExactlyOnceWith(file, "ephemeral", controller.signal);
  expect(progress.mock.calls.flat()).toEqual([
    "authorizingImage",
    "sendingImage",
    "processingImage",
  ]);
  expect(request).toHaveBeenCalledTimes(3);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});
it("stops polling on cancel", async () => {
  vi.useFakeTimers();
  const client = createQueryClient();
  request.mockResolvedValue({ ready: false });
  const controller = new AbortController();
  const result = expect(waitForUpload(client, scope, id, controller.signal)).rejects.toMatchObject({
    code: "cancelled",
  });
  await vi.advanceTimersByTimeAsync(30);
  controller.abort();
  await result;
  await vi.advanceTimersByTimeAsync(60000);
  expect(request).toHaveBeenCalledTimes(1);
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});
it("caps polling at twelve attempts", async () => {
  vi.useFakeTimers();
  request.mockResolvedValue({ ready: false });
  const result = expect(
    waitForUpload(createQueryClient(), scope, id, new AbortController().signal),
  ).rejects.toMatchObject({ code: "unavailable" });
  await vi.advanceTimersByTimeAsync(60000);
  await result;
  expect(request).toHaveBeenCalledTimes(12);
});
it("rejects expiry during transfer and never sends the file twice", async () => {
  const client = createQueryClient();
  request.mockResolvedValueOnce({ id, token: "expired" });
  vi.mocked(sendToBlob).mockRejectedValueOnce(new ApiError("denied", 403));
  await expect(
    uploadImage(client, scope, file, new AbortController().signal, vi.fn()),
  ).rejects.toMatchObject({ code: "denied" });
  expect(request).toHaveBeenCalledTimes(1);
  expect(sendToBlob).toHaveBeenCalledTimes(1);
  client.clear();
});
it("does not retry the authorization after a rejection", async () => {
  request.mockRejectedValue(new ApiError("limited"));
  await expect(
    uploadImage(createQueryClient(), scope, file, new AbortController().signal, vi.fn()),
  ).rejects.toMatchObject({ code: "limited" });
  expect(request).toHaveBeenCalledTimes(1);
  expect(sendToBlob).not.toHaveBeenCalled();
});
