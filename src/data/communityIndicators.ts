/**
 * Curated TradingView Community Pine Script v5 Indicators
 *
 * Every indicator below is authentic Pine Script v5 source code that executes
 * directly through `executePineScript`.
 */

import { SavedIndicator } from '../types/pine';

export const UT_BOT_ALERTS_SCRIPT = `//@version=5
indicator(title="UT Bot Alerts", shorttitle="UT Bot", overlay=true)

a = input.float(1.5, title="Key Value (Sensitivity)", minval=0.1, maxval=10.0, step=0.1)
c = input.int(10, title="ATR Period", minval=1, maxval=100, step=1)
showStop = input.bool(true, title="Show ATR Trailing Stop")

xATR = ta.atr(c)
nLoss = a * xATR
src = close

var float xATRTrailingStop = na
prevStop = nz(xATRTrailingStop[1], src)

if src > prevStop and src[1] > prevStop
    xATRTrailingStop := math.max(prevStop, src - nLoss)
else if src < prevStop and src[1] < prevStop
    xATRTrailingStop := math.min(prevStop, src + nLoss)
else if src > prevStop
    xATRTrailingStop := src - nLoss
else
    xATRTrailingStop := src + nLoss

ema1 = ta.ema(src, 1)
above = ta.crossover(ema1, xATRTrailingStop)
below = ta.crossunder(ema1, xATRTrailingStop)

buy = src > xATRTrailingStop and above
sell = src < xATRTrailingStop and below

stopColor = src > xATRTrailingStop ? #00E676 : #FF5252
plot(showStop ? xATRTrailingStop : na, title="ATR Trailing Stop", color=stopColor, linewidth=2)

plotshape(buy, title="Buy", text="BUY", style=shape.labelup, location=location.belowbar, color=#00E676, textcolor=color.white, size=size.small)
plotshape(sell, title="Sell", text="SELL", style=shape.labeldown, location=location.abovebar, color=#FF5252, textcolor=color.white, size=size.small)

alertcondition(buy, title="UT Long", message="UT Bot Buy Signal")
alertcondition(sell, title="UT Short", message="UT Bot Sell Signal")
`;

export const SUPERTREND_SCRIPT = `//@version=5
indicator(title="SuperTrend", shorttitle="SuperTrend", overlay=true)

atrPeriod = input.int(10, title="ATR Length", minval=1, maxval=100, step=1)
factor = input.float(3.0, title="Factor", minval=0.5, maxval=10.0, step=0.1)
showSignals = input.bool(true, title="Show Buy/Sell Signals")

[supertrend, direction] = ta.supertrend(factor, atrPeriod)

isUp = direction < 0
stColor = isUp ? #26A69A : #EF5350

plot(supertrend, title="SuperTrend", color=stColor, linewidth=2)

buySignal = showSignals and isUp and not isUp[1]
sellSignal = showSignals and not isUp and isUp[1]

plotshape(buySignal, title="SuperTrend Buy", text="BUY", style=shape.triangleup, location=location.belowbar, color=#26A69A, textcolor=color.white, size=size.small)
plotshape(sellSignal, title="SuperTrend Sell", text="SELL", style=shape.triangledown, location=location.abovebar, color=#EF5350, textcolor=color.white, size=size.small)

alertcondition(buySignal, title="SuperTrend Buy", message="SuperTrend flipped bullish")
alertcondition(sellSignal, title="SuperTrend Sell", message="SuperTrend flipped bearish")
`;

export const SQUEEZE_MOMENTUM_SCRIPT = `//@version=5
indicator(title="Squeeze Momentum Indicator [LazyBear]", shorttitle="SQZMOM", overlay=false)

length = input.int(20, title="BB Length", minval=5, maxval=100, step=1)
mult = input.float(2.0, title="BB MultFactor", minval=0.5, maxval=5.0, step=0.1)
lengthKC = input.int(20, title="KC Length", minval=5, maxval=100, step=1)
multKC = input.float(1.5, title="KC MultFactor", minval=0.5, maxval=5.0, step=0.1)

source = close
basis = ta.sma(source, length)
dev = mult * ta.stdev(source, length)
upperBB = basis + dev
lowerBB = basis - dev

ma = ta.sma(source, lengthKC)
rangema = ta.sma(ta.tr(true), lengthKC)
upperKC = ma + rangema * multKC
lowerKC = ma - rangema * multKC

sqzOn = lowerBB > lowerKC and upperBB < upperKC
sqzOff = lowerBB < lowerKC and upperBB > upperKC

avgHL = math.avg(ta.highest(high, lengthKC), ta.lowest(low, lengthKC))
midline = math.avg(avgHL, ta.sma(close, lengthKC))
val = ta.linreg(source - midline, lengthKC, 0)

bcolor = val > 0 ? (val > nz(val[1]) ? #00E676 : #1B5E20) : (val < nz(val[1]) ? #FF5252 : #7F1D1D)
scolor = sqzOn ? #FF9800 : sqzOff ? #26A69A : #787B86

plot(val, title="Momentum", color=bcolor, style=plot.style_histogram, linewidth=4)
plot(0, title="Squeeze Dots", color=scolor, style=plot.style_circles, linewidth=2)
hline(0, title="Zero", color=#363A45, linestyle=hline.style_solid)
`;

export const WAVETREND_SCRIPT = `//@version=5
indicator(title="WaveTrend Oscillator [LazyBear]", shorttitle="WT", overlay=false)

n1 = input.int(10, title="Channel Length", minval=2, maxval=50, step=1)
n2 = input.int(21, title="Average Length", minval=2, maxval=100, step=1)
obLevel = input.int(60, title="Overbought Level", minval=20, maxval=100, step=5)
osLevel = input.int(-60, title="Oversold Level", minval=-100, maxval=-20, step=5)

ap = hlc3
esa = ta.ema(ap, n1)
d = ta.ema(math.abs(ap - esa), n1)
ci = d != 0 ? (ap - esa) / (0.015 * d) : 0.0
tci = ta.ema(ci, n2)

wt1 = tci
wt2 = ta.sma(wt1, 4)
wtDiff = wt1 - wt2

hline(obLevel, title="Overbought", color=#EF5350, linestyle=hline.style_dashed)
hline(0, title="Zero", color=#787B86, linestyle=hline.style_dotted)
hline(osLevel, title="Oversold", color=#26A69A, linestyle=hline.style_dashed)

plot(wtDiff, title="WT Diff", color=color.new(#2962FF, 55), style=plot.style_histogram, linewidth=2)
p1 = plot(wt1, title="WT1", color=#00E676, linewidth=2)
p2 = plot(wt2, title="WT2", color=#FF5252, linewidth=1)

bullCross = ta.crossover(wt1, wt2) and wt1 < 0
bearCross = ta.crossunder(wt1, wt2) and wt1 > 0

plotshape(bullCross, title="Bull Cross", style=shape.circle, location=location.bottom, color=#00E676, size=size.tiny)
plotshape(bearCross, title="Bear Cross", style=shape.circle, location=location.top, color=#FF5252, size=size.tiny)
`;

export const HULL_SUITE_SCRIPT = `//@version=5
indicator(title="Hull Suite [InSilico]", shorttitle="Hull Suite", overlay=true)

src = input.source(close, title="Source")
length = input.int(55, title="Hull Length", minval=5, maxval=200, step=1)
lengthMult = input.float(1.0, title="Length Multiplier", minval=0.5, maxval=3.0, step=0.1)

hullLen = int(length * lengthMult)
mhull = ta.hma(src, hullLen)
shull = mhull[2]

isBull = mhull > shull
hullColor = isBull ? #00FF00 : #FF0000
fillColor = isBull ? color.new(#00FF00, 82) : color.new(#FF0000, 82)

p1 = plot(mhull, title="MHULL", color=hullColor, linewidth=2)
p2 = plot(shull, title="SHULL", color=hullColor, linewidth=1)
fill(p1, p2, color=fillColor)
`;

export const EMA_RIBBON_SCRIPT = `//@version=5
indicator(title="Memecoin EMA Ribbon (8/13/21/34/55)", shorttitle="EMA Ribbon", overlay=true)

src = input.source(close, title="Source")
len1 = input.int(8, title="EMA 1 (Fast)", minval=2, maxval=50, step=1)
len2 = input.int(13, title="EMA 2", minval=2, maxval=100, step=1)
len3 = input.int(21, title="EMA 3", minval=5, maxval=150, step=1)
len4 = input.int(34, title="EMA 4", minval=5, maxval=200, step=1)
len5 = input.int(55, title="EMA 5 (Slow)", minval=10, maxval=300, step=1)

e1 = ta.ema(src, len1)
e2 = ta.ema(src, len2)
e3 = ta.ema(src, len3)
e4 = ta.ema(src, len4)
e5 = ta.ema(src, len5)

p1 = plot(e1, title="EMA 8", color=#00E5FF, linewidth=2)
plot(e2, title="EMA 13", color=#26C6DA, linewidth=1)
plot(e3, title="EMA 21", color=#7C4DFF, linewidth=1)
plot(e4, title="EMA 34", color=#FF6D00, linewidth=1)
p5 = plot(e5, title="EMA 55", color=#FF1744, linewidth=2)

ribbonColor = e1 > e5 ? color.new(#00E5FF, 88) : color.new(#FF1744, 88)
fill(p1, p5, color=ribbonColor)
`;

export const SMART_MONEY_STRUCTURE_SCRIPT = `//@version=5
indicator(title="Smart Money Swing Structure (BOS / Sweeps)", shorttitle="SMC BOS", overlay=true)

swingLen = input.int(5, title="Swing Length", minval=2, maxval=25, step=1)
showLevels = input.bool(true, title="Show Swing High / Low Levels")

ph = ta.pivothigh(high, swingLen, swingLen)
pl = ta.pivotlow(low, swingLen, swingLen)

var float lastSwingHigh = na
var float lastSwingLow = na

if not na(ph)
    lastSwingHigh := ph
if not na(pl)
    lastSwingLow := pl

bosBull = ta.crossover(close, lastSwingHigh)
bosBear = ta.crossunder(close, lastSwingLow)

plot(showLevels ? lastSwingHigh : na, title="Swing High (Resistance)", color=#EF5350, style=plot.style_stepline, linewidth=1)
plot(showLevels ? lastSwingLow : na, title="Swing Low (Support)", color=#26A69A, style=plot.style_stepline, linewidth=1)

plotshape(bosBull, title="Bullish BOS", text="BOS ↑", style=shape.triangleup, location=location.belowbar, color=#00E676, size=size.small)
plotshape(bosBear, title="Bearish BOS", text="BOS ↓", style=shape.triangledown, location=location.abovebar, color=#FF5252, size=size.small)
`;

export const VWAP_BANDS_SCRIPT = `//@version=5
indicator(title="VWAP + Standard Deviation Bands", shorttitle="VWAP Bands", overlay=true)

src = input.source(hlc3, title="Source")
stdLen = input.int(20, title="Band Volatility Length", minval=5, maxval=100, step=1)
mult1 = input.float(1.0, title="Inner Band Mult (σ)", minval=0.5, maxval=4.0, step=0.25)
mult2 = input.float(2.0, title="Outer Band Mult (σ)", minval=1.0, maxval=6.0, step=0.25)

v = ta.vwap(src)
dev = ta.stdev(src, stdLen)

u1 = v + dev * mult1
l1 = v - dev * mult1
u2 = v + dev * mult2
l2 = v - dev * mult2

plot(v, title="VWAP", color=#FDD835, linewidth=2)
pu1 = plot(u1, title="+1σ Band", color=#29B6F6, linewidth=1)
pl1 = plot(l1, title="-1σ Band", color=#29B6F6, linewidth=1)
pu2 = plot(u2, title="+2σ Band", color=color.new(#AB47BC, 30), linewidth=1)
pl2 = plot(l2, title="-2σ Band", color=color.new(#AB47BC, 30), linewidth=1)

fill(pu1, pl1, color=color.new(#29B6F6, 88))
fill(pu2, pu1, color=color.new(#AB47BC, 92))
fill(pl1, pl2, color=color.new(#AB47BC, 92))
`;

export const LUXALGO_ORDER_BLOCKS_SCRIPT = `//@version=5
indicator("Order Block Detector [LuxAlgo]"
  , overlay = true
  , max_boxes_count = 500
  , max_labels_count = 500
  , max_lines_count = 500)
detect_mode = input.string('Hybrid (Volume + Structure)', 'Detection Mode', options = ['Hybrid (Volume + Structure)', 'Volume Pivot Only', 'Structure BOS Only'])
length = input.int(5, 'Volume Pivot Length', minval = 1)
struct_len = input.int(5, 'Structure Swing Length', minval = 2, maxval = 30)
disp_mult = input.float(1.2, 'Displacement Strength (ATR)', minval = 0.5, maxval = 4.0, step = 0.1)
bull_ext_last = input.int(4, 'Bullish OB', minval = 1, inline = 'bull')
bg_bull_css = input.color(color.new(#169400, 80), '', inline = 'bull')
bull_css = input.color(#169400, '', inline = 'bull')
bull_avg_css = input.color(color.new(#9598a1, 37), '', inline = 'bull')
bear_ext_last = input.int(4, 'Bearish OB', minval = 1, inline = 'bear')
bg_bear_css = input.color(color.new(#ff1100, 80), '', inline = 'bear')
bear_css = input.color(#ff1100, '', inline = 'bear')
bear_avg_css = input.color(color.new(#9598a1, 37), '', inline = 'bear')
line_style = input.string('⎯⎯⎯', 'Average Line Style', options = ['⎯⎯⎯', '----', '····'])
line_width = input.int(1, 'Average Line Width', minval = 1)
mitigation = input.string('Wick', 'Mitigation Methods', options = ['Wick', 'Close'])
show_past_obs = input.bool(true, 'Show Past (Mitigated) OBs', group = 'History / Learning')
max_past_obs = input.int(25, 'Max Past OBs (Per Side)', minval = 1, maxval = 100, group = 'History / Learning')

get_line_style(style) =>
    out = switch style
        '⎯⎯⎯'  => line.style_solid
        '----' => line.style_dashed
        '····' => line.style_dotted

add_order_block(ob_top, ob_btm, ob_avg, ob_left, top, btm, left_t, min_price_gap, min_time_gap, dedup, max_active)=>
    added = false
    if not na(top) and not na(btm) and not na(left_t) and top > btm
        is_dup = false
        if dedup and array.size(ob_top) > 0
            prev_top = array.get(ob_top, 0)
            prev_btm = array.get(ob_btm, 0)
            prev_left = array.get(ob_left, 0)
            price_overlap = btm <= prev_top + min_price_gap and top >= prev_btm - min_price_gap
            time_close = math.abs(left_t - prev_left) <= min_time_gap
            if price_overlap or time_close
                is_dup := true
        if not is_dup
            avg = math.avg(top, btm)
            array.unshift(ob_top, top)
            array.unshift(ob_btm, btm)
            array.unshift(ob_avg, avg)
            array.unshift(ob_left, left_t)
            if array.size(ob_top) > max_active
                array.pop(ob_top)
                array.pop(ob_btm)
                array.pop(ob_avg)
                array.pop(ob_left)
            added := true
    added

remove_mitigated(ob_top, ob_btm, ob_left, ob_avg, target, cur_target, min_left_for_window, bull, past_top, past_btm, past_left, past_right, past_avg)=>
    mitigated = false
    target_array = bull ? ob_btm : ob_top
    float next_bound = na
    i = array.size(target_array) - 1
    while i >= 0
        element = array.get(target_array, i)
        ob_l = array.get(ob_left, i)
        eff_target = ob_l <= min_left_for_window ? target : cur_target
        if bull ? eff_target < element : eff_target > element
            mitigated := true
            array.unshift(past_top, array.get(ob_top, i))
            array.unshift(past_btm, array.get(ob_btm, i))
            array.unshift(past_left, ob_l)
            array.unshift(past_right, time)
            array.unshift(past_avg, array.get(ob_avg, i))
            if array.size(past_top) > max_past_obs
                array.pop(past_top)
                array.pop(past_btm)
                array.pop(past_left)
                array.pop(past_right)
                array.pop(past_avg)
            array.remove(ob_top, i)
            array.remove(ob_btm, i)
            array.remove(ob_avg, i)
            array.remove(ob_left, i)
        else
            next_bound := na(next_bound) ? element : (bull ? math.max(next_bound, element) : math.min(next_bound, element))
        i := i - 1
    [mitigated, next_bound]

set_order_blocks(ob_top, ob_btm, ob_left, ob_avg, ext_last, bg_css, border_css, lvl_css, live_label)=>
    var ob_box = array.new_box(0)
    var ob_lvl = array.new_line(0)
    if barstate.isfirst
        for i = 0 to ext_last-1
            array.unshift(ob_box, box.new(na,na,na,na
              , xloc = xloc.bar_time
              , extend = extend.right
              , bgcolor = bg_css
              , border_color = color.new(border_css, 25)
              , border_width = 2
              , border_style = line.style_solid
              , text = live_label
              , text_color = color.white))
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

render_past_obs(past_top, past_btm, past_left, past_right, past_avg, base_css, lvl_css, past_label)=>
    if barstate.islast and show_past_obs and array.size(past_top) > 0
        for i = 0 to math.min(max_past_obs - 1, array.size(past_top) - 1)
            p_left = array.get(past_left, i)
            p_right = array.get(past_right, i)
            p_top = array.get(past_top, i)
            p_btm = array.get(past_btm, i)
            p_avg = array.get(past_avg, i)
            box.new(p_left, p_top, p_right, p_btm
              , xloc = xloc.bar_time
              , extend = extend.none
              , bgcolor = color.new(base_css, 91)
              , border_color = color.new(base_css, 65)
              , border_width = 1
              , border_style = line.style_dashed
              , text = past_label
              , text_color = color.new(base_css, 35))
            line.new(p_left, p_avg, p_right, p_avg
              , xloc = xloc.bar_time
              , extend = extend.none
              , color = color.new(lvl_css, 55)
              , style = line.style_dotted
              , width = 1)

var os = 0
var target_bull = 0.
var target_bear = 0.
var bull_top = array.new_float(0)
var bull_btm = array.new_float(0)
var bull_avg = array.new_float(0)
var bull_left = array.new_int(0)
var bear_top = array.new_float(0)
var bear_btm = array.new_float(0)
var bear_avg = array.new_float(0)
var bear_left = array.new_int(0)
var past_bull_top = array.new_float(0)
var past_bull_btm = array.new_float(0)
var past_bull_left = array.new_int(0)
var past_bull_right = array.new_int(0)
var past_bull_avg = array.new_float(0)
var past_bear_top = array.new_float(0)
var past_bear_btm = array.new_float(0)
var past_bear_left = array.new_int(0)
var past_bear_right = array.new_int(0)
var past_bear_avg = array.new_float(0)
var float last_sh = na
var bool last_sh_used = false
var float last_sl = na
var bool last_sl_used = false
var float max_bull_btm = na
var float min_bear_top = na
var bool use_vol = detect_mode == 'Hybrid (Volume + Structure)' or detect_mode == 'Volume Pivot Only'
var bool use_struct = detect_mode == 'Hybrid (Volume + Structure)' or detect_mode == 'Structure BOS Only'
var bool is_close_mit = mitigation == 'Close'
var int max_bull_active = math.max(bull_ext_last * 2, 12)
var int max_bear_active = math.max(bear_ext_last * 2, 12)

n = bar_index
upper = ta.highest(length)
lower = ta.lowest(length)
if is_close_mit
    target_bull := ta.lowest(close, length)
    target_bear := ta.highest(close, length)
else
    target_bull := lower
    target_bear := upper
cur_bull = is_close_mit ? close : low
cur_bear = is_close_mit ? close : high
os := high[length] > upper ? 0 : low[length] < lower ? 1 : os[1]
phv = ta.pivothigh(volume, length, length)

ph_struct = ta.pivothigh(high, struct_len, struct_len)
pl_struct = ta.pivotlow(low, struct_len, struct_len)
atr_val = nz(ta.atr(14), high - low)

if not na(ph_struct)
    last_sh := ph_struct
    last_sh_used := false
if not na(pl_struct)
    last_sl := pl_struct
    last_sl_used := false

bar_dt = n > 0 ? math.max(1, time - time[1]) : 1
min_price_gap = atr_val * 0.5
min_time_gap = bar_dt * struct_len

float bull_ob = na
float bear_ob = na

if use_vol and not na(phv) and os == 1
    if add_order_block(bull_top, bull_btm, bull_avg, bull_left, hl2[length], low[length], time[length], min_price_gap, min_time_gap, use_struct, max_bull_active)
        bull_ob := low[length]
        max_bull_btm := na(max_bull_btm) ? low[length] : math.max(max_bull_btm, low[length])

if use_vol and not na(phv) and os == 0
    if add_order_block(bear_top, bear_btm, bear_avg, bear_left, high[length], hl2[length], time[length], min_price_gap, min_time_gap, use_struct, max_bear_active)
        bear_ob := high[length]
        min_bear_top := na(min_bear_top) ? high[length] : math.min(min_bear_top, high[length])

if use_struct and n >= 2
    bull_bos = not na(last_sh) and not last_sh_used and close > last_sh and (close - open) >= atr_val * 0.4
    bull_disp = not na(pl_struct) and close > high[struct_len] and (close - low[struct_len]) >= atr_val * disp_mult
    if bull_bos or bull_disp
        if bull_bos
            last_sh_used := true
        lookback = math.min(struct_len + 4, n)
        origin_idx = 1
        min_l = low[1]
        for k = 1 to lookback
            if low[k] < min_l
                min_l := low[k]
                origin_idx := k
        if close[origin_idx] >= open[origin_idx] and origin_idx + 1 <= lookback
            if close[origin_idx + 1] < open[origin_idx + 1] and low[origin_idx + 1] <= min_l + atr_val * 0.35
                origin_idx := origin_idx + 1
        s_btm = low[origin_idx]
        s_top = math.max(open[origin_idx], hl2[origin_idx])
        if s_top <= s_btm
            s_top := s_btm + math.max(atr_val * 0.1, 1e-12)
        if add_order_block(bull_top, bull_btm, bull_avg, bull_left, s_top, s_btm, time[origin_idx], min_price_gap, min_time_gap, true, max_bull_active)
            bull_ob := s_btm
            max_bull_btm := na(max_bull_btm) ? s_btm : math.max(max_bull_btm, s_btm)

    bear_bos = not na(last_sl) and not last_sl_used and close < last_sl and (open - close) >= atr_val * 0.4
    bear_disp = not na(ph_struct) and close < low[struct_len] and (high[struct_len] - close) >= atr_val * disp_mult
    if bear_bos or bear_disp
        if bear_bos
            last_sl_used := true
        lookback = math.min(struct_len + 4, n)
        origin_idx = 1
        max_h = high[1]
        for k = 1 to lookback
            if high[k] > max_h
                max_h := high[k]
                origin_idx := k
        if close[origin_idx] <= open[origin_idx] and origin_idx + 1 <= lookback
            if close[origin_idx + 1] > open[origin_idx + 1] and high[origin_idx + 1] >= max_h - atr_val * 0.35
                origin_idx := origin_idx + 1
        s_top = high[origin_idx]
        s_btm = math.min(open[origin_idx], hl2[origin_idx])
        if s_btm >= s_top
            s_btm := s_top - math.max(atr_val * 0.1, 1e-12)
        if add_order_block(bear_top, bear_btm, bear_avg, bear_left, s_top, s_btm, time[origin_idx], min_price_gap, min_time_gap, true, max_bear_active)
            bear_ob := s_top
            min_bear_top := na(min_bear_top) ? s_top : math.min(min_bear_top, s_top)

min_left_win = n >= length ? time[length] : 0

mitigated_bull = false
if not na(max_bull_btm) and (target_bull < max_bull_btm or cur_bull < max_bull_btm)
    [mb, next_mb] = remove_mitigated(bull_top, bull_btm, bull_left, bull_avg, target_bull, cur_bull, min_left_win, true, past_bull_top, past_bull_btm, past_bull_left, past_bull_right, past_bull_avg)
    mitigated_bull := mb
    max_bull_btm := next_mb

mitigated_bear = false
if not na(min_bear_top) and (target_bear > min_bear_top or cur_bear > min_bear_top)
    [mr, next_mr] = remove_mitigated(bear_top, bear_btm, bear_left, bear_avg, target_bear, cur_bear, min_left_win, false, past_bear_top, past_bear_btm, past_bear_left, past_bear_right, past_bear_avg)
    mitigated_bear := mr
    min_bear_top := next_mr

if barstate.islast and show_past_obs
    render_past_obs(past_bull_top, past_bull_btm, past_bull_left, past_bull_right, past_bull_avg, bull_css, bull_avg_css, 'PAST BULL')
    render_past_obs(past_bear_top, past_bear_btm, past_bear_left, past_bear_right, past_bear_avg, bear_css, bear_avg_css, 'PAST BEAR')

if barstate.isfirst or barstate.islast
    set_order_blocks(bull_top, bull_btm, bull_left, bull_avg, bull_ext_last, bg_bull_css, bull_css, bull_avg_css, 'LIVE BULL OB')
    set_order_blocks(bear_top, bear_btm, bear_left, bear_avg, bear_ext_last, bg_bear_css, bear_css, bear_avg_css, 'LIVE BEAR OB')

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

export const LUXALGO_VOLUME_PROFILE_SCRIPT = `// This work is licensed under a Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0) https://creativecommons.org/licenses/by-nc-sa/4.0/
// © LuxAlgo
//@version=5

