/**
 * Shared Pine Script indicator, execution, and persistence types.
 */

/** Supported Pine Script input parameter types. */
export type PineInputType = 'int' | 'float' | 'bool' | 'string' | 'color' | 'source';

/** Definition of a single Pine Script input parameter (input.int, input.float, etc.). */
export interface PineInputDef {
  id: string;
  title: string;
  type: PineInputType;
  defval: string | number | boolean;
  minval?: number;
  maxval?: number;
  step?: number;
  options?: string[];
  group?: string;
  tooltip?: string;
}

/** Visual rendering style for a Pine Script plot series. */
export type PinePlotStyle =
  | 'line'
  | 'stepline'
  | 'histogram'
  | 'area'
  | 'circles'
  | 'cross'
  | 'columns';

/** Single data point in a Pine Script plot series. */
export interface PinePlotPoint {
  /** Unix timestamp in seconds, aligned to OHLCV candle times. */
  time: number;
  /** Numeric value, or null for gaps / na values. */
  value: number | null;
  /** Optional per-bar color override (e.g. dynamic histogram or trend-colored line). */
  color?: string;
}

/** A rendered plot series produced by Pine Script `plot(...)`. */
export interface PinePlotSeries {
  id: string;
  title: string;
  color: string;
  lineWidth: number;
  style: PinePlotStyle;
  data: PinePlotPoint[];
}

/** A chart marker produced by Pine Script `plotshape(...)` or `plotchar(...)`. */
export interface PineMarker {
  time: number;
  position: 'aboveBar' | 'belowBar' | 'inBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
  color: string;
  text?: string;
  size?: number;
}

/** Extension mode for Pine Script `box` and `line` drawing objects. */
export type PineExtend = 'none' | 'right' | 'left' | 'both';

/** X-coordinate coordinate space for Pine Script `box` and `line` drawing objects. */
export type PineXLoc = 'bar_index' | 'bar_time';

/** Stroke style for Pine Script `line` and `box` borders. */
export type PineLineStyle = 'solid' | 'dashed' | 'dotted';

/** A rectangular zone produced by Pine Script `box.new(...)` / `box.set_*`. */
export interface PineBox {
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
}

/** A line segment produced by Pine Script `line.new(...)` / `line.set_*`. */
export interface PineLine {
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
}

/** Visual anchor style for Pine Script `label.new(...)`. */
export type PineLabelStyle =
  | 'label_up'
  | 'label_down'
  | 'label_left'
  | 'label_right'
  | 'label_center'
  | 'none';

/** A crisp pixel-sized chart label produced by Pine Script `label.new(...)`. */
export interface PineLabel {
  id: string;
  x: number;
  y: number;
  xloc: PineXLoc;
  text: string;
  color: string;
  textColor: string;
  style: PineLabelStyle;
  size?: 'tiny' | 'small' | 'normal' | 'large';
}

/** A multi-point path or shaded polygon produced by Pine Script `polyline.new(...)`. */
export interface PinePolyline {
  id: string;
  points: Array<{ x: number; y: number }>;
  xloc: PineXLoc;
  lineColor: string;
  fillColor?: string;
  lineWidth: number;
  lineStyle: PineLineStyle;
  closed: boolean;
}

/** A horizontal reference line produced by Pine Script `hline(...)`. */
export interface PineHLine {
  price: number;
  title?: string;
  color: string;
  lineStyle?: PineLineStyle;
}

/** A shaded fill region between two plot series produced by Pine Script `fill(...)`. */
export interface PineFill {
  plot1Id: string;
  plot2Id: string;
  color: string;
}

/** A per-bar background highlight produced by Pine Script `bgcolor(...)`. */
export interface PineBgColor {
  time: number;
  color: string;
}

/** Parsed metadata from a Pine Script `indicator(...)` or `study(...)` declaration. */
export interface PineMetadata {
  title: string;
  shortTitle: string;
  overlay: boolean;
  version: number;
  inputs: PineInputDef[];
}

/** Full output returned by executing a Pine Script indicator on OHLCV candles. */
export interface PineExecutionResult {
  metadata: PineMetadata;
  plots: PinePlotSeries[];
  markers: PineMarker[];
  hlines: PineHLine[];
  fills: PineFill[];
  bgColors: PineBgColor[];
  boxes: PineBox[];
  lines: PineLine[];
  labels?: PineLabel[];
  polylines?: PinePolyline[];
  errors: string[];
  warnings: string[];
}

/** An indicator definition stored in the library (built-in community or user-imported). */
export interface SavedIndicator {
  id: string;
  name: string;
  shortName: string;
  author: string;
  description: string;
  category: string;
  overlay: boolean;
  sourceCode: string;
  isBuiltIn: boolean;
  createdAt: number;
}

/** An active instance of an indicator attached to the current chart. */
export interface ActiveIndicatorInstance {
  instanceId: string;
  indicatorId: string;
  visible: boolean;
  inputValues: Record<string, string | number | boolean>;
}
