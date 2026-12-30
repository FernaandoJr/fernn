import { BotLineDuotone } from "@icons-d2/react/icons/bot-line-duotone";
import { DatabaseLineDuotone } from "@icons-d2/react/icons/database-line-duotone";
import { GlobalLineDuotone } from "@icons-d2/react/icons/global-line-duotone";
import { ArticleLayout } from "@/components/article";
import { Item, ItemGroup } from "@/components/ui/item";
import { Badge } from "@/components/ui/badge";
import { health } from "@/lib/health";
import { language, translate, type Params } from "@/lib/locales";
export const dynamic = "force-dynamic";
const services = [
  ["site", GlobalLineDuotone],
  ["database", DatabaseLineDuotone],
  ["bot", BotLineDuotone],
] as const;

export default async function Page({ params }: Params) {
  const state = await health(),
    t = translate(language((await params).locale));
  return (
    <ArticleLayout title={t("status")}>
      <ItemGroup className="gap-3">
        {services.map(([k, Icon]) => {
          const online = k === "site" || state[k];
          return (
            <Item
              key={k}
              role="listitem"
              variant="outline"
              className="flex-nowrap justify-between gap-2 border-border bg-card text-base text-foreground"
            >
              <span className="flex items-center gap-2">
                <Icon size={20} className="shrink-0" />
                {t(k)}
              </span>
              <Badge
                variant={online ? "secondary" : "destructive"}
                className={online ? undefined : "bg-destructive/50 dark:bg-destructive/50"}
              >
                {t(online ? "online" : "offline")}
              </Badge>
            </Item>
          );
        })}
      </ItemGroup>
    </ArticleLayout>
  );
}
