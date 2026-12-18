/**
 * Built-in Pine Script v5 indicator: Auto Chart Patterns v3 [Market Structure]
 */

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
