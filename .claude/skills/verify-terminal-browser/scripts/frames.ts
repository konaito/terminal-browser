#!/usr/bin/env bun
// script で記録した端末出力から、kitty graphics で描いた画像の id と PNG の幅x高さを出す。
//   bun frames.ts <typescript> [out.png]   → 行ごとに "id=<n> <w>x<h>"（最後に描いたものが最後の行）
//   out.png を渡すと、最後に描いたページの画像（id 1 か 2）をそのまま書き出す
import fs from "node:fs";
const data = fs.readFileSync(process.argv[2], "binary");
const re = /\x1b_Ga=T,f=100,i=(\d+)[^;]*;([^\x1b]*)\x1b\\((?:\x1b_Gm=[01];[^\x1b]*\x1b\\)*)/g;
let m: RegExpExecArray | null;
let lastPage: Buffer | null = null;
while ((m = re.exec(data))) {
  const cont = [...m[3].matchAll(/\x1b_Gm=[01];([^\x1b]*)\x1b\\/g)].map((x) => x[1]).join("");
  const png = Buffer.from(m[2] + cont, "base64");
  console.log(`id=${m[1]} ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
  if (m[1] === "1" || m[1] === "2") lastPage = png;
}
if (process.argv[3] && lastPage) fs.writeFileSync(process.argv[3], lastPage);
