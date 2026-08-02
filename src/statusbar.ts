export interface StatusBarState {
  mode: "browse" | "input";
  url: string;
  input?: string;
  cols: number;
  loading?: boolean;
  tab?: { index: number; count: number };
}

const HINTS = " ^L url  ^R reload  ^Q quit";

/** 1行目に表示するステータスバーのエスケープシーケンス込み文字列を作る。 */
export function renderStatusBar(state: StatusBarState): string {
  let left: string;
  const tab =
    state.tab && state.tab.count > 1 ? `[${state.tab.index}/${state.tab.count}] ` : "";
  if (state.mode === "input") {
    left = ` ${tab}open: ${state.input ?? ""}▌`;
  } else {
    left = ` ${tab}${state.url}${state.loading ? "  …loading" : ""}`;
  }
  const room = state.cols - HINTS.length;
  if (left.length > room) {
    left = left.slice(0, Math.max(room - 1, 0)) + "…";
  }
  const pad = " ".repeat(Math.max(state.cols - left.length - HINTS.length, 0));
  const text = (left + pad + HINTS).slice(0, state.cols);
  return `\x1b[H\x1b[7m${text}\x1b[0m`;
}
