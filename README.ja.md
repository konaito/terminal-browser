# @konaito/terminal-browser

ターミナルの中で動く本物のブラウザ。TypeScript製。

[zenbu-labs/terminal-browser](https://github.com/zenbu-labs/terminal-browser)（MIT）にインスパイアされたクリーンルーム再実装。rust engine + swift app + Electron の構成を、TypeScript + ヘッドレスChromium + 端末エスケープシーケンスだけで書き直したもの。

```
npx @konaito/terminal-browser open example.com
```

## 仕組み

1. **描画**: ヘッドレスChromiumをCDP `Page.startScreencast` でPNGフレームとして受け取り、[kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/) でターミナルに直接ピクセル描画する
2. **マウス**: SGRマウスレポート（`CSI ?1003h` + `?1006h`）でクリック・移動・ホイールを受け取り、CDP `Input.dispatchMouseEvent` に転送する。端末が SGR-Pixels（`?1016h`。Ghostty、kitty、WezTerm など）に対応していれば位置をピクセルで受け取るので、小さいリンクも外さない。対応していなければセルの中心を使う。Retina では2倍で描くので、文字はふつうの大きさで見える（`TERMINAL_BROWSER_SCALE=1` で1倍に戻せる）
3. **キーボード**: raw modeのstdinをパースして CDP `Input.dispatchKeyEvent` / `insertText` に転送する

Electronもrustもswiftも使わない。ターミナルが提供する機能だけで完結する。

## 動作要件

- kitty graphics protocol対応ターミナル（kitty / ghostty / WezTerm / VS Code 1.80+ など）。起動時に kitty graphics を表示できるかを端末に問い合わせ、表示できない端末（Terminal.app、tmux の中）では空の画面にせず、理由を1行で出し、飛ばし方を添えて止まる。通しの確認は Specter（Ghostty の派生）で行っていて、VS Code を含むほかの端末はまだ確かめていない
- kitty graphics を描ける端末なのに断られたときは、`TERMINAL_BROWSER_FORCE=1 terminal-browser open <url>` で判定を飛ばせる。毎回飛ばすなら、シェルの設定ファイルに `export TERMINAL_BROWSER_FORCE=1` を書く
- Node.js 18+

初回の起動で Chrome Headless Shell（約97MB）を puppeteer のキャッシュ（`~/.cache/puppeteer`、または `PUPPETEER_CACHE_DIR`）へ取得し、進み具合を表示する。npm 12 は依存の postinstall を既定で走らせないので、puppeteer の postinstall には頼らない。取得に失敗したときは、入っている Google Chrome を使う。`PUPPETEER_EXECUTABLE_PATH` で任意の Chrome を指定することもできる。

## 使い方

```bash
terminal-browser open <url>            # URLを開く（localhost:3000 やローカルhtmlパスもOK）
terminal-browser open <url> --split right   # 右に分割したペインで開く（macOS の Specter、Ghostty 1.4+）
terminal-browser ls                    # 起動中インスタンス一覧
terminal-browser action -- snapshot    # エージェント操作（click/fill/eval/read/tab...）
terminal-browser open <url> --headless # TUIなしでaction専用サーブ
terminal-browser --dump-frame out.png <url>  # 描画した1フレームを保存する（TTY不要）
```

届かない URL を開くと、ネットワークのエラー（`net::ERR_NAME_NOT_RESOLVED` など）を書いた「Can't reach this page」の画面を出す。`--dump-frame` はそのエラーで終了する。

描画はフレーム差し替え方式（新フレームを重ねてから旧フレームを削除）+ 変化のないフレームのskipでチラつきを抑えている。

### 画面構成

上部2行が**ピクセル描画のブラウザchrome**。chrome UI自体もHTML/CSSで作られていて、
ページ本体と同じくChromiumがレンダリングしたものをkitty graphicsで表示している。
だから角丸タブ・ホバー・フォーカスリングまで本物のブラウザの見た目で動く。

- タブバー: クリックで切替、×で閉じる（最後の1枚を閉じると終了）、＋で新規タブ
- ナビバー: ◀ ▶ ⟳ ボタン、URL欄はクリックして普通に文字編集できる（Enterで移動、Escで解除）
- クリックのヒットテストはchromeページ内のJSが処理するため、TS側に座標ロジックがない

### キーバインド

| キー | 動作 |
|---|---|
| `Ctrl+L` | URLバーにフォーカス（Enterで移動、Escでキャンセル） |
| `Ctrl+R` | リロード |
| `Ctrl+T` | 新規タブ（URLバーが開く） |
| `Ctrl+N` | 次のタブへ |
| `Ctrl+W` | タブを閉じる（最後の1枚なら終了） |
| `Ctrl+C` / `Ctrl+Q` | 終了 |
| マウス | ページ内はクリック・ホイール転送、chrome行はUI操作（ホバーも効く） |
| その他のキー | ページに転送（フォーム入力可） |

## 本家との違い

| | 本家 (zenbu-labs) | これ |
|---|---|---|
| レンダリング | Electron offscreen + rust engine | puppeteer + CDP screencast |
| 入力 | 端末 + swiftバックグラウンドアプリ | 端末エスケープシーケンスのみ |
| スムーズスクロール | あり（トラックパッド直読み） | ホイール単位 |
| タブ | あり | あり（Ctrl+T / Ctrl+N、`action tab`） |
| 分割ペイン | 自前実装 | `--split right` で Specter / Ghostty 1.4+ のペインを分割（AppleScript） |
| エージェント操作 | `action` CLI | `action` CLI（snapshot/click/fill/eval/read/tab） |
| 配布 | curlインストーラー（129MB） | npm（コードは約29KB、Chrome Headless Shell は初回DL） |

## 開発

```bash
bun install
bun test          # ユニットテストと統合テスト（180件）
bun run build     # tsc → dist/
bun src/main.ts open example.com   # 開発実行
```

Chrome の準備は要りません。最初の `bun test` で、`bunfig.toml` の preload の `test/setup.ts` が Chrome Headless Shell（約97MB）を取得します。取得には CLI と同じ `src/chrome.ts` の `resolveBrowser` を使います。試験用の Chrome は gitignore 済みの `.state/puppeteer` に置くので、`~/.cache/puppeteer` には書き込みません。`bun install` は puppeteer 自身の取得を走らせません（`package.json` の `"trustedDependencies": []`）。別のキャッシュを使うときは `PUPPETEER_CACHE_DIR` を指定します。手元の chrome-headless-shell を使うときは `PUPPETEER_EXECUTABLE_PATH` を指定します。

## License

MIT © konaito
