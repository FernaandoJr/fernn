"use client";
import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { uploadImage, type Phase, type Upload } from "./upload";
import type { Scope } from "@/features/dashboard/api";
import { ApiError } from "@/lib/http/errors";
import { useRef } from "react";

export function useImagePreview(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) return;
    const local = URL.createObjectURL(file);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [file]);
  return file ? url : undefined;
}

export function useImageUpload(scope: Scope) {
  const client = useQueryClient();
  const [phase, setPhase] = useState<Phase>();
  const task = useRef<{ file: File; input: Upload; signal: AbortSignal } | null>(null);
  const { mutateAsync, reset } = useMutation({
    mutationKey: ["media", scope.actorId, scope.guildId],
    gcTime: 0,
    retry: false,
    networkMode: "always",
    mutationFn: async () => {
      const item = task.current;
      if (!item || !navigator.onLine) throw new ApiError("network");
      return uploadImage(client, item.input, item.file, item.signal, setPhase);
    },
  });
  async function send(file: File, input: Upload, signal: AbortSignal) {
    if (task.current) throw new ApiError("conflict");
    task.current = { file, input, signal };
    try {
      return await mutateAsync();
    } finally {
      task.current = null;
      setPhase(undefined);
      reset();
    }
  }
  return { send, phase };
}
