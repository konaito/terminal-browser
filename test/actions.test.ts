import { describe, expect, test } from "bun:test";
import { ActionRunner, type PageLike, type TabsLike } from "../src/actions.ts";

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

function fakeTabs(page: PageLike & { log: string[] }): TabsLike & { log: string[] } {
  return {
    log: page.log,
    active: () => page,
    newTab: async (url: string) => {
      page.log.push(`tab-new ${url}`);
    },
    list: async () => [
      { url: "https://example.com/", title: "Example", active: true },
      { url: "https://b.com/", title: "B", active: false },
    ],
    select: async (n: number) => {
      page.log.push(`tab-select ${n}`);
    },
    close: async (n?: number) => {
      page.log.push(`tab-close ${n ?? "active"}`);
    },
  };
}

function makeRunner(page = fakePage()) {
  return { runner: new ActionRunner(fakeTabs(page)), page };
}

describe("ActionRunner snapshot", () => {
  test("returns formatted snapshot text", async () => {
    const runner = makeRunner().runner;
    const res = await runner.run(["snapshot"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain('- heading "Title" [level=1, ref=e1]');
    expect(res.data).toContain('- button "Go" [ref=e2]');
  });
});

describe("ActionRunner click", () => {
  test("clicks a css selector directly", async () => {
    const page = fakePage();
    const res = await makeRunner(page).runner.run(["click", "#go"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("click #go");
  });

  test("resolves @ref from the last snapshot", async () => {
    const page = fakePage();
    const runner = makeRunner(page).runner;
    await runner.run(["snapshot"]);
    const res = await runner.run(["click", "@e2"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("click #go");
  });

  test("unknown ref is an error", async () => {
    const runner = makeRunner().runner;
    const res = await runner.run(["click", "@e9"]);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("e9");
  });
});

describe("ActionRunner fill / open / read / info", () => {
  test("fill clears then types", async () => {
    const page = fakePage();
    const res = await makeRunner(page).runner.run(["fill", "#q", "hello"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("type #q hello");
  });

  test("open navigates to a normalized url", async () => {
    const page = fakePage();
    const res = await makeRunner(page).runner.run(["open", "example.com"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("goto https://example.com/");
  });

  test("info reports url and title", async () => {
    const res = await makeRunner().runner.run(["info"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain("https://example.com/");
    expect(res.data).toContain("Example");
  });

  test("unknown command is an error", async () => {
    const res = await makeRunner().runner.run(["dance"]);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("dance");
  });
});

describe("ActionRunner tabs", () => {
  test("tab new opens a normalized url in a new tab", async () => {
    const { runner, page } = makeRunner();
    const res = await runner.run(["tab", "new", "example.com"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("tab-new https://example.com/");
  });

  test("tab list shows numbered tabs with the active marker", async () => {
    const { runner } = makeRunner();
    const res = await runner.run(["tab", "list"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain("* 1  Example  https://example.com/");
    expect(res.data).toContain("  2  B  https://b.com/");
  });

  test("tab <n> selects that tab", async () => {
    const { runner, page } = makeRunner();
    const res = await runner.run(["tab", "2"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("tab-select 2");
  });

  test("tab close closes the active tab", async () => {
    const { runner, page } = makeRunner();
    const res = await runner.run(["tab", "close"]);
    expect(res.ok).toBe(true);
    expect(page.log).toContain("tab-close active");
  });

  test("bare tab defaults to list", async () => {
    const { runner } = makeRunner();
    const res = await runner.run(["tab"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain("* 1");
  });
});
