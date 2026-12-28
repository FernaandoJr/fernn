export function cooldowns() {
  const deadlines = new Map<string, number>();

  function take(key: string, duration: number) {
    if (!duration) return 0;
    const now = Date.now();
    const remaining = (deadlines.get(key) ?? 0) - now;
    if (remaining > 0) return remaining;
    const deadline = now + duration;
    deadlines.set(key, deadline);
    setTimeout(() => {
      if (deadlines.get(key) === deadline) deadlines.delete(key);
    }, duration).unref();
    return 0;
  }
  return { take };
}
