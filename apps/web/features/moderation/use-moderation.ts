"use client";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { snowflake } from "@fernn/contract";
import { writeMessage } from "@/lib/http/errors";
import { statusLabels } from "./operations";
import type { Scope } from "../dashboard/api";
import { useDashboardMutation } from "../dashboard/use-dashboard";
const schema = z.object({
  target: snowflake,
  operation: z.enum(["warn", "timeout", "untimeout"]),
  reason: z.string().trim().min(1).max(300),
  minutes: z.int().min(1).max(40320),
});
type Fields = z.infer<typeof schema>;

export function useModeration(scope: Scope, tracking: boolean) {
  const { save } = useDashboardMutation(scope, "moderate");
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
      else report(writeMessage(result.error, "moderate"));
      setReview(null);
    } finally {
      lock.current = false;
      wait(false);
    }
  }

  return { review, setReview, notice, busy, control, register, watch, errors, submit, apply };
}
