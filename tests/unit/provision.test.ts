import { Routes } from "discord.js";
import { expect, it, vi } from "vitest";
import { readConfig } from "../../src/config.ts";
import { apply, plan } from "../../src/cli/plan.ts";
import { commands } from "../../src/commands/registry.ts";
import { preview } from "../../src/commands/preview.ts";
import { emojiImage, provisionEmojis } from "../../src/ui/emojis.ts";
import { theme } from "../../src/ui/components.ts";
import type { Api } from "../../src/discord/api.ts";

const appId = "123456789123456789",
  guildId = "234567891234567890";
const env = { DISCORD_TOKEN: "fake", DISCORD_CLIENT_ID: appId, FERNN_PREVIEW: "true" };
it("exige ativação explícita e servidor configurado", () => {
  expect(() => readConfig(env)).toThrow(/DISCORD_GUILD_ID/);
  expect(readConfig({ ...env, DISCORD_GUILD_ID: guildId })).toMatchObject({
    preview: true,
    guildId,
  });
  expect(
    readConfig({ ...env, DISCORD_GUILD_ID: guildId, FERNN_PREVIEW: "false" }).preview,
  ).toBeUndefined();
});
it("publica a prévia apenas no servidor indicado e preserva o ping global", async () => {
  const current = commands.payload.map((command, i) => ({
    name: command.name,
    type: 1,
    id: String(i + 10),
    raw: { ...command },
  }));
  const data = preview.toJSON();
  const inventory = [
    { guild: null, commands: current },
    { guild: guildId, commands: [] },
    { guild: "other", commands: [] },
  ];
  const actions = plan(inventory, "deploy", undefined, guildId);
  expect(actions).toEqual([{ kind: "publish", guild: guildId, command: data }]);
  const api = { get: vi.fn(), post: vi.fn(), delete: vi.fn() };
  await apply(api, appId, actions);
  expect(api.post).toHaveBeenCalledExactlyOnceWith(
    Routes.applicationGuildCommands(appId, guildId),
    { body: data },
  );
  expect(api.delete).not.toHaveBeenCalled();
  const panel = { id: "2", name: data.name, type: 1, raw: { ...data } };
  const scopes = [...inventory.slice(0, 1), { guild: guildId, commands: [panel] }];
  expect(plan(scopes, "diff", undefined, guildId)).toEqual([]);
  expect(plan(scopes, "sync")).toEqual([{ kind: "delete", guild: guildId, command: panel }]);
  expect(plan(scopes, "clear", undefined, guildId)).toHaveLength(commands.payload.length + 1);
  panel.raw.description = "old";
  expect(plan(scopes, "sync", undefined, guildId)).toEqual(actions);
});

it("prepara os PNGs, preserva emojis existentes e verifica o resultado", async () => {
  const items = [{ name: "other" }, { name: theme.success.emoji }];
  const log = vi.fn();
  const get = vi.fn<Api["get"]>(async (path) =>
    path === Routes.currentApplication() ? { id: appId } : { items },
  );
  const post = vi.fn<Api["post"]>(async (path, options) => {
    expect(path).toBe(Routes.applicationEmojis(appId));
    const body = options?.body as { name: string; image: string };
    expect(body.name).not.toBe("fernn_info");
    expect(body.image).toMatch(/^data:image\/png;base64,iVBOR/);
    items.push({ name: body.name });
  });
  const api = { get, post, delete: vi.fn() };
  await provisionEmojis(api, appId, false, log);
  expect(post).not.toHaveBeenCalled();
  await provisionEmojis(api, appId, true, log);
  await provisionEmojis(api, appId, true, log);
  expect(post).toHaveBeenCalledTimes(2);
  expect(api.delete).not.toHaveBeenCalled();
  expect(items.map((x) => x.name)).toContain("other");
});
it("interrompe se o inventário for inválido ou se o Discord não confirmar os emojis", async () => {
  const api = {
    get: vi
      .fn()
      .mockResolvedValueOnce({ id: appId })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ id: appId })
      .mockResolvedValue({ items: [] }),
    post: vi.fn(),
    delete: vi.fn(),
  };
  await expect(provisionEmojis(api, appId, true, vi.fn())).rejects.toThrow();
  expect(api.post).not.toHaveBeenCalled();
  await expect(provisionEmojis(api, appId, true, vi.fn())).rejects.toThrow();
});

it("rejeita arquivos truncados, outras dimensões e emojis acima de 256 KiB", () => {
  const header = Buffer.alloc(24);
  header.write("89504e470d0a1a0a", 0, "hex");
  header.writeUInt32BE(128, 16);
  header.writeUInt32BE(64, 20);
  for (const invalid of [Buffer.alloc(4), Buffer.alloc(32), header, Buffer.alloc(256 * 1024 + 1)])
    expect(() => emojiImage(invalid)).toThrow();
});
