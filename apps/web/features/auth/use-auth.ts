"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { useEffect } from "react";
import { z } from "zod";
import { measure } from "@/lib/http/metrics";
import { postJSON } from "@/lib/http/client";
import { ApiError } from "@/lib/http/errors";
const logoutEvent = "fernn:logout";
function protect() {
  document.documentElement.inert = true;
  document.documentElement.style.visibility = "hidden";
}
export function useSessionGuard() {
  const client = useQueryClient();
  useEffect(() => {
    const channel =
      typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(logoutEvent) : null;
    function close() {
      protect();
      client.clear();
      window.location.reload();
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) close();
    }
    channel?.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (event.data === "logout" && !document.documentElement.inert) close();
    });
    window.addEventListener("pageshow", restore);
    return () => {
      channel?.close();
      window.removeEventListener("pageshow", restore);
    };
  }, [client]);
}
export function useAuthAction(logout: boolean) {
  const locale = useLocale();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ["auth", logout ? "logout" : "login"],
    mutationFn: async () => {
      if (logout) {
        protect();
        await client.cancelQueries();
        await measure("logout", () => postJSON("auth/sign-out", {}));
        return "/" + locale;
      }
      const callbackURL = "/" + locale + "/dashboard";
      const response = await measure("login", () =>
        postJSON("auth/sign-in/social", {
          provider: "discord",
          callbackURL,
          errorCallbackURL: callbackURL + "?error=login",
        }),
      );
      const result = z.object({ url: z.url() }).safeParse(response);
      if (!result.success || new URL(result.data.url).origin !== "https://discord.com")
        throw new ApiError("denied");
      return result.data.url;
    },
    onSuccess: (url) => {
      if (logout) {
        client.clear();
        if (typeof BroadcastChannel !== "undefined") {
          const channel = new BroadcastChannel(logoutEvent);
          channel.postMessage("logout");
          channel.close();
        }
      }
      window.location.assign(url);
    },
    onError: () => {
      if (logout) window.location.reload();
    },
  });
}
