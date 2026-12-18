/**
 * Pine Script Technical Analysis (ta.*) and Math (math.*) Library
 *
 * Implements bar-by-bar stateful technical analysis indicators matching
 * TradingView Pine Script v4/v5/v6 semantics. Every stateful call site
 * maintains its own history buffer keyed by a unique call-site key.
 */

import { OHLCVCandle } from '../types/chart';

export function isNa(v: unknown): boolean {
  return (
    v === null ||
    v === undefined ||
    (typeof v === 'number' && Number.isNaN(v))
  );
}

export function toNum(v: unknown): number {
  if (isNa(v)) return NaN;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isNaN(n) ? NaN : n;
  }
  return NaN;
}

export function toBool(v: unknown): boolean {
  if (isNa(v)) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  if (typeof v === 'string') return v.length > 0;
  return Boolean(v);
}

interface EmaState {
  prev: number;
  seedSum: number;
  seedCount: number;
  initialized: boolean;
}

interface SuperTrendState {
  prevUpper: number;
  prevLower: number;
  prevST: number;
  prevDir: number;
  prevAtr: number;
}

interface VwapState {
  lastDayKey: number;
  cumPV: number;
  cumV: number;
}

interface ValueWhenState {
  matches: number[];
}

/**
 * Per-execution stateful TA engine. Created fresh for each `executePineScript` run.
 */
export class TAEngine {
  private candles: OHLCVCandle[];
  private barIndex = 0;

  /** Generic numeric series buffers keyed by call-site ID */
  private seriesStore = new Map<string, number[]>();
  /** EMA / RMA recursive states */
  private emaStore = new Map<string, EmaState>();
  /** SuperTrend states */
  private stStore = new Map<string, SuperTrendState>();
  /** VWAP states */
  private vwapStore = new Map<string, VwapState>();
  /** Cumulative sum states */
  private cumStore = new Map<string, number>();
  /** valuewhen match history */
  private valueWhenStore = new Map<string, ValueWhenState>();
  /** barssince counter */
  private barsSinceStore = new Map<string, number>();

  constructor(candles: OHLCVCandle[]) {
    this.candles = candles;
  }

  public setBarIndex(idx: number): void {
    this.barIndex = idx;
  }

  public getBarIndex(): number {
    return this.barIndex;
  }

  public getCandle(offset = 0): OHLCVCandle | null {
    const idx = this.barIndex - offset;
    if (idx < 0 || idx >= this.candles.length) return null;
    return this.candles[idx];
  }

  private pushSeries(key: string, val: number): number[] {
    let arr = this.seriesStore.get(key);
    if (!arr) {
      arr = [];
      this.seriesStore.set(key, arr);
    }
    arr[this.barIndex] = val;
    return arr;
  }

  // -------------------------------------------------------------------------
  // Core Moving Averages
  // -------------------------------------------------------------------------

  public sma(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let sum = 0;
    for (let i = 0; i < len; i++) {
      const v = arr[this.barIndex - i];
      if (isNa(v)) return NaN;
      sum += v;
    }
    return sum / len;
  }

  public sum(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let total = 0;
    for (let i = 0; i < len; i++) {
      const v = arr[this.barIndex - i];
      if (isNa(v)) return NaN;
      total += v;
    }
    return total;
  }

  public ema(key: string, src: number, length: number): number {
    const len = Math.max(1, Math.floor(length));
    let state = this.emaStore.get(key);
    if (!state) {
      state = { prev: NaN, seedSum: 0, seedCount: 0, initialized: false };
      this.emaStore.set(key, state);
    }
    if (isNa(src)) return state.initialized ? state.prev : NaN;

    if (!state.initialized) {
      state.seedSum += src;
      state.seedCount += 1;
      if (state.seedCount < len) {
        return NaN;
      }
      state.prev = state.seedSum / len;
      state.initialized = true;
      return state.prev;
    }

    const alpha = 2 / (len + 1);
    state.prev = alpha * src + (1 - alpha) * state.prev;
    return state.prev;
  }

