import type { Snapshot } from "@fernn/contract";
export function dashboardData(): Snapshot {
  const channels = ["geral", "entrada", "equipe"].map((name, i) => ({
    name,
    id: "12345678901234567" + i,
  }));
  const history = Array.from({ length: 30 }, (_, i) => ({
    day: Math.floor(Date.now() / 86400000) - 29 + i,
    chat: Math.round(120 + Math.sin(i * 1.4) * 60 + i * 3),
    voice: Math.round(80 + Math.cos(i * 1.2) * 42),
  }));
  const revision = 1;
  return {
    server: { id: "523456789012345678", name: "Installed", members: 1284 },
    player: {
      id: "234567890123456789",
      name: "Luna",
      total: 4980,
      level: 12,
      base: 4500,
      next: 5200,
      place: 3,
    },
    history,
    personal: {
      language: { kind: "language", locale: null },
      card: { kind: "card", revision, theme: "moon", accent: null },
    },
    ranking: ["Yuki", "Theo", "Luna", "Kai", "Amélie", "Ravi"].map((name, i) => ({
      id: i === 2 ? "234567890123456789" : "32345678901234567" + i,
      name,
      place: i + 1,
      total: [7800, 6500, 4980, 4010, 3350, 2820][i]!,
    })),
    admin: {
      moderationTracking: true,
      channels,
      privateChannels: channels.slice(2),
      hubs: [{ name: "Café", id: "123456789012345678" }],
      roles: ["Art", "Games", "Lo-fi"].map((name, i) => ({ name, id: "22345678901234567" + i })),
      activity: history.map((d, i) => ({
        day: d.day,
        messages: d.chat * 5,
        joins: Math.round(d.voice / 6),
        leaves: 3 + (i % 4),
        voiceEntries: d.voice,
      })),
      cases: [
        { action: "timeout", targetId: "323456789012345673", createdAt: new Date().toISOString() },
      ],
      audit: [{ action: "roleCreate", createdAt: new Date().toISOString() }],
      reactions: [],
      settings: {
        levels: {
          kind: "levels",
          revision,
          enabled: true,
          colors: true,
          max: 100,
          format: "Lv {level}",
          voice: 2,
          message: 10,
          cooldown: 60,
          daily: 500,
          announce: channels[0]!.id,
        },
        welcome: {
          kind: "welcome",
          revision,
          channel: channels[1]!.id,
          text: "✦ {user} · {server} ♡",
        },
        farewell: {
          kind: "farewell",
          revision,
          channel: null,
          reasons: ["leave"],
          text: "{user} 👋",
        },
        roles: { kind: "roles", revision, humans: [], bots: [], selectable: [] },
        reaction: {
          kind: "reaction",
          revision,
          channel: null,
          message: null,
          role: null,
          title: "",
          emoji: "",
        },
        voice: { kind: "voice", revision, channel: null },
        logs: { kind: "logs", revision, channel: channels[2]!.id },
        events: { kind: "events", revision, channel: null, groups: [] },
        raid: {
          kind: "raid",
          revision,
          mode: "off",
          seconds: 15,
          ageHours: 0,
          joins: 8,
          minutes: 5,
          channels: [],
        },
        protection: {
          kind: "protection",
          revision,
          mode: "simulate",
          filters: ["repeat", "flood"],
          words: "",
          domains: "",
        },
      },
    },
  };
}
