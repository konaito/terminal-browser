import { describe, expect, test } from "bun:test";
import { ActionRunner, type PageLike } from "../src/actions.ts";

function fakePage(overrides: Partial<PageLike> = {}): PageLike & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    evaluate: async (_fn: unknown, ...args: unknown[]) => {
      log.push(`evaluate ${JSON.stringify(args)}`);
      return [
        { role: "heading", name: "Title", selector: "h1", level: 1 },
        { role: "button", name: "Go", selector: "#go" },
      ];
    },
    click: async (sel: string) => {
      log.push(`click ${sel}`);
    },
    type: async (sel: string, text: string) => {
      log.push(`type ${sel} ${text}`);
    },
    goto: async (url: string) => {
      log.push(`goto ${url}`);
    },
    url: () => "https://example.com/",
    title: async () => "Example",
    ...overrides,
  };
}

describe("ActionRunner snapshot", () => {
  test("returns formatted snapshot text", async () => {
    const runner = new ActionRunner(fakePage());
    const res = await runner.run(["snapshot"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain('- heading "Title" [level=1, ref=e1]');
    expect(res.data).toContain('- button "Go" [ref=e2]');
  });
});

describe("ActionRunner click", () => {
  test("clicks a css selector directly", async () => {
    const page = fakePage();
    const res = await new ActionRunner(page).run(["click", "#go"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("click #go");
  });

  test("resolves @ref from the last snapshot", async () => {
    const page = fakePage();
    const runner = new ActionRunner(page);
    await runner.run(["snapshot"]);
    const res = await runner.run(["click", "@e2"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("click #go");
  });

  test("unknown ref is an error", async () => {
    const runner = new ActionRunner(fakePage());
    const res = await runner.run(["click", "@e9"]);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("e9");
  });
});

describe("ActionRunner fill / open / read / info", () => {
  test("fill clears then types", async () => {
    const page = fakePage();
    const res = await new ActionRunner(page).run(["fill", "#q", "hello"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("type #q hello");
  });

  test("open navigates to a normalized url", async () => {
    const page = fakePage();
    const res = await new ActionRunner(page).run(["open", "example.com"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("goto https://example.com/");
  });

  test("info reports url and title", async () => {
    const res = await new ActionRunner(fakePage()).run(["info"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain("https://example.com/");
    expect(res.data).toContain("Example");
  });

  test("unknown command is an error", async () => {
    const res = await new ActionRunner(fakePage()).run(["dance"]);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("dance");
  });
});
