import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { LoaderLineDuotone } from "@icons-d2/react/icons/loader-line-duotone";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  const t = useTranslations();
  return (
    <LoaderLineDuotone
      role="status"
      aria-label={t("loading")}
      className={cn("size-4 motion-safe:animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
