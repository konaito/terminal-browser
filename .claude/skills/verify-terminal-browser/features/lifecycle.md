# Lifecycle (終了、分割、描けない環境)

終了すると端末が元に戻る。`--split` で Specter と Ghostty のペインを割って開く。描けない環境では空の画面にせず1行で理由を出す。

## Sub-features

- `life-quit` Ctrl+Q と Ctrl+C で終わり、stty、alt screen、マウス（1003、1006、1016）が戻り、ソケットと Chrome が消える。
- `life-split` `--split right` で右にペインが開き、Ctrl+Q でそのペインが閉じる。起動に失敗したら理由を出して Enter まで待つ。
- `life-tmux` tmux の中では kitty graphics が捨てられるので、Chrome を起動する前に1行で止まる（exit 1）。
- `life-errors` TTY なし、`--dump-frame` の失敗、引数不足の文と終了コード。

## How to get to it (user POV)

- Ctrl+Q、Ctrl+C、`terminal-browser open <url> --split right`、tmux の中での起動、パイプやリダイレクトでの起動。

## Driving it with journey.sh

Preconditions:

- 自分で割ったペインの stty を起動前に記録している。

- **終了。** `pane key <P> q control`。instances が空になり、stty が起動前と一致する。
- **終了時の列。** `script -q exit.typescript node dist/main.js open ...` を Ctrl+C で終える。末尾が `[?1016l [?1006l [?1003l [?25h [?1049l`。
- **分割。** `node dist/main.js --split right <fixture>`。node が動く新しいペインが1つでき、`act info` が fixture を返す。そのペインで Ctrl+Q を押すとペインが消える。
- **tmux。** `tmux -L tbverify -f /dev/null new-session "node dist/main.js open ..."`。stderr が `cannot draw inside tmux`、exit 1。
- **エラー。** `open ... < /dev/null` が `needs a TTY`。`--dump-frame x.png nonexistent.invalid` が exit 1 と `ERR_NAME_NOT_RESOLVED`。`--dump-frame` だけなら usage を出して exit 2。

## Gotchas

- AppleScript の surface configuration の `command` で起動すると、終了後も「Process exited」でペインが残る。--split は `initial input` で `<cmd>; exit` を打つ。
- 起動に失敗したペインは Enter を押すまで残る（理由を読ませるため）。
