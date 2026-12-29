import { ArticleLayout } from "@/components/article";
import { Item, ItemGroup } from "@/components/ui/item";
import { Badge } from "@/components/ui/badge";
import { health } from "../../../lib/health";
import { language, translate, type Params } from "../../../lib/locales";
export const dynamic = "force-dynamic";
export default async function Page({ params }: Params) {
  const state = await health(),
    t = translate(language((await params).locale));
  return (
    <ArticleLayout title={t("status")}>
      <ItemGroup className="gap-3">
        {(["site", "database", "bot"] as const).map((k) => (
          <Item
            key={k}
            role="listitem"
            variant="outline"
            className="justify-between border-border bg-card text-base text-foreground"
          >
            {t(k)}{" "}
            <Badge variant={k === "site" || state[k] ? "secondary" : "destructive"}>
              {t(k === "site" || state[k] ? "online" : "offline")}
            </Badge>
          </Item>
        ))}
      </ItemGroup>
    </ArticleLayout>
  );
}
