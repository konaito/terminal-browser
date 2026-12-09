import puppeteer, { type Browser, type CDPSession, type Page } from "puppeteer";
import type { PageLike, TabInfo, TabsLike } from "./actions.js";
import type { PxSize } from "./coords.js";
import type { BrowserChoice } from "./chrome.js";
import { CHROME_HTML } from "./chromeui.js";

export type ChromeUiAction =
  | { type: "select"; n: number }
  | { type: "close"; n: number }
  | { type: "new" }
  | { type: "back" }
  | { type: "forward" }
  | { type: "reload" }
  | { type: "focus" }
  | { type: "blur" }
  | { type: "navigate"; url: string };

export interface ChromeState {
  tabs: { title: string; active: boolean }[];
  url: string;
  loading: boolean;
}

/** puppeteer/CDPの薄いアダプタ。タブ管理とscreencastの付け替えを担う。 */
export class BrowserAdapter implements TabsLike {
  private pages: Page[] = [];
  private activeIdx = 0;
  private cdp: CDPSession | null = null;
  private frameCb: ((png: Buffer) => void) | null = null;
  private stateCb: ((url: string, loading: boolean) => void) | null = null;
  private tabsCb: ((tabs: TabInfo[]) => void) | null = null;
  private chromePage: Page | null = null;
  private chromeCdp: CDPSession | null = null;
  private chromeFrameCb: ((png: Buffer) => void) | null = null;
  private chromeShotQueued = false;
  private viewport: PxSize;
  private errorPageUrl = "";

  private constructor(
    private browser: Browser,
    firstPage: Page,
    viewport: PxSize,
    /** devicePixelRatio。端末の物理ピクセルに合わせて描くための倍率。 */
    private scale = 1,
  ) {
    this.pages = [firstPage];
    this.viewport = viewport;
    this.watchPage(firstPage);
  }

  /** width/height は CSS ピクセル。scale を掛けた物理ピクセルでフレームが届く。 */
  static async launch(
    width: number,
    height: number,
    choice?: BrowserChoice,
    scale = 1,
  ): Promise<BrowserAdapter> {
    // chrome-headless-shell（旧headless）を使う。新headlessはmacOSのディスプレイ
    // スリープ中にコンポジタが止まり、screencast/screenshotが完全に停止するため。
    // shellはWindowServer非依存で、バックグラウンドページも常に描画される。
    // 取得できずに端末の Google Chrome を使うときだけ新headlessで起動する（旧headlessは Chrome 132 で無くなった）。
    const browser = await puppeteer.launch({
      headless: choice?.kind === "system" ? true : "shell",
      ...(choice ? { executablePath: choice.executablePath } : {}),
      defaultViewport: { width, height, deviceScaleFactor: scale },
      args: [
        "--no-first-run",
        "--mute-audio",
        `--window-size=${width},${height}`,
        // screencast は viewport の deviceScaleFactor を無視して CSS ピクセルで返すので、
        // 合成の段で倍率を掛けて物理ピクセルのフレームにする
        ...(scale !== 1 ? [`--force-device-scale-factor=${scale}`] : []),
      ],
    });
    const page = (await browser.pages())[0] ?? (await browser.newPage());
    return new BrowserAdapter(browser, page, { width, height }, scale);
  }

  private vp() {
    return { ...this.viewport, deviceScaleFactor: this.scale };
  }

  get page(): Page {
    return this.pages[this.activeIdx];
  }

  // --- TabsLike ---

  active(): PageLike {
    return this.page as unknown as PageLike;
  }