indicator("Volume Profile with Node Detection [LuxAlgo]", "LuxAlgo - Volume Profile with Node Detection", overlay = true, max_boxes_count = 500, max_bars_back = 5000)

//---------------------------------------------------------------------------------------------------------------------
// Settings
//---------------------------------------------------------------------------------------------------------------------{

display = display.all - display.status_line

vn_volumeNodesGroup = 'Volume Nodes'

vn_peakTTip = 'A volume peak node is recognized when the volume profile nodes for the N preceding and N succeeding nodes are lower than that of the evaluated one, where N is determined by the Node Detection Percent % option'
vn_peaksShow = input.string('Peaks', 'Volume Peaks', options = ['Peaks', 'Clusters', 'None'], inline = 'vnP', tooltip = vn_peakTTip, group = vn_volumeNodesGroup, display = display)
vn_peakVolumeColor = input.color(color.new(color.blue, 50), '', inline = 'vnP', group = vn_volumeNodesGroup)
vn_peaksNumberOfNodes = input.int(9, '  Node Detection Percent %', minval = 0, maxval = 100, group = vn_volumeNodesGroup, display = display) / 100
vn_peaksShow := vn_peaksNumberOfNodes == 0 ? 'None' : vn_peaksShow
vn_peakLinesShow = input.bool(true, 'Volume Peak Node Lines', group = vn_volumeNodesGroup)

vn_troughsTTip  = 'A volume trough node is recognized when the volume profile nodes for the N preceding and N succeeding nodes exceed that of the evaluated one, where N is determined by the Node Detection Percent % option'
vn_troughsShow = input.string('None', 'Volume Troughs', options = ['Troughs', 'Clusters', 'None'], inline = 'vnT', tooltip = vn_troughsTTip, group = vn_volumeNodesGroup, display = display)
vn_troughVolumeColor = input.color(color.new(color.gray, 50), '', inline = 'vnT', group = vn_volumeNodesGroup)
vn_troughsNumberOfNodes = input.int(7, '  Node Detection Percent %', minval = 0, maxval = 100, group = vn_volumeNodesGroup, display = display) / 100
vn_troughsShow := vn_troughsNumberOfNodes == 0 ? 'None' : vn_troughsShow
vn_troughLinesShow = input.bool(false, 'Volume Trough Node Lines', group = vn_volumeNodesGroup)

vn_thresholdTTip = 'A threshold value specified as a percentage is utilized to detect peak/trough volume nodes. If a value is set, the detection will disregard volume node values lower than the specified threshold.'
vn_VolumeNodeThreshold = input.int(1, 'Volume Node Threshold %', minval = 0, maxval = 100, tooltip = vn_thresholdTTip, group = vn_volumeNodesGroup, display = display) / 100

vn_highestNVolumeNodes = input.int(0, 'Highest Volume Nodes', minval = 0, maxval = 31, inline = 'vnL', group = vn_volumeNodesGroup, display = display)
vn_highestVolumeColor = input.color(color.new(color.orange, 25), '', inline = 'vnL', group = vn_volumeNodesGroup)

vn_lowestNVolumeNodes = input.int(0, 'Lowest Volume Nodes', minval = 0, maxval = 31, inline = 'vnH', group = vn_volumeNodesGroup, display = display)
vn_lowestVolumeColor = input.color(color.new(color.navy, 25), '', inline = 'vnH', group = vn_volumeNodesGroup)

vp_componentsGroup = 'Volume Profile - Components'

