import type {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import type { OHLCVCandle } from '../types/chart';
import type {
  PineBox,
  PineHLine,
  PineLabel,
  PineLine,
  PinePolyline,
  PineXLoc,
} from '../types/pine';

export type ChartLabelAlign = 'left' | 'right';

function getCanvasDash(style?: string): number[] {
  if (style === 'dashed') return [5, 4];
  if (style === 'dotted') return [2, 3];
  return [];
}

/**
 * Lightweight Charts v5 ISeriesPrimitive that renders Pine Script `box.new`
 * rectangular zones and `line.new` segments locked to pan, zoom, Price/MCAP,
 * and Log scale.
 */
export class PineDrawingsPrimitive implements ISeriesPrimitive<Time> {
  private _chart: IChartApi | null = null;
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _requestUpdate: (() => void) | null = null;
  private _boxes: PineBox[] = [];
  private _orderedBoxes: PineBox[] = [];
  private _lines: PineLine[] = [];
  private _hlines: PineHLine[] = [];
  private _labels: PineLabel[] = [];
  private _polylines: PinePolyline[] = [];
  private _labelAlign: ChartLabelAlign = 'left';
  private _candles: OHLCVCandle[] = [];
  private _textWidthCache = new Map<string, number>();
  private _paneView: IPrimitivePaneView;
  private _labelPaneView: IPrimitivePaneView;

  constructor() {
    this._paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'bottom',
      renderer: (): IPrimitivePaneRenderer | null => {
        if (this._orderedBoxes.length === 0 && this._lines.length === 0 && this._polylines.length === 0) return null;
        return {
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context, mediaSize }) => {
              this._drawGeometry(context, mediaSize.width, mediaSize.height);
            });
          },
        };
      },
    };
    this._labelPaneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'top',
      renderer: (): IPrimitivePaneRenderer | null => {
        const hasBoxLabels = this._orderedBoxes.some((b) => Boolean(b.text));
        const hasLeftHlines =
          this._labelAlign === 'left' &&
          this._hlines.some((h) => Boolean(h.title && h.title.trim()));
        if (!hasBoxLabels && !hasLeftHlines && this._labels.length === 0) return null;
        return {
          draw: (target) => {
            target.useMediaCoordinateSpace(({ context, mediaSize }) => {
              this._drawLabels(context, mediaSize.width, mediaSize.height);
            });
          },
        };
      },
    };
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this._chart = param.chart;
    this._series = param.series;
    this._requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this._chart = null;
    this._series = null;
    this._requestUpdate = null;
  }

  setDrawings(
    boxes: PineBox[],
    lines: PineLine[],
    candles: OHLCVCandle[],
    hlines: PineHLine[] = [],
    labelAlign: ChartLabelAlign = 'left',
    labels: PineLabel[] = [],
    polylines: PinePolyline[] = []
  ): void {
    const sameBoxes =
      boxes.length === this._boxes.length &&
      boxes.every((b, i) => b === this._boxes[i]);
    const sameLines =
      lines.length === this._lines.length &&
      lines.every((l, i) => l === this._lines[i]);
    const sameHlines =
      hlines.length === this._hlines.length &&
      hlines.every((h, i) => h === this._hlines[i]);
    // PineDrawingsPrimitive only uses `candles` for time <-> bar_index mapping,
    // so intra-bar price ticks with identical bar count & boundary timestamps
    // must NOT trigger a redundant full-canvas redraw when drawings are unchanged.
    const sameCandles =
      candles === this._candles ||
      (candles.length === this._candles.length &&
        (candles.length === 0 ||
          (candles[0].time === this._candles[0].time &&
            candles[candles.length - 1].time ===
              this._candles[this._candles.length - 1].time)));
    const sameAlign = labelAlign === this._labelAlign;

    const sameLabels =
      labels.length === this._labels.length &&
      labels.every((lb, i) => lb === this._labels[i]);
    const samePolylines =
      polylines.length === this._polylines.length &&
      polylines.every((pl, i) => pl === this._polylines[i]);
    if (sameBoxes && sameLines && sameHlines && sameLabels && samePolylines && sameCandles && sameAlign) return;

    this._boxes = boxes;
    if (!sameBoxes) {
      // Pre-sort once here (bounded/past boxes first so extended/live boxes render on top)
      const past: PineBox[] = [];
      const live: PineBox[] = [];
      for (let i = 0; i < boxes.length; i++) {
        if (boxes[i].extend === 'none') past.push(boxes[i]);
        else live.push(boxes[i]);
      }
      this._orderedBoxes = past.concat(live);
    }
    this._lines = lines;
    this._hlines = hlines;
    this._labels = labels;
    this._polylines = polylines;
    this._labelAlign = labelAlign;
    this._candles = candles;
    this._requestUpdate?.();
  }

  updateAllViews(): void {
    // Coordinates are computed freshly on each draw from live chart scales
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this._paneView, this._labelPaneView];
  }

  private _logicalToX(logicalIdx: number, width: number): number | null {
    if (!this._chart || !Number.isFinite(logicalIdx)) return null;
    const ts = this._chart.timeScale();
    const coord = ts.logicalToCoordinate(logicalIdx as Logical);
    if (coord !== null && Number.isFinite(coord)) {
      return Math.max(-2000, Math.min(width + 2000, coord));
    }
    const range = ts.getVisibleLogicalRange();
    if (!range || range.to <= range.from) return null;
    const extrapolated = ((logicalIdx - range.from) / (range.to - range.from)) * width;
    if (!Number.isFinite(extrapolated)) return null;
    return Math.max(-2000, Math.min(width + 2000, extrapolated));
  }

  private _resolveX(val: number, xloc: PineXLoc, width: number): number | null {
    if (!this._chart || !Number.isFinite(val)) return null;
    const ts = this._chart.timeScale();

    if (xloc === 'bar_index') {
      return this._logicalToX(val, width);
    }

    // bar_time: try direct timeToCoordinate first
    const direct = ts.timeToCoordinate(val as Time);
    if (direct !== null && Number.isFinite(direct)) {
      return Math.max(-2000, Math.min(width + 2000, direct));
    }

    // Fallback: map unix timestamp to logical bar index using candles array
    const candles = this._candles;
    if (candles.length === 0) return null;
    const n = candles.length;
    const barStep =
      n >= 2 ? Math.max(1, candles[n - 1].time - candles[n - 2].time) : 900;

    if (val <= candles[0].time) {
      const idx = (val - candles[0].time) / barStep;
      return this._logicalToX(idx, width);
    }
    if (val >= candles[n - 1].time) {
      const idx = n - 1 + (val - candles[n - 1].time) / barStep;
      return this._logicalToX(idx, width);
    }

    // Binary search for bracketing candles
    let lo = 0;
    let hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time === val) {
        return this._logicalToX(mid, width);
      }
      if (candles[mid].time < val) lo = mid + 1;
      else hi = mid - 1;
    }
    const leftIdx = Math.max(0, hi);
    const rightIdx = Math.min(n - 1, lo);
    const span = Math.max(1, candles[rightIdx].time - candles[leftIdx].time);
    const frac = (val - candles[leftIdx].time) / span;
    return this._logicalToX(leftIdx + frac, width);
  }

  private _resolveY(price: number): number | null {
    if (!this._series || !Number.isFinite(price)) return null;
    return this._series.priceToCoordinate(price);
  }

  private _measureText(ctx: CanvasRenderingContext2D, text: string): number {
    let textW = this._textWidthCache.get(text);
    if (textW === undefined) {
      textW = ctx.measureText(text).width;
      if (this._textWidthCache.size > 160) this._textWidthCache.clear();
      this._textWidthCache.set(text, textW);
    }
    return textW;
  }

  private _drawPill(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    align: 'left' | 'right',
    textColor: string
  ): void {
    const textW = this._measureText(ctx, text);
    const padX = 5;
    const padY = 2;
    const pillW = textW + padX * 2;
    const pillH = 14;
    const pillX = align === 'right' ? x - pillW : x;

    ctx.fillStyle = 'rgba(11, 14, 20, 0.82)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(pillX, y, pillW, pillH, 3);
    } else {
      ctx.rect(pillX, y, pillW, pillH);
    }
    ctx.fill();

    ctx.fillStyle = textColor;
    ctx.textAlign = align;
    ctx.fillText(text, align === 'right' ? x - padX : x + padX, y + padY);
  }

  private _drawGeometry(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this._chart || !this._series) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();

    // 1. Draw pre-sorted PineBox rectangles (past/bounded first, live/extended on top)
    const orderedBoxes = this._orderedBoxes;

    for (let i = 0; i < orderedBoxes.length; i++) {
      const box = orderedBoxes[i];
      let xLeft = this._resolveX(box.left, box.xloc, width);
      let xRight = this._resolveX(box.right, box.xloc, width);
      const yTop = this._resolveY(box.top);
      const yBottom = this._resolveY(box.bottom);
      if (yTop === null || yBottom === null) continue;

      if (box.extend === 'right' || box.extend === 'both') {
        xRight = width;
      }
      if (box.extend === 'left' || box.extend === 'both') {
        xLeft = 0;
      }
      if (xLeft === null || xRight === null) continue;

      const rawLeft = Math.min(xLeft, xRight);
      const rawRight = Math.max(xLeft, xRight);
      const topPx = Math.min(yTop, yBottom);
      const bottomPx = Math.max(yTop, yBottom);

      if (rawRight < 0 || rawLeft > width || bottomPx < 0 || topPx > height) {
        continue;
      }

      const leftPx = Math.max(-2, rawLeft);
      const rightPx = Math.min(width + 2, rawRight);
      const rectW = Math.max(1, rightPx - leftPx);
      const rectH = Math.max(1, bottomPx - topPx);

      if (box.bgcolor && box.bgcolor !== 'transparent') {
        ctx.fillStyle = box.bgcolor;
        ctx.fillRect(leftPx, topPx, rectW, rectH);
      }

      const borderW = box.borderWidth ?? 1;
      const borderColor = (box.borderColor ?? '').trim();
      const hasVisibleBorder =
        borderW > 0 &&
        borderColor.length > 0 &&
        borderColor !== 'transparent' &&
        borderColor !== 'na' &&
        borderColor !== 'rgba(0,0,0,0)' &&
        borderColor !== 'rgba(0, 0, 0, 0)';
      if (hasVisibleBorder) {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = borderW;
        ctx.setLineDash(getCanvasDash(box.borderStyle));
        ctx.strokeRect(
          leftPx + 0.5,
          topPx + 0.5,
          Math.max(0, rectW - 1),
          Math.max(0, rectH - 1)
        );
        ctx.setLineDash([]);
      }
    }

    // 2. Draw PineLine segments (with early viewport culling)
    const lines = this._lines;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const x1 = this._resolveX(line.x1, line.xloc, width);
      const x2 = this._resolveX(line.x2, line.xloc, width);
      const y1 = this._resolveY(line.y1);
      const y2 = this._resolveY(line.y2);
      if (x1 === null || x2 === null || y1 === null || y2 === null) continue;

      let ax = x1;
      let ay = y1;
      let bx = x2;
      let by = y2;

      const dx = x2 - x1;
      const dy = y2 - y1;
      const isHorizontal = Math.abs(dy) < 0.01;

      if (isHorizontal) {
        if (line.extend === 'right') {
          bx = width;
        } else if (line.extend === 'left') {
          ax = 0;
        } else if (line.extend === 'both') {
          ax = 0;
          bx = width;
        }
      } else if (Math.abs(dx) > 0.001) {
        const slope = dy / dx;
        if (line.extend === 'right' || line.extend === 'both') {
          const targetX = dx >= 0 ? width : 0;
          bx = targetX;
          by = y1 + slope * (targetX - x1);
        }
        if (line.extend === 'left' || line.extend === 'both') {
          const targetX = dx >= 0 ? 0 : width;
          ax = targetX;
          ay = y1 + slope * (targetX - x1);
        }
      }

      // Early-cull segments completely outside the visible canvas bounds
      if (
        Math.max(ax, bx) < 0 ||
        Math.min(ax, bx) > width ||
        Math.max(ay, by) < 0 ||
        Math.min(ay, by) > height
      ) {
        continue;
      }

      ctx.strokeStyle = line.color || '#94a3b8';
      ctx.lineWidth = Math.max(1, line.width || 1);
      ctx.setLineDash(getCanvasDash(line.style));
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    ctx.restore();

    // Render Pine `polyline.new` paths & shaded polygons
    for (const pl of this._polylines) {
      if (pl.points.length < 2) continue;
      const coords: Array<{ x: number; y: number }> = [];
      for (const pt of pl.points) {
        const px = this._resolveX(pt.x, pl.xloc, width);
        const py = this._series.priceToCoordinate(pt.y);
        if (px !== null && py !== null && Number.isFinite(px) && Number.isFinite(py)) {
          coords.push({ x: px, y: py });
        }
      }
      if (coords.length < 2) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(coords[0].x, coords[0].y);
      for (let i = 1; i < coords.length; i++) {
        ctx.lineTo(coords[i].x, coords[i].y);
      }
      if (pl.closed) ctx.closePath();
      if (pl.fillColor) {
        ctx.fillStyle = pl.fillColor;
        ctx.fill();
      }
      if (pl.lineStyle === 'dashed') ctx.setLineDash([6, 4]);
      else if (pl.lineStyle === 'dotted') ctx.setLineDash([2, 3]);
      ctx.strokeStyle = pl.lineColor;
      ctx.lineWidth = pl.lineWidth || 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  private _drawLabels(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this._chart || !this._series) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();

    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif';
    ctx.textBaseline = 'top';

    // 1. Box zone labels (LIVE BULL OB, LIVE BEAR OB, GOLDEN POCKET, PAST BULL/BEAR)
    const orderedBoxes = this._orderedBoxes;
    for (let i = 0; i < orderedBoxes.length; i++) {
      const box = orderedBoxes[i];
      if (!box.text) continue;

      let xLeft = this._resolveX(box.left, box.xloc, width);
      let xRight = this._resolveX(box.right, box.xloc, width);
      const yTop = this._resolveY(box.top);
      const yBottom = this._resolveY(box.bottom);
      if (yTop === null || yBottom === null) continue;

      if (box.extend === 'right' || box.extend === 'both') {
        xRight = width;
      }
      if (box.extend === 'left' || box.extend === 'both') {
        xLeft = 0;
      }
      if (xLeft === null || xRight === null) continue;

      const rawLeft = Math.min(xLeft, xRight);
      const rawRight = Math.max(xLeft, xRight);
      const topPx = Math.min(yTop, yBottom);
      const bottomPx = Math.max(yTop, yBottom);

      if (rawRight < 0 || rawLeft > width || bottomPx < 0 || topPx > height) {
        continue;
      }

      const visibleLeft = Math.max(0, Math.max(-2, rawLeft));
      const visibleRight = Math.min(width, Math.min(width + 2, rawRight));
      const visibleW = visibleRight - visibleLeft;
      const rectH = Math.max(1, bottomPx - topPx);

      const pillH = 14;
      const textW = this._measureText(ctx, box.text);
      const pillW = textW + 10;

      // Compact bounded target boxes (e.g. 6-bar "BULL PATH (11/13 HIT)" / "ALT BEAR")
      // are narrower than their label text: draw the dark pill centered over the box
      // without clipping to visibleW, clamped inside the visible canvas.
      if (box.extend === 'none' && rectH >= 10 && visibleW >= 4 && visibleW < textW + 16) {
        const centerX = (visibleLeft + visibleRight) / 2;
        const clampedX = Math.max(6, Math.min(Math.max(6, width - pillW - 6), centerX - pillW / 2));
        const clampedY = Math.max(
          4,
          Math.min(height - pillH - 4, topPx + (rectH - pillH) / 2)
        );
        this._drawPill(ctx, box.text, clampedX, clampedY, 'left', box.textColor || '#ffffff');
        continue;
      }

      if (visibleW < 48 || rectH < 13) continue;

      ctx.save();
      ctx.beginPath();
      ctx.rect(visibleLeft, topPx, visibleW, rectH);
      ctx.clip();

      const pillY = topPx + Math.min(4, Math.max(1, (rectH - pillH) / 2));

      if (this._labelAlign === 'left') {
        const pillX = Math.max(visibleLeft, 6) + 6;
        this._drawPill(ctx, box.text, pillX, pillY, 'left', box.textColor || '#ffffff');
      } else if (box.extend === 'right' || box.extend === 'both') {
        this._drawPill(
          ctx,
          box.text,
          visibleRight - 8,
          pillY,
          'right',
          box.textColor || '#ffffff'
        );
      } else {
        const labelX = Math.max(visibleLeft, 4) + 5;
        const labelY = topPx + Math.min(3, Math.max(1, (rectH - 10) / 2));
        ctx.fillStyle = box.textColor || '#94a3b8';
        ctx.textAlign = 'left';
        ctx.fillText(box.text, labelX, labelY);
      }

      ctx.restore();
    }

    // 2. Left-aligned hline titles (★ FIB+VP SUP, ★ FIB+VP RES, TP 1.272, TP 1.618, etc.)
    if (this._labelAlign === 'left' && this._hlines.length > 0) {
      for (let i = 0; i < this._hlines.length; i++) {
        const hl = this._hlines[i];
        const title = hl.title?.trim();
        if (!title) continue;
        const y = this._resolveY(hl.price);
        if (y === null || y < 2 || y > height - 2) continue;

        const pillY = Math.max(4, Math.min(height - 18, y - 16));
        this._drawPill(ctx, title, 8, pillY, 'left', hl.color || '#e2e8f0');
      }
    }

    ctx.restore();

    // Render Pine `label.new` pixel-sized pills (never stretch horizontally with zoom)
    for (const lb of this._labels) {
      if (!lb.text) continue;
      const lx = this._resolveX(lb.x, lb.xloc, width);
      const ly = this._series.priceToCoordinate(lb.y);
      if (lx === null || ly === null || !Number.isFinite(lx) || !Number.isFinite(ly)) continue;
      if (lx < -160 || lx > width + 160 || ly < -40 || ly > height + 40) continue;

      const fontSize = lb.size === 'tiny' ? 10 : lb.size === 'large' ? 12 : 11;
      const font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.save();
      ctx.font = font;
      const padX = 7;
      const pillH = fontSize + 8;
      const textW = ctx.measureText(lb.text).width;
      const pillW = textW + padX * 2;

      let px = lx - pillW / 2;
      let py = ly - pillH / 2;
      if (lb.style === 'label_down') py = ly - pillH - 6;
      else if (lb.style === 'label_up') py = ly + 6;
      else if (lb.style === 'label_left') px = lx + 6;
      else if (lb.style === 'label_right') px = lx - pillW - 6;

      // Clamp cleanly inside visible plot area
      px = Math.max(6, Math.min(width - pillW - 6, px));
      py = Math.max(6, Math.min(height - pillH - 6, py));

      if (lb.style !== 'none') {
        const r = 5;
        ctx.fillStyle = lb.color || 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = lb.textColor || '#94a3b8';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + r, py);
        ctx.lineTo(px + pillW - r, py);
        ctx.quadraticCurveTo(px + pillW, py, px + pillW, py + r);
        ctx.lineTo(px + pillW, py + pillH - r);
        ctx.quadraticCurveTo(px + pillW, py + pillH, px + pillW - r, py + pillH);
        ctx.lineTo(px + r, py + pillH);
        ctx.quadraticCurveTo(px, py + pillH, px, py + pillH - r);
        ctx.lineTo(px, py + r);
        ctx.quadraticCurveTo(px, py, px + r, py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = lb.textColor || '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(lb.text, px + padX, py + pillH / 2);
      ctx.restore();
    }
  }
}

export function hexToRgba(color: string, alpha: number): string {
  const c = color.trim();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return c;
}

