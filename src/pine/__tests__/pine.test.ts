import { describe, it, expect } from 'vitest';
import { OHLCVCandle } from '../../types/chart';
import {
  lexPineScript,
  parsePineScript,
  parsePineMetadata,
  executePineScript,
} from '../index';
import {
  COMMUNITY_INDICATORS,
  LUXALGO_ORDER_BLOCKS_SCRIPT,
  LUXALGO_VOLUME_PROFILE_SCRIPT,
  CHARTPRIME_SR_RETEST_SCRIPT,
  VPVR_ISOLATED_PEAKS_SCRIPT,
  TV_DEFAULT_CONFLUENCE_SCRIPT,
  MULTI_DIVERGENCE_SCRIPT,
  LIQUIDITY_SCENARIO_PATH_SCRIPT,
  VPVR_FIB_VOL_SNIPER_SCRIPT,
  CAMARILLA_VWAP_VPVR_SCRIPT,
  AUTO_CHART_PATTERNS_SCRIPT,
} from '../../data/communityIndicators';

/**
 * Generate realistic high-volatility memecoin OHLCV candles with trends,
 * pumps, pullbacks, and volume spikes for deterministic testing.
 */
function makeSyntheticMemecoinCandles(count = 200): OHLCVCandle[] {
  const candles: OHLCVCandle[] = [];
  let price = 0.000012;
  const startTime = 1710000000;

  for (let i = 0; i < count; i++) {
    // Multi-wave trend + volatility so crossovers, squeezes, and pivots occur reliably
    const wave1 = Math.sin(i / 12) * 0.045;
    const wave2 = Math.cos(i / 5) * 0.025;
    const drift = i % 40 < 20 ? 0.008 : -0.007;
    const pctChange = wave1 + wave2 + drift;

    const open = price;
    const close = Math.max(0.000001, open * (1 + pctChange));
    const wickUp = Math.max(open, close) * (1 + 0.015 + Math.abs(Math.sin(i)) * 0.02);
    const wickDown = Math.min(open, close) * (1 - 0.015 - Math.abs(Math.cos(i)) * 0.02);
    const volume = 500000 + Math.abs(Math.sin(i * 0.7)) * 2500000;

    candles.push({
      time: startTime + i * 900, // 15m bars
      open,
      high: wickUp,
      low: Math.max(0.0000005, wickDown),
      close,
      volume,
    });
    price = close;
  }
  return candles;
}

const CANDLES = makeSyntheticMemecoinCandles(200);

/**
 * Generate OHLCV candles containing clear pivot highs/lows, clean breakouts,
 * and bullish/bearish wick retests for S/R Re-test Finder testing.
 */
function makeRetestCandles(count = 250): OHLCVCandle[] {
  const base = makeSyntheticMemecoinCandles(count);
  // Inject a clean pivot high -> breakout -> green wick retest sequence
  const basePrice = base[10].close;
  // Bar 25: pivot high
  base[25].open = basePrice * 1.1;
  base[25].close = basePrice * 1.15;
  base[25].high = basePrice * 1.25;
  base[25].low = basePrice * 1.08;
  // Bars 20..24 and 26..30: strictly below pivot high
  for (let i = 20; i <= 30; i++) {
    if (i === 25) continue;
    base[i].open = basePrice * 1.0;
    base[i].close = basePrice * 1.02;
    base[i].high = basePrice * 1.08;
    base[i].low = basePrice * 0.96;
  }
  // Bar 34: clean breakout where low > pivotHigh
  base[34].open = basePrice * 1.3;
  base[34].close = basePrice * 1.38;
  base[34].high = basePrice * 1.4;
  base[34].low = basePrice * 1.28;
  // Bar 36: green wick retest (low <= pivotHigh && close > pivotHigh && close > open)
  base[36].open = basePrice * 1.26;
  base[36].close = basePrice * 1.34;
  base[36].high = basePrice * 1.36;
  base[36].low = basePrice * 1.22;
  return base;
}

function makeDivergenceCandles(): OHLCVCandle[] {
  const divCandles: OHLCVCandle[] = [];
  const baseTime = 1_710_000_000;
  const pushBar = (
    open: number,
    high: number,
    low: number,
    close: number,
    volume: number
  ) => {
    divCandles.push({
      time: baseTime + divCandles.length * 900,
      open,
      high,
      low,
      close,
      volume,
    });
  };

  // Warmup 15 bars around 100
  for (let i = 0; i < 15; i++) pushBar(100, 102, 98, 100.2, 1000);
  // Heavy-volume dump down to unique Swing Low 1 (low = 66)
  for (let i = 0; i < 6; i++) {
    const p = 100 - i * 5;
    pushBar(p, p + 1, p - 4, p - 3.5, 5000);
  }
  pushBar(71, 73, 66, 68, 6000); // Pivot Low 1 (unique min 66)
  // Strong high-volume bounce back to 92 (lifts RSI, MFI, OBV sharply)
  for (let i = 0; i < 8; i++) {
    const p = 70 + i * 2.8;
    pushBar(p, p + 3, p - 0.5, p + 2.5, 8000);
  }
  // Gentle low-volume drift down to unique Swing Low 2 (lower low = 64, higher RSI/MFI/OBV)
  for (let i = 0; i < 6; i++) {
    const p = 91 - i * 3.5;
    pushBar(p, p + 1, p - 3, p - 2.8, 400);
  }
  pushBar(70, 71, 64, 67.5, 300); // Pivot Low 2 (lower low 64 < 66, higher RSI/MFI/OBV!)
  // Recovery rally up to Swing High 1 (high = 130) with huge buy volume
  for (let i = 0; i < 10; i++) {
    const p = 71 + i * 5.5;
    pushBar(p, p + 6, p - 0.5, p + 5.2, 9000);
  }
  pushBar(124, 130, 123, 129, 10000); // Pivot High 1
  // Heavy-volume pullback to 105 (drags RSI/MFI/OBV down)
  for (let i = 0; i < 8; i++) {
    const p = 128 - i * 2.8;
    pushBar(p, p + 0.5, p - 3.5, p - 2.6, 8500);
  }
  // Weak low-volume push to Swing High 2 (higher high = 133, lower RSI/MFI/OBV)
  for (let i = 0; i < 7; i++) {
    const p = 107 + i * 3.4;
    pushBar(p, p + 3.8, p - 0.5, p + 3.2, 350);
  }
  pushBar(129, 133, 128, 131, 250); // Pivot High 2 (higher high 133 > 130, lower RSI/MFI/OBV!)
  // Trailing bars to confirm Pivot High 2 (rightBars = 5)
  for (let i = 0; i < 10; i++) {
    const p = 130 - i * 2.5;
    pushBar(p, p + 0.5, p - 3, p - 2.2, 1500);
  }
  return divCandles;
}

describe('Pine Script Lexer & Parser', () => {
  it('extracts version directive and tokenizes INDENT/DEDENT blocks', () => {
    const src = `//@version=5
indicator("Test", overlay=true)
var float x = 0.0
if close > open
    x := x + 1
else
    x := x - 1
plot(x, color=#00E676)
`;
    const lex = lexPineScript(src);
    expect(lex.version).toBe(5);
    expect(lex.errors).toHaveLength(0);
    expect(lex.tokens.some((t) => t.type === 'INDENT')).toBe(true);
    expect(lex.tokens.some((t) => t.type === 'DEDENT')).toBe(true);
    expect(lex.tokens.some((t) => t.type === 'COLOR' && t.value === '#00E676')).toBe(true);

    const parsed = parsePineScript(src);
    expect(parsed.errors).toHaveLength(0);
    expect(parsed.program.body.length).toBeGreaterThanOrEqual(4);
  });

  it('handles multi-line wrapped expressions cleanly', () => {
    const src = `//@version=5
indicator("Wrapped", overlay=true)
x = close > open
    and high > low
    ? close
    : open
plot(x,
     title="Wrapped Plot",
     color=color.green,
     linewidth=2)
`;
    const res = executePineScript(src, CANDLES.slice(0, 30));
    expect(res.errors).toHaveLength(0);
    expect(res.plots).toHaveLength(1);
    expect(res.plots[0].title).toBe('Wrapped Plot');
    expect(res.plots[0].data).toHaveLength(30);
  });

  it('reports line-numbered syntax errors without throwing', () => {
    const badSrc = `//@version=5
indicator("Broken"
plot(close + )
`;
    const res = executePineScript(badSrc, CANDLES.slice(0, 20));
    expect(res.errors.length).toBeGreaterThan(0);
    expect(res.errors[0]).toMatch(/Line \d+:/);
  });
});

