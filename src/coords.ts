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

/** 端末セル座標と、chrome領域（上2行）・コンテンツ領域それぞれのピクセル座標の相互変換。 */
export class Geometry {
  readonly cellWidth: number;
  readonly cellHeight: number;

  constructor(private size: TermSize) {
    this.cellWidth = size.pxWidth / size.cols;
    this.cellHeight = size.pxHeight / size.rows;
  }

  contentSize(): PxSize {
    return {
      width: this.size.pxWidth,
      height: this.size.pxHeight - Math.ceil(this.cellHeight) * CHROME_ROWS,
    };
  }

  /** chrome領域（上2行）のピクセルサイズ。 */
  chromeSize(): PxSize {
    return {
      width: this.size.pxWidth,
      height: Math.ceil(this.cellHeight) * CHROME_ROWS,
    };
  }

  /** 1-basedセル座標をchrome領域内ピクセル（セル中心）へ。chrome行以外はnull。 */
  cellToChromePx(col: number, row: number): { x: number; y: number } | null {
    if (row > CHROME_ROWS) return null;
    return {
      x: Math.floor((col - 0.5) * this.cellWidth),
      y: Math.floor((row - 0.5) * this.cellHeight),
    };
  }

  /** 1-basedセル座標をコンテンツ領域内ピクセル（セル中心）へ。chrome行ならnull。 */
  cellToContentPx(col: number, row: number): { x: number; y: number } | null {
    if (row <= CHROME_ROWS) return null;
    const contentRow = row - CHROME_ROWS - 1;
    return {
      x: Math.floor((col - 0.5) * this.cellWidth),
      y: Math.floor((contentRow + 0.5) * this.cellHeight),
    };
  }
}
