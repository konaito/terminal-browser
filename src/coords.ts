export interface PxSize {
  width: number;
  height: number;
}

export interface TermSize {
  cols: number;
  rows: number;
  pxWidth: number;
  pxHeight: number;
}

const CHROME_ROWS = 2; // タブバー + URLバー

/**
 * 端末セル座標・端末ピクセル座標と、chrome領域（上2行）・コンテンツ領域それぞれの
 * ページ座標（CSSピクセル）の相互変換。端末のピクセルは物理ピクセルなので、
 * scale（devicePixelRatio）で割ってCSSピクセルにする。
 */
export class Geometry {
  readonly cellWidth: number;
  readonly cellHeight: number;

  constructor(
    private size: TermSize,
    readonly scale = 1,
  ) {
    this.cellWidth = size.pxWidth / size.cols;
    this.cellHeight = size.pxHeight / size.rows;
  }

  /** chrome領域の物理ピクセルの高さ。 */
  private chromePhysHeight(): number {
    return Math.ceil(this.cellHeight) * CHROME_ROWS;
  }

  contentSize(): PxSize {
    return {
      width: Math.floor(this.size.pxWidth / this.scale),
      height: Math.floor((this.size.pxHeight - this.chromePhysHeight()) / this.scale),
    };
  }

  /** chrome領域（上2行）のCSSピクセルサイズ。 */
  chromeSize(): PxSize {
    return {
      width: Math.floor(this.size.pxWidth / this.scale),
      height: Math.floor(this.chromePhysHeight() / this.scale),
    };
  }

  /** 1-basedセル座標をchrome領域内ピクセル（セル中心）へ。chrome行以外はnull。 */
  cellToChromePx(col: number, row: number): { x: number; y: number } | null {
    if (row > CHROME_ROWS) return null;
    return {
      x: Math.floor(((col - 0.5) * this.cellWidth) / this.scale),
      y: Math.floor(((row - 0.5) * this.cellHeight) / this.scale),
    };
  }

  /** 1-basedセル座標をコンテンツ領域内ピクセル（セル中心）へ。chrome行ならnull。 */
  cellToContentPx(col: number, row: number): { x: number; y: number } | null {
    if (row <= CHROME_ROWS) return null;
    const contentRow = row - CHROME_ROWS - 1;
    return {
      x: Math.floor(((col - 0.5) * this.cellWidth) / this.scale),
      y: Math.floor(((contentRow + 0.5) * this.cellHeight) / this.scale),
    };
  }

  /** 端末ピクセル座標（SGR-Pixels）をchrome領域内ピクセルへ。chrome外はnull。 */
  pixelToChromePx(x: number, y: number): { x: number; y: number } | null {
    if (y >= this.chromePhysHeight()) return null;
    return { x: Math.floor(x / this.scale), y: Math.floor(y / this.scale) };
  }

  /** 端末ピクセル座標（SGR-Pixels）をコンテンツ領域内ピクセルへ。chrome内はnull。 */
  pixelToContentPx(x: number, y: number): { x: number; y: number } | null {
    const top = this.chromePhysHeight();
    if (y < top) return null;
    return { x: Math.floor(x / this.scale), y: Math.floor((y - top) / this.scale) };
  }
}
