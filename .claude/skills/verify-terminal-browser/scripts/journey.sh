#!/bin/zsh
# terminal-browser を Specter の実端末で最初から最後まで動かし、状態とデータで判定する。
#   使い方: .claude/skills/verify-terminal-browser/scripts/journey.sh
#   前提: Specter のペインの中で走らせる。dist がビルド済み。.state/puppeteer に Chrome がある（doctor.sh で確かめる）。
#   証拠: <本体の checkout>/artifacts/verify-<日時>/（results.tsv、*.typescript、stty、png、log）
#   終了コード: 全部 PASS なら 0、1件でも FAIL なら 1
set -u
SKILL=${0:A:h:h}
REPO=$(git -C "$SKILL" rev-parse --show-toplevel)
MAIN=$(git -C "$REPO" worktree list --porcelain | awk 'NR==1{print $2}')   # 証拠は本体の checkout に置く
OUT=$MAIN/artifacts/verify-$(date +%Y%m%d-%H%M%S)
mkdir -p "$OUT/state"
PANE_TS=$SKILL/scripts/pane.ts
FIXTURE=file://$SKILL/fixtures/probe.html
export TERMINAL_BROWSER_STATE_DIR=$OUT/state        # この実行のインスタンスだけを見る
export PUPPETEER_CACHE_DIR=${PUPPETEER_CACHE_DIR:-$MAIN/.state/puppeteer}
cd "$REPO"

