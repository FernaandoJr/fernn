import { expect, it } from "vitest";
import type { Guild } from "discord.js";
import { diagnose } from "../../src/database/diagnostics.ts";
import { fixture, roleId, channelId, none } from "./automation-fixture.ts";
import { raidDefaults } from "../../src/discord/raid.ts";
it("checks actual channel permissions and hierarchy, distinguishes deletion and never claims health while disconnected", () => {
  const { guild, channel, role } = fixture();
  const config = {
    revision: 1,
    logChannelId: channelId,
    automation: {
      welcome: { channel: channelId, text: "hi", image: "" },
      humans: [roleId],
      raid: { ...raidDefaults(), mode: "active" as const, channels: [] },
    },
  };
  const check = () => diagnose(guild as unknown as Guild, config);
  expect(check().status).toBe("offline");
  Object.assign(guild, { available: true });
  Object.assign(guild.client, { ws: { ping: 27 } });
  expect(check()).toMatchObject({ status: "healthy", issues: [], ping: 27 });
  role.editable = false;
  expect(check().issues).toContainEqual({ section: "roles", code: "roleAccess" });
  role.editable = true;
  channel.permissionsFor.mockReturnValueOnce(none);
  expect(check().issues).toContainEqual({ section: "welcome", code: "channelAccess" });
  expect(check().status).toBe("healthy");
  guild.channels.cache.delete(channelId);
  guild.roles.cache.delete(roleId);
  expect(check().issues).toEqual(
    expect.arrayContaining([
      { section: "welcome", code: "channelMissing" },
      { section: "roles", code: "roleMissing" },
      { section: "raid", code: "logAccess" },
    ]),
  );
  Object.assign(guild.members, { me: null });
  expect(check().status).toBe("unknown");
  Object.assign(guild.client, { isReady: () => false });
  expect(check().status).toBe("offline");
  expect(guild.members.fetch).not.toHaveBeenCalled();
});
