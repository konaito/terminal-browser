#!/bin/zsh
# 読むだけの確認。journey.sh を走らせる価値がある状態かを答える。何も起動しない。
set -u
SKILL=${0:A:h:h}; REPO=$(git -C "$SKILL" rev-parse --show-toplevel)
MAIN=$(git -C "$REPO" worktree list --porcelain | awk 'NR==1{print $2}')
CACHE=${PUPPETEER_CACHE_DIR:-$MAIN/.state/puppeteer}
fail=0
say() { print -r -- "$1	$2"; [[ $1 == NG ]] && fail=1; return 0; }
[[ ${__CFBundleIdentifier:-} == jp.fybe.specter* || ${GHOSTTY_BIN_DIR:-} == *Specter.app* ]] && say OK "Specter の中で動いている" || say NG "Specter の外。journey.sh は Specter のペインで走らせる"
osascript -e 'tell application id "jp.fybe.specter" to count terminals' >/dev/null 2>&1 && say OK "AppleScript で Specter を操作できる" || say NG "Specter の AppleScript が通らない（オートメーションの許可を確かめる）"
[[ -f $REPO/dist/main.js ]] && say OK "dist/main.js がある" || say NG "dist が無い: bun run build"
newer=$(find "$REPO/src" -name '*.ts' -newer "$REPO/dist/main.js" | head -1)
[[ -z $newer ]] && say OK "dist は src より新しい" || say NG "src が dist より新しい（$newer）: bun run build"
exe=$(PUPPETEER_CACHE_DIR=$CACHE node -e 'import("puppeteer").then(m=>console.log(m.default.executablePath({headless:"shell"})))' 2>/dev/null)
[[ -x $exe ]] && say OK "Chrome Headless Shell: $exe" || say NG "Chrome が無い（$CACHE）: PUPPETEER_CACHE_DIR=$CACHE node dist/main.js --dump-frame /tmp/x.png example.com で取得する"
for c in bun node tmux script swift screencapture; do command -v $c >/dev/null && say OK "$c" || say NG "$c が PATH に無い"; done
print "front app: $(lsappinfo info -only name "$(lsappinfo front)" | head -1)"
exit $fail
