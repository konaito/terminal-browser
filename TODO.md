# TODO — @konaito/terminal-browser

方針: **TDD**。全モジュール「失敗するテストを先に書く → 落ちるのを見る → 最小実装 → 通るのを見る」で進める。
副作用（TTY書き込み / CDP呼び出し）は境界の薄いアダプタに隔離し、コアは「入力イベント → 効果(コマンド)のデータ」を返す純粋関数として設計してテスト可能にする。

## Phase 0: スキャフォールド（テスト対象外の設定ファイル）
- [x] package.json（bun / bun test / tsc build / bin設定）
- [x] tsconfig.json
- [x] LICENSE (MIT)

## Phase 1: 純粋ロジック（ユニットテスト）
- [x] `src/url.ts` — URL正規化
  - `example.com` → `https://example.com`
  - `localhost:3000` → `http://localhost:3000`
  - `./index.html` / `/tmp/a.html` → `file://...`
  - すでにスキーム付きはそのまま
- [x] `src/kitty.ts` — kitty graphics protocolエンコーダ
  - PNGバッファ → `ESC _G ... ESC \` チャンク列（base64 4096字区切り、m=1/m=0）
  - 先頭チャンクに `a=T,f=100,q=2` とサイズ等のキー
  - 全画像削除シーケンス
- [x] `src/ansi.ts` — stdinバイト列のインクリメンタルパーサ
  - SGRマウス: `CSI < b;x;y M/m` → press/release/move/wheel イベント
  - 特殊キー: 矢印 / Enter / BS / Tab / Esc / Ctrl+文字
  - 通常文字（UTF-8マルチバイト含む）
  - 端末レスポンス: `CSI 4;h;w t`（ピクセルサイズ報告）
  - 分割チャンク到着（エスケープ列が途中で切れる）の継続処理
- [x] `src/coords.ts` — 座標変換
  - セル(col,row) → コンテンツ領域ピクセル(x,y)（ステータスバー1行分のオフセット）
  - コンテンツ領域のピクセルサイズ算出
- [x] `src/keys.ts` — キーイベント → CDP `Input.dispatchKeyEvent` パラメータ
  - 文字キー → keyDown+text / keyUp
  - 特殊キー → windowsVirtualKeyCode付きrawKeyDown/keyUp
- [x] ~~`src/statusbar.ts`~~ → `src/chromeui.ts` に置換（chrome UIはChromiumでピクセル描画）
  - URL表示 + キーヒント、幅に収まる切り詰め、反転表示
  - URL入力モードのカーソル表示

## Phase 2: セッション状態機械（ユニットテスト、効果はデータで検証）
- [x] `src/session.ts` — 入力イベント → `Command[]`（`{type:'cdp',...}` / `{type:'write',...}` / `{type:'quit'}`）
  - browseモード: マウス→CDP転送、文字→キー転送
  - Ctrl+Q → quit
  - Ctrl+L → URL入力モード遷移（入力/Enter確定/Escキャンセル）
  - Ctrl+R → リロード
  - 画面フレーム受信 → kittyシーケンスwrite
  - リサイズ → viewport再設定コマンド

## Phase 3: 境界アダプタ（薄く保つ）
- [x] `src/browser.ts` — puppeteer起動 / screencast購読 / CDPコマンド実行
- [x] `src/term.ts` — raw mode / マウスモードon-off / ピクセルサイズ問い合わせ / 復元
- [x] `src/main.ts` — CLI引数パース（open <url> / --version / --help）と配線

## Phase 4: 統合検証
- [x] `--dump-frame <out.png> <url>`: TTYなしでscreencast1フレーム保存する検証モード（puppeteer疎通のスモークテスト）
- [x] `bun test` 全緑 + `bun run build` 成功 + `node dist/main.js --version`
- [x] TUIパイプライン自動統合テスト（ストリーム注入: 起動シーケンス/PNGフレーム/クリック転送/Ctrl+Q復元）
- [x] チラつき対策（フレームID交互切替+旧フレーム後置削除、同一フレームskip、screencastサイズ制限）
- [ ] 実端末での目視確認（konaito担当）: kitty/ghosttyで描画を見る（自動検証済みなので最終確認のみ）

## 後回し（本家パリティの残り）
- [x] `ls` / `action` サブコマンド（agent-browser互換CLI）— snapshot/click/fill/type/eval/read/open/info、unixソケットIPC、--headlessサーブモード
- [x] タブ複数（action `tab new/list/<n>/close` + TUI Ctrl+T/Ctrl+N + ステータスバー表示）
- [x] 分割ペイン（tmux委譲: `--split right|left|down|up`）
- [ ] スムーズスクロール
- [ ] npm publish（`npm publish --access public`、konaitoの確認後）
