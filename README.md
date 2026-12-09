# @konaito/terminal-browser

A real browser that lives inside your terminal. Pure TypeScript.

[![npm](https://img.shields.io/npm/v/%40konaito%2Fterminal-browser)](https://www.npmjs.com/package/@konaito/terminal-browser)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**[Landing page](https://konaito.github.io/terminal-browser/)** · [日本語](README.ja.md)

A clean-room reimplementation inspired by
[zenbu-labs/terminal-browser](https://github.com/zenbu-labs/terminal-browser) (MIT).
Where the original ships Electron + a rust engine + a swift helper app as a 129MB
macOS-only binary, this rebuilds the same idea with nothing but TypeScript, headless
Chromium and terminal escape sequences — ~29KB on npm.

```
npx @konaito/terminal-browser open example.com
```

## How it works

1. **Rendering** — headless Chromium streams PNG frames over CDP
   `Page.startScreencast`, and each frame is drawn straight into the terminal with
   the [kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/).
   Frames are double-buffered over alternating image ids (draw new, then delete old)
   and unchanged frames are skipped, so the screen never flickers.
2. **Mouse** — SGR mouse reporting (`CSI ?1003h` + `?1006h`) delivers clicks, motion
   and wheel events, forwarded as CDP `Input.dispatchMouseEvent`. When the terminal
   supports SGR-Pixels (`?1016h`, e.g. Ghostty, kitty, WezTerm) positions arrive in
   pixels, so small links are hit exactly; otherwise cell centers are used.
   On Retina displays pages render at 2x, so text has its normal size
   (override with `TERMINAL_BROWSER_SCALE=1`).
3. **Keyboard** — raw-mode stdin is parsed incrementally and forwarded as CDP
   `Input.dispatchKeyEvent`.

No Electron, no rust, no swift. Everything the terminal already provides.

## Requirements

- A kitty-graphics-capable terminal (ghostty / kitty / WezTerm / VS Code 1.80+ …).
  At startup it asks the terminal whether it can show kitty graphics; where it
  cannot (Terminal.app, inside tmux) it stops with a one-line explanation and
  the way to skip the check, instead of a blank screen. End-to-end checks run
  in Specter (a Ghostty fork); other terminals, VS Code included, are not
  verified yet.
- If the check refuses a terminal that can draw kitty graphics, skip it with
  `TERMINAL_BROWSER_FORCE=1 terminal-browser open <url>`, or put
  `export TERMINAL_BROWSER_FORCE=1` in your shell profile.
- Node.js 18+

On the first run, terminal-browser downloads Chrome Headless Shell (about 97 MB)
into puppeteer's cache (`~/.cache/puppeteer`, or `PUPPETEER_CACHE_DIR`) and shows
the progress. It does not rely on puppeteer's postinstall script, which npm 12
skips by default. If the download fails it uses an installed Google Chrome; you
can also point it at any Chrome with `PUPPETEER_EXECUTABLE_PATH`.

## Usage

```bash
terminal-browser open <url>                 # open a url (localhost:3000 and local html paths work too)
terminal-browser open <url> --split right   # open in a split pane (macOS: Specter, Ghostty 1.4+)
terminal-browser ls                         # list running instances
terminal-browser action -- snapshot         # drive it from an agent (click/fill/eval/read/tab...)
terminal-browser open <url> --headless      # serve the action API without a TUI
terminal-browser --dump-frame out.png <url> # save one rendered frame (no TTY needed)
```

A url that cannot be reached shows a "Can't reach this page" screen with the
network error (for example `net::ERR_NAME_NOT_RESOLVED`); `--dump-frame` exits
with that error.

### Screen layout

The top two rows are **pixel-rendered browser chrome**. The chrome itself is an
HTML/CSS page rendered by the same Chromium and displayed via kitty graphics, so
rounded tabs, hover states and the focus ring look and behave like a real browser.

- Tab strip: click to switch, × to close (closing the last tab quits), ＋ for a new tab
- Nav bar: ◀ ▶ ⟳ buttons; click the URL field and edit it like any input
  (Enter navigates, Esc blurs)
- Click hit-testing happens inside the chrome page's own JS — there is no
  coordinate logic for it on the TypeScript side

### Key bindings

| Key | Action |
|---|---|
| `Ctrl+L` | Focus the URL bar (Enter navigates, Esc cancels) |
| `Ctrl+R` | Reload |
| `Ctrl+T` | New tab (opens the URL bar) |
| `Ctrl+N` | Next tab |
| `Ctrl+W` | Close tab (quits on the last one) |
| `Ctrl+C` / `Ctrl+Q` | Quit |
| Mouse | Forwarded to the page; on the chrome rows it operates the UI (hover works) |
| Everything else | Forwarded to the page — form input just works |

## vs. the original

| | original (zenbu-labs) | this |
|---|---|---|
| Rendering | Electron offscreen + rust engine | puppeteer + CDP screencast |
| Input | terminal + swift background app | terminal escape sequences only |
| Smooth scrolling | yes (raw trackpad events) | wheel-step |
| Tabs | yes | yes (Ctrl+T / Ctrl+N, `action tab`) |
| Split panes | built-in | `--split right` splits the pane in Specter / Ghostty 1.4+ (AppleScript) |
| Agent control | `action` CLI | `action` CLI (snapshot/click/fill/eval/read/tab) |
| Distribution | 129MB curl installer | npm (~29KB of code, Chrome Headless Shell on first run) |

## Development

```bash
bun install
bun test          # unit + integration tests (186, written test-first)
bun run build     # tsc → dist/
bun src/main.ts open example.com   # run from source
```

No Chrome setup is needed. On the first `bun test`, `test/setup.ts` (a preload in `bunfig.toml`) downloads Chrome Headless Shell (about 97 MB) through the same code path the CLI uses (`resolveBrowser` in `src/chrome.ts`). Tests keep it in the gitignored `.state/puppeteer`, so your `~/.cache/puppeteer` is never written. `bun install` does not run puppeteer's own download (`"trustedDependencies": []` in `package.json`). Set `PUPPETEER_CACHE_DIR` to use another cache, or `PUPPETEER_EXECUTABLE_PATH` to use a chrome-headless-shell you already have.

## License

MIT © konaito
