# terminal-browser verification map

terminal-browser の利用者から見える振る舞いを確かめるための地図。台本を動かす前にこの索引を読み、当たる機能のファイルを手順として使う。

## Baseline preconditions

- Specter のペインの中で走らせる。`scripts/doctor.sh` がすべて OK を返す。
- `bun run build` 済みで、`.state/puppeteer` に Chrome Headless Shell がある。
- `TERMINAL_BROWSER_STATE_DIR` を実行ごとの一時ディレクトリにして、ほかのインスタンスに `action` を送らない。
- 自分で割ったペイン以外を操作しない。

## Features

| ID | ファイル | 台本 |
|---|---|---|
| first-run | [first-run.md](first-run.md) | scripts/first-run.sh |
| browse | [browse.md](browse.md) | scripts/journey.sh 1〜3 |
| navigation | [navigation.md](navigation.md) | scripts/journey.sh 4 |
| agent-actions | [agent-actions.md](agent-actions.md) | scripts/journey.sh 5 |
| lifecycle | [lifecycle.md](lifecycle.md) | scripts/journey.sh 6〜8 |

## Proof and skip reporting

- 操作と、その結果の状態を一緒に残す（results.tsv の観測値）。
- 撮影できなかった項目は notes.txt に書き、撮影で確かめたとは言わない。
- 確かめられなかった入口は、試したコマンドと満たせなかった前提を書いて報告する。
