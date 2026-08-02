import type { TermEvent } from "./ansi.js";
import { Geometry, type TermSize } from "./coords.js";
import { deleteImage, encodePngFrame } from "./kitty.js";
import { toCdpKeyEvents } from "./keys.js";
import { renderStatusBar } from "./statusbar.js";
import { normalizeUrl } from "./url.js";

export type Command =
  | { type: "cdp"; method: string; params: Record<string, unknown> }
  | { type: "write"; data: string }
  | { type: "navigate"; url: string }
  | { type: "reload" }
  | { type: "setViewport"; width: number; height: number }
  | { type: "tabNew" }
  | { type: "tabNext" }
  | { type: "quit" };

const WHEEL_DELTA = 120;

/**
 * ブラウザセッションの状態機械。端末イベント・ブラウザイベントを受け取り、
 * 実行すべき効果（CDP呼び出し / TTY書き込み / ナビゲーション）をデータとして返す。
 */
export class Session {
  private geo: Geometry;
  private size: TermSize;
  private url: string;
  private loading = false;
  private mode: "browse" | "input" = "browse";
  private input = "";
  private pressedButtons = 0;
  private lastFrame: Buffer | null = null;
  private frameId = 0;
  private tab = { index: 1, count: 1 };

  constructor(opts: { url: string; size: TermSize }) {
    this.url = opts.url;
    this.size = opts.size;
    this.geo = new Geometry(opts.size);
  }

  handleTerm(ev: TermEvent): Command[] {
    if (ev.type === "key" && ev.ctrl) {
      if (ev.key === "q") return [{ type: "quit" }];
      if (ev.key === "r") return [{ type: "reload" }];
      if (ev.key === "t") return [{ type: "tabNew" }];
      if (ev.key === "n") return [{ type: "tabNext" }];
      if (ev.key === "l") {
        this.mode = "input";
        this.input = "";
        return [this.barWrite()];
      }
    }
    if (this.mode === "input") return this.handleInputMode(ev);
    switch (ev.type) {
      case "mouse":
        return this.forwardMouse(ev);
      case "wheel":
        return this.forwardWheel(ev);
      case "text":
      case "key":
        return toCdpKeyEvents(ev).map((params) => ({
          type: "cdp" as const,
          method: "Input.dispatchKeyEvent",
          params: params as unknown as Record<string, unknown>,
        }));
      default:
        return [];
    }
  }

  handleFrame(png: Buffer): Command[] {
    if (this.lastFrame?.equals(png)) return []; // 変化のないフレームは描かない
    this.lastFrame = png;
    const id = this.frameId === 1 ? 2 : 1;
    const prev = this.frameId;
    this.frameId = id;
    // 新フレームを重ねてから旧フレームを消すことでチラつきを防ぐ
    const data =
      "\x1b[2;1H" +
      encodePngFrame(png, { imageId: id }) +
      (prev === 0 ? "" : deleteImage(prev));
    return [{ type: "write", data }];
  }

  handleResize(size: TermSize): Command[] {
    this.size = size;
    this.geo = new Geometry(size);
    const { width, height } = this.geo.contentSize();
    return [{ type: "setViewport", width, height }, this.barWrite()];
  }

  handleTabsChange(index: number, count: number): Command[] {
    this.tab = { index, count };
    this.lastFrame = null; // タブ切替後のフレームは必ず描く
    if (this.mode === "input") return [];
    return [this.barWrite()];
  }

  handleUrlChange(url: string, loading: boolean): Command[] {
    this.url = url;
    this.loading = loading;
    if (this.mode === "input") return []; // 入力中のバーは上書きしない
    return [this.barWrite()];
  }

  contentSize(): { width: number; height: number } {
    return this.geo.contentSize();
  }

  private handleInputMode(ev: TermEvent): Command[] {
    if (ev.type === "text") {
      this.input += ev.text;
      return [this.barWrite()];
    }
    if (ev.type === "key") {
      if (ev.key === "Backspace") {
        this.input = this.input.slice(0, -1);
        return [this.barWrite()];
      }
      if (ev.key === "Enter") {
        this.mode = "browse";
        const target = this.input.trim();
        this.input = "";
        if (!target) return [this.barWrite()];
        return [{ type: "navigate", url: normalizeUrl(target) }, this.barWrite()];
      }
      if (ev.key === "Escape") {
        this.mode = "browse";
        this.input = "";
        return [this.barWrite()];
      }
    }
    return [];
  }

  private forwardMouse(
    ev: Extract<TermEvent, { type: "mouse" }>,
  ): Command[] {
    const px = this.geo.cellToContentPx(ev.col, ev.row);
    if (!px) return [];
    const typeMap = {
      press: "mousePressed",
      release: "mouseReleased",
      move: "mouseMoved",
    } as const;
    if (ev.action === "press") this.pressedButtons |= 1;
    if (ev.action === "release") this.pressedButtons &= ~1;
    const params: Record<string, unknown> = {
      type: typeMap[ev.action],
      x: px.x,
      y: px.y,
      button: ev.action === "move" && ev.button === "none" ? "none" : ev.button,
      buttons: ev.action === "press" ? 1 : this.pressedButtons,
    };
    if (ev.action !== "move") params.clickCount = 1;
    return [{ type: "cdp", method: "Input.dispatchMouseEvent", params }];
  }

  private forwardWheel(
    ev: Extract<TermEvent, { type: "wheel" }>,
  ): Command[] {
    const px = this.geo.cellToContentPx(ev.col, ev.row);
    if (!px) return [];
    return [
      {
        type: "cdp",
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mouseWheel",
          x: px.x,
          y: px.y,
          deltaX: 0,
          deltaY: ev.dir === "down" ? WHEEL_DELTA : -WHEEL_DELTA,
        },
      },
    ];
  }

  private barWrite(): Command & { type: "write" } {
    return {
      type: "write",
      data: renderStatusBar({
        mode: this.mode,
        url: this.url,
        input: this.input,
        cols: this.size.cols,
        loading: this.loading,
        tab: this.tab,
      }),
    };
  }
}
