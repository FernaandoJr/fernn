import { measure } from "./metrics";
import axios from "axios";
import { apiError } from "./errors";

const blob = axios.create({
  adapter: "fetch",
  withCredentials: false,
  withXSRFToken: false,
  fetchOptions: { redirect: "error", referrerPolicy: "no-referrer", cache: "no-store" },
});
export async function sendToBlob(file: File, token: string, signal: AbortSignal) {
  const body = new FormData();
  body.set("file", file, "upload." + file.name.split(".").at(-1)!.toLowerCase());
  try {
    await measure("blob", () =>
      blob.post("https://blob.squarecloud.app/v1/objects?name=upload", body, {
        signal,
        headers: { Authorization: token },
      }),
    );
  } catch (error) {
    throw apiError(error);
  }
}
