/**
 * Pine Script v4/v5/v6 Execution Runtime & Metadata Parser
 *
 * Compiles/interprets Pine Script AST bar-by-bar over OHLCV candles, producing
 * plot series, markers, horizontal lines, fills, background colors, and
 * structured metadata/diagnostics.
 */

import { OHLCVCandle } from '../types/chart';
import {
  PineBgColor,
  PineBox,
  PineExecutionResult,
  PineExtend,
  PineFill,
  PineHLine,
  PineInputDef,
  PineInputType,
  PineLabel,
  PineLabelStyle,
  PineLine,
  PineLineStyle,
  PinePolyline,
  PineMarker,
  PineMetadata,
  PinePlotSeries,
  PinePlotStyle,
  PineXLoc,
} from '../types/pine';
import { CallArg, Expr, parsePineScript, Program, Stmt, SwitchCase } from './parser';
import { isNa, TAEngine, toBool, toNum } from './ta';

// ---------------------------------------------------------------------------
// Runtime Value Types
// ---------------------------------------------------------------------------

interface PlotHandle {
  __kind: 'plotHandle';
  id: string;
}

interface HLineHandle {
  __kind: 'hlineHandle';
  id: string;
}

interface PineArray {
  __kind: 'array';
  items: PineValue[];
}

interface BoxObject {
  __kind: 'box';
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
  xloc: PineXLoc;
  extend: PineExtend;
  bgcolor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: PineLineStyle;
  text?: string;
  textColor?: string;
  deleted: boolean;
}

interface LineObject {
  __kind: 'line';
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  xloc: PineXLoc;
  extend: PineExtend;
  color: string;
  style: PineLineStyle;
  width: number;
  deleted: boolean;
}

interface UdtInstance {
  __kind: 'udt';
  typeName: string;
  fields: Map<string, PineValue>;
}

interface LabelObject {
  __kind: 'label';
  id: string;
  x: number;
  y: number;
  xloc: PineXLoc;
  text: string;
  color: string;
  textColor: string;
  style: PineLabelStyle;
  size: 'tiny' | 'small' | 'normal' | 'large';
  deleted: boolean;
}

interface PolylineObject {
  __kind: 'polyline';
  id: string;
  points: Array<{ x: number; y: number }>;
  xloc: PineXLoc;
  lineColor: string;
  fillColor?: string;
  lineWidth: number;
  lineStyle: PineLineStyle;
  closed: boolean;
  deleted: boolean;
}

interface OpaqueDrawing {
  __kind: 'label' | 'polyline' | 'chartPoint';
  data?: Record<string, PineValue>;
}

type PineValue =
  | number
  | string
  | boolean
  | null
  | PineValue[]
  | PlotHandle
  | HLineHandle
  | PineArray
  | BoxObject
  | LineObject
  | UdtInstance
  | OpaqueDrawing;

function isPlotHandle(v: unknown): v is PlotHandle {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as PlotHandle).__kind === 'plotHandle'
  );
}

function isPineArray(v: unknown): v is PineArray {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as PineArray).__kind === 'array'
  );
}

function isBoxObject(v: unknown): v is BoxObject {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as BoxObject).__kind === 'box'
  );
}

function isLineObject(v: unknown): v is LineObject {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as LineObject).__kind === 'line'
  );
}

function isUdtInstance(v: unknown): v is UdtInstance {
  return (
    typeof v === 'object' &&
    v !== null &&
    (v as UdtInstance).__kind === 'udt'
  );
}

function isLabelObject(v: unknown): v is LabelObject {
  return typeof v === 'object' && v !== null && (v as { __kind?: string }).__kind === 'label';
}

function isPolylineObject(v: unknown): v is PolylineObject {
  return typeof v === 'object' && v !== null && (v as { __kind?: string }).__kind === 'polyline';
}

function isOpaqueDrawing(v: unknown): v is OpaqueDrawing {
  if (typeof v !== 'object' || v === null) return false;
  const k = (v as OpaqueDrawing).__kind;
  return k === 'label' || k === 'polyline' || k === 'chartPoint';
}

// ---------------------------------------------------------------------------
// Pine Color Palette & Utilities
// ---------------------------------------------------------------------------

export const PINE_COLORS: Record<string, string> = {
  red: '#F23645',
  green: '#089981',
  blue: '#2962FF',
  yellow: '#FDD835',
  orange: '#FF9800',
  purple: '#9C27B0',
  aqua: '#00BCD4',
  teal: '#00897B',
  lime: '#00E676',
  white: '#FFFFFF',
  gray: '#787B86',
  silver: '#B2B5BE',
  black: '#000000',
  fuchsia: '#E040FB',
  maroon: '#880E4F',
  navy: '#311B92',
  olive: '#808000',
};

function parseColorToRgba(colorStr: string): [number, number, number, number] | null {
  const s = colorStr.trim();
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        1,
      ];
    }
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1,
      ];
    }
    if (hex.length === 8) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        parseInt(hex.slice(6, 8), 16) / 255,
      ];
    }
  }
  const rgbaMatch = s.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i
  );
  if (rgbaMatch) {
    return [
      Number(rgbaMatch[1]),
      Number(rgbaMatch[2]),
      Number(rgbaMatch[3]),
      rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    ];
  }
  const lower = s.toLowerCase();
  if (PINE_COLORS[lower]) {
    return parseColorToRgba(PINE_COLORS[lower]);
  }
  return null;
}

