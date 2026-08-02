export type CliCommand =
  | { cmd: "open"; url: string; headless?: boolean }
  | { cmd: "help" }
  | { cmd: "version" }
  | { cmd: "ls" }
  | { cmd: "action"; args: string[] }
  | { cmd: "dump-frame"; out: string; url: string };

export function parseArgs(argv: string[]): CliCommand {
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "help") {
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
    return { cmd: "dump-frame", out: argv[1], url: argv[2] };
  }
  const positional = argv.filter((a) => a !== "--headless");
  const headless = argv.includes("--headless");
  const url = positional[0] === "open" ? positional[1] : positional[0];
  const result: CliCommand = { cmd: "open", url };
  if (headless) result.headless = true;
  return result;
}