vp_profileShow = input.bool(true, 'Volume Profile', inline = 'vp', group = vp_componentsGroup)
vp_profileGradientColors = input.string('Gradient Colors', '', options = ['Gradient Colors', 'Classic Colors' ], inline = 'vp', group = vp_componentsGroup)
vp_valueAreaUpColor = input.color(color.new(#2962ff, 30), '  Value Area Up / Down', inline = 'VA', group = vp_componentsGroup)
vp_valueAreaDownColor = input.color(color.new(#fbc02d, 30), '/', inline = 'VA', group = vp_componentsGroup)
vp_profileUpVolumeColor = input.color(color.new(#5d606b, 50), '  Profile Up / Down Volume', inline = 'VP', group = vp_componentsGroup)
vp_profileDownVolumeColor = input.color(color.new(#d1d4dc, 50), '/', inline = 'VP', group = vp_componentsGroup)

vp_pocShow = input.string('Regular', 'Point of Control', options = ['Developing', 'Regular', 'None'], inline = 'poc', group = vp_componentsGroup, display = display)
vp_pocColor = input.color(#fbc02d, '', inline = 'poc', group = vp_componentsGroup)
vp_pocWidth = input.int(2, 'Width', minval = 1, inline = 'poc', group = vp_componentsGroup, display = display)

vp_vahShow = input.bool(true, 'Value Area High (VAH)', inline = 'vah', group = vp_componentsGroup)
vp_vahColor = input.color(#2962ff, '', inline = 'vah', group = vp_componentsGroup)

vp_valShow = input.bool(true, 'Value Area Low (VAL)', inline = 'val', group = vp_componentsGroup)
vp_valColor = input.color(#2962ff, '', inline = 'val', group = vp_componentsGroup)

vp_profileLevels = input.string('Small', "Profile Price Labels", options=['Tiny', 'Small', 'Normal', 'None'], group = vp_componentsGroup, display = display)

vp_displayGroup = 'Volume Profile - Display Settings'

vp_profileLength = input.int(360, 'Profile Lookback Length', minval = 10, maxval = 5000, step = 10, group = vp_displayGroup, display = display)
vp_profileLength := last_bar_index < vp_profileLength ? last_bar_index : vp_profileLength - 1

vp_valueAreaThreshold = input.float(70, 'Value Area (%)', minval = 0, maxval = 100, group = vp_displayGroup, display = display) / 100

vp_profilePlacement = input.string('Right', 'Profile Placement', options = ['Right', 'Left'], group = vp_displayGroup, display = display), profilePlacementRight = vp_profilePlacement == 'Right'
vp_profileNumberOfRows = input.int(100, 'Profile Number of Rows' , minval = 30, maxval = 300 , step = 10, group = vp_displayGroup, display = display)
vp_profileWidth = input.float(31, 'Profile Width', minval = 0, maxval = 250, group = vp_displayGroup, display = display) / 100
vp_profileHorizontalOffset = input.int(13, 'Profile Horizontal Offset', maxval = 50, group = vp_displayGroup, display = display)

vp_valueAreaBackground = input.bool(false, 'Value Area Background  ', inline = 'vBG', group = vp_displayGroup)
vp_valueAreaBackgroundColor = input.color(color.new(#2962ff, 89), '', inline = 'vBG', group = vp_displayGroup)

vp_profileBackground = input.bool(false, 'Profile Range Background ', inline = 'pBG', group = vp_displayGroup)
vp_profileBackgroundColor  = input.color(color.new(#2962ff, 95), '', inline = 'pBG', group = vp_displayGroup)

//---------------------------------------------------------------------------------------------------------------------}
// User Defined Types
//---------------------------------------------------------------------------------------------------------------------{

type BAR
    float open   = open
    float high   = high
    float low    = low
    float close  = close
    float volume = volume
    int   index  = bar_index

type barData
    float [] barHigh
    float [] barLow
    float [] barVolume
    bool  [] barPolarity
    int   [] barCount

type volumeData
    float [] totalVolume
    float [] bullishVolume
    float [] bearishVolume
    int   [] endProfileIndex
    bool  [] peakVolume
    bool  [] troughVolume

type volumeProfile
    box         []  boxes
    chart.point []  pocPoints
    polyline        pocPolyline
    int             pocLevel
    int             vahLevel
    int             valLevel
    int             startIndex

//---------------------------------------------------------------------------------------------------------------------}
// Variables
//---------------------------------------------------------------------------------------------------------------------{

BAR bar = BAR.new()
BAR [] ltfBarData = array.new<BAR> (1, BAR.new())

var barData barDataArray = barData.new(
     array.new <float> (0),
     array.new <float> (0),
     array.new <float> (0),
     array.new <bool>  (0),
     array.new <int>   (0)
 )

var volumeProfile VP = volumeProfile.new(
     array.new<box>         (0),
     array.new<chart.point> (0),
     polyline.new           (array.new<chart.point>(0)), na, na, na, na
 )

var float highestPrice = na
var float lowestPrice = na
var line [] nodeLines = array.new<line>(0)

//---------------------------------------------------------------------------------------------------------------------}
// Functions / Methods
//---------------------------------------------------------------------------------------------------------------------{

renderLine(_x1, _y1, _x2, _y2, _xloc, _extend, _color, _style, _width) =>
    var id = line.new(_x1, _y1, _x2, _y2, _xloc, _extend, _color, _style, _width)
    line.set_xy1(id, _x1, _y1)
    line.set_xy2(id, _x2, _y2)
    line.set_color(id, _color)

renderLabel(_x, _y, _text, _color, _style, _textcolor, _size, _tooltip) =>
    var lb = label.new(_x, _y, _text, xloc.bar_index, yloc.price, _color, _style, _textcolor, _size, text.align_left, _tooltip)
    lb.set_xy(_x, _y)
    lb.set_text(_text)
    lb.set_tooltip(_tooltip)
    lb.set_textcolor(_textcolor)

requestBarData(_lowerTimeframe) => request.security_lower_tf(syminfo.tickerid, _lowerTimeframe, BAR.new(), ignore_invalid_timeframe = true)

calculateTimeframe(_depth) =>
    int tfInMs = timeframe.in_seconds(timeframe.period)
    int  mInMS = 60

    if _depth == 2
        switch
            tfInMs <                 30  =>  '1S'
            tfInMs <          1 * mInMS  =>  '5S'
            tfInMs <=        15 * mInMS  =>   '1'
            tfInMs <=        60 * mInMS  =>   '5'
            tfInMs <=       240 * mInMS  =>  '15'
            tfInMs <=      1440 * mInMS  =>  '60'
            => 'D'
    else
        switch
            tfInMs <                 15  =>  '1S'
            tfInMs <                 30  =>  '5S'
            tfInMs <          1 * mInMS  => '15S'
            tfInMs <=         5 * mInMS  =>   '1'
            tfInMs <=        15 * mInMS  =>   '5'
            tfInMs <=        60 * mInMS  =>  '15'
            tfInMs <=       240 * mInMS  =>  '60'
            tfInMs <=      1440 * mInMS  => '240'
            => 'D'

getTextSize(_text) =>
    switch _text
        'Tiny'   => size.tiny
        'Small'  => size.small
        'Normal' => size.normal
        => size.auto

//---------------------------------------------------------------------------------------------------------------------}
// Calculations - Volume Profile
//---------------------------------------------------------------------------------------------------------------------{

profileLevelsSize = getTextSize(vp_profileLevels)

if bar.index == last_bar_index - vp_profileLength
    VP.startIndex := bar.index
    lowestPrice   := bar.low
    highestPrice  := bar.high
else if bar.index > last_bar_index - vp_profileLength
    lowestPrice   := math.min(bar.low, lowestPrice)
    highestPrice  := math.max(bar.high, highestPrice)

if bar.index >= last_bar_index - vp_profileLength
    if vp_profileLength <= 700
        ltfBarData := requestBarData(calculateTimeframe(2))
    else
        ltfBarData := array.new<BAR>(1, BAR.new(bar.open, bar.high, bar.low, bar.close, bar.volume))

if not barstate.islast and (bar.index >= last_bar_index - vp_profileLength) and bar.index < last_bar_index and ltfBarData.size() > 0
    if not na(ltfBarData.get(0).volume)
        for currentLtfBar = 0 to ltfBarData.size() - 1
            barDataArray.barHigh.push(ltfBarData.get(currentLtfBar).high)
            barDataArray.barLow.push(ltfBarData.get(currentLtfBar).low)
            barDataArray.barVolume.push(nz(ltfBarData.get(currentLtfBar).volume))
            barDataArray.barPolarity.push(ltfBarData.get(currentLtfBar).close > ltfBarData.get(currentLtfBar).open)

        barDataArray.barCount.push(ltfBarData.size())

priceStep = (highestPrice - lowestPrice) / vp_profileNumberOfRows

if barstate.islast and ltfBarData.size() > 0 and not na(priceStep) and priceStep > 0
    volumeData volumeDataArray = volumeData.new(
         array.new <float> (vp_profileNumberOfRows, 0.),
         array.new <float> (vp_profileNumberOfRows, 0.),
         array.new <float> (vp_profileNumberOfRows, 0.),
         array.new <int>   (vp_profileNumberOfRows, 0 ),
         array.new <bool>  (vp_profileNumberOfRows, false),
         array.new <bool>  (vp_profileNumberOfRows, false)
     )

    if VP.boxes.size() > 0
        for boxIndex = 0 to VP.boxes.size() - 1
            box.delete(VP.boxes.shift())

    if nodeLines.size() > 0
        for nlIndex = 0 to nodeLines.size() - 1
            line.delete(nodeLines.shift())

    if barDataArray.barCount.size() > vp_profileLength
        barCount = barDataArray.barCount.shift()
        for barCountIndex = 0 to barCount - 1
            barDataArray.barHigh.shift()
            barDataArray.barLow.shift()
            barDataArray.barVolume.shift()
            barDataArray.barPolarity.shift()

    VP.pocPoints.clear()
    VP.pocPolyline.delete()

    if not na(ltfBarData.get(0).volume)
        for currentLtfBar = 0 to ltfBarData.size() - 1
            barDataArray.barHigh.push(ltfBarData.get(currentLtfBar).high)
            barDataArray.barLow.push(ltfBarData.get(currentLtfBar).low)
            barDataArray.barVolume.push(nz(ltfBarData.get(currentLtfBar).volume))
            barDataArray.barPolarity.push(ltfBarData.get(currentLtfBar).close > ltfBarData.get(currentLtfBar).open)

        barDataArray.barCount.push(ltfBarData.size())

    barIndex = vp_profileLength
    numberOfBars = 0
    arraySize = barDataArray.barVolume.size()

    if arraySize > 0
        for arrayIndex = 0 to arraySize - 1

            levelHigh   = barDataArray.barHigh.get(arrayIndex)
            levelLow    = barDataArray.barLow.get(arrayIndex)
            levelVolume = barDataArray.barVolume.get(arrayIndex)
            levelRange  = levelHigh - levelLow

            int startSlotIndex = math.max(math.floor((levelLow - lowestPrice) / priceStep), 0)
            int endSlotIndex   = math.min(math.floor((levelHigh - lowestPrice) / priceStep), vp_profileNumberOfRows - 1)

            for priceLevelIndex = startSlotIndex to endSlotIndex
                float priceLevel = lowestPrice + priceLevelIndex * priceStep

                float volumeProportion = if levelRange <= 0
                    1.0
                else if levelLow >= priceLevel and levelHigh > priceLevel + priceStep
                    (priceLevel + priceStep - levelLow) / levelRange
                else if levelHigh <= priceLevel + priceStep and levelLow < priceLevel
                    (levelHigh - priceLevel) / levelRange
                else if levelLow >= priceLevel and levelHigh <= priceLevel + priceStep
                    1.0
                else
                    priceStep / levelRange

                volumeDataArray.totalVolume.set(priceLevelIndex, volumeDataArray.totalVolume.get(priceLevelIndex) + levelVolume * volumeProportion)

                if barDataArray.barPolarity.get(arrayIndex)
                    volumeDataArray.bullishVolume.set(priceLevelIndex, volumeDataArray.bullishVolume.get(priceLevelIndex) + levelVolume * volumeProportion)

            if vp_pocShow == 'Developing'
                int countIdx = vp_profileLength - barIndex
                if countIdx >= 0 and countIdx < barDataArray.barCount.size()
                    int curCount = barDataArray.barCount.get(countIdx)
                    if arrayIndex == curCount and numberOfBars == 0
                        VP.pocPoints.push(chart.point.from_index(bar.index[barIndex], math.avg(bar.high[barIndex], bar.low[barIndex])))
                        VP.pocPoints.push(chart.point.from_index(bar.index[barIndex] + 1, lowestPrice + (volumeDataArray.totalVolume.indexof(volumeDataArray.totalVolume.max()) + .5) * priceStep))
                        numberOfBars += curCount
                        barIndex -= 1
                    else if arrayIndex == numberOfBars + curCount
                        VP.pocPoints.push(chart.point.from_index(bar.index[barIndex], lowestPrice + (volumeDataArray.totalVolume.indexof(volumeDataArray.totalVolume.max()) + .5) * priceStep))
                        numberOfBars += curCount
                        barIndex -= 1

        //-------------------------------------------------------------------------------------------------------------
        // Value Area (POC / VAH / VAL) & Bearish Volume
        //-------------------------------------------------------------------------------------------------------------
        float maxVol = volumeDataArray.totalVolume.max()
        float totalProfileVol = volumeDataArray.totalVolume.sum()

        if maxVol > 0 and totalProfileVol > 0
            for idx = 0 to vp_profileNumberOfRows - 1
                float tot = volumeDataArray.totalVolume.get(idx)
                float bull = volumeDataArray.bullishVolume.get(idx)
                volumeDataArray.bearishVolume.set(idx, math.max(0., tot - bull))

            int pocIdx = volumeDataArray.totalVolume.indexof(maxVol)
            VP.pocLevel := pocIdx

            float vaTarget = totalProfileVol * vp_valueAreaThreshold
            float vaAccum = volumeDataArray.totalVolume.get(pocIdx)
            int vaHigh = pocIdx
            int vaLow = pocIdx

            while vaAccum < vaTarget and (vaHigh < vp_profileNumberOfRows - 1 or vaLow > 0)
                float upperVol = vaHigh < vp_profileNumberOfRows - 1 ? volumeDataArray.totalVolume.get(vaHigh + 1) : -1.
                float lowerVol = vaLow > 0 ? volumeDataArray.totalVolume.get(vaLow - 1) : -1.
                if upperVol >= lowerVol and vaHigh < vp_profileNumberOfRows - 1
                    vaHigh += 1
                    vaAccum += upperVol
                else if vaLow > 0
                    vaLow -= 1
                    vaAccum += lowerVol
                else
                    break

            VP.vahLevel := vaHigh
            VP.valLevel := vaLow

            //---------------------------------------------------------------------------------------------------------
            // Volume Peak & Trough Node Detection
            //---------------------------------------------------------------------------------------------------------
            int peakSpan = math.max(1, int(math.round(vp_profileNumberOfRows * vn_peaksNumberOfNodes)))
            int troughSpan = math.max(1, int(math.round(vp_profileNumberOfRows * vn_troughsNumberOfNodes)))
            float minNodeVol = maxVol * vn_VolumeNodeThreshold

            for row = 0 to vp_profileNumberOfRows - 1
                float rowVol = volumeDataArray.totalVolume.get(row)
                if vn_peaksShow != 'None' and rowVol >= minNodeVol
                    bool isPeak = true
                    int lo = math.max(0, row - peakSpan)
                    int hi = math.min(vp_profileNumberOfRows - 1, row + peakSpan)
                    for k = lo to hi
                        if k != row and volumeDataArray.totalVolume.get(k) > rowVol
                            isPeak := false
                            break
                    volumeDataArray.peakVolume.set(row, isPeak)

                if vn_troughsShow != 'None' and rowVol >= minNodeVol
                    bool isTrough = true
                    int loT = math.max(0, row - troughSpan)
                    int hiT = math.min(vp_profileNumberOfRows - 1, row + troughSpan)
                    for k = loT to hiT
                        if k != row and volumeDataArray.totalVolume.get(k) < rowVol
                            isTrough := false
                            break
                    volumeDataArray.troughVolume.set(row, isTrough)

            //---------------------------------------------------------------------------------------------------------
            // Render Profile Boxes, Peak/Trough Nodes, and POC / VAH / VAL Lines
            //---------------------------------------------------------------------------------------------------------
            int maxProfileBars = math.max(8, math.min(28, int(math.round(vp_profileWidth * 85))))
            int rightAnchor = last_bar_index + math.min(math.max(vp_profileHorizontalOffset, 2), 15) + 18
            int leftAnchor = nz(VP.startIndex, 0)

            if vp_profileBackground
                VP.boxes.push(box.new(leftAnchor, highestPrice, last_bar_index, lowestPrice, border_color = na, bgcolor = vp_profileBackgroundColor, xloc = xloc.bar_index))

            if vp_valueAreaBackground
                float vahPriceBg = lowestPrice + (VP.vahLevel + 1) * priceStep
                float valPriceBg = lowestPrice + VP.valLevel * priceStep
                VP.boxes.push(box.new(leftAnchor, vahPriceBg, last_bar_index, valPriceBg, border_color = na, bgcolor = vp_valueAreaBackgroundColor, xloc = xloc.bar_index))

            for row = 0 to vp_profileNumberOfRows - 1
                float rowVol = volumeDataArray.totalVolume.get(row)
                if rowVol > 0
                    float rowBottom = lowestPrice + row * priceStep
                    float rowTop = rowBottom + priceStep
                    int barLen = math.max(1, int(math.round((rowVol / maxVol) * maxProfileBars)))
                    bool inVA = row >= VP.valLevel and row <= VP.vahLevel

                    int boxLeft = profilePlacementRight ? rightAnchor - barLen : leftAnchor
                    int boxRight = profilePlacementRight ? rightAnchor : leftAnchor + barLen

                    if vp_profileShow
                        if vp_profileGradientColors == 'Gradient Colors'
                            color gradCol = inVA ? color.from_gradient(rowVol, 0., maxVol, vp_valueAreaUpColor, vp_valueAreaDownColor) : color.from_gradient(rowVol, 0., maxVol, vp_profileUpVolumeColor, vp_profileDownVolumeColor)
                            VP.boxes.push(box.new(boxLeft, rowTop, boxRight, rowBottom, border_color = na, bgcolor = gradCol, xloc = xloc.bar_index))
                        else
                            float bullRatio = volumeDataArray.bullishVolume.get(row) / rowVol
                            int bullLen = math.max(0, int(math.round(barLen * bullRatio)))
                            color upCol = inVA ? vp_valueAreaUpColor : vp_profileUpVolumeColor
                            color dnCol = inVA ? vp_valueAreaDownColor : vp_profileDownVolumeColor
                            if profilePlacementRight
                                if bullLen > 0
                                    VP.boxes.push(box.new(rightAnchor - bullLen, rowTop, rightAnchor, rowBottom, border_color = na, bgcolor = upCol, xloc = xloc.bar_index))
                                if barLen - bullLen > 0
                                    VP.boxes.push(box.new(rightAnchor - barLen, rowTop, rightAnchor - bullLen, rowBottom, border_color = na, bgcolor = dnCol, xloc = xloc.bar_index))
                            else
                                if bullLen > 0
                                    VP.boxes.push(box.new(leftAnchor, rowTop, leftAnchor + bullLen, rowBottom, border_color = na, bgcolor = upCol, xloc = xloc.bar_index))
                                if barLen - bullLen > 0
                                    VP.boxes.push(box.new(leftAnchor + bullLen, rowTop, leftAnchor + barLen, rowBottom, border_color = na, bgcolor = dnCol, xloc = xloc.bar_index))

                    // Peak / Trough Node Highlight Boxes & Horizontal Lines
                    if volumeDataArray.peakVolume.get(row) and vn_peaksShow != 'None'
                        int nodeLeft = profilePlacementRight ? rightAnchor - barLen : leftAnchor
                        int nodeRight = profilePlacementRight ? rightAnchor : leftAnchor + barLen
                        VP.boxes.push(box.new(nodeLeft, rowTop + priceStep * 0.25, nodeRight, rowBottom - priceStep * 0.25, border_color = color.new(vn_peakVolumeColor, 10), border_width = 1, bgcolor = vn_peakVolumeColor, xloc = xloc.bar_index))
                        if vn_peakLinesShow
                            float peakMid = lowestPrice + (row + .5) * priceStep
                            int peakLineEnd = profilePlacementRight ? rightAnchor : last_bar_index
                            nodeLines.push(line.new(leftAnchor, peakMid, peakLineEnd, peakMid, xloc = xloc.bar_index, extend = extend.none, color = color.new(vn_peakVolumeColor, 20), style = line.style_dotted, width = 1))

                    if volumeDataArray.troughVolume.get(row) and vn_troughsShow != 'None'
                        int tLeft = profilePlacementRight ? rightAnchor - barLen : leftAnchor
                        int tRight = profilePlacementRight ? rightAnchor : leftAnchor + barLen
                        VP.boxes.push(box.new(tLeft, rowTop, tRight, rowBottom, border_color = color.new(vn_troughVolumeColor, 20), border_width = 1, bgcolor = vn_troughVolumeColor, xloc = xloc.bar_index))
                        if vn_troughLinesShow
                            float troughMid = lowestPrice + (row + .5) * priceStep
                            int troughLineEnd = profilePlacementRight ? rightAnchor : last_bar_index
                            nodeLines.push(line.new(leftAnchor, troughMid, troughLineEnd, troughMid, xloc = xloc.bar_index, extend = extend.none, color = color.new(vn_troughVolumeColor, 20), style = line.style_dotted, width = 1))

            int lineEndX = profilePlacementRight ? rightAnchor : last_bar_index
            if vp_pocShow == 'Regular' or vp_pocShow == 'Developing'
                float pocPrice = lowestPrice + (VP.pocLevel + .5) * priceStep
                renderLine(leftAnchor, pocPrice, lineEndX, pocPrice, xloc.bar_index, extend.none, vp_pocColor, line.style_solid, vp_pocWidth)

            if vp_vahShow
                float vahPrice = lowestPrice + (VP.vahLevel + 1) * priceStep
                renderLine(leftAnchor, vahPrice, lineEndX, vahPrice, xloc.bar_index, extend.none, vp_vahColor, line.style_dashed, 1)

            if vp_valShow
                float valPrice = lowestPrice + VP.valLevel * priceStep
                renderLine(leftAnchor, valPrice, lineEndX, valPrice, xloc.bar_index, extend.none, vp_valColor, line.style_dashed, 1)
`;

export const CHARTPRIME_SR_RETEST_SCRIPT = `//@version=5
indicator(title = "Support/Resistance Re-test Finder [ChartPrime]", overlay = true, max_lines_count = 500, max_boxes_count = 500)

MAIN_GROUP       = "Main Settings"
VPVR_GROUP       = "VPVR Confluence (250-Row)"
FILTER_GROUP     = "Confirmation & Filters"
DELETE_GROUP     = "Deletion Settings"
COSMETIC_GROUP   = "Cosmetic Settings"

levelMethod = input.string(title = "Detection Method", defval = "Wick", options = ["Wick", "Body"], group = MAIN_GROUP)
leftBars = input.int(title = "Left Bars", defval = 8, group = MAIN_GROUP, inline = "pivot")
rightBars = input.int(title = "Right Bars", defval = 8, group = MAIN_GROUP, inline = "pivot")
retestLogic = input.bool(title = "Retest Weaker", defval = false, tooltip = "Retest makes level weaker vs retest makes level stronger", group = MAIN_GROUP)
showPending = input.bool(true, title = "Show Pending Watch Levels", group = MAIN_GROUP)
maxPending = input.int(3, title = "Max Pending Levels (Per Side)", minval = 1, maxval = 15, group = MAIN_GROUP)
zoneAtrMult = input.float(0.25, title = "Zone Tolerance (ATR)", minval = 0.0, maxval = 1.5, step = 0.05, group = MAIN_GROUP)
trackMultiRetest = input.bool(true, title = "Track Repeat Retests (R2/R3)", group = MAIN_GROUP)

useVpvr = input.bool(true, title = "Enable VPVR Confluence", group = VPVR_GROUP)
vpvrRows = input.int(250, title = "VPVR Row Number", minval = 50, maxval = 300, step = 10, group = VPVR_GROUP)
vpvrLookback = input.int(250, title = "VPVR Lookback Bars", minval = 50, maxval = 1000, step = 50, group = VPVR_GROUP)
vpvrHvnMult = input.float(1.4, title = "HVN Density Multiplier", minval = 0.8, maxval = 4.0, step = 0.1, group = VPVR_GROUP)
vpvrStrict = input.bool(false, title = "Only Show VPVR HVN Retests", group = VPVR_GROUP)

volConfirm = input.bool(true, title = "Highlight High-Vol Retests (R+)", group = FILTER_GROUP)
volMult = input.float(1.2, title = "Volume Surge Multiplier", minval = 0.5, maxval = 5.0, step = 0.1, group = FILTER_GROUP)
volStrict = input.bool(false, title = "Hide Low-Volume Retests", group = FILTER_GROUP)
useTrendFilter = input.bool(false, title = "EMA Trend Filter", group = FILTER_GROUP)
trendEmaLen = input.int(50, title = "Trend EMA Length", minval = 5, maxval = 200, group = FILTER_GROUP)

definitionOfDelete = input.string(title = "Delete Definition", defval = "Stop Updating Level", options = ["Stop Updating Level", "Completely Delete Level", "Stop Updating Level & Turn Level Unique Color"], group = DELETE_GROUP)
flipsUntilDeletion = input.int(title = "Breakouts Until Level Deletes", defval = 1, group = DELETE_GROUP)
ageUntilDeletion = input.int(title = "Bars Until Level Deletes", defval = 300, group = DELETE_GROUP)
breakBufAtr = input.float(0.2, title = "Breakout Buffer (ATR)", minval = 0.0, maxval = 1.5, step = 0.05, group = DELETE_GROUP)

supportColor = input.color(title = "Initial Support Re-Test Color", defval = color.rgb(76, 175, 79, 50), group = COSMETIC_GROUP)
resistanceColor = input.color(title = "Initial Resistance Re-Test Color", defval = color.rgb(255, 82, 82, 50), group = COSMETIC_GROUP)
uniqueDeleteColor = input.color(title = "Unique Deletion Color", defval = color.rgb(120, 123, 134, 50), group = COSMETIC_GROUP)
changeColorMethod = input.string(title = "Change Color Method", defval = "Price Above/Below", options = ["Price Above/Below", "Fade Out Based On Age"], group = COSMETIC_GROUP)
lineWidth = input.int(title = "Line Width", defval = 10, group = COSMETIC_GROUP)

type flipLevelManager
    array<string> variation
    array<line> lineArray
    array<int> lineAge
    array<int> lineFlips
    array<int> linePhase
    array<int> retestCount
    array<int> lastRetestBar

var bool isWickMethod = levelMethod == "Wick"
var bool isFadeColor = changeColorMethod == "Fade Out Based On Age"
var bool isCompleteDelete = definitionOfDelete == "Completely Delete Level"
var bool isStopDelete = definitionOfDelete == "Stop Updating Level"

pivotHigh = ta.pivothigh(
 isWickMethod ?
  high : close > open ? close : open,
   leftBars,
     rightBars)

pivotLow = ta.pivotlow(
 isWickMethod ?
  low : close < open ? close : open,
   leftBars,
     rightBars)

isVpvrHvn(levelPrice, rHigh, rLow, lookback, rows, mult) =>
    bool res = false
    float span = rHigh - rLow
    if not na(span) and span > 0 and rows > 0
        float rowStep = span / rows
        float bandLo = levelPrice - rowStep * 1.5
        float bandHi = levelPrice + rowStep * 1.5
        float totalVol = 0.0
        float nodeVol = 0.0
        int bars = math.min(lookback - 1, bar_index)
        for k = 0 to bars
            float bVol = nz(volume[k], 0.0)
            if bVol > 0
                totalVol += bVol
                float bLo = low[k]
                float bHi = high[k]
                if bHi >= bandLo and bLo <= bandHi
                    float bSpan = bHi - bLo
                    if bSpan <= 0
                        nodeVol += bVol
                    else
                        float ovLo = math.max(bLo, bandLo)
                        float ovHi = math.min(bHi, bandHi)
                        float frac = math.max(0.0, (ovHi - ovLo) / bSpan)
                        nodeVol += bVol * frac
        if totalVol > 0 and nodeVol >= (totalVol / rows) * 3.0 * mult
            res := true
    res

atrVal = ta.atr(14)
zoneBuf = nz(atrVal, 0.) * zoneAtrMult
breakBuf = nz(atrVal, 0.) * breakBufAtr
volSma = ta.sma(volume, 20)
isHighVol = volume >= nz(volSma, 0.) * volMult
trendEma = ta.ema(close, trendEmaLen)
supTrendOk = not useTrendFilter or close >= trendEma
resTrendOk = not useTrendFilter or close <= trendEma
var float runHigh = high
var float runLow = low
runHigh := math.max(runHigh, high)
runLow := math.min(runLow, low)
vpvrHigh = nz(ta.highest(high, vpvrLookback), runHigh)
vpvrLow = nz(ta.lowest(low, vpvrLookback), runLow)

newHigh = not na(pivotHigh)
newLow  = not na(pivotLow)

newTestedSupport        = false
newTestedResistance     = false
newTestedSupportHvn     = false
newTestedResistanceHvn  = false
supRetest2              = false
supRetest3              = false
resRetest2              = false
resRetest3              = false
supportBrokeDownside    = false
supportBrokeUpside      = false
resistanceBrokeDownside = false
resistanceBrokeUpside   = false

var firstPhaseHigh  = array.new_float()
var firstPhaseHighI = array.new_int()
var firstPhaseLow   = array.new_float()
var firstPhaseLowI  = array.new_int()

var secondPhaseHigh  = array.new_float()
var secondPhaseHighI = array.new_int()
var secondPhaseLow   = array.new_float()
var secondPhaseLowI  = array.new_int()

var flipManager = flipLevelManager.new(
 array.new_string(),
  array.new_line(),
   array.new_int(),
     array.new_int(),
      array.new_int(),
       array.new_int(),
        array.new_int())

if barstate.isconfirmed
    if newHigh
        array.push(firstPhaseHigh, pivotHigh)
        array.push(firstPhaseHighI, bar_index[rightBars])

    if newLow
        array.push(firstPhaseLow, pivotLow)
        array.push(firstPhaseLowI, bar_index[rightBars])

    if array.size(secondPhaseHigh) > 0
        for i = array.size(secondPhaseHigh) - 1 to 0
            price = array.get(secondPhaseHigh, i)
            index = array.get(secondPhaseHighI, i)

            if low <= price + zoneBuf and close > price and close > open and supTrendOk
                bool hvnHit = useVpvr ? isVpvrHvn(price, vpvrHigh, vpvrLow, vpvrLookback, vpvrRows, vpvrHvnMult) : false
                if not (useVpvr and vpvrStrict and not hvnHit)
                    newLine = line.new(
                     x1 = index, y1 = price,
                      x2 = bar_index, y2 = price,
                       xloc = xloc.bar_index, extend = extend.none,
                         color = supportColor, width = lineWidth)

                    array.push(flipManager.lineArray, newLine)
                    array.push(flipManager.variation, "Support")
                    array.push(flipManager.lineAge, 0)
                    array.push(flipManager.lineFlips, 0)
                    array.push(flipManager.linePhase, 1)
                    array.push(flipManager.retestCount, 1)
                    array.push(flipManager.lastRetestBar, bar_index)
                    newTestedSupport := true
                    if hvnHit
                        newTestedSupportHvn := true
                array.remove(secondPhaseHigh, i)
                array.remove(secondPhaseHighI, i)

            else if bar_index - index > 1000 or close < price - breakBuf
                array.remove(secondPhaseHigh, i)
                array.remove(secondPhaseHighI, i)

    if array.size(secondPhaseLow) > 0
        for i = array.size(secondPhaseLow) - 1 to 0
            price = array.get(secondPhaseLow, i)
            index = array.get(secondPhaseLowI, i)

            if high >= price - zoneBuf and close < price and close < open and resTrendOk
                bool hvnHit = useVpvr ? isVpvrHvn(price, vpvrHigh, vpvrLow, vpvrLookback, vpvrRows, vpvrHvnMult) : false
                if not (useVpvr and vpvrStrict and not hvnHit)
                    newLine = line.new(
                     x1 = index, y1 = price,
                      x2 = bar_index, y2 = price,
                       xloc = xloc.bar_index, extend = extend.none,
                         color = resistanceColor, width = lineWidth)

                    array.push(flipManager.lineArray, newLine)
                    array.push(flipManager.variation, "Resistance")
                    array.push(flipManager.lineAge, 0)
                    array.push(flipManager.lineFlips, 0)
                    array.push(flipManager.linePhase, -1)
                    array.push(flipManager.retestCount, 1)
                    array.push(flipManager.lastRetestBar, bar_index)
                    newTestedResistance := true
                    if hvnHit
                        newTestedResistanceHvn := true
                array.remove(secondPhaseLow, i)
                array.remove(secondPhaseLowI, i)

            else if bar_index - index > 1000 or close > price + breakBuf
                array.remove(secondPhaseLow, i)
                array.remove(secondPhaseLowI, i)

    if array.size(firstPhaseHigh) > 0
        for i = array.size(firstPhaseHigh) - 1 to 0
            price = array.get(firstPhaseHigh, i)
            index = array.get(firstPhaseHighI, i)

            if low > price
                array.push(secondPhaseHigh, price)
                array.push(secondPhaseHighI, index)
                array.remove(firstPhaseHigh, i)
                array.remove(firstPhaseHighI, i)
            else if bar_index - index > 1000
                array.remove(firstPhaseHigh, i)
                array.remove(firstPhaseHighI, i)

    if array.size(firstPhaseLow) > 0
        for i = array.size(firstPhaseLow) - 1 to 0
            price = array.get(firstPhaseLow, i)
            index = array.get(firstPhaseLowI, i)

            if high < price
                array.push(secondPhaseLow, price)
                array.push(secondPhaseLowI, index)
                array.remove(firstPhaseLow, i)
                array.remove(firstPhaseLowI, i)
            else if bar_index - index > 1000
                array.remove(firstPhaseLow, i)
                array.remove(firstPhaseLowI, i)

    if array.size(flipManager.lineArray) > 0
        for i = array.size(flipManager.lineArray) - 1 to 0
            lineObject = array.get(flipManager.lineArray, i)
            lineAge   = array.get(flipManager.lineAge, i)
            lineType  = array.get(flipManager.variation, i)
            lineFlips = array.get(flipManager.lineFlips, i)
            linePhase = array.get(flipManager.linePhase, i)
            rCount    = array.get(flipManager.retestCount, i)
            lastRet   = array.get(flipManager.lastRetestBar, i)

            linePrice  = line.get_y1(lineObject)
            line.set_x2(lineObject, bar_index + 1)

            if isFadeColor
                lineColor = lineType == "Support" ? supportColor : resistanceColor
                line.set_color(lineObject, color.from_gradient(lineAge, 0, ageUntilDeletion, lineColor, color.new(lineColor, 100)))
            else
                line.set_color(lineObject, close > linePrice ? supportColor : resistanceColor)

            array.set(flipManager.lineAge, i, lineAge + 1)

            if trackMultiRetest and bar_index - lastRet >= 3
                if linePhase == 1 and low <= linePrice + zoneBuf and close > linePrice and close > open and supTrendOk
                    nextCount = rCount + 1
                    array.set(flipManager.retestCount, i, nextCount)
                    array.set(flipManager.lastRetestBar, i, bar_index)
                    if not volStrict or isHighVol
                        if nextCount == 2
                            supRetest2 := true
                        else if nextCount >= 3
                            supRetest3 := true
                else if linePhase == -1 and high >= linePrice - zoneBuf and close < linePrice and close < open and resTrendOk
                    nextCount = rCount + 1
                    array.set(flipManager.retestCount, i, nextCount)
                    array.set(flipManager.lastRetestBar, i, bar_index)
                    if not volStrict or isHighVol
                        if nextCount == 2
                            resRetest2 := true
                        else if nextCount >= 3
                            resRetest3 := true

            if lineType == "Support"
                if linePhase == 1 and close < linePrice - breakBuf
                    lineFlips := lineFlips + 1
                    array.set(flipManager.lineFlips, i, lineFlips)
                    array.set(flipManager.linePhase, i, -1)
                    supportBrokeDownside := true
                else if linePhase == -1 and close > linePrice + breakBuf
                    lineFlips := lineFlips + 1
                    array.set(flipManager.lineFlips, i, lineFlips)
                    array.set(flipManager.linePhase, i, 1)
                    supportBrokeUpside := true
            else
                if linePhase == -1 and close > linePrice + breakBuf
                    lineFlips := lineFlips + 1
                    array.set(flipManager.lineFlips, i, lineFlips)
                    array.set(flipManager.linePhase, i, 1)
                    resistanceBrokeUpside := true
                else if linePhase == 1 and close < linePrice - breakBuf
                    lineFlips := lineFlips + 1
                    array.set(flipManager.lineFlips, i, lineFlips)
                    array.set(flipManager.linePhase, i, -1)
                    resistanceBrokeDownside := true

            if lineFlips >= flipsUntilDeletion or lineAge >= ageUntilDeletion
                if isCompleteDelete
                    line.delete(lineObject)
                else if not isStopDelete
                    line.set_color(lineObject, uniqueDeleteColor)
                array.remove(flipManager.lineArray, i)
                array.remove(flipManager.lineAge, i)
                array.remove(flipManager.lineFlips, i)
                array.remove(flipManager.variation, i)
                array.remove(flipManager.linePhase, i)
                array.remove(flipManager.retestCount, i)
                array.remove(flipManager.lastRetestBar, i)

if barstate.islast and showPending
    supPendingCount = array.size(secondPhaseHigh)
    if supPendingCount > 0
        startSup = math.max(0, supPendingCount - maxPending)
        for i = supPendingCount - 1 to startSup
            pPrice = array.get(secondPhaseHigh, i)
            pIdx = array.get(secondPhaseHighI, i)
            pHvn = useVpvr ? isVpvrHvn(pPrice, vpvrHigh, vpvrLow, vpvrLookback, vpvrRows, vpvrHvnMult) : false
            if not (useVpvr and vpvrStrict and not pHvn)
                tagHalfH = math.max(nz(atrVal, pPrice * 0.004) * 0.09, pPrice * 1e-6)
                line.new(x1 = pIdx, y1 = pPrice, x2 = bar_index + 1, y2 = pPrice, xloc = xloc.bar_index, extend = extend.right, color = pHvn ? #00e5ff : color.new(supportColor, 20), style = pHvn ? line.style_dashed : line.style_dotted, width = pHvn ? 2 : 1)
                box.new(pIdx, pPrice + tagHalfH, bar_index + 1, pPrice - tagHalfH, xloc = xloc.bar_index, extend = extend.right, bgcolor = pHvn ? color.new(#00e5ff, 92) : color.new(supportColor, 95), border_color = na, text = pHvn ? "WATCH SUP ★" : "WATCH SUP", text_color = pHvn ? #00e5ff : color.new(supportColor, 15))

    resPendingCount = array.size(secondPhaseLow)
    if resPendingCount > 0
        startRes = math.max(0, resPendingCount - maxPending)
        for i = resPendingCount - 1 to startRes
            pPrice = array.get(secondPhaseLow, i)
            pIdx = array.get(secondPhaseLowI, i)
            pHvn = useVpvr ? isVpvrHvn(pPrice, vpvrHigh, vpvrLow, vpvrLookback, vpvrRows, vpvrHvnMult) : false
            if not (useVpvr and vpvrStrict and not pHvn)
                tagHalfH = math.max(nz(atrVal, pPrice * 0.004) * 0.09, pPrice * 1e-6)
                line.new(x1 = pIdx, y1 = pPrice, x2 = bar_index + 1, y2 = pPrice, xloc = xloc.bar_index, extend = extend.right, color = pHvn ? #ff9100 : color.new(resistanceColor, 20), style = pHvn ? line.style_dashed : line.style_dotted, width = pHvn ? 2 : 1)
                box.new(pIdx, pPrice + tagHalfH, bar_index + 1, pPrice - tagHalfH, xloc = xloc.bar_index, extend = extend.right, bgcolor = pHvn ? color.new(#ff9100, 92) : color.new(resistanceColor, 95), border_color = na, text = pHvn ? "WATCH RES ★" : "WATCH RES", text_color = pHvn ? #ff9100 : color.new(resistanceColor, 15))

supRetestHvn     = newTestedSupport and newTestedSupportHvn
supRetestHighVol = newTestedSupport and not supRetestHvn and volConfirm and isHighVol
supRetestNormal  = newTestedSupport and not supRetestHvn and not supRetestHighVol and (not volStrict or isHighVol)
resRetestHvn     = newTestedResistance and newTestedResistanceHvn
resRetestHighVol = newTestedResistance and not resRetestHvn and volConfirm and isHighVol
resRetestNormal  = newTestedResistance and not resRetestHvn and not resRetestHighVol and (not volStrict or isHighVol)

plot(useTrendFilter ? trendEma : na, "Trend EMA", color.new(#2962ff, 35), 1, display = useTrendFilter ? display.all : display.none)

plotshape(series = supRetestHvn, title = "VPVR HVN Support Re-Test", style = retestLogic ? shape.labeldown : shape.labelup, text = "R★", textcolor = color.black, location = retestLogic ? location.abovebar : location.belowbar, color = retestLogic ? #ff9100 : #00e5ff, size = size.small, show_last = 20000)
plotshape(series = supRetestHighVol, title = "High-Vol Support Re-Test", style = retestLogic ? shape.labeldown : shape.labelup, text = "R+", textcolor = color.white, location = retestLogic ? location.abovebar : location.belowbar, color = retestLogic ? #ff1744 : #00e676, size = size.tiny, show_last = 20000)
plotshape(series = supRetestNormal, title = "New Support Re-Test X", style = retestLogic ? shape.labeldown : shape.labelup, text = "R", textcolor = color.white, location = retestLogic ? location.abovebar : location.belowbar, color = retestLogic ? color.red : color.green, size = size.tiny, show_last = 20000)
plotshape(series = resRetestHvn, title = "VPVR HVN Resistance Re-Test", style = retestLogic ? shape.labelup : shape.labeldown, text = "R★", textcolor = color.white, location = retestLogic ? location.belowbar : location.abovebar, color = retestLogic ? #00e5ff : #ff9100, size = size.small, show_last = 20000)
plotshape(series = resRetestHighVol, title = "High-Vol Resistance Re-Test", style = retestLogic ? shape.labelup : shape.labeldown, text = "R+", textcolor = color.white, location = retestLogic ? location.belowbar : location.abovebar, color = retestLogic ? #00e676 : #ff1744, size = size.tiny, show_last = 20000)
plotshape(series = resRetestNormal, title = "New Resistance Re-Test X", style = retestLogic ? shape.labelup : shape.labeldown, text = "R", textcolor = color.white, location = retestLogic ? location.belowbar : location.abovebar, color = retestLogic ? color.green : color.red, size = size.tiny, show_last = 20000)
plotshape(series = supRetest2 and not newTestedSupport, title = "Support Re-Test 2", style = retestLogic ? shape.labeldown : shape.labelup, text = "R2", textcolor = color.white, location = retestLogic ? location.abovebar : location.belowbar, color = retestLogic ? color.red : #26a69a, size = size.tiny, show_last = 20000)
plotshape(series = supRetest3 and not newTestedSupport and not supRetest2, title = "Support Re-Test 3+", style = retestLogic ? shape.labeldown : shape.labelup, text = "R3", textcolor = color.white, location = retestLogic ? location.abovebar : location.belowbar, color = retestLogic ? color.red : #00c853, size = size.tiny, show_last = 20000)
plotshape(series = resRetest2 and not newTestedResistance, title = "Resistance Re-Test 2", style = retestLogic ? shape.labelup : shape.labeldown, text = "R2", textcolor = color.white, location = retestLogic ? location.belowbar : location.abovebar, color = retestLogic ? color.green : #ef5350, size = size.tiny, show_last = 20000)
plotshape(series = resRetest3 and not newTestedResistance and not resRetest2, title = "Resistance Re-Test 3+", style = retestLogic ? shape.labelup : shape.labeldown, text = "R3", textcolor = color.white, location = retestLogic ? location.belowbar : location.abovebar, color = retestLogic ? color.green : #d50000, size = size.tiny, show_last = 20000)

alertcondition(condition = newTestedSupport, title = "New Support Re-Test")
alertcondition(condition = newTestedResistance, title = "New Resistance Re-Test")
alertcondition(condition = supportBrokeDownside, title = "Support Re-Test Downside Break")
alertcondition(condition = supportBrokeUpside, title = "Support Re-Test Upside Break")
alertcondition(condition = resistanceBrokeDownside, title = "Resistance Re-Test Downside Break")
alertcondition(condition = resistanceBrokeUpside, title = "Resistance Re-Test Upside Break")
alertcondition(condition = supportBrokeDownside or resistanceBrokeDownside, title = "Any Downside Break")
alertcondition(condition = supportBrokeUpside or resistanceBrokeUpside, title = "Any Upside Break")
`;

export const VPVR_ISOLATED_PEAKS_SCRIPT = `//@version=5
indicator("VPVR Isolated Peaks [250-Row]", shorttitle = "VPVR Peaks", overlay = true, max_boxes_count = 650, max_lines_count = 100)

VP_GROUP  = "VPVR Settings"
PK_GROUP  = "Isolated Peaks"
FIB_GROUP = "Fib + VPVR Confluence"

vp_rows          = input.int(250, "Number of Rows", minval = 50, maxval = 300, step = 10, group = VP_GROUP)
vp_lookback      = input.int(400, "Lookback Bars", minval = 50, maxval = 1000, step = 50, group = VP_GROUP)
vp_widthPct      = input.float(18.0, "Profile Width (%)", minval = 5.0, maxval = 60.0, step = 1.0, group = VP_GROUP)
vp_upColor       = input.color(color.new(#1e88e5, 50), "Up Volume Color", group = VP_GROUP)
vp_dnColor       = input.color(color.new(#f9a825, 50), "Down Volume Color", group = VP_GROUP)

pk_maxPeaks      = input.int(6, "Max Isolated Peaks", minval = 2, maxval = 15, group = PK_GROUP)
pk_minSpacingPct = input.float(7.5, "Min Peak Spacing (% Range)", minval = 2.0, maxval = 25.0, step = 1.0, group = PK_GROUP)
pk_smooth        = input.int(2, "Peak Smoothing Rows", minval = 1, maxval = 6, group = PK_GROUP)
pk_lineColor     = input.color(#2962ff, "Peak Line Color", group = PK_GROUP)
pk_baseColor     = input.color(#f23645, "Base Floor / POC Color", group = PK_GROUP)

fib_enable       = input.bool(true, "Enable Auto Fib + VPVR Confluence", group = FIB_GROUP)
fib_lookback     = input.int(200, "Fib Swing Lookback Bars", minval = 30, maxval = 600, step = 10, group = FIB_GROUP)
fib_tolPct       = input.float(3.5, "Confluence Tolerance (% Range)", minval = 1.0, maxval = 10.0, step = 0.5, group = FIB_GROUP)
fib_showGP       = input.bool(true, "Highlight Golden Pocket (0.618-0.65)", group = FIB_GROUP)
fib_showExt      = input.bool(false, "Show ATH Extensions (1.272 / 1.618)", group = FIB_GROUP)
fib_showEntries  = input.bool(true, "Show Entry & TP Markers", group = FIB_GROUP)

// Causal rolling Fib swing bounds, ATR, and volume filter for non-repainting Entry / TP markers
var float runFibHigh = high
var float runFibLow  = low
runFibHigh := math.max(runFibHigh, high)
runFibLow  := math.min(runFibLow, low)

curFibHigh  = nz(ta.highest(high, fib_lookback), runFibHigh)
curFibLow   = nz(ta.lowest(low, fib_lookback), runFibLow)
curFibRange = curFibHigh - curFibLow

curF382 = curFibHigh - curFibRange * 0.382
curF500 = curFibHigh - curFibRange * 0.500
curF618 = curFibHigh - curFibRange * 0.618
curF650 = curFibHigh - curFibRange * 0.650
curF786 = curFibHigh - curFibRange * 0.786

atrVal = nz(ta.atr(14), high - low)
volSma = ta.sma(volume, 20)
volOk  = volume >= nz(volSma, 0.0) * 0.9

var int lastBuyBar = -100
var int lastTpBar  = -100
bool buySignal = false
bool tpSignal  = false

if fib_enable and fib_showEntries and bar_index >= 20 and not na(curFibRange) and curFibRange > 0 and volOk
    if bar_index - lastBuyBar >= 6 and close > open
        bool gpBounce   = low <= curF618 + atrVal * 0.25 and low >= curF650 - atrVal * 0.4 and close > curF650
        bool midBounce  = low <= curF500 + atrVal * 0.20 and low >= curF500 - atrVal * 0.35 and close > curF500 and volume >= nz(volSma, 0.0) * 1.15
        bool deepBounce = low <= curF786 + atrVal * 0.25 and low >= curF786 - atrVal * 0.35 and close > curF786 and volume >= nz(volSma, 0.0) * 1.15
        if gpBounce or midBounce or deepBounce
            buySignal := true
            lastBuyBar := bar_index

    if bar_index - lastTpBar >= 6 and close < open
        bool athReject  = high >= curFibHigh * 0.985
        bool f382Reject = open < curF382 and high >= curF382 - atrVal * 0.15 and close < curF382
        if athReject or f382Reject
            tpSignal := true
            lastTpBar := bar_index

plotshape(series = buySignal, title = "Fib + VPVR Buy", style = shape.triangleup, location = location.belowbar, text = "BUY ★", textcolor = color.white, color = #00e676, size = size.small)
plotshape(series = tpSignal, title = "Fib + VPVR Take Profit", style = shape.triangledown, location = location.abovebar, text = "TP", textcolor = color.black, color = #ffab00, size = size.small)

if barstate.islast
    int effLookback = math.min(vp_lookback, bar_index + 1)
    if effLookback >= 5
        int leftAnchor = math.max(0, last_bar_index - effLookback + 1)
        float lowestPrice = low[0]
        float highestPrice = high[0]
        for k = 1 to effLookback - 1
            float lVal = low[k]
            float hVal = high[k]
            if lVal < lowestPrice
                lowestPrice := lVal
            if hVal > highestPrice
                highestPrice := hVal

        float priceSpan = highestPrice - lowestPrice
        if not na(priceSpan) and priceSpan > 0
            float priceStep = priceSpan / vp_rows
            totVol = array.new_float(vp_rows, 0.0)
            bullVol = array.new_float(vp_rows, 0.0)

            for k = 0 to effLookback - 1
                float bVol = nz(volume[k], 0.0)
                if bVol > 0
                    float bLo = low[k]
                    float bHi = high[k]
                    float bSpan = bHi - bLo
                    bool isBull = close[k] >= open[k]
                    int loRow = math.max(0, math.min(vp_rows - 1, int(math.floor((bLo - lowestPrice) / priceStep))))
                    int hiRow = math.max(0, math.min(vp_rows - 1, int(math.floor((bHi - lowestPrice) / priceStep))))

                    if bSpan <= 0 or loRow == hiRow
                        array.set(totVol, loRow, array.get(totVol, loRow) + bVol)
                        if isBull
                            array.set(bullVol, loRow, array.get(bullVol, loRow) + bVol)
                    else
                        for r = loRow to hiRow
                            float rLo = lowestPrice + r * priceStep
                            float rHi = rLo + priceStep
                            float ov = math.max(0.0, math.min(bHi, rHi) - math.max(bLo, rLo))
                            float part = bVol * (ov / bSpan)
                            array.set(totVol, r, array.get(totVol, r) + part)
                            if isBull
                                array.set(bullVol, r, array.get(bullVol, r) + part)

            float maxVol = array.max(totVol)
            float sumVol = array.sum(totVol)

            if maxVol > 0 and sumVol > 0
                // Draw LEFT-aligned 250-row Blue (Up) + Gold (Down) VPVR histogram
                int maxProfileBars = math.max(8, int(math.round(effLookback * (vp_widthPct / 100.0))))
                for r = 0 to vp_rows - 1
                    float rv = array.get(totVol, r)
                    if rv > 0
                        float rowBottom = lowestPrice + r * priceStep
                        float rowTop = rowBottom + priceStep
                        int barLen = math.max(1, int(math.round((rv / maxVol) * maxProfileBars)))
                        float bullRatio = array.get(bullVol, r) / rv
                        int bullLen = math.max(0, math.min(barLen, int(math.round(barLen * bullRatio))))
                        int dnLen = barLen - bullLen
                        if bullLen > 0
                            box.new(leftAnchor, rowTop, leftAnchor + bullLen, rowBottom, border_color = na, bgcolor = vp_upColor, xloc = xloc.bar_index)
                        if dnLen > 0
                            box.new(leftAnchor + bullLen, rowTop, leftAnchor + barLen, rowBottom, border_color = na, bgcolor = vp_dnColor, xloc = xloc.bar_index)

                // Auto Fib Golden Pocket & ATH Extension Targets
                float fibHigh  = curFibHigh
                float fibLow   = curFibLow
                float fibRange = curFibRange
                float f382     = curF382
                float f500     = curF500
                float f618     = curF618
                float f650     = curF650
                float f786     = curF786
                float f1272    = fibHigh + fibRange * 0.272
                float f1618    = fibHigh + fibRange * 0.618

                if fib_enable and not na(fibRange) and fibRange > 0
                    if fib_showGP
                        int fibAnchor = math.max(0, last_bar_index - math.min(fib_lookback, bar_index + 1) + 1)
                        box.new(fibAnchor, f618, last_bar_index + 1, f650, xloc = xloc.bar_index, extend = extend.right, bgcolor = color.new(#f9a825, 93), border_color = color.new(#f9a825, 70), border_width = 1, border_style = line.style_dashed, text = "GOLDEN POCKET 0.618-0.65", text_color = #ffd54f)
                    if fib_showExt
                        hline(f1272, "TP 1.272", #ab47bc, hline.style_dashed)
                        hline(f1618, "TP 1.618", #00e5ff, hline.style_dashed)

                // Compute smoothed volume profile
                smoothVol = array.new_float(vp_rows, 0.0)
                float smoothSum = 0.0
                for r = 0 to vp_rows - 1
                    int wLo = math.max(0, r - pk_smooth)
                    int wHi = math.min(vp_rows - 1, r + pk_smooth)
                    float acc = 0.0
                    for j = wLo to wHi
                        acc += array.get(totVol, j)
                    float sv = acc / (wHi - wLo + 1)
                    array.set(smoothVol, r, sv)
                    smoothSum += sv

                float avgVol = smoothSum / vp_rows

                // Collect local maxima above prominence threshold
                candRows = array.new_int(0)
                candVols = array.new_float(0)
                for r = 0 to vp_rows - 1
                    float sv = array.get(smoothVol, r)
                    float prevV = r > 0 ? array.get(smoothVol, r - 1) : 0.0
                    float nextV = r < vp_rows - 1 ? array.get(smoothVol, r + 1) : 0.0
                    if sv >= prevV and sv >= nextV and sv > avgVol * 0.6
                        array.push(candRows, r)
                        array.push(candVols, sv)

                int candCount = array.size(candRows)
                if candCount > 0
                    int minRowsApart = math.max(2, int(math.round(vp_rows * (pk_minSpacingPct / 100.0))))
                    selectedRows = array.new_int(0)
                    used = array.new_bool(candCount, false)

                    for pick = 0 to pk_maxPeaks - 1
                        int bestIdx = -1
                        float bestVol = -1.0
                        for c = 0 to candCount - 1
                            if not array.get(used, c)
                                float cv = array.get(candVols, c)
                                if cv > bestVol
                                    int cr = array.get(candRows, c)
                                    bool farEnough = true
                                    int selSize = array.size(selectedRows)
                                    if selSize > 0
                                        for s = 0 to selSize - 1
                                            if math.abs(cr - array.get(selectedRows, s)) < minRowsApart
                                                farEnough := false
                                                break
                                    if farEnough
                                        bestVol := cv
                                        bestIdx := c
                        if bestIdx >= 0
                            array.set(used, bestIdx, true)
                            array.push(selectedRows, array.get(candRows, bestIdx))
                        else
                            break

                    int selCount = array.size(selectedRows)
                    if selCount > 0
                        int minPeakRow = array.get(selectedRows, 0)
                        for p = 1 to selCount - 1
                            int pr = array.get(selectedRows, p)
                            if pr < minPeakRow
                                minPeakRow := pr

                        float fibTol = (not na(fibRange) and fibRange > 0) ? fibRange * (fib_tolPct / 100.0) : 0.0

                        for p = 0 to selCount - 1
                            int pr = array.get(selectedRows, p)
                            float peakPrice = lowestPrice + (pr + 0.5) * priceStep
                            bool isConf = false
                            if fib_enable and fibTol > 0
                                isConf := math.abs(peakPrice - f382) <= fibTol or math.abs(peakPrice - f500) <= fibTol or math.abs(peakPrice - f618) <= fibTol or math.abs(peakPrice - f650) <= fibTol or math.abs(peakPrice - f786) <= fibTol
                            if isConf
                                if peakPrice <= close
                                    hline(peakPrice, "★ FIB+VP SUP", #00e676, hline.style_solid)
                                else
                                    hline(peakPrice, "★ FIB+VP RES", #ffab00, hline.style_solid)
                            else
                                color pCol = pr == minPeakRow ? pk_baseColor : pk_lineColor
                                hline(peakPrice, "", pCol, hline.style_solid)
`;

export const TV_DEFAULT_CONFLUENCE_SCRIPT = `//@version=5
indicator("TV Default Confluence Engine", shorttitle = "TV Confluence", overlay = true)

CONF_GROUP = "Confluence Engine"
COMP_GROUP = "TV Default Components"
RISK_GROUP = "Exit & Risk Management"

minScore     = input.int(4, "Min Confluence Score (out of 4)", minval = 2, maxval = 4, group = CONF_GROUP)
cooldownBars = input.int(4, "Signal Cooldown (Bars)", minval = 1, maxval = 20, group = CONF_GROUP)
showSignals  = input.bool(true, "Show Entry / TP Signals", group = CONF_GROUP)
showTrail    = input.bool(true, "Show ATR Trailing Stop", group = CONF_GROUP)
showVwap     = input.bool(true, "Show VWAP Reference", group = CONF_GROUP)

emaFastLen   = input.int(9, "EMA Fast Length", minval = 2, maxval = 50, group = COMP_GROUP)
emaSlowLen   = input.int(21, "EMA Slow Length", minval = 5, maxval = 100, group = COMP_GROUP)
emaTrendLen  = input.int(50, "EMA Trend Length", minval = 10, maxval = 200, group = COMP_GROUP)
mfiLen       = input.int(14, "MFI Length", minval = 5, maxval = 50, group = COMP_GROUP)
mfiOsLevel   = input.float(35.0, "MFI Oversold Threshold", minval = 15.0, maxval = 50.0, step = 1.0, group = COMP_GROUP)
volLen       = input.int(20, "Volume SMA Length", minval = 5, maxval = 100, group = COMP_GROUP)
volMult      = input.float(1.4, "Volume Surge Multiplier", minval = 1.0, maxval = 3.0, step = 0.1, group = COMP_GROUP)

atrLen       = input.int(14, "ATR Length", minval = 5, maxval = 50, group = RISK_GROUP)
atrSlMult    = input.float(1.8, "Initial Stop (ATR Mult)", minval = 0.5, maxval = 4.0, step = 0.1, group = RISK_GROUP)
atrTrailMult = input.float(1.6, "Runner Trail (ATR Mult)", minval = 0.5, maxval = 4.0, step = 0.1, group = RISK_GROUP)
atrTpMult    = input.float(2.4, "TP1 Target (ATR Mult)", minval = 1.0, maxval = 6.0, step = 0.2, group = RISK_GROUP)

// #1 Winning TradingView Default Formula (EMA 9/21/50 + VWAP + Volume Surge + MFI Recovery)
emaFast  = ta.ema(close, emaFastLen)
emaSlow  = ta.ema(close, emaSlowLen)
emaTrend = ta.ema(close, emaTrendLen)
vwapVal  = ta.vwap(hlc3)
mfiVal   = ta.mfi(hlc3, mfiLen)
volSma   = ta.sma(volume, volLen)
atrVal   = nz(ta.atr(atrLen), high - low)

cEma     = emaFast > emaSlow or close > emaTrend
cVwap    = close > vwapVal or (low <= vwapVal and close > vwapVal and close > open)
cVol     = volume >= nz(volSma, 0.0) * volMult
mfiWasOs = ta.lowest(mfiVal, 5) < mfiOsLevel
cMfi     = mfiWasOs and mfiVal > nz(mfiVal[1], mfiVal)

score = (cEma ? 1 : 0) + (cVwap ? 1 : 0) + (cVol ? 1 : 0) + (cMfi ? 1 : 0)

var bool inLong       = false
var float entryPx     = na
var float trailStop   = na
var float tp1Px       = na
var bool tp1Hit       = false
var float peakPx      = na
var int lastEntryBar  = -100

bool buySignal  = false
bool tp1Signal  = false
bool exitSignal = false

if inLong
    if not tp1Hit
        if close < trailStop
            exitSignal := true
            inLong := false
            trailStop := na
        else if high >= tp1Px
            tp1Hit := true
            tp1Signal := true
            peakPx := math.max(nz(peakPx, high), high)
            trailStop := math.max(entryPx, peakPx - atrVal * atrTrailMult)
    else
        peakPx := math.max(nz(peakPx, high), high)
        float nextTrail = math.max(entryPx, peakPx - atrVal * atrTrailMult)
        trailStop := math.max(trailStop, nextTrail)
        if close < trailStop
            exitSignal := true
            inLong := false
            trailStop := na
else if bar_index >= 25 and (bar_index - lastEntryBar >= cooldownBars) and score >= minScore and close > open
    buySignal := true
    inLong := true
    entryPx := close
    trailStop := close - atrVal * atrSlMult
    tp1Px := math.max(close * 1.04, close + atrVal * atrTpMult)
    tp1Hit := false
    peakPx := high
    lastEntryBar := bar_index

plot(showTrail and inLong ? trailStop : na, title = "ATR Trailing Stop", color = tp1Hit ? #00e5ff : #00e676, style = plot.style_linebr, linewidth = 2)
plot(showVwap ? vwapVal : na, title = "VWAP Reference", color = color.new(#fdd835, 45), linewidth = 1)

plotshape(showSignals and buySignal, title = "A+ Buy", text = "A+ BUY", style = shape.triangleup, location = location.belowbar, color = #00e676, textcolor = color.white, size = size.small)
plotshape(showSignals and tp1Signal, title = "TP1 Hit", text = "TP", style = shape.triangledown, location = location.abovebar, color = #ffab00, textcolor = color.black, size = size.tiny)
plotshape(showSignals and exitSignal, title = "Exit / Trail Stop", text = "EXIT", style = shape.triangledown, location = location.abovebar, color = #ff5252, textcolor = color.white, size = size.tiny)

alertcondition(buySignal, title = "TV Confluence A+ Buy", message = "TV Default Confluence Engine A+ Buy")
alertcondition(tp1Signal, title = "TV Confluence TP1", message = "TV Default Confluence Engine TP1 Reached")
alertcondition(exitSignal, title = "TV Confluence Exit", message = "TV Default Confluence Engine Trailing Stop Exit")
`;

export const MULTI_DIVERGENCE_SCRIPT = `//@version=5
indicator("Multi-Divergence (RSI + MFI + OBV)", shorttitle = "Multi-Div", overlay = true, max_lines_count = 500)

DIV_GROUP = "Divergence Settings"
OSC_GROUP = "Oscillator Lengths"

pivotLen       = input.int(5, "Pivot Lookback (Left/Right)", minval = 2, maxval = 15, group = DIV_GROUP)
minConfirm     = input.int(2, "Min Agreeing Oscillators (1-3)", minval = 1, maxval = 3, group = DIV_GROUP)
minRange       = input.int(5, "Min Bars Between Pivots", minval = 3, maxval = 30, group = DIV_GROUP)
maxRange       = input.int(60, "Max Bars Between Pivots", minval = 15, maxval = 150, group = DIV_GROUP)
requireExtreme = input.bool(true, "Require Oversold/Overbought Zone", group = DIV_GROUP)
osThresh       = input.float(40.0, "Bullish OS Threshold (RSI/MFI)", minval = 15.0, maxval = 55.0, step = 1.0, group = DIV_GROUP)
obThresh       = input.float(60.0, "Bearish OB Threshold (RSI/MFI)", minval = 45.0, maxval = 85.0, step = 1.0, group = DIV_GROUP)
showLines      = input.bool(true, "Draw Diagonal Divergence Lines", group = DIV_GROUP)
showHidden     = input.bool(false, "Include Hidden Divergences", group = DIV_GROUP)
showEarly      = input.bool(true, "Show Live Early Warnings (~BULL / ~BEAR)", group = DIV_GROUP)
showStopLine   = input.bool(true, "Show Latest Bull Div Stop Line", group = DIV_GROUP)

rsiLen         = input.int(14, "RSI Length", minval = 5, maxval = 50, group = OSC_GROUP)
mfiLen         = input.int(14, "MFI Length", minval = 5, maxval = 50, group = OSC_GROUP)

rsiVal = ta.rsi(close, rsiLen)
mfiVal = ta.mfi(hlc3, mfiLen)
obvVal = ta.cum(close > nz(close[1], close) ? volume : close < nz(close[1], close) ? -volume : 0.0)

pl = ta.pivotlow(low, pivotLen, pivotLen)
ph = ta.pivothigh(high, pivotLen, pivotLen)

// Multi-pivot memory: last 3 confirmed swing lows & highs (index 0 = most recent)
var lowPxArr   = array.new_float(0)
var lowBarArr  = array.new_int(0)
var lowRsiArr  = array.new_float(0)
var lowMfiArr  = array.new_float(0)
var lowObvArr  = array.new_float(0)

var highPxArr  = array.new_float(0)
var highBarArr = array.new_int(0)
var highRsiArr = array.new_float(0)
var highMfiArr = array.new_float(0)
var highObvArr = array.new_float(0)

var float lastBullLow = na
var int   lastBullBar = na

bool bullRMO   = false
bool bullMO    = false
bool bullRM    = false
bool bullRO    = false
bool bull1     = false
bool hBull     = false
bool earlyBull = false

bool bearRMO   = false
bool bearMO    = false
bool bearRM    = false
bool bearRO    = false
bool bear1     = false
bool hBear     = false
bool earlyBear = false

if not na(pl)
    int curBar   = bar_index - pivotLen
    float curRsi = rsiVal[pivotLen]
    float curMfi = mfiVal[pivotLen]
    float curObv = obvVal[pivotLen]

    int bestScore = -1
    int bestCnt   = 0
    int bestBar   = na
    float bestPx  = na
    bool bestR    = false
    bool bestM    = false
    bool bestO    = false

    int hBestBar  = na
    float hBestPx = na
    int hBestCnt  = 0

    int lowCount = array.size(lowBarArr)
    if lowCount > 0
        for k = 0 to lowCount - 1
            int pBar   = array.get(lowBarArr, k)
            int barDist = curBar - pBar
            if barDist >= minRange and barDist <= maxRange
                float pPx  = array.get(lowPxArr, k)
                float pRsi = array.get(lowRsiArr, k)
                float pMfi = array.get(lowMfiArr, k)
                float pObv = array.get(lowObvArr, k)

                if pl < pPx
                    bool extOk = not requireExtreme or (not na(pRsi) and pRsi <= osThresh) or (not na(pMfi) and pMfi <= osThresh)
                    if extOk
                        bool rOk = not na(curRsi) and not na(pRsi) and curRsi > pRsi
                        bool mOk = not na(curMfi) and not na(pMfi) and curMfi > pMfi
                        bool oOk = not na(curObv) and not na(pObv) and curObv > pObv
                        int cnt  = (rOk ? 1 : 0) + (mOk ? 1 : 0) + (oOk ? 1 : 0)
                        int sc   = cnt * 10 + (mOk and oOk ? 1 : 0)
                        if cnt >= minConfirm and sc > bestScore
                            bestScore := sc
                            bestCnt   := cnt
                            bestBar   := pBar
                            bestPx    := pPx
                            bestR     := rOk
                            bestM     := mOk
                            bestO     := oOk
                else if showHidden and pl > pPx
                    bool hrOk = not na(curRsi) and not na(pRsi) and curRsi < pRsi
                    bool hmOk = not na(curMfi) and not na(pMfi) and curMfi < pMfi
                    bool hoOk = not na(curObv) and not na(pObv) and curObv < pObv
                    int hCnt  = (hrOk ? 1 : 0) + (hmOk ? 1 : 0) + (hoOk ? 1 : 0)
                    if hCnt >= minConfirm and hCnt > hBestCnt
                        hBestCnt := hCnt
                        hBestBar := pBar
                        hBestPx  := pPx

    if bestCnt > 0
        color bCol = bestCnt == 3 ? #00e676 : (bestM and bestO ? #00e5ff : #26a69a)
        if showLines
            line.new(bestBar, bestPx, curBar, pl, xloc = xloc.bar_index, extend = extend.none, color = bCol, style = line.style_solid, width = bestCnt == 3 ? 2 : 1)
        if bestCnt == 3
            bullRMO := true
        else if bestM and bestO
            bullMO := true
        else if bestR and bestM
            bullRM := true
        else if bestR and bestO
            bullRO := true
        else
            bull1 := true
        lastBullLow := pl
        lastBullBar := curBar
    else if hBestCnt > 0
        if showLines
            line.new(hBestBar, hBestPx, curBar, pl, xloc = xloc.bar_index, extend = extend.none, color = #00e676, style = line.style_dashed, width = 1)
        hBull := true

    array.unshift(lowPxArr, pl)
    array.unshift(lowBarArr, curBar)
    array.unshift(lowRsiArr, curRsi)
    array.unshift(lowMfiArr, curMfi)
    array.unshift(lowObvArr, curObv)
    if array.size(lowPxArr) > 3
        array.pop(lowPxArr)
        array.pop(lowBarArr)
        array.pop(lowRsiArr)
        array.pop(lowMfiArr)
        array.pop(lowObvArr)

if not na(ph)
    int curBar   = bar_index - pivotLen
    float curRsi = rsiVal[pivotLen]
    float curMfi = mfiVal[pivotLen]
    float curObv = obvVal[pivotLen]

    int bestScore = -1
    int bestCnt   = 0
    int bestBar   = na
    float bestPx  = na
    bool bestR    = false
    bool bestM    = false
    bool bestO    = false

    int hBestBar  = na
    float hBestPx = na
    int hBestCnt  = 0

    int highCount = array.size(highBarArr)
    if highCount > 0
        for k = 0 to highCount - 1
            int pBar    = array.get(highBarArr, k)
            int barDist = curBar - pBar
            if barDist >= minRange and barDist <= maxRange
                float pPx  = array.get(highPxArr, k)
                float pRsi = array.get(highRsiArr, k)
                float pMfi = array.get(highMfiArr, k)
                float pObv = array.get(highObvArr, k)

                if ph > pPx
                    bool extOk = not requireExtreme or (not na(pRsi) and pRsi >= obThresh) or (not na(pMfi) and pMfi >= obThresh)
                    if extOk
                        bool rOk = not na(curRsi) and not na(pRsi) and curRsi < pRsi
                        bool mOk = not na(curMfi) and not na(pMfi) and curMfi < pMfi
                        bool oOk = not na(curObv) and not na(pObv) and curObv < pObv
                        int cnt  = (rOk ? 1 : 0) + (mOk ? 1 : 0) + (oOk ? 1 : 0)
                        int sc   = cnt * 10 + (mOk and oOk ? 1 : 0)
                        if cnt >= minConfirm and sc > bestScore
                            bestScore := sc
                            bestCnt   := cnt
                            bestBar   := pBar
                            bestPx    := pPx
                            bestR     := rOk
                            bestM     := mOk
                            bestO     := oOk
                else if showHidden and ph < pPx
                    bool hrOk = not na(curRsi) and not na(pRsi) and curRsi > pRsi
                    bool hmOk = not na(curMfi) and not na(pMfi) and curMfi > pMfi
                    bool hoOk = not na(curObv) and not na(pObv) and curObv > pObv
                    int hCnt  = (hrOk ? 1 : 0) + (hmOk ? 1 : 0) + (hoOk ? 1 : 0)
                    if hCnt >= minConfirm and hCnt > hBestCnt
                        hBestCnt := hCnt
                        hBestBar := pBar
                        hBestPx  := pPx

    if bestCnt > 0
        color sCol = bestCnt == 3 ? #ff1744 : (bestM and bestO ? #ff9100 : #ffab00)
        if showLines
            line.new(bestBar, bestPx, curBar, ph, xloc = xloc.bar_index, extend = extend.none, color = sCol, style = line.style_solid, width = bestCnt == 3 ? 2 : 1)
        if bestCnt == 3
            bearRMO := true
        else if bestM and bestO
            bearMO := true
        else if bestR and bestM
            bearRM := true
        else if bestR and bestO
            bearRO := true
        else
            bear1 := true
    else if hBestCnt > 0
        if showLines
            line.new(hBestBar, hBestPx, curBar, ph, xloc = xloc.bar_index, extend = extend.none, color = #ffab00, style = line.style_dashed, width = 1)
        hBear := true

    array.unshift(highPxArr, ph)
    array.unshift(highBarArr, curBar)
    array.unshift(highRsiArr, curRsi)
    array.unshift(highMfiArr, curMfi)
    array.unshift(highObvArr, curObv)
    if array.size(highPxArr) > 3
        array.pop(highPxArr)
        array.pop(highBarArr)
        array.pop(highRsiArr)
        array.pop(highMfiArr)
        array.pop(highObvArr)

// Zero-Lag Live Early Warning (~BULL / ~BEAR) & Latest Bull Div Stop Line on barstate.islast
if barstate.islast
    if showEarly
        int lCnt = array.size(lowBarArr)
        if lCnt > 0
            for k = 0 to lCnt - 1
                int pBar    = array.get(lowBarArr, k)
                int barDist = bar_index - pBar
                if barDist >= minRange and barDist <= maxRange
                    float pPx  = array.get(lowPxArr, k)
                    float pRsi = array.get(lowRsiArr, k)
                    float pMfi = array.get(lowMfiArr, k)
                    float pObv = array.get(lowObvArr, k)
                    bool extOk = not requireExtreme or (not na(pRsi) and pRsi <= osThresh) or (not na(pMfi) and pMfi <= osThresh)
                    if low < pPx and extOk
                        int cnt = (not na(rsiVal) and not na(pRsi) and rsiVal > pRsi ? 1 : 0) + (not na(mfiVal) and not na(pMfi) and mfiVal > pMfi ? 1 : 0) + (not na(obvVal) and not na(pObv) and obvVal > pObv ? 1 : 0)
                        if cnt >= minConfirm
                            earlyBull := true
                            break

        int hCnt = array.size(highBarArr)
        if hCnt > 0
            for k = 0 to hCnt - 1
                int pBar    = array.get(highBarArr, k)
                int barDist = bar_index - pBar
                if barDist >= minRange and barDist <= maxRange
                    float pPx  = array.get(highPxArr, k)
                    float pRsi = array.get(highRsiArr, k)
                    float pMfi = array.get(highMfiArr, k)
                    float pObv = array.get(highObvArr, k)
                    bool extOk = not requireExtreme or (not na(pRsi) and pRsi >= obThresh) or (not na(pMfi) and pMfi >= obThresh)
                    if high > pPx and extOk
                        int cnt = (not na(rsiVal) and not na(pRsi) and rsiVal < pRsi ? 1 : 0) + (not na(mfiVal) and not na(pMfi) and mfiVal < pMfi ? 1 : 0) + (not na(obvVal) and not na(pObv) and obvVal < pObv ? 1 : 0)
                        if cnt >= minConfirm
                            earlyBear := true
                            break

    if showStopLine and not na(lastBullLow) and close >= lastBullLow
        line.new(lastBullBar, lastBullLow, last_bar_index + 8, lastBullLow, xloc = xloc.bar_index, extend = extend.none, color = #00e676, style = line.style_dashed, width = 1)

plotshape(bullRMO, title = "Bullish Div R+M+O", text = "BULL R+M+O", style = shape.triangleup, location = location.belowbar, color = #00e676, textcolor = color.white, size = size.small)
plotshape(bullMO, title = "Bullish Div M+O", text = "BULL M+O", style = shape.triangleup, location = location.belowbar, color = #00e5ff, textcolor = color.black, size = size.small)
plotshape(bullRM, title = "Bullish Div R+M", text = "BULL R+M", style = shape.triangleup, location = location.belowbar, color = #26a69a, textcolor = color.white, size = size.tiny)
plotshape(bullRO, title = "Bullish Div R+O", text = "BULL R+O", style = shape.triangleup, location = location.belowbar, color = #26a69a, textcolor = color.white, size = size.tiny)
plotshape(bull1, title = "Bullish Div 1x", text = "BULL 1×", style = shape.triangleup, location = location.belowbar, color = #26a69a, textcolor = color.white, size = size.tiny)
plotshape(hBull, title = "Hidden Bullish Div", text = "H-BULL", style = shape.triangleup, location = location.belowbar, color = #00e676, textcolor = color.white, size = size.tiny)
plotshape(earlyBull, title = "Live Early Bull Div", text = "~BULL", style = shape.triangleup, location = location.belowbar, color = #00e5ff, textcolor = color.black, size = size.tiny)

plotshape(bearRMO, title = "Bearish Div R+M+O", text = "BEAR R+M+O", style = shape.triangledown, location = location.abovebar, color = #ff1744, textcolor = color.white, size = size.small)
plotshape(bearMO, title = "Bearish Div M+O", text = "BEAR M+O", style = shape.triangledown, location = location.abovebar, color = #ff9100, textcolor = color.black, size = size.small)
plotshape(bearRM, title = "Bearish Div R+M", text = "BEAR R+M", style = shape.triangledown, location = location.abovebar, color = #ffab00, textcolor = color.black, size = size.tiny)
plotshape(bearRO, title = "Bearish Div R+O", text = "BEAR R+O", style = shape.triangledown, location = location.abovebar, color = #ffab00, textcolor = color.black, size = size.tiny)
plotshape(bear1, title = "Bearish Div 1x", text = "BEAR 1×", style = shape.triangledown, location = location.abovebar, color = #ffab00, textcolor = color.black, size = size.tiny)
plotshape(hBear, title = "Hidden Bearish Div", text = "H-BEAR", style = shape.triangledown, location = location.abovebar, color = #ffab00, textcolor = color.black, size = size.tiny)
plotshape(earlyBear, title = "Live Early Bear Div", text = "~BEAR", style = shape.triangledown, location = location.abovebar, color = #ffab00, textcolor = color.black, size = size.tiny)

alertcondition(bullRMO or bullMO or bullRM or bullRO or bull1, title = "Bullish Multi-Divergence", message = "Bullish RSI/MFI/OBV Divergence detected")
alertcondition(bearRMO or bearMO or bearRM or bearRO or bear1, title = "Bearish Multi-Divergence", message = "Bearish RSI/MFI/OBV Divergence detected")
alertcondition(earlyBull, title = "Live Early Bullish Divergence", message = "Forming live bullish divergence (~BULL)")
alertcondition(earlyBear, title = "Live Early Bearish Divergence", message = "Forming live bearish divergence (~BEAR)")
`;

export const LIQUIDITY_SCENARIO_PATH_SCRIPT = `//@version=5
indicator("Liquidity Scenario Path [Live + Past]", shorttitle = "Scenario Path", overlay = true, max_lines_count = 500, max_boxes_count = 100)

PATH_GROUP = "Scenario Path"
PAST_GROUP = "Past Path Overlap"
CONF_GROUP = "Confluence Engine"

horizonBars    = input.int(24, "Projection Horizon (Bars)", minval = 8, maxval = 60, step = 4, group = PATH_GROUP)
showAltPath    = input.bool(true, "Show Alternate / Invalidation Path", group = PATH_GROUP)
showTargets    = input.bool(true, "Show Projected Target Boxes", group = PATH_GROUP)

showPastPaths  = input.bool(true, "Show Past Predicted Paths", group = PAST_GROUP)
anchorToSwings = input.bool(true, "Anchor Past Paths to Swings", group = PAST_GROUP)
pastStepBars   = input.int(24, "Past Snapshot Interval (Bars)", minval = 10, maxval = 80, step = 2, group = PAST_GROUP)
maxPastPaths   = input.int(12, "Max Past Paths", minval = 2, maxval = 30, group = PAST_GROUP)

swingLookback  = input.int(120, "Liquidity / Fib Lookback", minval = 30, maxval = 400, step = 10, group = CONF_GROUP)
atrLen         = input.int(14, "ATR Length", minval = 5, maxval = 50, group = CONF_GROUP)

// Causal Multi-Factor Confluence Engine + Swing Divergence Detection
ema9    = ta.ema(close, 9)
ema21   = ta.ema(close, 21)
ema50   = ta.ema(close, 50)
vwapVal = ta.vwap(hlc3)
mfi14   = ta.mfi(hlc3, 14)
rsi14   = ta.rsi(close, 14)
obvVal  = ta.cum(close > nz(close[1], close) ? volume : close < nz(close[1], close) ? -volume : 0.0)
obvEma  = ta.ema(obvVal, 20)
atrVal  = nz(ta.atr(atrLen), math.max(high - low, close * 0.01))

ph = ta.pivothigh(high, 5, 5)
pl = ta.pivotlow(low, 5, 5)

var float prevHiPx  = na
var float prevHiRsi = na
var float prevHiMfi = na
var float prevLoPx  = na
var float prevLoRsi = na
var float prevLoMfi = na
var int lastBullDivBar = -1000
var int lastBearDivBar = -1000

if not na(pl)
    float curR = rsi14[5]
    float curM = mfi14[5]
    if not na(prevLoPx) and pl < prevLoPx and ((not na(curR) and not na(prevLoRsi) and curR > prevLoRsi) or (not na(curM) and not na(prevLoMfi) and curM > prevLoMfi))
        lastBullDivBar := bar_index
    prevLoPx  := pl
    prevLoRsi := curR
    prevLoMfi := curM

if not na(ph)
    float curR = rsi14[5]
    float curM = mfi14[5]
    if not na(prevHiPx) and ph > prevHiPx and ((not na(curR) and not na(prevHiRsi) and curR < prevHiRsi) or (not na(curM) and not na(prevHiMfi) and curM < prevHiMfi))
        lastBearDivBar := bar_index
    prevHiPx  := ph
    prevHiRsi := curR
    prevHiMfi := curM

bool recentBullDiv = bar_index - lastBullDivBar <= 12
bool recentBearDiv = bar_index - lastBearDivBar <= 12

var float runHi = high
var float runLo = low
runHi := math.max(runHi, high)
runLo := math.min(runLo, low)

fibHigh  = nz(ta.highest(high, swingLookback), runHi)
fibLow   = nz(ta.lowest(low, swingLookback), runLo)
fibRange = math.max(fibHigh - fibLow, atrVal)

f382  = fibHigh - fibRange * 0.382
f500  = fibHigh - fibRange * 0.500
f618  = fibHigh - fibRange * 0.618
f786  = fibHigh - fibRange * 0.786
f1272 = fibHigh + fibRange * 0.272

// Mean-Reversion + Divergence + Trend Bias Score clamped to [18, 82]
float vwapStretch = atrVal > 0 ? (close - vwapVal) / atrVal : 0.0
bool overExtBear  = rsi14 > 70.0 or mfi14 > 74.0 or vwapStretch > 2.4 or recentBearDiv
bool overSoldBull = rsi14 < 30.0 or mfi14 < 26.0 or vwapStretch < -2.2 or recentBullDiv

float rawScore = 50.0
rawScore += ema9 > ema21 ? 7.0 : -7.0
rawScore += close > ema50 ? 6.0 : -6.0
rawScore += close > vwapVal ? 5.0 : -5.0
rawScore += obvVal > obvEma ? 5.0 : -5.0

if overExtBear and not overSoldBull
    rawScore -= 28.0
    if recentBearDiv and (rsi14 > 65.0 or mfi14 > 68.0 or vwapStretch > 1.8)
        rawScore -= 7.0
else if overSoldBull and not overExtBear
    rawScore += 28.0
    if recentBullDiv and (rsi14 < 38.0 or mfi14 < 35.0 or vwapStretch < -1.5)
        rawScore += 7.0
else
    rawScore += mfi14 > 52.0 ? 3.0 : -3.0
    rawScore += rsi14 > 52.0 ? 2.0 : -2.0
    if low <= f618 + atrVal * 0.5 and close >= f786
        rawScore += 5.0

float bullProb = math.max(18.0, math.min(82.0, rawScore))
bool isBull    = bullProb >= 50.0

// Causal 2-Leg Waypoint Targets
int leg1 = math.max(3, int(math.round(horizonBars * 0.35)))

float supCand = close - 1.4 * atrVal
if vwapVal < close and vwapVal >= close - 2.2 * atrVal
    supCand := vwapVal
else if f500 < close and f500 >= close - 2.2 * atrVal
    supCand := f500
else if f618 < close and f618 >= close - 2.4 * atrVal
    supCand := f618
float supLvl  = math.max(fibLow * 0.96, math.min(close - 0.4 * atrVal, supCand))
float deepSup = math.max(fibLow * 0.92, math.min(f786, close - 2.6 * atrVal))

float resCand = close + 2.2 * atrVal
if f382 > close and f382 <= close + 3.0 * atrVal
    resCand := f382
else if fibHigh > close and fibHigh <= close + 3.2 * atrVal
    resCand := fibHigh
else if f1272 > close and f1272 <= close + 4.0 * atrVal
    resCand := f1272
float resLvl  = math.max(close + 0.7 * atrVal, resCand)
float deepRes = math.max(f1272, close + 3.2 * atrVal)

float primMid = isBull ? math.max(supLvl, close - 0.8 * atrVal) : math.min(resLvl, close + 0.8 * atrVal)
float primEnd = isBull ? resLvl : supLvl

// Rolling Past Predicted Path Snapshots (100% causal at snapshot bar)
var pStartBar = array.new_int(0)
var pStartPx  = array.new_float(0)
var pMidBar   = array.new_int(0)
var pMidPx    = array.new_float(0)
var pEndBar   = array.new_int(0)
var pEndPx    = array.new_float(0)
var pIsBull   = array.new_bool(0)
var int lastSnapBar = -1000

bool shouldSnap = anchorToSwings ? ((not na(ph) or not na(pl)) and (bar_index - lastSnapBar >= pastStepBars)) : (bar_index % pastStepBars == 0)

if showPastPaths and bar_index >= 40 and (bar_index + horizonBars <= last_bar_index) and shouldSnap
    lastSnapBar := bar_index
    array.push(pStartBar, bar_index)
    array.push(pStartPx, close)
    array.push(pMidBar, bar_index + leg1)
    array.push(pMidPx, primMid)
    array.push(pEndBar, bar_index + horizonBars)
    array.push(pEndPx, primEnd)
    array.push(pIsBull, isBull)
    if array.size(pStartBar) > maxPastPaths
        array.shift(pStartBar)
        array.shift(pStartPx)
        array.shift(pMidBar)
        array.shift(pMidPx)
        array.shift(pEndBar)
        array.shift(pEndPx)
        array.shift(pIsBull)

if barstate.islast
    // 1. Render Past Predicted Ghost Paths with Target-Touch Grading (70% reach OR directional end)
    int hitCount    = 0
    int totalGraded = 0
    if showPastPaths
        int pCount = array.size(pStartBar)
        if pCount > 0
            for k = 0 to pCount - 1
                int sBar     = array.get(pStartBar, k)
                float sPx    = array.get(pStartPx, k)
                int mBar     = array.get(pMidBar, k)
                float mPx    = array.get(pMidPx, k)
                int eBar     = array.get(pEndBar, k)
                float ePx    = array.get(pEndPx, k)
                bool dirBull = array.get(pIsBull, k)

                float maxHi = high[math.max(0, last_bar_index - eBar)]
                float minLo = low[math.max(0, last_bar_index - eBar)]
                if eBar > sBar
                    for b = sBar + 1 to eBar
                        int off = math.max(0, last_bar_index - b)
                        float bHi = high[off]
                        float bLo = low[off]
                        if bHi > maxHi
                            maxHi := bHi
                        if bLo < minLo
                            minLo := bLo
                float actEnd = close[math.max(0, last_bar_index - eBar)]
                bool hit = dirBull ? (maxHi >= sPx + (ePx - sPx) * 0.7 or actEnd >= sPx) : (minLo <= sPx - (sPx - ePx) * 0.7 or actEnd <= sPx)
                totalGraded += 1
                if hit
                    hitCount += 1
                color gCol = hit ? (dirBull ? color.new(#00e676, 52) : color.new(#00e5ff, 52)) : color.new(#ff5252, 62)
                gStyle     = hit ? line.style_dashed : line.style_dotted
                line.new(sBar, sPx, mBar, mPx, xloc = xloc.bar_index, extend = extend.none, color = gCol, style = gStyle, width = 1)
                line.new(mBar, mPx, eBar, ePx, xloc = xloc.bar_index, extend = extend.none, color = gCol, style = gStyle, width = 1)

    // 2. Snap Live Waypoints to Real 250-Row VPVR Isolated Peaks (zero per-bar overhead!)
    float liveSup     = supLvl
    float liveRes     = resLvl
    float liveDeepSup = deepSup
    float liveDeepRes = deepRes

    int vpRows = 250
    int effLb  = math.min(swingLookback, bar_index + 1)
    if effLb >= 10
        float vpLo = low[0]
        float vpHi = high[0]
        for k = 1 to effLb - 1
            if low[k] < vpLo
                vpLo := low[k]
            if high[k] > vpHi
                vpHi := high[k]
        float vpSpan = vpHi - vpLo
        if vpSpan > 0
            float vpStep = vpSpan / vpRows
            vpHist = array.new_float(vpRows, 0.0)
            for k = 0 to effLb - 1
                float bv = nz(volume[k], 0.0)
                if bv > 0
                    float bLo = low[k]
                    float bHi = high[k]
                    float bSp = bHi - bLo
                    int r0 = math.max(0, math.min(vpRows - 1, int(math.floor((bLo - vpLo) / vpStep))))
                    int r1 = math.max(0, math.min(vpRows - 1, int(math.floor((bHi - vpLo) / vpStep))))
                    if bSp <= 0 or r0 == r1
                        array.set(vpHist, r0, array.get(vpHist, r0) + bv)
                    else
                        float perRow = bv / (r1 - r0 + 1)
                        for r = r0 to r1
                            array.set(vpHist, r, array.get(vpHist, r) + perRow)
            float maxV = array.max(vpHist)
            if maxV > 0
                vpSmooth = array.new_float(vpRows, 0.0)
                for r = 0 to vpRows - 1
                    float p0 = r > 0 ? array.get(vpHist, r - 1) : array.get(vpHist, r)
                    float p1 = array.get(vpHist, r)
                    float p2 = r < vpRows - 1 ? array.get(vpHist, r + 1) : array.get(vpHist, r)
                    array.set(vpSmooth, r, 0.25 * p0 + 0.5 * p1 + 0.25 * p2)

                candR = array.new_int(0)
                candV = array.new_float(0)
                for r = 1 to vpRows - 2
                    float sv = array.get(vpSmooth, r)
                    if sv >= array.get(vpSmooth, r - 1) and sv >= array.get(vpSmooth, r + 1) and sv >= maxV * 0.12
                        array.push(candR, r)
                        array.push(candV, sv)

                int cCnt = array.size(candR)
                if cCnt > 0
                    int minSep = math.max(4, int(math.round(vpRows * 0.06)))
                    selPeaks = array.new_float(0)
                    selRows  = array.new_int(0)
                    cUsed    = array.new_bool(cCnt, false)
                    for pick = 0 to 7
                        int bIdx = -1
                        float bVol = -1.0
                        for c = 0 to cCnt - 1
                            if not array.get(cUsed, c)
                                float cv = array.get(candV, c)
                                if cv > bVol
                                    int cr = array.get(candR, c)
                                    bool ok = true
                                    int sSz = array.size(selRows)
                                    if sSz > 0
                                        for s = 0 to sSz - 1
                                            if math.abs(cr - array.get(selRows, s)) < minSep
                                                ok := false
                                                break
                                    if ok
                                        bVol := cv
                                        bIdx := c
                        if bIdx >= 0
                            array.set(cUsed, bIdx, true)
                            int pr = array.get(candR, bIdx)
                            array.push(selRows, pr)
                            array.push(selPeaks, vpLo + (pr + 0.5) * vpStep)
                        else
                            break

                    float nearSup = na
                    float nextSup = na
                    float nearRes = na
                    float nextRes = na
                    int pkCnt = array.size(selPeaks)
                    for i = 0 to pkCnt - 1
                        float px = array.get(selPeaks, i)
                        if px <= close - 0.35 * atrVal and px >= close - 4.0 * atrVal
                            if na(nearSup) or px > nearSup
                                nextSup := nearSup
                                nearSup := px
                            else if na(nextSup) or px > nextSup
                                nextSup := px
                        else if px >= close + 0.35 * atrVal and px <= close + 4.5 * atrVal
                            if na(nearRes) or px < nearRes
                                nextRes := nearRes
                                nearRes := px
                            else if na(nextRes) or px < nextRes
                                nextRes := px
                    if not na(nearSup)
                        liveSup := nearSup
                    if not na(nextSup)
                        liveDeepSup := nextSup
                    if not na(nearRes)
                        liveRes := nearRes
                    if not na(nextRes)
                        liveDeepRes := nextRes

    float livePrimMid = isBull ? math.max(liveSup, close - 0.8 * atrVal) : math.min(liveRes, close + 0.8 * atrVal)
    float livePrimEnd = isBull ? liveRes : liveSup
    float liveAltMid  = isBull ? math.min(liveRes, close + 0.6 * atrVal) : math.max(liveSup, close - 0.6 * atrVal)
    float liveAltEnd  = isBull ? liveDeepSup : liveDeepRes

    // 3. Render Live Future Primary & Alternate Scenario Paths + Live On-Chart Accuracy Tag
    int b0 = last_bar_index
    int b1 = last_bar_index + leg1
    int b2 = last_bar_index + horizonBars
    color primCol = isBull ? #00e676 : #ff5252

    line.new(b0, close, b1, livePrimMid, xloc = xloc.bar_index, extend = extend.none, color = primCol, style = line.style_dashed, width = 2)
    line.new(b1, livePrimMid, b2, livePrimEnd, xloc = xloc.bar_index, extend = extend.none, color = primCol, style = line.style_dashed, width = 2)

    string baseLbl = isBull ? "BULL PATH" : "BEAR PATH"
    string primLbl = totalGraded > 0 ? baseLbl + " (" + str.tostring(hitCount) + "/" + str.tostring(totalGraded) + " HIT)" : baseLbl

    if showTargets
        box.new(b2 - 4, livePrimEnd + atrVal * 0.45, b2 + 2, livePrimEnd - atrVal * 0.45, xloc = xloc.bar_index, extend = extend.none, bgcolor = color.new(primCol, 86), border_color = color.new(primCol, 45), border_width = 1, border_style = line.style_dashed, text = primLbl, text_color = primCol)

    if showAltPath
        color altCol = isBull ? color.new(#ff5252, 35) : color.new(#00e676, 35)
        line.new(b0, close, b1, liveAltMid, xloc = xloc.bar_index, extend = extend.none, color = altCol, style = line.style_dotted, width = 1)
        line.new(b1, liveAltMid, b2, liveAltEnd, xloc = xloc.bar_index, extend = extend.none, color = altCol, style = line.style_dotted, width = 1)
        if showTargets
            box.new(b2 - 4, liveAltEnd + atrVal * 0.35, b2 + 2, liveAltEnd - atrVal * 0.35, xloc = xloc.bar_index, extend = extend.none, bgcolor = color.new(altCol, 90), border_color = color.new(altCol, 55), border_width = 1, border_style = line.style_dotted, text = isBull ? "ALT BEAR" : "ALT BULL", text_color = altCol)
`;

export const VPVR_FIB_VOL_SNIPER_SCRIPT = `//@version=5
indicator("VPVR + Fib Volume Sniper", shorttitle = "Fib Sniper", overlay = true, max_boxes_count = 100, max_lines_count = 100)

SNIPER_GROUP = "VPVR + Fib Sniper"
VOL_GROUP    = "Active Volume Filter"

vpRows        = input.int(120, "VPVR Bins (Fast)", minval = 60, maxval = 200, step = 10, group = SNIPER_GROUP)
lookback      = input.int(240, "VPVR / Swing Lookback", minval = 60, maxval = 600, step = 20, group = SNIPER_GROUP)
minRoomPct    = input.float(15.0, "Min Overhead Room (%)", minval = 5.0, maxval = 50.0, step = 1.0, group = SNIPER_GROUP)
frontRunPct   = input.float(2.5, "TP1 Front-Run HVN (%)", minval = 0.5, maxval = 8.0, step = 0.5, group = SNIPER_GROUP)

volLen        = input.int(30, "Volume SMA Length", minval = 10, maxval = 100, group = VOL_GROUP)
lowVolMult    = input.float(0.6, "Low-Vol Wait Threshold", minval = 0.2, maxval = 1.0, step = 0.1, group = VOL_GROUP)
activeVolMult = input.float(0.8, "Active Vol Buy Threshold", minval = 0.5, maxval = 1.5, step = 0.1, group = VOL_GROUP)
sniperVolMult = input.float(1.2, "A+ Sniper Surge Threshold", minval = 1.0, maxval = 3.0, step = 0.1, group = VOL_GROUP)

// Causal O(1) Volume & Auto-Fib Calculations
volSma         = ta.sma(volume, volLen)
vol3Avg        = ta.sma(volume, 3)
volRatio       = nz(volSma, 0.0) > 0 ? volume / volSma : 1.0
recentVolRatio = nz(volSma, 0.0) > 0 ? nz(vol3Avg, volume) / volSma : 1.0
atrVal         = nz(ta.atr(14), math.max(high - low, close * 0.01))

var float runHi = high
var float runLo = low
runHi := math.max(runHi, high)
runLo := math.min(runLo, low)

fibHigh  = nz(ta.highest(high, lookback), runHi)
fibLow   = nz(ta.lowest(low, lookback), runLo)
fibRange = math.max(fibHigh - fibLow, atrVal)

f382 = fibHigh - fibRange * 0.382
f500 = fibHigh - fibRange * 0.500
f618 = fibHigh - fibRange * 0.618
f786 = fibHigh - fibRange * 0.786

// Active Volume + Bullish Wick Reclaim Signals
float cSpan           = math.max(high - low, 1e-12)
float lowerWick       = math.min(open, close) - low
bool hasLowerWick     = lowerWick / cSpan >= 0.28
bool nearGpOr786      = (low <= f500 + atrVal * 0.25 and low >= f618 - atrVal * 0.35 and close >= f618) or (low <= f786 + atrVal * 0.30 and close >= f786)
bool nearAnyShelf     = nearGpOr786 or (low <= f382 + atrVal * 0.25 and close >= f382)
float overheadRoomPct = close > 0 ? ((fibHigh - close) / close) * 100.0 : 0.0

var int lastSigBar = -100
bool sigWait   = false
bool sigZ1     = false
bool sigSniper = false

if bar_index >= 30 and (bar_index - lastSigBar >= 5) and nearAnyShelf
    if volRatio < lowVolMult and recentVolRatio < lowVolMult
        sigWait := true
        lastSigBar := bar_index
    else if nearGpOr786 and close > open and volRatio >= sniperVolMult and overheadRoomPct >= minRoomPct
        sigSniper := true
        lastSigBar := bar_index
    else if hasLowerWick and close >= open and (volRatio >= activeVolMult or recentVolRatio >= activeVolMult)
        sigZ1 := true
        lastSigBar := bar_index

plotshape(sigSniper, title = "A+ Sniper", text = "A+ SNIPER ★", style = shape.triangleup, location = location.belowbar, color = #00e676, textcolor = color.white, size = size.small)
plotshape(sigZ1, title = "Z1 Active Buy", text = "Z1 BUY", style = shape.triangleup, location = location.belowbar, color = #00e5ff, textcolor = color.black, size = size.tiny)
plotshape(sigWait, title = "Low Vol Wait", text = "WAIT (LOW VOL)", style = shape.circle, location = location.belowbar, color = #787b86, textcolor = color.white, size = size.tiny)

// Fast barstate.islast VPVR HVN + Fib Shelf Ranking & Auto TP / Stop Ladder
if barstate.islast
    int effLb = math.min(lookback, bar_index + 1)
    if effLb >= 10
        float vpLo = low[0]
        float vpHi = high[0]
        for k = 1 to effLb - 1
            if low[k] < vpLo
                vpLo := low[k]
            if high[k] > vpHi
                vpHi := high[k]
        float vpSpan = vpHi - vpLo
        if vpSpan > 0
            float vpStep = vpSpan / vpRows
            vpHist = array.new_float(vpRows, 0.0)
            for k = 0 to effLb - 1
                float bv = nz(volume[k], 0.0)
                if bv > 0
                    float bLo = low[k]
                    float bHi = high[k]
                    int r0 = math.max(0, math.min(vpRows - 1, int(math.floor((bLo - vpLo) / vpStep))))
                    int r1 = math.max(0, math.min(vpRows - 1, int(math.floor((bHi - vpLo) / vpStep))))
                    if r0 == r1
                        array.set(vpHist, r0, array.get(vpHist, r0) + bv)
                    else
                        float perRow = bv / (r1 - r0 + 1)
                        for r = r0 to r1
                            array.set(vpHist, r, array.get(vpHist, r) + perRow)

            float maxV = array.max(vpHist)
            if maxV > 0
                vpSmooth = array.new_float(vpRows, 0.0)
                for r = 0 to vpRows - 1
                    float p0 = r > 0 ? array.get(vpHist, r - 1) : array.get(vpHist, r)
                    float p1 = array.get(vpHist, r)
                    float p2 = r < vpRows - 1 ? array.get(vpHist, r + 1) : array.get(vpHist, r)
                    array.set(vpSmooth, r, 0.25 * p0 + 0.5 * p1 + 0.25 * p2)

                candR = array.new_int(0)
                candV = array.new_float(0)
                for r = 1 to vpRows - 2
                    float sv = array.get(vpSmooth, r)
                    if sv >= array.get(vpSmooth, r - 1) and sv >= array.get(vpSmooth, r + 1) and sv >= maxV * 0.10
                        array.push(candR, r)
                        array.push(candV, sv)

                selPeaks = array.new_float(0)
                selVols  = array.new_float(0)
                selRows  = array.new_int(0)
                int cCnt = array.size(candR)
                if cCnt > 0
                    int minSep = math.max(3, int(math.round(vpRows * 0.05)))
                    cUsed = array.new_bool(cCnt, false)
                    for pick = 0 to 9
                        int bIdx = -1
                        float bVol = -1.0
                        for c = 0 to cCnt - 1
                            if not array.get(cUsed, c)
                                float cv = array.get(candV, c)
                                if cv > bVol
                                    int cr = array.get(candR, c)
                                    bool ok = true
                                    int sSz = array.size(selRows)
                                    if sSz > 0
                                        for s = 0 to sSz - 1
                                            if math.abs(cr - array.get(selRows, s)) < minSep
                                                ok := false
                                                break
                                    if ok
                                        bVol := cv
                                        bIdx := c
                        if bIdx >= 0
                            array.set(cUsed, bIdx, true)
                            int pr = array.get(candR, bIdx)
                            array.push(selRows, pr)
                            array.push(selPeaks, vpLo + (pr + 0.5) * vpStep)
                            array.push(selVols, array.get(candV, bIdx))
                        else
                            break

                // Rank top 2 support shelves below current price (prioritizing Fib 0.5-0.618 & 0.786 overlap)
                float fibTol = fibRange * 0.045
                float bestSup1 = na
                float bestSc1  = -1.0
                float bestSup2 = na
                float bestSc2  = -1.0

                float ovHvn1 = na
                float ovHvn2 = na

                int pkCnt = array.size(selPeaks)
                for i = 0 to pkCnt - 1
                    float px = array.get(selPeaks, i)
                    float pv = array.get(selVols, i)
                    if px <= close - 0.15 * atrVal
                        bool onFib = (px >= f618 - fibTol and px <= f500 + fibTol) or math.abs(px - f786) <= fibTol
                        float sc = (pv / maxV) + (onFib ? 0.65 : 0.0)
                        if sc > bestSc1
                            bestSc2  := bestSc1
                            bestSup2 := bestSup1
                            bestSc1  := sc
                            bestSup1 := px
                        else if sc > bestSc2
                            bestSc2  := sc
                            bestSup2 := px
                    else if px >= close * 1.03
                        if na(ovHvn1) or px < ovHvn1
                            ovHvn2 := ovHvn1
                            ovHvn1 := px
                        else if na(ovHvn2) or px < ovHvn2
                            ovHvn2 := px

                float z1Px = not na(bestSup1) ? bestSup1 : math.min(close - 0.5 * atrVal, f618)
                float z2Px = not na(bestSup2) ? bestSup2 : math.min(z1Px - atrVal, f786)
                if z2Px > z1Px
                    float tmp = z1Px
                    z1Px := z2Px
                    z2Px := tmp
                if z1Px - z2Px < vpStep * 2.0
                    z2Px := math.max(vpLo, z1Px - math.max(atrVal * 1.2, vpSpan * 0.08))

                // Hard Stop below lower support HVN into the LVN gap
                float stopPx = math.max(vpLo * 0.94, z2Px - math.max(vpStep * 2.5, atrVal * 0.85))

                // Overhead HVN wall -> TP1 (front-running by frontRunPct) & TP2 (+55% runner / next HVN)
                float wall1 = not na(ovHvn1) ? ovHvn1 : math.max(fibHigh, z1Px * 1.25)
                float wall2 = not na(ovHvn2) ? ovHvn2 : math.max(z1Px * 1.55, fibHigh + fibRange * 0.272)
                float roomPct = z1Px > 0 ? ((wall1 - z1Px) / z1Px) * 100.0 : 0.0
                bool tightRoom = roomPct < minRoomPct

                float tp1Px = math.max(z1Px * 1.02, wall1 * (1.0 - frontRunPct / 100.0))
                float tp2Px = math.max(tp1Px * 1.15, math.max(z1Px * 1.55, wall2 * (1.0 - frontRunPct / 100.0)))

                int tp1GainPct  = int(math.round(z1Px > 0 ? ((tp1Px - z1Px) / z1Px) * 100.0 : 0.0))
                int tp2GainPct  = int(math.round(z1Px > 0 ? ((tp2Px - z1Px) / z1Px) * 100.0 : 0.0))
                int stopRiskPct = int(math.round(z2Px > 0 ? ((z2Px - stopPx) / z2Px) * 100.0 : 0.0))

                // Subtle HVN support shelf boxes (Z1 & Z2)
                int shelfLeft = math.max(0, last_bar_index - 40)
                float shelfHalf = math.max(vpStep * 1.2, atrVal * 0.18)
                box.new(shelfLeft, z1Px + shelfHalf, last_bar_index + 1, z1Px - shelfHalf, xloc = xloc.bar_index, extend = extend.right, bgcolor = color.new(#00e676, 92), border_color = color.new(#00e676, 62), border_width = 1, text = "Z1 · 40%", text_color = #00e676)
                box.new(shelfLeft, z2Px + shelfHalf, last_bar_index + 1, z2Px - shelfHalf, xloc = xloc.bar_index, extend = extend.right, bgcolor = color.new(#00e5ff, 92), border_color = color.new(#00e5ff, 62), border_width = 1, text = "Z2 · 60%", text_color = #00e5ff)

                // Clean uncluttered hline ladder with native right-axis badges & % gain/risk labels
                hline(z1Px, "Z1 (40%)", #00e676, hline.style_solid)
                hline(z2Px, "Z2 (60%)", #00e5ff, hline.style_solid)
                hline(stopPx, "STOP (-" + str.tostring(stopRiskPct) + "%)", #ff1744, hline.style_dashed)
                hline(tp1Px, (tightRoom ? "TP1 TIGHT (+" : "TP1 (+") + str.tostring(tp1GainPct) + "%)", #ffab00, hline.style_dashed)
                hline(tp2Px, "TP2 (+" + str.tostring(tp2GainPct) + "%)", #ab47bc, hline.style_dotted)

alertcondition(sigSniper, title = "A+ Sniper Signal", message = "VPVR + Fib Volume Sniper A+ Entry")
alertcondition(sigZ1, title = "Z1 Active Buy", message = "VPVR + Fib Volume Sniper Z1 Active Buy")
alertcondition(sigWait, title = "Low Volume Wait", message = "Price at shelf with low volume — WAIT")
`;

export const CAMARILLA_VWAP_VPVR_SCRIPT = `//@version=5
indicator("Camarilla + VWAP/VPVR Sniper", shorttitle = "Camarilla", overlay = true)

CAM_GROUP = "Camarilla Session"
SIG_GROUP = "Signals & VWAP"

sessionMode = input.string("Auto", "Session Mode", options = ["Auto", "4H", "Daily"], group = CAM_GROUP)
vpLookback  = input.int(200, "VPVR Lookback Bars", minval = 50, maxval = 500, step = 10, group = CAM_GROUP)
hvnTolPct   = input.float(4.0, "VPVR HVN Confluence (%)", minval = 1.0, maxval = 10.0, step = 0.5, group = CAM_GROUP)

showVwap    = input.bool(true, "Show Session VWAP", group = SIG_GROUP)
volLen      = input.int(20, "Volume SMA Length", minval = 5, maxval = 100, group = SIG_GROUP)
s3VolMult   = input.float(0.9, "S3 Buy Vol Multiplier", minval = 0.5, maxval = 2.5, step = 0.1, group = SIG_GROUP)
r4VolMult   = input.float(1.2, "R4 Breakout Vol Multiplier", minval = 0.8, maxval = 3.0, step = 0.1, group = SIG_GROUP)

// Track completed Daily (86400s) and 4H (14400s) sessions in O(1) per bar
int dayId = int(math.floor(time / 86400))
int h4Id  = int(math.floor(time / 14400))

var int   curDay   = -1
var float curDayH  = high
var float curDayL  = low
var float curDayC  = close
var float prevDayH = na
var float prevDayL = na
var float prevDayC = na

if dayId != curDay
    if curDay != -1
        prevDayH := curDayH
        prevDayL := curDayL
        prevDayC := curDayC
    curDay  := dayId
    curDayH := high
    curDayL := low
    curDayC := close
else
    curDayH := math.max(curDayH, high)
    curDayL := math.min(curDayL, low)
    curDayC := close

var int   curH4   = -1
var float curH4H  = high
var float curH4L  = low
var float curH4C  = close
var float prevH4H = na
var float prevH4L = na
var float prevH4C = na

if h4Id != curH4
    if curH4 != -1
        prevH4H := curH4H
        prevH4L := curH4L
        prevH4C := curH4C
    curH4  := h4Id
    curH4H := high
    curH4L := low
    curH4C := close
else
    curH4H := math.max(curH4H, high)
    curH4L := math.min(curH4L, low)
    curH4C := close

// Fast O(1) rolling fallback for brand-new pump.fun launches (< 4H old)
float fbH = curH4H
float fbL = curH4L
float fbC = nz(close[1], close)

bool hasDay = not na(prevDayH) and not na(prevDayL) and not na(prevDayC)
bool hasH4  = not na(prevH4H) and not na(prevH4L) and not na(prevH4C)

float pH = fbH
float pL = fbL
float pC = fbC

if sessionMode == "Daily"
    if hasDay
        pH := prevDayH
        pL := prevDayL
        pC := prevDayC
    else if hasH4
        pH := prevH4H
        pL := prevH4L
        pC := prevH4C
else if sessionMode == "4H"
    if hasH4
        pH := prevH4H
        pL := prevH4L
        pC := prevH4C
else
    // Auto: Daily when >= 1 full UTC day exists, else 4H, else 24-bar fallback
    if hasDay
        pH := prevDayH
        pL := prevDayL
        pC := prevDayC
    else if hasH4
        pH := prevH4H
        pL := prevH4L
        pC := prevH4C

float rng      = math.max(pH - pL, math.max(high - low, close * 0.01))
float baseC    = math.max(pC, 1e-12)
float r4       = baseC + rng * 1.1 / 2.0
float r3       = baseC + rng * 1.1 / 4.0
float minFloor = math.max(low * 0.1, 1e-12)
float s3       = math.max(baseC - rng * 1.1 / 4.0, minFloor * 1.5)
if s3 >= r3
    s3 := r3 * 0.95
float s4       = math.max(baseC - rng * 1.1 / 2.0, minFloor)
if s4 >= s3
    s4 := s3 * 0.92

// Session VWAP + Causal Volume Signals
vwapVal        = ta.vwap(hlc3)
volSma         = ta.sma(volume, volLen)
float volRatio = nz(volSma, 0.0) > 0 ? volume / volSma : 1.0

var int lastSigBar = -100
bool sigS3Buy   = false
bool sigR4Break = false
bool sigS4Stop  = false

if bar_index >= 25 and (bar_index - lastSigBar >= 4)
    if low <= s3 and close > s3 and close > open and volRatio >= s3VolMult
        sigS3Buy := true
        lastSigBar := bar_index
    else if close > r4 and nz(close[1], close) <= r4 and volRatio >= r4VolMult
        sigR4Break := true
        lastSigBar := bar_index
    else if close < s4 and nz(close[1], close) >= s4
        sigS4Stop := true
        lastSigBar := bar_index

plot(showVwap ? vwapVal : na, title = "VWAP", color = #fdd835, linewidth = 1)

plotshape(sigS3Buy, title = "S3 Buy", text = "S3 BUY", style = shape.triangleup, location = location.belowbar, color = #00e676, textcolor = color.white, size = size.small)
plotshape(sigR4Break, title = "R4 Breakout", text = "R4 BREAK", style = shape.triangleup, location = location.belowbar, color = #00e5ff, textcolor = color.black, size = size.small)
plotshape(sigS4Stop, title = "S4 Stop", text = "S4 STOP", style = shape.triangledown, location = location.abovebar, color = #ff1744, textcolor = color.white, size = size.tiny)

// Fast 100-bin VPVR HVN Confluence + Clean 4-Line Output on barstate.islast
if barstate.islast
    bool s3Hvn = false
    bool s4Hvn = false
    int vpRows = 100
    int effLb  = math.min(vpLookback, bar_index + 1)
    if effLb >= 10
        float vpLo = low[0]
        float vpHi = high[0]
        for k = 1 to effLb - 1
            if low[k] < vpLo
                vpLo := low[k]
            if high[k] > vpHi
                vpHi := high[k]
        float vpSpan = vpHi - vpLo
        if vpSpan > 0
            float vpStep = vpSpan / vpRows
            vpHist = array.new_float(vpRows, 0.0)
            for k = 0 to effLb - 1
                float bv = nz(volume[k], 0.0)
                if bv > 0
                    int r0 = math.max(0, math.min(vpRows - 1, int(math.floor((low[k] - vpLo) / vpStep))))
                    int r1 = math.max(0, math.min(vpRows - 1, int(math.floor((high[k] - vpLo) / vpStep))))
                    if r0 == r1
                        array.set(vpHist, r0, array.get(vpHist, r0) + bv)
                    else
                        float perRow = bv / (r1 - r0 + 1)
                        for r = r0 to r1
                            array.set(vpHist, r, array.get(vpHist, r) + perRow)
            float maxV = array.max(vpHist)
            if maxV > 0
                float tolFrac = hvnTolPct / 100.0
                for r = 1 to vpRows - 2
                    float v = array.get(vpHist, r)
                    if v >= maxV * 0.25 and v >= array.get(vpHist, r - 1) and v >= array.get(vpHist, r + 1)
                        float hvnPx = vpLo + (r + 0.5) * vpStep
                        if math.abs(hvnPx - s3) <= s3 * tolFrac
                            s3Hvn := true
                        if math.abs(hvnPx - s4) <= s4 * tolFrac
                            s4Hvn := true

    hline(r4, "R4 BREAK", #00e5ff, hline.style_dashed)
    hline(r3, "R3 TP", #ffab00, hline.style_dashed)
    hline(s3, s3Hvn ? "S3+HVN ★" : "S3 BUY", #00e676, hline.style_solid)
    hline(s4, s4Hvn ? "S4+HVN" : "S4 STOP", #ff1744, hline.style_solid)

alertcondition(sigS3Buy, title = "Camarilla S3 Buy", message = "Camarilla S3 Support Reclaim Buy")
alertcondition(sigR4Break, title = "Camarilla R4 Breakout", message = "Camarilla R4 High-Volume Breakout")
alertcondition(sigS4Stop, title = "Camarilla S4 Stop", message = "Camarilla S4 Breakdown Stop")
`;


export const AUTO_CHART_PATTERNS_SCRIPT = `//@version=5
indicator(title="Auto Chart Patterns v3 [Market Structure]", shorttitle="Patterns v3", overlay=true)

sensitivity   = input.string("Normal", title="Sensitivity", options=["Strict", "Normal", "Loose"])
showWedges    = input.bool(true, title="Falling / Rising Wedges")
showTriangles = input.bool(true, title="Triangles (Asc / Desc / Sym)")
showDouble    = input.bool(true, title="Double Top / Bottom")
showTriple    = input.bool(true, title="Triple Top / Bottom")
showHS        = input.bool(true, title="Head & Shoulders / Inv H&S")
showFlags     = input.bool(true, title="Dynamic Bull / Bear Flags")
requireVol    = input.bool(true, title="Volume Confirm Breakout")
showRetests   = input.bool(true, title="Break-and-Retest & Fakeout Tags")
showTargets   = input.bool(true, title="Measured-Move TP / SL (% + R:R)")
confOnly      = input.bool(false, title="VPVR / Fib / Camarilla Confluence Only")
showOnlyA     = input.bool(false, title="Show A-Grade Patterns Only")
confirmClose  = input.bool(true, title="Confirm on Bar Close (no intrabar repaint)")
maxLookback   = input.int(140, title="Pattern Lookback Bars", minval=50, maxval=300, step=10)
maxBoxes      = input.int(48, title="Max Pattern Labels", minval=10, maxval=200, step=2)

// Sensitivity presets
int   pLen       = sensitivity == "Strict" ? 5 : sensitivity == "Loose" ? 2 : 3
float tolPct     = sensitivity == "Strict" ? 0.022 : sensitivity == "Loose" ? 0.048 : 0.034
float volMult    = sensitivity == "Strict" ? 1.35 : sensitivity == "Loose" ? 1.00 : 1.15
float atrMinMult = sensitivity == "Strict" ? 1.30 : sensitivity == "Loose" ? 0.45 : 0.85
int   maxViol    = sensitivity == "Strict" ? 0 : sensitivity == "Loose" ? 2 : 1
float flagMin    = sensitivity == "Strict" ? 0.14 : sensitivity == "Loose" ? 0.07 : 0.10

// Trend, volatility & volume baselines
emaFast  = ta.ema(close, 20)
emaSlow  = ta.ema(close, 60)
avgVol20 = ta.sma(volume, 20)
atr14    = ta.atr(14)

// Persistent ATR-filtered pivot arrays (capped to 24 pivots for longer patterns)
var phPrice = array.new_float(0)
var phBar   = array.new_float(0)
var phVol   = array.new_float(0)
var plPrice = array.new_float(0)
var plBar   = array.new_float(0)
var plVol   = array.new_float(0)

// Rolling drawing registries (oldest drawings are deleted past the cap)
var patBoxes = array.new_box(0)
var patLines = array.new_line(0)

// Per-type signatures so each pattern instance is drawn once
var string lastWedgeSig   = ""
var string lastDTSig      = ""
var string lastDBSig      = ""
var string lastTTSig      = ""
var string lastTBSig      = ""
var string lastHSSig      = ""
var string lastIHSSig     = ""
var int    lastFlagBar    = -999

// Live label handles so the active pattern's status can flip FORMING -> CONFIRMED
var curWedgeBox = na
var string curWedgeGrade = ""
var string curWedgeTag = ""
var bool wedgeShownBroken = false
var curDTBox = na
var string curDTGrade = ""
var string curDTTag = ""
var bool dtShownConfirmed = false
var curDBBox = na
var string curDBGrade = ""
var string curDBTag = ""
var bool dbShownConfirmed = false
var curTTBox = na
var string curTTGrade = ""
var string curTTTag = ""
var bool ttShownConfirmed = false
var curTBBox = na
var string curTBGrade = ""
var string curTBTag = ""
var bool tbShownConfirmed = false
var curHSBox = na
var string curHSGrade = ""
var string curHSTag = ""
var bool hsShownConfirmed = false
var curIHSBox = na
var string curIHSGrade = ""
var string curIHSTag = ""
var bool ihsShownConfirmed = false

// Active breakout tracking (shared by every pattern type)
var int    activeDir        = 0
var int    activeBar        = -999
var string activeName       = ""
var float  activeLine       = na
var float  activeSlp        = 0.0
var bool   activeRetestDone = false

calcConfluence(keyPx, effLb) =>
    float code = 0.0
    float vpLo = low
    float vpHi = high
    if effLb >= 14 and keyPx > 0
        for k = 1 to effLb - 1
            if low[k] < vpLo
                vpLo := low[k]
            if high[k] > vpHi
                vpHi := high[k]
        if vpHi > vpLo
            int rows = 40
            float step = (vpHi - vpLo) / rows
            hist = array.new_float(rows, 0.0)
            for k = 0 to effLb - 1
                float bv = nz(volume[k], 0.0)
                if bv > 0
                    int r = math.max(0, math.min(rows - 1, int(math.floor((close[k] - vpLo) / step))))
                    array.set(hist, r, array.get(hist, r) + bv)
            float mx = array.max(hist)
            int br = math.max(0, math.min(rows - 1, int(math.floor((keyPx - vpLo) / step))))
            bool hitV = mx > 0 and array.get(hist, br) >= mx * 0.50
            float span = vpHi - vpLo
            bool hitF = math.abs(keyPx - (vpHi - span * 0.382)) / keyPx <= 0.022 or math.abs(keyPx - (vpHi - span * 0.500)) / keyPx <= 0.022 or math.abs(keyPx - (vpHi - span * 0.618)) / keyPx <= 0.022 or math.abs(keyPx - (vpHi - span * 0.786)) / keyPx <= 0.022
            int camLen = math.min(48, math.max(10, effLb - 2))
            float camHi = high[1]
            float camLo = low[1]
            float camCl = close[1]
            for k = 1 to camLen
                if high[k] > camHi
                    camHi := high[k]
                if low[k] < camLo
                    camLo := low[k]
            float camR3 = camCl + (camHi - camLo) * 1.1 / 4.0
            float camS3 = math.max(camCl - (camHi - camLo) * 1.1 / 4.0, 0.00000001)
            bool hitC = math.abs(keyPx - camS3) / keyPx <= 0.022 or math.abs(keyPx - camR3) / keyPx <= 0.022
            code := (hitV ? 4 : 0) + (hitF ? 2 : 0) + (hitC ? 1 : 0)
    code

gradeLetter(score) =>
    score >= 78 ? "A" : score >= 58 ? "B" : "C"

trackBox(b) =>
    array.push(patBoxes, b)
    if array.size(patBoxes) > maxBoxes
        box.delete(array.shift(patBoxes))
    b

trackLine(l) =>
    array.push(patLines, l)
    if array.size(patLines) > maxBoxes * 3
        line.delete(array.shift(patLines))
    l

drawTargets(entryPx, tpPx, slPx, dirP, endX, safeAtr) =>
    float tpPct = math.round(math.abs(tpPx - entryPx) / math.max(entryPx, 0.00000001) * 100.0)
    float slPct = math.round(math.abs(entryPx - slPx) / math.max(entryPx, 0.00000001) * 100.0)
    float rr    = math.round(math.abs(tpPx - entryPx) / math.max(math.abs(entryPx - slPx), 0.00000001), 1)
    string tpSign = dirP < 0 ? "-" : "+"
    trackLine(line.new(int(endX), tpPx, int(endX + 14), tpPx, color=#34d399, width=1, style=line.style_dashed))
    trackLine(line.new(int(endX), slPx, int(endX + 14), slPx, color=#fb7185, width=1, style=line.style_dashed))
    trackBox(box.new(int(endX + 14), tpPx + safeAtr * 0.35, int(endX + 30), tpPx - safeAtr * 0.35, bgcolor=color.new(#10b981, 84), border_color=#10b981, text="TP " + tpSign + str.tostring(tpPct) + "% · " + str.tostring(rr) + "R", text_color=#34d399))
    trackBox(box.new(int(endX + 14), slPx + safeAtr * 0.35, int(endX + 30), slPx - safeAtr * 0.35, bgcolor=color.new(#f43f5e, 84), border_color=#f43f5e, text="SL -" + str.tostring(slPct) + "%", text_color=#fb7185))

float ph = ta.pivothigh(high, pLen, pLen)
float pl = ta.pivotlow(low, pLen, pLen)
float minSwing = nz(atr14[pLen], close * 0.015) * atrMinMult

if not na(ph)
    bool keepH = true
    if array.size(plPrice) > 0
        float lastL = array.get(plPrice, array.size(plPrice) - 1)
        if math.abs(ph - lastL) < minSwing
            keepH := false
    if keepH
        array.push(phPrice, ph)
        array.push(phBar, bar_index - pLen)
        array.push(phVol, nz(volume[pLen], 0.0))
        if array.size(phPrice) > 24
            array.shift(phPrice)
            array.shift(phBar)
            array.shift(phVol)

if not na(pl)
    bool keepL = true
    if array.size(phPrice) > 0
        float lastH = array.get(phPrice, array.size(phPrice) - 1)
        if math.abs(lastH - pl) < minSwing
            keepL := false
    if keepL
        array.push(plPrice, pl)
        array.push(plBar, bar_index - pLen)
        array.push(plVol, nz(volume[pLen], 0.0))
        if array.size(plPrice) > 24
            array.shift(plPrice)
            array.shift(plBar)
            array.shift(plVol)

// Per-bar context
bool evalBar = not confirmClose or barstate.isconfirmed
int   effLb  = math.min(maxLookback, bar_index + 1)
int   minBar = math.max(0, bar_index - maxLookback)
float safeAtr = nz(atr14, close * 0.02)
int   htfDir = emaFast > emaSlow ? 1 : emaFast < emaSlow ? -1 : 0
int   nH     = array.size(phPrice)
int   nL     = array.size(plPrice)
float volRatio = avgVol20 > 0 ? volume / avgVol20 : 1.0
bool  volOk    = not requireVol or volRatio >= volMult
float violBuf  = safeAtr * 0.25

// New breakout event collected on this bar (shared across pattern blocks)
int    brkNewDir    = 0
string brkNewName   = ""
float  brkNewLevel  = na
float  brkNewSlp    = 0.0
float  brkNewTarget = na

// =========================================================================
// A. WEDGES & TRIANGLES (ATR-scaled violation filter)
// =========================================================================
if evalBar and (showWedges or showTriangles) and nH >= 2 and nL >= 2
    float h1  = array.get(phPrice, nH - 2)
    float h2  = array.get(phPrice, nH - 1)
    float hb1 = array.get(phBar, nH - 2)
    float hb2 = array.get(phBar, nH - 1)
    float l1  = array.get(plPrice, nL - 2)
    float l2  = array.get(plPrice, nL - 1)
    float lb1 = array.get(plBar, nL - 2)
    float lb2 = array.get(plBar, nL - 1)

    if hb1 >= minBar and lb1 >= minBar and hb2 > hb1 and lb2 > lb1
        float slopeH = (h2 - h1) / (hb2 - hb1)
        float slopeL = (l2 - l1) / (lb2 - lb1)
        float startX = math.min(hb1, lb1)
        float endX   = bar_index
        float span   = math.max(endX - startX, 1.0)
        float normH  = (slopeH * span) / math.max(close, 0.00000001)
        float normL  = (slopeL * span) / math.max(close, 0.00000001)
        float hAtStart = h1 + slopeH * (startX - hb1)
        float lAtStart = l1 + slopeL * (startX - lb1)
        float hAtEnd   = h1 + slopeH * (endX - hb1)
        float lAtEnd   = l1 + slopeL * (endX - lb1)
        float hPrev    = h1 + slopeH * (endX - 1 - hb1)
        float lPrev    = l1 + slopeL * (endX - 1 - lb1)
        float wStart   = hAtStart - lAtStart
        float wEnd     = hAtEnd - lAtEnd

        int violCount = 0
        int scanBars  = math.min(int(endX - startX) - 1, 90)
        if scanBars > 2
            for k = 1 to scanBars
                int bIdx = bar_index - k
                float uB = h1 + slopeH * (bIdx - hb1)
                float lB = l1 + slopeL * (bIdx - lb1)
                if close[k] > uB + violBuf or close[k] < lB - violBuf
                    violCount += 1

        float slopeDiff = slopeL - slopeH
        float apexProg  = 0.65
        if math.abs(slopeDiff) > 0.0000000001
            float hInt  = h1 - slopeH * hb1
            float lInt  = l1 - slopeL * lb1
            float apexX = (hInt - lInt) / slopeDiff
            if apexX > startX
                apexProg := (endX - startX) / (apexX - startX)

        string patName = ""
        int dir = 0
        if violCount <= maxViol and wStart > 0 and wEnd > 0 and wEnd < wStart * 0.92 and apexProg <= 0.95
            if showWedges and normH < -0.024 and normL < -0.007 and normH < normL
                patName := "FALLING WEDGE"
                dir := 1
            else if showWedges and normH > 0.007 and normL > 0.024 and normL > normH
                patName := "RISING WEDGE"
                dir := -1
            else if showTriangles and math.abs(normH) <= 0.022 and normL > 0.020
                patName := "ASC TRIANGLE"
                dir := 1
            else if showTriangles and math.abs(normL) <= 0.022 and normH < -0.020
                patName := "DESC TRIANGLE"
                dir := -1
            else if showTriangles and normH < -0.020 and normL > 0.020
                patName := "SYM TRIANGLE"
                dir := 0

        if patName != ""
            bool brokenUp = close > hAtEnd and nz(close[1], close) <= hPrev and volOk
            bool brokenDn = close < lAtEnd and nz(close[1], close) >= lPrev and volOk
            if brokenUp and brkNewDir == 0
                brkNewDir := 1
                brkNewName := patName
                brkNewLevel := hAtEnd
                brkNewSlp := slopeH
                brkNewTarget := close + wStart
            else if brokenDn and brkNewDir == 0
                brkNewDir := -1
                brkNewName := patName
                brkNewLevel := lAtEnd
                brkNewSlp := slopeL
                brkNewTarget := math.max(close - wStart, close * 0.05)

            string sig = patName + "|" + str.tostring(hb1) + "|" + str.tostring(lb1) + "|" + str.tostring(hb2) + "|" + str.tostring(lb2)
            if sig != lastWedgeSig
                int dispDir = brokenUp ? 1 : brokenDn ? -1 : dir
                float keyPx = dispDir < 0 ? hAtEnd : dispDir > 0 ? lAtEnd : close
                int cInt = int(calcConfluence(keyPx, effLb))
                bool hitV = cInt >= 4
                bool hitF = cInt % 4 >= 2
                bool hitC = cInt % 2 == 1
                int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
                string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                if not confOnly or confCnt > 0
                    int apexPts = (apexProg >= 0.45 and apexProg <= 0.85) ? 12 : 4
                    int trendPts = ((dispDir == 1 and htfDir == 1) or (dispDir == -1 and htfDir == -1)) ? 10 : (dispDir == 0 or htfDir == 0 ? 4 : 2)
                    int score = 38 + (violCount == 0 ? 12 : 4) + apexPts + ((brokenUp or brokenDn) ? 10 : 0) + confCnt * 10 + trendPts
                    string grade = gradeLetter(score)
                    if not showOnlyA or grade == "A"
                        lastWedgeSig := sig
                        curWedgeGrade := grade
                        curWedgeTag := cTag
                        wedgeShownBroken := brokenUp or brokenDn
                        bool isFrm = not brokenUp and not brokenDn
                        string stTxt = brokenUp ? "BREAKOUT ▲" : brokenDn ? "BREAKDOWN ▼" : "FORMING"
                        color pCol = dispDir > 0 ? #10b981 : dispDir < 0 ? #f43f5e : #38bdf8
                        trackLine(line.new(int(hb1), h1, int(endX), hAtEnd, color=pCol, width=isFrm ? 1 : 2, style=isFrm ? line.style_dashed : line.style_solid))
                        trackLine(line.new(int(lb1), l1, int(endX), lAtEnd, color=pCol, width=isFrm ? 1 : 2, style=isFrm ? line.style_dashed : line.style_solid))
                        curWedgeBox := trackBox(box.new(int(startX), math.max(h1, hAtEnd) + safeAtr * 1.15, int(math.min(endX, startX + 34)), math.max(h1, hAtEnd) + safeAtr * 0.25, bgcolor=color.new(pCol, 82), border_color=pCol, border_width=1, text=patName + " · " + stTxt + " [" + grade + "]" + cTag, text_color=pCol))
                        if showTargets and dispDir != 0 and wStart > 0 and (brokenUp or brokenDn)
                            float tpPx = dispDir < 0 ? math.max(close - wStart, close * 0.05) : close + wStart
                            float slPx = dispDir < 0 ? math.max(h2, hAtEnd) * 1.01 : math.min(l2, lAtEnd) * 0.99
                            drawTargets(close, tpPx, slPx, dispDir, bar_index, safeAtr)
            if sig == lastWedgeSig and (brokenUp or brokenDn) and not wedgeShownBroken
                box.set_text(curWedgeBox, patName + " · " + (brokenUp ? "BREAKOUT ▲" : "BREAKDOWN ▼") + " [" + curWedgeGrade + "]" + curWedgeTag)
                wedgeShownBroken := true
                if showTargets and wStart > 0
                    float tpNow = brokenUp ? close + wStart : math.max(close - wStart, close * 0.05)
                    float slNow = brokenUp ? math.min(l2, lAtEnd) * 0.99 : math.max(h2, hAtEnd) * 1.01
                    drawTargets(close, tpNow, slNow, brokenUp ? 1 : -1, bar_index, safeAtr)

// =========================================================================
// B. DOUBLE TOP / DOUBLE BOTTOM (trough must sit between the two pivots)
// =========================================================================
if evalBar and showDouble and nH >= 2 and nL >= 1
    float dt1  = array.get(phPrice, nH - 2)
    float dt2  = array.get(phPrice, nH - 1)
    float dtb1 = array.get(phBar, nH - 2)
    float dtb2 = array.get(phBar, nH - 1)
    float nkBarTop = array.get(plBar, nL - 1)
    float nkPxTop  = array.get(plPrice, nL - 1)
    float dtDiff = math.abs(dt1 - dt2) / math.max(dt1, dt2)
    if dtb1 >= minBar and dtb2 - dtb1 >= 5 and dtDiff <= tolPct and nkBarTop > dtb1 and nkBarTop < dtb2
        float avgTop = (dt1 + dt2) / 2.0
        float hTop   = avgTop - nkPxTop
        if hTop > 0 and hTop / math.max(nkPxTop, 0.00000001) >= 0.03
            if close < nkPxTop and nz(close[1], close) >= nkPxTop and volOk and brkNewDir == 0
                brkNewDir := -1
                brkNewName := "DOUBLE TOP"
                brkNewLevel := nkPxTop
                brkNewSlp := 0.0
                brkNewTarget := nkPxTop - hTop
            string sig = "DT|" + str.tostring(dtb1) + "|" + str.tostring(dtb2)
            if sig != lastDTSig
                int cInt = int(calcConfluence(avgTop, effLb))
                bool hitV = cInt >= 4
                bool hitF = cInt % 4 >= 2
                bool hitC = cInt % 2 == 1
                int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
                if not confOnly or confCnt > 0
                    bool confDT = close < nkPxTop
                    int trendPts = htfDir == -1 ? 10 : (htfDir == 0 ? 4 : 2)
                    int scDT = 44 + (dtDiff <= tolPct * 0.5 ? 8 : 2) + (confDT and volOk ? 10 : 0) + (hitV ? 10 : 0) + (hitF ? 10 : 0) + (hitC ? 10 : 0) + trendPts
                    string grDT = gradeLetter(scDT)
                    if not showOnlyA or grDT == "A"
                        lastDTSig := sig
                        string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                        curDTGrade := grDT
                        curDTTag := cTag
                        dtShownConfirmed := confDT
                        string stDT = confDT ? "CONFIRMED ▼" : "FORMING"
                        trackLine(line.new(int(dtb1), dt1, int(dtb2), dt2, color=#f43f5e, width=confDT ? 2 : 1, style=confDT ? line.style_solid : line.style_dashed))
                        trackLine(line.new(int(dtb1), nkPxTop, int(bar_index), nkPxTop, color=#f43f5e, width=1, style=line.style_dashed))
                        curDTBox := trackBox(box.new(int(dtb1), avgTop + safeAtr * 1.1, int(math.max(dtb2, dtb1 + 22)), avgTop + safeAtr * 0.25, bgcolor=color.new(#f43f5e, 82), border_color=#f43f5e, border_width=1, text="DOUBLE TOP · " + stDT + " [" + grDT + "]" + cTag, text_color=#fda4af))
                        if showTargets and confDT
                            drawTargets(close, math.max(nkPxTop - hTop, close * 0.05), avgTop * 1.01, -1, bar_index, safeAtr)
            if sig == lastDTSig and close < nkPxTop and not dtShownConfirmed
                box.set_text(curDTBox, "DOUBLE TOP · CONFIRMED ▼ [" + curDTGrade + "]" + curDTTag)
                dtShownConfirmed := true
                if showTargets
                    drawTargets(close, math.max(nkPxTop - hTop, close * 0.05), avgTop * 1.01, -1, bar_index, safeAtr)

if evalBar and showDouble and nL >= 2 and nH >= 1
    float db1  = array.get(plPrice, nL - 2)
    float db2  = array.get(plPrice, nL - 1)
    float dbb1 = array.get(plBar, nL - 2)
    float dbb2 = array.get(plBar, nL - 1)
    float nkBarBot = array.get(phBar, nH - 1)
    float nkPxBot  = array.get(phPrice, nH - 1)
    float dbDiff = math.abs(db1 - db2) / math.max(db1, db2)
    if dbb1 >= minBar and dbb2 - dbb1 >= 5 and dbDiff <= tolPct and nkBarBot > dbb1 and nkBarBot < dbb2
        float avgBot = (db1 + db2) / 2.0
        float hBot   = nkPxBot - avgBot
        if hBot > 0 and hBot / math.max(nkPxBot, 0.00000001) >= 0.03
            if close > nkPxBot and nz(close[1], close) <= nkPxBot and volOk and brkNewDir == 0
                brkNewDir := 1
                brkNewName := "DOUBLE BOTTOM"
                brkNewLevel := nkPxBot
                brkNewSlp := 0.0
                brkNewTarget := nkPxBot + hBot
            string sig = "DB|" + str.tostring(dbb1) + "|" + str.tostring(dbb2)
            if sig != lastDBSig
                int cInt = int(calcConfluence(avgBot, effLb))
                bool hitV = cInt >= 4
                bool hitF = cInt % 4 >= 2
                bool hitC = cInt % 2 == 1
                int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
                if not confOnly or confCnt > 0
                    bool confDB = close > nkPxBot
                    int trendPts = htfDir == 1 ? 10 : (htfDir == 0 ? 4 : 2)
                    int scDB = 44 + (dbDiff <= tolPct * 0.5 ? 8 : 2) + (confDB and volOk ? 10 : 0) + (hitV ? 10 : 0) + (hitF ? 10 : 0) + (hitC ? 10 : 0) + trendPts
                    string grDB = gradeLetter(scDB)
                    if not showOnlyA or grDB == "A"
                        lastDBSig := sig
                        string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                        curDBGrade := grDB
                        curDBTag := cTag
                        dbShownConfirmed := confDB
                        string stDB = confDB ? "CONFIRMED ▲" : "FORMING"
                        trackLine(line.new(int(dbb1), db1, int(dbb2), db2, color=#10b981, width=confDB ? 2 : 1, style=confDB ? line.style_solid : line.style_dashed))
                        trackLine(line.new(int(dbb1), nkPxBot, int(bar_index), nkPxBot, color=#10b981, width=1, style=line.style_dashed))
                        curDBBox := trackBox(box.new(int(dbb1), avgBot - safeAtr * 0.25, int(math.max(dbb2, dbb1 + 22)), avgBot - safeAtr * 1.1, bgcolor=color.new(#10b981, 82), border_color=#10b981, border_width=1, text="DOUBLE BOT · " + stDB + " [" + grDB + "]" + cTag, text_color=#6ee7b7))
                        if showTargets and confDB
                            drawTargets(close, nkPxBot + hBot, avgBot * 0.99, 1, bar_index, safeAtr)
            if sig == lastDBSig and close > nkPxBot and not dbShownConfirmed
                box.set_text(curDBBox, "DOUBLE BOT · CONFIRMED ▲ [" + curDBGrade + "]" + curDBTag)
                dbShownConfirmed := true
                if showTargets
                    drawTargets(close, nkPxBot + hBot, avgBot * 0.99, 1, bar_index, safeAtr)

// =========================================================================
// C. TRIPLE TOP / TRIPLE BOTTOM (spacing + intervening pivots required)
// =========================================================================
if evalBar and showTriple and nH >= 3 and nL >= 1
    float t1  = array.get(phPrice, nH - 3)
    float t2  = array.get(phPrice, nH - 2)
    float t3  = array.get(phPrice, nH - 1)
    float tb1 = array.get(phBar, nH - 3)
    float tb2 = array.get(phBar, nH - 2)
    float tb3 = array.get(phBar, nH - 1)
    float ttA = math.abs(t1 - t2) / math.max(t1, t2)
    float ttB = math.abs(t2 - t3) / math.max(t2, t3)
    if tb1 >= minBar and tb2 - tb1 >= 5 and tb3 - tb2 >= 5 and ttA <= tolPct and ttB <= tolPct
        float nkT = 0.0
        bool nkFound = false
        for i = 0 to nL - 1
            float pbar = array.get(plBar, i)
            if pbar > tb1 and pbar < tb3
                float pv = array.get(plPrice, i)
                if not nkFound or pv < nkT
                    nkT := pv
                    nkFound := true
        float avgT = (t1 + t2 + t3) / 3.0
        if nkFound and avgT > nkT * 1.03
            if close < nkT and nz(close[1], close) >= nkT and volOk and brkNewDir == 0
                brkNewDir := -1
                brkNewName := "TRIPLE TOP"
                brkNewLevel := nkT
                brkNewSlp := 0.0
                brkNewTarget := nkT - (avgT - nkT)
            string sig = "TT|" + str.tostring(tb1) + "|" + str.tostring(tb3)
            if sig != lastTTSig
                int cInt = int(calcConfluence(avgT, effLb))
                bool hitV = cInt >= 4
                bool hitF = cInt % 4 >= 2
                bool hitC = cInt % 2 == 1
                int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
                if not confOnly or confCnt > 0
                    bool cTT = close < nkT and volOk
                    int trendPts = htfDir == -1 ? 10 : (htfDir == 0 ? 4 : 2)
                    int scTT = 46 + ((ttA <= tolPct * 0.5 and ttB <= tolPct * 0.5) ? 8 : 2) + (cTT ? 10 : 0) + (hitV ? 10 : 0) + (hitF ? 10 : 0) + (hitC ? 10 : 0) + trendPts
                    string grTT = gradeLetter(scTT)
                    if not showOnlyA or grTT == "A"
                        lastTTSig := sig
                        string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                        curTTGrade := grTT
                        curTTTag := cTag
                        ttShownConfirmed := close < nkT
                        string stTT = close < nkT ? "CONFIRMED ▼" : "FORMING"
                        trackLine(line.new(int(tb1), avgT, int(tb3), avgT, color=#f43f5e, width=cTT ? 2 : 1, style=cTT ? line.style_solid : line.style_dashed))
                        trackLine(line.new(int(tb1), nkT, int(bar_index), nkT, color=#f43f5e, width=1, style=line.style_dashed))
                        curTTBox := trackBox(box.new(int(tb1), avgT + safeAtr * 1.1, int(math.max(tb3, tb1 + 24)), avgT + safeAtr * 0.25, bgcolor=color.new(#f43f5e, 82), border_color=#f43f5e, text="TRIPLE TOP · " + stTT + " [" + grTT + "]" + cTag, text_color=#fda4af))
                        if showTargets and cTT
                            drawTargets(close, math.max(nkT - (avgT - nkT), close * 0.05), avgT * 1.01, -1, bar_index, safeAtr)
            if sig == lastTTSig and close < nkT and not ttShownConfirmed
                box.set_text(curTTBox, "TRIPLE TOP · CONFIRMED ▼ [" + curTTGrade + "]" + curTTTag)
                ttShownConfirmed := true
                if showTargets
                    drawTargets(close, math.max(nkT - (avgT - nkT), close * 0.05), avgT * 1.01, -1, bar_index, safeAtr)

if evalBar and showTriple and nL >= 3 and nH >= 1
    float b1  = array.get(plPrice, nL - 3)
    float b2  = array.get(plPrice, nL - 2)
    float b3  = array.get(plPrice, nL - 1)
    float bb1 = array.get(plBar, nL - 3)
    float bb2 = array.get(plBar, nL - 2)
    float bb3 = array.get(plBar, nL - 1)
    float tbA = math.abs(b1 - b2) / math.max(b1, b2)
    float tbB = math.abs(b2 - b3) / math.max(b2, b3)
    if bb1 >= minBar and bb2 - bb1 >= 5 and bb3 - bb2 >= 5 and tbA <= tolPct and tbB <= tolPct
        float nkB = 0.0
        bool nkFound = false
        for i = 0 to nH - 1
            float pbar = array.get(phBar, i)
            if pbar > bb1 and pbar < bb3
                float pv = array.get(phPrice, i)
                if not nkFound or pv > nkB
                    nkB := pv
                    nkFound := true
        float avgB = (b1 + b2 + b3) / 3.0
        if nkFound and nkB > avgB * 1.03
            if close > nkB and nz(close[1], close) <= nkB and volOk and brkNewDir == 0
                brkNewDir := 1
                brkNewName := "TRIPLE BOTTOM"
                brkNewLevel := nkB
                brkNewSlp := 0.0
                brkNewTarget := nkB + (nkB - avgB)
            string sig = "TB|" + str.tostring(bb1) + "|" + str.tostring(bb3)
            if sig != lastTBSig
                int cInt = int(calcConfluence(avgB, effLb))
                bool hitV = cInt >= 4
                bool hitF = cInt % 4 >= 2
                bool hitC = cInt % 2 == 1
                int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
                if not confOnly or confCnt > 0
                    bool cTB = close > nkB and volOk
                    int trendPts = htfDir == 1 ? 10 : (htfDir == 0 ? 4 : 2)
                    int scTB = 46 + ((tbA <= tolPct * 0.5 and tbB <= tolPct * 0.5) ? 8 : 2) + (cTB ? 10 : 0) + (hitV ? 10 : 0) + (hitF ? 10 : 0) + (hitC ? 10 : 0) + trendPts
                    string grTB = gradeLetter(scTB)
                    if not showOnlyA or grTB == "A"
                        lastTBSig := sig
                        string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                        curTBGrade := grTB
                        curTBTag := cTag
                        tbShownConfirmed := close > nkB
                        string stTB = close > nkB ? "CONFIRMED ▲" : "FORMING"
                        trackLine(line.new(int(bb1), avgB, int(bb3), avgB, color=#10b981, width=cTB ? 2 : 1, style=cTB ? line.style_solid : line.style_dashed))
                        trackLine(line.new(int(bb1), nkB, int(bar_index), nkB, color=#10b981, width=1, style=line.style_dashed))
                        curTBBox := trackBox(box.new(int(bb1), avgB - safeAtr * 0.25, int(math.max(bb3, bb1 + 24)), avgB - safeAtr * 1.1, bgcolor=color.new(#10b981, 82), border_color=#10b981, text="TRIPLE BOT · " + stTB + " [" + grTB + "]" + cTag, text_color=#6ee7b7))
                        if showTargets and cTB
                            drawTargets(close, nkB + (nkB - avgB), avgB * 0.99, 1, bar_index, safeAtr)
            if sig == lastTBSig and close > nkB and not tbShownConfirmed
                box.set_text(curTBBox, "TRIPLE BOT · CONFIRMED ▲ [" + curTBGrade + "]" + curTBTag)
                tbShownConfirmed := true
                if showTargets
                    drawTargets(close, nkB + (nkB - avgB), avgB * 0.99, 1, bar_index, safeAtr)

// =========================================================================
// D. HEAD & SHOULDERS / INVERSE H&S (ordering + spacing + sloped neckline)
// =========================================================================
if evalBar and showHS and nH >= 3 and nL >= 2
    float ls  = array.get(phPrice, nH - 3)
    float hd  = array.get(phPrice, nH - 2)
    float rs  = array.get(phPrice, nH - 1)
    float lsb = array.get(phBar, nH - 3)
    float hdb = array.get(phBar, nH - 2)
    float rsb = array.get(phBar, nH - 1)
    float n1  = array.get(plPrice, nL - 2)
    float n2  = array.get(plPrice, nL - 1)
    float nb1 = array.get(plBar, nL - 2)
    float nb2 = array.get(plBar, nL - 1)
    float shDiff = math.abs(ls - rs) / math.max(ls, rs)
    if lsb >= minBar and hdb - lsb >= 5 and rsb - hdb >= 5 and hd > ls * 1.025 and hd > rs * 1.025 and shDiff <= tolPct * 1.5 and nb1 > lsb and nb2 > nb1 and nb2 < rsb
        float nkSlp  = (n2 - n1) / (nb2 - nb1)
        float nkNow  = n1 + nkSlp * (bar_index - nb1)
        float nkPrev = n1 + nkSlp * (bar_index - 1 - nb1)
        if close < nkNow and nz(close[1], close) >= nkPrev and volOk and brkNewDir == 0
            brkNewDir := -1
            brkNewName := "H&S"
            brkNewLevel := nkNow
            brkNewSlp := nkSlp
            brkNewTarget := nkNow - (hd - nkNow)
        string sig = "HS|" + str.tostring(lsb) + "|" + str.tostring(hdb) + "|" + str.tostring(rsb)
        if sig != lastHSSig
            int cInt = int(calcConfluence(nkNow, effLb))
            bool hitV = cInt >= 4
            bool hitF = cInt % 4 >= 2
            bool hitC = cInt % 2 == 1
            int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
            if not confOnly or confCnt > 0
                bool cHS = close < nkNow and volOk
                int trendPts = htfDir == -1 ? 10 : (htfDir == 0 ? 4 : 2)
                int scHS = 44 + (shDiff <= tolPct * 0.75 ? 8 : 2) + (cHS ? 10 : 0) + (hitV ? 10 : 0) + (hitF ? 10 : 0) + (hitC ? 10 : 0) + trendPts
                string grHS = gradeLetter(scHS)
                if not showOnlyA or grHS == "A"
                    lastHSSig := sig
                    string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                    curHSGrade := grHS
                    curHSTag := cTag
                    hsShownConfirmed := close < nkNow
                    string stHS = close < nkNow ? "CONFIRMED ▼" : "FORMING"
                    trackLine(line.new(int(lsb), ls, int(hdb), hd, color=#f43f5e, width=1, style=line.style_solid))
                    trackLine(line.new(int(hdb), hd, int(rsb), rs, color=#f43f5e, width=1, style=line.style_solid))
                    trackLine(line.new(int(nb1), n1, int(bar_index), nkNow, color=#f43f5e, width=cHS ? 2 : 1, style=line.style_dashed))
                    curHSBox := trackBox(box.new(int(lsb), hd + safeAtr * 1.1, int(math.max(rsb, lsb + 26)), hd + safeAtr * 0.25, bgcolor=color.new(#f43f5e, 82), border_color=#f43f5e, text="H&S · " + stHS + " [" + grHS + "]" + cTag, text_color=#fda4af))
                    if showTargets and cHS
                        drawTargets(close, math.max(nkNow - (hd - nkNow), close * 0.05), rs * 1.01, -1, bar_index, safeAtr)
        if sig == lastHSSig and close < nkNow and not hsShownConfirmed
            box.set_text(curHSBox, "H&S · CONFIRMED ▼ [" + curHSGrade + "]" + curHSTag)
            hsShownConfirmed := true
            if showTargets
                drawTargets(close, math.max(nkNow - (hd - nkNow), close * 0.05), rs * 1.01, -1, bar_index, safeAtr)

if evalBar and showHS and nL >= 3 and nH >= 2
    float ils  = array.get(plPrice, nL - 3)
    float ihd  = array.get(plPrice, nL - 2)
    float irs  = array.get(plPrice, nL - 1)
    float ilsb = array.get(plBar, nL - 3)
    float ihdb = array.get(plBar, nL - 2)
    float irsb = array.get(plBar, nL - 1)
    float in1  = array.get(phPrice, nH - 2)
    float in2  = array.get(phPrice, nH - 1)
    float inb1 = array.get(phBar, nH - 2)
    float inb2 = array.get(phBar, nH - 1)
    float ishDiff = math.abs(ils - irs) / math.max(ils, irs)
    if ilsb >= minBar and ihdb - ilsb >= 5 and irsb - ihdb >= 5 and ihd < ils * 0.975 and ihd < irs * 0.975 and ishDiff <= tolPct * 1.5 and inb1 > ilsb and inb2 > inb1 and inb2 < irsb
        float inkSlp  = (in2 - in1) / (inb2 - inb1)
        float inkNow  = in1 + inkSlp * (bar_index - inb1)
        float inkPrev = in1 + inkSlp * (bar_index - 1 - inb1)
        if close > inkNow and nz(close[1], close) <= inkPrev and volOk and brkNewDir == 0
            brkNewDir := 1
            brkNewName := "INV H&S"
            brkNewLevel := inkNow
            brkNewSlp := inkSlp
            brkNewTarget := inkNow + (inkNow - ihd)
        string sig = "IHS|" + str.tostring(ilsb) + "|" + str.tostring(ihdb) + "|" + str.tostring(irsb)
        if sig != lastIHSSig
            int cInt = int(calcConfluence(inkNow, effLb))
            bool hitV = cInt >= 4
            bool hitF = cInt % 4 >= 2
            bool hitC = cInt % 2 == 1
            int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
            if not confOnly or confCnt > 0
                bool cIHS = close > inkNow and volOk
                int trendPts = htfDir == 1 ? 10 : (htfDir == 0 ? 4 : 2)
                int scIHS = 44 + (ishDiff <= tolPct * 0.75 ? 8 : 2) + (cIHS ? 10 : 0) + (hitV ? 10 : 0) + (hitF ? 10 : 0) + (hitC ? 10 : 0) + trendPts
                string grIHS = gradeLetter(scIHS)
                if not showOnlyA or grIHS == "A"
                    lastIHSSig := sig
                    string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                    curIHSGrade := grIHS
                    curIHSTag := cTag
                    ihsShownConfirmed := close > inkNow
                    string stIHS = close > inkNow ? "CONFIRMED ▲" : "FORMING"
                    trackLine(line.new(int(ilsb), ils, int(ihdb), ihd, color=#10b981, width=1, style=line.style_solid))
                    trackLine(line.new(int(ihdb), ihd, int(irsb), irs, color=#10b981, width=1, style=line.style_solid))
                    trackLine(line.new(int(inb1), in1, int(bar_index), inkNow, color=#10b981, width=cIHS ? 2 : 1, style=line.style_dashed))
                    curIHSBox := trackBox(box.new(int(ilsb), ihd - safeAtr * 0.25, int(math.max(irsb, ilsb + 26)), ihd - safeAtr * 1.1, bgcolor=color.new(#10b981, 82), border_color=#10b981, text="INV H&S · " + stIHS + " [" + grIHS + "]" + cTag, text_color=#6ee7b7))
                    if showTargets and cIHS
                        drawTargets(close, inkNow + (inkNow - ihd), irs * 0.99, 1, bar_index, safeAtr)
        if sig == lastIHSSig and close > inkNow and not ihsShownConfirmed
            box.set_text(curIHSBox, "INV H&S · CONFIRMED ▲ [" + curIHSGrade + "]" + curIHSTag)
            ihsShownConfirmed := true
            if showTargets
                drawTargets(close, inkNow + (inkNow - ihd), irs * 0.99, 1, bar_index, safeAtr)

// =========================================================================
// E. DYNAMIC BULL / BEAR FLAGS (drawn + tracked on volume-confirmed breakout)
// =========================================================================
if evalBar and showFlags and bar_index > 40 and bar_index - lastFlagBar > 8
    bool flagDone = false
    for wIdx = 0 to 2
        if not flagDone
            int fLen = wIdx == 0 ? 6 : wIdx == 1 ? 12 : 18
            int pBar = 8
            float pStartPx = nz(close[fLen + pBar + 1], close)
            float pEndPx   = nz(close[fLen + 1], close)
            float poleMove = (pEndPx - pStartPx) / math.max(pStartPx, 0.00000001)
            if math.abs(poleMove) >= flagMin
                float fHi = high[1]
                float fLo = low[1]
                float fHiPrev = high[2]
                float fLoPrev = low[2]
                float fVolSum = 0.0
                float pVolSum = 0.0
                for k = 1 to fLen
                    if high[k] > fHi
                        fHi := high[k]
                    if low[k] < fLo
                        fLo := low[k]
                    if high[k + 1] > fHiPrev
                        fHiPrev := high[k + 1]
                    if low[k + 1] < fLoPrev
                        fLoPrev := low[k + 1]
                    fVolSum += nz(volume[k], 0.0)
                for k = fLen + 1 to fLen + pBar
                    pVolSum += nz(volume[k], 0.0)
                float fAvgVol = fVolSum / fLen
                float pAvgVol = pVolSum / pBar
                bool volShrink = fAvgVol < pAvgVol * 0.92
                float flagRange = (fHi - fLo) / math.max(pEndPx, 0.00000001)
                bool bullBrk = poleMove > 0 and close > fHi and nz(close[1], close) <= fHiPrev and volOk
                bool bearBrk = poleMove < 0 and close < fLo and nz(close[1], close) >= fLoPrev and volOk
                if flagRange <= math.abs(poleMove) * 0.72 and (volShrink or sensitivity == "Loose") and (bullBrk or bearBrk)
                    int fDir = bullBrk ? 1 : -1
                    float poleHeight = math.abs(pEndPx - pStartPx)
                    float fTarget = bullBrk ? fHi + poleHeight : math.max(fLo - poleHeight, close * 0.05)
                    if brkNewDir == 0
                        brkNewDir := fDir
                        brkNewName := bullBrk ? "BULL FLAG" : "BEAR FLAG"
                        brkNewLevel := bullBrk ? fHi : fLo
                        brkNewSlp := 0.0
                        brkNewTarget := fTarget
                    float keyPx = bullBrk ? fHi : fLo
                    int cInt = int(calcConfluence(keyPx, effLb))
                    bool hitV = cInt >= 4
                    bool hitF = cInt % 4 >= 2
                    bool hitC = cInt % 2 == 1
                    int confCnt = (hitV ? 1 : 0) + (hitF ? 1 : 0) + (hitC ? 1 : 0)
                    if not confOnly or confCnt > 0
                        int trendPts = ((fDir == 1 and htfDir == 1) or (fDir == -1 and htfDir == -1)) ? 10 : (htfDir == 0 ? 4 : 2)
                        int polePts = math.abs(poleMove) >= flagMin * 1.5 ? 6 : 2
                        int scF = 42 + (volShrink ? 8 : 0) + 10 + (hitV ? 10 : 0) + (hitF ? 10 : 0) + (hitC ? 10 : 0) + trendPts + polePts
                        string grF = gradeLetter(scF)
                        if not showOnlyA or grF == "A"
                            lastFlagBar := bar_index
                            flagDone := true
                            color fCol = fDir > 0 ? #10b981 : #f43f5e
                            string cTag = (hitV ? " +VPVR" : "") + (hitF ? " +FIB" : "") + (hitC ? " +CAM" : "")
                            trackLine(line.new(bar_index - fLen - pBar - 1, pStartPx, bar_index - fLen - 1, pEndPx, color=fCol, width=2, style=line.style_solid))
                            trackLine(line.new(bar_index - fLen, fHi, bar_index, fHi, color=fCol, width=1, style=line.style_dashed))
                            trackLine(line.new(bar_index - fLen, fLo, bar_index, fLo, color=fCol, width=1, style=line.style_dashed))
                            trackBox(box.new(bar_index - fLen, (fDir > 0 ? fHi + safeAtr * 0.95 : fLo - safeAtr * 0.15), bar_index, (fDir > 0 ? fHi + safeAtr * 0.15 : fLo - safeAtr * 0.95), bgcolor=color.new(fCol, 82), border_color=fCol, text=(fDir > 0 ? "BULL FLAG · BREAKOUT ▲ [" : "BEAR FLAG · BREAKOUT ▼ [") + grF + "]" + cTag, text_color=fCol))
                            if showTargets
                                float fSl = fDir > 0 ? fLo * 0.99 : fHi * 1.01
                                drawTargets(close, fTarget, fSl, fDir, bar_index, safeAtr)

// =========================================================================
// Breakout -> retest / fakeout state machine (works for every pattern type)
// =========================================================================
bool sigBullBreak  = false
bool sigBearBreak  = false
bool sigBullRetest = false
bool sigBearRetest = false
bool sigFakeout    = false

if evalBar
    if showRetests and activeDir != 0 and not na(activeLine)
        int barsSince = bar_index - activeBar
        float projLine = activeLine + activeSlp * barsSince
        if barsSince >= 1 and barsSince <= 2
            if activeDir == 1 and close < projLine
                sigFakeout := true
                activeDir := 0
            else if activeDir == -1 and close > projLine
                sigFakeout := true
                activeDir := 0
        if activeDir != 0 and not activeRetestDone and barsSince >= 1 and barsSince <= 6
            float retestBand = safeAtr * 0.35
            if activeDir == 1 and low <= projLine + retestBand and close > projLine and close > open
                sigBullRetest := true
                activeRetestDone := true
            else if activeDir == -1 and high >= projLine - retestBand and close < projLine and close < open
                sigBearRetest := true
                activeRetestDone := true
    if brkNewDir != 0
        if brkNewDir == 1
            sigBullBreak := true
        else
            sigBearBreak := true
        activeDir := brkNewDir
        activeBar := bar_index
        activeName := brkNewName
        activeLine := brkNewLevel
        activeSlp := brkNewSlp
        activeRetestDone := false

plotshape(sigBullBreak,  title="Pattern Breakout",  text="BREAK ▲",  style=shape.triangleup,   location=location.belowbar, color=#10b981, textcolor=color.white, size=size.small)
plotshape(sigBearBreak,  title="Pattern Breakdown", text="BREAK ▼",  style=shape.triangledown, location=location.abovebar, color=#f43f5e, textcolor=color.white, size=size.small)
plotshape(sigBullRetest, title="Bullish Retest",    text="RETEST ▲", style=shape.labelup,      location=location.belowbar, color=#00e5ff, textcolor=color.black, size=size.tiny)
plotshape(sigBearRetest, title="Bearish Retest",    text="RETEST ▼", style=shape.labeldown,    location=location.abovebar, color=#f59e0b, textcolor=color.black, size=size.tiny)
plotshape(sigFakeout,    title="Fakeout Warning",   text="FAKEOUT",  style=shape.xcross,       location=location.abovebar, color=#a855f7, textcolor=color.white, size=size.tiny)

alertcondition(sigBullBreak,  title="Pattern Breakout",   message="Bullish Chart Pattern Breakout")
alertcondition(sigBearBreak,  title="Pattern Breakdown",  message="Bearish Chart Pattern Breakdown")
alertcondition(sigBullRetest, title="Bullish Retest",     message="Bullish Pattern Break & Retest")
alertcondition(sigBearRetest, title="Bearish Retest",     message="Bearish Pattern Break & Retest")
alertcondition(sigFakeout,    title="Fakeout Warning",    message="Pattern Breakout Failed (Fakeout)")
`;

export const COMMUNITY_INDICATORS: SavedIndicator[] = [
  {
    id: 'ut-bot-alerts',
    name: 'UT Bot Alerts',
    shortName: 'UT Bot',
    author: 'QuantNomad',
    description:
      'ATR-based trailing stop with dynamic Buy/Sell crossover signals. Widely used for high-volatility memecoin scalping.',
    category: 'Trend & Signals',
    overlay: true,
    sourceCode: UT_BOT_ALERTS_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000001000,
  },
  {
    id: 'supertrend',
    name: 'SuperTrend',
    shortName: 'SuperTrend',
    author: 'KivancOzbilgic',
    description:
      'Classic ATR trend-following overlay that flips between bullish green support and bearish red resistance with flip signals.',
    category: 'Trend & Signals',
    overlay: true,
    sourceCode: SUPERTREND_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000002000,
  },
  {
    id: 'squeeze-momentum',
    name: 'Squeeze Momentum Indicator',
    shortName: 'SQZMOM',
    author: 'LazyBear',
    description:
      'Detects Bollinger Band / Keltner Channel volatility squeezes paired with a 4-color linear regression momentum histogram.',
    category: 'Momentum',
    overlay: false,
    sourceCode: SQUEEZE_MOMENTUM_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000003000,
  },
  {
    id: 'wavetrend-oscillator',
    name: 'WaveTrend Oscillator [LazyBear]',
    shortName: 'WaveTrend',
    author: 'LazyBear',
    description:
      'Smooth overbought/oversold momentum oscillator with WT1/WT2 crossovers and +60/-60 extreme zones.',
    category: 'Momentum',
    overlay: false,
    sourceCode: WAVETREND_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000004000,
  },
  {
    id: 'hull-suite',
    name: 'Hull Suite',
    shortName: 'Hull Suite',
    author: 'InSilico',
    description:
      'Low-lag Hull Moving Average trend ribbon with shaded green/red cloud fill for spotting rapid momentum shifts.',
    category: 'Moving Averages',
    overlay: true,
    sourceCode: HULL_SUITE_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000005000,
  },
  {
    id: 'memecoin-ema-ribbon',
    name: 'Memecoin EMA Ribbon (8/13/21/34/55)',
    shortName: 'EMA Ribbon',
    author: 'MemePine Community',
    description:
      '5-EMA Fibonacci trend ribbon tuned for fast memecoin breakouts, trend alignment, and dynamic pullback zones.',
    category: 'Moving Averages',
    overlay: true,
    sourceCode: EMA_RIBBON_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000006000,
  },
  {
    id: 'smart-money-bos',
    name: 'Smart Money Swing Structure (BOS / Sweeps)',
    shortName: 'SMC BOS',
    author: 'MemePine Community',
    description:
      'Tracks confirmed pivot highs and lows as dynamic support/resistance step lines and marks Break of Structure (BOS) breakouts.',
    category: 'Market Structure',
    overlay: true,
    sourceCode: SMART_MONEY_STRUCTURE_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000007000,
  },
  {
    id: 'vwap-std-bands',
    name: 'VWAP + Standard Deviation Bands',
    shortName: 'VWAP Bands',
    author: 'MemePine Community',
    description:
      'Session Volume-Weighted Average Price with ±1σ and ±2σ volatility bands for spotting overextended pumps and mean-reversion entries.',
    category: 'Volume & Volatility',
    overlay: true,
    sourceCode: VWAP_BANDS_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000008000,
  },
  {
    id: 'luxalgo-order-blocks',
    name: 'Order Block Detector [LuxAlgo]',
    shortName: 'Order Blocks',
    author: 'LuxAlgo',
    description:
      'Hybrid institutional Order Block detector combining Volume Pivots with ICT Structure BOS / Displacement (catches V-bottoms & blow-off tops) with LIVE vs PAST mitigated zones and midpoint average lines.',
    category: 'Market Structure',
    overlay: true,
    sourceCode: LUXALGO_ORDER_BLOCKS_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000009000,
  },
  {
    id: 'luxalgo-volume-profile',
    name: 'Volume Profile with Node Detection [LuxAlgo]',
    shortName: 'Vol Profile',
    author: 'LuxAlgo',
    description:
      'Up to 300-row horizontal Volume Profile with Value Area (70%), Point of Control (POC), and automatic Volume Peak & Trough Node Detection.',
    category: 'Volume & Volatility',
    overlay: true,
    sourceCode: LUXALGO_VOLUME_PROFILE_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000010000,
  },
  {
    id: 'chartprime-sr-retest',
    name: 'Support/Resistance Re-test Finder [ChartPrime]',
    shortName: 'SR Re-test',
    author: 'ChartPrime',
    description:
      'Detects broken pivot highs/lows with Causal 250-Row VPVR Confluence (R★ & WATCH ★ HVN markers), pending WATCH SUP/RES levels, ATR zone & breakout buffers, high-volume R+ & repeat R2/R3 retests, and an optional EMA trend filter.',
    category: 'Market Structure',
    overlay: true,
    sourceCode: CHARTPRIME_SR_RETEST_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000011000,
  },
  {
    id: 'vpvr-isolated-peaks',
    name: 'VPVR Isolated Peaks [250-Row]',
    shortName: 'VPVR Peaks',
    author: 'MemePine Community',
    description:
      'Left-aligned 250-row Blue/Gold Volume Profile fused with Auto Fibonacci Golden Pocket (0.618–0.65), ATH Extensions (1.272/1.618), ★ FIB+VP Confluent Support/Resistance bands, and causal BUY ★ / TP markers.',
    category: 'Volume & Volatility',
    overlay: true,
    sourceCode: VPVR_ISOLATED_PEAKS_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000012000,
  },
  {
    id: 'tv-default-confluence',
    name: 'TV Default Confluence Engine',
    shortName: 'TV Confluence',
    author: 'MemePine Community',
    description:
      'Grid-search #1 winning combination of TradingView classic defaults: EMA 9/21/50 Trend + VWAP + Volume Surge (1.4×) + MFI Oversold Recovery, paired with a dynamic ATR Trailing Stop, VWAP reference, and A+ BUY / TP / EXIT signals.',
    category: 'Trend & Signals',
    overlay: true,
    sourceCode: TV_DEFAULT_CONFLUENCE_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000013000,
  },
  {
    id: 'multi-divergence-overlay',
    name: 'Multi-Divergence (RSI + MFI + OBV)',
    shortName: 'Multi-Div',
    author: 'MemePine Community',
    description:
      'On-chart causal multi-oscillator divergence detector (RSI + MFI + OBV) with 3-swing multi-pivot memory, Oversold/Overbought extreme filter, exact oscillator tags (R+M+O / M+O / R+M), live ~BULL/~BEAR early warnings, and latest Bull Div dashed stop-loss line.',
    category: 'Momentum',
    overlay: true,
    sourceCode: MULTI_DIVERGENCE_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000014000,
  },
  {
    id: 'liquidity-scenario-path',
    name: 'Liquidity Scenario Path [Live + Past]',
    shortName: 'Scenario Path',
    author: 'MemePine Community',
    description:
      'Mean-reversion + divergence-aware causal confluence projection snapping live 2-leg Primary & Alternate future paths to 250-row VPVR Isolated Peaks, with swing-anchored historical ghost paths and live on-chart Target-Touch HIT rate.',
    category: 'Market Structure',
    overlay: true,
    sourceCode: LIQUIDITY_SCENARIO_PATH_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000015000,
  },
  {
    id: 'vpvr-fib-vol-sniper',
    name: 'VPVR + Fib Volume Sniper',
    shortName: 'Fib Sniper',
    author: 'MemePine Community',
    description:
      'Ultra-fast VPVR HVN + Auto-Fib support shelf sniper plotting only the top 2 buy zones (Z1 40%, Z2 60%), Hard Stop in the lower LVN gap, front-run TP1 & runner TP2 with % labels, and active-volume WAIT / Z1 BUY / A+ SNIPER ★ signals.',
    category: 'Volume & Volatility',
    overlay: true,
    sourceCode: VPVR_FIB_VOL_SNIPER_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000016000,
  },
  {
    id: 'camarilla-vwap-vpvr',
    name: 'Camarilla + VWAP/VPVR Sniper',
    shortName: 'Camarilla',
    author: 'MemePine Community',
    description:
      'Auto-session Camarilla pivots (R4 BREAK, R3 TP, S3 BUY/S3+HVN ★, S4 STOP) fused with 100-bin VPVR HVN confluence, Session VWAP, and causal volume-filtered S3 reclaim / R4 breakout / S4 stop signals.',
    category: 'Market Structure',
    overlay: true,
    sourceCode: CAMARILLA_VWAP_VPVR_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000017000,
  },
  {
    id: 'auto-chart-patterns',
    name: 'Auto Chart Patterns v3 [Market Structure]',
    shortName: 'Patterns v3',
    author: 'MemePine Community',
    description:
      'Bar-close chart pattern recognition (wedges, triangles, double/triple tops & bottoms, head & shoulders, bull/bear flags) with strict pivot spacing, ATR-scaled violation filters, unified A/B/C scoring, volume-confirmed breakout + retest/fakeout tracking for every pattern, measured-move TP/SL targets, and VPVR/Fib/Camarilla confluence.',
    category: 'Market Structure',
    overlay: true,
    sourceCode: AUTO_CHART_PATTERNS_SCRIPT,
    isBuiltIn: true,
    createdAt: 1700000018000,
  },
];

export const DEFAULT_ACTIVE_INDICATOR_IDS = [
  'ut-bot-alerts',
  'squeeze-momentum',
] as const;

export function getCommunityIndicatorById(
  id: string
): SavedIndicator | undefined {
  return COMMUNITY_INDICATORS.find((ind) => ind.id === id);
}
