import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  Browser,
  ChromeReleaseChannel,
  computeSystemExecutablePath,
  detectBrowserPlatform,
  install,
} from "@puppeteer/browsers";

/**
 * どの Chrome で起動するか。
 * - shell: puppeteer が固定した版の chrome-headless-shell（既定。画面スリープ中も描画が止まらない）
 * - system: 端末に入っている Google Chrome（取得できなかったときの代わり。新 headless で動く）
 * - env: PUPPETEER_EXECUTABLE_PATH で利用者が指定したもの
 */
export type BrowserChoice =
  | { kind: "shell"; executablePath: string }
  | { kind: "system"; executablePath: string }
  | { kind: "env"; executablePath: string };

export interface ShellLocation {
  executablePath: string;
  buildId: string;
}

export interface ChromeDeps {
  env: Record<string, string | undefined>;
  shell: ShellLocation;
  exists(p: string): boolean;
  /** headless shell を取得して shell.executablePath に置く。 */
  install(onProgress: (done: number, total: number) => void): Promise<void>;
  systemChrome(): string | undefined;
  /** 進み具合などを1行ずつ利用者へ出す（stderr）。 */
  log(line: string): void;
}

export function formatProgress(done: number, total: number): string {
  if (!total) return "0%";
  const pct = Math.min(100, Math.floor((done / total) * 100));
  return `${pct}% of ${Math.round(total / 1_000_000)} MB`;
}

/**
 * 起動に使う Chrome を決める。npm 12 は依存の postinstall を既定で止め、
 * Node 26 では puppeteer の展開（extract-zip）が途中で黙って終わるため、
 * postinstall の取得には頼らず、初回の起動で自前で取得する。
 */
export async function resolveBrowser(deps: ChromeDeps): Promise<BrowserChoice> {
  const fromEnv = deps.env.PUPPETEER_EXECUTABLE_PATH;
  if (fromEnv) return { kind: "env", executablePath: fromEnv };

  const { executablePath, buildId } = deps.shell;
  if (deps.exists(executablePath)) return { kind: "shell", executablePath };

  let reason: string;
  try {
    deps.log(`Downloading Chrome Headless Shell ${buildId} (first run only)...`);
    let lastPct = -1;
    await deps.install((done, total) => {
      const pct = total ? Math.floor((done / total) * 100) : 0;
      if (pct === lastPct) return;
      lastPct = pct;
      deps.log(`  ${formatProgress(done, total)}`);
    });
    if (deps.exists(executablePath)) {
      deps.log(`Chrome Headless Shell is ready: ${executablePath}`);
      return { kind: "shell", executablePath };
    }
    reason = `the download finished but ${executablePath} is missing`;
  } catch (err) {
    reason = err instanceof Error ? err.message.split("\n")[0] : String(err);
  }

  const system = deps.systemChrome();
  if (system) {
    deps.log(`Could not download Chrome Headless Shell (${reason}); using installed Google Chrome instead.`);
    return { kind: "system", executablePath: system };
  }
  throw new Error(
    `terminal-browser needs Chrome, and downloading Chrome Headless Shell ${buildId} failed (${reason}). ` +
      `Install Google Chrome or set PUPPETEER_EXECUTABLE_PATH=/path/to/chrome, then run again.`,
  );
}

interface PuppeteerLike {
  executablePath(opts: { headless: "shell" }): string;
  configuration?: { cacheDirectory?: string; "chrome-headless-shell"?: { version?: string } };
  browserVersion?: string;
}

/** puppeteer 自身が headless shell を探す場所と版（PUPPETEER_CACHE_DIR と .puppeteerrc に従う）。 */
export function shellLocation(pptr: PuppeteerLike): ShellLocation {
  const buildId = pptr.configuration?.["chrome-headless-shell"]?.version ?? pptr.browserVersion ?? "";
  return { executablePath: pptr.executablePath({ headless: "shell" }), buildId };
}