  public rma(key: string, src: number, length: number): number {
    const len = Math.max(1, Math.floor(length));
    let state = this.emaStore.get(key);
    if (!state) {
      state = { prev: NaN, seedSum: 0, seedCount: 0, initialized: false };
      this.emaStore.set(key, state);
    }
    if (isNa(src)) return state.initialized ? state.prev : NaN;

    if (!state.initialized) {
      state.seedSum += src;
      state.seedCount += 1;
      if (state.seedCount < len) {
        return NaN;
      }
      state.prev = state.seedSum / len;
      state.initialized = true;
      return state.prev;
    }

    const alpha = 1 / len;
    state.prev = alpha * src + (1 - alpha) * state.prev;
    return state.prev;
  }

  public wma(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let norm = 0;
    let sum = 0;
    for (let i = 0; i < len; i++) {
      const v = arr[this.barIndex - i];
      if (isNa(v)) return NaN;
      const weight = (len - i) * len;
      norm += weight;
      sum += v * weight;
    }
    return sum / norm;
  }

  public hma(key: string, src: number, length: number): number {
    const len = Math.max(1, Math.floor(length));
    const halfLen = Math.max(1, Math.floor(len / 2));
    const sqrtLen = Math.max(1, Math.floor(Math.sqrt(len)));
    const wmaHalf = this.wma(`${key}:h1`, src, halfLen);
    const wmaFull = this.wma(`${key}:h2`, src, len);
    const diff = 2 * wmaHalf - wmaFull;
    return this.wma(`${key}:h3`, diff, sqrtLen);
  }

  public vwma(key: string, src: number, length: number): number {
    const vol = this.candles[this.barIndex]?.volume ?? 0;
    const pv = this.sma(`${key}:pv`, src * vol, length);
    const v = this.sma(`${key}:v`, vol, length);
    if (isNa(pv) || isNa(v) || v === 0) return NaN;
    return pv / v;
  }

  // -------------------------------------------------------------------------
  // Volatility & Range
  // -------------------------------------------------------------------------

  public tr(handleNa = false): number {
    const c = this.candles[this.barIndex];
    if (!c) return NaN;
    if (this.barIndex === 0) {
      return handleNa ? c.high - c.low : NaN;
    }
    const prevClose = this.candles[this.barIndex - 1].close;
    return Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
  }

  public atr(key: string, length: number): number {
    const trueRange = this.tr(true);
    return this.rma(`${key}:atr`, trueRange, length);
  }

  public stdev(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let mean = 0;
    for (let i = 0; i < len; i++) {
      const v = arr[this.barIndex - i];
      if (isNa(v)) return NaN;
      mean += v;
    }
    mean /= len;
    let sumSq = 0;
    for (let i = 0; i < len; i++) {
      const diff = arr[this.barIndex - i] - mean;
      sumSq += diff * diff;
    }
    return Math.sqrt(sumSq / len);
  }

  public dev(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let mean = 0;
    for (let i = 0; i < len; i++) {
      const v = arr[this.barIndex - i];
      if (isNa(v)) return NaN;
      mean += v;
    }
    mean /= len;
    let sumAbs = 0;
    for (let i = 0; i < len; i++) {
      sumAbs += Math.abs(arr[this.barIndex - i] - mean);
    }
    return sumAbs / len;
  }

  public bb(
    key: string,
    src: number,
    length: number,
    mult: number
  ): [number, number, number] {
    const basis = this.sma(`${key}:basis`, src, length);
    const std = this.stdev(`${key}:std`, src, length);
    const d = mult * std;
    return [basis, basis + d, basis - d];
  }

