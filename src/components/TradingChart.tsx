import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type ISeriesPrimitive,
  type Logical,
  type LogicalRange,
  type PrimitivePaneViewZOrder,
  type SeriesAttachedParameter,
  type SeriesMarker,
  type SeriesType,
  type Time,
} from 'lightweight-charts';
import {
  AlertTriangle,
  AlignLeft,
  AlignRight,
  Code2,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { DisplayMode, OHLCVCandle, Timeframe, TokenPair } from '../types/chart';
import type {
  ActiveIndicatorInstance,
  PineBox,
  PineExecutionResult,
  PineHLine,
  PineLine,
  PineLineStyle,
  PineMarker,
  PinePlotSeries,
  PineXLoc,
  SavedIndicator,
} from '../types/pine';
import {
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRawNumber,
} from './TopBar';
import type { TradePlan } from '../services/tradePlanner';
import type { MtfConfluenceSummary } from '../services/mtfConfluence';

export type ChartLabelAlign = 'left' | 'right';
const LABEL_ALIGN_STORAGE_KEY = 'memepine_label_align';

export interface RenderedIndicator {
  instance: ActiveIndicatorInstance;
  indicator: SavedIndicator;
  result: PineExecutionResult;
}

interface TradingChartProps {
  pair: TokenPair;
  timeframe: Timeframe;
  displayMode: DisplayMode;
  isLogScale: boolean;
  candles: OHLCVCandle[];
  renderedIndicators: RenderedIndicator[];
  hasMoreHistory?: boolean;
  isLoadingMoreHistory?: boolean;
  activeTradePlan?: TradePlan | null;
  mtfConfluence?: MtfConfluenceSummary | null;
  mtfLoading?: boolean;
  onSelectTimeframe?: (tf: Timeframe) => void;
  onLoadMoreHistory?: () => void;
  onToggleVisibility: (instanceId: string) => void;
  onOpenSettings: (instanceId: string) => void;
  onOpenInEditor: (indicatorId: string) => void;
  onRemoveIndicator: (instanceId: string) => void;
}

function clampLineWidth(w: number | undefined): 1 | 2 | 3 | 4 {
  const n = Math.round(w ?? 2);
  if (n <= 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 3;
  return 4;
}

function mapLineStyle(style?: PineHLine['lineStyle']): LineStyle {
  if (style === 'solid') return LineStyle.Solid;
  if (style === 'dotted') return LineStyle.Dotted;
  return LineStyle.Dashed;
}

function getCanvasDash(style?: PineLineStyle): number[] {
  if (style === 'dashed') return [5, 4];
  if (style === 'dotted') return [2, 3];
  return [];
}

/**
 * Lightweight rAF-coalesced external store for crosshair hover timestamp.
 * Subscribers (tiny memoized legend components) update at most once per frame
 * without ever re-rendering TradingChart or OscillatorPane during mouse move.
 */
class HoverTimeStore {
  private _time: number | null = null;
  private _pendingTime: number | null = null;
  private _rafId: number | null = null;
  private _listeners = new Set<() => void>();

  getSnapshot = (): number | null => this._time;

  subscribe = (listener: () => void): (() => void) => {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  };

  setTime(next: number | null): void {
    if (next === this._pendingTime && (this._rafId !== null || next === this._time)) {
      return;
    }
    this._pendingTime = next;
    if (this._rafId !== null) return;
    this._rafId = requestAnimationFrame(() => {
      this._rafId = null;
      if (this._time === this._pendingTime) return;
      this._time = this._pendingTime;
      for (const fn of this._listeners) fn();
    });
  }

  dispose(): void {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._listeners.clear();
  }
}

/**
 * Lightweight Charts v5 ISeriesPrimitive that renders Pine Script `box.new`
 * rectangular zones and `line.new` segments locked to pan, zoom, Price/MCAP,
 * and Log scale.
 */
class PineDrawingsPrimitive implements ISeriesPrimitive<Time> {
  private _chart: IChartApi | null = null;
  private _series: ISeriesApi<SeriesType, Time> | null = null;
  private _requestUpdate: (() => void) | null = null;
  private _boxes: PineBox[] = [];
  private _orderedBoxes: PineBox[] = [];
  private _lines: PineLine[] = [];
  private _hlines: PineHLine[] = [];
  private _labelAlign: ChartLabelAlign = 'left';
  private _candles: OHLCVCandle[] = [];
  private _textWidthCache = new Map<string, number>();
  private _paneView: IPrimitivePaneView;
  private _labelPaneView: IPrimitivePaneView;

  constructor() {
    this._paneView = {
      zOrder: (): PrimitivePaneViewZOrder => 'bottom',
      renderer: (): IPrimitivePaneRenderer | null => {
        if (this._orderedBoxes.length === 0 && this._lines.length === 0) return null;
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
        if (!hasBoxLabels && !hasLeftHlines) return null;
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
    labelAlign: ChartLabelAlign = 'left'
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

    if (sameBoxes && sameLines && sameHlines && sameCandles && sameAlign) return;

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
  }
}

function hexToRgba(color: string, alpha: number): string {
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

function sanitizeSeriesData(plot: PinePlotSeries) {
  const byTime = new Map<number, { time: Time; value?: number; color?: string }>();
  for (const pt of plot.data) {
    if (!Number.isFinite(pt.time)) continue;
    if (pt.value === null || !Number.isFinite(pt.value)) {
      byTime.set(pt.time, { time: pt.time as Time });
    } else {
      const item: { time: Time; value: number; color?: string } = {
        time: pt.time as Time,
        value: pt.value,
      };
      if (pt.color) item.color = pt.color;
      byTime.set(pt.time, item);
    }
  }
  return Array.from(byTime.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, v]) => v);
}

function attachPinePlotSeries(
  chart: IChartApi,
  plot: PinePlotSeries
): ISeriesApi<SeriesType, Time> {
  const data = sanitizeSeriesData(plot);

  if (plot.style === 'histogram' || plot.style === 'columns') {
    const series = chart.addSeries(HistogramSeries, {
      color: plot.color || '#26a69a',
      priceLineVisible: false,
      lastValueVisible: false,
      base: 0,
    });
    series.setData(data);
    return series;
  }

  if (plot.style === 'area') {
    const series = chart.addSeries(AreaSeries, {
      lineColor: plot.color || '#22d3ee',
      topColor: hexToRgba(plot.color || '#22d3ee', 0.25),
      bottomColor: hexToRgba(plot.color || '#22d3ee', 0.02),
      lineWidth: clampLineWidth(plot.lineWidth),
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    series.setData(data);
    return series;
  }

  if (plot.style === 'circles' || plot.style === 'cross') {
    const series = chart.addSeries(LineSeries, {
      color: plot.color || '#f59e0b',
      lineVisible: false,
      pointMarkersVisible: true,
      pointMarkersRadius: plot.style === 'circles' ? 3 : 4,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    series.setData(data);
    return series;
  }

  const series = chart.addSeries(LineSeries, {
    color: plot.color || '#6366f1',
    lineWidth: clampLineWidth(plot.lineWidth),
    lineType: plot.style === 'stepline' ? LineType.WithSteps : LineType.Simple,
    priceLineVisible: false,
    lastValueVisible: false,
    crosshairMarkerVisible: false,
  });
  series.setData(data);
  return series;
}

function toLwMarkers(markers: PineMarker[]): SeriesMarker<Time>[] {
  return [...markers]
    .filter((m) => Number.isFinite(m.time))
    .sort((a, b) => a.time - b.time)
    .map((m) => ({
      time: m.time as Time,
      position: m.position,
      shape: m.shape,
      color: m.color,
      text: m.text ?? '',
      size: m.size ?? 1,
    }));
}

function getPriceFormatForCandles(candles: OHLCVCandle[], displayMode: DisplayMode) {
  if (displayMode === 'mcap') {
    return {
      type: 'custom' as const,
      minMove: 1,
      formatter: (val: number) => formatCompactUsd(val),
    };
  }
  const ref = candles[candles.length - 1]?.close ?? 1;
  const abs = Math.abs(ref);
  let minMove = 0.0001;
  if (abs >= 100) minMove = 0.01;
  else if (abs >= 1) minMove = 0.0001;
  else if (abs >= 0.01) minMove = 0.00001;
  else if (abs >= 0.0001) minMove = 0.000001;
  else minMove = 0.00000001;

  return {
    type: 'custom' as const,
    minMove,
    formatter: (val: number) => formatPrice(val),
  };
}

function getPlotValueAtTime(
  plot: PinePlotSeries,
  targetTime: number | null
): { value: number | null; color: string } {
  if (plot.data.length === 0) return { value: null, color: plot.color };
  if (targetTime !== null) {
    // Binary search for exact time
    let lo = 0;
    let hi = plot.data.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const t = plot.data[mid].time;
      if (t === targetTime) {
        return {
          value: plot.data[mid].value,
          color: plot.data[mid].color || plot.color,
        };
      }
      if (t < targetTime) lo = mid + 1;
      else hi = mid - 1;
    }
  }
  // Fall back to latest non-null point
  for (let i = plot.data.length - 1; i >= 0; i--) {
    if (plot.data[i].value !== null) {
      return {
        value: plot.data[i].value,
        color: plot.data[i].color || plot.color,
      };
    }
  }
  return { value: null, color: plot.color };
}

interface IndicatorLegendRowProps {
  item: RenderedIndicator;
  hoverStore: HoverTimeStore;
  displayMode: DisplayMode;
  isOverlay: boolean;
  onToggleVisibility: (instanceId: string) => void;
  onOpenSettings: (instanceId: string) => void;
  onOpenInEditor: (indicatorId: string) => void;
  onRemoveIndicator: (instanceId: string) => void;
}

const IndicatorLegendRow: React.FC<IndicatorLegendRowProps> = React.memo(({
  item,
  hoverStore,
  displayMode,
  isOverlay,
  onToggleVisibility,
  onOpenSettings,
  onOpenInEditor,
  onRemoveIndicator,
}) => {
  const hoveredTime = useSyncExternalStore(
    hoverStore.subscribe,
    hoverStore.getSnapshot,
    hoverStore.getSnapshot
  );
  const { instance, indicator, result } = item;
  const hasErrors = result.errors.length > 0;

  return (
    <div className="pointer-events-auto inline-flex items-center gap-1 md:gap-1.5 px-1.5 md:px-2 py-0.5 rounded bg-[#131722]/85 hover:bg-[#1e222d]/95 border border-[#2a2e39]/80 backdrop-blur-[2px] text-[10px] md:text-[11px] max-w-full transition-colors">
      <span
        className={`font-semibold truncate max-w-[110px] sm:max-w-[180px] ${
          instance.visible ? 'text-slate-200' : 'text-slate-500 line-through'
        }`}
        title={indicator.name}
      >
        {indicator.shortName || indicator.name}
      </span>

      {hasErrors && (
        <span
          className="inline-flex items-center gap-0.5 text-[10px] text-amber-400"
          title={result.errors.join('\n')}
        >
          <AlertTriangle className="w-3 h-3" />
          <span>Err</span>
        </span>
      )}

      {/* Live Plot Values or Drawing Object Counts */}
      {instance.visible && !hasErrors && (
        <div className="flex items-center gap-1.5 md:gap-2 font-mono-num text-[10px] md:text-[11px] overflow-hidden">
          {result.plots.length > 0 ? (
            result.plots.slice(0, 5).map((plot, idx) => {
              const pt = getPlotValueAtTime(plot, hoveredTime);
              const formatted =
                pt.value === null
                  ? '∅'
                  : isOverlay
                  ? displayMode === 'mcap'
                    ? formatCompactUsd(pt.value)
                    : formatPrice(pt.value)
                  : formatRawNumber(pt.value);
              return (
                <span
                  key={plot.id}
                  style={{ color: pt.color || '#94a3b8' }}
                  className={`font-medium shrink-0 ${idx >= 2 ? 'hidden sm:inline' : ''}`}
                  title={plot.title}
                >
                  {formatted}
                </span>
              );
            })
          ) : (
            (result.boxes.length > 0 ||
              result.lines.length > 0 ||
              result.hlines.length > 0) && (
              <span className="text-[10px] text-cyan-300/90 font-medium shrink-0">
                {[
                  result.boxes.length > 0 ? `${result.boxes.length} zones` : null,
                  result.lines.length + result.hlines.length > 0
                    ? `${result.lines.length + result.hlines.length} lines`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )
          )}
        </div>
      )}

      {/* Quick Actions */}
      <div className="flex items-center gap-0.5 pl-1 ml-0.5 border-l border-[#2a2e39]">
        <button
          type="button"
          onClick={() => onToggleVisibility(instance.instanceId)}
          className="p-0.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-700/60 transition-colors cursor-pointer"
          title={instance.visible ? 'Hide indicator' : 'Show indicator'}
          aria-label={`Toggle ${indicator.name} visibility`}
        >
          {instance.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={() => onOpenSettings(instance.instanceId)}
          data-testid={`settings-btn-${indicator.id}`}
          className="p-0.5 rounded text-slate-400 hover:text-cyan-300 hover:bg-slate-700/60 transition-colors cursor-pointer"
          title="Indicator settings"
          aria-label={`Settings for ${indicator.name}`}
        >
          <SlidersHorizontal className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => onOpenInEditor(indicator.id)}
          className="p-0.5 rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-700/60 transition-colors cursor-pointer"
          title="View / Edit Pine Script code"
          aria-label={`Edit ${indicator.name} code`}
        >
          <Code2 className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={() => onRemoveIndicator(instance.instanceId)}
          className="p-0.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-700/60 transition-colors cursor-pointer"
          title="Remove indicator"
          aria-label={`Remove ${indicator.name}`}
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
});
IndicatorLegendRow.displayName = 'IndicatorLegendRow';

interface MainOhlcvLegendProps {
  pair: TokenPair;
  timeframe: Timeframe;
  displayMode: DisplayMode;
  candles: OHLCVCandle[];
  hoverStore: HoverTimeStore;
}

const MainOhlcvLegend: React.FC<MainOhlcvLegendProps> = React.memo(({
  pair,
  timeframe,
  displayMode,
  candles,
  hoverStore,
}) => {
  const hoveredTime = useSyncExternalStore(
    hoverStore.subscribe,
    hoverStore.getSnapshot,
    hoverStore.getSnapshot
  );

  const activeCandle = useMemo(() => {
    if (candles.length === 0) return null;
    if (hoveredTime === null) return candles[candles.length - 1];
    let lo = 0;
    let hi = candles.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (candles[mid].time === hoveredTime) return candles[mid];
      if (candles[mid].time < hoveredTime) lo = mid + 1;
      else hi = mid - 1;
    }
    return candles[candles.length - 1];
  }, [candles, hoveredTime]);

  const candleChangePct =
    activeCandle && activeCandle.open > 0
      ? ((activeCandle.close - activeCandle.open) / activeCandle.open) * 100
      : 0;
  const isCandleUp = activeCandle ? activeCandle.close >= activeCandle.open : true;
  const formatVal = (v: number) =>
    displayMode === 'mcap' ? formatCompactUsd(v) : formatPrice(v);

  return (
    <div className="inline-flex flex-wrap items-center gap-x-1.5 md:gap-x-2.5 gap-y-0.5 md:gap-y-1 px-1.5 md:px-2.5 py-0.5 md:py-1 rounded-md bg-[#131722]/85 border border-[#2a2e39]/80 backdrop-blur-[2px] text-[10px] md:text-[11px] w-fit">
      <span className="font-bold text-slate-100">
        {pair.baseToken.symbol}
        <span className="hidden sm:inline">/{pair.quoteToken.symbol}</span>
      </span>
      <span className="text-slate-500">·</span>
      <span className="font-mono-num text-cyan-400 font-semibold">{timeframe}</span>
      <span className="hidden sm:inline text-slate-500">·</span>
      <span className="hidden sm:inline uppercase text-[10px] text-slate-400">
        {displayMode === 'mcap' ? 'MCAP USD' : `${pair.dexId} · USD`}
      </span>

      {activeCandle && (
        <div className="flex items-center gap-1.5 md:gap-2 font-mono-num ml-0.5 md:ml-1">
          <span className="hidden sm:inline">
            <span className="text-slate-500 mr-0.5">O</span>
            <span className={isCandleUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
              {formatVal(activeCandle.open)}
            </span>
          </span>
          <span className="hidden sm:inline">
            <span className="text-slate-500 mr-0.5">H</span>
            <span className={isCandleUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
              {formatVal(activeCandle.high)}
            </span>
          </span>
          <span className="hidden sm:inline">
            <span className="text-slate-500 mr-0.5">L</span>
            <span className={isCandleUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
              {formatVal(activeCandle.low)}
            </span>
          </span>
          <span>
            <span className="text-slate-500 mr-0.5">C</span>
            <span className={isCandleUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
              {formatVal(activeCandle.close)}
            </span>
          </span>
          <span
            className={`font-semibold ${
              isCandleUp ? 'text-[#26a69a]' : 'text-[#ef5350]'
            }`}
          >
            ({formatPercent(candleChangePct)})
          </span>
          <span className="hidden sm:inline">
            <span className="text-slate-500 mr-0.5">Vol</span>
            <span className="text-slate-300">
              {formatCompactUsd(activeCandle.volume)}
            </span>
          </span>
        </div>
      )}
    </div>
  );
});
MainOhlcvLegend.displayName = 'MainOhlcvLegend';

interface OscillatorPaneProps {
  item: RenderedIndicator;
  isBottomPane: boolean;
  hoverStore: HoverTimeStore;
  registerChart: (id: string, chart: IChartApi | null, firstSeries: ISeriesApi<SeriesType, Time> | null) => void;
  getMainLogicalRange: () => LogicalRange | null;
  onLogicalRangeChange: (sourceId: string, range: LogicalRange | null) => void;
  onHoverTimeChange: (sourceId: string, time: number | null) => void;
  onToggleVisibility: (instanceId: string) => void;
  onOpenSettings: (instanceId: string) => void;
  onOpenInEditor: (indicatorId: string) => void;
  onRemoveIndicator: (instanceId: string) => void;
}

const OscillatorPane: React.FC<OscillatorPaneProps> = React.memo(({
  item,
  isBottomPane,
  hoverStore,
  registerChart,
  getMainLogicalRange,
  onLogicalRangeChange,
  onHoverTimeChange,
  onToggleVisibility,
  onOpenSettings,
  onOpenInEditor,
  onRemoveIndicator,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<SeriesType, Time>[]>([]);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const isUpdatingSeriesRef = useRef(false);
  const paneId = item.instance.instanceId;

  // Create chart instance once per mounted visible oscillator pane
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !item.instance.visible) return;

    const chart = createChart(container, {
      width: container.clientWidth || 600,
      height: container.clientHeight || 150,
      layout: {
        background: { type: ColorType.Solid, color: '#0b0e14' },
        textColor: '#848e9c',
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1b202c' },
        horzLines: { color: '#1b202c' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1e222d',
        },
        horzLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1e222d',
        },
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        minimumWidth: 84,
        scaleMargins: { top: 0.14, bottom: 0.12 },
      },
      timeScale: {
        borderColor: '#2a2e39',
        visible: isBottomPane,
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    chartRef.current = chart;
    registerChart(paneId, chart, null);

    const handleRange = (range: LogicalRange | null) => {
      if (isUpdatingSeriesRef.current) return;
      onLogicalRangeChange(paneId, range);
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRange);

    const handleCrosshair = (param: { time?: Time }) => {
      if (typeof param.time === 'number') {
        onHoverTimeChange(paneId, param.time);
      } else {
        onHoverTimeChange(paneId, null);
      }
    };
    chart.subscribeCrosshairMove(handleCrosshair);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRange);
      chart.unsubscribeCrosshairMove(handleCrosshair);
      if (markersPluginRef.current) {
        markersPluginRef.current.detach();
        markersPluginRef.current = null;
      }
      registerChart(paneId, null, null);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = [];
      priceLinesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneId, item.instance.visible]);

  // Update timeScale visibility when pane order changes
  useEffect(() => {
    chartRef.current?.applyOptions({
      timeScale: { visible: isBottomPane },
    });
  }, [isBottomPane]);

  // Sync plots, markers, hlines whenever indicator execution result changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !item.instance.visible) return;

    const mainRange = getMainLogicalRange();
    const savedRange = mainRange ?? chart.timeScale().getVisibleLogicalRange();

    isUpdatingSeriesRef.current = true;
    try {
      // Clean previous series & plugins
      if (markersPluginRef.current) {
        markersPluginRef.current.detach();
        markersPluginRef.current = null;
      }
      for (const s of seriesRef.current) {
        try {
          chart.removeSeries(s);
        } catch {
          // Ignore if already removed
        }
      }
      seriesRef.current = [];
      priceLinesRef.current = [];

      const created: ISeriesApi<SeriesType, Time>[] = [];
      for (const plot of item.result.plots) {
        created.push(attachPinePlotSeries(chart, plot));
      }
      seriesRef.current = created;

      const primarySeries = created[0] ?? null;
      registerChart(paneId, chart, primarySeries);

      if (primarySeries) {
        if (item.result.markers.length > 0) {
          markersPluginRef.current = createSeriesMarkers(
            primarySeries,
            toLwMarkers(item.result.markers)
          );
        }
        for (const hl of item.result.hlines) {
          const pl = primarySeries.createPriceLine({
            price: hl.price,
            color: hl.color || '#64748b',
            lineWidth: 1,
            lineStyle: mapLineStyle(hl.lineStyle),
            axisLabelVisible: true,
            title: hl.title ?? '',
          });
          priceLinesRef.current.push(pl);
        }
      }

      if (savedRange) {
        try {
          chart.timeScale().setVisibleLogicalRange(savedRange);
        } catch {
          // Ignore
        }
      }
    } finally {
      isUpdatingSeriesRef.current = false;
    }
  }, [item.result, item.instance.visible, paneId, registerChart, getMainLogicalRange]);

  if (!item.instance.visible) {
    return (
      <div className="h-7 shrink-0 border-t border-[#2a2e39] bg-[#0e121a] px-2.5 flex items-center">
        <IndicatorLegendRow
          item={item}
          hoverStore={hoverStore}
          displayMode="price"
          isOverlay={false}
          onToggleVisibility={onToggleVisibility}
          onOpenSettings={onOpenSettings}
          onOpenInEditor={onOpenInEditor}
          onRemoveIndicator={onRemoveIndicator}
        />
      </div>
    );
  }

  return (
    <div className="relative h-[130px] sm:h-[160px] shrink-0 border-t border-[#2a2e39] bg-[#0b0e14] overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
      <div className="pointer-events-none absolute top-1.5 left-2 sm:left-2.5 z-10 flex flex-wrap items-center gap-1 sm:gap-1.5 max-w-[calc(100%-96px)]">
        <IndicatorLegendRow
          item={item}
          hoverStore={hoverStore}
          displayMode="price"
          isOverlay={false}
          onToggleVisibility={onToggleVisibility}
          onOpenSettings={onOpenSettings}
          onOpenInEditor={onOpenInEditor}
          onRemoveIndicator={onRemoveIndicator}
        />
      </div>
    </div>
  );
});
OscillatorPane.displayName = 'OscillatorPane';

export const TradingChart: React.FC<TradingChartProps> = React.memo(({
  pair,
  timeframe,
  displayMode,
  isLogScale,
  candles,
  renderedIndicators,
  hasMoreHistory = false,
  isLoadingMoreHistory = false,
  activeTradePlan = null,
  mtfConfluence = null,
  mtfLoading = false,
  onSelectTimeframe,
  onLoadMoreHistory,
  onToggleVisibility,
  onOpenSettings,
  onOpenInEditor,
  onRemoveIndicator,
}) => {
  const mainContainerRef = useRef<HTMLDivElement>(null);
  const mainChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick', Time> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram', Time> | null>(null);
  const overlaySeriesRef = useRef<ISeriesApi<SeriesType, Time>[]>([]);
  const overlayPriceLinesRef = useRef<IPriceLine[]>([]);
  const overlayMarkersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const drawingsPrimitiveRef = useRef<PineDrawingsPrimitive | null>(null);

  const chartsRegistryRef = useRef<
    Map<string, { chart: IChartApi; primarySeries: ISeriesApi<SeriesType, Time> | null }>
  >(new Map());
  const isSyncingRangeRef = useRef(false);
  const isSyncingCrosshairRef = useRef(false);
  const lastPairTfKeyRef = useRef<string>('');
  const lastRightOffsetRef = useRef<number>(16);
  const prependCooldownUntilRef = useRef<number>(0);
  const prevFirstCandleTimeRef = useRef<number | null>(null);
  const prevCandlesRef = useRef<OHLCVCandle[]>([]);
  const candlesRef = useRef<OHLCVCandle[]>(candles);
  const prevDisplayModeRef = useRef<DisplayMode>(displayMode);
  const candlesLengthRef = useRef<number>(0);
  const lastLoadTriggerCountRef = useRef<number>(-1);
  const hasMoreHistoryRef = useRef(hasMoreHistory);
  const isLoadingMoreHistoryRef = useRef(isLoadingMoreHistory);
  const onLoadMoreHistoryRef = useRef(onLoadMoreHistory);

  hasMoreHistoryRef.current = hasMoreHistory;
  isLoadingMoreHistoryRef.current = isLoadingMoreHistory;
  onLoadMoreHistoryRef.current = onLoadMoreHistory;
  candlesLengthRef.current = candles.length;
  candlesRef.current = candles;

  const hoverStore = useMemo(() => new HoverTimeStore(), []);
  useEffect(() => () => hoverStore.dispose(), [hoverStore]);

  const [labelAlign, setLabelAlign] = useState<ChartLabelAlign>(() => {
    try {
      const saved = window.localStorage.getItem(LABEL_ALIGN_STORAGE_KEY);
      return saved === 'right' ? 'right' : 'left';
    } catch {
      return 'left';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(LABEL_ALIGN_STORAGE_KEY, labelAlign);
    } catch {
      // Ignore storage errors
    }
  }, [labelAlign]);

  const overlayIndicators = useMemo(
    () => renderedIndicators.filter((r) => r.indicator.overlay),
    [renderedIndicators]
  );
  const oscillatorIndicators = useMemo(
    () => renderedIndicators.filter((r) => !r.indicator.overlay),
    [renderedIndicators]
  );
  const hasVisibleOscillator = useMemo(
    () => oscillatorIndicators.some((r) => r.instance.visible),
    [oscillatorIndicators]
  );

  const registerChart = useCallback(
    (
      id: string,
      chart: IChartApi | null,
      primarySeries: ISeriesApi<SeriesType, Time> | null
    ) => {
      if (!chart) {
        chartsRegistryRef.current.delete(id);
        return;
      }
      chartsRegistryRef.current.set(id, { chart, primarySeries });

      // Align newly registered oscillator pane with main chart's visible logical range
      if (id !== 'main' && mainChartRef.current) {
        const range = mainChartRef.current.timeScale().getVisibleLogicalRange();
        if (range) {
          isSyncingRangeRef.current = true;
          try {
            chart.timeScale().setVisibleLogicalRange(range);
          } catch {
            // Ignore if chart has no data yet
          } finally {
            isSyncingRangeRef.current = false;
          }
        }
      }
    },
    []
  );

  const getMainLogicalRange = useCallback((): LogicalRange | null => {
    try {
      return mainChartRef.current?.timeScale().getVisibleLogicalRange() ?? null;
    } catch {
      return null;
    }
  }, []);

  const handleLogicalRangeChange = useCallback(
    (sourceId: string, range: LogicalRange | null) => {
      if (isSyncingRangeRef.current || !range) return;
      isSyncingRangeRef.current = true;
      try {
        for (const [id, entry] of chartsRegistryRef.current.entries()) {
          if (id === sourceId) continue;
          try {
            const existing = entry.chart.timeScale().getVisibleLogicalRange();
            if (
              existing &&
              Math.abs(existing.from - range.from) < 0.05 &&
              Math.abs(existing.to - range.to) < 0.05
            ) {
              continue;
            }
            entry.chart.timeScale().setVisibleLogicalRange(range);
          } catch {
            // Ignore transient range errors during data swap
          }
        }
      } finally {
        isSyncingRangeRef.current = false;
      }
    },
    []
  );

  const handleHoverTimeChange = useCallback(
    (sourceId: string, time: number | null) => {
      if (isSyncingCrosshairRef.current) return;
      hoverStore.setTime(time);
      isSyncingCrosshairRef.current = true;
      try {
        for (const [id, entry] of chartsRegistryRef.current.entries()) {
          if (id === sourceId) continue;
          try {
            if (time !== null && entry.primarySeries) {
              let targetPrice = 0;
              if (id === 'main') {
                const list = candlesRef.current;
                let lo = 0;
                let hi = list.length - 1;
                while (lo <= hi) {
                  const mid = (lo + hi) >> 1;
                  if (list[mid].time === time) {
                    targetPrice = list[mid].close;
                    break;
                  }
                  if (list[mid].time < time) lo = mid + 1;
                  else hi = mid - 1;
                }
                if (targetPrice === 0 && list.length > 0) {
                  targetPrice = list[list.length - 1].close;
                }
              }
              entry.chart.setCrosshairPosition(targetPrice, time as Time, entry.primarySeries);
            } else {
              entry.chart.clearCrosshairPosition();
            }
          } catch {
            // Ignore crosshair sync errors
          }
        }
      } finally {
        isSyncingCrosshairRef.current = false;
      }
    },
    [hoverStore]
  );

  // Initialize main chart once
  useEffect(() => {
    const container = mainContainerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: container.clientWidth || 800,
      height: container.clientHeight || 480,
      layout: {
        background: { type: ColorType.Solid, color: '#0b0e14' },
        textColor: '#848e9c',
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1b202c' },
        horzLines: { color: '#1b202c' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1e222d',
        },
        horzLine: {
          color: '#475569',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#1e222d',
        },
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        minimumWidth: 84,
        scaleMargins: { top: 0.1, bottom: 0.2 },
      },
      timeScale: {
        borderColor: '#2a2e39',
        visible: true,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 16,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderUpColor: '#26a69a',
      borderDownColor: '#ef5350',
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const drawingsPrimitive = new PineDrawingsPrimitive();
    candleSeries.attachPrimitive(drawingsPrimitive);

    mainChartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    drawingsPrimitiveRef.current = drawingsPrimitive;
    registerChart('main', chart, candleSeries);

    const onRange = (range: LogicalRange | null) => {
      if (isSyncingRangeRef.current) return;
      handleLogicalRangeChange('main', range);
      if (
        range &&
        range.from < 40 &&
        Date.now() >= prependCooldownUntilRef.current &&
        hasMoreHistoryRef.current &&
        !isLoadingMoreHistoryRef.current &&
        onLoadMoreHistoryRef.current &&
        candlesLengthRef.current > 0 &&
        lastLoadTriggerCountRef.current !== candlesLengthRef.current
      ) {
        lastLoadTriggerCountRef.current = candlesLengthRef.current;
        onLoadMoreHistoryRef.current();
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);

    const onCrosshair = (param: { time?: Time }) => {
      if (typeof param.time === 'number') {
        handleHoverTimeChange('main', param.time);
      } else {
        handleHoverTimeChange('main', null);
      }
    };
    chart.subscribeCrosshairMove(onCrosshair);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
      chart.unsubscribeCrosshairMove(onCrosshair);
      if (overlayMarkersPluginRef.current) {
        overlayMarkersPluginRef.current.detach();
        overlayMarkersPluginRef.current = null;
      }
      if (drawingsPrimitiveRef.current) {
        try {
          candleSeries.detachPrimitive(drawingsPrimitiveRef.current);
        } catch {
          // Ignore
        }
        drawingsPrimitiveRef.current = null;
      }
      registerChart('main', null, null);
      chart.remove();
      mainChartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      overlaySeriesRef.current = [];
      overlayPriceLinesRef.current = [];
    };
  }, [registerChart, handleLogicalRangeChange, handleHoverTimeChange]);

  // Toggle main time axis visibility depending on whether any oscillator pane is shown below
  useEffect(() => {
    mainChartRef.current?.applyOptions({
      timeScale: { visible: !hasVisibleOscillator },
    });
  }, [hasVisibleOscillator]);

  // Apply Log / Linear price scale mode
  useEffect(() => {
    mainChartRef.current?.priceScale('right').applyOptions({
      mode: isLogScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
    });
  }, [isLogScale]);

  // Update Candlestick + Volume data whenever candles or displayMode changes
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const chart = mainChartRef.current;
    if (!candleSeries || !volumeSeries || !chart || candles.length === 0) return;

    const pairTfKey = `${pair.pairAddress}:${timeframe}`;
    const isSamePairTf = lastPairTfKeyRef.current === pairTfKey;
    const prevCandles = prevCandlesRef.current;
    const prevMode = prevDisplayModeRef.current;
    const prevFirstTime = prevFirstCandleTimeRef.current;

    // Fast path: incremental update when only the latest bar updated or 1 new bar was appended.
    // Guard: the untouched history must be byte-identical to what is already on the chart
    // (sampled spot-check). If the whole dataset was replaced (e.g. same token re-selected with
    // a fresh market cap -> different MCAP scale, or a history refetch of identical length), we
    // must fall through to a full setData() instead of patching only the last bar, otherwise the
    // chart would mix two different scales/histories ("all over the place").
    const historyUnchanged = (() => {
      if (prevCandles.length === 0) return false;
      const checkIdx = [0, Math.floor(prevCandles.length / 2), prevCandles.length - 2];
      for (const i of checkIdx) {
        if (i < 0 || i >= prevCandles.length - 1 || i >= candles.length) continue;
        const a = prevCandles[i];
        const b = candles[i];
        if (
          a.time !== b.time ||
          a.open !== b.open ||
          a.high !== b.high ||
          a.low !== b.low ||
          a.close !== b.close
        ) {
          return false;
        }
      }
      return true;
    })();

    const isIncrementalTick =
      isSamePairTf &&
      prevMode === displayMode &&
      prevCandles.length > 0 &&
      candles[0].time === prevCandles[0].time &&
      historyUnchanged &&
      (candles.length === prevCandles.length ||
        candles.length === prevCandles.length + 1);

    if (isIncrementalTick) {
      const last = candles[candles.length - 1];
      candleSeries.update({
        time: last.time as Time,
        open: last.open,
        high: last.high,
        low: last.low,
        close: last.close,
      });
      volumeSeries.update({
        time: last.time as Time,
        value: last.volume,
        color:
          last.close >= last.open
            ? 'rgba(38, 166, 154, 0.28)'
            : 'rgba(239, 83, 80, 0.28)',
      });
      prevCandlesRef.current = candles;
      prevDisplayModeRef.current = displayMode;
      return;
    }

    const isPrependingOlder =
      isSamePairTf &&
      prevFirstTime !== null &&
      candles[0].time < prevFirstTime;

    const savedRangeBeforePrepend = isPrependingOlder
      ? chart.timeScale().getVisibleLogicalRange()
      : null;
    const shiftedIdx = isPrependingOlder
      ? candles.findIndex((c) => c.time === prevFirstTime)
      : -1;

    candleSeries.applyOptions({
      priceFormat: getPriceFormatForCandles(candles, displayMode),
    });

    isSyncingRangeRef.current = true;
    try {
      candleSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );

      volumeSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(38, 166, 154, 0.28)' : 'rgba(239, 83, 80, 0.28)',
        }))
      );

      prevFirstCandleTimeRef.current = candles[0].time;
      prevCandlesRef.current = candles;
      prevDisplayModeRef.current = displayMode;

      if (!isSamePairTf) {
        lastPairTfKeyRef.current = pairTfKey;
        lastLoadTriggerCountRef.current = -1;
        const total = candles.length;
        const containerWidth = mainContainerRef.current?.clientWidth ?? 1024;
        const isCompact = containerWidth < 640;
        const targetBars = isCompact ? 75 : 150;
        const rightPad = isCompact
          ? Math.min(lastRightOffsetRef.current, 8)
          : lastRightOffsetRef.current;

        if (total > targetBars) {
          const initialRange = {
            from: total - targetBars,
            to: total - 1 + rightPad,
          };
          chart.timeScale().setVisibleLogicalRange(initialRange);
          for (const [id, entry] of chartsRegistryRef.current.entries()) {
            if (id === 'main') continue;
            try {
              entry.chart.timeScale().setVisibleLogicalRange(initialRange);
            } catch {
              // Ignore transient range sync errors
            }
          }
        } else {
          chart.timeScale().fitContent();
          const fitted = chart.timeScale().getVisibleLogicalRange();
          if (fitted) {
            for (const [id, entry] of chartsRegistryRef.current.entries()) {
              if (id === 'main') continue;
              try {
                entry.chart.timeScale().setVisibleLogicalRange(fitted);
              } catch {
                // Ignore transient range sync errors
              }
            }
          }
        }
      } else if (isPrependingOlder && savedRangeBeforePrepend && shiftedIdx > 0) {
        // Anchor viewport smoothly to the exact same candles after prepending older history
        prependCooldownUntilRef.current = Date.now() + 800;
        const nextRange = {
          from: savedRangeBeforePrepend.from + shiftedIdx,
          to: savedRangeBeforePrepend.to + shiftedIdx,
        };
        chart.timeScale().setVisibleLogicalRange(nextRange);
        for (const [id, entry] of chartsRegistryRef.current.entries()) {
          if (id === 'main') continue;
          try {
            entry.chart.timeScale().setVisibleLogicalRange(nextRange);
          } catch {
            // Ignore transient range sync errors
          }
        }
      }
    } finally {
      isSyncingRangeRef.current = false;
    }
  }, [candles, displayMode, pair.pairAddress, timeframe]);

  // Sync Overlay Pine Indicators (plots, markers, hlines, boxes, lines) onto main chart
  // without ever shifting or resetting the user's current visible logical range.
  useEffect(() => {
    const chart = mainChartRef.current;
    const candleSeries = candleSeriesRef.current;
    if (!chart || !candleSeries) return;

    const currentCandles = candlesRef.current;
    const savedRange = chart.timeScale().getVisibleLogicalRange();

    isSyncingRangeRef.current = true;
    try {
      // Remove previous overlay series
      for (const s of overlaySeriesRef.current) {
        try {
          chart.removeSeries(s);
        } catch {
          // Ignore
        }
      }
      overlaySeriesRef.current = [];

      // Remove previous overlay hlines
      for (const pl of overlayPriceLinesRef.current) {
        try {
          candleSeries.removePriceLine(pl);
        } catch {
          // Ignore
        }
      }
      overlayPriceLinesRef.current = [];

      // Detach previous markers
      if (overlayMarkersPluginRef.current) {
        overlayMarkersPluginRef.current.detach();
        overlayMarkersPluginRef.current = null;
      }

      const allMarkers: PineMarker[] = [];
      const allBoxes: PineBox[] = [];
      const allLines: PineLine[] = [];
      const allHlines: PineHLine[] = [];

      for (const item of overlayIndicators) {
        if (!item.instance.visible) continue;

        for (const plot of item.result.plots) {
          const series = attachPinePlotSeries(chart, plot);
          overlaySeriesRef.current.push(series);
        }

        if (item.result.markers.length > 0) {
          allMarkers.push(...item.result.markers);
        }

        if (item.result.boxes && item.result.boxes.length > 0) {
          allBoxes.push(...item.result.boxes);
        }

        if (item.result.lines && item.result.lines.length > 0) {
          allLines.push(...item.result.lines);
        }

        for (const hl of item.result.hlines) {
          const pl = candleSeries.createPriceLine({
            price: hl.price,
            color: hl.color || '#64748b',
            lineWidth: hl.lineStyle === 'solid' ? 2 : 1,
            lineStyle: mapLineStyle(hl.lineStyle),
            axisLabelVisible: true,
            title: labelAlign === 'right' ? (hl.title ?? '') : '',
          });
          overlayPriceLinesRef.current.push(pl);
          if (hl.title && hl.title.trim().length > 0) {
            allHlines.push(hl);
          }
        }
      }

      if (allMarkers.length > 0) {
        overlayMarkersPluginRef.current = createSeriesMarkers(
          candleSeries,
          toLwMarkers(allMarkers)
        );
      }

      // Merge On-Chart 2-Buy Trade Planner Risk/Reward zones & price lines when open
      const lastIdx = Math.max(0, currentCandles.length - 1);
      if (activeTradePlan && currentCandles.length > 0) {
        const startBar = Math.max(0, lastIdx - 48);
        const endBar = lastIdx + 12;
        const fmtUsd = (v: number) =>
          v >= 1000 ? `$${Math.round(v).toLocaleString('en-US')}` : `$${Math.round(v)}`;

        if (activeTradePlan.tp2Price > activeTradePlan.avgEntry) {
          allBoxes.push({
            id: 'trade-plan-reward-box',
            left: startBar,
            right: endBar,
            top: activeTradePlan.tp2Price,
            bottom: activeTradePlan.avgEntry,
            xloc: 'bar_index',
            extend: 'right',
            bgcolor: 'rgba(0, 230, 118, 0.10)',
            borderColor: 'rgba(0, 230, 118, 0.55)',
            borderWidth: 1,
            borderStyle: 'dashed',
            text: `REWARD ${activeTradePlan.blendedRR.toFixed(2)}R`,
            textColor: '#00e676',
          });
        }

        if (activeTradePlan.avgEntry > activeTradePlan.stopPrice) {
          allBoxes.push({
            id: 'trade-plan-risk-box',
            left: startBar,
            right: endBar,
            top: activeTradePlan.avgEntry,
            bottom: activeTradePlan.stopPrice,
            xloc: 'bar_index',
            extend: 'right',
            bgcolor: 'rgba(255, 82, 82, 0.12)',
            borderColor: 'rgba(255, 82, 82, 0.55)',
            borderWidth: 1,
            borderStyle: 'dashed',
            text: `RISK -${fmtUsd(activeTradePlan.maxRiskUsd)}`,
            textColor: '#ff5252',
          });
        }

        const planLines: PineHLine[] = [
          {
            price: activeTradePlan.buy1Price,
            title: `BUY 1 (${fmtUsd(activeTradePlan.buy1Usd)})`,
            color: '#26a69a',
            lineStyle: 'dashed',
          },
          {
            price: activeTradePlan.buy2Price,
            title: `BUY 2 (${fmtUsd(activeTradePlan.buy2Usd)})`,
            color: '#00e676',
            lineStyle: 'dashed',
          },
          {
            price: activeTradePlan.stopPrice,
            title: `STOP (-${fmtUsd(activeTradePlan.maxRiskUsd)})`,
            color: '#ff5252',
            lineStyle: 'solid',
          },
          {
            price: activeTradePlan.tp1Price,
            title: `TP1 (+${fmtUsd(activeTradePlan.tp1ProfitUsd)})`,
            color: '#22d3ee',
            lineStyle: 'dashed',
          },
          {
            price: activeTradePlan.tp2Price,
            title: `TP2 (+${fmtUsd(activeTradePlan.tp2ProfitUsd)})`,
            color: '#00e676',
            lineStyle: 'solid',
          },
        ];

        for (const hl of planLines) {
          if (!Number.isFinite(hl.price) || hl.price <= 0) continue;
          const pl = candleSeries.createPriceLine({
            price: hl.price,
            color: hl.color || '#64748b',
            lineWidth: hl.lineStyle === 'solid' ? 2 : 1,
            lineStyle: mapLineStyle(hl.lineStyle),
            axisLabelVisible: true,
            title: labelAlign === 'right' ? (hl.title ?? '') : '',
          });
          overlayPriceLinesRef.current.push(pl);
          allHlines.push(hl);
        }
      }

      drawingsPrimitiveRef.current?.setDrawings(
        allBoxes,
        allLines,
        currentCandles,
        allHlines,
        labelAlign
      );

      // Only update rightOffset when the integer value actually changes.
      // Scan both boxes and lines (xloc === 'bar_index') so future scenario paths
      // extending past last_bar_index always have room in the right whitespace.
      let maxBarIndex = lastIdx;
      for (const box of allBoxes) {
        if (box.xloc === 'bar_index') {
          const edge = Math.max(box.left, box.right);
          if (Number.isFinite(edge) && edge > maxBarIndex) {
            maxBarIndex = edge;
          }
        }
      }
      for (const line of allLines) {
        if (line.xloc === 'bar_index') {
          const edge = Math.max(line.x1, line.x2);
          if (Number.isFinite(edge) && edge > maxBarIndex) {
            maxBarIndex = edge;
          }
        }
      }
      const overhang = Math.max(0, Math.ceil(maxBarIndex - lastIdx));
      const targetRightOffset =
        overhang > 0 ? Math.min(72, Math.max(38, overhang + 8)) : 16;

      const prevRightOffset = lastRightOffsetRef.current;
      if (targetRightOffset !== prevRightOffset) {
        lastRightOffsetRef.current = targetRightOffset;
        chart.applyOptions({
          timeScale: { rightOffset: targetRightOffset },
        });
      }

      // Restore visibleLogicalRange if adding/removing series nudged the timeScale,
      // expanding right padding when future drawings appear at the live right edge.
      if (savedRange) {
        const needsFutureReveal =
          targetRightOffset > prevRightOffset &&
          overhang > 0 &&
          savedRange.to >= lastIdx - 2 &&
          savedRange.to < lastIdx + targetRightOffset - 2;

        const desiredRange = needsFutureReveal
          ? {
              from:
                lastIdx +
                targetRightOffset -
                Math.max(20, savedRange.to - savedRange.from),
              to: lastIdx + targetRightOffset,
            }
          : savedRange;

        const afterRange = chart.timeScale().getVisibleLogicalRange();
        if (
          afterRange &&
          (Math.abs(afterRange.from - desiredRange.from) >= 0.05 ||
            Math.abs(afterRange.to - desiredRange.to) >= 0.05)
        ) {
          try {
            chart.timeScale().setVisibleLogicalRange(desiredRange);
          } catch {
            // Ignore
          }
        }
      }
    } finally {
      isSyncingRangeRef.current = false;
    }
  }, [overlayIndicators, labelAlign, activeTradePlan]);

  // Determine which oscillator pane is the bottom-most visible one (to show its time axis)
  const lastVisibleOscId = useMemo(() => {
    for (let i = oscillatorIndicators.length - 1; i >= 0; i--) {
      if (oscillatorIndicators[i].instance.visible) {
        return oscillatorIndicators[i].instance.instanceId;
      }
    }
    return null;
  }, [oscillatorIndicators]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0b0e14] overflow-hidden">
      {/* Main Candlestick + Overlay Pane */}
      <div className="relative flex-1 min-h-[200px] sm:min-h-[260px] w-full overflow-hidden">
        <div ref={mainContainerRef} className="w-full h-full" />

        {/* TradingView-style Floating Top-Left Legend */}
        <div className="pointer-events-none absolute top-1.5 sm:top-2 left-1.5 sm:left-2.5 z-10 flex flex-col gap-1 sm:gap-1.5 max-w-[calc(100%-164px)] sm:max-w-[calc(100%-220px)]">
          {/* OHLCV Row (isolated memo component subscribed to rAF HoverTimeStore) */}
          <MainOhlcvLegend
            pair={pair}
            timeframe={timeframe}
            displayMode={displayMode}
            candles={candles}
            hoverStore={hoverStore}
          />

          {/* Active Overlay Indicators Legend Rows */}
          {overlayIndicators.map((item) => (
            <div key={item.instance.instanceId} className="w-fit">
              <IndicatorLegendRow
                item={item}
                hoverStore={hoverStore}
                displayMode={displayMode}
                isOverlay={true}
                onToggleVisibility={onToggleVisibility}
                onOpenSettings={onOpenSettings}
                onOpenInEditor={onOpenInEditor}
                onRemoveIndicator={onRemoveIndicator}
              />
            </div>
          ))}
        </div>

        {/* Top-Right Chart Controls (Label Alignment Toggle + Fit All, left of price axis) */}
        <div className="absolute top-1.5 sm:top-2 right-[88px] sm:right-[92px] z-10 inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setLabelAlign((prev) => (prev === 'left' ? 'right' : 'left'))}
            data-testid="label-align-toggle"
            title={`Zone & line labels aligned ${labelAlign}. Click to move to the ${
              labelAlign === 'left' ? 'right' : 'left'
            } side.`}
            className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md bg-[#131722]/85 hover:bg-[#1e222d] border border-[#2a2e39] hover:border-slate-600 text-[10px] sm:text-[11px] font-medium text-slate-300 hover:text-slate-100 backdrop-blur-[2px] transition-colors cursor-pointer"
          >
            {labelAlign === 'left' ? (
              <AlignLeft className="w-3 h-3 text-cyan-400" />
            ) : (
              <AlignRight className="w-3 h-3 text-cyan-400" />
            )}
            <span className="font-mono-num">
              <span className="hidden sm:inline">Labels: </span>
              {labelAlign === 'left' ? 'L' : 'R'}
            </span>
          </button>

          {candles.length > 0 && (
            <button
              type="button"
              onClick={() => mainChartRef.current?.timeScale().fitContent()}
              data-testid="fit-all-btn"
              title={`Fit all ${candles.length.toLocaleString()} loaded bars into view`}
              className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md bg-[#131722]/85 hover:bg-[#1e222d] border border-[#2a2e39] hover:border-slate-600 text-[11px] font-medium text-slate-300 hover:text-slate-100 backdrop-blur-[2px] transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3 h-3 text-cyan-400" />
              <span className="hidden sm:inline">Fit All</span>
            </button>
          )}
        </div>

        {/* Live Multi-Timeframe Confluence HUD Strip (5m · 15m · 1h) */}
        {!activeTradePlan && (mtfConfluence || mtfLoading) && (
          <div
            data-testid="mtf-strip"
            className="absolute bottom-8 left-2 z-10 inline-flex flex-wrap items-center gap-1 px-2 py-1 rounded-lg bg-[#131722]/85 border border-[#2a2e39]/90 backdrop-blur-[3px] shadow-md max-w-[calc(100%-100px)]"
          >
            {mtfConfluence ? (
              <>
                {mtfConfluence.items.map((item) => {
                  const isActiveTf = item.timeframe === timeframe;
                  const toneClass =
                    item.bias === 'BULL'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                      : item.bias === 'BEAR'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35 hover:bg-rose-500/25'
                      : 'bg-slate-700/35 text-slate-300 border-slate-600/50 hover:bg-slate-700/55';
                  return (
                    <button
                      key={item.timeframe}
                      type="button"
                      onClick={() => onSelectTimeframe?.(item.timeframe)}
                      data-testid={`mtf-pill-${item.timeframe}`}
                      title={`${item.timeframe}: ${item.detail}`}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono-num font-semibold transition-colors cursor-pointer ${toneClass} ${
                        isActiveTf ? 'ring-1 ring-cyan-400/70' : ''
                      }`}
                    >
                      <span>{item.timeframe}</span>
                      <span className="opacity-90">{item.badge}</span>
                    </button>
                  );
                })}
                <span
                  className={`text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded border ${
                    mtfConfluence.overallBias === 'BULL'
                      ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
                      : mtfConfluence.overallBias === 'BEAR'
                      ? 'bg-rose-500/12 text-rose-300 border-rose-500/30'
                      : 'bg-slate-800/80 text-slate-400 border-slate-700'
                  }`}
                >
                  {mtfConfluence.overallBias === 'MIXED'
                    ? 'MIXED'
                    : `${mtfConfluence.alignedCount}/3 ${mtfConfluence.overallBias}`}
                </span>
                {mtfConfluence.warning && (
                  <span
                    className="hidden sm:inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35"
                    title={mtfConfluence.warning}
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[200px]">{mtfConfluence.warning}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono-num text-slate-400">
                <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                <span>MTF 5m · 15m · 1h...</span>
              </span>
            )}
          </div>
        )}

        {/* Loading Older History Pill */}
        {isLoadingMoreHistory && (
          <div className="pointer-events-none absolute bottom-3 left-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#131722]/90 border border-cyan-500/35 text-[11px] font-medium text-cyan-300 shadow-lg backdrop-blur-[2px]">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Loading older history...</span>
          </div>
        )}
      </div>

      {/* Synchronized Lower Oscillator Panes */}
      {oscillatorIndicators.map((item) => (
        <OscillatorPane
          key={item.instance.instanceId}
          item={item}
          isBottomPane={item.instance.instanceId === lastVisibleOscId}
          hoverStore={hoverStore}
          registerChart={registerChart}
          getMainLogicalRange={getMainLogicalRange}
          onLogicalRangeChange={handleLogicalRangeChange}
          onHoverTimeChange={handleHoverTimeChange}
          onToggleVisibility={onToggleVisibility}
          onOpenSettings={onOpenSettings}
          onOpenInEditor={onOpenInEditor}
          onRemoveIndicator={onRemoveIndicator}
        />
      ))}
    </div>
  );
});
TradingChart.displayName = 'TradingChart';
