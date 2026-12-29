"use client";
import { AreaChart, Area, CartesianGrid, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "./ui/chart";
import { Card, CardDescription } from "./ui/card";
import type { DailyActivity, History } from "@fernn/contract";
import { useTranslations, useLocale } from "next-intl";
export default function Chart({
  values,
  stats,
}:
  { values: History[]; stats?: never } | { values: DailyActivity[]; stats: "traffic" | "growth" }) {
  const locale = useLocale(),
    t = useTranslations();
  const dates = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const series = Array.from({ length: 30 }, (_, i) => {
    const day = Math.floor(Date.now() / 86400000) - 29 + i;
    return {
      chat: 0,
      voice: 0,
      messages: 0,
      voiceEntries: 0,
      joins: 0,
      leaves: 0,
      ...values.find((v) => v.day === day),
      date: dates.format(day * 86400000),
    };
  });
  return (
    <Card className="min-w-0 gap-2 p-4 board:p-6">
      <h3 className="text-2xl font-semibold tracking-tight">{stats ? t(stats) : t("days")}</h3>
      {!values.length && <CardDescription>{t("untracked")}</CardDescription>}
      <ChartContainer className="aspect-auto h-[235px] w-full min-w-0" config={{}}>
        <AreaChart data={series} margin={{ top: 18, right: 18, left: 18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#ffffff12" />
          <XAxis
            dataKey="date"
            minTickGap={30}
            stroke="#bdb4cd"
            tickLine={false}
            axisLine={false}
            fontSize={12}
          />
          <ChartTooltip content={<ChartTooltipContent />} />
          {stats ? (
            <>
              {(stats === "traffic" ? ["messages", "voiceEntries"] : ["joins", "leaves"]).map(
                (key, i) => (
                  <Area
                    key={key}
                    dataKey={key}
                    name={t(key)}
                    stroke={i ? "#6ee4c7" : "#bba0ff"}
                    fill={i ? "#6ee4c733" : "#bba0ff44"}
                  />
                ),
              )}
            </>
          ) : (
            <>
              <Area
                dataKey="chat"
                name={t("chat")}
                stroke="#cd9bff"
                fill="#c994ff35"
                strokeWidth={2}
              />
              <Area
                dataKey="voice"
                name={t("audio")}
                stroke="#6ee4c7"
                fill="#6ee4c733"
                strokeWidth={2}
              />
            </>
          )}
        </AreaChart>
      </ChartContainer>
    </Card>
  );
}
