import { describe, expect, test } from "bun:test";
import puppeteer from "puppeteer";
import { formatProgress, resolveBrowser, shellLocation, type ChromeDeps } from "../src/chrome.ts";

function fakeDeps(over: Partial<ChromeDeps> = {}): ChromeDeps & { lines: string[]; installs: number } {
  const lines: string[] = [];
  const state = { installs: 0 };
  const deps: ChromeDeps = {
    env: {},
    shell: { executablePath: "/cache/shell/chrome-headless-shell", buildId: "148.0.7778.97" },
    exists: () => false,
    install: async (onProgress) => {
      state.installs += 1;
      onProgress(50, 100);
      onProgress(100, 100);
    },
    systemChrome: () => undefined,
    log: (line) => lines.push(line),
    ...over,
  };
  return Object.assign(deps, { lines, get installs() { return state.installs; } });
}

describe("resolveBrowser", () => {
  test("uses the cached headless shell without downloading", async () => {
    const deps = fakeDeps({ exists: (p) => p === "/cache/shell/chrome-headless-shell" });
    const choice = await resolveBrowser(deps);
    expect(choice).toEqual({ kind: "shell", executablePath: "/cache/shell/chrome-headless-shell" });
    expect(deps.installs).toBe(0);
    expect(deps.lines).toEqual([]);
  });

  test("downloads the headless shell on first run and reports progress", async () => {
    let installed = false;
    const deps = fakeDeps({
      exists: () => installed,
      install: async (onProgress) => {
        onProgress(0, 96_000_000);
        onProgress(96_000_000, 96_000_000);
        installed = true;
      },
    });
    const choice = await resolveBrowser(deps);
    expect(choice.kind).toBe("shell");
    expect(deps.lines.some((l) => l.includes("148.0.7778.97") && l.includes("first run"))).toBe(true);
    expect(deps.lines.some((l) => l.includes("100%"))).toBe(true);
  });

  test("treats an install that leaves no executable as a failure", async () => {
    const deps = fakeDeps({ systemChrome: () => "/Applications/Google Chrome.app/x" });
    const choice = await resolveBrowser(deps);
    expect(choice).toEqual({ kind: "system", executablePath: "/Applications/Google Chrome.app/x" });
  });

  test("falls back to the installed Google Chrome when the download fails", async () => {
    const deps = fakeDeps({
      install: async () => {
        throw new Error("getaddrinfo ENOTFOUND storage.googleapis.com");
      },
      systemChrome: () => "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    });
    const choice = await resolveBrowser(deps);
    expect(choice).toEqual({
      kind: "system",
      executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    });
    expect(deps.lines.some((l) => l.includes("ENOTFOUND") && l.includes("Google Chrome"))).toBe(true);
  });

  test("fails with a one-line next step when nothing is available", async () => {
    const deps = fakeDeps({
      install: async () => {
        throw new Error("offline");
      },
    });
    const err = await resolveBrowser(deps).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    const msg = (err as Error).message;
    expect(msg).toContain("offline");
    expect(msg).toContain("PUPPETEER_EXECUTABLE_PATH");
    expect(msg.split("\n").length).toBeLessThanOrEqual(2);
  });

  test("PUPPETEER_EXECUTABLE_PATH wins and nothing is downloaded", async () => {
    const deps = fakeDeps({ env: { PUPPETEER_EXECUTABLE_PATH: "/opt/chrome" } });
    const choice = await resolveBrowser(deps);
    expect(choice).toEqual({ kind: "env", executablePath: "/opt/chrome" });
    expect(deps.installs).toBe(0);
  });
});

describe("formatProgress", () => {
  test("shows percent and size in MB", () => {
    expect(formatProgress(48_000_000, 96_000_000)).toBe("50% of 96 MB");
    expect(formatProgress(0, 0)).toBe("0%");
  });
});

describe("shellLocation", () => {
  test("matches where puppeteer itself looks for the headless shell", () => {
    const loc = shellLocation(puppeteer);
    expect(loc.executablePath).toBe(puppeteer.executablePath({ headless: "shell" }));
    expect(loc.buildId).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
  });
});
