# @konaito/terminal-browser

ターミナルの中で動く本物のブラウザ。TypeScript製。

[zenbu-labs/terminal-browser](https://github.com/zenbu-labs/terminal-browser)（MIT）にインスパイアされたクリーンルーム再実装。rust engine + swift app + Electron の構成を、TypeScript + ヘッドレスChromium + 端末エスケープシーケンスだけで書き直したもの。

```
npx @konaito/terminal-browser open example.com
```

## 仕組み

1. **描画**: ヘッドレスChromiumをCDP `Page.startScreencast` でPNGフレームとして受け取り、[kitty graphics protocol](https://sw.kovidgoyal.net/kitty/graphics-protocol/) でターミナルに直接ピクセル描画する
2. **マウス**: SGRマウスレポート（`CSI ?1003h` + `?1006h`）でクリック・移動・ホイールを受け取り、セル座標→ピクセル座標に変換して CDP `Input.dispatchMouseEvent` に転送する
3. **キーボード**: raw modeのstdinをパースして CDP `Input.dispatchKeyEvent` / `insertText` に転送する

Electronもrustもswiftも使わない。ターミナルが提供する機能だけで完結する。

## 動作要件

- kitty graphics protocol対応ターミナル（kitty / ghostty / WezTerm / VS Code 1.80+ など）
- Node.js 18+（Chromiumはpuppeteerが自動ダウンロード）

## 使い方

```bash
terminal-browser open <url>            # URLを開く（localhost:3000 やローカルhtmlパスもOK）
terminal-browser open <url> --split right   # tmux内なら右ペインに分割で開く
terminal-browser ls                    # 起動中インスタンス一覧
terminal-browser action -- snapshot    # エージェント操作（click/fill/eval/read/tab...）
terminal-browser open <url> --headless # TUIなしでaction専用サーブ
```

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
| 分割ペイン | 自前実装 | tmux委譲（`--split right` はtmux内でのみ） |
| エージェント操作 | `action` CLI | `action` CLI（snapshot/click/fill/eval/read/tab） |
| 配布 | curlインストーラー（129MB） | npm（コードは数十KB、Chromiumは初回DL） |

## 開発

```bash
bun install
bun test          # ユニットテスト
bun run build     # tsc → dist/
bun src/main.ts open example.com   # 開発実行
```

## License

MIT © konaito
