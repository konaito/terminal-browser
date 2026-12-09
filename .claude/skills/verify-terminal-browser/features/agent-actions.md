# Agent actions (action CLI)

同じ端末で動くエージェントが、unix ソケット越しに snapshot、click、fill、eval、tab を送れる。

## Sub-features

- `act-snapshot` ref 付きの要素の一覧を返す。
- `act-fill-click` `fill <sel> <text>` と `click @ref` がページに効く。
- `act-dead-socket` 落ちたインスタンスのソケットが残っていても、生きているインスタンスへ送る。

## How to get to it (user POV)

- `terminal-browser action -- <command>`、`terminal-browser ls`

## Driving it with journey.sh

Preconditions:

- TUI が probe.html を開いている。`TERMINAL_BROWSER_STATE_DIR` が実行ごとのディレクトリ。

- **往復。** `act snapshot` から `button "click me"` の ref を取り、`act fill '#field' 'filled by agent'`、`act click @<ref>`。`act eval` で入力欄の値が `filled by agent`、`tb.clicks` が 1。
- **死んだソケット。** `test/client.test.ts` が確かめる。手で見るときは、生きているインスタンスより新しいソケットのファイルを instances に作って `action -- info` を打ち、生きている方の URL が返ってファイルが消えること。

## Gotchas

- `TERMINAL_BROWSER_SOCKET` で明示したソケットは消さない。