pane() { bun "$PANE_TS" "$@"; }
act() { node dist/main.js action -- "$@" 2>&1; }
ok=0; ng=0
check() { # check <名前> <PASS 条件の終了コード 0/1> <観測値>
  if [[ $2 == 0 ]]; then print -r -- "PASS	$1	$3" >> "$OUT/results.tsv"; ok=$((ok+1)); else print -r -- "FAIL	$1	$3" >> "$OUT/results.tsv"; ng=$((ng+1)); fi
  print -r -- "$(tail -1 "$OUT/results.tsv")"
}
waitfor() { # waitfor <秒> <コマンド…>  成功するまで待つ
  local n=$(( $1 * 4 )); shift
  for _ in $(seq 1 $n); do "$@" >/dev/null 2>&1 && return 0; sleep 0.25; done; return 1
}
ids() { osascript -e 'tell application id "jp.fybe.specter" to get id of every terminal' | tr ',' '\n' | tr -d ' ' | sort; }
node_pane() { # ids の差分のうち、node が動いているペイン（他のエージェントのペインを拾わない）
  comm -13 "$1" <(ids) | while read id; do
    t=$(osascript -e "tell application id \"jp.fybe.specter\" to get tty of (first terminal whose id is \"$id\")")
    ps -t ${t#/dev/} -o comm= | grep -q node && print $id
  done
}
shot() { pane shot "$1" "$OUT/$2.png" >/dev/null 2>&1 || print "screenshot skipped ($2): Specter の窓が今の Space に無い" >> "$OUT/notes.txt"; }

SELF=$(pane self)
FRONT0=$(lsappinfo front)
PANE=$(pane split "$SELF" down "/bin/zsh -l" | cut -f1)
print "test pane: $PANE" > "$OUT/notes.txt"
sleep 1
check "split does not change the front app" $([[ $(lsappinfo front) == $FRONT0 ]]; print $?) "$FRONT0"
PTTY=$(osascript -e "tell application id \"jp.fybe.specter\" to get tty of (first terminal whose id is \"$PANE\")")
stty -a -f "$PTTY" > "$OUT/stty-before.txt"

# --- 1. 起動と描画（script で包まない: 包むと SIGWINCH が届かずリサイズを確かめられない） ---
pane text "$PANE" "export TERMINAL_BROWSER_STATE_DIR=$OUT/state PUPPETEER_CACHE_DIR=$PUPPETEER_CACHE_DIR; cd $REPO; node dist/main.js open $FIXTURE"
pane key "$PANE" enter
waitfor 30 node dist/main.js action -- info
check "open serves the action socket" $?  "$(act info)"
sleep 1
shot "$PANE" 01-open
DPR=$(act eval 'devicePixelRatio')
WANT=1; system_profiler SPDisplaysDataType 2>/dev/null | grep -q Retina && WANT=2
check "HiDPI: devicePixelRatio matches the display" $([[ $DPR == $WANT ]]; print $?) "dpr=$DPR want=$WANT"

# --- 2. マウス（SGR-Pixels で 1pt ずつ動く）、キー、ホイール ---
pane click "$PANE" 80 64; sleep 0.4; C1=$(act eval 'JSON.stringify(tb.lastClick)')
pane click "$PANE" 81 65; sleep 0.4; C2=$(act eval 'JSON.stringify(tb.lastClick)')
X1=$(print -r -- $C1 | tr -dc '0-9,' | cut -d, -f1); X2=$(print -r -- $C2 | tr -dc '0-9,' | cut -d, -f1)
check "mouse: 1pt move = 1 CSS px (pixel precise)" $([[ -n $X1 && $((X2-X1)) == 1 ]]; print $?) "$C1 -> $C2"
# 入力欄の位置は、最初のクリックの点とページ座標のずれから求める（ペインの幅やフォントに依らない）
Y1=$(print -r -- $C1 | tr -dc '0-9,' | cut -d, -f2)
FR=$(act eval 'JSON.stringify((r=>[Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)])(document.getElementById("field").getBoundingClientRect()))' | tr -dc '0-9,')
pane click "$PANE" $(( ${FR%,*} + 80 - X1 )) $(( ${FR#*,} + 64 - Y1 )); sleep 0.3
pane text "$PANE" "héllo 日本"; pane key "$PANE" a; sleep 0.6
K=$(act eval 'tb.keys')
check "keyboard: text reaches the focused input" $([[ $K == *"héllo 日本a"* ]]; print $?) "$K"
pane scroll "$PANE" 150 200 -3; sleep 0.8
SY=$(act eval 'scrollY')
check "wheel scrolls the page" $([[ ${SY//\"/} -gt 0 ]]; print $?) "scrollY=$SY"

# --- 3. リサイズ ---
W0=$(act eval 'innerWidth')
R=$(pane split "$PANE" right "/bin/cat" | cut -f1); sleep 1.5
W1=$(act eval 'innerWidth'); pane close "$R"; sleep 1.5
W2=$(act eval 'innerWidth')
check "resize follows the pane width" $([[ $W1 -lt $W0 && $W2 == $W0 ]]; print $?) "$W0 -> $W1 -> $W2"

# --- 4. URL バー、タブ、届かない URL ---
pane key "$PANE" l control; sleep 0.4; pane text "$PANE" "${FIXTURE}?second"; pane key "$PANE" enter; sleep 1.5
U=$(act info)
check "URL bar (Ctrl+L) navigates" $([[ $U == *"probe.html?second"* ]]; print $?) "$U"
pane key "$PANE" t control; sleep 1.5; N2=$(act tab list | wc -l | tr -d ' ')
pane key "$PANE" w control; sleep 1.5; N1=$(act tab list | wc -l | tr -d ' ')
check "tabs: Ctrl+T adds, Ctrl+W closes" $([[ $N2 == 2 && $N1 == 1 ]]; print $?) "tabs $N2 -> $N1"
pane key "$PANE" l control; sleep 0.4; pane text "$PANE" "nonexistent.invalid"; pane key "$PANE" enter; sleep 3
E=$(act eval '!!document.querySelector("[data-tb-error]") + "|" + document.body.innerText.slice(0,200)')
check "unreachable url shows the error page" $([[ $E == *true*ERR_NAME_NOT_RESOLVED* ]]; print $?) "${E:0:120}"
shot "$PANE" 02-error-page

# --- 5. action の往復（snapshot -> fill -> click @ref） ---
act open "$FIXTURE" >/dev/null; sleep 1
SNAP=$(act snapshot); print -r -- "$SNAP" > "$OUT/snapshot.txt"
REF=$(print -r -- "$SNAP" | grep 'button "click me"' | grep -o 'ref=e[0-9]*' | cut -d= -f2)
act fill '#field' 'filled by agent' >/dev/null; act click "@$REF" >/dev/null; sleep 0.4
AV=$(act eval 'JSON.stringify([document.getElementById("field").value, tb.clicks])')
check "action snapshot/fill/click round trip" $([[ $AV == *"filled by agent"*1* ]]; print $?) "ref=$REF $AV"

# --- 6. 終了と端末の復元 ---
pane key "$PANE" q control
waitfor 10 test -z "$(ls $OUT/state/instances 2>/dev/null)"
check "Ctrl+Q quits and removes the socket" $? "$(ls $OUT/state/instances 2>/dev/null | wc -l | tr -d ' ') sockets left"
sleep 0.5; stty -a -f "$PTTY" > "$OUT/stty-after.txt"
check "terminal modes restored (stty)" $(diff -q <(sed 1d "$OUT/stty-before.txt") <(sed 1d "$OUT/stty-after.txt") >/dev/null; print $?) "stty diff"
# 終了時の列は script で記録して確かめる（Ctrl+C で終える）
pane text "$PANE" "clear; script -q $OUT/exit.typescript node dist/main.js open $FIXTURE"; pane key "$PANE" enter
waitfor 30 node dist/main.js action -- info; sleep 1
IW=$(act eval 'innerWidth'); DPR2=$(act eval 'devicePixelRatio')
pane key "$PANE" c control; sleep 2
LASTF=$(bun "$SKILL/scripts/frames.ts" "$OUT/exit.typescript" "$OUT/last-page-frame.png" | grep -E '^id=[12] ' | tail -1)
FW=$(print -r -- $LASTF | sed -E 's/.* ([0-9]+)x.*/\1/')
check "page frames are drawn in physical pixels (innerWidth x dpr)" $([[ -n $FW && $(( FW - IW * DPR2 )) -ge -1 && $(( FW - IW * DPR2 )) -le 1 ]]; print $?) "$LASTF innerWidth=$IW dpr=$DPR2"
TAIL=$(tail -c 40 "$OUT/exit.typescript" | cat -v)
check "Ctrl+C leaves alt screen and turns mouse/pixel modes off" $([[ $TAIL == *'[?1016l^[[?1006l^[[?1003l^[[?25h^[[?1049l'* ]]; print $?) "$TAIL"
check "SGR-Pixels was enabled (Specter answered DECRQM 1016)" $(grep -q $'\e\\[?1016h' "$OUT/exit.typescript"; print $?) "?1016h in typescript"

# --- 7. --split right（Specter の AppleScript） ---
ids > "$OUT/ids-before.txt"
pane text "$PANE" "clear; node dist/main.js --split right $FIXTURE"; pane key "$PANE" enter
waitfor 30 node dist/main.js action -- info
SP=$(node_pane "$OUT/ids-before.txt")
check "--split right opens a new pane with the page" $([[ -n $SP ]]; print $?) "pane=$SP $(act info)"
shot "$PANE" 03-split
[[ -n $SP ]] && pane key "$SP" q control; sleep 2.5
check "the split pane closes after Ctrl+Q" $([[ -n $SP && $(pane exists $SP) == no ]]; print $?) "exists=$( [[ -n $SP ]] && pane exists $SP)"

# --- 8. 描けない環境とエラーの文 ---
pane text "$PANE" "clear; tmux -L tbverify -f /dev/null new-session \"node dist/main.js open $FIXTURE 2> $OUT/tmux-stderr.txt; echo exit=\\\$? >> $OUT/tmux-stderr.txt\""; pane key "$PANE" enter
waitfor 15 grep -q exit= "$OUT/tmux-stderr.txt"
check "inside tmux: one-line explanation, exit 1" $(grep -q 'inside tmux' "$OUT/tmux-stderr.txt" && grep -q 'exit=1' "$OUT/tmux-stderr.txt"; print $?) "$(head -1 $OUT/tmux-stderr.txt)"
check "refusal tells how to skip it (TERMINAL_BROWSER_FORCE=1)" $(grep -q 'TERMINAL_BROWSER_FORCE=1' "$OUT/tmux-stderr.txt"; print $?) "$(sed -n 2p $OUT/tmux-stderr.txt)"
# TERMINAL_BROWSER_FORCE=1 なら断らずに Chrome まで進む（tmux が画像を捨てるので画面は空のまま。描画は確かめない）
pane text "$PANE" "clear; tmux -L tbverify -f /dev/null new-session \"TERMINAL_BROWSER_FORCE=1 node dist/main.js open $FIXTURE 2> $OUT/tmux-force-stderr.txt; echo exit=\\\$? >> $OUT/tmux-force-stderr.txt\""; pane key "$PANE" enter
waitfor 30 node dist/main.js action -- info
check "inside tmux with TERMINAL_BROWSER_FORCE=1: starts and serves the action socket" $? "$(act info | head -1)"
tmux -L tbverify send-keys C-q
waitfor 15 grep -q exit= "$OUT/tmux-force-stderr.txt"
check "forced run in tmux quits with Ctrl+Q, exit 0" $(grep -q 'exit=0' "$OUT/tmux-force-stderr.txt"; print $?) "$(tail -1 $OUT/tmux-force-stderr.txt)"
NT=$(node dist/main.js open "$FIXTURE" < /dev/null 2>&1 | cat); NTC=$?
check "no TTY: clear message" $([[ $NT == *"needs a TTY"* ]]; print $?) "$NT"
node dist/main.js --dump-frame "$OUT/bad.png" nonexistent.invalid > "$OUT/dump-bad.log" 2>&1; DC=$?
check "--dump-frame on an unreachable url exits 1 with the error" $([[ $DC == 1 ]] && grep -q ERR_NAME_NOT_RESOLVED "$OUT/dump-bad.log"; print $?) "exit=$DC"
node dist/main.js --dump-frame "$OUT/dump-ok.png" "$FIXTURE" > "$OUT/dump-ok.log" 2>&1
check "--dump-frame writes a painted frame" $? "$(cat $OUT/dump-ok.log)"
node dist/main.js --dump-frame > "$OUT/usage.log" 2>&1; UC=$?
check "missing arguments print usage, exit 2" $([[ $UC == 2 ]] && grep -q 'usage:' "$OUT/usage.log"; print $?) "$(cat $OUT/usage.log)"

# --- 片付け: 作ったペインだけを閉じる。証拠は残す ---
pane close "$PANE"
tmux -L tbverify kill-server 2>/dev/null
rm -rf "$OUT/state"
print "\n$ok PASS / $ng FAIL  evidence: $OUT"
[[ $ng == 0 ]]