  public kc(
    key: string,
    src: number,
    length: number,
    mult: number,
    useTrueRange = true
  ): [number, number, number] {
    const c = this.candles[this.barIndex];
    const ma = this.ema(`${key}:ma`, src, length);
    const rangeVal = useTrueRange ? this.tr(true) : c ? c.high - c.low : NaN;
    const rangeMa = this.ema(`${key}:rma`, rangeVal, length);
    return [ma, ma + rangeMa * mult, ma - rangeMa * mult];
  }

  public supertrend(
    key: string,
    factor: number,
    atrPeriod: number
  ): [number, number] {
    const c = this.candles[this.barIndex];
    if (!c) return [NaN, 1];
    const hl2 = (c.high + c.low) / 2;
    const atrVal = this.atr(`${key}:atr`, atrPeriod);

    let state = this.stStore.get(key);
    if (!state) {
      state = {
        prevUpper: NaN,
        prevLower: NaN,
        prevST: NaN,
        prevDir: 1,
        prevAtr: NaN,
      };
      this.stStore.set(key, state);
    }

    let upperBand = hl2 + factor * atrVal;
    let lowerBand = hl2 - factor * atrVal;

    const prevClose =
      this.barIndex > 0 ? this.candles[this.barIndex - 1].close : c.close;

    const prevLower = isNa(state.prevLower) ? 0 : state.prevLower;
    const prevUpper = isNa(state.prevUpper) ? 0 : state.prevUpper;

    if (!isNa(lowerBand)) {
      lowerBand =
        lowerBand > prevLower || prevClose < prevLower ? lowerBand : prevLower;
    }
    if (!isNa(upperBand)) {
      upperBand =
        upperBand < prevUpper || prevClose > prevUpper ? upperBand : prevUpper;
    }

    let direction: number;
    if (isNa(state.prevAtr)) {
      direction = 1;
    } else if (state.prevST === state.prevUpper) {
      direction = c.close > upperBand ? -1 : 1;
    } else {
      direction = c.close < lowerBand ? 1 : -1;
    }

    const st = direction === -1 ? lowerBand : upperBand;

    state.prevUpper = upperBand;
    state.prevLower = lowerBand;
    state.prevST = st;
    state.prevDir = direction;
    state.prevAtr = atrVal;

    return [st, direction];
  }

  // -------------------------------------------------------------------------
  // Momentum & Oscillators
  // -------------------------------------------------------------------------

  public rsi(key: string, src: number, length: number): number {
    const ch = this.change(`${key}:ch`, src, 1);
    const u = isNa(ch) ? NaN : Math.max(ch, 0);
    const d = isNa(ch) ? NaN : Math.max(-ch, 0);
    const avgU = this.rma(`${key}:u`, u, length);
    const avgD = this.rma(`${key}:d`, d, length);
    if (isNa(avgU) || isNa(avgD)) return NaN;
    if (avgD === 0) return 100;
    if (avgU === 0) return 0;
    const rs = avgU / avgD;
    return 100 - 100 / (1 + rs);
  }

  public macd(
    key: string,
    src: number,
    fastLen: number,
    slowLen: number,
    signalLen: number
  ): [number, number, number] {
    const fast = this.ema(`${key}:fast`, src, fastLen);
    const slow = this.ema(`${key}:slow`, src, slowLen);
    const macdLine = fast - slow;
    const signalLine = this.ema(`${key}:sig`, macdLine, signalLen);
    const hist = macdLine - signalLine;
    return [macdLine, signalLine, hist];
  }

  public stoch(
    key: string,
    src: number,
    high: number,
    low: number,
    length: number
  ): number {
    const hh = this.highest(`${key}:hh`, high, length);
    const ll = this.lowest(`${key}:ll`, low, length);
    if (isNa(hh) || isNa(ll) || hh === ll) return NaN;
    return (100 * (src - ll)) / (hh - ll);
  }

  public cci(key: string, src: number, length: number): number {
    const ma = this.sma(`${key}:ma`, src, length);
    const d = this.dev(`${key}:dev`, src, length);
    if (isNa(ma) || isNa(d) || d === 0) return NaN;
    return (src - ma) / (0.015 * d);
  }

