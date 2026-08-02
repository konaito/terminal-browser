import puppeteer, { type Browser, type CDPSession, type Page } from "puppeteer";

/** puppeteer/CDPの薄いアダプタ。ロジックは持たない。 */
export class BrowserAdapter {
  private constructor(
    private browser: Browser,
    readonly page: Page,
    private cdp: CDPSession,
  ) {}

  static async launch(width: number, height: number): Promise<BrowserAdapter> {
    const browser = await puppeteer.launch({
      headless: true,
      defaultViewport: { width, height },
      args: ["--no-first-run", "--mute-audio", `--window-size=${width},${height}`],
    });
    const page = (await browser.pages())[0] ?? (await browser.newPage());
    const cdp = await page.createCDPSession();
    return new BrowserAdapter(browser, page, cdp);
  }

  async navigate(url: string): Promise<void> {
    await this.page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => {});
  }

  async reload(): Promise<void> {
    await this.page.reload().catch(() => {});
  }

  async setViewport(width: number, height: number): Promise<void> {
    await this.page.setViewport({ width, height });
  }

  async send(method: string, params: Record<string, unknown>): Promise<void> {
    await this.cdp.send(method as never, params as never).catch(() => {});
  }

  async startScreencast(onFrame: (png: Buffer) => void): Promise<void> {
    this.cdp.on("Page.screencastFrame", async (ev) => {
      onFrame(Buffer.from(ev.data, "base64"));
      await this.cdp
        .send("Page.screencastFrameAck", { sessionId: ev.sessionId })
        .catch(() => {});
    });
    await this.cdp.send("Page.startScreencast", {
      format: "png",
      everyNthFrame: 1,
    });
  }

  onStateChange(cb: (url: string, loading: boolean) => void): void {
    this.page.on("framenavigated", (frame) => {
      if (frame === this.page.mainFrame()) cb(frame.url(), false);
    });
    this.page.on("load", () => cb(this.page.url(), false));
  }

  async close(): Promise<void> {
    await this.browser.close().catch(() => {});
  }
}