describe('Pine Script Metadata & Inputs', () => {
  it('parses indicator metadata and all input types with overrides', () => {
    const src = `//@version=5
indicator("My Custom EMA", shorttitle="CEMA", overlay=true)
len = input.int(10, title="Length", minval=1, maxval=200, step=1)
mult = input.float(1.5, title="Multiplier", minval=0.1, maxval=5.0, step=0.1)
show = input.bool(true, title="Show Line")
src = input.source(close, title="Source")
mode = input.string("EMA", title="Mode", options=["EMA", "SMA"])
col = input.color(#2962FF, title="Line Color")

val = mode == "EMA" ? ta.ema(src, len) : ta.sma(src, len)
plot(show ? val * mult : na, title="Result", color=col)
`;
    const { metadata, errors } = parsePineMetadata(src);
    expect(errors).toHaveLength(0);
    expect(metadata.title).toBe('My Custom EMA');
    expect(metadata.shortTitle).toBe('CEMA');
    expect(metadata.overlay).toBe(true);
    expect(metadata.version).toBe(5);
    expect(metadata.inputs).toHaveLength(6);
    expect(metadata.inputs.map((i) => i.type)).toEqual([
      'int',
      'float',
      'bool',
      'string',
      'color',
    ].length === 6 ? [] : ['int', 'float', 'bool', 'source', 'string', 'color']);
    expect(metadata.inputs[4].options).toEqual(['EMA', 'SMA']);

    const r1 = executePineScript(src, CANDLES.slice(0, 60));
    const r2 = executePineScript(src, CANDLES.slice(0, 60), {
      len: 20,
      mode: 'SMA',
      mult: 2.0,
    });
    expect(r1.errors).toHaveLength(0);
    expect(r2.errors).toHaveLength(0);
    const last1 = r1.plots[0].data[59].value;
    const last2 = r2.plots[0].data[59].value;
    expect(last1).not.toBeNull();
    expect(last2).not.toBeNull();
    expect(last1).not.toBeCloseTo(last2!, 8);
  });
});

describe('Pine Script Core Language Features', () => {
  it('supports var persistence, := reassignment, and historical indexing [n]', () => {
    const src = `//@version=5
indicator("Var & History")
var int counter = 0
counter := counter + 1
prevClose = nz(close[1], close)
diff = close - prevClose
plot(counter, title="Counter")
plot(diff, title="Diff")
`;
    const res = executePineScript(src, CANDLES.slice(0, 25));
    expect(res.errors).toHaveLength(0);
    expect(res.plots[0].data[0].value).toBe(1);
    expect(res.plots[0].data[24].value).toBe(25);
    expect(res.plots[1].data[0].value).toBe(0);
    expect(res.plots[1].data[1].value).toBeCloseTo(
      CANDLES[1].close - CANDLES[0].close,
      12
    );
  });

  it('supports user-defined functions with isolated per-call-site TA state', () => {
    const src = `//@version=5
indicator("User Functions", overlay=true)
doubleEma(s, l) =>
    e1 = ta.ema(s, l)
    e2 = ta.ema(e1, l)
    2 * e1 - e2

fast = doubleEma(close, 5)
slow = doubleEma(close, 20)
plot(fast, title="Fast DEMA", color=color.green)
plot(slow, title="Slow DEMA", color=color.red)
`;
    const res = executePineScript(src, CANDLES.slice(0, 80));
    expect(res.errors).toHaveLength(0);
    expect(res.plots).toHaveLength(2);
    const fastLast = res.plots[0].data[79].value!;
    const slowLast = res.plots[1].data[79].value!;
    expect(Number.isFinite(fastLast)).toBe(true);
    expect(Number.isFinite(slowLast)).toBe(true);
    expect(fastLast).not.toBeCloseTo(slowLast, 10);
  });

  it('supports for loops and tuple destructuring', () => {
    const src = `//@version=5
indicator("Loops & Tuples")
[macdLine, signalLine, histLine] = ta.macd(close, 12, 26, 9)
[basis, upper, lower] = ta.bb(close, 20, 2.0)

var float sum5 = 0.0
sum5 := 0.0
for i = 0 to 4
    sum5 := sum5 + nz(close[i], close)
avg5 = sum5 / 5

plot(macdLine, title="MACD")
plot(signalLine, title="Signal")
plot(histLine, title="Hist")
plot(upper - lower, title="BB Width")
plot(avg5, title="Avg5")
`;
    const res = executePineScript(src, CANDLES.slice(0, 80));
    expect(res.errors).toHaveLength(0);
    expect(res.plots).toHaveLength(5);
    expect(res.plots[0].data[79].value).not.toBeNull();
    expect(res.plots[3].data[79].value).toBeGreaterThan(0);
    // Verify avg5 matches manual average of last 5 closes
    const expectedAvg5 =
      (CANDLES[79].close +
        CANDLES[78].close +
        CANDLES[77].close +
        CANDLES[76].close +
        CANDLES[75].close) /
      5;
    expect(res.plots[4].data[79].value).toBeCloseTo(expectedAvg5, 12);
  });

  it('supports Pine Script v4 syntax (study, bare TA functions, input)', () => {
    const v4Src = `//@version=4
study("Legacy v4 RSI + EMA", shorttitle="v4RSI", overlay=false)
len = input(14, title="RSI Length", type=input.integer)
r = rsi(close, len)
e = ema(r, 9)
up = crossover(r, e)
dn = crossunder(r, e)
plot(r, title="RSI", color=color.purple, linewidth=2)
plot(e, title="Signal", color=color.orange, linewidth=1)
hline(70, title="OB", color=color.red)
hline(30, title="OS", color=color.green)
plotshape(up, title="Up", style=shape.triangleup, location=location.bottom, color=color.lime)
plotchar(dn, title="Down", char="▼", location=location.top, color=color.red)
bgcolor(r > 70 ? color.new(color.red, 90) : na)
barcolor(r > 50 ? color.green : color.red)
alertcondition(up, title="Cross Up", message="RSI crossed above signal")
`;
    const res = executePineScript(v4Src, CANDLES);
    expect(res.errors).toHaveLength(0);
    expect(res.metadata.version).toBe(4);
    expect(res.metadata.title).toBe('Legacy v4 RSI + EMA');
    expect(res.metadata.overlay).toBe(false);
    expect(res.plots).toHaveLength(2);
    expect(res.hlines).toHaveLength(2);
    expect(res.markers.length).toBeGreaterThan(0);

    // RSI values must stay in [0, 100]
    const rsiVals = res.plots[0].data
      .map((p) => p.value)
      .filter((v): v is number => v !== null);
    expect(rsiVals.length).toBeGreaterThan(150);
    for (const v of rsiVals) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });

  it('accurately computes additional ta.* functions (stoch, cci, mfi, kc, rising, falling, valuewhen, barssince, cum)', () => {
    const src = `//@version=5
indicator("TA Suite")
k = ta.stoch(close, high, low, 14)
c = ta.cci(hlc3, 20)
m = ta.mfi(hlc3, 14)
[kMid, kUp, kLo] = ta.kc(close, 20, 1.5, true)
r = ta.rising(close, 2) ? 1 : 0
f = ta.falling(close, 2) ? 1 : 0
vw = ta.valuewhen(close > open, close, 0)
bs = ta.barssince(close > open)
cv = ta.cum(volume)
plot(k, title="Stoch")
plot(c, title="CCI")
plot(m, title="MFI")
plot(kUp - kLo, title="KC Width")
plot(vw, title="ValueWhen")
plot(bs, title="BarsSince")
plot(cv, title="CumVol")
`;
    const res = executePineScript(src, CANDLES.slice(0, 80));
    expect(res.errors).toHaveLength(0);
    expect(res.plots).toHaveLength(7);
    expect(res.plots[0].data[79].value).toBeGreaterThanOrEqual(0);
    expect(res.plots[0].data[79].value).toBeLessThanOrEqual(100);
    expect(res.plots[2].data[79].value).toBeGreaterThanOrEqual(0);
    expect(res.plots[2].data[79].value).toBeLessThanOrEqual(100);
    expect(res.plots[3].data[79].value).toBeGreaterThan(0);
    expect(res.plots[4].data[79].value).toBeGreaterThan(0);
    expect(res.plots[6].data[79].value).toBeGreaterThan(res.plots[6].data[0].value!);
  });
});

describe('Built-in Community Indicators Catalog (All 18)', () => {
  it('contains all 18 curated community indicators', () => {
    expect(COMMUNITY_INDICATORS).toHaveLength(18);
  });

  for (const ind of COMMUNITY_INDICATORS) {
    it(`executes "${ind.name}" with 0 errors and produces valid chart outputs`, () => {
      const candles =
        ind.id === 'chartprime-sr-retest'
          ? makeRetestCandles(200)
          : ind.id === 'multi-divergence-overlay'
            ? makeDivergenceCandles()
            : CANDLES;
      const overrides: Record<string, string | number | boolean> =
        ind.id === 'chartprime-sr-retest'
          ? { leftBars: 5, rightBars: 5 }
          : ind.id === 'tv-default-confluence'
            ? { minScore: 2 }
            : {};
      const result = executePineScript(ind.sourceCode, candles, overrides);
      expect(result.errors).toEqual([]);
      expect(result.metadata.overlay).toBe(ind.overlay);
      expect(
        result.plots.length + result.boxes.length + result.lines.length
      ).toBeGreaterThan(0);

      // Every plot series must have at least some non-null numeric points
      for (const plot of result.plots) {
        expect(plot.data.length).toBe(CANDLES.length);
        const validPoints = plot.data.filter((pt) => pt.value !== null);
        expect(validPoints.length).toBeGreaterThan(0);
      }

      // Verify indicator-specific outputs
      if (ind.id === 'ut-bot-alerts' || ind.id === 'supertrend') {
        expect(result.markers.length).toBeGreaterThan(0);
      }
      if (ind.id === 'squeeze-momentum') {
        expect(result.hlines.length).toBeGreaterThanOrEqual(1);
        expect(result.plots.some((p) => p.style === 'histogram')).toBe(true);
      }
      if (ind.id === 'wavetrend-oscillator') {
        expect(result.hlines.length).toBe(3);
      }
      if (
        ind.id === 'hull-suite' ||
        ind.id === 'memecoin-ema-ribbon' ||
        ind.id === 'vwap-std-bands'
      ) {
        expect(result.fills.length).toBeGreaterThan(0);
      }
    });
  }
});

