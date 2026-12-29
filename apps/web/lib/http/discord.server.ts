import axios from "axios";
import { apiError } from "./errors";
import { measure } from "./metrics";
const discord = axios.create({
  adapter: "fetch",
  timeout: 6500,
  withCredentials: false,
  withXSRFToken: false,
  fetchOptions: { redirect: "error", cache: "no-store", referrerPolicy: "no-referrer" },
});
export function currentGuilds(token: string) {
  return measure("guilds", async () => {
    try {
      const response = await discord.get<unknown>(
        "https://discord.com/api/v10/users/@me/guilds?limit=200",
        {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.timeout(6500),
        },
      );
      return response.data;
    } catch (error) {
      throw apiError(error);
    }
  });
}
