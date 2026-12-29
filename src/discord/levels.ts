export const formats = [
  "Lv {level}",
  "Lvl. {level}",
  "Level {level}",
  "Nível {level}",
  "✦ {level}",
  "【Lv {level}】",
] as const;
export type LevelConfig = {
  enabled: boolean;
  format: string;
  colors: boolean;
  max: number;
  message: number;
  voice: number;
  cooldown: number;
  daily: number;
  announce?: string | null;
  ignoredChannels?: string[];
  ignoredRoles?: string[];
};
export function levelDefaults(): LevelConfig {
  return {
    enabled: false,
    format: formats[0],
    colors: true,
    max: 100,
    message: 10,
    voice: 2,
    cooldown: 60,
    daily: 500,
  };
}
export const threshold = (level: number) => 25 * level * (level + 3);
export const levelOf = (total: number) => Math.floor((Math.sqrt(9 + (4 * total) / 25) - 3) / 2);
export const roleLimit = 245;
export function appearance(cfg: LevelConfig, level: number) {
  const name = cfg.format.replace("{level}", String(level) + (level === cfg.max ? "+" : ""));
  const color = !cfg.colors
    ? 0
    : level >= 100
      ? 0xf6c653
      : level >= 75
        ? 0xf98b45
        : level >= 50
          ? 0xb28aff
          : level >= 25
            ? 0x589dfa
            : level >= 10
              ? 0x46c695
              : 0x9daabb;
  return { name, color };
}
