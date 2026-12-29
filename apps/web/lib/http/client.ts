import axios from "axios";
import { apiError, ApiError } from "./errors";

const internal = axios.create({
  baseURL: "/api",
  allowAbsoluteUrls: false,
  timeout: 20_000,
  headers: { Accept: "application/json", "Content-Type": "application/json" },
});
type Endpoint = `dashboard/${string}` | `media/${string}` | "auth/sign-in/social" | "auth/sign-out";
export async function postJSON(
  path: Endpoint,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  if (!/^(?:(?:dashboard|media)\/[1-9]\d{16,19}|auth\/(?:sign-in\/social|sign-out))$/.test(path))
    throw new ApiError("invalid");
  try {
    const response = await internal.post<unknown>(path, body, { signal });
    return response.data;
  } catch (error) {
    throw apiError(error);
  }
}
