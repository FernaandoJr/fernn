"use client";
import { useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import type { DateRange } from "react-day-picker";
import { ptBR, enUS, es } from "react-day-picker/locale";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { dateKey, dayMs } from "./period";
function calendarDate(day: number) {
  const d = new Date(day * dayMs);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
function toUtcDay(d: Date) {
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / dayMs;
}
export default function CalendarRange({ apply }: { apply: (v: string) => void }) {
  const [value, setValue] = useState<DateRange | undefined>();
  const t = useTranslations(),
    locale = useLocale();
  const today = Math.floor(Date.now() / dayMs);
  const start = calendarDate(today - 89),
    end = calendarDate(today);
  return (
    <>
      <Calendar
        mode="range"
        locale={locale === "pt-BR" ? ptBR : locale === "es-ES" ? es : enUS}
        selected={value}
        onSelect={setValue}
        startMonth={start}
        endMonth={end}
        disabled={[{ before: start }, { after: end }]}
        className="mx-auto w-fit [--cell-size:1.9rem]!"
      />
      <Button
        disabled={!value?.from}
        className="w-full"
        onClick={() => {
          if (value?.from)
            apply(dateKey(toUtcDay(value.from)) + ".." + dateKey(toUtcDay(value.to ?? value.from)));
        }}
      >
        {t("applyPeriod")}
      </Button>
    </>
  );
}
