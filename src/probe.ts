import { AnsiParser } from "./ansi.js";
import type { PxSize } from "./coords.js";

/**
 * 起動時に端末へ送る問い合わせ。端末は届いた順に答え、DA1（CSI c）には必ず答えるので、
 * DA1 の応答が来た時点でそれより前の問い合わせへの応答はそろっている。
 * - CSI 14 t: 文字領域のピクセルサイズ
 * - kitty graphics の a=q: 画像を表示できるか（kitty の文書が勧める確かめ方）
 * - DECRQM 1016: SGR-Pixels（マウス位置をピクセルで受け取る）に対応しているか
 */
export const PROBE_QUERY =
  "\x1b[14t" + "\x1b_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\" + "\x1b[?1016$p" + "\x1b[c";

export interface ProbeResult {
  px: PxSize;
  /** true: 対応、false: DA1 は返ったが画像の応答が無い、undefined: 何も返らなかった */
  kitty: boolean | undefined;
  sgrPixels: boolean;
}

interface ProbeInput {
  on(event: "data", cb: (chunk: Buffer) => void): unknown;
  off(event: "data", cb: (chunk: Buffer) => void): unknown;
}

export function probeTerminal(
  parser: AnsiParser,
  input: ProbeInput,
  output: { write(s: string): unknown },
  cells: { cols: number; rows: number },
  timeoutMs = 1000,
): Promise<ProbeResult> {
  return new Promise((resolve) => {
    let px: PxSize | null = null;
    let kitty: boolean | undefined;
    let sgrPixels = false;
    const finish = (answered: boolean) => {
      clearTimeout(timer);
      input.off("data", onData);
      resolve({
        px: px ?? { width: cells.cols * 10, height: cells.rows * 20 },
        kitty: kitty ?? (answered ? false : undefined),
        sgrPixels,
      });
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    const onData = (chunk: Buffer) => {
      for (const ev of parser.feed(chunk)) {
        if (ev.type === "pixelSize") px = { width: ev.width, height: ev.height };
        else if (ev.type === "kittyGraphics") kitty = ev.ok;
        else if (ev.type === "modeReport" && ev.mode === 1016) sgrPixels = ev.value === 1 || ev.value === 2;
        else if (ev.type === "deviceAttributes") return finish(true);
      }
    };
    input.on("data", onData);
    output.write(PROBE_QUERY);
  });
}

/** kitty graphics を表示できない端末で起動したときの1行の案内。 */
export function unsupportedMessage(env: Record<string, string | undefined>): string {
  if (env.TMUX) {
    return (
      "terminal-browser cannot draw inside tmux (tmux drops kitty graphics). " +
      "Run it outside tmux in Ghostty, kitty, or WezTerm."
    );
  }
  const term = env.TERM_PROGRAM ?? env.TERM ?? "this terminal";
  return (
    `${term} does not support the kitty graphics protocol, so pages cannot be drawn. ` +
    "Use Ghostty, kitty, or WezTerm (or try --dump-frame <out.png> <url>)."
  );
}

/**
 * ページを描く倍率（devicePixelRatio）。端末のピクセルは物理ピクセルなので、
 * Retina では 1 のままだと文字が半分の大きさに見える。セルの高さから推し量り、
 * TERMINAL_BROWSER_SCALE で上書きできる。
 */
export function scaleFor(
  px: PxSize,
  cells: { cols: number; rows: number },
  env: Record<string, string | undefined>,
): number {
  const forced = Number(env.TERMINAL_BROWSER_SCALE);
  if (forced > 0) return forced;
  const cellHeight = px.height / cells.rows;
  // 等幅フォントの行の高さは 1x で 15〜22px、2x でその倍になる
  return cellHeight >= 26 ? 2 : 1;
}

interface CheckInput extends ProbeInput {
  setRawMode?(mode: boolean): unknown;
  resume(): void;
  pause(): void;
}

/**
 * Chrome を取得する前に、この端末で描けるかだけを確かめる（alt screen には入らない）。
 * 描けない端末で約100MBの取得を待たせてから断らないため。
 */
export async function checkTerminal(
  input: CheckInput,
  output: { write(s: string): unknown; columns?: number; rows?: number },
  env: Record<string, string | undefined>,
): Promise<void> {
  input.setRawMode?.(true);
  input.resume();
  try {
    const r = await probeTerminal(new AnsiParser(), input, output, {
      cols: output.columns ?? 80,
      rows: output.rows ?? 24,
    });
    if (r.kitty === false) throw new Error(unsupportedMessage(env));
  } finally {
    input.setRawMode?.(false);
    input.pause();
  }
}
