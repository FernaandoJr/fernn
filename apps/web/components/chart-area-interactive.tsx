"use client";

import { usePeriod, changePeriod as setTimeRange } from "@/features/dashboard/use-period";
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
  const { key: timeRange, start, end } = usePeriod();
  const t = useTranslations(),
    locale = useLocale(),
    uid = React.useId();
  const days = end - start;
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
    const day = start + i;
    return {
      ...values.find((v) => v.day === day),
      date: dates.format(day * 86400000),
    };
  });
  return (
    <Card className="@container/card min-w-0 gap-3 py-4 shadow-none">
      <CardHeader className="px-4 text-sm">
        <CardTitle>{stats ? t(stats) : t("activity")}</CardTitle>
        <CardDescription className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {filteredData.some((v) => "day" in v)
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
            value={timeRange === "7d" || timeRange === "30d" ? timeRange : ""}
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
          <Select
            value={timeRange === "7d" || timeRange === "30d" ? timeRange : ""}
            onValueChange={setTimeRange}
          >
            <SelectTrigger
              className="flex w-26 **:data-[slot=select-value]:block **:data-[slot=select-value]:truncate @[767px]/card:hidden"
              size="sm"
              aria-label={t("range")}
            >
              <SelectValue placeholder={t("range")} />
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
        <ChartContainer config={chartConfig} className="aspect-auto h-[176px] w-full">
          <AreaChart data={filteredData}>
            <defs>
              {series.map((key) => (
                <linearGradient key={key} id={uid + key} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={"var(--color-" + key + ")"} stopOpacity={0.12} />
                  <stop offset="95%" stopColor={"var(--color-" + key + ")"} stopOpacity={0.02} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="2 4" />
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
                isAnimationActive={false}
                dot={days === 1}
                strokeDasharray={key === series[1] ? "6 2" : undefined}
              />
            ))}
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}
