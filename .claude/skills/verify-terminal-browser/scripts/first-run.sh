#!/bin/zsh
# 新しい利用者の初回と同じ経路: npm pack した tgz を、空の npm と puppeteer のキャッシュで npx する。
#   使い方: first-run.sh            --dump-frame だけ（TTY 不要、約100MB を取得する）
#   証拠: <本体>/artifacts/first-run-<日時>/（stdout、stderr、exit、out.png、npx が使った dist の一覧）
set -u
SKILL=${0:A:h:h}; REPO=$(git -C "$SKILL" rev-parse --show-toplevel)
MAIN=$(git -C "$REPO" worktree list --porcelain | awk 'NR==1{print $2}')
OUT=$MAIN/artifacts/first-run-$(date +%Y%m%d-%H%M%S); mkdir -p "$OUT"
T=$(mktemp -d /tmp/tb-first-run.XXXX); mkdir "$T/pc" "$T/nc"
cd "$REPO" && bun run build >/dev/null && TGZ=$(npm pack --pack-destination "$T" 2>/dev/null | tail -1) || exit 1
cd "$T"
PUPPETEER_CACHE_DIR=$T/pc npm_config_cache=$T/nc npx -y --package="$T/$TGZ" terminal-browser --dump-frame "$OUT/out.png" example.com > "$OUT/stdout" 2> "$OUT/stderr"
code=$?; print "exit=$code" > "$OUT/exit"
# npx が registry の版でなく、この tgz を動かしたこと（chrome.js は 0.1.0 の公開版に無い）
ls "$T"/nc/_npx/*/node_modules/@konaito/terminal-browser/dist > "$OUT/npx-dist.txt"
du -sh "$T"/pc/* > "$OUT/cache.txt"
print "exit=$code"; tail -3 "$OUT/stderr"; cat "$OUT/stdout"
grep -q '^chrome.js$' "$OUT/npx-dist.txt" && print "npx ran the local tgz" || { print "npx did NOT run the local tgz"; code=1; }
rm -rf "$T"   # 取得した Chrome と npm のキャッシュは消す。証拠は $OUT に残る
print "evidence: $OUT"
exit $code
