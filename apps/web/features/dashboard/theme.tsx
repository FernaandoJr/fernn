"use client";
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { GeistSans } from "geist/font/sans";
import { Toaster } from "@/components/ui/sonner";

const panel =
  "antialiased [&_.border]:border-border [&_button.border]:border-input motion-reduce:[&_*]:transition-none motion-reduce:[&_*]:animate-none [--color-sidebar-foreground:var(--color-foreground)] [--color-sidebar-primary:var(--color-primary)] [--color-sidebar-primary-foreground:var(--color-primary-foreground)] [--color-sidebar-border:var(--color-border)] [--color-sidebar-accent:var(--color-accent)] [--color-sidebar-accent-foreground:var(--color-foreground)] [--color-sidebar-ring:var(--color-ring)] [--color-card-foreground:var(--color-foreground)] [--color-popover-foreground:var(--color-foreground)] [--color-secondary-foreground:var(--color-foreground)] [--color-accent-foreground:var(--color-foreground)] [--color-chart-1:var(--color-foreground)] [--color-chart-2:#909090] [--color-chart-3:#747474] [--color-chart-4:#606060] [--color-chart-5:#444444] [--radius-lg:10px] [--radius-xl:14px] [--radius-md:8px]";
const light =
  "scheme-light [--color-background:#fff] [--color-foreground:#0a0a0a] [--color-card:#fff] [--color-popover:#fff] [--color-primary:#171717] [--color-primary-foreground:#fafafa] [--color-secondary:#f5f5f5] [--color-muted:#f5f5f5] [--color-muted-foreground:#666] [--color-accent:#ededed] [--color-destructive:#b91c1c] [--color-border:#e5e5e5] [--color-input:#e5e5e5] [--color-sidebar:#fafafa] [--color-ring:#737373]";
const dark =
  "scheme-dark [--color-background:#0a0a0a] [--color-foreground:#fafafa] [--color-card:#171717] [--color-popover:#171717] [--color-primary:#fafafa] [--color-primary-foreground:#171717] [--color-secondary:#262626] [--color-muted:#262626] [--color-muted-foreground:#a3a3a3] [--color-accent:#262626] [--color-destructive:#ffa1a1] [--color-border:#ffffff1a] [--color-input:#ffffff26] [--color-sidebar:#171717] [--color-ring:#a3a3a3]";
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
