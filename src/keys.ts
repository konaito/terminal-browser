import type { TermEvent } from "./ansi.js";

export interface CdpKeyEvent {
  type: "keyDown" | "keyUp" | "rawKeyDown";
  key: string;
  text?: string;
  code?: string;
  windowsVirtualKeyCode?: number;
}

const SPECIAL: Record<string, { code: string; vk: number; text?: string }> = {
  Enter: { code: "Enter", vk: 13, text: "\r" },
  Backspace: { code: "Backspace", vk: 8 },
  Tab: { code: "Tab", vk: 9 },
  Escape: { code: "Escape", vk: 27 },
  ArrowLeft: { code: "ArrowLeft", vk: 37 },
  ArrowUp: { code: "ArrowUp", vk: 38 },
  ArrowRight: { code: "ArrowRight", vk: 39 },
  ArrowDown: { code: "ArrowDown", vk: 40 },
};

/** 端末イベントをCDP Input.dispatchKeyEventのパラメータ列に変換する。 */
export function toCdpKeyEvents(
  ev: Extract<TermEvent, { type: "text" | "key" }>,
): CdpKeyEvent[] {
  if (ev.type === "text") {
    return [
      { type: "keyDown", text: ev.text, key: ev.text },
      { type: "keyUp", key: ev.text },
    ];
  }
  const sp = SPECIAL[ev.key];
  if (!sp) return [];
  const base = { key: ev.key, code: sp.code, windowsVirtualKeyCode: sp.vk };
  const down: CdpKeyEvent = { type: "rawKeyDown", ...base };
  if (sp.text !== undefined) down.text = sp.text;
  return [down, { type: "keyUp", ...base }];
}
