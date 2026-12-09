import { describe, expect, test } from "bun:test";
import { parseArgs } from "../src/cli.ts";

describe("parseArgs", () => {
  test("open with url", () => {
    expect(parseArgs(["open", "example.com"])).toEqual({
      cmd: "open",
      url: "example.com",
    });
  });

  test("bare url implies open", () => {
    expect(parseArgs(["example.com"])).toEqual({ cmd: "open", url: "example.com" });
  });

  test("no args shows help", () => {
    expect(parseArgs([])).toEqual({ cmd: "help" });
  });

  test("--help shows help", () => {
    expect(parseArgs(["--help"])).toEqual({ cmd: "help" });
  });

  test("open --help shows help instead of opening a url named --help", () => {
    expect(parseArgs(["open", "--help"])).toEqual({ cmd: "help" });
    expect(parseArgs(["open", "example.com", "--help"])).toEqual({ cmd: "help" });
  });

  test("--version shows version", () => {
    expect(parseArgs(["--version"])).toEqual({ cmd: "version" });
  });

  test("ls lists running instances", () => {
    expect(parseArgs(["ls"])).toEqual({ cmd: "ls" });
  });

  test("action forwards everything after the double dash", () => {
    expect(parseArgs(["action", "--", "click", "@e2"])).toEqual({
      cmd: "action",
      args: ["click", "@e2"],
    });
  });

  test("action without double dash still forwards args", () => {
    expect(parseArgs(["action", "snapshot"])).toEqual({
      cmd: "action",
      args: ["snapshot"],
    });
  });

  test("headless serve mode", () => {
    expect(parseArgs(["open", "example.com", "--headless"])).toEqual({
      cmd: "open",
      url: "example.com",
      headless: true,
    });
  });

  test("dump-frame mode for headless smoke testing", () => {
    expect(parseArgs(["--dump-frame", "/tmp/out.png", "example.com"])).toEqual({
      cmd: "dump-frame",
      out: "/tmp/out.png",
      url: "example.com",
    });
  });
});

describe("parseArgs split", () => {
  test("--split right is captured", () => {
    expect(parseArgs(["open", "example.com", "--split", "right"])).toEqual({
      cmd: "open",
      url: "example.com",
      split: "right",
    });
  });

  test("--split with invalid direction falls back to right", () => {
    expect(parseArgs(["example.com", "--split", "diagonal"])).toEqual({
      cmd: "open",
      url: "example.com",
      split: "right",
    });
  });
});

describe("parseArgs missing arguments", () => {
  test("--dump-frame without out and url is a usage error, not a crash", () => {
    const r = parseArgs(["--dump-frame"]);
    expect(r.cmd).toBe("usage");
    expect((r as { message: string }).message).toContain("--dump-frame <out.png> <url>");
  });

  test("--dump-frame with only the output path is a usage error", () => {
    expect(parseArgs(["--dump-frame", "out.png"]).cmd).toBe("usage");
  });

  test("open without a url is a usage error", () => {
    const r = parseArgs(["open"]);
    expect(r.cmd).toBe("usage");
    expect((r as { message: string }).message).toContain("open <url>");
  });
});
