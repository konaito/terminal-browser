export type SplitDir = "right" | "left" | "down" | "up";

export type CliCommand =
  | { cmd: "open"; url: string; headless?: boolean; split?: SplitDir }
  | { cmd: "help" }
  | { cmd: "version" }
  | { cmd: "ls" }
  | { cmd: "action"; args: string[] }
  | { cmd: "dump-frame"; out: string; url: string }
  | { cmd: "usage"; message: string };

export function parseArgs(argv: string[]): CliCommand {
  // open の後ろの --help も help にする（url として開かない）
  if (argv.length === 0 || argv[0] === "help" || (argv[0] !== "action" && argv.includes("--help"))) {
    return { cmd: "help" };
  }
  if (argv[0] === "--version" || argv[0] === "-v") {
    return { cmd: "version" };
  }
  if (argv[0] === "ls") {
    return { cmd: "ls" };
  }
  if (argv[0] === "action") {
    const rest = argv[1] === "--" ? argv.slice(2) : argv.slice(1);
    return { cmd: "action", args: rest };
  }
  if (argv[0] === "--dump-frame") {
    if (!argv[1] || !argv[2]) {
      return { cmd: "usage", message: "usage: terminal-browser --dump-frame <out.png> <url>" };
    }
    return { cmd: "dump-frame", out: argv[1], url: argv[2] };
  }
  const DIRS: SplitDir[] = ["right", "left", "down", "up"];
  let split: SplitDir | undefined;
  let headless = false;
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--headless") {
      headless = true;
      continue;
    }
    if (argv[i] === "--split") {
      const dir = argv[i + 1] as SplitDir;
      split = DIRS.includes(dir) ? dir : "right";
      i += 1;
      continue;
    }
    positional.push(argv[i]);
  }
  const url = positional[0] === "open" ? positional[1] : positional[0];
  if (!url) {
    return { cmd: "usage", message: "usage: terminal-browser open <url> (for example: terminal-browser open example.com)" };
  }
  const result: CliCommand = { cmd: "open", url };
  if (headless) result.headless = true;
  if (split) result.split = split;
  return result;
}
