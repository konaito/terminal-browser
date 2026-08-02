const ENTER = "\x1b[?1049h\x1b[?25l\x1b[?1003h\x1b[?1006h\x1b[2J";
const LEAVE = "\x1b[?1006l\x1b[?1003l\x1b[?25h\x1b[?1049l";

/** TTYのraw mode・マウスモード・代替スクリーンの薄いアダプタ。 */
export class Term {
  private restored = false;

  enter(): void {
    process.stdin.setRawMode?.(true);
    process.stdin.resume();
    process.stdout.write(ENTER);
    const cleanup = () => this.restore();
    process.on("exit", cleanup);
    process.on("SIGINT", () => {
      this.restore();
      process.exit(0);
    });
    process.on("SIGTERM", () => {
      this.restore();
      process.exit(0);
    });
  }

  restore(): void {
    if (this.restored) return;
    this.restored = true;
    process.stdout.write(LEAVE);
    process.stdin.setRawMode?.(false);
    process.stdin.pause();
  }

  write(data: string): void {
    process.stdout.write(data);
  }

  /** CSI 14 t でピクセルサイズを問い合わせる（応答はstdin側でpixelSizeイベントとして届く）。 */
  queryPixelSize(): void {
    process.stdout.write("\x1b[14t");
  }

  cells(): { cols: number; rows: number } {
    return {
      cols: process.stdout.columns ?? 80,
      rows: process.stdout.rows ?? 24,
    };
  }
}
