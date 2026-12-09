import type { TermEvent } from "./ansi.js";
import { Geometry, type PxSize, type TermSize } from "./coords.js";
import { deleteImage, encodePngFrame } from "./kitty.js";
import { toCdpKeyEvents } from "./keys.js";

export type Command =
  | { type: "cdp"; method: string; params: Record<string, unknown> }
  | { type: "write"; data: string }
  | { type: "reload" }
  | { type: "setViewport"; width: number; height: number }
  | { type: "tabNew" }
  | { type: "tabNext" }
  | { type: "tabCloseActive" }
  | { type: "chromeMouse"; event: "press" | "release" | "move"; x: number; y: number }
  | { type: "chromeKey"; params: Record<string, unknown> }
  | { type: "chromeFocusUrl" }
  | { type: "chromeBlur" }
  | { type: "quit" };

const WHEEL_DELTA = 120;
const CONTENT_IDS = [1, 2] as const;
const CHROME_IDS = [3, 4] as const;

/** フレーム列をチラつきなしで描くための状態（ID交互切替+重複skip）。 */
class FrameLane {
  private last: Buffer | null = null;
  private current = 0;

  constructor(
    private ids: readonly [number, number],
    private row: number,
  ) {}

  draw(png: Buffer): Command[] {
    if (this.last?.equals(png)) return [];
    this.last = png;
    const prev = this.current;
    this.current = this.current === this.ids[0] ? this.ids[1] : this.ids[0];
    // 新フレームを重ねてから旧フレームを消すことでチラつきを防ぐ
    const data =
      `\x1b[${this.row};1H` +
      encodePngFrame(png, { imageId: this.current }) +
      (prev === 0 ? "" : deleteImage(prev));
    return [{ type: "write", data }];
  }

  invalidate(): void {
    this.last = null;
  }
}

/**
 * ブラウザセッションの状態機械。端末イベントを受け取り、実行すべき効果
 * （CDP呼び出し / TTY書き込み / chromeページへの転送）をデータとして返す。
 * chrome UI（上2行）はChromiumでレンダリングされるため、ここではクリックや
 * キーを座標変換して転送するだけでヒットテストは持たない。
 */
export class Session {
  private geo: Geometry;
  private pressedButtons = 0;
  private chromeFocus = false;
  private content = new FrameLane(CONTENT_IDS, 3);
  private chrome = new FrameLane(CHROME_IDS, 1);

  private scale: number;
  private pixelMouse: boolean;

  /**
   * scale: ページを描く倍率（devicePixelRatio）。
   * pixelMouse: マウスの col/row が端末ピクセル座標（SGR-Pixels, 1016）で届く。
   */
  constructor(opts: { size: TermSize; scale?: number; pixelMouse?: boolean }) {
    this.scale = opts.scale ?? 1;
    this.pixelMouse = opts.pixelMouse ?? false;
    this.geo = new Geometry(opts.size, this.scale);
  }

  private toChromePx(col: number, row: number) {
    return this.pixelMouse ? this.geo.pixelToChromePx(col, row) : this.geo.cellToChromePx(col, row);
  }

  private toContentPx(col: number, row: number) {
    return this.pixelMouse ? this.geo.pixelToContentPx(col, row) : this.geo.cellToContentPx(col, row);
  }

  setChromeFocus(focused: boolean): void {
    this.chromeFocus = focused;
  }

  handleTerm(ev: TermEvent): Command[] {
    if (ev.type === "key" && ev.ctrl) {
      switch (ev.key) {
        case "q":
        case "c":
          return [{ type: "quit" }];
        case "w":
          return [{ type: "tabCloseActive" }];
        case "r":
          return [{ type: "reload" }];
        case "t":
          return [{ type: "tabNew" }];
        case "n":
          return [{ type: "tabNext" }];
        case "l":
          return [{ type: "chromeFocusUrl" }];
      }
    }
    switch (ev.type) {
      case "mouse": {
        const chromePx = this.toChromePx(ev.col, ev.row);
        if (chromePx) {
          return [{ type: "chromeMouse", event: ev.action, x: chromePx.x, y: chromePx.y }];
        }
        const blur: Command[] =
          this.chromeFocus && ev.action === "press" ? [{ type: "chromeBlur" }] : [];
        if (this.chromeFocus && ev.action === "press") this.chromeFocus = false;
        return [...blur, ...this.forwardMouse(ev)];
      }
      case "wheel":
        return this.forwardWheel(ev);
      case "text":
      case "key":
        return toCdpKeyEvents(ev)
          .map((key) => key as unknown as Record<string, unknown>)
          .map((params) =>
            this.chromeFocus
              ? { type: "chromeKey" as const, params }
              : { type: "cdp" as const, method: "Input.dispatchKeyEvent", params },
          );
      default:
        return [];
    }
  }

  handleFrame(png: Buffer): Command[] {
    return this.content.draw(png);
  }

  handleChromeFrame(png: Buffer): Command[] {
    return this.chrome.draw(png);
  }

  handleResize(size: TermSize): Command[] {
    this.geo = new Geometry(size, this.scale);
    this.content.invalidate();
    this.chrome.invalidate();
    const { width, height } = this.geo.contentSize();
    return [{ type: "setViewport", width, height }];
  }

  contentSize(): PxSize {
    return this.geo.contentSize();
  }

  chromeSize(): PxSize {
    return this.geo.chromeSize();
  }

  private forwardMouse(ev: Extract<TermEvent, { type: "mouse" }>): Command[] {
    const px = this.toContentPx(ev.col, ev.row);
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

  private forwardWheel(ev: Extract<TermEvent, { type: "wheel" }>): Command[] {
    const px = this.toContentPx(ev.col, ev.row);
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
}
