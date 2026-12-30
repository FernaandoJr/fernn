"use client";

import { CheckCircleLineDuotone } from "@icons-d2/react/icons/check-circle-line-duotone";
import { CloseCircleLineDuotone } from "@icons-d2/react/icons/close-circle-line-duotone";
import { DangerTriangleLineDuotone } from "@icons-d2/react/icons/danger-triangle-line-duotone";
import { InfoCircleLineDuotone } from "@icons-d2/react/icons/info-circle-line-duotone";
import { LoaderLineDuotone } from "@icons-d2/react/icons/loader-line-duotone";
import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: <CheckCircleLineDuotone className="size-4" />,
        info: <InfoCircleLineDuotone className="size-4" />,
        warning: <DangerTriangleLineDuotone className="size-4" />,
        error: <CloseCircleLineDuotone className="size-4" />,
        loading: <LoaderLineDuotone className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
