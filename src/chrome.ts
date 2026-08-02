export interface TabEntry {
  title: string;
  active: boolean;
}

export type TabAction =
  | { type: "select"; n: number }
  | { type: "close"; n: number }
  | { type: "new" };

export type NavAction =
  | { type: "back" }
  | { type: "forward" }
  | { type: "reload" }
  | { type: "focusUrl" };

export type ChromeAction = TabAction | NavAction;

/** 1-based・両端含みの列範囲とクリック時のアクション。 */
export interface HitRegion {
  from: number;
  to: number;
  action: ChromeAction;
}

const MAX_TITLE = 14;
const NEW_BUTTON = "[+]";

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** 1行目のタブバーを描画し、クリック可能領域のヒットマップを返す。 */
export function renderTabBar(
  tabs: TabEntry[],
  cols: number,
): { text: string; hits: HitRegion[] } {
  const hits: HitRegion[] = [];
  let line = "";
  let col = 1;
  const reserve = NEW_BUTTON.length + 1;

  for (let i = 0; i < tabs.length; i++) {
    const t = tabs[i];
    const label = `${t.active ? "*" : " "}${i + 1}:${truncate(t.title, MAX_TITLE)}`;
    const seg = `${label} ×`;
    if (col + seg.length - 1 > cols - reserve) break; // 入り切らないタブは落とす
    hits.push({ from: col, to: col + label.length - 1, action: { type: "select", n: i + 1 } });
    hits.push({
      from: col + label.length + 1,
      to: col + label.length + 1,
      action: { type: "close", n: i + 1 },
    });
    line += seg + "  ";
    col += seg.length + 2;
  }

  hits.push({ from: col, to: col + NEW_BUTTON.length - 1, action: { type: "new" } });
  line += NEW_BUTTON;
  const padded = (line + " ".repeat(Math.max(cols - line.length, 0))).slice(0, cols);
  return { text: `\x1b[1;1H\x1b[7m${padded}\x1b[0m`, hits };
}

export interface NavState {
  url: string;
  mode: "browse" | "input";
  input?: string;
  loading?: boolean;
  cols: number;
}

/** 2行目のナビゲーションバー（◀ ▶ ⟳ + URL欄）を描画する。 */
export function renderNavBar(state: NavState): { text: string; hits: HitRegion[] } {
  const buttons = " ◀ ▶ ⟳  ";
  const hits: HitRegion[] = [
    { from: 2, to: 2, action: { type: "back" } },
    { from: 4, to: 4, action: { type: "forward" } },
    { from: 6, to: 6, action: { type: "reload" } },
    { from: buttons.length + 1, to: state.cols, action: { type: "focusUrl" } },
  ];
  let content: string;
  if (state.mode === "input") {
    content = `open: ${state.input ?? ""}▌`;
  } else {
    content = `${state.url}${state.loading ? "  …loading" : ""}`;
  }
  content = truncate(content, state.cols - buttons.length);
  const line = buttons + content;
  const padded = (line + " ".repeat(Math.max(state.cols - line.length, 0))).slice(0, state.cols);
  return { text: `\x1b[2;1H\x1b[7m${padded}\x1b[0m`, hits };
}

/** 1-based列がどのヒット領域に入るかを返す。 */
export function hitAt(col: number, hits: HitRegion[]): ChromeAction | null {
  for (const h of hits) {
    if (col >= h.from && col <= h.to) return h.action;
  }
  return null;
}
