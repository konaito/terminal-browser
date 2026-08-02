import { formatSnapshot, type PageNode } from "./snapshot.js";
import { normalizeUrl } from "./url.js";

export interface PageLike {
  evaluate(fn: unknown, ...args: unknown[]): Promise<unknown>;
  click(sel: string): Promise<void>;
  type(sel: string, text: string): Promise<void>;
  goto(url: string): Promise<unknown>;
  url(): string;
  title(): Promise<string>;
}

export interface TabInfo {
  url: string;
  title: string;
  active: boolean;
}

export interface TabsLike {
  active(): PageLike;
  newTab(url: string): Promise<void>;
  list(): Promise<TabInfo[]>;
  select(n: number): Promise<void>;
  close(n?: number): Promise<void>;
}

export interface ActionResult {
  ok: boolean;
  data?: string;
  error?: string;
}

/** ブラウザページ内で対話可能要素を収集する（page.evaluateで実行される）。 */
function collectNodes(): PageNode[] {
  const out: PageNode[] = [];
  const seen = new Set<Element>();
  const selectorOf = (el: Element): string => {
    if (el.id) return `#${el.id}`;
    const parts: string[] = [];
    let cur: Element | null = el;
    while (cur && cur !== document.body && parts.length < 6) {
      const parent: Element | null = cur.parentElement;
      if (!parent) break;
      const idx =
        Array.from(parent.children)
          .filter((c) => c.tagName === cur!.tagName)
          .indexOf(cur) + 1;
      parts.unshift(`${cur.tagName.toLowerCase()}:nth-of-type(${idx})`);
      cur = parent;
    }
    return parts.join(" > ") || el.tagName.toLowerCase();
  };
  const visible = (el: Element): boolean => {
    const r = (el as HTMLElement).getBoundingClientRect?.();
    return !!r && r.width > 0 && r.height > 0;
  };
  const push = (el: Element, role: string, name: string, level?: number) => {
    if (seen.has(el) || !visible(el) || !name.trim()) return;
    seen.add(el);
    const node: PageNode = { role, name: name.trim().slice(0, 200), selector: selectorOf(el) };
    if (level !== undefined) node.level = level;
    out.push(node);
  };
  document.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((el) =>
    push(el, "heading", el.textContent ?? "", Number(el.tagName[1])),
  );
  document.querySelectorAll("a[href]").forEach((el) => push(el, "link", el.textContent ?? ""));
  document.querySelectorAll("button,[role=button],input[type=submit]").forEach((el) =>
    push(el, "button", el.textContent || (el as HTMLInputElement).value || ""),
  );
  document
    .querySelectorAll("input:not([type=submit]):not([type=hidden]),textarea,[contenteditable=true]")
    .forEach((el) => {
      const input = el as HTMLInputElement;
      push(el, "textbox", input.placeholder || input.name || input.ariaLabel || input.id || "input");
    });
  document.querySelectorAll("select").forEach((el) =>
    push(el, "combobox", (el as HTMLSelectElement).name || el.id || "select"),
  );
  document.querySelectorAll("p,li,label,span").forEach((el) => {
    if (el.children.length === 0) push(el, "text", el.textContent ?? "");
  });
  return out;
}

/** agent-browser互換のactionコマンドを実行する。refはsnapshot時に採番して保持する。 */
export class ActionRunner {
  private refs: Record<string, string> = {};

  constructor(private tabs: TabsLike) {}

  private get page(): PageLike {
    return this.tabs.active();
  }

  async run(args: string[]): Promise<ActionResult> {
    const [cmd, ...rest] = args;
    try {
      switch (cmd) {
        case "tab":
          return await this.tab(rest);
        case "snapshot": {
          const nodes = (await this.page.evaluate(collectNodes)) as PageNode[];
          const { text, refs } = formatSnapshot(nodes);
          this.refs = refs;
          return { ok: true, data: text };
        }
        case "click": {
          const sel = this.resolve(rest[0]);
          await this.page.click(sel);
          return { ok: true, data: "clicked" };
        }
        case "fill": {
          const sel = this.resolve(rest[0]);
          await this.page.evaluate(
            (s: string) => {
              const el = document.querySelector(s) as HTMLInputElement | null;
              if (el) el.value = "";
            },
            sel,
          );
          await this.page.type(sel, rest.slice(1).join(" "));
          return { ok: true, data: "filled" };
        }
        case "type": {
          const sel = this.resolve(rest[0]);
          await this.page.type(sel, rest.slice(1).join(" "));
          return { ok: true, data: "typed" };
        }
        case "eval": {
          const result = await this.page.evaluate(rest.join(" "));
          return { ok: true, data: JSON.stringify(result) };
        }
        case "read": {
          const text = await this.page.evaluate(() => document.body.innerText);
          return { ok: true, data: String(text) };
        }
        case "open": {
          await this.page.goto(normalizeUrl(rest[0]));
          return { ok: true, data: this.page.url() };
        }
        case "info": {
          const title = await this.page.title();
          return { ok: true, data: `${this.page.url()}\t${title}` };
        }
        default:
          return { ok: false, error: `unknown action: ${cmd ?? "(none)"}` };
      }
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  private async tab(rest: string[]): Promise<ActionResult> {
    const sub = rest[0] ?? "list";
    if (sub === "new") {
      await this.tabs.newTab(normalizeUrl(rest[1] ?? "about:blank"));
      return { ok: true, data: "opened" };
    }
    if (sub === "list") {
      const tabs = await this.tabs.list();
      const lines = tabs.map(
        (t, i) => `${t.active ? "*" : " "} ${i + 1}  ${t.title}  ${t.url}`,
      );
      return { ok: true, data: lines.join("\n") };
    }
    if (sub === "close") {
      await this.tabs.close(rest[1] ? Number(rest[1]) : undefined);
      return { ok: true, data: "closed" };
    }
    const n = Number(sub);
    if (Number.isInteger(n) && n >= 1) {
      await this.tabs.select(n);
      return { ok: true, data: `switched to tab ${n}` };
    }
    return { ok: false, error: `unknown tab command: ${sub}` };
  }

  private resolve(sel: string): string {
    if (sel?.startsWith("@")) {
      const target = this.refs[sel.slice(1)];
      if (!target) throw new Error(`unknown ref ${sel.slice(1)} (run snapshot first)`);
      return target;
    }
    if (!sel) throw new Error("selector required");
    return sel;
  }
}
