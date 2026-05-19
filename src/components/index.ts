import { handleServerIconPanelInteraction, SERVERICON_PANEL_PREFIX } from "../features/serverIcon/panel.ts";
import { handleServerLogPanelInteraction, SERVERLOG_PANEL_PREFIX } from "../features/serverLog/panel.ts";
import {
  handleVoiceChatPanelInteraction,
  VOICECHAT_PANEL_PREFIX,
} from "../features/voiceChat/panel.ts";
import type { ComponentHandler } from "../types/componentHandler.ts";

/**
 * All component (button / select-menu) handlers, keyed by customId prefix.
 * Register new panel features here — no changes to src/index.ts required.
 */
export const componentHandlers: ComponentHandler[] = [
  {
    prefix: SERVERLOG_PANEL_PREFIX,
    handle: handleServerLogPanelInteraction,
  },
  {
    prefix: SERVERICON_PANEL_PREFIX,
    handle: handleServerIconPanelInteraction,
  },
  {
    prefix: VOICECHAT_PANEL_PREFIX,
    handle: handleVoiceChatPanelInteraction,
  },
];
