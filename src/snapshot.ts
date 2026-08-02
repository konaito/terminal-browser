export interface PageNode {
  role: string;
  name: string;
  selector: string;
  level?: number;
}

const REFLESS_ROLES = new Set(["text"]);

/** ページから収集した要素リストを、ref付きのagent向けスナップショットテキストに整形する。 */
export function formatSnapshot(nodes: PageNode[]): {
  text: string;
  refs: Record<string, string>;
} {
  const refs: Record<string, string> = {};
  const lines: string[] = [];
  let n = 0;
  for (const node of nodes) {
    const attrs: string[] = [];
    if (node.level !== undefined) attrs.push(`level=${node.level}`);
    if (!REFLESS_ROLES.has(node.role)) {
      n += 1;
      const ref = `e${n}`;
      refs[ref] = node.selector;
      attrs.push(`ref=${ref}`);
    }
    const suffix = attrs.length ? ` [${attrs.join(", ")}]` : "";
    lines.push(`- ${node.role} ${JSON.stringify(node.name)}${suffix}`);
  }
  return { text: lines.join("\n"), refs };
}
