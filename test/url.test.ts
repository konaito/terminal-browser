import { describe, expect, test } from "bun:test";
import { normalizeUrl } from "../src/url.ts";

describe("normalizeUrl", () => {
  test("bare domain becomes https", () => {
    expect(normalizeUrl("example.com")).toBe("https://example.com/");
  });

  test("domain with path becomes https", () => {
    expect(normalizeUrl("github.com/zenbu-labs")).toBe(
      "https://github.com/zenbu-labs",
    );
  });

  test("localhost with port becomes http", () => {
    expect(normalizeUrl("localhost:3000")).toBe("http://localhost:3000/");
  });

  test("bare port number targets localhost", () => {
    expect(normalizeUrl("3000")).toBe("http://localhost:3000/");
  });

  test("explicit scheme is preserved", () => {
    expect(normalizeUrl("http://example.com/a?b=c")).toBe(
      "http://example.com/a?b=c",
    );
  });

  test("absolute file path becomes file url", () => {
    expect(normalizeUrl("/tmp/index.html")).toBe("file:///tmp/index.html");
  });

  test("relative html path resolves against cwd", () => {
    expect(normalizeUrl("./page.html", "/tmp/work")).toBe(
      "file:///tmp/work/page.html",
    );
  });

  test("127.0.0.1 with port becomes http", () => {
    expect(normalizeUrl("127.0.0.1:8080")).toBe("http://127.0.0.1:8080/");
  });
});
