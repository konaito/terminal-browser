import path from "node:path";

export function normalizeUrl(input: string, cwd: string = process.cwd()): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input) || input.startsWith("file:")) {
    return input;
  }
  if (/^\d+$/.test(input)) {
    return `http://localhost:${input}/`;
  }
  if (input.startsWith("/") || input.startsWith("./") || input.startsWith("../")) {
    return `file://${path.resolve(cwd, input)}`;
  }
  const host = input.split(/[/:]/)[0];
  if (host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return new URL(`http://${input}`).href;
  }
  return new URL(`https://${input}`).href;
}
