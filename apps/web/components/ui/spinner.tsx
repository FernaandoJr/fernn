import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Loader2Icon } from "lucide-react";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  const t = useTranslations();
  return (
    <Loader2Icon
      role="status"
      aria-label={t("loading")}
      className={cn("size-4 motion-safe:animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
