export interface TermSize {
  cols: number;
  rows: number;
  pxWidth: number;
  pxHeight: number;
}

const STATUS_ROWS = 1;

/** 端末セル座標とコンテンツ領域（ステータスバー下）のピクセル座標の相互変換。 */
export class Geometry {
  readonly cellWidth: number;
  readonly cellHeight: number;

  constructor(private size: TermSize) {
    this.cellWidth = size.pxWidth / size.cols;
    this.cellHeight = size.pxHeight / size.rows;
  }

  contentSize(): { width: number; height: number } {
    return {
      width: this.size.pxWidth,
      height: this.size.pxHeight - Math.ceil(this.cellHeight) * STATUS_ROWS,
    };
  }

  /** 1-basedセル座標をコンテンツ領域内ピクセル（セル中心）へ。ステータスバー上ならnull。 */
  cellToContentPx(col: number, row: number): { x: number; y: number } | null {
    if (row <= STATUS_ROWS) return null;
    const contentRow = row - STATUS_ROWS - 1;
    return {
      x: Math.floor((col - 1 + 0.5) * this.cellWidth),
      y: Math.floor((contentRow + 0.5) * this.cellHeight),
    };
  }
}
