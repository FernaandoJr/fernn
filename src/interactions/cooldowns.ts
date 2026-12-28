export function cooldowns() {
  const deadlines = new Map<string, number>();

  function remaining(key: string) {
    return Math.max(0, (deadlines.get(key) ?? 0) - Date.now());
  }

  function take(key: string, duration: number) {
    if (!duration) return 0;
    const wait = remaining(key);
    if (wait) return wait;
    const deadline = Date.now() + duration;
    deadlines.set(key, deadline);
    setTimeout(() => {
      if (deadlines.get(key) === deadline) deadlines.delete(key);
    }, duration).unref();
    return 0;
  }
  return { take, remaining };
}
