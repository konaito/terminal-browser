import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function instancesDir(env: Record<string, string | undefined>): string {
  const base =
    env.TERMINAL_BROWSER_STATE_DIR ??
    path.join(os.homedir(), ".local", "state", "terminal-browser");
  return path.join(base, "instances");
}

export function socketPath(dir: string, pid: number): string {
  return path.join(dir, `${pid}.sock`);
}

export function listSockets(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".sock"))
      .map((f) => path.join(dir, f));
  } catch {
    return [];
  }
}
