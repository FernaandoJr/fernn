"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion, useReducedMotion } from "motion/react";
import { z } from "zod";
import { snowflake, type Action, type Reply } from "@fernn/contract";
import { NativeSelect } from "./ui/native-select";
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
  demo,
}: {
  save: (request: Action) => Promise<Reply>;
  demo: boolean;
}) {
  const t = useTranslations(),
    reduce = useReducedMotion();
  const [review, setReview] = useState<Fields | null>(null);
  const [notice, report] = useState("");
  const [busy, wait] = useState(false);
  const {
    register,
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
    if (!review || busy) return;
    wait(true);
    const result = await save({ kind: "moderate", ...review, confirmed: true });
    if (result.ok) reset();
    report(result.ok ? (demo ? "demoSaved" : "moderationDone") : result.error);
    setReview(null);
    wait(false);
  }
  return (
    <div className="editor box">
      {review ? (
        <motion.div
          className="formBody"
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <h3>{t(review.operation)}</h3>
          <p>
            {t("target")} · {review.target}
          </p>
          <p>{review.reason}</p>
          {review.operation === "timeout" && (
            <p>
              {t("minutes")} · {review.minutes}
            </p>
          )}
          <div className="row">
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
          className="formBody"
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <label>
            {t("target")}
            <Input {...register("target")} inputMode="numeric" required />
          </label>
          <label>
            {t("operation")}
            <NativeSelect {...register("operation")}>
              {["warn", "timeout", "untimeout"].map((op) => (
                <option key={op} value={op}>
                  {t(op)}
                </option>
              ))}
            </NativeSelect>
          </label>
          {watch("operation") === "timeout" && (
            <label>
              {t("minutes")}
              <Input
                type="number"
                min={1}
                max={40320}
                {...register("minutes", { valueAsNumber: true })}
              />
            </label>
          )}
          <label>
            {t("reason")}
            <Textarea {...register("reason")} maxLength={300} required />
          </label>
          {Object.keys(errors).length > 0 && <p role="alert">{t("invalid")}</p>}
          <Button type="submit">{t("review")}</Button>
        </form>
      )}
      <span role="status">{notice && t(notice)}</span>
    </div>
  );
}