  public mfi(key: string, src: number, length: number): number {
    const vol = this.candles[this.barIndex]?.volume ?? 0;
    const ch = this.change(`${key}:ch`, src, 1);
    const pos = isNa(ch) ? 0 : ch > 0 ? src * vol : 0;
    const neg = isNa(ch) ? 0 : ch < 0 ? src * vol : 0;
    const upper = this.sum(`${key}:pos`, pos, length);
    const lower = this.sum(`${key}:neg`, neg, length);
    if (isNa(upper) || isNa(lower)) return NaN;
    if (lower === 0) return 100;
    if (upper === 0) return 0;
    return 100 - 100 / (1 + upper / lower);
  }

  // -------------------------------------------------------------------------
  // Extrema, Regression, Pivots, Crosses, Series Utilities
  // -------------------------------------------------------------------------

  public highest(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let max = -Infinity;
    for (let i = 0; i < len; i++) {
      const v = arr[this.barIndex - i];
      if (isNa(v)) return NaN;
      if (v > max) max = v;
    }
    return max;
  }

  public lowest(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let min = Infinity;
    for (let i = 0; i < len; i++) {
      const v = arr[this.barIndex - i];
      if (isNa(v)) return NaN;
      if (v < min) min = v;
    }
    return min;
  }

  public change(key: string, src: number, length = 1): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len) return NaN;
    const prev = arr[this.barIndex - len];
    if (isNa(src) || isNa(prev)) return NaN;
    return src - prev;
  }

  public roc(key: string, src: number, length: number): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len) return NaN;
    const prev = arr[this.barIndex - len];
    if (isNa(src) || isNa(prev) || prev === 0) return NaN;
    return (100 * (src - prev)) / prev;
  }

  public crossover(key: string, a: number, b: number): boolean {
    const arrA = this.pushSeries(`${key}:a`, a);
    const arrB = this.pushSeries(`${key}:b`, b);
    if (this.barIndex < 1) return false;
    const prevA = arrA[this.barIndex - 1];
    const prevB = arrB[this.barIndex - 1];
    if (isNa(a) || isNa(b) || isNa(prevA) || isNa(prevB)) return false;
    return a > b && prevA <= prevB;
  }

  public crossunder(key: string, a: number, b: number): boolean {
    const arrA = this.pushSeries(`${key}:a`, a);
    const arrB = this.pushSeries(`${key}:b`, b);
    if (this.barIndex < 1) return false;
    const prevA = arrA[this.barIndex - 1];
    const prevB = arrB[this.barIndex - 1];
    if (isNa(a) || isNa(b) || isNa(prevA) || isNa(prevB)) return false;
    return a < b && prevA >= prevB;
  }

  public cross(key: string, a: number, b: number): boolean {
    const arrA = this.pushSeries(`${key}:a`, a);
    const arrB = this.pushSeries(`${key}:b`, b);
    if (this.barIndex < 1) return false;
    const prevA = arrA[this.barIndex - 1];
    const prevB = arrB[this.barIndex - 1];
    if (isNa(a) || isNa(b) || isNa(prevA) || isNa(prevB)) return false;
    return (a > b && prevA <= prevB) || (a < b && prevA >= prevB);
  }

  public linreg(key: string, src: number, length: number, offset = 0): number {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len - 1) return NaN;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumX2 = 0;
    for (let i = 0; i < len; i++) {
      const y = arr[this.barIndex - (len - 1 - i)];
      if (isNa(y)) return NaN;
      const x = i;
      sumX += x;
      sumY += y;
      sumXY += x * y;
      sumX2 += x * x;
    }
    const denom = len * sumX2 - sumX * sumX;
    if (denom === 0) return sumY / len;
    const slope = (len * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / len;
    return intercept + slope * (len - 1 - offset);
  }

  public pivothigh(
    key: string,
    src: number,
    leftBars: number,
    rightBars: number
  ): number {
    const arr = this.pushSeries(key, src);
    const left = Math.max(1, Math.floor(leftBars));
    const right = Math.max(1, Math.floor(rightBars));
    const pivotIdx = this.barIndex - right;
    if (pivotIdx < left) return NaN;
    const pivotVal = arr[pivotIdx];
    if (isNa(pivotVal)) return NaN;
    for (let i = pivotIdx - left; i <= this.barIndex; i++) {
      if (i === pivotIdx) continue;
      const v = arr[i];
      if (isNa(v) || v >= pivotVal) return NaN;
    }
    return pivotVal;
  }

  public pivotlow(
    key: string,
    src: number,
    leftBars: number,
    rightBars: number
  ): number {
    const arr = this.pushSeries(key, src);
    const left = Math.max(1, Math.floor(leftBars));
    const right = Math.max(1, Math.floor(rightBars));
    const pivotIdx = this.barIndex - right;
    if (pivotIdx < left) return NaN;
    const pivotVal = arr[pivotIdx];
    if (isNa(pivotVal)) return NaN;
    for (let i = pivotIdx - left; i <= this.barIndex; i++) {
      if (i === pivotIdx) continue;
      const v = arr[i];
      if (isNa(v) || v <= pivotVal) return NaN;
    }
    return pivotVal;
  }

  public vwap(key: string, src?: number): number {
    const c = this.candles[this.barIndex];
    if (!c) return NaN;
    const price = src !== undefined && !isNa(src) ? src : (c.high + c.low + c.close) / 3;
    const vol = c.volume;
    // Reset VWAP at UTC day boundary
    const dayKey = Math.floor(c.time / 86400);
    let state = this.vwapStore.get(key);
    if (!state || state.lastDayKey !== dayKey) {
      state = { lastDayKey: dayKey, cumPV: 0, cumV: 0 };
      this.vwapStore.set(key, state);
    }
    state.cumPV += price * vol;
    state.cumV += vol;
    return state.cumV === 0 ? price : state.cumPV / state.cumV;
  }

  public cum(key: string, src: number): number {
    const prev = this.cumStore.get(key) ?? 0;
    const next = isNa(src) ? prev : prev + src;
    this.cumStore.set(key, next);
    return next;
  }

  public valuewhen(
    key: string,
    condition: boolean,
    src: number,
    occurrence = 0
  ): number {
    let state = this.valueWhenStore.get(key);
    if (!state) {
      state = { matches: [] };
      this.valueWhenStore.set(key, state);
    }
    if (condition) {
      state.matches.push(src);
    }
    const occ = Math.max(0, Math.floor(occurrence));
    const idx = state.matches.length - 1 - occ;
    return idx >= 0 ? state.matches[idx] : NaN;
  }

  public barssince(key: string, condition: boolean): number {
    let prev = this.barsSinceStore.get(key);
    if (condition) {
      this.barsSinceStore.set(key, 0);
      return 0;
    }
    if (prev === undefined || Number.isNaN(prev)) {
      this.barsSinceStore.set(key, NaN);
      return NaN;
    }
    const next = prev + 1;
    this.barsSinceStore.set(key, next);
    return next;
  }

  public rising(key: string, src: number, length: number): boolean {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len || isNa(src)) return false;
    for (let i = 1; i <= len; i++) {
      const prev = arr[this.barIndex - i];
      if (isNa(prev) || src <= prev) return false;
    }
    return true;
  }

  public falling(key: string, src: number, length: number): boolean {
    const arr = this.pushSeries(key, src);
    const len = Math.max(1, Math.floor(length));
    if (this.barIndex < len || isNa(src)) return false;
    for (let i = 1; i <= len; i++) {
      const prev = arr[this.barIndex - i];
      if (isNa(prev) || src >= prev) return false;
    }
    return true;
  }
}
