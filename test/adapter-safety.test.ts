import { describe, expect, test } from "bun:test";
import { BrowserAdapter } from "../src/browser.ts";

// ブラウザが閉じた後にadapter操作が呼ばれても、reject（＝TUIでは未処理拒否で
// プロセスクラッシュ）せず黙って無視されること。終了時・リサイズ競合の再現。
describe("BrowserAdapter operations after close are best-effort", () => {
  test("no operation rejects once the browser is gone", async () => {
    const b = await BrowserAdapter.launch(320, 240);
    await b.initChrome(320, 40, () => {}, () => {});
    await b.closeAll();

    await b.setViewport(100, 100); // 実端末クラッシュの現場 (Emulation.setTouchEmulationEnabled)
    await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
    await b.navigate("https://example.com/");
    await b.reload();
    await b.back();
    await b.forward();
    await b.startScreencast(() => {});
    await b.newTab("about:blank");
    await b.select(1);
    await b.nextTab();
    await b.chromeMouse("move", 1, 1);
    await b.chromeKey({ type: "keyDown", key: "a" });
    await b.focusUrl();
    await b.blurChrome();
    await b.setChromeState({ tabs: [], url: "", loading: false });
    await b.notifyTabs();

    expect(true).toBe(true); // ここまで到達すること自体が検証
  }, 60000);

  test("closing the last tab still throws (intentional error is preserved)", async () => {
    const b = await BrowserAdapter.launch(320, 240);
    try {
      await expect(b.close()).rejects.toThrow("last tab");
    } finally {
      await b.closeAll();
    }
  }, 60000);
});
