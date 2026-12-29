"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion, useReducedMotion } from "motion/react";
import { z } from "zod";
import { snowflake, type Action, type Reply } from "@fernn/contract";
import { statusLabels } from "@/features/moderation/operations";
import { Choice } from "./choice";
import { Card } from "./ui/card";
import { FieldError, FieldLabel } from "./ui/field";
import { Alert, AlertDescription } from "./ui/alert";

import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Button } from "./ui/button";
const schema = z.object({
  target: snowflake,
  operation: z.enum(["warn", "timeout", "untimeout"]),
  reason: z.string().trim().min(1).max(300),
  minutes: z.int().min(1).max(40320),
});
type Fields = z.infer<typeof schema>;
export function Moderation({
  save,
  tracking,
}: {
  tracking: boolean;
  save: (request: Extract<Action, { kind: "moderate" }>) => Promise<Reply>;
}) {
  const t = useTranslations(),
    reduce = useReducedMotion();
  const [review, setReview] = useState<Fields | null>(null);
  const [notice, report] = useState("");
  const lock = useRef(false);
  const [busy, wait] = useState(false);
  const {
    register,
    control,
    watch,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { minutes: 10, operation: "warn", target: "", reason: "" },
  });
  const submit = handleSubmit((values) => {
    report("");
    setReview(values);
  });
  async function apply() {
    if (!review || lock.current || !tracking) return;
    lock.current = true;
    wait(true);
    try {
      const operationId = crypto.randomUUID();
      const result = await save({ kind: "moderate", ...review, confirmed: true, operationId });
      const entry = result.ok ? result.data.admin?.operation : undefined;
      const state = entry?.operationId === operationId ? entry?.status : undefined;
      if (
        state === "done" ||
        state === "unknown" ||
        state === "pending" ||
        (!result.ok && result.error === "unavailable")
      )
        reset();
      if (result.ok) report(state === "done" ? "moderationDone" : statusLabels[state ?? "unknown"]);
      else report(result.error === "unavailable" ? "verifyDiscord" : result.error);
      setReview(null);
    } finally {
      lock.current = false;
      wait(false);
    }
  }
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
          className="flex min-w-0 flex-col gap-5"
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h3 className="text-2xl font-semibold tracking-tight">{t(review.operation)}</h3>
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
          className="flex min-w-0 flex-col gap-5"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <FieldLabel className="w-full flex-col items-stretch text-muted-foreground">
            {t("target")}
            <Input
              className="h-11 text-foreground"
              {...register("target")}
              inputMode="numeric"
              required
            />
          </FieldLabel>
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
                className="h-11 text-foreground"
                type="number"
                min={1}
                max={40320}
                {...register("minutes", { valueAsNumber: true })}
              />
            </FieldLabel>
          )}
          <FieldLabel className="w-full flex-col items-stretch text-muted-foreground">
            {t("reason")}
            <Textarea
              className="text-foreground"
              {...register("reason")}
              maxLength={300}
              required
            />
          </FieldLabel>
          {Object.keys(errors).length > 0 && <FieldError>{t("invalid")}</FieldError>}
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
