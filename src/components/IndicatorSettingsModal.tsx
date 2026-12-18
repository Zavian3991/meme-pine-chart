import React, { useEffect } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type {
  ActiveIndicatorInstance,
  PineInputDef,
  SavedIndicator,
} from '../types/pine';

const SOURCE_OPTIONS = ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'];

function extractRgbaAlpha(color: string): number | null {
  const m = color.trim().match(/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/i);
  if (!m) return null;
  const a = parseFloat(m[1]);
  return Number.isFinite(a) ? a : null;
}

function toHexColor(color: string): string {
  const c = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
  if (/^#[0-9a-fA-F]{8}$/.test(c)) return c.slice(0, 7);
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  const m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) {
    const r = Math.max(0, Math.min(255, parseInt(m[1], 10))).toString(16).padStart(2, '0');
    const g = Math.max(0, Math.min(255, parseInt(m[2], 10))).toString(16).padStart(2, '0');
    const b = Math.max(0, Math.min(255, parseInt(m[3], 10))).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  return '#26a69a';
}

function hexWithOptionalAlpha(hex: string, alpha: number | null): string {
  if (alpha === null || alpha >= 0.999) return hex;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(2))})`;
}

interface IndicatorSettingsModalProps {
  isOpen: boolean;
  instance: ActiveIndicatorInstance | null;
  indicator: SavedIndicator | null;
  inputs: PineInputDef[];
  onChangeInput: (instanceId: string, inputId: string, value: string | number | boolean) => void;
  onResetDefaults: (instanceId: string) => void;
  onClose: () => void;
}

export const IndicatorSettingsModal: React.FC<IndicatorSettingsModalProps> = ({
  isOpen,
  instance,
  indicator,
  inputs,
  onChangeInput,
  onResetDefaults,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !instance || !indicator) return null;

  // Group inputs by optional group name
  const grouped = inputs.reduce<Record<string, PineInputDef[]>>((acc, def) => {
    const key = def.group || 'Parameters';
    if (!acc[key]) acc[key] = [];
    acc[key].push(def);
    return acc;
  }, {});

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 safe-top safe-bottom bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#131722] border border-[#2a2e39] rounded-xl shadow-2xl shadow-black/70 overflow-hidden flex flex-col max-h-[88dvh] sm:max-h-[82dvh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Settings for ${indicator.name}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2e39] bg-[#161b26]">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-100 truncate">
                {indicator.name}
              </h2>
              <p className="text-[11px] text-slate-400">
                {indicator.overlay ? 'Chart Overlay' : 'Lower Oscillator Pane'} · Live Updates
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#1e222d] transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inputs List */}
        <div className="p-3.5 sm:p-4 overflow-y-auto overscroll-contain space-y-4 sm:space-y-5">
          {inputs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              This Pine Script indicator does not define configurable inputs.
              <br />
              You can edit its source code directly in the Pine Editor.
            </div>
          ) : (
            Object.entries(grouped).map(([groupName, groupInputs]) => (
              <div key={groupName} className="space-y-3">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-[#2a2e39]/70 pb-1">
                  {groupName}
                </div>
                <div className="space-y-3">
                  {groupInputs.map((def) => {
                    const currentVal =
                      instance.inputValues[def.id] !== undefined
                        ? instance.inputValues[def.id]
                        : def.defval;

                    return (
                      <div
                        key={def.id}
                        className="flex items-center justify-between gap-3"
                        title={def.tooltip}
                      >
                        <label
                          htmlFor={`pine-input-${def.id}`}
                          className="text-xs text-slate-200 font-medium leading-snug"
                        >
                          {def.title}
                        </label>

                        {def.type === 'bool' && (
                          <input
                            id={`pine-input-${def.id}`}
                            type="checkbox"
                            checked={Boolean(currentVal)}
                            onChange={(e) =>
                              onChangeInput(instance.instanceId, def.id, e.target.checked)
                            }
                            className="w-4 h-4 rounded accent-indigo-500 cursor-pointer"
                          />
                        )}

                        {def.type === 'color' && (
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-[11px] text-slate-400 max-w-[140px] truncate">
                              {String(currentVal)}
                            </span>
                            <input
                              id={`pine-input-${def.id}`}
                              type="color"
                              value={toHexColor(String(currentVal))}
                              onChange={(e) => {
                                const alpha = extractRgbaAlpha(String(currentVal));
                                const next = hexWithOptionalAlpha(e.target.value, alpha);
                                onChangeInput(instance.instanceId, def.id, next);
                              }}
                              className="w-7 h-7 shrink-0"
                            />
                          </div>
                        )}

                        {def.type === 'source' && (
                          <select
                            id={`pine-input-${def.id}`}
                            value={String(currentVal)}
                            onChange={(e) =>
                              onChangeInput(instance.instanceId, def.id, e.target.value)
                            }
                            className="w-36 bg-[#0b0e14] border border-[#2a2e39] focus:border-indigo-500 rounded-md px-2.5 py-1.5 text-xs text-slate-100 font-mono-num focus:outline-none"
                          >
                            {(def.options && def.options.length > 0
                              ? def.options
                              : SOURCE_OPTIONS
                            ).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        )}

                        {def.type === 'string' && def.options && def.options.length > 0 && (
                          <select
                            id={`pine-input-${def.id}`}
                            value={String(currentVal)}
                            onChange={(e) =>
                              onChangeInput(instance.instanceId, def.id, e.target.value)
                            }
                            className="w-36 bg-[#0b0e14] border border-[#2a2e39] focus:border-indigo-500 rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
                          >
                            {def.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        )}

                        {def.type === 'string' && (!def.options || def.options.length === 0) && (
                          <input
                            id={`pine-input-${def.id}`}
                            type="text"
                            value={String(currentVal)}
                            onChange={(e) =>
                              onChangeInput(instance.instanceId, def.id, e.target.value)
                            }
                            className="w-36 bg-[#0b0e14] border border-[#2a2e39] focus:border-indigo-500 rounded-md px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
                          />
                        )}

                        {(def.type === 'int' || def.type === 'float') && (
                          <input
                            id={`pine-input-${def.id}`}
                            type="number"
                            inputMode={def.type === 'int' ? 'numeric' : 'decimal'}
                            value={Number(currentVal)}
                            min={def.minval}
                            max={def.maxval}
                            step={def.step ?? (def.type === 'int' ? 1 : 0.1)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') return;
                              const parsed =
                                def.type === 'int' ? parseInt(raw, 10) : parseFloat(raw);
                              if (!Number.isNaN(parsed)) {
                                onChangeInput(instance.instanceId, def.id, parsed);
                              }
                            }}
                            className="w-28 bg-[#0b0e14] border border-[#2a2e39] focus:border-indigo-500 rounded-md px-2.5 py-1.5 text-xs text-right text-slate-100 font-mono-num focus:outline-none"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[#2a2e39] bg-[#161b26]">
          <button
            type="button"
            onClick={() => onResetDefaults(instance.instanceId)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-300 hover:text-slate-100 hover:bg-[#1e222d] border border-[#2a2e39] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
