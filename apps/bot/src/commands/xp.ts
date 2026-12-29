import {
  MessageFlags,
  PermissionFlagsBits as P,
  type ChatInputCommandInteraction,
} from "discord.js";
import { pageSize, utcDay } from "../database/xp.ts";
import type { Services } from "../database/session.ts";
import { levelOf } from "../discord/levels.ts";
import { rankAvatar } from "../discord/rank-assets.ts";
import { i18n, interactionLanguage } from "../i18n/index.ts";
import { failure, type Log } from "../log.ts";
import { button, buttons, selection } from "../ui/components.ts";
import type { Panel } from "../ui/panels.ts";

type Input = ChatInputCommandInteraction;
type Open = (input: Input, panel: Panel) => Promise<void>;
export async function openProgress(
  input: Input,
  services: Services,
  open: Open,
  log: Log,
  history: boolean,
) {
  const lng = interactionLanguage(input),
    guildId = input.guildId!,
    userId = input.user.id;
  const store = services.xp;
  if (history) await input.deferReply({ flags: MessageFlags.Ephemeral });
  else await input.deferReply();
  const active = async () => (await services.automation?.read(guildId))?.automation.levels?.enabled;
  if (!store || !(await active())) {
    await input.editReply(i18n.t("levelOff", { lng }));
    return;
  }
  const media = async (render: () => Promise<Buffer>) => {
    if (input.appPermissions?.has(P.AttachFiles) === false) return {};
    try {
      return { image: "attachment://fernn-xp.png", file: await render() };
    } catch (error) {
      log("xp.image_failed", failure(error));
      return {};
    }
  };
  if (history) {
    const title = i18n.t("xpHistory", { lng });
    const today = utcDay();
    const entries = await store.history(guildId, userId, today);
    const periods = [7, 30, 90];
    async function view(days: number): Promise<Panel> {
      const start = today - days + 1;
      const rows = entries.filter((r) => r.day >= start);
      const values = Array<number>(days).fill(0);
      let chat = 0,
        voice = 0,
        adjustment = 0;
      for (const r of rows) {
        values[r.day - start] = r.chat + r.voice;
        chat += r.chat;
        voice += r.voice;
        adjustment += r.adjustment;
      }
      const end = rows.at(-1)?.total ?? 0;
      const begin = end - chat - voice - adjustment;
      const best = Math.max(...values);
      const date = new Date((start + values.indexOf(best)) * 86400000).toLocaleDateString(lng, {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
      });
      const summary = [
        "**" +
          i18n.t("xpEarned", { lng, days }) +
          "** · +" +
          (chat + voice).toLocaleString(lng) +
          " XP",
        i18n.t("xpBreakdown", { lng, chat, voice, adjustment }),
        i18n.t("levelNumber", { lng, level: levelOf(begin) }) +
          " → " +
          i18n.t("levelNumber", { lng, level: levelOf(end) }) +
          " · " +
          end.toLocaleString(lng) +
          " XP",
        best && i18n.t("xpBest", { lng, date, amount: best }),
      ]
        .filter(Boolean)
        .join("\n");
      const body = rows.length ? summary : i18n.t("xpNoHistory", { lng, days });
      const image = rows.length
        ? await media(async () => (await import("../ui/xp-image.ts")).chart(values, start, lng))
        : {};
      return {
        pages: [{ title, label: title, tone: "info", body, ...image }],
        rows: (prefix) => [
          selection(
            prefix + "nav-days",
            title,
            periods.map((n) => ({ label: i18n.t("xpEarned", { lng, days: n }), value: String(n) })),
            String(days),
          ),
        ],
        async navigate(action, values) {
          if (action !== "nav-days" || values.length !== 1) return;
          const next = periods.find((n) => String(n) === values[0]);
          if (next) return (await active()) ? view(next) : i18n.t("levelOff", { lng });
        },
      };
    }
    return open(input, await view(7));
  }
  const title = i18n.t("xpBoard", { lng });
  const xp = store;
  async function board(page: number): Promise<Panel> {
    const [rows, own] = await Promise.all([xp.leaderboard(guildId, page), xp.get(guildId, userId)]);
    const position =
      rows.find((r) => r.userId === userId)?.place ??
      (own?.total ? await xp.rank(guildId, own.total) : null);
    const total = Math.ceil((rows[0]?.size ?? 0) / pageSize);
    if (!rows.length && page > 0) return board(0);
    const lines = rows.map((r) => {
      const level = i18n.t("levelNumber", { lng, level: levelOf(r.total) });
      const value =
        "**#" +
        r.place +
        "**  <@" +
        r.userId +
        ">  ·  " +
        level +
        "  ·  **" +
        r.total.toLocaleString(lng) +
        " XP**";
      return r.userId === userId ? "> " + value : value;
    });
    const personal = position
      ? i18n.t("xpPosition", { lng, position, user: "<@" + userId + ">" })
      : "";
    const fallback = {
      title,
      body: rows.length
        ? [...lines, personal].filter(Boolean).join("\n")
        : i18n.t("xpEmpty", { lng }),
    };
    async function illustrated() {
      if (!rows.length || input.appPermissions?.has(P.AttachFiles) === false) return fallback;
      try {
        const entries = await Promise.all(
          rows.map(async (r) => {
            const user =
              input.guild!.members.cache.get(r.userId)?.user ??
              input.client.users?.cache.get(r.userId) ??
              (await input.client.users?.fetch(r.userId).catch(() => null));
            const name =
              user?.displayName ?? i18n.t("xpFormer", { lng }) + " · " + r.userId.slice(-4);
            const photo = user
              ? await rankAvatar(
                  user.displayAvatarURL({ extension: "png", forceStatic: true, size: 256 }),
                ).catch(() => null)
              : null;
            return { ...r, name, photo, mine: r.userId === userId };
          }),
        );
        const description = entries.map((e) =>
          [
            "#" + e.place,
            e.name,
            e.mine && i18n.t("xpAuthor", { lng }),
            i18n.t("levelNumber", { lng, level: levelOf(e.total) }),
            e.total.toLocaleString(lng) + " XP",
          ]
            .filter(Boolean)
            .join(" · "),
        );
        const { ranking } = await import("../ui/xp-image.ts");
        return {
          image: "attachment://fernn-xp.png",
          file: await ranking(entries, lng, page === 0),
          imageDescription: [title, ...description].join("\n").slice(0, 1024).toWellFormed(),
          body: entries.some((e) => e.mine) ? "" : personal,
        };
      } catch (error) {
        log("xp.image_failed", failure(error));
        return fallback;
      }
    }
    return {
      pages: [{ label: title, tone: "info", ...(await illustrated()) }],
      keepOnExpiry: true,
      pagination: { page: page + 1, total: Math.max(1, total) },
      rows: (prefix) =>
        total <= 1
          ? []
          : [
              buttons(
                ...(page > 0 ? [button(prefix + "nav-first", i18n.t("xpTop", { lng }))] : []),
                button(prefix + "nav-prev", i18n.t("previousPage", { lng }), undefined, page === 0),
                button(
                  prefix + "nav-next",
                  i18n.t("nextPage", { lng }),
                  undefined,
                  page + 1 >= total,
                ),
              ),
            ],
      async navigate(action) {
        if (!(await active())) return i18n.t("levelOff", { lng });
        if (action === "nav-first" && page) return board(0);
        if (action === "nav-prev" && page) return board(page - 1);
        if (action === "nav-next" && page + 1 < total) return board(page + 1);
      },
    };
  }
  return open(input, await board(0));
}
