const ESC = "\x1b";
const CHUNK = 4096;

export interface FrameOptions {
  imageId: number;
}

/**
 * PNGバッファをkitty graphics protocolの転送+表示シーケンスに変換する。
 * f=100 (PNG), a=T (transmit+display), q=2 (端末からの応答抑止)。
 * base64ペイロードは4096文字ごとに分割し、継続チャンクはm=キーのみ持つ。
 */
export function encodePngFrame(png: Buffer, opts: FrameOptions): string {
  const b64 = png.toString("base64");
  const parts: string[] = [];
  for (let i = 0; i < b64.length; i += CHUNK) {
    const payload = b64.slice(i, i + CHUNK);
    const last = i + CHUNK >= b64.length;
    const keys =
      i === 0
        ? `a=T,f=100,i=${opts.imageId},q=2,m=${last ? 0 : 1}`
        : `m=${last ? 0 : 1}`;
    parts.push(`${ESC}_G${keys};${payload}${ESC}\\`);
  }
  return parts.join("");
}

export function deleteAllImages(): string {
  return `${ESC}_Ga=d,d=A,q=2${ESC}\\`;
}

/** 指定IDの画像をデータごと削除する（d=I）。 */
export function deleteImage(id: number): string {
  return `${ESC}_Ga=d,d=I,i=${id},q=2${ESC}\\`;
}