  async newTab(url: string): Promise<void> {
    try {
      const page = await this.browser.newPage();
      await page.setViewport(this.vp()).catch(() => {});
      this.pages.push(page);
      this.watchPage(page);
      await page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => {});
      await this.select(this.pages.length);
    } catch {
      // ブラウザ終了後などは黙って無視（TUIを巻き込んで落とさない）
    }
  }

  async list(): Promise<TabInfo[]> {
    return Promise.all(
      this.pages.map(async (p, i) => ({
        url: p.url(),
        title: await p.title().catch(() => ""),
        active: i === this.activeIdx,
      })),
    );
  }

  async select(n: number): Promise<void> {
    const idx = Math.min(Math.max(n - 1, 0), this.pages.length - 1);
    this.activeIdx = idx;
    await this.rebind();
  }

  async close(n?: number): Promise<void> {
    if (this.pages.length <= 1) throw new Error("cannot close the last tab");
    const idx = n !== undefined ? n - 1 : this.activeIdx;
    const [page] = this.pages.splice(idx, 1);
    await page.close().catch(() => {});
    if (this.activeIdx >= this.pages.length) this.activeIdx = this.pages.length - 1;
    await this.rebind();
  }

  async nextTab(): Promise<void> {
    await this.select(((this.activeIdx + 1) % this.pages.length) + 1);
  }

  // --- page operations (常にアクティブタブに対して) ---

  /** アクティブタブを url へ移す。読み込めなければ理由（net::ERR_... など）を返す。 */
  async navigate(url: string): Promise<string | null> {
    try {
      await this.page.goto(url, { waitUntil: "domcontentloaded" });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message.split("\n")[0] : String(err);
    }
  }

  /** 読み込めなかったことをページとして描く（headless shell は Chrome のエラー画面を出さず白紙になるため）。 */
  async showError(url: string, error: string): Promise<void> {
    const esc = (t: string) =>
      t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Can't reach this page</title></head>
<body data-tb-error style="margin:0;font:16px/1.5 -apple-system,system-ui,sans-serif;color:#202124;background:#fff">
<main style="max-width:560px;margin:15vh auto 0;padding:0 24px">
<h1 style="font-size:22px;font-weight:600;margin:0 0 12px">Can't reach this page</h1>
<p style="margin:0 0 8px;word-break:break-all">${esc(url)}</p>
<p style="margin:0;color:#5f6368;font-family:ui-monospace,monospace;font-size:14px">${esc(error)}</p>
<p style="margin:16px 0 0;color:#5f6368;font-size:14px">Check the address and press Ctrl+L to try again.</p>
</main></body></html>`;
    // setContent はエラー画面（chrome-error://）の上だと2回目以降に描かれないことがあるので、data: URL へ移る
    this.errorPageUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    await this.page.goto(this.errorPageUrl, { waitUntil: "domcontentloaded" }).catch(() => {});
  }

  /** showError が出したエラー画面のURLか。 */
  isErrorPage(url: string): boolean {
    return url === this.errorPageUrl || url.startsWith("chrome-error:");
  }

  async reload(): Promise<void> {
    await this.page.reload().catch(() => {});
  }

  async setViewport(width: number, height: number): Promise<void> {
    this.viewport = { width, height };
    await this.page.setViewport(this.vp()).catch(() => {});
    // screencast の上限は開始したときの大きさのままなので、広げたときは張り直す
    if (this.cdp && this.frameCb) {
      await this.cdp.send("Page.stopScreencast").catch(() => {});
      await this.cdp.send("Page.startScreencast", this.screencastParams()).catch(() => {});
    }
  }

  private screencastParams() {
    return {
      format: "png" as const,
      everyNthFrame: 1,
      maxWidth: Math.round(this.viewport.width * this.scale),
      maxHeight: Math.round(this.viewport.height * this.scale),
    };
  }

  async send(method: string, params: Record<string, unknown>): Promise<void> {
    try {
      if (!this.cdp) this.cdp = await this.page.createCDPSession();
      await this.cdp.send(method as never, params as never);
    } catch {
      // セッション切断中は無視
    }
  }

  async startScreencast(onFrame: (png: Buffer) => void): Promise<void> {
    this.frameCb = onFrame;
    await this.attachScreencast().catch(() => {});
  }

  onStateChange(cb: (url: string, loading: boolean) => void): void {
    this.stateCb = cb;
  }

  onTabsChange(cb: (tabs: TabInfo[]) => void): void {
    this.tabsCb = cb;
  }

  // --- chrome UI（上部バー）を専用ページとしてレンダリングする ---

  async initChrome(
    width: number,
    height: number,
    onAction: (a: ChromeUiAction) => void,
    onFrame: (png: Buffer) => void,
  ): Promise<void> {
    this.chromeFrameCb = onFrame;
    const page = await this.browser.newPage();
    this.chromePage = page;
    await page.setViewport({ width, height, deviceScaleFactor: this.scale });
    await page.exposeFunction("tbAction", (a: ChromeUiAction) => {
      onAction(a);
      void this.refreshChrome(); // hover/focus等の見た目変化を反映
    });
    await page.setContent(CHROME_HTML, { waitUntil: "domcontentloaded" });
    this.chromeCdp = await page.createCDPSession();
    await this.page.bringToFront().catch(() => {}); // screencastはコンテンツ側に返す
    await this.refreshChrome();
  }

  async setChromeState(state: ChromeState): Promise<void> {
    await this.chromePage
      ?.evaluate((s) => {
        (window as unknown as { tbSetState: (v: unknown) => void }).tbSetState(s);
      }, state)
      .catch(() => {});
    await this.refreshChrome();
  }

  async chromeMouse(event: "press" | "release" | "move", x: number, y: number): Promise<void> {
    const mouse = this.chromePage?.mouse;
    if (!mouse) return;
    await mouse.move(x, y).catch(() => {});
    if (event === "press") await mouse.down().catch(() => {});
    if (event === "release") await mouse.up().catch(() => {});
    await this.refreshChrome();
  }

  async chromeKey(params: Record<string, unknown>): Promise<void> {
    await this.chromeCdp?.send("Input.dispatchKeyEvent", params as never).catch(() => {});
    await this.refreshChrome();
  }

  async focusUrl(): Promise<void> {
    await this.chromePage
      ?.evaluate(() => document.getElementById("url")?.focus())
      .catch(() => {});
    await this.refreshChrome();
  }

  async blurChrome(): Promise<void> {
    await this.chromePage
      ?.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      .catch(() => {});
    await this.refreshChrome();
  }

  /** chromeページを撮り直して描画コールバックへ流す（連打はまとめる）。 */
  private async refreshChrome(): Promise<void> {
    if (!this.chromePage || !this.chromeFrameCb || this.chromeShotQueued) return;
    this.chromeShotQueued = true;
    try {
      const png = (await this.chromePage.screenshot({ type: "png" })) as Buffer;
      this.chromeFrameCb(Buffer.from(png));
    } catch {
      // ページ遷移中などは無視
    } finally {
      this.chromeShotQueued = false;
    }
  }

  async back(): Promise<void> {
    await this.page.goBack().catch(() => {});
  }

  async forward(): Promise<void> {
    await this.page.goForward().catch(() => {});
  }

  /** タブ一覧の変化（タイトル更新含む）を購読者へ通知する。 */
  async notifyTabs(): Promise<void> {
    if (this.tabsCb) this.tabsCb(await this.list());
  }

  /** ブラウザ全体を終了する（TabsLike.closeはタブ単位なので別名）。 */
  async closeAll(): Promise<void> {
    await this.browser.close().catch(() => {});
  }

  // --- internal ---

  private watchPage(page: Page): void {
    page.on("framenavigated", (frame) => {
      if (page === this.page && frame === page.mainFrame()) {
        this.stateCb?.(frame.url(), false);
      }
    });
    page.on("load", () => {
      if (page === this.page) this.stateCb?.(page.url(), false);
      void this.notifyTabs(); // タイトル確定を反映
    });
  }

  /** アクティブタブが変わった際にCDPセッションとscreencastを付け替える。 */
  private async rebind(): Promise<void> {
    if (this.cdp) {
      await this.cdp.send("Page.stopScreencast").catch(() => {});
      await this.cdp.detach().catch(() => {});
      this.cdp = null;
    }
    await this.page.bringToFront().catch(() => {});
    if (this.frameCb) await this.attachScreencast().catch(() => {});
    await this.notifyTabs().catch(() => {});
    this.stateCb?.(this.page.url(), false);
  }

  private async attachScreencast(): Promise<void> {
    this.cdp = await this.page.createCDPSession();
    this.cdp.on("Page.screencastFrame", async (ev) => {
      this.frameCb?.(Buffer.from(ev.data, "base64"));
      await this.cdp
        ?.send("Page.screencastFrameAck", { sessionId: ev.sessionId })
        .catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", this.screencastParams());
  }
}
