// Focus/paging model of a grid or row (no DOM: screens paint it on a canvas layer).
//  - rows === 1 : horizontal strip   - otherwise `cols` columns (cols = 1 -> vertical list)
// Leaving the visible window pages by a FULL page (one repaint, not one per step).

export interface GridOpts<T> {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  /** called after the focused index changed */
  onFocus?: (index: number) => void;
  /** called when the visible window changed (lazy loading) */
  onWindow?: (start: number, end: number) => void;
  /** unused placeholder for item type inference */
  _t?: T;
}

export class Grid<T> {
  items: (T | undefined)[] = [];
  total = 0;
  index = 0;
  /** first visible item (horizontal) or row (vertical) */
  first = 0;
  active = false;
  horizontal = false;
  o: GridOpts<T>;

  constructor(o: GridOpts<T>) {
    this.o = o;
    this.horizontal = o.rows === 1;
  }

  setItems(items: (T | undefined)[], total?: number): void {
    this.items = items;
    this.total = total === undefined ? items.length : total;
    if (this.index >= this.total) this.index = this.total ? this.total - 1 : 0;
    this.scrollTo();
  }

  current(): T | undefined {
    return this.items[this.index];
  }

  range(): [number, number] {
    const o = this.o;
    const start = this.horizontal ? this.first : this.first * o.cols;
    const n = this.horizontal ? o.cols : o.cols * o.rows;
    return [start, Math.min(this.total, start + n)];
  }

  /** position of item i inside the visible window (cell coordinates) */
  cellPos(i: number): [number, number] {
    const r = this.range();
    const k = i - r[0];
    const o = this.o;
    return this.horizontal ? [k * o.cellW, 0] : [(k % o.cols) * o.cellW, Math.floor(k / o.cols) * o.cellH];
  }

  /** page so the focused index is visible; true if the window moved */
  scrollTo(): boolean {
    const o = this.o;
    const before = this.first;
    if (this.horizontal) {
      if (this.index < this.first || this.index >= this.first + o.cols) this.first = Math.floor(this.index / o.cols) * o.cols;
    } else {
      const row = Math.floor(this.index / o.cols);
      if (row < this.first || row >= this.first + o.rows) this.first = Math.floor(row / o.rows) * o.rows;
    }
    if (this.first < 0) this.first = 0;
    const moved = before !== this.first;
    if (moved && this.o.onWindow) {
      const r = this.range();
      this.o.onWindow(r[0], r[1]);
    }
    return moved;
  }

  /** dx/dy = -1/0/1; false when the move would leave the grid */
  move(dx: number, dy: number): boolean {
    const o = this.o;
    let ni = this.index;
    if (this.horizontal) {
      if (dy) return false;
      ni += dx;
      if (ni < 0 || ni >= this.total) return false;
    } else {
      const col = this.index % o.cols;
      if (dx) {
        if (col + dx < 0 || col + dx >= o.cols) return false;
        ni += dx;
        if (ni >= this.total) return false;
      } else if (dy) {
        ni += dy * o.cols;
        if (ni < 0) return false;
        if (ni >= this.total) {
          const lastRow = Math.floor((this.total - 1) / o.cols);
          if (Math.floor(this.index / o.cols) >= lastRow) return false;
          ni = this.total - 1;
        }
      }
    }
    this.focusIndex(ni);
    return true;
  }

  focusIndex(ni: number): void {
    if (ni < 0 || ni >= this.total) return;
    const old = this.index;
    this.index = ni;
    this.scrollTo();
    if (this.o.onFocus && old !== ni) this.o.onFocus(ni);
  }

  /** focused row inside the visible window (vertical grids) */
  focusRow(): number {
    return this.horizontal ? 0 : Math.floor(this.index / this.o.cols) - this.first;
  }
}
