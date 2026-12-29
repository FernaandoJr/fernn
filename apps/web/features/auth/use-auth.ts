"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { useEffect } from "react";
import { z } from "zod";
import { measure } from "@/lib/http/metrics";
import { snowflake } from "@fernn/contract";
import { currentActor, postJSON } from "@/lib/http/client";
import { ApiError } from "@/lib/http/errors";
const logoutEvent = "fernn:logout";
function protect() {
  document.documentElement.inert = true;
  document.documentElement.style.visibility = "hidden";
}
export function useCurrentUser(actorId: string) {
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
    let pending: AbortController | undefined;
    const root = document.documentElement;
    function verify() {
      if (pending) {
        pending.abort();
        void client.cancelQueries({ queryKey: ["identity", actorId], exact: true });
      }
      if (root.inert) return;
      root.style.visibility = "hidden";
      if (document.hidden) return;
      const task = new AbortController();
      pending = task;
      void client
        .fetchQuery({
          queryKey: ["identity", actorId],
          gcTime: 0,
          staleTime: 0,
          retry: false,
          networkMode: "always",
          queryFn: async ({ signal }) => {
            const data = await currentActor(AbortSignal.any([signal, task.signal]));
            return z.object({ actor: snowflake }).parse(data).actor;
          },
        })
        .then((id) => {
          if (task.signal.aborted || root.inert) return;
          if (id !== actorId) close();
          else root.style.visibility = "";
        })
        .catch(() => {
          if (!task.signal.aborted && !root.inert) close();
        });
    }
    document.addEventListener("visibilitychange", verify);
    window.addEventListener("pageshow", restore);
    return () => {
      pending?.abort();
      document.removeEventListener("visibilitychange", verify);
      if (!root.inert) root.style.visibility = "";
      channel?.close();
      window.removeEventListener("pageshow", restore);
    };
  }, [client, actorId]);
  return actorId;
}
export function useDiscordLogin() {
  return useAuthAction(false);
}
export function useLogout() {
  return useAuthAction(true);
}
function useAuthAction(logout: boolean) {
  const locale = useLocale();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ["auth", logout ? "logout" : "login"],
    mutationFn: async () => {
      if (logout) {
        document.cookie = "fernn_server=; Path=/; Max-Age=0";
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