export function applyColorTransp(colorVal: unknown, transp: number): string {
  if (typeof colorVal !== 'string' || !colorVal) return 'rgba(41, 98, 255, 1)';
  const parsed = parseColorToRgba(colorVal);
  if (!parsed) return colorVal;
  const [r, g, b] = parsed;
  const clampedTransp = Math.max(0, Math.min(100, Number.isNaN(transp) ? 0 : transp));
  const alpha = Math.round((1 - clampedTransp / 100) * 1000) / 1000;
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

// ---------------------------------------------------------------------------
// Constants & Namespace Enums
// ---------------------------------------------------------------------------

const PLOT_STYLE_MAP: Record<string, PinePlotStyle> = {
  style_line: 'line',
  style_linebr: 'line',
  style_stepline: 'stepline',
  style_stepline_diamond: 'stepline',
  style_histogram: 'histogram',
  style_area: 'area',
  style_areabr: 'area',
  style_circles: 'circles',
  style_cross: 'cross',
  style_columns: 'columns',
};

const HLINE_STYLE_MAP: Record<string, 'solid' | 'dashed' | 'dotted'> = {
  style_solid: 'solid',
  style_dashed: 'dashed',
  style_dotted: 'dotted',
  solid: 'solid',
  dashed: 'dashed',
  dotted: 'dotted',
};

const SHAPE_MAP: Record<string, PineMarker['shape']> = {
  triangleup: 'arrowUp',
  triangledown: 'arrowDown',
  labelup: 'arrowUp',
  labeldown: 'arrowDown',
  arrowup: 'arrowUp',
  arrowdown: 'arrowDown',
  circle: 'circle',
  xcross: 'square',
  cross: 'square',
  diamond: 'circle',
  square: 'square',
  flag: 'square',
};

const LOCATION_MAP: Record<string, PineMarker['position']> = {
  abovebar: 'aboveBar',
  belowbar: 'belowBar',
  top: 'aboveBar',
  bottom: 'belowBar',
  absolute: 'inBar',
};

const SIZE_MAP: Record<string, number> = {
  auto: 1,
  tiny: 1,
  small: 1,
  normal: 2,
  large: 2,
  huge: 3,
};

const BUILTIN_SOURCES = new Set([
  'open',
  'high',
  'low',
  'close',
  'volume',
  'hl2',
  'hlc3',
  'ohlc4',
  'hlcc4',
]);

// ---------------------------------------------------------------------------
// AST Helper: Dotted Callee Name (cached per AST node) & Static Namespaces
// ---------------------------------------------------------------------------

const STATIC_NAMESPACES = new Set([
  'input',
  'ta',
  'math',
  'color',
  'array',
  'box',
  'line',
  'label',
  'polyline',
  'chart',
  'request',
  'timeframe',
  'str',
  'strategy',
  'table',
  'plot',
  'hline',
]);

const calleePathCache = new WeakMap<Expr, string | null>();

function getCalleePath(expr: Expr): string | null {
  const cached = calleePathCache.get(expr);
  if (cached !== undefined) return cached;

  let result: string | null = null;
  if (expr.kind === 'Identifier') {
    result = expr.name;
  } else if (expr.kind === 'NaLiteral') {
    result = 'na';
  } else if (expr.kind === 'MemberExpr') {
    const parent = getCalleePath(expr.object);
    if (parent) result = `${parent}.${expr.property}`;
  }
  calleePathCache.set(expr, result);
  return result;
}

// ---------------------------------------------------------------------------
// Bounded LRU AST Parse Cache
// ---------------------------------------------------------------------------

interface CachedParseEntry {
  program: Program;
  parseErrors: string[];
  metadata: PineMetadata;
  inputNodeToId: Map<number, PineInputDef>;
}

const MAX_PARSE_CACHE_SIZE = 64;
const parseCache = new Map<string, CachedParseEntry>();

function getOrParseProgram(sourceCode: string): CachedParseEntry {
  const existing = parseCache.get(sourceCode);
  if (existing) {
    // Refresh LRU order
    parseCache.delete(sourceCode);
    parseCache.set(sourceCode, existing);
    return existing;
  }

  const { program, errors: parseErrors } = parsePineScript(sourceCode);
  const { metadata, inputNodeToId } = extractMetadataFromProgram(program);
  const entry: CachedParseEntry = {
    program,
    parseErrors,
    metadata,
    inputNodeToId,
  };

  if (parseCache.size >= MAX_PARSE_CACHE_SIZE) {
    const oldestKey = parseCache.keys().next().value;
    if (oldestKey !== undefined) {
      parseCache.delete(oldestKey);
    }
  }
  parseCache.set(sourceCode, entry);
  return entry;
}

// ---------------------------------------------------------------------------
// Constant Evaluator (for metadata & input extraction)
// ---------------------------------------------------------------------------

function evalStaticExpr(
  expr: Expr,
  staticEnv?: Map<string, PineValue>
): PineValue {
  switch (expr.kind) {
    case 'NumberLiteral':
      return expr.value;
    case 'StringLiteral':
      return expr.value;
    case 'ColorLiteral':
      return expr.value;
    case 'BoolLiteral':
      return expr.value;
    case 'NaLiteral':
      return NaN;
    case 'Identifier':
      if (staticEnv && staticEnv.has(expr.name)) return staticEnv.get(expr.name)!;
      if (BUILTIN_SOURCES.has(expr.name)) return expr.name;
      if (PINE_COLORS[expr.name]) return PINE_COLORS[expr.name];
      return expr.name;
    case 'UnaryExpr': {
      const v = evalStaticExpr(expr.operand, staticEnv);
      if (expr.op === '-') return -toNum(v);
      if (expr.op === '+') return +toNum(v);
      if (expr.op === 'not') return !toBool(v);
      return NaN;
    }
    case 'BinaryExpr': {
      const l = evalStaticExpr(expr.left, staticEnv);
      const r = evalStaticExpr(expr.right, staticEnv);
      if (expr.op === '+') {
        if (typeof l === 'string' || typeof r === 'string') {
          return String(l ?? '') + String(r ?? '');
        }
        return toNum(l) + toNum(r);
      }
      if (expr.op === '-') return toNum(l) - toNum(r);
      if (expr.op === '*') return toNum(l) * toNum(r);
      if (expr.op === '/') return toNum(l) / toNum(r);
      return NaN;
    }
    case 'MemberExpr': {
      const path = getCalleePath(expr);
      if (!path) return null;
      if (path.startsWith('color.')) {
        const c = path.slice(6);
        if (PINE_COLORS[c]) return PINE_COLORS[c];
      }
      if (path.startsWith('input.')) {
        return path.slice(6);
      }
      return path;
    }
    case 'TupleExpr':
      return expr.elements.map((e) => evalStaticExpr(e, staticEnv));
    case 'CallExpr': {
      const path = getCalleePath(expr.callee);
      if (path === 'color.new' && expr.args.length >= 2) {
        const base = evalStaticExpr(expr.args[0].value, staticEnv);
        const transp = toNum(evalStaticExpr(expr.args[1].value, staticEnv));
        return applyColorTransp(base, transp);
      }
      if (path === 'color.rgb' && expr.args.length >= 3) {
        const r = toNum(evalStaticExpr(expr.args[0].value, staticEnv));
        const g = toNum(evalStaticExpr(expr.args[1].value, staticEnv));
        const b = toNum(evalStaticExpr(expr.args[2].value, staticEnv));
        const t = expr.args[3] ? toNum(evalStaticExpr(expr.args[3].value, staticEnv)) : 0;
        const alpha = Math.round((1 - Math.max(0, Math.min(100, t)) / 100) * 1000) / 1000;
        return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
      }
      return null;
    }
    default:
      return null;
  }
}

function getArgByNameOrPos(
  args: CallArg[],
  name: string,
  pos: number,
  evalFn: (e: Expr) => PineValue
): PineValue | undefined {
  const len = args.length;
  if (len === 0) return undefined;
  // Fast path: positional arg at `pos` when unnamed and no matching named arg
  if (name) {
    for (let i = 0; i < len; i++) {
      if (args[i].name === name) return evalFn(args[i].value);
    }
  }
  if (pos < 0) return undefined;
  if (pos < len && !args[pos].name) {
    // Check if all preceding args are also unnamed (common case)
    let allUnnamed = true;
    for (let i = 0; i < pos; i++) {
      if (args[i].name) {
        allUnnamed = false;
        break;
      }
    }
    if (allUnnamed) return evalFn(args[pos].value);
  }
  let p = 0;
  for (let i = 0; i < len; i++) {
    if (args[i].name) continue;
    if (p === pos) return evalFn(args[i].value);
    p++;
  }
  return undefined;
}

function extractInputDef(
  callPath: string,
  args: CallArg[],
  varName: string | null,
  inputIndex: number,
  staticEnv?: Map<string, PineValue>
): PineInputDef {
  const evalStatic = (e: Expr) => evalStaticExpr(e, staticEnv);
  const id = varName ?? `input_${inputIndex}`;
  const rawDefval = getArgByNameOrPos(args, 'defval', 0, evalStatic);
  const rawTitle = getArgByNameOrPos(args, 'title', 1, evalStatic);
  const rawMin = getArgByNameOrPos(args, 'minval', -1, evalStatic);
  const rawMax = getArgByNameOrPos(args, 'maxval', -1, evalStatic);
  const rawStep = getArgByNameOrPos(args, 'step', -1, evalStatic);
  const rawOptions = getArgByNameOrPos(args, 'options', -1, evalStatic);
  const rawGroup = getArgByNameOrPos(args, 'group', -1, evalStatic);
  const rawTooltip = getArgByNameOrPos(args, 'tooltip', -1, evalStatic);
  const rawV4Type = getArgByNameOrPos(args, 'type', -1, evalStatic);

  let type: PineInputType = 'float';
  if (callPath === 'input.int') type = 'int';
  else if (callPath === 'input.float') type = 'float';
  else if (callPath === 'input.bool') type = 'bool';
  else if (callPath === 'input.string') type = 'string';
  else if (callPath === 'input.color') type = 'color';
  else if (callPath === 'input.source') type = 'source';
  else {
    // Generic `input(...)` (v4 or v5 shorthand)
    if (rawV4Type === 'integer' || rawV4Type === 'int') type = 'int';
    else if (rawV4Type === 'float') type = 'float';
    else if (rawV4Type === 'bool') type = 'bool';
    else if (rawV4Type === 'string') type = 'string';
    else if (rawV4Type === 'color') type = 'color';
    else if (rawV4Type === 'source') type = 'source';
    else if (typeof rawDefval === 'boolean') type = 'bool';
    else if (typeof rawDefval === 'string') {
      if (BUILTIN_SOURCES.has(rawDefval)) type = 'source';
      else if (rawDefval.startsWith('#') || rawDefval.startsWith('rgb')) type = 'color';
      else type = 'string';
    } else if (typeof rawDefval === 'number') {
      type = Number.isInteger(rawDefval) ? 'int' : 'float';
    }
  }

  let defval: string | number | boolean = 0;
  if (type === 'bool') {
    defval = toBool(rawDefval);
  } else if (type === 'source') {
    defval =
      typeof rawDefval === 'string' && BUILTIN_SOURCES.has(rawDefval)
        ? rawDefval
        : 'close';
  } else if (type === 'color') {
    defval = typeof rawDefval === 'string' ? rawDefval : '#2962FF';
  } else if (type === 'string') {
    defval = rawDefval !== undefined && rawDefval !== null ? String(rawDefval) : '';
  } else if (type === 'int') {
    const n = toNum(rawDefval);
    defval = Number.isNaN(n) ? 14 : Math.round(n);
  } else {
    const n = toNum(rawDefval);
    defval = Number.isNaN(n) ? 1.0 : n;
  }

  const fallbackLabel = varName
    ? varName
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
    : `Input ${inputIndex + 1}`;
  const title =
    typeof rawTitle === 'string' && rawTitle.length > 0
      ? rawTitle
      : fallbackLabel;

  const def: PineInputDef = {
    id,
    title,
    type,
    defval,
  };

  if (typeof rawMin === 'number' && !Number.isNaN(rawMin)) def.minval = rawMin;
  if (typeof rawMax === 'number' && !Number.isNaN(rawMax)) def.maxval = rawMax;
  if (typeof rawStep === 'number' && !Number.isNaN(rawStep)) def.step = rawStep;
  if (Array.isArray(rawOptions)) {
    def.options = rawOptions.map((o) => String(o));
  }
  if (typeof rawGroup === 'string') def.group = rawGroup;
  if (typeof rawTooltip === 'string') def.tooltip = rawTooltip;

  return def;
}

const INPUT_CALLEES = new Set([
  'input',
  'input.int',
  'input.float',
  'input.bool',
  'input.string',
  'input.color',
  'input.source',
]);

function extractMetadataFromProgram(program: Program): {
  metadata: PineMetadata;
  inputNodeToId: Map<number, PineInputDef>;
} {
  let title = 'Custom Indicator';
  let shortTitle = 'Custom';
  let overlay = false;
  const inputs: PineInputDef[] = [];
  const inputNodeToId = new Map<number, PineInputDef>();
  const staticEnv = new Map<string, PineValue>();
  const evalStatic = (e: Expr) => evalStaticExpr(e, staticEnv);

  function visitExpr(expr: Expr, assignedVarName: string | null): void {
    if (expr.kind === 'CallExpr') {
      const path = getCalleePath(expr.callee);
      if (path === 'indicator' || path === 'study' || path === 'strategy') {
        const t = getArgByNameOrPos(expr.args, 'title', 0, evalStatic);
        const st = getArgByNameOrPos(expr.args, 'shorttitle', 1, evalStatic);
        const ov = getArgByNameOrPos(expr.args, 'overlay', 2, evalStatic);
        if (typeof t === 'string' && t.length > 0) {
          title = t;
          shortTitle = t;
        }
        if (typeof st === 'string' && st.length > 0) {
          shortTitle = st;
        }
        if (ov !== undefined) {
          overlay = toBool(ov);
        }
      } else if (path && INPUT_CALLEES.has(path)) {
        const def = extractInputDef(
          path,
          expr.args,
          assignedVarName,
          inputs.length,
          staticEnv
        );
        inputs.push(def);
        inputNodeToId.set(expr.id, def);
      }
      for (const arg of expr.args) {
        visitExpr(arg.value, null);
      }
    } else if (expr.kind === 'BinaryExpr') {
      visitExpr(expr.left, assignedVarName);
      visitExpr(expr.right, assignedVarName);
    } else if (expr.kind === 'UnaryExpr') {
      visitExpr(expr.operand, assignedVarName);
    } else if (expr.kind === 'TernaryExpr') {
      visitExpr(expr.condition, null);
      visitExpr(expr.consequent, assignedVarName);
      visitExpr(expr.alternate, assignedVarName);
    }
  }

  for (const stmt of program.body) {
    if (stmt.kind === 'VarDecl') {
      if (stmt.init.kind === 'StringLiteral') {
        staticEnv.set(stmt.name, stmt.init.value);
      }
      visitExpr(stmt.init, stmt.name);
    } else if (stmt.kind === 'ExprStmt') {
      visitExpr(stmt.expr, null);
    }
  }

  return {
    metadata: {
      title,
      shortTitle,
      overlay,
      version: program.version,
      inputs,
    },
    inputNodeToId,
  };
}

/**
 * Parse Pine Script metadata (`//@version`, `indicator`/`study`, and `input.*` declarations).
 */
export function parsePineMetadata(sourceCode: string): {
  metadata: PineMetadata;
  errors: string[];
} {
  try {
    const { metadata, parseErrors } = getOrParseProgram(sourceCode);
    return { metadata, errors: parseErrors };
  } catch (err) {
    return {
      metadata: {
        title: 'Invalid Script',
        shortTitle: 'Error',
        overlay: false,
        version: 5,
        inputs: [],
      },
      errors: [err instanceof Error ? err.message : 'Failed to parse script'],
    };
  }
}

// ---------------------------------------------------------------------------
// Bar-by-Bar Pine Script Interpreter
// ---------------------------------------------------------------------------

interface ControlSignal {
  type: 'break' | 'continue';
}

function isControlSignal(v: unknown): v is ControlSignal {
  return (
    typeof v === 'object' &&
    v !== null &&
    ((v as ControlSignal).type === 'break' ||
      (v as ControlSignal).type === 'continue')
  );
}

interface ScopeFrame {
  callPrefix: string;
  locals: Map<string, PineValue>;
  parent: ScopeFrame | null;
}

const MAX_LOOP_ITERS = 5000;
const MAX_CALL_DEPTH = 32;

class PineRuntime {
  private program: Program;
  private candles: OHLCVCandle[];
  private ta: TAEngine;
  private inputNodeToId: Map<number, PineInputDef>;
  private inputOverrides: Record<string, string | number | boolean>;

  private barIndex = 0;
  private globalVars = new Map<string, PineValue>();
  private globalHistory = new Map<string, PineValue[]>();
  private persistentVars = new Set<string>();
  /** Persistent `var` variables inside user-defined functions, keyed by `${callPrefix}:var:${name}` */
  private persistentLocalVars = new Map<string, PineValue>();
  private exprHistory = new Map<string, PineValue[]>();
  private functions = new Map<
    string,
    Extract<Stmt, { kind: 'FuncDecl' }>
  >();
  private typeDefs = new Map<
    string,
    Extract<Stmt, { kind: 'TypeDecl' }>
  >();

  // Outputs
  private plotsMap = new Map<string, PinePlotSeries>();
  private plotOrder: string[] = [];
  private markers: PineMarker[] = [];
  private hlinesMap = new Map<string, PineHLine>();
  private hlineCallCounts = new Map<string, number>();
  private fillsMap = new Map<string, PineFill>();
  private bgColors: PineBgColor[] = [];
  private createdBoxes: BoxObject[] = [];
  private createdLines: LineObject[] = [];
  private createdLabels: LabelObject[] = [];
  private createdPolylines: PolylineObject[] = [];
  private nextBoxId = 1;
  private nextLineId = 1;
  public errors: string[] = [];
  public warnings: string[] = [];
  private warnedSet = new Set<string>();
  private callDepth = 0;

  constructor(
    program: Program,
    candles: OHLCVCandle[],
    inputNodeToId: Map<number, PineInputDef>,
    inputOverrides: Record<string, string | number | boolean> = {}
  ) {
    this.program = program;
    this.candles = candles;
    this.ta = new TAEngine(candles);
    this.inputNodeToId = inputNodeToId;
    this.inputOverrides = inputOverrides;
  }

  private warnOnce(msg: string): void {
    if (!this.warnedSet.has(msg)) {
      this.warnedSet.add(msg);
      this.warnings.push(msg);
    }
  }

  private getBuiltinSeries(name: string, offset = 0): number | null {
    const idx = this.barIndex - offset;
    if (idx < 0 || idx >= this.candles.length) return NaN;
    const c = this.candles[idx];
    switch (name) {
      case 'open':
        return c.open;
      case 'high':
        return c.high;
      case 'low':
        return c.low;
      case 'close':
        return c.close;
      case 'volume':
        return c.volume;
      case 'hl2':
        return (c.high + c.low) / 2;
      case 'hlc3':
        return (c.high + c.low + c.close) / 3;
      case 'ohlc4':
        return (c.open + c.high + c.low + c.close) / 4;
      case 'hlcc4':
        return (c.high + c.low + c.close + c.close) / 4;
      case 'time':
        return c.time;
      case 'bar_index':
        return idx;
      case 'last_bar_index':
        return Math.max(0, this.candles.length - 1);
      default:
        return null;
    }
  }

  private setGlobalVar(name: string, val: PineValue): void {
    this.globalVars.set(name, val);
    let hist = this.globalHistory.get(name);
    if (!hist) {
      hist = [];
      this.globalHistory.set(name, hist);
    }
    hist[this.barIndex] = val;
  }

  private setVar(name: string, val: PineValue, scope: ScopeFrame): void {
    if (scope.parent === null) {
      this.setGlobalVar(name, val);
    } else {
      scope.locals.set(name, val);
      const histKey = `${scope.callPrefix}:loc:${name}`;
      let hist = this.exprHistory.get(histKey);
      if (!hist) {
        hist = [];
        this.exprHistory.set(histKey, hist);
      }
      hist[this.barIndex] = val;
    }
  }

  private reassignVar(name: string, val: PineValue, scope: ScopeFrame): void {
    // Walk up scopes to find where `name` is defined
    let cur: ScopeFrame | null = scope;
    while (cur !== null) {
      if (cur.parent === null) {
        this.setGlobalVar(name, val);
        return;
      }
      if (cur.locals.has(name)) {
        this.setVar(name, val, cur);
        const persistKey = `${cur.callPrefix}:var:${name}`;
        if (this.persistentLocalVars.has(persistKey)) {
          this.persistentLocalVars.set(persistKey, val);
        }
        return;
      }
      cur = cur.parent;
    }
    this.setGlobalVar(name, val);
  }

  private getVar(name: string, scope: ScopeFrame, offset = 0): PineValue {
    // 1. Check local scopes first
    let cur: ScopeFrame | null = scope;
    while (cur !== null && cur.parent !== null) {
      if (cur.locals.has(name)) {
        if (offset === 0) return cur.locals.get(name) ?? NaN;
        const histKey = `${cur.callPrefix}:loc:${name}`;
        const hist = this.exprHistory.get(histKey);
        const idx = this.barIndex - offset;
        return hist && idx >= 0 ? (hist[idx] ?? NaN) : NaN;
      }
      cur = cur.parent;
    }

    // 2. Check global user variables
    if (this.globalHistory.has(name)) {
      if (offset === 0) return this.globalVars.get(name) ?? NaN;
      const hist = this.globalHistory.get(name)!;
      const idx = this.barIndex - offset;
      return idx >= 0 ? (hist[idx] ?? NaN) : NaN;
    }

    // 3. Built-in OHLCV series
    const builtin = this.getBuiltinSeries(name, offset);
    if (builtin !== null) return builtin;

    // 4. Special built-in constants
    if (name === 'tr') return this.ta.tr(false);
    if (name === 'na') return NaN;
    if (PINE_COLORS[name]) return PINE_COLORS[name];

    return NaN;
  }

  public run(): {
    plots: PinePlotSeries[];
    markers: PineMarker[];
    hlines: PineHLine[];
    fills: PineFill[];
    bgColors: PineBgColor[];
    boxes: PineBox[];
    lines: PineLine[];
    labels: PineLabel[];
    polylines: PinePolyline[];
  } {
    // Register top-level functions and user-defined types first
    for (const stmt of this.program.body) {
      if (stmt.kind === 'FuncDecl') {
        this.functions.set(stmt.name, stmt);
      } else if (stmt.kind === 'TypeDecl') {
        this.typeDefs.set(stmt.name, stmt);
      }
    }

    const rootScope: ScopeFrame = {
      callPrefix: 'root',
      locals: this.globalVars,
      parent: null,
    };

    for (let i = 0; i < this.candles.length; i++) {
      this.barIndex = i;
      this.ta.setBarIndex(i);
      this.hlineCallCounts.clear();

      // Carry forward persistent `var` variables from previous bar
      if (i > 0) {
        for (const vName of this.persistentVars) {
          const hist = this.globalHistory.get(vName);
          if (hist && hist[i - 1] !== undefined) {
            hist[i] = hist[i - 1];
            this.globalVars.set(vName, hist[i - 1]);
          }
        }
      }

      try {
        this.execBlock(this.program.body, rootScope);
      } catch (err) {
        this.errors.push(
          err instanceof Error
            ? err.message
            : `Runtime error at bar ${i}`
        );
        break;
      }
    }

    const plots = this.plotOrder
      .map((id) => this.plotsMap.get(id)!)
      .filter(Boolean);

    const boxes: PineBox[] = [];
    for (const b of this.createdBoxes) {
      if (
        !b.deleted &&
        Number.isFinite(b.left) &&
        Number.isFinite(b.top) &&
        Number.isFinite(b.right) &&
        Number.isFinite(b.bottom)
      ) {
        boxes.push({
          id: b.id,
          left: b.left,
          top: b.top,
          right: b.right,
          bottom: b.bottom,
          xloc: b.xloc,
          extend: b.extend,
          bgcolor: b.bgcolor,
          borderColor: b.borderColor,
          borderWidth: b.borderWidth,
          borderStyle: b.borderStyle,
          text: b.text,
          textColor: b.textColor,
        });
      }
    }

    const lines: PineLine[] = [];
    for (const l of this.createdLines) {
      if (
        !l.deleted &&
        Number.isFinite(l.x1) &&
        Number.isFinite(l.y1) &&
        Number.isFinite(l.x2) &&
        Number.isFinite(l.y2)
      ) {
        lines.push({
          id: l.id,
          x1: l.x1,
          y1: l.y1,
          x2: l.x2,
          y2: l.y2,
          xloc: l.xloc,
          extend: l.extend,
          color: l.color,
          style: l.style,
          width: l.width,
        });
      }
    }

    const labels: PineLabel[] = [];
    for (const lb of this.createdLabels) {
      if (!lb.deleted && Number.isFinite(lb.x) && Number.isFinite(lb.y) && lb.text) {
        labels.push({
          id: lb.id,
          x: lb.x,
          y: lb.y,
          xloc: lb.xloc,
          text: lb.text,
          color: lb.color,
          textColor: lb.textColor,
          style: lb.style,
          size: lb.size,
        });
      }
    }

    const polylines: PinePolyline[] = [];
    for (const pl of this.createdPolylines) {
      if (!pl.deleted && pl.points.length >= 2) {
        polylines.push({
          id: pl.id,
          points: pl.points,
          xloc: pl.xloc,
          lineColor: pl.lineColor,
          fillColor: pl.fillColor,
          lineWidth: pl.lineWidth,
          lineStyle: pl.lineStyle,
          closed: pl.closed,
        });
      }
    }

    return {
      plots,
      markers: this.markers,
      hlines: Array.from(this.hlinesMap.values()),
      fills: Array.from(this.fillsMap.values()),
      bgColors: this.bgColors,
      boxes,
      lines,
      labels,
      polylines,
    };
  }

  private execBlock(stmts: Stmt[], scope: ScopeFrame): PineValue | ControlSignal {
    let lastVal: PineValue = NaN;
    for (const stmt of stmts) {
      const res = this.execStmt(stmt, scope);
      if (isControlSignal(res)) return res;
      lastVal = res;
    }
    return lastVal;
  }

  private execStmt(stmt: Stmt, scope: ScopeFrame): PineValue | ControlSignal {
    switch (stmt.kind) {
      case 'FuncDecl':
        this.functions.set(stmt.name, stmt);
        return NaN;

      case 'TypeDecl':
        this.typeDefs.set(stmt.name, stmt);
        return NaN;

      case 'VarDecl': {
        if (stmt.isVar) {
          if (scope.parent === null) {
            if (!this.persistentVars.has(stmt.name)) {
              this.persistentVars.add(stmt.name);
              const val = this.evalExpr(stmt.init, scope);
              this.setGlobalVar(stmt.name, val);
              return val;
            }
            // Already initialized on an earlier bar — keep carried-over value
            return this.globalVars.get(stmt.name) ?? NaN;
          } else {
            // Per-call-site persistent `var` inside a user-defined function
            const persistKey = `${scope.callPrefix}:var:${stmt.name}`;
            if (!this.persistentLocalVars.has(persistKey)) {
              const val = this.evalExpr(stmt.init, scope);
              this.persistentLocalVars.set(persistKey, val);
              this.setVar(stmt.name, val, scope);
              return val;
            }
            const existing = this.persistentLocalVars.get(persistKey) ?? NaN;
            this.setVar(stmt.name, existing, scope);
            return existing;
          }
        }
        const val = this.evalExpr(stmt.init, scope);
        this.setVar(stmt.name, val, scope);
        return val;
      }

      case 'TupleDecl': {
        const val = this.evalExpr(stmt.init, scope);
        const arr = Array.isArray(val) ? val : [val];
        for (let i = 0; i < stmt.names.length; i++) {
          const name = stmt.names[i];
          if (name === '_') continue;
          this.setVar(name, arr[i] !== undefined ? arr[i] : NaN, scope);
        }
        return val;
      }

      case 'Reassign': {
        const val = this.evalExpr(stmt.value, scope);
        if (stmt.target && stmt.target.kind === 'MemberExpr') {
          const obj = this.evalExpr(stmt.target.object, scope);
          if (isUdtInstance(obj)) {
            obj.fields.set(stmt.target.property, val);
          }
          return val;
        }
        this.reassignVar(stmt.name, val, scope);
        return val;
      }

      case 'IfStmt': {
        for (const br of stmt.branches) {
          if (toBool(this.evalExpr(br.condition, scope))) {
            return this.execBlock(br.body, scope);
          }
        }
        if (stmt.elseBody) {
          return this.execBlock(stmt.elseBody, scope);
        }
        return NaN;
      }

      case 'ForStmt': {
        const start = Math.trunc(toNum(this.evalExpr(stmt.start, scope)));
        const end = Math.trunc(toNum(this.evalExpr(stmt.end, scope)));
        const defaultStep = start <= end ? 1 : -1;
        const step = stmt.step
          ? Math.trunc(toNum(this.evalExpr(stmt.step, scope)))
          : defaultStep;
        if (Number.isNaN(start) || Number.isNaN(end) || step === 0 || Number.isNaN(step)) {
          return NaN;
        }
        let lastVal: PineValue = NaN;
        let iters = 0;
        for (
          let v = start;
          step > 0 ? v <= end : v >= end;
          v += step
        ) {
          if (++iters > MAX_LOOP_ITERS) {
            this.warnOnce(`Line ${stmt.line}: Loop exceeded ${MAX_LOOP_ITERS} iterations and was stopped`);
            break;
          }
          this.setVar(stmt.varName, v, scope);
          const res = this.execBlock(stmt.body, scope);
          if (isControlSignal(res)) {
            if (res.type === 'break') break;
            continue;
          }
          lastVal = res;
        }
        return lastVal;
      }

      case 'ForInStmt': {
        const iterVal = this.evalExpr(stmt.iterable, scope);
        if (!isPineArray(iterVal)) return NaN;
        // Iterate over a shallow copy so array.remove() inside the loop is safe
        const snapshot = [...iterVal.items];
        let lastVal: PineValue = NaN;
        let iters = 0;
        for (let idx = 0; idx < snapshot.length; idx++) {
          if (++iters > MAX_LOOP_ITERS) {
            this.warnOnce(`Line ${stmt.line}: Loop exceeded ${MAX_LOOP_ITERS} iterations and was stopped`);
            break;
          }
          if (stmt.indexVar) {
            this.setVar(stmt.indexVar, idx, scope);
          }
          this.setVar(stmt.valueVar, snapshot[idx], scope);
          const res = this.execBlock(stmt.body, scope);
          if (isControlSignal(res)) {
            if (res.type === 'break') break;
            continue;
          }
          lastVal = res;
        }
        return lastVal;
      }

      case 'SwitchStmt':
        return this.execSwitch(stmt.discriminant, stmt.cases, scope);

      case 'WhileStmt': {
        let lastVal: PineValue = NaN;
        let iters = 0;
        while (toBool(this.evalExpr(stmt.condition, scope))) {
          if (++iters > MAX_LOOP_ITERS) {
            this.warnOnce(`Line ${stmt.line}: While loop exceeded ${MAX_LOOP_ITERS} iterations and was stopped`);
            break;
          }
          const res = this.execBlock(stmt.body, scope);
          if (isControlSignal(res)) {
            if (res.type === 'break') break;
            continue;
          }
          lastVal = res;
        }
        return lastVal;
      }

      case 'BreakStmt':
        return { type: 'break' };

      case 'ContinueStmt':
        return { type: 'continue' };

      case 'ExprStmt':
        return this.evalExpr(stmt.expr, scope);
    }
  }

  private execSwitch(
    discriminant: Expr | undefined,
    cases: SwitchCase[],
    scope: ScopeFrame
  ): PineValue | ControlSignal {
    if (discriminant !== undefined) {
      const discVal = this.evalExpr(discriminant, scope);
      let defaultCase: SwitchCase | undefined;
      for (const c of cases) {
        if (!c.condition) {
          defaultCase = c;
          continue;
        }
        const condVal = this.evalExpr(c.condition, scope);
        if (!isNa(discVal) && !isNa(condVal) && discVal === condVal) {
          return this.execBlock(c.body, scope);
        }
      }
      if (defaultCase) {
        return this.execBlock(defaultCase.body, scope);
      }
      return NaN;
    }

    // Bare switch (if / else-if chain)
    let defaultCase: SwitchCase | undefined;
    for (const c of cases) {
      if (!c.condition) {
        defaultCase = c;
        continue;
      }
      if (toBool(this.evalExpr(c.condition, scope))) {
        return this.execBlock(c.body, scope);
      }
    }
    if (defaultCase) {
      return this.execBlock(defaultCase.body, scope);
    }
    return NaN;
  }

  private evalExpr(expr: Expr, scope: ScopeFrame): PineValue {
    switch (expr.kind) {
      case 'NumberLiteral':
        return expr.value;
      case 'StringLiteral':
        return expr.value;
      case 'ColorLiteral':
        return expr.value;
      case 'BoolLiteral':
        return expr.value;
      case 'NaLiteral':
        return NaN;

      case 'Identifier':
        return this.getVar(expr.name, scope, 0);

      case 'TupleExpr':
        return expr.elements.map((e) => this.evalExpr(e, scope));

      case 'UnaryExpr': {
        const v = this.evalExpr(expr.operand, scope);
        if (expr.op === '-') return isNa(v) ? NaN : -toNum(v);
        if (expr.op === '+') return isNa(v) ? NaN : +toNum(v);
        if (expr.op === 'not') return !toBool(v);
        return NaN;
      }

      case 'BinaryExpr': {
        if (expr.op === 'and') {
          const l = this.evalExpr(expr.left, scope);
          if (!toBool(l)) return false;
          return toBool(this.evalExpr(expr.right, scope));
        }
        if (expr.op === 'or') {
          const l = this.evalExpr(expr.left, scope);
          if (toBool(l)) return true;
          return toBool(this.evalExpr(expr.right, scope));
        }

        const l = this.evalExpr(expr.left, scope);
        const r = this.evalExpr(expr.right, scope);

        if (expr.op === '+') {
          if (typeof l === 'string' || typeof r === 'string') {
            return String(l ?? '') + String(r ?? '');
          }
          return isNa(l) || isNa(r) ? NaN : toNum(l) + toNum(r);
        }
        if (expr.op === '-') return isNa(l) || isNa(r) ? NaN : toNum(l) - toNum(r);
        if (expr.op === '*') return isNa(l) || isNa(r) ? NaN : toNum(l) * toNum(r);
        if (expr.op === '/') {
          if (isNa(l) || isNa(r)) return NaN;
          const rn = toNum(r);
          return rn === 0 ? NaN : toNum(l) / rn;
        }
        if (expr.op === '%') {
          if (isNa(l) || isNa(r)) return NaN;
          const rn = toNum(r);
          return rn === 0 ? NaN : toNum(l) % rn;
        }
        if (expr.op === '==') {
          if (isNa(l) || isNa(r)) return false;
          return l === r;
        }
        if (expr.op === '!=') {
          if (isNa(l) || isNa(r)) return true;
          return l !== r;
        }
        if (expr.op === '<') return isNa(l) || isNa(r) ? false : toNum(l) < toNum(r);
        if (expr.op === '<=') return isNa(l) || isNa(r) ? false : toNum(l) <= toNum(r);
        if (expr.op === '>') return isNa(l) || isNa(r) ? false : toNum(l) > toNum(r);
        if (expr.op === '>=') return isNa(l) || isNa(r) ? false : toNum(l) >= toNum(r);
        return NaN;
      }

      case 'TernaryExpr': {
        const cond = this.evalExpr(expr.condition, scope);
        return toBool(cond)
          ? this.evalExpr(expr.consequent, scope)
          : this.evalExpr(expr.alternate, scope);
      }

      case 'IfExpr': {
        for (const br of expr.branches) {
          if (toBool(this.evalExpr(br.condition, scope))) {
            const r = this.execBlock(br.body, scope);
            return isControlSignal(r) ? NaN : r;
          }
        }
        if (expr.elseBody) {
          const r = this.execBlock(expr.elseBody, scope);
          return isControlSignal(r) ? NaN : r;
        }
        return NaN;
      }

      case 'ForExpr': {
        const res = this.execStmt(
          {
            kind: 'ForStmt',
            id: expr.id,
            line: expr.line,
            varName: expr.varName,
            start: expr.start,
            end: expr.end,
            step: expr.step,
            body: expr.body,
          },
          scope
        );
        return isControlSignal(res) ? NaN : res;
      }

      case 'SwitchExpr': {
        const res = this.execSwitch(expr.discriminant, expr.cases, scope);
        return isControlSignal(res) ? NaN : res;
      }

      case 'SubscriptExpr': {
        const offset = Math.trunc(toNum(this.evalExpr(expr.index, scope)));
        if (Number.isNaN(offset) || offset < 0) return NaN;

        if (expr.object.kind === 'Identifier') {
          return this.getVar(expr.object.name, scope, offset);
        }

        // Historical UDT field lookup: e.g. `bar.high[offset]` even inside `barstate.islast`
        if (
          expr.object.kind === 'MemberExpr' &&
          expr.object.object.kind === 'Identifier'
        ) {
          const histObj = this.getVar(expr.object.object.name, scope, offset);
          if (isUdtInstance(histObj)) {
            return histObj.fields.get(expr.object.property) ?? NaN;
          }
        }

        // General expression subscript: evaluate & record current value, then read offset
        const curVal = this.evalExpr(expr.object, scope);
        const key = `${scope.callPrefix}:sub:${expr.id}`;
        let hist = this.exprHistory.get(key);
        if (!hist) {
          hist = [];
          this.exprHistory.set(key, hist);
        }
        hist[this.barIndex] = curVal;
        const targetIdx = this.barIndex - offset;
        return targetIdx >= 0 ? (hist[targetIdx] ?? NaN) : NaN;
      }

      case 'MemberExpr':
        return this.evalMember(expr, scope);

      case 'CallExpr':
        return this.evalCall(expr, scope);
    }
  }

  private getBarSeconds(): number {
    if (this.candles.length >= 2) {
      const diff = this.candles[1].time - this.candles[0].time;
      if (diff > 0) return diff;
    }
    return 900; // default 15m
  }

  private evalMember(
    expr: Extract<Expr, { kind: 'MemberExpr' }>,
    scope: ScopeFrame
  ): PineValue {
    const path = getCalleePath(expr);

    // 1. Static namespaces (checked before variable lookup so `display.all` works even if `display` is a var)
    if (path) {
      if (path.startsWith('color.')) {
        const c = path.slice(6);
        return PINE_COLORS[c] ?? '#2962FF';
      }
      if (path.startsWith('plot.')) {
        return path.slice(5);
      }
      if (path.startsWith('shape.')) {
        return path.slice(6);
      }
      if (path.startsWith('location.')) {
        return path.slice(9);
      }
      if (path.startsWith('size.')) {
        return path.slice(5);
      }
      if (path.startsWith('hline.')) {
        return path.slice(6);
      }
      if (path.startsWith('xloc.')) {
        return path.slice(5);
      }
      if (path.startsWith('yloc.')) {
        return path.slice(5);
      }
      if (path.startsWith('text.')) {
        return path.slice(5);
      }
      if (path.startsWith('label.style_')) {
        return path.slice(6);
      }
      if (path.startsWith('extend.')) {
        return path.slice(7);
      }
      if (path.startsWith('label.style_')) {
        const s = path.slice(12);
        if (s === 'label_up' || s === 'triangleup' || s === 'arrowup') return 'label_up';
        if (s === 'label_down' || s === 'triangledown' || s === 'arrowdown') return 'label_down';
        if (s === 'label_left') return 'label_left';
        if (s === 'label_right') return 'label_right';
        if (s === 'none') return 'none';
        return 'label_center';
      }
      if (path.startsWith('line.style_')) {
        const st = path.slice(11);
        if (st === 'dashed' || st === 'dotted' || st === 'solid') return st;
        return 'solid';
      }
      if (path.startsWith('display.')) {
        const d = path.slice(8);
        if (d === 'none') return 0;
        if (d === 'pane') return 1;
        if (d === 'data_window') return 2;
        if (d === 'status_line') return 4;
        if (d === 'price_scale') return 8;
        if (d === 'all') return 15;
        return 15;
      }
      if (path === 'ta.tr') {
        return this.ta.tr(false);
      }
      if (path === 'ta.vwap') {
        return this.ta.vwap('builtin:ta.vwap');
      }
      if (path === 'math.pi') return Math.PI;
      if (path === 'math.e') return Math.E;
      if (path === 'barstate.isfirst') return this.barIndex === 0;
      if (path === 'barstate.islast') return this.barIndex === this.candles.length - 1;
      if (path === 'barstate.isconfirmed') return true;
      if (path === 'barstate.ishistory') return true;
      if (path === 'barstate.isrealtime') return false;
      if (path === 'barstate.isnew') return true;
      if (path === 'syminfo.mintick') return 0.00000001;
      if (path === 'syminfo.ticker' || path === 'syminfo.tickerid') return 'MEME';
      if (path === 'timeframe.period') {
        const sec = this.getBarSeconds();
        if (sec >= 86400) return 'D';
        return String(Math.max(1, Math.round(sec / 60)));
      }
      if (path === 'timeframe.isintraday') return this.getBarSeconds() < 86400;
      if (path === 'timeframe.isdaily') return this.getBarSeconds() >= 86400;
      if (path.startsWith('format.')) {
        return path;
      }
    }

    // 2. Dynamic object member access (UDT instances like `bar.high`, `VP.boxes`, `ltfBarData.get(0).volume`)
    const objVal = this.evalExpr(expr.object, scope);
    if (isUdtInstance(objVal)) {
      return objVal.fields.get(expr.property) ?? NaN;
    }

    return path ?? NaN;
  }

  private evalCall(
    expr: Extract<Expr, { kind: 'CallExpr' }>,
    scope: ScopeFrame
  ): PineValue {
    const evalArg = (e: Expr) => this.evalExpr(e, scope);
    const arg = (name: string, pos: number) =>
      getArgByNameOrPos(expr.args, name, pos, evalArg);
    const callKey = `${scope.callPrefix}:${expr.id}`;
    const path = getCalleePath(expr.callee);

    // 0. Check for UDT constructor `TypeName.new(...)`
    if (
      expr.callee.kind === 'MemberExpr' &&
      expr.callee.object.kind === 'Identifier' &&
      expr.callee.property === 'new' &&
      this.typeDefs.has(expr.callee.object.name)
    ) {
      const def = this.typeDefs.get(expr.callee.object.name)!;
      const fields = new Map<string, PineValue>();
      for (let i = 0; i < def.fields.length; i++) {
        const f = def.fields[i];
        let val = getArgByNameOrPos(expr.args, f.name, i, evalArg);
        if (val === undefined && f.defaultValue) {
          val = this.evalExpr(f.defaultValue, scope);
        }
        fields.set(f.name, val !== undefined ? val : NaN);
      }
      return { __kind: 'udt', typeName: def.name, fields };
    }

    // 0b. Method-call syntax on runtime objects (`arr.push(...)`, `b.delete()`, `lb.set_xy(...)`)
    if (expr.callee.kind === 'MemberExpr') {
      const dotIdx = path ? path.indexOf('.') : -1;
      const rootIdent = path ? (dotIdx === -1 ? path : path.slice(0, dotIdx)) : null;
      if (!rootIdent || !STATIC_NAMESPACES.has(rootIdent)) {
        const receiver = this.evalExpr(expr.callee.object, scope);
        const methodName = expr.callee.property;
        if (isPineArray(receiver)) {
          return this.evalArrayMethod(receiver, methodName, expr.args, evalArg);
        }
        if (isBoxObject(receiver)) {
          return this.evalBoxMethod(receiver, methodName, expr.args, evalArg);
        }
        if (isLineObject(receiver)) {
          return this.evalLineMethod(receiver, methodName, expr.args, evalArg);
        }
        if (isLabelObject(receiver)) {
          return this.evalLabelMethod(receiver, methodName, expr.args, evalArg);
        }
        if (isPolylineObject(receiver)) {
          if (methodName === 'delete') receiver.deleted = true;
          return NaN;
        }
        if (isOpaqueDrawing(receiver)) {
          return NaN;
        }
      }
    }

    if (!path) return NaN;

    // 1. Metadata / no-op declarations
    if (
      path === 'indicator' ||
      path === 'study' ||
      path === 'strategy' ||
      path === 'alertcondition' ||
      path === 'alert' ||
      path === 'barcolor' ||
      path.startsWith('strategy.') ||
      path.startsWith('table.')
    ) {
      return NaN;
    }

    // 1a. Label / Polyline / Chart Point / Request / Timeframe built-ins
    if (path.startsWith('label.')) {
      return this.evalLabelCall(path.slice(6), expr.args, evalArg);
    }
    if (path.startsWith('polyline.')) {
      return this.evalPolylineCall(path.slice(9), expr.args, evalArg);
    }
    if (path === 'chart.point.from_index' || path === 'chart.point.from_time') {
      return {
        __kind: 'chartPoint',
        data: { x: arg('index', 0) ?? NaN, y: arg('price', 1) ?? NaN },
      };
    }
    if (path === 'request.security_lower_tf') {
      const exprVal = arg('expression', 2);
      return { __kind: 'array', items: exprVal !== undefined ? [exprVal] : [] };
    }
    if (path === 'timeframe.in_seconds') {
      return this.getBarSeconds();
    }

    // 1b. Arrays (`array.*`), Boxes (`box.*`), Lines (`line.*`)
    if (path.startsWith('array.')) {
      return this.evalArrayCall(path.slice(6), expr.args, evalArg);
    }
    if (path.startsWith('box.')) {
      return this.evalBoxCall(path.slice(4), expr.args, evalArg);
    }
    if (path.startsWith('line.')) {
      return this.evalLineCall(path.slice(5), expr.args, evalArg);
    }

    // 2. Inputs (resolve overrides or defval; for input.source resolve series value!)
    if (INPUT_CALLEES.has(path)) {
      const def = this.inputNodeToId.get(expr.id);
      if (!def) {
        const raw = arg('defval', 0);
        return raw ?? NaN;
      }
      const override = this.inputOverrides[def.id];
      const val = override !== undefined ? override : def.defval;
      if (def.type === 'source') {
        const srcName = typeof val === 'string' ? val : 'close';
        const seriesVal = this.getBuiltinSeries(srcName, 0);
        return seriesVal !== null ? seriesVal : this.getBuiltinSeries('close', 0) ?? NaN;
      }
      return val;
    }

    // 3. Core built-ins: nz, na, fixnan, iff, float, int, bool, string
    if (path === 'nz') {
      const x = arg('source', 0);
      const repl = arg('replacement', 1);
      if (isNa(x)) return repl !== undefined ? repl : 0;
      return x!;
    }
    if (path === 'na') {
      const x = arg('x', 0);
      return isNa(x);
    }
    if (path === 'fixnan') {
      const x = arg('source', 0);
      const histKey = `${callKey}:fixnan`;
      let hist = this.exprHistory.get(histKey);
      if (!hist) {
        hist = [];
        this.exprHistory.set(histKey, hist);
      }
      if (!isNa(x)) {
        hist[this.barIndex] = x!;
        return x!;
      }
      const prev = this.barIndex > 0 ? hist[this.barIndex - 1] : NaN;
      hist[this.barIndex] = prev;
      return prev;
    }
    if (path === 'iff') {
      const cond = arg('condition', 0);
      return toBool(cond) ? (arg('then', 1) ?? NaN) : (arg('else', 2) ?? NaN);
    }
    if (path === 'float') return toNum(arg('x', 0));
    if (path === 'int') {
      const n = toNum(arg('x', 0));
      return Number.isNaN(n) ? NaN : Math.trunc(n);
    }
    if (path === 'bool') return toBool(arg('x', 0));
    if (path === 'string' || path === 'str.tostring') {
      const v = arg('value', 0);
      return isNa(v) ? 'na' : String(v);
    }

    // 4. Color functions
    if (path === 'color.new') {
      const c = arg('color', 0);
      const t = toNum(arg('transp', 1));
      return applyColorTransp(c, t);
    }
    if (path === 'color.rgb') {
      const r = toNum(arg('red', 0));
      const g = toNum(arg('green', 1));
      const b = toNum(arg('blue', 2));
      const t = arg('transp', 3) !== undefined ? toNum(arg('transp', 3)) : 0;
      const alpha = Math.round((1 - Math.max(0, Math.min(100, t)) / 100) * 1000) / 1000;
      return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
    }
    if (path === 'color.from_gradient') {
      const val = toNum(arg('value', 0));
      const botVal = toNum(arg('bottom_value', 1));
      const topVal = toNum(arg('top_value', 2));
      const botCol = parseColorToRgba(String(arg('bottom_color', 3) ?? '#FF0000'));
      const topCol = parseColorToRgba(String(arg('top_color', 4) ?? '#00FF00'));
      if (!botCol || !topCol || isNa(val)) return '#2962FF';
      const ratio = Math.max(0, Math.min(1, (val - botVal) / (topVal - botVal || 1)));
      const r = Math.round(botCol[0] + (topCol[0] - botCol[0]) * ratio);
      const g = Math.round(botCol[1] + (topCol[1] - botCol[1]) * ratio);
      const b = Math.round(botCol[2] + (topCol[2] - botCol[2]) * ratio);
      const a = Math.round((botCol[3] + (topCol[3] - botCol[3]) * ratio) * 1000) / 1000;
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }

    // 5. Plotting & Chart Outputs
    if (path === 'plot') {
      return this.handlePlot(callKey, expr.args, evalArg);
    }
    if (path === 'plotshape') {
      this.handlePlotShape(expr.args, evalArg);
      return NaN;
    }
    if (path === 'plotchar') {
      this.handlePlotChar(expr.args, evalArg);
      return NaN;
    }
    if (path === 'hline') {
      return this.handleHLine(callKey, expr.args, evalArg);
    }
    if (path === 'fill') {
      this.handleFill(callKey, expr.args, evalArg);
      return NaN;
    }
    if (path === 'bgcolor') {
      this.handleBgColor(expr.args, evalArg);
      return NaN;
    }

    // 6. Math functions (both `math.*` and v4 bare names)
    const mathName = path.startsWith('math.') ? path.slice(5) : path;
    const mathRes = this.evalMathCall(mathName, callKey, expr.args, evalArg);
    if (mathRes !== undefined) return mathRes;

    // 7. Technical Analysis functions (both `ta.*` and v4 bare names)
    const taName = path.startsWith('ta.') ? path.slice(3) : path;
    const taRes = this.evalTACall(taName, callKey, expr.args, evalArg);
    if (taRes !== undefined) return taRes;

    // 8. User-defined functions
    const fn = this.functions.get(path);
    if (fn) {
      if (this.callDepth >= MAX_CALL_DEPTH) {
        this.warnOnce(`Line ${expr.line}: Max function recursion depth reached for '${path}'`);
        return NaN;
      }
      const fnLocals = new Map<string, PineValue>();
      for (let i = 0; i < fn.params.length; i++) {
        const param = fn.params[i];
        let val = getArgByNameOrPos(expr.args, param.name, i, evalArg);
        if (val === undefined && param.defaultValue) {
          val = this.evalExpr(param.defaultValue, scope);
        }
        fnLocals.set(param.name, val !== undefined ? val : NaN);
      }
      const fnScope: ScopeFrame = {
        callPrefix: `${scope.callPrefix}/${fn.name}#${expr.id}`,
        locals: fnLocals,
        parent: scope,
      };
      this.callDepth++;
      const result = this.execBlock(fn.body, fnScope);
      this.callDepth--;
      return isControlSignal(result) ? NaN : result;
    }

    this.warnOnce(`Line ${expr.line}: Unsupported function '${path}' (ignored)`);
    return NaN;
  }

  // -------------------------------------------------------------------------
  // Array, Box, and Line Built-ins
  // -------------------------------------------------------------------------

  private evalArrayMethod(
    arrVal: PineArray,
    name: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    // Shift positional arg indices by -1 compared to static `array.fn(id, ...)`
    const m = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos, evalArg);
    return this.execArrayOp(arrVal, name, m);
  }

  private evalArrayCall(
    name: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const a = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos, evalArg);

    if (
      name === 'new' ||
      name === 'new_float' ||
      name === 'new_int' ||
      name === 'new_bool' ||
      name === 'new_string' ||
      name === 'new_color' ||
      name === 'new_box' ||
      name === 'new_line' ||
      name === 'new_label'
    ) {
      const sizeRaw = a('size', 0);
      const initRaw = a('initial_value', 1);
      const size =
        sizeRaw !== undefined && !isNa(sizeRaw)
          ? Math.max(0, Math.floor(toNum(sizeRaw)))
          : 0;
      const fillVal: PineValue = initRaw !== undefined ? initRaw : NaN;
      const items: PineValue[] = new Array(size).fill(fillVal);
      return { __kind: 'array', items };
    }

    const arrVal = a('id', 0);
    if (!isPineArray(arrVal)) {
      if (name === 'size') return 0;
      if (name === 'indexof') return -1;
      if (name === 'includes') return false;
      return NaN;
    }

    const shifted = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos + 1, evalArg);
    return this.execArrayOp(arrVal, name, shifted);
  }

  private execArrayOp(
    arrVal: PineArray,
    name: string,
    arg: (argName: string, pos: number) => PineValue | undefined
  ): PineValue {
    switch (name) {
      case 'unshift': {
        const val = arg('value', 0) ?? NaN;
        arrVal.items.unshift(val);
        return NaN;
      }
      case 'push': {
        const val = arg('value', 0) ?? NaN;
        arrVal.items.push(val);
        return NaN;
      }
      case 'pop':
        return arrVal.items.length > 0 ? (arrVal.items.pop() ?? NaN) : NaN;
      case 'shift':
        return arrVal.items.length > 0 ? (arrVal.items.shift() ?? NaN) : NaN;
      case 'get': {
        const idx = Math.trunc(toNum(arg('index', 0)));
        if (Number.isNaN(idx) || idx < 0 || idx >= arrVal.items.length) {
          return NaN;
        }
        return arrVal.items[idx];
      }
      case 'set': {
        const idx = Math.trunc(toNum(arg('index', 0)));
        const val = arg('value', 1) ?? NaN;
        if (!Number.isNaN(idx) && idx >= 0 && idx < arrVal.items.length) {
          arrVal.items[idx] = val;
        }
        return NaN;
      }
      case 'size':
        return arrVal.items.length;
      case 'indexof': {
        const val = arg('value', 0);
        for (let i = 0; i < arrVal.items.length; i++) {
          const item = arrVal.items[i];
          if (item === val) return i;
          if (
            typeof item === 'number' &&
            typeof val === 'number' &&
            Number.isNaN(item) &&
            Number.isNaN(val)
          ) {
            return i;
          }
        }
        return -1;
      }
      case 'remove': {
        const idx = Math.trunc(toNum(arg('index', 0)));
        if (Number.isNaN(idx) || idx < 0 || idx >= arrVal.items.length) {
          return NaN;
        }
        const [removed] = arrVal.items.splice(idx, 1);
        return removed ?? NaN;
      }
      case 'clear':
        arrVal.items.length = 0;
        return NaN;
      case 'includes': {
        const val = arg('value', 0);
        return arrVal.items.includes(val ?? NaN);
      }
      case 'copy':
        return { __kind: 'array', items: [...arrVal.items] };
      case 'max': {
        let m = -Infinity;
        let found = false;
        for (const item of arrVal.items) {
          const n = toNum(item);
          if (!Number.isNaN(n)) {
            if (n > m) m = n;
            found = true;
          }
        }
        return found ? m : NaN;
      }
      case 'min': {
        let m = Infinity;
        let found = false;
        for (const item of arrVal.items) {
          const n = toNum(item);
          if (!Number.isNaN(n)) {
            if (n < m) m = n;
            found = true;
          }
        }
        return found ? m : NaN;
      }
      case 'sum': {
        let s = 0;
        for (const item of arrVal.items) {
          const n = toNum(item);
          if (!Number.isNaN(n)) s += n;
        }
        return s;
      }
      case 'avg': {
        let s = 0;
        let count = 0;
        for (const item of arrVal.items) {
          const n = toNum(item);
          if (!Number.isNaN(n)) {
            s += n;
            count++;
          }
        }
        return count > 0 ? s / count : NaN;
      }
      default:
        return NaN;
    }
  }

  private normalizeExtend(val: PineValue | undefined): PineExtend {
    if (val === 'right' || val === 'left' || val === 'both' || val === 'none') {
      return val;
    }
    return 'none';
  }

  private normalizeXLoc(val: PineValue | undefined): PineXLoc {
    return val === 'bar_time' ? 'bar_time' : 'bar_index';
  }

  private normalizeLineStyle(val: PineValue | undefined): PineLineStyle {
    if (val === 'dashed' || val === 'dotted' || val === 'solid') return val;
    if (val === 'style_dashed') return 'dashed';
    if (val === 'style_dotted') return 'dotted';
    return 'solid';
  }

  private resolveOptionalBorderColor(val: PineValue | undefined): string | undefined {
    if (val === undefined || isNa(val)) return undefined;
    if (typeof val !== 'string' || !val.trim()) return undefined;
    const rgba = parseColorToRgba(val);
    if (rgba && rgba[3] <= 0) return undefined;
    return val;
  }

  private evalBoxMethod(
    boxVal: BoxObject,
    name: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const a = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos, evalArg);
    return this.execBoxOp(boxVal, name, a);
  }

  private evalBoxCall(
    name: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const a = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos, evalArg);

    if (name === 'new') {
      const rawBorder = a('border_color', 4);
      const borderColor =
        rawBorder !== undefined
          ? this.resolveOptionalBorderColor(rawBorder)
          : undefined;
      const box: BoxObject = {
        __kind: 'box',
        id: `box_${this.nextBoxId++}`,
        left: toNum(a('left', 0)),
        top: toNum(a('top', 1)),
        right: toNum(a('right', 2)),
        bottom: toNum(a('bottom', 3)),
        borderColor,
        borderWidth:
          a('border_width', 5) !== undefined && !isNa(a('border_width', 5))
            ? toNum(a('border_width', 5))
            : borderColor
              ? 1
              : 0,
        borderStyle: this.normalizeLineStyle(a('border_style', 6)),
        extend: this.normalizeExtend(a('extend', 7)),
        xloc: this.normalizeXLoc(a('xloc', 8)),
        bgcolor:
          typeof a('bgcolor', 9) === 'string'
            ? (a('bgcolor', 9) as string)
            : 'rgba(41, 98, 255, 0.2)',
        text:
          typeof a('text', 10) === 'string' ? (a('text', 10) as string) : undefined,
        textColor:
          typeof a('text_color', 11) === 'string'
            ? (a('text_color', 11) as string)
            : undefined,
        deleted: false,
      };
      this.createdBoxes.push(box);
      return box;
    }

    const boxVal = a('id', 0);
    if (!isBoxObject(boxVal)) return NaN;

    const shifted = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos + 1, evalArg);
    return this.execBoxOp(boxVal, name, shifted);
  }

  private execBoxOp(
    boxVal: BoxObject,
    name: string,
    a: (argName: string, pos: number) => PineValue | undefined
  ): PineValue {
    switch (name) {
      case 'set_lefttop':
        boxVal.left = toNum(a('left', 0));
        boxVal.top = toNum(a('top', 1));
        return NaN;
      case 'set_rightbottom':
        boxVal.right = toNum(a('right', 0));
        boxVal.bottom = toNum(a('bottom', 1));
        return NaN;
      case 'set_left':
        boxVal.left = toNum(a('left', 0));
        return NaN;
      case 'set_right':
        boxVal.right = toNum(a('right', 0));
        return NaN;
      case 'set_top':
        boxVal.top = toNum(a('top', 0));
        return NaN;
      case 'set_bottom':
        boxVal.bottom = toNum(a('bottom', 0));
        return NaN;
      case 'set_bgcolor': {
        const c = a('color', 0);
        if (typeof c === 'string') boxVal.bgcolor = c;
        return NaN;
      }
      case 'set_border_color': {
        boxVal.borderColor = this.resolveOptionalBorderColor(a('color', 0));
        return NaN;
      }
      case 'set_border_width':
        boxVal.borderWidth = toNum(a('width', 0));
        return NaN;
      case 'set_border_style':
        boxVal.borderStyle = this.normalizeLineStyle(a('style', 0));
        return NaN;
      case 'set_extend':
        boxVal.extend = this.normalizeExtend(a('extend', 0));
        return NaN;
      case 'set_text': {
        const t = a('text', 0);
        if (typeof t === 'string') boxVal.text = t;
        return NaN;
      }
      case 'set_text_color': {
        const c = a('color', 0);
        if (typeof c === 'string') boxVal.textColor = c;
        return NaN;
      }
      case 'get_top':
        return boxVal.top;
      case 'get_bottom':
        return boxVal.bottom;
      case 'get_left':
        return boxVal.left;
      case 'get_right':
        return boxVal.right;
      case 'delete':
        boxVal.deleted = true;
        return NaN;
      default:
        return NaN;
    }
  }

  private evalLineMethod(
    lineVal: LineObject,
    name: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const a = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos, evalArg);
    return this.execLineOp(lineVal, name, a);
  }

  private normalizeLabelStyle(raw: PineValue | undefined): PineLabelStyle {
    const s = String(raw ?? 'label_down').toLowerCase();
    if (s.includes('up')) return 'label_up';
    if (s.includes('down')) return 'label_down';
    if (s.includes('left')) return 'label_left';
    if (s.includes('right')) return 'label_right';
    if (s === 'none') return 'none';
    return 'label_center';
  }

  private evalLabelCall(
    fn: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const arg = (name: string, pos: number) => getArgByNameOrPos(args, name, pos, evalArg);
    if (fn === 'new') {
      const x = toNum(arg('x', 0));
      const y = toNum(arg('y', 1));
      const text = String(arg('text', 2) ?? '');
      const xlocRaw = String(arg('xloc', 3) ?? 'bar_index');
      const xloc: PineXLoc = xlocRaw.includes('time') ? 'bar_time' : 'bar_index';
      const color = String(arg('color', 5) ?? '#1e293b');
      const style = this.normalizeLabelStyle(arg('style', 6));
      const textColor = String(arg('textcolor', 7) ?? '#f8fafc');
      const sizeRaw = String(arg('size', 8) ?? 'small').toLowerCase();
      const size =
        sizeRaw === 'tiny' || sizeRaw === 'small' || sizeRaw === 'normal' || sizeRaw === 'large'
          ? sizeRaw
          : 'small';
      const obj: LabelObject = {
        __kind: 'label',
        id: `lbl-${this.createdLabels.length}`,
        x,
        y,
        xloc,
        text,
        color,
        textColor,
        style,
        size,
        deleted: false,
      };
      this.createdLabels.push(obj);
      if (this.createdLabels.length > 250) {
        this.createdLabels.shift();
      }
      return obj;
    }
    const target = arg('id', 0);
    if (!isLabelObject(target)) return NaN;
    if (fn === 'delete') {
      target.deleted = true;
      return NaN;
    }
    if (fn === 'set_text') {
      target.text = String(arg('text', 1) ?? '');
    } else if (fn === 'set_x') {
      target.x = toNum(arg('x', 1));
    } else if (fn === 'set_y') {
      target.y = toNum(arg('y', 1));
    } else if (fn === 'set_xy') {
      target.x = toNum(arg('x', 1));
      target.y = toNum(arg('y', 2));
    } else if (fn === 'set_color') {
      target.color = String(arg('color', 1) ?? target.color);
    } else if (fn === 'set_textcolor') {
      target.textColor = String(arg('textcolor', 1) ?? target.textColor);
    } else if (fn === 'set_style') {
      target.style = this.normalizeLabelStyle(arg('style', 1));
    }
    return NaN;
  }

  private evalLabelMethod(
    target: LabelObject,
    method: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const arg = (name: string, pos: number) => getArgByNameOrPos(args, name, pos, evalArg);
    if (method === 'delete') {
      target.deleted = true;
    } else if (method === 'set_text') {
      target.text = String(arg('text', 0) ?? '');
    } else if (method === 'set_x') {
      target.x = toNum(arg('x', 0));
    } else if (method === 'set_y') {
      target.y = toNum(arg('y', 0));
    } else if (method === 'set_xy') {
      target.x = toNum(arg('x', 0));
      target.y = toNum(arg('y', 1));
    } else if (method === 'set_color') {
      target.color = String(arg('color', 0) ?? target.color);
    } else if (method === 'set_textcolor') {
      target.textColor = String(arg('textcolor', 0) ?? target.textColor);
    } else if (method === 'set_style') {
      target.style = this.normalizeLabelStyle(arg('style', 0));
    }
    return NaN;
  }

  private evalPolylineCall(
    fn: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const arg = (name: string, pos: number) => getArgByNameOrPos(args, name, pos, evalArg);
    if (fn === 'new') {
      const ptsArg = arg('points', 0);
      const closed = toBool(arg('closed', 2));
      const xlocRaw = String(arg('xloc', 3) ?? 'bar_index');
      const xloc: PineXLoc = xlocRaw.includes('time') ? 'bar_time' : 'bar_index';
      const lineColor = String(arg('line_color', 4) ?? '#38bdf8');
      const fillColorRaw = arg('fill_color', 5);
      const fillColor = fillColorRaw !== undefined && !isNa(fillColorRaw) ? String(fillColorRaw) : undefined;
      const lineStyleRaw = String(arg('line_style', 6) ?? 'solid').toLowerCase();
      const lineStyle: PineLineStyle = lineStyleRaw.includes('dash')
        ? 'dashed'
        : lineStyleRaw.includes('dot')
        ? 'dotted'
        : 'solid';
      const lineWidth = Math.max(1, toNum(arg('line_width', 7)) || 1);
      const pts: Array<{ x: number; y: number }> = [];
      if (isPineArray(ptsArg)) {
        for (const item of ptsArg.items) {
          if (isOpaqueDrawing(item) && item.__kind === 'chartPoint' && item.data) {
            const px = toNum(item.data.x as PineValue);
            const py = toNum(item.data.y as PineValue);
            if (Number.isFinite(px) && Number.isFinite(py)) pts.push({ x: px, y: py });
          }
        }
      }
      const obj: PolylineObject = {
        __kind: 'polyline',
        id: `poly-${this.createdPolylines.length}`,
        points: pts,
        xloc,
        lineColor,
        fillColor,
        lineWidth,
        lineStyle,
        closed,
        deleted: false,
      };
      this.createdPolylines.push(obj);
      if (this.createdPolylines.length > 80) {
        this.createdPolylines.shift();
      }
      return obj;
    }
    const target = arg('id', 0);
    if (fn === 'delete' && isPolylineObject(target)) {
      target.deleted = true;
    }
    return NaN;
  }

  private evalLineCall(
    name: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue {
    const a = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos, evalArg);

    if (name === 'new') {
      const lineObj: LineObject = {
        __kind: 'line',
        id: `line_${this.nextLineId++}`,
        x1: toNum(a('x1', 0)),
        y1: toNum(a('y1', 1)),
        x2: toNum(a('x2', 2)),
        y2: toNum(a('y2', 3)),
        xloc: this.normalizeXLoc(a('xloc', 4)),
        extend: this.normalizeExtend(a('extend', 5)),
        color:
          typeof a('color', 6) === 'string'
            ? (a('color', 6) as string)
            : '#2962FF',
        style: this.normalizeLineStyle(a('style', 7)),
        width:
          a('width', 8) !== undefined && !isNa(a('width', 8))
            ? Math.max(1, toNum(a('width', 8)))
            : 1,
        deleted: false,
      };
      this.createdLines.push(lineObj);
      return lineObj;
    }

    const lineVal = a('id', 0);
    if (!isLineObject(lineVal)) return NaN;

    const shifted = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos + 1, evalArg);
    return this.execLineOp(lineVal, name, shifted);
  }

  private execLineOp(
    lineVal: LineObject,
    name: string,
    a: (argName: string, pos: number) => PineValue | undefined
  ): PineValue {
    switch (name) {
      case 'set_xy1':
        lineVal.x1 = toNum(a('x', 0));
        lineVal.y1 = toNum(a('y', 1));
        return NaN;
      case 'set_xy2':
        lineVal.x2 = toNum(a('x', 0));
        lineVal.y2 = toNum(a('y', 1));
        return NaN;
      case 'set_x1':
        lineVal.x1 = toNum(a('x', 0));
        return NaN;
      case 'set_y1':
        lineVal.y1 = toNum(a('y', 0));
        return NaN;
      case 'set_x2':
        lineVal.x2 = toNum(a('x', 0));
        return NaN;
      case 'set_y2':
        lineVal.y2 = toNum(a('y', 0));
        return NaN;
      case 'set_color': {
        const c = a('color', 0);
        if (typeof c === 'string') lineVal.color = c;
        return NaN;
      }
      case 'set_style':
        lineVal.style = this.normalizeLineStyle(a('style', 0));
        return NaN;
      case 'set_width':
        lineVal.width = Math.max(1, toNum(a('width', 0)));
        return NaN;
      case 'set_extend':
        lineVal.extend = this.normalizeExtend(a('extend', 0));
        return NaN;
      case 'get_x1':
        return lineVal.x1;
      case 'get_y1':
        return lineVal.y1;
      case 'get_x2':
        return lineVal.x2;
      case 'get_y2':
        return lineVal.y2;
      case 'delete':
        lineVal.deleted = true;
        return NaN;
      default:
        return NaN;
    }
  }

  // -------------------------------------------------------------------------
  // Math Built-ins
  // -------------------------------------------------------------------------

  private evalMathCall(
    name: string,
    callKey: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue | undefined {
    const numAt = (pos: number, argName?: string) =>
      toNum(getArgByNameOrPos(args, argName ?? '', pos, evalArg));

    switch (name) {
      case 'abs':
        return Math.abs(numAt(0, 'number'));
      case 'sqrt':
        return Math.sqrt(numAt(0, 'number'));
      case 'pow':
        return Math.pow(numAt(0, 'base'), numAt(1, 'exponent'));
      case 'log':
        return Math.log(numAt(0, 'number'));
      case 'log10':
        return Math.log10(numAt(0, 'number'));
      case 'exp':
        return Math.exp(numAt(0, 'number'));
      case 'floor':
        return Math.floor(numAt(0, 'number'));
      case 'ceil':
        return Math.ceil(numAt(0, 'number'));
      case 'sign': {
        const v = numAt(0, 'number');
        return Number.isNaN(v) ? NaN : Math.sign(v);
      }
      case 'round': {
        const v = numAt(0, 'number');
        const prec = args.length > 1 ? numAt(1, 'precision') : 0;
        if (Number.isNaN(v)) return NaN;
        if (!prec || Number.isNaN(prec)) return Math.round(v);
        const factor = Math.pow(10, prec);
        return Math.round(v * factor) / factor;
      }
      case 'sin':
        return Math.sin(numAt(0, 'angle'));
      case 'cos':
        return Math.cos(numAt(0, 'angle'));
      case 'tan':
        return Math.tan(numAt(0, 'angle'));
      case 'max': {
        const nums = args.map((a) => toNum(evalArg(a.value)));
        if (nums.some((n) => Number.isNaN(n))) return NaN;
        return Math.max(...nums);
      }
      case 'min': {
        const nums = args.map((a) => toNum(evalArg(a.value)));
        if (nums.some((n) => Number.isNaN(n))) return NaN;
        return Math.min(...nums);
      }
      case 'avg': {
        const nums = args.map((a) => toNum(evalArg(a.value)));
        if (nums.length === 0 || nums.some((n) => Number.isNaN(n))) return NaN;
        return nums.reduce((a, b) => a + b, 0) / nums.length;
      }
      case 'sum': {
        const src = numAt(0, 'source');
        const len = numAt(1, 'length');
        return this.ta.sum(callKey, src, len);
      }
      default:
        return undefined;
    }
  }

  // -------------------------------------------------------------------------
  // Technical Analysis Built-ins
  // -------------------------------------------------------------------------

  private evalTACall(
    name: string,
    callKey: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PineValue | undefined {
    const a = (argName: string, pos: number) =>
      getArgByNameOrPos(args, argName, pos, evalArg);
    const num = (argName: string, pos: number) => toNum(a(argName, pos));

    switch (name) {
      case 'sma':
        return this.ta.sma(callKey, num('source', 0), num('length', 1));
      case 'ema':
        return this.ta.ema(callKey, num('source', 0), num('length', 1));
      case 'rma':
        return this.ta.rma(callKey, num('source', 0), num('length', 1));
      case 'wma':
        return this.ta.wma(callKey, num('source', 0), num('length', 1));
      case 'hma':
        return this.ta.hma(callKey, num('source', 0), num('length', 1));
      case 'vwma':
        return this.ta.vwma(callKey, num('source', 0), num('length', 1));
      case 'rsi':
        return this.ta.rsi(callKey, num('source', 0), num('length', 1));
      case 'macd':
        return this.ta.macd(
          callKey,
          num('source', 0),
          num('fastlen', 1),
          num('slowlen', 2),
          num('siglen', 3)
        );
      case 'bb':
        return this.ta.bb(
          callKey,
          num('series', 0),
          num('length', 1),
          num('mult', 2)
        );
      case 'kc': {
        const useTR = a('useTrueRange', 3);
        return this.ta.kc(
          callKey,
          num('series', 0),
          num('length', 1),
          num('mult', 2),
          useTR !== undefined ? toBool(useTR) : true
        );
      }
      case 'atr':
        return this.ta.atr(callKey, num('length', 0));
      case 'tr': {
        const handleNa = a('handle_na', 0);
        return this.ta.tr(handleNa !== undefined ? toBool(handleNa) : false);
      }
      case 'supertrend':
        return this.ta.supertrend(
          callKey,
          num('factor', 0),
          num('atrPeriod', 1)
        );
      case 'stoch':
        return this.ta.stoch(
          callKey,
          num('source', 0),
          num('high', 1),
          num('low', 2),
          num('length', 3)
        );
      case 'cci':
        return this.ta.cci(callKey, num('source', 0), num('length', 1));
      case 'mfi':
        return this.ta.mfi(callKey, num('series', 0), num('length', 1));
      case 'highest': {
        if (args.length === 1) {
          return this.ta.highest(
            callKey,
            this.candles[this.barIndex]?.high ?? NaN,
            num('length', 0)
          );
        }
        return this.ta.highest(callKey, num('source', 0), num('length', 1));
      }
      case 'lowest': {
        if (args.length === 1) {
          return this.ta.lowest(
            callKey,
            this.candles[this.barIndex]?.low ?? NaN,
            num('length', 0)
          );
        }
        return this.ta.lowest(callKey, num('source', 0), num('length', 1));
      }
      case 'crossover':
        return this.ta.crossover(callKey, num('source1', 0), num('source2', 1));
      case 'crossunder':
        return this.ta.crossunder(callKey, num('source1', 0), num('source2', 1));
      case 'cross':
        return this.ta.cross(callKey, num('source1', 0), num('source2', 1));
      case 'change': {
        const len = a('length', 1);
        return this.ta.change(
          callKey,
          num('source', 0),
          len !== undefined ? toNum(len) : 1
        );
      }
      case 'mom':
        return this.ta.change(callKey, num('source', 0), num('length', 1));
      case 'roc':
        return this.ta.roc(callKey, num('source', 0), num('length', 1));
      case 'stdev':
        return this.ta.stdev(callKey, num('source', 0), num('length', 1));
      case 'dev':
        return this.ta.dev(callKey, num('source', 0), num('length', 1));
      case 'linreg': {
        const off = a('offset', 2);
        return this.ta.linreg(
          callKey,
          num('source', 0),
          num('length', 1),
          off !== undefined ? toNum(off) : 0
        );
      }
      case 'pivothigh': {
        if (args.length === 2) {
          return this.ta.pivothigh(
            callKey,
            this.candles[this.barIndex]?.high ?? NaN,
            num('leftbars', 0),
            num('rightbars', 1)
          );
        }
        return this.ta.pivothigh(
          callKey,
          num('source', 0),
          num('leftbars', 1),
          num('rightbars', 2)
        );
      }
      case 'pivotlow': {
        if (args.length === 2) {
          return this.ta.pivotlow(
            callKey,
            this.candles[this.barIndex]?.low ?? NaN,
            num('leftbars', 0),
            num('rightbars', 1)
          );
        }
        return this.ta.pivotlow(
          callKey,
          num('source', 0),
          num('leftbars', 1),
          num('rightbars', 2)
        );
      }
      case 'vwap': {
        const src = a('source', 0);
        return this.ta.vwap(callKey, src !== undefined ? toNum(src) : undefined);
      }
      case 'cum':
        return this.ta.cum(callKey, num('source', 0));
      case 'valuewhen': {
        const occ = a('occurrence', 2);
        return this.ta.valuewhen(
          callKey,
          toBool(a('condition', 0)),
          num('source', 1),
          occ !== undefined ? toNum(occ) : 0
        );
      }
      case 'barssince':
        return this.ta.barssince(callKey, toBool(a('condition', 0)));
      case 'rising':
        return this.ta.rising(callKey, num('source', 0), num('length', 1));
      case 'falling':
        return this.ta.falling(callKey, num('source', 0), num('length', 1));
      default:
        return undefined;
    }
  }

  // -------------------------------------------------------------------------
  // Chart Output Handlers
  // -------------------------------------------------------------------------

  private handlePlot(
    callKey: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): PlotHandle {
    const rawDisplay = getArgByNameOrPos(args, 'display', -1, evalArg);
    if (rawDisplay === 0 || rawDisplay === 'none' || rawDisplay === 'display.none') {
      return { __kind: 'plotHandle', id: callKey };
    }

    const rawVal = getArgByNameOrPos(args, 'series', 0, evalArg);
    const rawTitle = getArgByNameOrPos(args, 'title', 1, evalArg);
    const rawColor = getArgByNameOrPos(args, 'color', 2, evalArg);
    const rawLineWidth = getArgByNameOrPos(args, 'linewidth', 3, evalArg);
    const rawStyle = getArgByNameOrPos(args, 'style', 4, evalArg);
    const rawTransp = getArgByNameOrPos(args, 'transp', -1, evalArg);

    let barColor: string | undefined;
    if (typeof rawColor === 'string' && rawColor.length > 0) {
      barColor =
        rawTransp !== undefined && !isNa(rawTransp)
          ? applyColorTransp(rawColor, toNum(rawTransp))
          : rawColor;
    }

    let plotSeries = this.plotsMap.get(callKey);
    if (!plotSeries) {
      const styleStr = typeof rawStyle === 'string' ? rawStyle : 'style_line';
      const style: PinePlotStyle = PLOT_STYLE_MAP[styleStr] ?? 'line';
      const lineWidth =
        rawLineWidth !== undefined && !isNa(rawLineWidth)
          ? Math.max(1, Math.min(6, Math.round(toNum(rawLineWidth))))
          : 2;
      const title =
        typeof rawTitle === 'string' && rawTitle.length > 0
          ? rawTitle
          : `Plot ${this.plotOrder.length + 1}`;
      plotSeries = {
        id: callKey,
        title,
        color: barColor ?? '#2962FF',
        lineWidth,
        style,
        data: [],
      };
      this.plotsMap.set(callKey, plotSeries);
      this.plotOrder.push(callKey);
    } else if (plotSeries.color === '#2962FF' && barColor) {
      plotSeries.color = barColor;
    }

    const numVal = toNum(rawVal);
    const candle = this.candles[this.barIndex];
    plotSeries.data.push({
      time: candle.time,
      value: Number.isFinite(numVal) ? numVal : null,
      ...(barColor ? { color: barColor } : {}),
    });

    return { __kind: 'plotHandle', id: callKey };
  }

  private handlePlotShape(
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): void {
    const cond = getArgByNameOrPos(args, 'series', 0, evalArg);
    if (!toBool(cond)) return;

    const rawStyle = getArgByNameOrPos(args, 'style', 2, evalArg);
    const rawLocation = getArgByNameOrPos(args, 'location', 3, evalArg);
    const rawColor = getArgByNameOrPos(args, 'color', 4, evalArg);
    const rawText = getArgByNameOrPos(args, 'text', 6, evalArg);
    const rawSize = getArgByNameOrPos(args, 'size', 8, evalArg);

    const shapeKey = typeof rawStyle === 'string' ? rawStyle : 'circle';
    const locKey = typeof rawLocation === 'string' ? rawLocation : 'abovebar';
    const sizeKey = typeof rawSize === 'string' ? rawSize : 'small';

    const candle = this.candles[this.barIndex];
    this.markers.push({
      time: candle.time,
      position: LOCATION_MAP[locKey] ?? 'aboveBar',
      shape: SHAPE_MAP[shapeKey] ?? 'circle',
      color: typeof rawColor === 'string' ? rawColor : '#2962FF',
      ...(typeof rawText === 'string' && rawText.length > 0
        ? { text: rawText }
        : {}),
      size: SIZE_MAP[sizeKey] ?? 1,
    });
  }

  private handlePlotChar(
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): void {
    const cond = getArgByNameOrPos(args, 'series', 0, evalArg);
    if (!toBool(cond)) return;

    const rawChar = getArgByNameOrPos(args, 'char', 2, evalArg);
    const rawLocation = getArgByNameOrPos(args, 'location', 3, evalArg);
    const rawColor = getArgByNameOrPos(args, 'color', 4, evalArg);
    const rawText = getArgByNameOrPos(args, 'text', 6, evalArg);

    const locKey = typeof rawLocation === 'string' ? rawLocation : 'abovebar';
    const label =
      typeof rawText === 'string' && rawText.length > 0
        ? rawText
        : typeof rawChar === 'string'
          ? rawChar
          : '•';

    const candle = this.candles[this.barIndex];
    this.markers.push({
      time: candle.time,
      position: LOCATION_MAP[locKey] ?? 'aboveBar',
      shape: 'circle',
      color: typeof rawColor === 'string' ? rawColor : '#2962FF',
      text: label,
      size: 1,
    });
  }

  private handleHLine(
    callKey: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): HLineHandle {
    const seq = this.hlineCallCounts.get(callKey) ?? 0;
    this.hlineCallCounts.set(callKey, seq + 1);
    const effectiveKey = seq === 0 ? callKey : `${callKey}#${seq}`;

    if (
      !this.hlinesMap.has(effectiveKey) ||
      this.barIndex === this.candles.length - 1
    ) {
      const price = toNum(getArgByNameOrPos(args, 'price', 0, evalArg));
      const rawTitle = getArgByNameOrPos(args, 'title', 1, evalArg);
      const rawColor = getArgByNameOrPos(args, 'color', 2, evalArg);
      const rawStyle = getArgByNameOrPos(args, 'linestyle', 3, evalArg);

      if (Number.isFinite(price)) {
        const styleKey =
          typeof rawStyle === 'string' ? rawStyle : 'style_dashed';
        this.hlinesMap.set(effectiveKey, {
          price,
          title: typeof rawTitle === 'string' ? rawTitle : undefined,
          color: typeof rawColor === 'string' ? rawColor : '#787B86',
          lineStyle: HLINE_STYLE_MAP[styleKey] ?? 'dashed',
        });
      }
    }
    return { __kind: 'hlineHandle', id: effectiveKey };
  }

  private handleFill(
    callKey: string,
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): void {
    const p1 = getArgByNameOrPos(args, 'plot1', 0, evalArg);
    const p2 = getArgByNameOrPos(args, 'plot2', 1, evalArg);
    const rawColor = getArgByNameOrPos(args, 'color', 2, evalArg);
    const rawTransp = getArgByNameOrPos(args, 'transp', -1, evalArg);

    if (!isPlotHandle(p1) || !isPlotHandle(p2)) return;

    let colorStr =
      typeof rawColor === 'string' && rawColor.length > 0
        ? rawColor
        : 'rgba(41, 98, 255, 0.15)';
    if (rawTransp !== undefined && !isNa(rawTransp)) {
      colorStr = applyColorTransp(colorStr, toNum(rawTransp));
    }

    if (!this.fillsMap.has(callKey)) {
      this.fillsMap.set(callKey, {
        plot1Id: p1.id,
        plot2Id: p2.id,
        color: colorStr,
      });
    } else if (typeof rawColor === 'string' && rawColor.length > 0) {
      // Keep the most recent valid fill color (e.g. dynamic trend fill)
      this.fillsMap.get(callKey)!.color = colorStr;
    }
  }

  private handleBgColor(
    args: CallArg[],
    evalArg: (e: Expr) => PineValue
  ): void {
    const rawColor = getArgByNameOrPos(args, 'color', 0, evalArg);
    const rawTransp = getArgByNameOrPos(args, 'transp', 1, evalArg);
    if (typeof rawColor !== 'string' || rawColor.length === 0) return;

    const color =
      rawTransp !== undefined && !isNa(rawTransp)
        ? applyColorTransp(rawColor, toNum(rawTransp))
        : rawColor;

    this.bgColors.push({
      time: this.candles[this.barIndex].time,
      color,
    });
  }
}

// ---------------------------------------------------------------------------
// Public Execution Entry Point
// ---------------------------------------------------------------------------

/**
 * Compile and execute a Pine Script v4/v5/v6 indicator over OHLCV candles.
 * Never throws; syntax or runtime errors are returned in `result.errors`.
 */
export function executePineScript(
  sourceCode: string,
  candles: OHLCVCandle[],
  inputOverrides: Record<string, string | number | boolean> = {}
): PineExecutionResult {
  const emptyResult = (errors: string[]): PineExecutionResult => ({
    metadata: {
      title: 'Pine Script Error',
      shortTitle: 'Error',
      overlay: false,
      version: 5,
      inputs: [],
    },
    plots: [],
    markers: [],
    hlines: [],
    fills: [],
    bgColors: [],
    boxes: [],
    lines: [],
    labels: [],
    polylines: [],
    errors,
    warnings: [],
  });

  if (!sourceCode || !sourceCode.trim()) {
    return emptyResult(['Pine Script source code is empty']);
  }

  try {
    const { program, parseErrors, metadata, inputNodeToId } =
      getOrParseProgram(sourceCode);

    if (parseErrors.length > 0) {
      return {
        metadata,
        plots: [],
        markers: [],
        hlines: [],
        fills: [],
        bgColors: [],
        boxes: [],
        lines: [],
        labels: [],
        polylines: [],
        errors: parseErrors,
        warnings: [],
      };
    }

    if (candles.length === 0) {
      return {
        metadata,
        plots: [],
        markers: [],
        hlines: [],
        fills: [],
        bgColors: [],
        boxes: [],
        lines: [],
        labels: [],
        polylines: [],
        errors: [],
        warnings: ['No OHLCV candle data provided'],
      };
    }

    const runtime = new PineRuntime(
      program,
      candles,
      inputNodeToId,
      inputOverrides
    );
    const output = runtime.run();

    return {
      metadata,
      plots: output.plots,
      markers: output.markers,
      hlines: output.hlines,
      fills: output.fills,
      bgColors: output.bgColors,
      boxes: output.boxes,
      lines: output.lines,
      labels: output.labels,
      polylines: output.polylines,
      errors: runtime.errors,
      warnings: runtime.warnings,
    };
  } catch (err) {
    return emptyResult([
      err instanceof Error ? err.message : 'Unexpected Pine Script execution error',
    ]);
  }
}
