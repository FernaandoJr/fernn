export type Log = (event: string, fields?: Record<string, string | number | boolean>) => void;

export const log: Log = (event, fields) => {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }));
};

// Erros de HTTP podem incluir URLs de webhooks com credenciais.
export class SetupError extends Error {}
export function failure(error: unknown) {
  if (error instanceof SetupError) return { reason: error.message };
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  return {
    error: error instanceof Error ? error.name : "UnknownError",
    ...(typeof code === "number" || (typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code))
      ? { code }
      : {}),
  };
}
