import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { instancesDir, listSockets, socketPath } from "../src/registry.ts";

function tmpdir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "tb-registry-"));
}

describe("instancesDir", () => {
  test("honors TERMINAL_BROWSER_STATE_DIR", () => {
    expect(instancesDir({ TERMINAL_BROWSER_STATE_DIR: "/x/state" })).toBe(
      "/x/state/instances",
    );
  });

  test("defaults under the home state dir", () => {
    expect(instancesDir({})).toBe(
      path.join(os.homedir(), ".local", "state", "terminal-browser", "instances"),
    );
  });
});

describe("socketPath", () => {
  test("names the socket after the pid", () => {
    expect(socketPath("/d", 123)).toBe("/d/123.sock");
  });
});

describe("listSockets", () => {
  test("lists only .sock files", () => {
    const dir = tmpdir();
    fs.writeFileSync(path.join(dir, "1.sock"), "");
    fs.writeFileSync(path.join(dir, "2.sock"), "");
    fs.writeFileSync(path.join(dir, "junk.txt"), "");
    expect(listSockets(dir).sort()).toEqual([
      path.join(dir, "1.sock"),
      path.join(dir, "2.sock"),
    ]);
  });

  test("missing dir yields empty list", () => {
    expect(listSockets("/nonexistent/nowhere")).toEqual([]);
  });
});
