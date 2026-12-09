// bun test の preload（bunfig.toml）。試験が起動する chrome-headless-shell を、
// CLI と同じ resolveBrowser で先にそろえる。clone 直後の `bun test` でも
// 環境変数なしで通るようにするため。
import path from "node:path";
import { realChromeDeps, resolveBrowser } from "../src/chrome.js";

// 置き場を指定されていなければ、利用者の ~/.cache/puppeteer ではなく
// gitignore 済みの .state/puppeteer に置く（試験が利用者のキャッシュに書かない）。
// puppeteer は import した時点で設定を読むので、import より前に決める。
if (!process.env.PUPPETEER_CACHE_DIR && !process.env.PUPPETEER_EXECUTABLE_PATH) {
  process.env.PUPPETEER_CACHE_DIR = path.resolve(import.meta.dir, "../.state/puppeteer");
}

const { default: puppeteer } = await import("puppeteer");
const choice = await resolveBrowser(realChromeDeps(puppeteer));
if (choice.kind === "system") {
  // 試験は headless: "shell" で起動するので、端末の Google Chrome では通らない
  throw new Error(
    `bun test needs Chrome Headless Shell, but it could not be downloaded into ${process.env.PUPPETEER_CACHE_DIR}. ` +
      `Check the network and run again, or set PUPPETEER_EXECUTABLE_PATH to a chrome-headless-shell binary.`,
  );
}
