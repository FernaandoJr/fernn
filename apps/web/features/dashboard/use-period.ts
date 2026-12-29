"use client";
import { useSyncExternalStore } from "react";
function subscribe(update: () => void) {
  window.addEventListener("popstate", update);
  window.addEventListener("fernn-range", update);
  return () => {
    window.removeEventListener("popstate", update);
    window.removeEventListener("fernn-range", update);
  };
}
import { period } from "./period";
export function usePeriod() {
  const params = new URLSearchParams(
    useSyncExternalStore(
      subscribe,
      () => location.search,
      () => "",
    ),
  );
  return period(params?.get("range") ?? params?.get("traffic") ?? params?.get("growth"));
}
export function changePeriod(next: string) {
  const url = new URL(window.location.href);
  url.searchParams.set("range", next);
  url.searchParams.delete("traffic");
  url.searchParams.delete("growth");
  if (url.href !== window.location.href) {
    window.history.pushState(null, "", url);
    window.dispatchEvent(new Event("fernn-range"));
  }
}