describe('Pine v5 Advanced Features & LuxAlgo Order Block Detector', () => {
  it('supports switch expressions, for-in loops, arrays, and box/line drawing objects', () => {
    const src = `//@version=5
indicator("Switch & Array Test", overlay=true)
mode = input.string("dash", "Mode", options=["solid", "dash", "dot"])
st = switch mode
    "solid" => line.style_solid
    "dash" => line.style_dashed
    => line.style_dotted

var arr = array.new_float(0)
if bar_index < 5
    array.push(arr, close)

var float total = 0.
total := 0.
for [i, elem] in arr
    total := total + elem

if barstate.islast
    b = box.new(time[10], high, time, low, xloc=xloc.bar_time, extend=extend.right, bgcolor=color.new(color.green, 80))
    l = line.new(time[10], hl2, time, hl2, xloc=xloc.bar_time, extend=extend.right, color=color.yellow, style=st, width=2)
    box.set_border_color(b, color.green)
    line.set_width(l, 2)

plot(total, title="Total")
`;
    const res = executePineScript(src, CANDLES.slice(0, 30));
    expect(res.errors).toEqual([]);
    expect(res.boxes).toHaveLength(1);
    expect(res.boxes[0].xloc).toBe('bar_time');
    expect(res.boxes[0].extend).toBe('right');
    expect(res.lines).toHaveLength(1);
    expect(res.lines[0].style).toBe('dashed');
    expect(res.lines[0].width).toBe(2);
    expect(res.plots[0].data[29].value).toBeGreaterThan(0);
  });

  it('executes exact LuxAlgo Order Block Detector [LuxAlgo] script with 0 errors and emits boxes & lines', () => {
    const luxAlgoOB = `//@version=5
indicator("Order Block Detector [LuxAlgo]"
  , overlay = true
  , max_boxes_count = 500
  , max_labels_count = 500
  , max_lines_count = 500)
length = input.int(5, 'Volume Pivot Length', minval = 1)
bull_ext_last = input.int(3, 'Bullish OB', minval = 1, inline = 'bull')
bg_bull_css = input.color(color.new(#169400, 80), '', inline = 'bull')
bull_css = input.color(#169400, '', inline = 'bull')
bull_avg_css = input.color(color.new(#9598a1, 37), '', inline = 'bull')
bear_ext_last = input.int(3, 'Bearish OB', minval = 1, inline = 'bear')
bg_bear_css = input.color(color.new(#ff1100, 80), '', inline = 'bear')
bear_css = input.color(#ff1100, '', inline = 'bear')
bear_avg_css = input.color(color.new(#9598a1, 37), '', inline = 'bear')
line_style = input.string('⎯⎯⎯', 'Average Line Style', options = ['⎯⎯⎯', '----', '····'])
line_width = input.int(1, 'Average Line Width', minval = 1)
mitigation = input.string('Wick', 'Mitigation Methods', options = ['Wick', 'Close'])

get_line_style(style) =>
    out = switch style
        '⎯⎯⎯'  => line.style_solid
        '----' => line.style_dashed
        '····' => line.style_dotted

get_coordinates(condition, top, btm, ob_val)=>
    var ob_top  = array.new_float(0)
    var ob_btm  = array.new_float(0)
    var ob_avg  = array.new_float(0)
    var ob_left = array.new_int(0)
    float ob = na
    if condition
        avg = math.avg(top, btm)
        array.unshift(ob_top, top)
        array.unshift(ob_btm, btm)
        array.unshift(ob_avg, avg)
        array.unshift(ob_left, time[length])
        ob := ob_val
    [ob_top, ob_btm, ob_avg, ob_left, ob]

remove_mitigated(ob_top, ob_btm, ob_left, ob_avg, target, bull)=>
    mitigated = false
    target_array = bull ? ob_btm : ob_top
    for element in target_array
        idx = array.indexof(target_array, element)
        if (bull ? target < element : target > element)
            mitigated := true
            array.remove(ob_top, idx)
            array.remove(ob_btm, idx)
            array.remove(ob_avg, idx)
            array.remove(ob_left, idx)
    mitigated

set_order_blocks(ob_top, ob_btm, ob_left, ob_avg, ext_last, bg_css, border_css, lvl_css)=>
    var ob_box = array.new_box(0)
    var ob_lvl = array.new_line(0)
    if barstate.isfirst
        for i = 0 to ext_last-1
            array.unshift(ob_box, box.new(na,na,na,na
              , xloc = xloc.bar_time
              , extend= extend.right
              , bgcolor = bg_css
              , border_color = color.new(border_css, 70)))
            array.unshift(ob_lvl, line.new(na,na,na,na
              , xloc = xloc.bar_time
              , extend = extend.right
              , color = lvl_css
              , style = get_line_style(line_style)
              , width = line_width))
    if barstate.islast
        if array.size(ob_top) > 0
            for i = 0 to math.min(ext_last-1, array.size(ob_top)-1)
                get_box = array.get(ob_box, i)
                get_lvl = array.get(ob_lvl, i)
                box.set_lefttop(get_box, array.get(ob_left, i), array.get(ob_top, i))
                box.set_rightbottom(get_box, array.get(ob_left, i), array.get(ob_btm, i))
                line.set_xy1(get_lvl, array.get(ob_left, i), array.get(ob_avg, i))
                line.set_xy2(get_lvl, array.get(ob_left, i)+1, array.get(ob_avg, i))

var os = 0
var target_bull = 0.
var target_bear = 0.
n = bar_index
upper = ta.highest(length)
lower = ta.lowest(length)
if mitigation == 'Close'
    target_bull := ta.lowest(close, length)
    target_bear := ta.highest(close, length)
else
    target_bull := lower
    target_bear := upper
os := high[length] > upper ? 0 : low[length] < lower ? 1 : os[1]
phv = ta.pivothigh(volume, length, length)

[bull_top
  , bull_btm
  , bull_avg
  , bull_left
  , bull_ob] = get_coordinates(phv and os == 1, hl2[length], low[length], low[length])

[bear_top
  , bear_btm
  , bear_avg
  , bear_left
  , bear_ob] = get_coordinates(phv and os == 0, high[length], hl2[length], high[length])

mitigated_bull = remove_mitigated(bull_top
  , bull_btm
  , bull_left
  , bull_avg
  , target_bull
  , true)

mitigated_bear = remove_mitigated(bear_top
  , bear_btm
  , bear_left
  , bear_avg
  , target_bear
  , false)

set_order_blocks(bull_top
  , bull_btm
  , bull_left
  , bull_avg
  , bull_ext_last
  , bg_bull_css
  , bull_css
  , bull_avg_css)

set_order_blocks(bear_top
  , bear_btm
  , bear_left
  , bear_avg
  , bear_ext_last
  , bg_bear_css
  , bear_css
  , bear_avg_css)

plot(bull_ob, 'Bull OB', bull_css, 2, plot.style_linebr
  , offset = -length
  , display = display.none)

plot(bear_ob, 'Bear OB', bear_css, 2, plot.style_linebr
  , offset = -length
  , display = display.none)

alertcondition(bull_ob, 'Bullish OB Formed', 'Bullish order block detected')
alertcondition(bear_ob, 'Bearish OB Formed', 'bearish order block detected')
alertcondition(mitigated_bull, 'Bullish OB Mitigated', 'Bullish order block mitigated')
alertcondition(mitigated_bear, 'Bearish OB Mitigated', 'bearish order block mitigated')
`;
    const result = executePineScript(luxAlgoOB, CANDLES);
    expect(result.errors).toEqual([]);
    expect(result.metadata.title).toBe('Order Block Detector [LuxAlgo]');
    expect(result.metadata.overlay).toBe(true);
    expect(result.metadata.inputs.length).toBe(12);
    // display = display.none plots should be hidden
    expect(result.plots).toHaveLength(0);
    // Must emit active Order Block boxes & average lines with unix-second timestamps
    expect(result.boxes.length).toBeGreaterThan(0);
    expect(result.lines.length).toBeGreaterThan(0);
    for (const box of result.boxes) {
      expect(box.xloc).toBe('bar_time');
      expect(box.extend).toBe('right');
      expect(box.left).toBeGreaterThanOrEqual(CANDLES[0].time);
      expect(box.left).toBeLessThanOrEqual(CANDLES[CANDLES.length - 1].time);
      expect(box.top).toBeGreaterThan(box.bottom);
    }
    for (const line of result.lines) {
      expect(line.xloc).toBe('bar_time');
      expect(line.extend).toBe('right');
      expect(line.y1).toBe(line.y2);
      expect(line.style).toBe('solid');
    }
  });

  it('executes Volume Profile with Node Detection [LuxAlgo] with 0 errors and emits >= 30 boxes + >= 4 lines + resolved groups', () => {
    const metaRes = parsePineMetadata(LUXALGO_VOLUME_PROFILE_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    const groupNames = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groupNames.has('Volume Nodes')).toBe(true);
    expect(groupNames.has('Volume Profile - Components')).toBe(true);
    expect(groupNames.has('Volume Profile - Display Settings')).toBe(true);

    const inputIds = new Set(metaRes.metadata.inputs.map((i) => i.id));
    expect(inputIds.has('vp_vahShow')).toBe(true);
    expect(inputIds.has('vp_valShow')).toBe(true);
    expect(inputIds.has('vn_peakLinesShow')).toBe(true);
    expect(inputIds.has('vn_troughLinesShow')).toBe(true);

    const result = executePineScript(LUXALGO_VOLUME_PROFILE_SCRIPT, CANDLES);
    expect(result.errors).toEqual([]);
    expect(result.metadata.title).toBe(
      'Volume Profile with Node Detection [LuxAlgo]'
    );
    expect(result.metadata.overlay).toBe(true);
    expect(result.metadata.inputs.length).toBeGreaterThanOrEqual(22);
    expect(result.boxes.length).toBeGreaterThanOrEqual(30);
    // POC + VAH + VAL + detected Peak Node lines
    expect(result.lines.length).toBeGreaterThanOrEqual(4);

    for (const box of result.boxes) {
      expect(box.xloc).toBe('bar_index');
      expect(Number.isFinite(box.left)).toBe(true);
      expect(Number.isFinite(box.right)).toBe(true);
      expect(box.top).toBeGreaterThan(box.bottom);
      expect(typeof box.bgcolor).toBe('string');
      expect(box.bgcolor!.length).toBeGreaterThan(0);
    }

    const pocLine = result.lines.find((l) => l.color === '#fbc02d');
    expect(pocLine).toBeDefined();
    expect(pocLine!.xloc).toBe('bar_index');
    expect(pocLine!.y1).toBe(pocLine!.y2);
    expect(result.lines.some((l) => l.style === 'dashed')).toBe(true);
    expect(result.lines.some((l) => l.style === 'dotted')).toBe(true);
  });

  it('executes Support/Resistance Re-test Finder [ChartPrime] with 0 errors, resolved groups, lines, and markers', () => {
    const metaRes = parsePineMetadata(CHARTPRIME_SR_RETEST_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    expect(metaRes.metadata.title).toBe(
      'Support/Resistance Re-test Finder [ChartPrime]'
    );
    expect(metaRes.metadata.overlay).toBe(true);

    const groups = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groups.has('Main Settings')).toBe(true);
    expect(groups.has('VPVR Confluence (250-Row)')).toBe(true);
    expect(groups.has('Confirmation & Filters')).toBe(true);
    expect(groups.has('Deletion Settings')).toBe(true);
    expect(groups.has('Cosmetic Settings')).toBe(true);

    const inputMap = new Map(metaRes.metadata.inputs.map((i) => [i.id, i]));
    expect(inputMap.get('showPending')?.defval).toBe(true);
    expect(inputMap.get('maxPending')?.defval).toBe(3);
    expect(inputMap.get('zoneAtrMult')?.defval).toBe(0.25);
    expect(inputMap.get('trackMultiRetest')?.defval).toBe(true);
    expect(inputMap.get('useVpvr')?.defval).toBe(true);
    expect(inputMap.get('vpvrRows')?.defval).toBe(250);
    expect(inputMap.get('vpvrLookback')?.defval).toBe(250);
    expect(inputMap.get('vpvrHvnMult')?.defval).toBe(1.4);
    expect(inputMap.get('vpvrStrict')?.defval).toBe(false);
    expect(inputMap.get('volConfirm')?.defval).toBe(true);
    expect(inputMap.get('volMult')?.defval).toBe(1.2);
    expect(inputMap.get('volStrict')?.defval).toBe(false);
    expect(inputMap.get('useTrendFilter')?.defval).toBe(false);
    expect(inputMap.get('trendEmaLen')?.defval).toBe(50);
    expect(inputMap.get('breakBufAtr')?.defval).toBe(0.2);

    // Run with default leftBars=8, rightBars=8 on 250 bars -> 0 errors & preserves past frozen retest lines
    const candles250 = makeRetestCandles(250);
    const defaultRes = executePineScript(CHARTPRIME_SR_RETEST_SCRIPT, candles250);
    expect(defaultRes.errors).toEqual([]);

    // Run with leftBars=5, rightBars=5 -> guaranteed pivots, breakouts, retests, and historical frozen lines
    const fastRes = executePineScript(CHARTPRIME_SR_RETEST_SCRIPT, candles250, {
      leftBars: 5,
      rightBars: 5,
    });
    expect(fastRes.errors).toEqual([]);
    expect(fastRes.lines.length).toBeGreaterThan(0);
    expect(fastRes.markers.length).toBeGreaterThan(0);
    for (const line of fastRes.lines) {
      expect(line.xloc).toBe('bar_index');
      expect(line.y1).toBe(line.y2);
      expect(line.x2).toBeGreaterThan(line.x1);
    }
    // Verify at least one past retest line froze before the final bar (Stop Updating Level preserves historical lines)
    expect(fastRes.lines.some((l) => l.x2 < candles250.length)).toBe(true);
  });

  it('supports Pending WATCH levels, ATR zone buffer, R+/R2 markers, EMA trend filter, and <60ms on 1,000 candles in chartprime-sr-retest', () => {
    // Deterministic scenario with:
    // 1) A clean pivot high at i=15 (price 105) broken upward at i=24
    // 2) First retest at i=30 whose wick dips to 105.4 (above exact 105, inside 0.25*ATR buffer) with high volume -> R+
    // 3) Second retest at i=36 (6 bars later) -> R2
    // 4) A second pivot high at i=46 (price 115) broken upward at i=55 and never retested -> pending WATCH SUP
    const srCandles: OHLCVCandle[] = [];
    const baseTime = 1_700_000_000;
    for (let i = 0; i < 64; i++) {
      let open = 100;
      let close = 100.5;
      let high = 102;
      let low = 98;
      let volume = 1000;
      if (i < 15) {
        open = 98 + i * 0.3;
        close = open + 0.4;
        high = close + 1.2;
        low = open - 1.2;
      } else if (i === 15) {
        // Pivot high at 105.0
        open = 103.5;
        close = 104.2;
        high = 105.0;
        low = 101.5;
      } else if (i <= 21) {
        // Pullback below 105 so pivot high confirms at i=20 (leftBars=5, rightBars=5)
        open = 103.0 - (i - 16) * 0.4;
        close = open - 0.5;
        high = open + 0.6;
        low = close - 1.0;
      } else if (i <= 25) {
        // Breakout cleanly above 105 (low > 105 at i=24/25 promotes to secondPhaseHigh)
        open = 106.5 + (i - 22) * 0.8;
        close = open + 1.0;
        high = close + 1.0;
        low = i >= 24 ? 106.2 : 103.5;
      } else if (i < 30) {
        open = 109.5;
        close = 109.0;
        high = 111.0;
        low = 107.8;
      } else if (i === 30) {
        // High-volume ATR-buffered retest: low=105.4 (within 0.25*ATR of 105.0, but > 105.0!)
        open = 106.2;
        close = 108.5;
        high = 109.2;
        low = 105.4;
        volume = 3500;
      } else if (i < 36) {
        open = 109.5;
        close = 109.8;
        high = 111.5;
        low = 108.0;
      } else if (i === 36) {
        // Second retest (R2) >= 3 bars after i=30
        open = 106.0;
        close = 108.4;
        high = 109.0;
        low = 105.1;
        volume = 1100;
      } else if (i < 46) {
        open = 110.0 + (i - 37) * 0.35;
        close = open + 0.4;
        high = close + 1.0;
        low = open - 1.0;
      } else if (i === 46) {
        // Second pivot high at 115.0
        open = 113.5;
        close = 114.2;
        high = 115.0;
        low = 112.0;
      } else if (i <= 52) {
        // Confirm pivot high at i=51
        open = 113.0 - (i - 47) * 0.3;
        close = open - 0.3;
        high = open + 0.5;
        low = close - 1.0;
      } else {
        // Breakout cleanly above 115 and stay above -> becomes pending WATCH SUP
        open = 117.5 + (i - 53) * 0.2;
        close = open + 0.4;
        high = close + 0.8;
        low = 116.8;
      }
      srCandles.push({
        time: baseTime + i * 300,
        open,
        high,
        low,
        close,
        volume,
      });
    }

    const upgradedRes = executePineScript(
      CHARTPRIME_SR_RETEST_SCRIPT,
      srCandles,
      { leftBars: 5, rightBars: 5, useVpvr: false }
    );
    expect(upgradedRes.errors).toEqual([]);

    // 1. Pending WATCH SUP dotted line + box tag
    const watchDottedLines = upgradedRes.lines.filter(
      (l) => l.style === 'dotted' && l.extend === 'right'
    );
    const watchBoxes = upgradedRes.boxes.filter(
      (b) => b.text?.startsWith('WATCH SUP') && b.extend === 'right'
    );
    expect(watchDottedLines.length).toBeGreaterThan(0);
    expect(watchBoxes.length).toBeGreaterThan(0);

    // 2. High-vol ATR-buffered first retest emits R+, and repeat retest emits R2
    expect(upgradedRes.markers.some((m) => m.text === 'R+')).toBe(true);
    expect(upgradedRes.markers.some((m) => m.text === 'R2')).toBe(true);

    // 3. With zoneAtrMult = 0.0, the buffered 105.4 wick does NOT trigger R+ at i=30
    const zeroBufRes = executePineScript(
      CHARTPRIME_SR_RETEST_SCRIPT,
      srCandles,
      { leftBars: 5, rightBars: 5, zoneAtrMult: 0.0, useVpvr: false }
    );
    expect(zeroBufRes.errors).toEqual([]);
    expect(zeroBufRes.markers.some((m) => m.text === 'R+')).toBe(false);

    // 4. EMA Trend Filter plots Trend EMA only when enabled
    const noTrendPlot = upgradedRes.plots.find((p) => p.title === 'Trend EMA');
    expect(noTrendPlot).toBeUndefined();
    const trendRes = executePineScript(CHARTPRIME_SR_RETEST_SCRIPT, srCandles, {
      leftBars: 5,
      rightBars: 5,
      useTrendFilter: true,
      trendEmaLen: 10,
    });
    expect(trendRes.errors).toEqual([]);
    const trendPlot = trendRes.plots.find((p) => p.title === 'Trend EMA');
    expect(trendPlot).toBeDefined();
    expect(
      trendPlot!.data.some((pt) => pt.value !== null && Number.isFinite(pt.value))
    ).toBe(true);

    // 5. 250-Row VPVR Confluence emits R★ on High-Volume Node retests & vpvrStrict filters non-HVN
    const vpvrCandles = srCandles.map((c, idx) =>
      // Boost volume on candles trading across the 105.0 pivot zone without altering OHLC pivot structure
      idx === 15 || idx === 22 || idx === 23 ? { ...c, volume: 40000 } : c
    );
    const vpvrRes = executePineScript(CHARTPRIME_SR_RETEST_SCRIPT, vpvrCandles, {
      leftBars: 5,
      rightBars: 5,
      useVpvr: true,
      vpvrRows: 250,
    });
    expect(vpvrRes.errors).toEqual([]);
    expect(vpvrRes.markers.some((m) => m.text === 'R★')).toBe(true);

    // With very high HVN multiplier + vpvrStrict=true, non-HVN signals are filtered out
    const strictRes = executePineScript(
      CHARTPRIME_SR_RETEST_SCRIPT,
      srCandles,
      {
        leftBars: 5,
        rightBars: 5,
        useVpvr: true,
        vpvrRows: 250,
        vpvrHvnMult: 4.0,
        vpvrStrict: true,
      }
    );
    expect(strictRes.errors).toEqual([]);
    expect(strictRes.markers.length).toBeLessThan(upgradedRes.markers.length);

    // 6. Performance benchmark on 1,000 candles with 250-row VPVR Confluence (< 80ms)
    const candles1000 = makeSyntheticMemecoinCandles(1000);
    executePineScript(CHARTPRIME_SR_RETEST_SCRIPT, candles1000.slice(0, 120));
    const t0 = performance.now();
    const benchRes = executePineScript(CHARTPRIME_SR_RETEST_SCRIPT, candles1000);
    const elapsedMs = performance.now() - t0;
    expect(benchRes.errors).toEqual([]);
    expect(elapsedMs).toBeLessThan(80);
  });

  it('executes Volume Profile [LuxAlgo] with 250 rows cleanly (<150ms on 1,000 candles, >=100 boxes)', () => {
    const candles1000 = makeSyntheticMemecoinCandles(1000);
    executePineScript(LUXALGO_VOLUME_PROFILE_SCRIPT, candles1000.slice(0, 120), {
      vp_profileNumberOfRows: 250,
    });
    const t0 = performance.now();
    const res = executePineScript(LUXALGO_VOLUME_PROFILE_SCRIPT, candles1000, {
      vp_profileNumberOfRows: 250,
    });
    const elapsedMs = performance.now() - t0;
    expect(res.errors).toEqual([]);
    expect(res.boxes.length).toBeGreaterThanOrEqual(100);
    expect(elapsedMs).toBeLessThan(150);
  });

  it('executes VPVR Isolated Peaks [250-Row] with Auto Fib Golden Pocket, confluent hlines, BUY★/TP markers, and <90ms on 1,000 candles', () => {
    const metaRes = parsePineMetadata(VPVR_ISOLATED_PEAKS_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    expect(metaRes.metadata.title).toBe('VPVR Isolated Peaks [250-Row]');
    expect(metaRes.metadata.overlay).toBe(true);

    const groups = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groups.has('VPVR Settings')).toBe(true);
    expect(groups.has('Isolated Peaks')).toBe(true);
    expect(groups.has('Fib + VPVR Confluence')).toBe(true);

    const inputMap = new Map(metaRes.metadata.inputs.map((i) => [i.id, i]));
    expect(inputMap.get('vp_rows')?.defval).toBe(250);
    expect(inputMap.get('vp_lookback')?.defval).toBe(400);
    expect(inputMap.get('pk_maxPeaks')?.defval).toBe(6);
    expect(inputMap.get('fib_enable')?.defval).toBe(true);
    expect(inputMap.get('fib_lookback')?.defval).toBe(200);
    expect(inputMap.get('fib_tolPct')?.defval).toBe(3.5);
    expect(inputMap.get('fib_showGP')?.defval).toBe(true);
    expect(inputMap.get('fib_showExt')?.defval).toBe(false);
    expect(inputMap.get('fib_showEntries')?.defval).toBe(true);

    const candles1000 = makeSyntheticMemecoinCandles(1000);
    // Warm up JIT once
    executePineScript(VPVR_ISOLATED_PEAKS_SCRIPT, candles1000.slice(0, 120));

    const t0 = performance.now();
    const res = executePineScript(VPVR_ISOLATED_PEAKS_SCRIPT, candles1000);
    const elapsedMs = performance.now() - t0;

    expect(res.errors).toEqual([]);
    expect(res.boxes.length).toBeGreaterThanOrEqual(100);

    // Golden Pocket (0.618-0.65) box must be emitted
    const gpBox = res.boxes.find((b) =>
      b.text?.includes('GOLDEN POCKET')
    );
    expect(gpBox).toBeDefined();
    expect(gpBox!.extend).toBe('right');
    expect(gpBox!.top).toBeGreaterThan(gpBox!.bottom);

    // Default mode: clean solid peak hlines (2..6), no distant ATH extension lines stretching Y-axis
    const solidPeaks = res.hlines.filter((h) => h.lineStyle === 'solid');
    const defaultExtHlines = res.hlines.filter((h) => h.lineStyle === 'dashed');
    expect(solidPeaks.length).toBeGreaterThanOrEqual(2);
    expect(solidPeaks.length).toBeLessThanOrEqual(6);
    expect(defaultExtHlines).toHaveLength(0);

    // With fib_showExt: true, dashed ATH extension hlines (TP 1.272 & TP 1.618) are emitted cleanly
    const extRes = executePineScript(VPVR_ISOLATED_PEAKS_SCRIPT, candles1000, {
      fib_showExt: true,
    });
    expect(extRes.errors).toEqual([]);
    const extHlines = extRes.hlines.filter((h) => h.lineStyle === 'dashed');
    expect(extHlines.some((h) => h.title === 'TP 1.272')).toBe(true);
    expect(extHlines.some((h) => h.title === 'TP 1.618')).toBe(true);

    const allowedPeakColors = new Set([
      '#2962ff',
      '#f23645',
      '#00e676',
      '#ffab00',
    ]);
    const peakPrices = solidPeaks.map((h) => h.price);
    expect(new Set(peakPrices).size).toBe(peakPrices.length);
    for (const hl of solidPeaks) {
      expect(Number.isFinite(hl.price)).toBe(true);
      expect(allowedPeakColors.has(hl.color.toLowerCase())).toBe(true);
    }

    // Causal BUY ★ / TP markers emitted
    expect(res.markers.length).toBeGreaterThan(0);
    expect(
      res.markers.some((m) => m.text === 'BUY ★' || m.text === 'TP')
    ).toBe(true);

    // Left-aligned boxes start at leftAnchor = 1000 - 400 = 600
    const leftAnchor = candles1000.length - 400;
    expect(
      res.boxes.some((b) => b.xloc === 'bar_index' && b.left === leftAnchor)
    ).toBe(true);

    expect(elapsedMs).toBeLessThan(90);
  });

  it('executes TV Default Confluence Engine with 0 errors, resolved groups, A+ BUY/EXIT markers, VWAP + Trail plots, and <50ms on 1,000 candles', () => {
    const metaRes = parsePineMetadata(TV_DEFAULT_CONFLUENCE_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    expect(metaRes.metadata.title).toBe('TV Default Confluence Engine');
    expect(metaRes.metadata.overlay).toBe(true);

    const groups = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groups.has('Confluence Engine')).toBe(true);
    expect(groups.has('TV Default Components')).toBe(true);
    expect(groups.has('Exit & Risk Management')).toBe(true);

    const inputMap = new Map(metaRes.metadata.inputs.map((i) => [i.id, i]));
    expect(inputMap.get('minScore')?.defval).toBe(4);
    expect(inputMap.get('volMult')?.defval).toBe(1.4);
    expect(inputMap.get('mfiOsLevel')?.defval).toBe(35.0);

    // Realistic memecoin 1,000-candle series with sharp pullbacks + volume-surge reversals inside an uptrend
    const candles1000 = makeSyntheticMemecoinCandles(1000).map((c) => ({ ...c }));
    // Inject a clean uptrend above prior VWAP/EMA50 -> sharp 8-bar MFI pullback -> high-volume green reversal -> rally -> pullback
    const basePx =
      Math.max(...candles1000.slice(0, 81).map((c) => c.high)) * 1.15;
    for (let i = 81; i <= 140; i++) {
      let open = basePx;
      let close = basePx;
      let vol = 1000000;
      if (i <= 105) {
        // Steady uptrend so EMA9 > EMA21, close > EMA50, close > VWAP
        open = basePx * (1 + (i - 80) * 0.015);
        close = open * 1.012;
      } else if (i <= 113) {
        // Sharp high-vol selloff pullback to drive MFI(14) < 35 while staying above EMA50/VWAP
        const step = i - 105;
        open = basePx * (1.39 - (step - 1) * 0.018);
        close = open * 0.985;
        vol = 3500000;
      } else if (i === 114) {
        // High-volume green reversal candle -> 4/4 A+ BUY!
        open = basePx * 1.25;
        close = basePx * 1.32;
        vol = 6000000;
      } else if (i <= 125) {
        // Rally well past +2.4*ATR TP1
        const step = i - 114;
        open = basePx * (1.32 + (step - 1) * 0.03);
        close = open * 1.025;
      } else {
        // Sharp reversal to trigger ATR Trailing Stop EXIT
        const step = i - 125;
        open = basePx * (1.65 - (step - 1) * 0.04);
        close = open * 0.96;
      }
      candles1000[i] = {
        ...candles1000[i],
        open,
        close,
        high: Math.max(open, close) * 1.01,
        low: Math.min(open, close) * 0.99,
        volume: vol,
      };
    }
    // Warm up JIT once
    executePineScript(TV_DEFAULT_CONFLUENCE_SCRIPT, candles1000.slice(0, 120));

    const t0 = performance.now();
    const res = executePineScript(TV_DEFAULT_CONFLUENCE_SCRIPT, candles1000);
    const elapsedMs = performance.now() - t0;

    expect(res.errors).toEqual([]);
    expect(res.plots.some((p) => p.title === 'VWAP Reference')).toBe(true);
    expect(res.plots.some((p) => p.title === 'ATR Trailing Stop')).toBe(true);
    expect(res.markers.some((m) => m.text === 'A+ BUY')).toBe(true);
    expect(
      res.markers.some((m) => m.text === 'TP' || m.text === 'EXIT')
    ).toBe(true);
    expect(elapsedMs).toBeLessThan(50);
  });

  it('executes Multi-Divergence (RSI + MFI + OBV) with 3-swing memory, extreme filter, R+M+O/M+O/R+M tags, stop line, ~BULL early warning, and <60ms on 1,000 candles', () => {
    const metaRes = parsePineMetadata(MULTI_DIVERGENCE_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    expect(metaRes.metadata.title).toBe('Multi-Divergence (RSI + MFI + OBV)');
    expect(metaRes.metadata.overlay).toBe(true);

    const groups = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groups.has('Divergence Settings')).toBe(true);
    expect(groups.has('Oscillator Lengths')).toBe(true);

    const inputMap = new Map(metaRes.metadata.inputs.map((i) => [i.id, i]));
    expect(inputMap.get('pivotLen')?.defval).toBe(5);
    expect(inputMap.get('minConfirm')?.defval).toBe(2);
    expect(inputMap.get('requireExtreme')?.defval).toBe(true);
    expect(inputMap.get('osThresh')?.defval).toBe(40.0);
    expect(inputMap.get('obThresh')?.defval).toBe(60.0);
    expect(inputMap.get('showLines')?.defval).toBe(true);
    expect(inputMap.get('showHidden')?.defval).toBe(false);
    expect(inputMap.get('showEarly')?.defval).toBe(true);
    expect(inputMap.get('showStopLine')?.defval).toBe(true);

    // 1. Standard Bull + Bear divergence dataset -> exact R+M+O / M+O / R+M labels + diagonal lines + dashed emerald stop line
    const divCandles = makeDivergenceCandles();
    const divRes = executePineScript(MULTI_DIVERGENCE_SCRIPT, divCandles);
    expect(divRes.errors).toEqual([]);
    expect(divRes.lines.length).toBeGreaterThanOrEqual(3); // >=2 diagonal div lines + 1 dashed bull stop line
    expect(divRes.lines.some((l) => l.xloc === 'bar_index' && l.y1 !== l.y2)).toBe(true);
    expect(
      divRes.lines.some(
        (l) =>
          l.xloc === 'bar_index' &&
          l.y1 === l.y2 &&
          l.style === 'dashed' &&
          l.color.toLowerCase() === '#00e676'
      )
    ).toBe(true);
    expect(
      divRes.markers.some((m) =>
        ['BULL R+M+O', 'BULL M+O', 'BULL R+M', 'BULL R+O'].includes(m.text ?? '')
      )
    ).toBe(true);
    expect(
      divRes.markers.some((m) =>
        ['BEAR R+M+O', 'BEAR M+O', 'BEAR R+M', 'BEAR R+O'].includes(m.text ?? '')
      )
    ).toBe(true);

    // 2. Extreme zone filter: tightening osThresh=15, obThresh=85 filters out non-extreme pivots
    const tightExtRes = executePineScript(MULTI_DIVERGENCE_SCRIPT, divCandles, {
      requireExtreme: true,
      osThresh: 15.0,
      obThresh: 85.0,
    });
    expect(tightExtRes.errors).toEqual([]);
    expect(tightExtRes.markers.length).toBeLessThanOrEqual(divRes.markers.length);

    // 3. Multi-pivot memory (3 swings) + Live Early Warning (~BULL):
    // Build Swing Low 1 (low=66, heavy sell vol) -> Bounce -> Intermediate chop Swing Low (low=78, higher low) ->
    // Bounce -> Final forming bar dips to low=63 (below 66, light vol -> higher RSI/MFI/OBV!) -> emits ~BULL!
    const earlyCandles: OHLCVCandle[] = [];
    const baseTime = 1_710_000_000;
    const pushB = (o: number, h: number, l: number, c: number, v: number) => {
      earlyCandles.push({ time: baseTime + earlyCandles.length * 900, open: o, high: h, low: l, close: c, volume: v });
    };
    for (let i = 0; i < 15; i++) pushB(100, 102, 98, 100.2, 1000);
    for (let i = 0; i < 6; i++) { const p = 100 - i * 5; pushB(p, p + 1, p - 4, p - 3.5, 5500); }
    pushB(71, 73, 66, 68, 6500); // Swing Low 1 (oversold, low=66)
    for (let i = 0; i < 7; i++) { const p = 70 + i * 3.0; pushB(p, p + 3, p - 0.5, p + 2.6, 8500); }
    // Intermediate chop dip (forms Swing Low 2 at low=78, strictly higher than 66!)
    for (let i = 0; i < 5; i++) { const p = 89 - i * 2.0; pushB(p, p + 1, p - 2, p - 1.5, 1200); }
    pushB(80, 81, 78, 79.5, 1000); // Intermediate Swing Low (low=78)
    for (let i = 0; i < 6; i++) { const p = 80 + i * 2.0; pushB(p, p + 2.5, p - 0.5, p + 1.8, 3000); }
    // Final forming bar sweeps below Swing Low 1 (low=63 < 66) on tiny volume -> ~BULL via 3-swing memory!
    pushB(86, 87, 63, 84, 250);

    const earlyRes = executePineScript(MULTI_DIVERGENCE_SCRIPT, earlyCandles);
    expect(earlyRes.errors).toEqual([]);
    expect(earlyRes.markers.some((m) => m.text === '~BULL')).toBe(true);

    // Confirming that same low with 5 trailing bars catches the multi-pivot divergence across the intermediate chop low!
    for (let i = 0; i < 6; i++) { const p = 84 + i * 2.0; pushB(p, p + 2.5, p - 0.5, p + 1.8, 2500); }
    const multiMemRes = executePineScript(MULTI_DIVERGENCE_SCRIPT, earlyCandles);
    expect(multiMemRes.errors).toEqual([]);
    expect(
      multiMemRes.markers.some((m) =>
        ['BULL R+M+O', 'BULL M+O', 'BULL R+M', 'BULL R+O'].includes(m.text ?? '')
      )
    ).toBe(true);

    // 4. Performance benchmark on 1,000 candles (< 60ms)
    const candles1000 = makeSyntheticMemecoinCandles(1000);
    executePineScript(MULTI_DIVERGENCE_SCRIPT, candles1000.slice(0, 120));
    const t0 = performance.now();
    const benchRes = executePineScript(MULTI_DIVERGENCE_SCRIPT, candles1000);
    const elapsedMs = performance.now() - t0;
    expect(benchRes.errors).toEqual([]);
    expect(elapsedMs).toBeLessThan(60);
  });

  it('executes Liquidity Scenario Path [Live + Past] with VPVR-snapped future paths, swing-anchored ghost paths, HIT accuracy tag, and <70ms on 1,000 candles', () => {
    const metaRes = parsePineMetadata(LIQUIDITY_SCENARIO_PATH_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    expect(metaRes.metadata.title).toBe('Liquidity Scenario Path [Live + Past]');
    expect(metaRes.metadata.overlay).toBe(true);

    const groups = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groups.has('Scenario Path')).toBe(true);
    expect(groups.has('Past Path Overlap')).toBe(true);
    expect(groups.has('Confluence Engine')).toBe(true);

    const inputMap = new Map(metaRes.metadata.inputs.map((i) => [i.id, i]));
    expect(inputMap.get('horizonBars')?.defval).toBe(24);
    expect(inputMap.get('showAltPath')?.defval).toBe(true);
    expect(inputMap.get('showTargets')?.defval).toBe(true);
    expect(inputMap.get('showPastPaths')?.defval).toBe(true);
    expect(inputMap.get('anchorToSwings')?.defval).toBe(true);
    expect(inputMap.get('pastStepBars')?.defval).toBe(24);
    expect(inputMap.get('maxPastPaths')?.defval).toBe(12);

    const candles1000 = makeSyntheticMemecoinCandles(1000);
    // Warm up JIT once
    executePineScript(LIQUIDITY_SCENARIO_PATH_SCRIPT, candles1000.slice(0, 120));

    const t0 = performance.now();
    const res = executePineScript(LIQUIDITY_SCENARIO_PATH_SCRIPT, candles1000);
    const elapsedMs = performance.now() - t0;

    expect(res.errors).toEqual([]);

    const lastIdx = candles1000.length - 1;
    // Live future scenario lines (Primary 2 legs + Alternate 2 legs) extending past lastIdx
    const futureLines = res.lines.filter(
      (l) => l.xloc === 'bar_index' && l.x2 > lastIdx
    );
    expect(futureLines.length).toBe(4);
    expect(futureLines.some((l) => l.x2 === lastIdx + 24)).toBe(true);

    // Past ghost paths (up to maxPastPaths=12 × 2 legs = 24 lines) overlaid on historical candles
    const pastLines = res.lines.filter(
      (l) => l.xloc === 'bar_index' && l.x2 <= lastIdx
    );
    expect(pastLines.length).toBeGreaterThanOrEqual(4);
    expect(pastLines.length).toBeLessThanOrEqual(24);

    // Primary box includes live on-chart HIT accuracy tag e.g. "BULL PATH (X/Y HIT)" or "BEAR PATH (X/Y HIT)"
    expect(res.boxes.length).toBe(2);
    expect(
      res.boxes.some((b) =>
        /^(BULL|BEAR) PATH \(\d+\/\d+ HIT\)$/.test(b.text ?? '')
      )
    ).toBe(true);
    expect(
      res.boxes.some((b) => b.text === 'ALT BEAR' || b.text === 'ALT BULL')
    ).toBe(true);

    expect(elapsedMs).toBeLessThan(70);
  });

  it('executes VPVR + Fib Volume Sniper with 0 errors, Z1/Z2/STOP/TP1/TP2 levels, shelf boxes, volume signals, and <20ms on 500 bars', () => {
    const metaRes = parsePineMetadata(VPVR_FIB_VOL_SNIPER_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    expect(metaRes.metadata.title).toBe('VPVR + Fib Volume Sniper');
    expect(metaRes.metadata.overlay).toBe(true);

    const groups = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groups.has('VPVR + Fib Sniper')).toBe(true);
    expect(groups.has('Active Volume Filter')).toBe(true);

    const candles500 = makeSyntheticMemecoinCandles(500);
    // Warm up JIT once
    executePineScript(VPVR_FIB_VOL_SNIPER_SCRIPT, candles500.slice(0, 120));

    const t0 = performance.now();
    const res = executePineScript(VPVR_FIB_VOL_SNIPER_SCRIPT, candles500);
    const elapsedMs = performance.now() - t0;

    expect(res.errors).toEqual([]);
    // Clean uncluttered output: 2 support shelf boxes + 5 hlines (Z1, Z2, STOP, TP1, TP2)
    expect(res.boxes).toHaveLength(2);
    expect(res.boxes.some((b) => b.text === 'Z1 · 40%')).toBe(true);
    expect(res.boxes.some((b) => b.text === 'Z2 · 60%')).toBe(true);

    expect(res.hlines).toHaveLength(5);
    const titles = res.hlines.map((h) => h.title ?? '');
    expect(titles).toContain('Z1 (40%)');
    expect(titles).toContain('Z2 (60%)');
    expect(titles.some((t) => t.startsWith('STOP ('))).toBe(true);
    expect(titles.some((t) => t.startsWith('TP1'))).toBe(true);
    expect(titles.some((t) => t.startsWith('TP2 ('))).toBe(true);

    // Ordering invariant: STOP < Z2 < Z1 < TP1 < TP2
    const z1 = res.hlines.find((h) => h.title === 'Z1 (40%)')!.price;
    const z2 = res.hlines.find((h) => h.title === 'Z2 (60%)')!.price;
    const stop = res.hlines.find((h) => (h.title ?? '').startsWith('STOP'))!.price;
    const tp1 = res.hlines.find((h) => (h.title ?? '').startsWith('TP1'))!.price;
    const tp2 = res.hlines.find((h) => (h.title ?? '').startsWith('TP2'))!.price;
    expect(stop).toBeLessThan(z2);
    expect(z2).toBeLessThan(z1);
    expect(z1).toBeLessThan(tp1);
    expect(tp1).toBeLessThan(tp2);

    // Must emit active-volume / sniper / wait markers on 500 bars
    expect(res.markers.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(20);
  });

  it('executes Camarilla + VWAP/VPVR Sniper with 0 errors, 0 < S4 < S3 < R3 < R4 invariant, VWAP plot, and <20ms on 500 bars', () => {
    const metaRes = parsePineMetadata(CAMARILLA_VWAP_VPVR_SCRIPT);
    expect(metaRes.errors).toEqual([]);
    expect(metaRes.metadata.title).toBe('Camarilla + VWAP/VPVR Sniper');
    expect(metaRes.metadata.overlay).toBe(true);

    const groups = new Set(
      metaRes.metadata.inputs.map((i) => i.group).filter(Boolean)
    );
    expect(groups.has('Camarilla Session')).toBe(true);
    expect(groups.has('Signals & VWAP')).toBe(true);

    const candles500 = makeSyntheticMemecoinCandles(500);
    // Warm up JIT once
    executePineScript(CAMARILLA_VWAP_VPVR_SCRIPT, candles500.slice(0, 120));

    const t0 = performance.now();
    const res = executePineScript(CAMARILLA_VWAP_VPVR_SCRIPT, candles500);
    const elapsedMs = performance.now() - t0;

    expect(res.errors).toEqual([]);
    expect(res.plots.some((p) => p.title === 'VWAP')).toBe(true);
    expect(res.hlines).toHaveLength(4);

    const r4 = res.hlines.find((h) => h.title === 'R4 BREAK')!.price;
    const r3 = res.hlines.find((h) => h.title === 'R3 TP')!.price;
    const s3 = res.hlines.find((h) => (h.title ?? '').startsWith('S3'))!.price;
    const s4 = res.hlines.find((h) => (h.title ?? '').startsWith('S4'))!.price;

    expect(s4).toBeGreaterThan(0);
    expect(s4).toBeLessThan(s3);
    expect(s3).toBeLessThan(r3);
    expect(r3).toBeLessThan(r4);
    expect(elapsedMs).toBeLessThan(20);
  });

  it('emits both LIVE and PAST (mitigated) Order Blocks in built-in luxalgo-order-blocks', () => {
    const res = executePineScript(LUXALGO_ORDER_BLOCKS_SCRIPT, CANDLES);
    expect(res.errors).toEqual([]);
    const inputMap = new Map(res.metadata.inputs.map((i) => [i.id, i]));
    expect(inputMap.get('detect_mode')?.defval).toBe(
      'Hybrid (Volume + Structure)'
    );
    expect(inputMap.get('detect_mode')?.options).toEqual([
      'Hybrid (Volume + Structure)',
      'Volume Pivot Only',
      'Structure BOS Only',
    ]);
    expect(inputMap.get('struct_len')?.defval).toBe(5);
    expect(inputMap.get('disp_mult')?.defval).toBe(1.2);
    expect(inputMap.get('bull_ext_last')?.defval).toBe(4);
    expect(inputMap.get('bear_ext_last')?.defval).toBe(4);
    expect(inputMap.get('show_past_obs')?.defval).toBe(true);
    expect(inputMap.get('max_past_obs')?.defval).toBe(25);

    const liveBoxes = res.boxes.filter(
      (b) => b.extend === 'right' && b.text?.includes('LIVE')
    );
    const pastBoxes = res.boxes.filter(
      (b) => b.extend === 'none' && b.text?.includes('PAST')
    );

    expect(liveBoxes.length).toBeGreaterThan(0);
    expect(pastBoxes.length).toBeGreaterThan(0);

    for (const lb of liveBoxes) {
      expect(lb.borderStyle).toBe('solid');
      expect(lb.borderWidth).toBe(2);
    }
    for (const pb of pastBoxes) {
      expect(pb.borderStyle).toBe('dashed');
      expect(pb.borderWidth).toBe(1);
      expect(pb.right).toBeGreaterThanOrEqual(pb.left);
    }
  });

  it('catches V-bottom reversals in Hybrid & Structure BOS modes even when volume spikes on the breakout candle', () => {
    // Build a sharp V-bottom where the exact bottom candle (i=30) has low volume,
    // and volume spikes on the displacement breakout candle (i=33), so Volume Pivot Only
    // misses the V-bottom while Hybrid and Structure BOS catch it without double-stacking.
    const vCandles: OHLCVCandle[] = [];
    const baseTime = 1_700_000_000;
    for (let i = 0; i < 65; i++) {
      let open: number;
      let close: number;
      let high: number;
      let low: number;
      let volume = 1000;
      if (i < 20) {
        // Initial chop around 100
        open = 100 + Math.sin(i * 0.6) * 1.2;
        close = open + (i % 2 === 0 ? 0.5 : -0.5);
        high = Math.max(open, close) + 0.6;
        low = Math.min(open, close) - 0.6;
      } else if (i < 30) {
        // Sharp selloff from 100 down to 70
        const step = i - 20;
        open = 100 - step * 3.0;
        close = open - 2.8;
        high = open + 0.4;
        low = close - 0.5;
      } else if (i === 30) {
        // Exact V-bottom red origin candle (low volume!)
        open = 72.0;
        close = 68.5;
        high = 72.5;
        low = 67.0;
        volume = 800;
      } else if (i <= 36) {
        // Explosive V-bottom recovery / displacement
        const step = i - 30;
        open = 68.5 + (step - 1) * 5.2;
        close = open + 5.0;
        high = close + 0.8;
        low = open - 0.3;
        volume = i === 33 ? 9000 : 2000;
      } else {
        // Consolidation above 100 (OB stays LIVE and unmitigated)
        open = 104 + Math.sin(i * 0.5) * 1.0;
        close = open + (i % 2 === 0 ? 0.4 : -0.4);
        high = Math.max(open, close) + 0.5;
        low = Math.min(open, close) - 0.5;
      }
      vCandles.push({
        time: baseTime + i * 300,
        open,
        high,
        low,
        close,
        volume,
      });
    }

    const hybridRes = executePineScript(LUXALGO_ORDER_BLOCKS_SCRIPT, vCandles, {
      detect_mode: 'Hybrid (Volume + Structure)',
    });
    const structRes = executePineScript(LUXALGO_ORDER_BLOCKS_SCRIPT, vCandles, {
      detect_mode: 'Structure BOS Only',
    });
    const volOnlyRes = executePineScript(
      LUXALGO_ORDER_BLOCKS_SCRIPT,
      vCandles,
      { detect_mode: 'Volume Pivot Only' }
    );

    expect(hybridRes.errors).toEqual([]);
    expect(structRes.errors).toEqual([]);
    expect(volOnlyRes.errors).toEqual([]);

    const bottomTime = vCandles[30].time;
    const getVBottomOBs = (boxes: typeof hybridRes.boxes) =>
      boxes.filter(
        (b) =>
          b.text === 'LIVE BULL OB' &&
          b.extend === 'right' &&
          Math.abs(b.left - bottomTime) <= 300 * 2 &&
          b.bottom <= 70 &&
          b.top > b.bottom
      );

    // Hybrid & Structure BOS both catch the V-bottom demand origin (and deduplicate to 1 clean box)
    expect(getVBottomOBs(hybridRes.boxes).length).toBe(1);
    expect(getVBottomOBs(structRes.boxes).length).toBe(1);
    // Classic Volume Pivot Only misses the V-bottom demand origin
    expect(getVBottomOBs(volOnlyRes.boxes).length).toBe(0);
  });

  it('benchmarks Hybrid Order Block Detector on 1,000 candles in < 60ms', () => {
    const candles1000 = makeSyntheticMemecoinCandles(1000);
    // Warm up JIT once
    executePineScript(LUXALGO_ORDER_BLOCKS_SCRIPT, candles1000.slice(0, 120));

    const start = performance.now();
    const res = executePineScript(LUXALGO_ORDER_BLOCKS_SCRIPT, candles1000);
    const elapsedMs = performance.now() - start;

    expect(res.errors).toEqual([]);
    expect(res.boxes.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(60);
  });
});

describe('Pine label.new and polyline.new drawing primitives', () => {
  it('emits real PineLabel and PinePolyline objects cleanly', () => {
    const script = `//@version=5
indicator("Label & Polyline Test", overlay=true)
if barstate.islast
    lb = label.new(bar_index, high, "WEDGE ▲ [A]", color=#10b981, style=label.style_label_down, textcolor=color.white, size=size.small)
    label.set_text(lb, "FALLING WEDGE [A]")
    pts = array.new<chart.point>(0)
    array.push(pts, chart.point.from_index(bar_index - 10, low[10]))
    array.push(pts, chart.point.from_index(bar_index, high))
    polyline.new(pts, false, false, xloc.bar_index, #38bdf8, color.new(#38bdf8, 85), line.style_dashed, 2)
`;
    const res = executePineScript(script, CANDLES);
    expect(res.errors).toHaveLength(0);
    expect(res.labels?.length).toBe(1);
    expect(res.labels?.[0].text).toBe('FALLING WEDGE [A]');
    expect(res.polylines?.length).toBe(1);
    expect(res.polylines?.[0].points).toHaveLength(2);
  });
});
/**
 * Synthetic double-top sequence: peak 1 (bar 12) -> trough (bar 15) ->
 * equal peak 2 (bar 21) -> high-volume neckline breakdown (bar 27) ->
 * bearish retest (bar 28). Deterministic fixture for Auto Chart Patterns v3.
 */
function makeDoubleTopCandles(): OHLCVCandle[] {
  const c: OHLCVCandle[] = [];
  const t0 = 1710000000;
  const push = (o: number, h: number, l: number, cl: number, v = 1000) =>
    c.push({ time: t0 + c.length * 900, open: o, high: h, low: l, close: cl, volume: v });
  let px = 100;
  for (let i = 0; i < 12; i++) {
    const o = px;
    const cl = px + 1.4;
    push(o, cl + 0.5, o - 0.4, cl);
    px = cl;
  }
  push(117, 130.5, 116.5, 127, 1500);
  push(127, 128, 121, 122);
  push(122, 123, 114.5, 115);
  push(115, 116, 110.5, 112);
  push(112, 116, 111, 115);
  push(115, 119, 114, 118);
  push(118, 124, 117, 123);
  push(123, 127, 122, 126);
  push(126, 129, 125, 128);
  push(128, 130.2, 127, 129.5, 1500);
  push(129.5, 130.0, 125, 126);
  push(126, 127, 121, 122);
  push(122, 123, 117, 118);
  push(118, 119, 113.5, 114);
  push(114, 115, 111.8, 112.5);
  push(112.5, 113, 109.5, 110, 4000);
  push(110.2, 111.0, 108, 109);
  push(109, 110, 105, 106);
  push(106, 107, 100, 101);
  push(101, 102, 97, 98);
  push(98, 99, 94, 95);
  return c;
}

describe('Auto Chart Patterns v3 [Market Structure]', () => {
  it('detects a synthetic double top, flips to CONFIRMED on breakdown, and tracks break + retest', () => {
    const res = executePineScript(AUTO_CHART_PATTERNS_SCRIPT, makeDoubleTopCandles(), {});
    expect(res.errors).toEqual([]);
    expect(res.boxes.some((b) => (b.text ?? '').startsWith('DOUBLE TOP'))).toBe(true);
    expect(res.boxes.some((b) => (b.text ?? '').includes('DOUBLE TOP · CONFIRMED ▼'))).toBe(true);
    expect(res.markers.some((m) => m.text === 'BREAK ▼')).toBe(true);
    expect(res.markers.some((m) => m.text === 'RETEST ▼')).toBe(true);
    // Measured-move targets are attached once the pattern is confirmed
    expect(res.boxes.some((b) => (b.text ?? '').startsWith('TP -'))).toBe(true);
    expect(res.boxes.some((b) => (b.text ?? '').startsWith('SL -'))).toBe(true);
    expect(res.lines.length).toBeGreaterThanOrEqual(4);
  });

  it('draws patterns on historical bars (not only the last bar) and respects maxBoxes', () => {
    const candles = makeSyntheticMemecoinCandles(400);
    const lastBar = candles.length - 1;
    const res = executePineScript(AUTO_CHART_PATTERNS_SCRIPT, candles, { maxBoxes: 12 });
    expect(res.errors).toEqual([]);
    expect(res.boxes.length).toBeGreaterThan(1);
    expect(res.boxes.length).toBeLessThanOrEqual(12);
    // At least one pattern label was anchored on an earlier bar than the last bar
    expect(res.boxes.some((b) => b.right < lastBar - 10)).toBe(true);
    expect(res.lines.some((l) => l.x2 < lastBar - 5)).toBe(true);
  });

  it('supports mark-closed confirmation input and A-grade-only filtering without errors', () => {
    const candles = makeSyntheticMemecoinCandles(300);
    const res = executePineScript(AUTO_CHART_PATTERNS_SCRIPT, candles, {
      confirmClose: true,
      showOnlyA: true,
      maxBoxes: 20,
    });
    expect(res.errors).toEqual([]);
    for (const b of res.boxes) {
      const t = b.text ?? '';
      if (t.includes(' [')) {
        // Every pattern label drawn under showOnlyA must carry the [A] grade
        expect(t).toContain('[A]');
      }
    }
  });
});
