---
name: verify-terminal-browser
description: terminal-browser（端末の中で動く Chromium、kitty graphics と CDP）を Specter の実端末で起動から終了まで動かし、状態とデータで判定する台本。描画、マウス、キー、ホイール、リサイズ、URL バー、タブ、届かない URL、action の往復、終了後の端末の復元、--split、tmux と TTY なしの案内、断りを飛ばす TERMINAL_BROWSER_FORCE、初回の Chrome 取得（空キャッシュでの npx）を確かめる。terminal-browser の src を変えたとき、PR を出す前、「実端末で確かめて」と言われたときに使う。
---

# verify-terminal-browser

terminal-browser の利用者が触るのは、端末の中の TUI（`open`）と、エージェント向けの CLI（`action`、`ls`、`--dump-frame`）。この台本は Specter（Ghostty の改名版）のペインを AppleScript で割り、そのペインにキーとマウスを送って TUI を動かす。判定は画面の文言でなく、`action -- eval` で読むページの状態、ソケットの有無、stty、`script` で記録したエスケープ列で行う。

## Launch

ビルドだけが要る。サーバーは無く、確かめるたびに自分で割ったペインで起動して、終わったら閉じる。

```bash
bun install && bun run build
# 初回だけ: 検証用の Chrome を gitignore 済みの .state/puppeteer へ取得する（約97MB）
PUPPETEER_CACHE_DIR=$PWD/.state/puppeteer node dist/main.js --dump-frame /tmp/tb.png example.com
```

使えるようになった合図は、`node dist/main.js action -- info` が URL とタイトルを返すこと。journey.sh はこれを最大30秒待つ。

## Doctor

```bash
.claude/skills/verify-terminal-browser/scripts/doctor.sh
```

Specter の中か、AppleScript が通るか、dist が src より新しいか、`.state/puppeteer` に Chrome があるか、必要なコマンドがあるかを読むだけで答える。NG が1つでもあれば終了コード 1。何かおかしいときは最初にこれを走らせる。

## Drive

通しの確認（26項目、所要約1分）:

```bash
.claude/skills/verify-terminal-browser/scripts/journey.sh
```

自分のペインの下に割ったペインで、`fixtures/probe.html` を開いて操作する。probe.html は操作の結果を `window.tb`（clicks、lastClick、wheel、keys）に残すので、`action -- eval 'JSON.stringify(window.tb)'` で判定できる。項目と判定の中身は `features/` にある。

初回の取得（新しい利用者と同じ経路、約100MB を取得する）:

```bash
.claude/skills/verify-terminal-browser/scripts/first-run.sh
```

`npm pack` した tgz を、空の `npm_config_cache` と `PUPPETEER_CACHE_DIR` で `npx --package=<tgz> terminal-browser --dump-frame` する。npx が registry の 0.1.0 でなく手元の tgz を動かしたことを、`_npx` の中の `dist/chrome.js` で確かめる。

一つずつ手で動かすときは pane.ts を使う（ペインは id で指定し、前面を奪う命令は持たない）:

```bash
S=.claude/skills/verify-terminal-browser/scripts/pane.ts
P=$(bun $S split "$(bun $S self)" down "/bin/zsh -l" | cut -f1)   # 下に割る
bun $S text $P "PUPPETEER_CACHE_DIR=$PWD/.state/puppeteer node dist/main.js open example.com"; bun $S key $P enter
bun $S click $P 80 64        # ペイン内の point 座標。Retina では 1pt = 1 CSS px
bun $S key $P l control      # Ctrl+L
bun $S scroll $P 150 200 -3  # 下へ3目盛り
bun $S shot $P out.png       # ペインのある窓を撮る
bun $S close $P
```

## Evidence

- 置き場は本体の checkout の `artifacts/`（gitignore 済み）。journey.sh は `artifacts/verify-<日時>/`、first-run.sh は `artifacts/first-run-<日時>/` に書く。
- `results.tsv` に項目ごとの PASS/FAIL と観測値が残る。ほかに `stty-before.txt` と `stty-after.txt`、終了時のエスケープ列を含む `exit.typescript`、端末へ送った最後のページ画像 `last-page-frame.png`、`snapshot.txt`、`tmux-stderr.txt` と `tmux-force-stderr.txt`、`dump-*.log` と png。
- 描いた画像の大きさは `bun scripts/frames.ts <typescript> [out.png]` で読める。ページの画像の幅が `innerWidth × devicePixelRatio` と合わなければ、ペインの左上に縮んで出ている。
- 画面の撮影（`01-open.png` など）は、Specter の窓が今の Space にあるときだけ撮れる。撮れなかったときは `notes.txt` にそう書き、判定には使わない。
- 判定は利用者と同じ経路で行う。キーとマウスは Specter の AppleScript から端末へ送り、ページの中を直接いじらない。`action` を使うのは結果を読むときと、action 自体を確かめる項目だけ。

## Cleanup

journey.sh は最後に、自分が割ったペインだけを閉じ、`tmux -L tbverify` のサーバーを止め、`artifacts/verify-*/state`（ソケットの置き場）を消す。証拠のファイルは消さない。途中で止まったときは `notes.txt` の `test pane:` の id を `bun pane.ts close <id>` で閉じる。プロセスを名前で kill しない。first-run.sh は自分の一時ディレクトリ（取得した Chrome と npm のキャッシュ）を消す。

## Gotchas

- Specter の窓内のキーボードのフォーカスは、割った新しいペインへ移る。前面のアプリは変わらない（journey.sh の最初の項目で確かめる）。人がそのとき Specter を使っていると入力先が変わるので、人の作業中に走らせない。
- `script` で包んだ TUI には SIGWINCH が届かず、リサイズが起きない。リサイズの確認は包まずに走らせ、終了時の列だけを `script` で記録する。
- ペインの差分を取ると、同じ窓で同時に起動した別のエージェントのペインも拾う。node が動いているペインだけを自分のものとみなす。
- `~/.cache/puppeteer` は使わない（本人の環境で壊れた取得物が残っている）。`PUPPETEER_CACHE_DIR` を必ず指定する。
- PATH の `terminal-browser`（`~/.local/bin`）は zenbu-labs の本家で別物。常に `node dist/main.js` を使う。
- 届かない URL の確かめは `nonexistent.invalid` で行う（`.invalid` は名前解決に必ず失敗する予約語）。
- dpr の期待値は `system_profiler SPDisplaysDataType` に Retina があれば 2、無ければ 1。
- 狭く起動してから広げたときのフレームの大きさは `test/dump.test.ts` が確かめる（journey.sh のリサイズは縮めて戻すだけで、`script` で包まないのでフレームを読めない）。
