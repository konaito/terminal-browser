import type { BrowserAdapter } from "./browser.js";

const LOAD_TIMEOUT_MS = 10_000;
const FRESH_FRAME_MS = 1_000;

/**
 * --dump-frame の本体。ページを読み込み終えた後の screencast の1フレームを返す。
 * 最初に届くフレームは遷移前の白紙なので、それは使わない。
 */
export async function captureFrame(browser: BrowserAdapter, url: string): Promise<Buffer> {
  let latest: Buffer | null = null;
  let onFresh: (() => void) | null = null;
  // ナビゲート前にscreencastを繋ぐ。後から繋ぐと、描画済みの静的ページでは
  // 再描画が起きずフレームが永遠に届かない
  await browser.startScreencast((frame) => {
    latest = frame;
    onFresh?.();
  });
  const err = await browser.navigate(url);
  if (err) throw new Error(`could not load ${url}: ${err}`);
  await browser.page
    .waitForFunction(() => document.readyState === "complete", { timeout: LOAD_TIMEOUT_MS })
    .catch(() => {});
  // 読み込み後に描き直されたフレームを少し待つ。静的ページは描き直しが起きないので、最後のフレームを使う
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, FRESH_FRAME_MS);
    onFresh = () => {
      clearTimeout(timer);
      resolve();
    };
  });
  onFresh = null;
  if (!latest) throw new Error(`no frame was rendered for ${url}`);
  return latest;
}
