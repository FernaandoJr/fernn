"use client";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { GeistSans } from "geist/font/sans";
import { Toaster } from "@/components/ui/sonner";

// These utilities also scope portals mounted under body. Public pages keep their theme.
const panel = [
  "antialiased motion-reduce:[&_*]:transition-none motion-reduce:[&_*]:animate-none",
  "[--radius-md:8px] [--radius-lg:12px] [--radius-xl:16px] [--radius-2xl:24px]",
  "[--color-sidebar-foreground:var(--color-foreground)] [--color-sidebar-primary:var(--color-primary)] [--color-sidebar-primary-foreground:var(--color-primary-foreground)]",
  "[--color-sidebar-accent:var(--color-accent)] [--color-sidebar-accent-foreground:var(--color-foreground)] [--color-sidebar-border:var(--color-border)] [--color-sidebar-ring:var(--color-ring)]",
  "[--color-card-foreground:var(--color-foreground)] [--color-popover-foreground:var(--color-foreground)] [--color-secondary-foreground:var(--color-foreground)] [--color-accent-foreground:var(--color-foreground)]",
  "[--color-chart-1:var(--color-foreground)] [--color-chart-2:var(--color-muted-foreground)] [--color-chart-3:#747474] [--color-chart-4:#606060] [--color-chart-5:#444444]",
  "[&_[data-slot=button]]:shadow-none",
  "[&_form_[data-slot=button][data-size=default]]:min-h-10 max-md:[&_form_[data-slot=button][data-size=default]]:min-h-12 [&_[data-slot=button][data-size=icon]]:min-h-10 [&_[data-slot=button][data-size=icon]]:min-w-10",
  "[&_:is([data-slot=button],[data-slot=badge])[data-variant=destructive]]:bg-destructive [&_:is([data-slot=button],[data-slot=badge])[data-variant=destructive]]:text-background [&_[data-slot=button][data-variant=destructive]:hover]:bg-destructive/90",
  "[&_:is([data-slot=popover-content],[data-slot=dropdown-menu-content],[data-slot=select-content])]:rounded-xl [&_:is([data-slot=popover-content],[data-slot=dropdown-menu-content],[data-slot=select-content])]:shadow-[0_4px_16px_var(--floating)]",
  "[&_:is([data-slot=dialog-content],[data-slot=alert-dialog-content])]:rounded-xl [&_:is([data-slot=dialog-content],[data-slot=alert-dialog-content])]:shadow-[0_8px_32px_var(--modal)]",
  "[&_:where(.border)]:border-border [&_:is([data-slot=input],[data-slot=textarea],[data-slot=select-trigger]):not([aria-invalid=true])]:border-input",
  "[&_[data-slot=card]]:rounded-lg [&_[data-slot=card]]:shadow-none",
  "[&_:focus-visible]:ring-ring [&_:focus-visible]:ring-offset-background [&_:focus-visible]:ring-offset-1 [&_form_:focus-visible]:ring-offset-4 [&_main_:is(input,textarea):focus-visible]:ring-2",
].join(" ");
const light = [
  "scheme-light [--color-background:#fff] [--color-foreground:#171717] [--color-card:#fff] [--color-popover:#fff] [--color-sidebar:#fafafa]",
  "[--color-primary:#171717] [--color-primary-foreground:#fff] [--color-secondary:#f5f5f5] [--color-muted:#f5f5f5] [--color-muted-foreground:#525252] [--color-accent:#f5f5f5]",
  "[--color-destructive:#b91c1c] [--color-border:#e5e5e5] [--color-input:#7a7a7a] [--color-ring:#525252]",
  "[--selected:#e5e5e5] [--success:#166534] [--attention:#92400e] [--floating:#0000001f] [--modal:#00000029]",
].join(" ");
const dark = [
  "scheme-dark [--color-background:#0a0a0a] [--color-foreground:#fafafa] [--color-card:#171717] [--color-popover:#202020] [--color-sidebar:#171717]",
  "[--color-primary:#fafafa] [--color-primary-foreground:#171717] [--color-secondary:#262626] [--color-muted:#262626] [--color-muted-foreground:#b8b8b8] [--color-accent:#262626]",
  "[--color-destructive:#fca5a5] [--color-border:#303030] [--color-input:#909090] [--color-ring:#d4d4d4]",
  "[--selected:#383838] [--success:#86efac] [--attention:#fcd34d] [--floating:#0000003d] [--modal:#00000052]",
].join(" ");
const Theme = createContext<{ night: boolean; toggle: () => void } | null>(null);
export function usePanelTheme() {
  const theme = useContext(Theme);
  if (!theme) throw Error("Missing panel theme");
  return theme;
}
export function PanelTheme({ children, initial }: { children: ReactNode; initial: boolean }) {
  const [night, setNight] = useState(initial);
  const classes = panel + " " + (night ? dark : light) + " " + GeistSans.className;
  // Radix and Sonner mount outside the dashboard, directly under body.
  useLayoutEffect(() => {
    const root = document.documentElement,
      body = document.body;
    const wasDark = root.classList.contains("dark");
    const added = classes.split(" ").filter((cls) => !body.classList.contains(cls));
    const original = body.style.fontFamily;
    root.classList.toggle("dark", night);
    body.classList.add(...added);
    body.style.fontFamily = GeistSans.style.fontFamily;
    return () => {
      root.classList.toggle("dark", wasDark);
      body.classList.remove(...added);
      body.style.fontFamily = original;
    };
  }, [classes, night]);
  function toggle() {
    document.cookie =
      "fernn_theme=" + (night ? "light" : "dark") + "; Path=/; Max-Age=31536000; SameSite=Lax";
    setNight(!night);
  }
  return (
    <Theme.Provider value={{ night, toggle }}>
      <div
        data-panel={night ? "dark" : "light"}
        className={classes + " bg-sidebar text-foreground"}
      >
        {children}
        <Toaster theme={night ? "dark" : "light"} />
      </div>
    </Theme.Provider>
  );
}
