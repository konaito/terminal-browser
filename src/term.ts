export interface TermInput {
  isTTY?: boolean;
  setRawMode?(mode: boolean): unknown;
  resume(): void;
  pause(): void;
  on(event: "data", cb: (chunk: Buffer) => void): unknown;
  off(event: "data", cb: (chunk: Buffer) => void): unknown;
}

export interface TermOutput {
  isTTY?: boolean;
  columns?: number;
  rows?: number;
  write(data: string): unknown;
  on(event: "resize", cb: () => void): unknown;
}

const ENTER = "\x1b[?1049h\x1b[?25l\x1b[?1003h\x1b[?1006h\x1b[2J";
const LEAVE = "\x1b[?1016l\x1b[?1006l\x1b[?1003l\x1b[?25h\x1b[?1049l";

/** TTYのraw mode・マウスモード・代替スクリーンの薄いアダプタ。ストリームは注入可能。 */
export class Term {
  private restored = false;

  constructor(
    private input: TermInput,
    private output: TermOutput,
  ) {}

  enter(): void {
    this.input.setRawMode?.(true);
    this.input.resume();
    this.output.write(ENTER);
    process.on("exit", () => this.restore());
  }

  restore(): void {
    if (this.restored) return;
    this.restored = true;
    this.output.write(LEAVE);
    this.input.setRawMode?.(false);
    this.input.pause();
  }

  write(data: string): void {
    this.output.write(data);
  }

  /** マウス位置をセルでなくピクセルで受け取る（SGR-Pixels）。終了時に LEAVE で戻す。 */
  enablePixelMouse(): void {
    this.output.write("\x1b[?1016h");
  }

  /** CSI 14 t でピクセルサイズを問い合わせる（応答はinput側でpixelSizeイベントとして届く）。 */
  queryPixelSize(): void {
    this.output.write("\x1b[14t");
  }

  cells(): { cols: number; rows: number } {
    return {
      cols: this.output.columns ?? 80,
      rows: this.output.rows ?? 24,
    };
  }
}
