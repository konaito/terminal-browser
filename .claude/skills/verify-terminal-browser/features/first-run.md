# First run (Chrome の取得)

新しい利用者が `npx @konaito/terminal-browser open <url>` を打ったとき、Chrome が無ければ進み具合を出しながら Chrome Headless Shell だけを取得し、そのまま起動する。

## Sub-features

- `first-run-download` 空のキャッシュで headless shell を取得し、進み具合を stderr に出す。
- `first-run-cached` 2回目は取得せずに起動する。
- `first-run-broken-cache` 途中で切れたフォルダが残っていても、上書きで埋めて起動する。
- `first-run-fallback` 取得に失敗したら、入っている Google Chrome を使う。無ければ1行の案内で終わる。

## How to get to it (user POV)

- `npx @konaito/terminal-browser open <url>`（TTY あり）
- `npx @konaito/terminal-browser --dump-frame out.png <url>`（TTY なし）

## Driving it with first-run.sh

Preconditions:

- ネットワークに出られる。約100MB を取得してよい。

- **空キャッシュで取得。** `scripts/first-run.sh` を走らせる。`exit=0`、stderr に `Downloading Chrome Headless Shell <版> (first run only)` と `100%`、stdout に `wrote <bytes> to .../out.png`。`npx-dist.txt` に `chrome.js` がある（手元の tgz を動かした証拠）。`cache.txt` に `chrome-headless-shell` だけがある。
- **TTY ありの open。** pane.ts で割ったペインで `cd <空の一時ディレクトリ> && PUPPETEER_CACHE_DIR=<空> npm_config_cache=<空> npx -y --package=<tgz> terminal-browser open example.com` を打つ。進み具合が alt screen に入る前に出て、`action -- info` が `https://example.com/` を返す。
- **壊れたキャッシュ。** `<cache>/chrome-headless-shell/<platform>-<版>/chrome-headless-shell-mac-arm64/ABOUT` だけを作ってから `--dump-frame` する。`exit=0` で png が書かれる。
- **取得の失敗。** `test/chrome.test.ts` が差し込んだ依存で確かめる（ネットワークを切らない）。

## Gotchas

- npm 12 は依存の postinstall を既定で走らせない（`allow-scripts`）。postinstall で Chrome が入ったことを前提にしない。
- Node 26 では puppeteer の展開（extract-zip）が途中で黙って終わる。取得の確認は Node 26 で行う。
- 版は公開版と同じ 0.1.0 なので、`npx @konaito/terminal-browser` と打つと registry の版が動く。必ず `--package=<tgz>` を使う。