function cacheDirOf(pptr: PuppeteerLike, loc: ShellLocation): string {
  if (pptr.configuration?.cacheDirectory) return pptr.configuration.cacheDirectory;
  // <cache>/chrome-headless-shell/<platform>-<buildId>/<folder>/<exe>
  return path.resolve(loc.executablePath, "../../../..");
}

/** zip を OS の展開コマンドで開く（Node 26 で止まる extract-zip を通らない）。 */
function extractZip(archive: string, outDir: string): void {
  fs.mkdirSync(outDir, { recursive: true });
  const [cmd, args] =
    process.platform === "darwin"
      ? ["ditto", ["-x", "-k", archive, outDir]]
      : process.platform === "win32"
        ? ["tar", ["-xf", archive, "-C", outDir]]
        : ["unzip", ["-q", "-o", archive, "-d", outDir]];
  const r = spawnSync(cmd, args, { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
  if (r.error) throw new Error(`${cmd} is not available to unpack Chrome (${r.error.message})`);
  if (r.status !== 0) throw new Error(`${cmd} failed to unpack Chrome: ${r.stderr.trim()}`);
}

/** headless shell を取得して、puppeteer が探す場所へ置く。 */
async function installShell(
  cacheDir: string,
  loc: ShellLocation,
  onProgress: (done: number, total: number) => void,
): Promise<void> {
  const platform = detectBrowserPlatform();
  if (!platform) throw new Error(`no Chrome build for ${process.platform}/${process.arch}`);
  // 取得の途中物はキャッシュの中の一時ディレクトリに置く（同じファイルシステムなので rename できる）
  fs.mkdirSync(cacheDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(cacheDir, ".terminal-browser-download-"));
  try {
    const archive = (await install({
      browser: Browser.CHROMEHEADLESSSHELL,
      buildId: loc.buildId,
      cacheDir: work,
      platform,
      unpack: false,
      downloadProgressCallback: onProgress,
    })) as unknown as string;
    const unpacked = path.join(work, "unpacked");
    extractZip(archive, unpacked);
    // <cache>/chrome-headless-shell/<platform>-<buildId>
    const installDir = path.resolve(loc.executablePath, "../..");
    fs.mkdirSync(path.dirname(installDir), { recursive: true });
    if (!fs.existsSync(installDir)) {
      fs.renameSync(unpacked, installDir);
    } else {
      // 前回の取得が途中で切れたフォルダが残っているときは、上書きして埋める（消さない）
      fs.cpSync(unpacked, installDir, { recursive: true, force: true, verbatimSymlinks: true });
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

function findSystemChrome(): string | undefined {
  const platform = detectBrowserPlatform();
  if (!platform) return undefined;
  try {
    const p = computeSystemExecutablePath({
      browser: Browser.CHROME,
      channel: ChromeReleaseChannel.STABLE,
      platform,
    });
    return fs.existsSync(p) ? p : undefined;
  } catch {
    return undefined;
  }
}

/** 本番の依存を組み立てる。進み具合は stderr に出し、TTY でなければ 25% 刻みにする。 */
export function realChromeDeps(pptr: PuppeteerLike, err: NodeJS.WriteStream = process.stderr): ChromeDeps {
  const shell = shellLocation(pptr);
  const tty = Boolean(err.isTTY);
  let progressOpen = false;
  return {
    env: process.env,
    shell,
    exists: (p) => fs.existsSync(p),
    install: (onProgress) => installShell(cacheDirOf(pptr, shell), shell, onProgress),
    systemChrome: findSystemChrome,
    log: (line) => {
      const isProgress = line.startsWith("  ") && line.includes("%");
      if (isProgress) {
        if (tty) {
          err.write(`\r\x1b[2K${line}`);
          progressOpen = true;
        } else if (/^ {2}(0|25|50|75|100)%/.test(line)) {
          err.write(`${line}\n`);
        }
        return;
      }
      if (progressOpen) {
        err.write("\n");
        progressOpen = false;
      }
      err.write(`${line}\n`);
    },
  };
}
