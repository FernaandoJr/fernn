import type { MessageComponentInteraction } from "discord.js";

/**
 * Registers a handler for component interactions (buttons, select menus) that
 * share a common customId prefix. Add new entries to `src/components/index.ts`.
 */
export interface ComponentHandler {
  /** The customId prefix this handler owns (e.g. `"serverlog:"`). */
  prefix: string;
  /** Called when an interaction's customId starts with `prefix`. */
  handle(interaction: MessageComponentInteraction): Promise<void>;
}
