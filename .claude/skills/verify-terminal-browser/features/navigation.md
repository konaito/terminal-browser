# Navigation (URL バー、タブ、届かない URL)

Ctrl+L で URL を打って移動し、Ctrl+T、Ctrl+W でタブを増減する。届かない URL では白紙のままにせず、理由を描く。

## Sub-features

- `nav-urlbar` Ctrl+L、URL を入力、Enter で移動する。
- `nav-tabs` Ctrl+T で新しいタブ、Ctrl+N で次のタブ、Ctrl+W で閉じる（最後の1枚なら終了）。
- `nav-error` 届かない URL は `data-tb-error` 付きの「Can't reach this page」とネットワークのエラーを描き、URL バーには打った URL を残す。続けて別の届かない URL を開いても描かれる。

## How to get to it (user POV)

- Ctrl+L、Ctrl+T、Ctrl+N、Ctrl+W、上部のタブバーとナビバーのクリック。

## Driving it with journey.sh

Preconditions:

- probe.html を開いている。

- **URL バー。** `pane key <P> l control`、`pane text <P> "<fixture>?second"`、`pane key <P> enter`。`act info` に `probe.html?second`。
- **タブ。** `pane key <P> t control` の後 `act tab list` が2行、`pane key <P> w control` の後1行。
- **届かない URL。** Ctrl+L で `nonexistent.invalid`。`act eval '!!document.querySelector("[data-tb-error]")'` が true で、本文に `ERR_NAME_NOT_RESOLVED`。

## Gotchas

- エラー画面は data: URL なので、`act info` の URL は `data:text/html...` になる。URL バーの表示とは別。
