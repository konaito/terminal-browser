# Browse (描画と入力)

ページが端末にピクセルで描かれ、マウス、キー、ホイール、リサイズがページに届く。

## Sub-features

- `browse-render` kitty graphics で描く。Retina では devicePixelRatio 2 で描く。
- `browse-mouse` SGR-Pixels に対応する端末では、1pt の移動が 1 CSS px のずれになる。
- `browse-keys` 文字（アクセント付き、日本語を含む）がフォーカスのある入力欄に入る。
- `browse-wheel` ホイールでページが縦に動く。
- `browse-resize` ペインの幅が変わると viewport も変わる。

## How to get to it (user POV)

- `terminal-browser open <url>` を Specter、Ghostty、kitty、WezTerm で打つ。

## Driving it with journey.sh

Preconditions:

- `fixtures/probe.html` を開いている（`window.tb` が操作を記録する）。

- **描画。** `act eval devicePixelRatio` が `2`（Retina のとき）。
- **マウス。** `pane click <P> 80 64` と `81 65` の後の `tb.lastClick` の x が 1 だけ違う。
- **キー。** 入力欄（point 260,64）をクリックして `pane text <P> "héllo 日本"` と `pane key <P> a`。`tb.keys` が `héllo 日本a`。
- **ホイール。** `pane scroll <P> 150 200 -3` の後、`scrollY` が 0 より大きい。
- **リサイズ。** ペインの右に `/bin/cat` のペインを割ると `innerWidth` が減り、閉じると戻る。

## Gotchas

- 座標は point。Retina で SGR-Pixels のときは 1pt = 1 CSS px で、chrome（上2行）の高さ約34pt を足した位置がページの y=0 になる。
- `script` で包むとリサイズが届かない。
