"use client";

import { useSearchParams } from "next/navigation";
import * as React from "react";
import { Area, AreaChart, CartesianGrid, XAxis } from "recharts";

import { useTranslations, useLocale } from "next-intl";
import type { DailyActivity, History } from "@fernn/contract";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export function ChartAreaInteractive({
  values,
  stats,
}:
  { values: History[]; stats?: never } | { values: DailyActivity[]; stats: "traffic" | "growth" }) {
  const key = stats ?? "range";
  const timeRange = useSearchParams().get(key) === "7d" ? "7d" : "30d";
  function setTimeRange(value: string) {
    const url = new URL(window.location.href);
    if (value === "7d") url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    window.history.replaceState(null, "", url);
  }
  const t = useTranslations(),
    locale = useLocale(),
    uid = React.useId();
  const days = timeRange === "7d" ? 7 : 30;
  const today = Math.floor(Date.now() / 86400000);
  const dates = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const series =
    stats === "traffic"
      ? ["messages", "voiceEntries"]
      : stats === "growth"
        ? ["joins", "leaves"]
        : ["chat", "voice"];
  const chartConfig: ChartConfig = Object.fromEntries(
    series.map((key, i) => [
      key,
      {
        label: t(key === "voice" ? "audio" : key),
        color: i ? "var(--color-chart-2)" : "var(--color-chart-1)",
      },
    ]),
  );
  const filteredData = Array.from({ length: days }, (_, i) => {
    const day = today - days + 1 + i;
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
    <Card className="@container/card min-w-0">
      <CardHeader>
        <CardTitle>{stats ? t(stats) : t("activity")}</CardTitle>
        <CardDescription className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {values.length
            ? series.map((key, i) => (
                <span key={key} className="flex items-center gap-1.5">
                  <span
                    className={
                      i ? "size-2 rounded-full bg-chart-2" : "size-2 rounded-full bg-chart-1"
                    }
                  />
                  {chartConfig[key]?.label}
                </span>
              ))
            : t("untracked")}
        </CardDescription>
        <CardAction>
          <ToggleGroup
            type="single"
            value={timeRange}
            aria-label={t("range")}
            onValueChange={(value) => {
              if (value) setTimeRange(value);
            }}
            variant="outline"
            className="hidden *:data-[slot=toggle-group-item]:px-4! @[767px]/card:flex"
          >
            <ToggleGroupItem value="30d">{t("month")}</ToggleGroupItem>
            <ToggleGroupItem value="7d">{t("week")}</ToggleGroupItem>
          </ToggleGroup>
          <Select value={timeRange} onValueChange={setTimeRange}>
            <SelectTrigger
              className="flex w-26 **:data-[slot=select-value]:block **:data-[slot=select-value]:truncate @[767px]/card:hidden"
              size="sm"
              aria-label={t("range")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="30d" className="rounded-lg">
                {t("month")}
              </SelectItem>
              <SelectItem value="7d" className="rounded-lg">
                {t("week")}
              </SelectItem>
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent className="min-w-0 px-2 sm:px-6">
        <ChartContainer config={chartConfig} className="aspect-auto h-[250px] w-full">
          <AreaChart data={filteredData}>
            <defs>
              {series.map((key) => (
                <linearGradient key={key} id={uid + key} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={"var(--color-" + key + ")"} stopOpacity={0.72} />
                  <stop offset="95%" stopColor={"var(--color-" + key + ")"} stopOpacity={0.06} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              stroke="var(--color-muted-foreground)"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={32}
            />
            <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
            {series.map((key) => (
              <Area
                key={key}
                dataKey={key}
                type="monotone"
                fill={"url(#" + uid + key + ")"}
                stroke={"var(--color-" + key + ")"}
                stackId={stats ? undefined : "xp"}
              />
            ))}
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
