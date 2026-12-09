import { ActionRunner } from "./actions.js";
import { AnsiParser } from "./ansi.js";
import { BrowserAdapter, type ChromeUiAction } from "./browser.js";
import type { BrowserChoice } from "./chrome.js";
import type { TermSize } from "./coords.js";
import { probeTerminal, refusal, scaleFor } from "./probe.js";
import { instancesDir, socketPath } from "./registry.js";
import { startServer, type ServerHandle } from "./server.js";
import { Session, type Command } from "./session.js";
import { Term, type TermInput, type TermOutput } from "./term.js";
import { normalizeUrl } from "./url.js";

export interface AppIO {
  input: TermInput;
  output: TermOutput;
  exit: () => void;
}

export function processIO(): AppIO {
  return {
    input: process.stdin,
    output: process.stdout,
    exit: () => process.exit(0),
  };
}

export async function serveActions(browser: BrowserAdapter): Promise<ServerHandle> {
  const runner = new ActionRunner(browser);
  const sock = socketPath(instancesDir(process.env), process.pid);
  return startServer(sock, (args) => runner.run(args));
}

/** TUIブラウザ本体。quitで解決するPromiseを返す。 */
export async function openApp(
  rawUrl: string,
  io: AppIO = processIO(),
  choice?: BrowserChoice,
): Promise<void> {
  if (!io.output.isTTY) {
    throw new Error("terminal-browser needs a TTY (try --dump-frame for headless use)");
  }
  const term = new Term(io.input, io.output);
  const parser = new AnsiParser();
  term.enter();

  // 想定外のエラーでも端末をraw/alt-screenのまま放置せず、復元してから落ちる
  const emergencyRestore = (err: unknown) => {
    term.restore();
    console.error(err instanceof Error ? err.stack ?? err.message : err);
    process.exit(1);
  };
  process.on("uncaughtException", emergencyRestore);
  process.on("unhandledRejection", emergencyRestore);

  const { cols, rows } = term.cells();
  const probe = await probeTerminal(parser, io.input, io.output, { cols, rows });
  const reason = refusal(probe.kitty, process.env);
  if (reason) {
    // 画像を出せない端末では空の画面のまま待たせず、理由と飛ばし方を返す
    term.restore();
    throw new Error(reason);
  }
  const px = probe.px;
  const size: TermSize = { cols, rows, pxWidth: px.width, pxHeight: px.height };
  if (probe.sgrPixels) term.enablePixelMouse();
  const scale = scaleFor(px, { cols, rows }, process.env);

  const url = normalizeUrl(rawUrl);
  const session = new Session({ size, scale, pixelMouse: probe.sgrPixels });
  const content = session.contentSize();
  const chrome = session.chromeSize();
  let browser: BrowserAdapter;
  let server: ServerHandle;
  try {
    browser = await BrowserAdapter.launch(content.width, content.height, choice, scale);
    server = await serveActions(browser);
  } catch (err) {
    term.restore(); // 起動失敗時はrawモードを解いてからエラーを見せる
    throw err;
  }

  let resolveDone!: () => void;
  const done = new Promise<void>((r) => (resolveDone = r));

  let quitting = false;
  const quit = async () => {
    if (quitting) return;
    quitting = true;
    term.restore();
    await server.close();
    await browser.closeAll();
    io.exit();
    resolveDone();
  };

  const openNewTab = () => browser.newTab("about:blank").then(() => browser.focusUrl());

  /** タブを閉じる。最後の1枚ならブラウザごと終了する。 */
  const closeTabOrQuit = async (n?: number) => {
    const tabs = await browser.list().catch(() => []);
    if (tabs.length <= 1) return quit();
    await browser.close(n).catch(() => {});
  };

  const run = (cmds: Command[]) => {
    for (const cmd of cmds) {
      switch (cmd.type) {
        case "write":
          term.write(cmd.data);
          break;
        case "cdp":
          void browser.send(cmd.method, cmd.params);
          break;
        case "reload":
          void browser.reload();
          break;
        case "setViewport":
          void browser.setViewport(cmd.width, cmd.height);
          break;
        case "tabNew":
          void openNewTab();
          break;
        case "tabNext":
          void browser.nextTab();
          break;
        case "tabCloseActive":
          void closeTabOrQuit();
          break;
        case "chromeMouse":
          void browser.chromeMouse(cmd.event, cmd.x, cmd.y);
          break;
        case "chromeKey":
          void browser.chromeKey(cmd.params);
          break;
        case "chromeFocusUrl":
          void browser.focusUrl();
          break;
        case "chromeBlur":
          void browser.blurChrome();
          break;
        case "quit":
          void quit();
          break;
      }
    }
  };

  /** ブラウザ側の状態をchrome UIページへ反映する。 */
  let loading = false;
  // 読み込みに失敗したURL。エラー画面を出している間もURLバーには打ったURLを残す
  let failedUrl: string | null = null;
  const pushChromeState = async () => {
    const tabs = await browser.list().catch(() => []);
    await browser.setChromeState({
      tabs: tabs.map((t) => ({ title: t.title || t.url, active: t.active })),
      url: failedUrl ?? browser.page.url(),
      loading,
    });
  };

  /** URLを開く。届かなければ白紙のままにせず、理由をページに描く。 */
  const go = async (target: string) => {
    const err = await browser.navigate(target);
    failedUrl = err ? target : null;
    if (err) await browser.showError(target, err);
    await pushChromeState();
  };

  const onChromeAction = (a: ChromeUiAction) => {
    switch (a.type) {
      case "select":
        void browser.select(a.n);
        break;
      case "close":
        void closeTabOrQuit(a.n);
        break;
      case "new":
        void openNewTab();
        break;
      case "back":
        void browser.back();
        break;
      case "forward":
        void browser.forward();
        break;
      case "reload":
        void browser.reload();
        break;
      case "focus":
        session.setChromeFocus(true);
        break;
      case "blur":
        session.setChromeFocus(false);
        break;
      case "navigate":
        void go(normalizeUrl(a.url));
        break;
    }
  };

  io.input.on("data", (chunk: Buffer) => {
    for (const ev of parser.feed(chunk)) run(session.handleTerm(ev));
  });

  io.output.on("resize", () => {
    const { cols, rows } = term.cells();
    // pixelSizeの再問い合わせは応答経路が競合するため、セル比で近似更新する
    run(
      session.handleResize({
        cols,
        rows,
        pxWidth: (px.width / size.cols) * cols,
        pxHeight: (px.height / size.rows) * rows,
      }),
    );
  });

  browser.onStateChange((navUrl, isLoading) => {
    loading = isLoading;
    // エラー画面以外へ移ったら、失敗したURLの表示をやめる
    if (!browser.isErrorPage(navUrl)) failedUrl = null;
    void pushChromeState();
  });
  browser.onTabsChange(() => void pushChromeState());

  await browser.startScreencast((png) => run(session.handleFrame(png)));
  await browser.initChrome(chrome.width, chrome.height, onChromeAction, (png) =>
    run(session.handleChromeFrame(png)),
  );
  await go(url);
  return done;
}
