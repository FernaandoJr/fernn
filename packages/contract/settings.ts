import { rules as filters, groups as eventGroups } from "./index.ts";
export { filters, eventGroups };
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
export const steps = ["log", "notice", "warn", 5, 10, 30, 60, 360, 1440, "kick", "ban"] as const;
export type Step = (typeof steps)[number];
export type Progression = { mode: "off" | "simulate" | "active"; days: number; steps: Step[] };
export type Filter = (typeof filters)[number];
export const bounds = {
  flood: [3, 20],
  repeat: [2, 10],
  mentions: [1, 50],
  caps: [50, 100],
  emoji: [1, 50],
} as const;
export type Limit = keyof typeof bounds;
export type Protection = {
  mode: "off" | "simulate" | "delete";
  filters: Filter[];
  limits: Record<Limit, number>;
  words: string[];
  domains: string[];
  users: string[];
  roles: string[];
  channels: string[];
};
export type IconFormat = "png" | "gif";
export type Icon = { id: string; name: string; format: IconFormat };
export type IconState = {
  items: Icon[];
  current: string | null;
  remaining: string[];
  random: boolean;
  hours: number;
  original: IconFormat | "none" | null;
  failed: boolean;
};
export type RaidLock = { channel: string; previous: "allow" | "inherit" | "absent" };
export type EventGroup = (typeof eventGroups)[number];
export type GreetingKind = "welcome" | "farewell";
export const departureReasons = ["leave", "kick", "ban"] as const;
export type DepartureReason = (typeof departureReasons)[number];
export const defaultDepartures: readonly DepartureReason[] = ["leave"];
export type Greeting = {
  channel: string;
  text: string;
  image: string;
  reasons?: DepartureReason[];
};
export type RoleGroup = "humans" | "bots" | "selectable";
export type ReactionPost = {
  channel: string;
  message: string;
  managed: boolean;
  title: string;
  pairs: { emoji: string; role: string; seeded?: boolean }[];
};
export type RaidConfig = {
  mode: "off" | "simulate" | "active";
  joins: number;
  seconds: number;
  ageHours: number;
  minutes: number;
  channels: string[];
};
export type Automation = Partial<
  Record<RoleGroup, string[]> &
    Record<GreetingKind, Greeting> & {
      levels: LevelConfig;
      protection: Protection;
      progression: Progression;
      raid: RaidConfig;
      voice: string;
      reactions: ReactionPost[];
      events: {
        channel: string;
        groups: EventGroup[];
        destinations?: Partial<Record<EventGroup, string>>;
        retentionDays?: number;
      };
    }
>;
