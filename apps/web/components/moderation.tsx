"use client";
import { useModeration } from "@/features/moderation/use-moderation";
import type { Scope } from "@/features/dashboard/api";
import { Controller } from "react-hook-form";
import { useTranslations } from "next-intl";
import { motion, useReducedMotion } from "motion/react";
import { Choice } from "./choice";
import { Card } from "./ui/card";
import { FieldError, FieldLabel } from "./ui/field";
import { Alert, AlertDescription } from "./ui/alert";

import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";
export function Moderation({ scope, tracking }: { scope: Scope; tracking: boolean }) {
  const t = useTranslations(),
    reduce = useReducedMotion();
  const { review, setReview, notice, busy, control, register, watch, errors, submit, apply } =
    useModeration(scope, tracking);
  if (!tracking)
    return (
      <Alert>
        <AlertDescription>{t("trackingRequired")}</AlertDescription>
      </Alert>
    );
  return (
    <Card className="min-w-0 wrap-anywhere p-4 board:p-6">
      {review ? (
        <motion.div
          className="flex min-w-0 flex-col gap-6"
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h3 className="text-xl font-semibold tracking-tight">{t(review.operation)}</h3>
          <p>
            {t("target")} · {review.target}
          </p>
          <p>{review.reason}</p>
          {review.operation === "timeout" && (
            <p>
              {t("minutes")} · {review.minutes}
            </p>
          )}
          <div className="flex flex-wrap justify-between gap-3">
            <Button variant="secondary" disabled={busy} onClick={() => setReview(null)}>
              {t("cancel")}
            </Button>
            <Button
              variant={review.operation === "timeout" ? "destructive" : "default"}
              aria-busy={busy}
              disabled={busy}
              onClick={() => {
                void apply();
              }}
            >
              {t("confirm")}
            </Button>
          </div>
        </motion.div>
      ) : (
        <form
          className="flex min-w-0 flex-col gap-6"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <FieldLabel className="w-full flex-col items-stretch text-muted-foreground">
            {t("target")}
            <Input
              className="h-10 max-md:h-12 text-foreground"
              {...register("target")}
              aria-invalid={!!errors.target}
              inputMode="numeric"
              required
            />
          </FieldLabel>
          {errors.target && (
            <FieldError>
              {t("target")} · {t("invalid")}
            </FieldError>
          )}
          <Controller
            name="operation"
            control={control}
            render={({ field }) => (
              <Choice
                label={t("operation")}
                options={["warn", "timeout", "untimeout"].map((id) => ({ id, name: t(id) }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          {watch("operation") === "timeout" && (
            <FieldLabel className="w-full flex-col items-stretch text-muted-foreground">
              {t("minutes")}
              <Input
                className="h-10 max-md:h-12 text-foreground"
                type="number"
                min={1}
                max={40320}
                {...register("minutes", { valueAsNumber: true })}
                aria-invalid={!!errors.minutes}
              />
            </FieldLabel>
          )}
          {errors.minutes && <FieldError>{t("numberRange", { min: 1, max: 40320 })}</FieldError>}
          <FieldLabel className="w-full flex-col items-stretch text-muted-foreground">
            {t("reason")}
            <Textarea
              className="text-foreground"
              {...register("reason")}
              aria-invalid={!!errors.reason}
              maxLength={300}
              required
            />
          </FieldLabel>
          {errors.reason && (
            <FieldError>
              {t("reason")} · {t("invalid")}
            </FieldError>
          )}
          <Button type="submit">{t("review")}</Button>
        </form>
      )}
      {notice && (
        <Alert role="status">
          <AlertDescription>{t(notice)}</AlertDescription>
        </Alert>
      )}
    </Card>
  );
}
