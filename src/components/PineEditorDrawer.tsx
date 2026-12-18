import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Play,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { PineMetadata, SavedIndicator } from '../types/pine';

interface PineEditorDrawerProps {
  isOpen: boolean;
  indicator: SavedIndicator | null;
  parseMetadata: (sourceCode: string) => PineMetadata;
  errors: string[];
  warnings: string[];
  onApplyToChart: (indicatorId: string, updatedCode: string) => void;
  onSaveAsNew: (sourceCode: string) => void;
  onClose: () => void;
}

export const PineEditorDrawer: React.FC<PineEditorDrawerProps> = ({
  isOpen,
  indicator,
  parseMetadata,
  errors,
  warnings,
  onApplyToChart,
  onSaveAsNew,
  onClose,
}) => {
  const [draftCode, setDraftCode] = useState(indicator?.sourceCode ?? '');
  const [savedIndicatorId, setSavedIndicatorId] = useState<string | null>(
    indicator?.id ?? null
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (indicator && indicator.id !== savedIndicatorId) {
      setDraftCode(indicator.sourceCode);
      setSavedIndicatorId(indicator.id);
    }
  }, [indicator, savedIndicatorId]);

  // Also sync if indicator sourceCode changes externally when switching scripts
  useEffect(() => {
    if (indicator) {
      setDraftCode(indicator.sourceCode);
    }
  }, [indicator?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const meta = useMemo(() => {
    if (!draftCode.trim()) return null;
    try {
      return parseMetadata(draftCode);
    } catch {
      return null;
    }
  }, [draftCode, parseMetadata]);

  const lineCount = useMemo(() => Math.max(1, draftCode.split('\n').length), [draftCode]);
  const isDirty = indicator ? draftCode !== indicator.sourceCode : draftCode.trim().length > 0;

  if (!isOpen) return null;

  const handleScrollSync = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  return (
    <section
      data-testid="pine-editor-drawer"
      className="h-[44dvh] sm:h-[290px] shrink-0 bg-[#131722] border-t border-[#2a2e39] flex flex-col z-20"
    >
      {/* Drawer Header */}
      <div className="h-10 shrink-0 px-3 bg-[#161b26] border-b border-[#2a2e39] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Code2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-bold text-slate-100 truncate">
            {meta?.title || indicator?.name || 'Pine Script Editor'}
          </span>
          <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 shrink-0">
            v{meta?.version ?? 5}
          </span>
          {errors.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
              <AlertTriangle className="w-3 h-3" />
              <span>{errors.length} error{errors.length > 1 ? 's' : ''}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
              <CheckCircle2 className="w-3 h-3" />
              <span>Ready</span>
            </span>
          )}
          {isDirty && (
            <span className="text-[10px] text-amber-400 font-medium">· Unsaved edits</span>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {indicator && (
            <button
              type="button"
              onClick={() => setDraftCode(indicator.sourceCode)}
              disabled={!isDirty}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:text-slate-100 hover:bg-[#1e222d] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              title="Reset to saved source code"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onSaveAsNew(draftCode)}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#1e222d] hover:bg-[#272c3a] border border-[#2a2e39] text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Save className="w-3 h-3 text-cyan-400" />
            <span>Save as New</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (indicator) {
                onApplyToChart(indicator.id, draftCode);
              } else {
                onSaveAsNew(draftCode);
              }
            }}
            data-testid="pine-apply-btn"
            className="flex items-center gap-1 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Apply to Chart</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-[#1e222d] transition-colors cursor-pointer"
            aria-label="Close Pine Editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Editor Body + Live Diagnostics */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Monospace Editor with Line Numbers */}
        <div className="flex-1 min-h-0 flex bg-[#0b0e14] overflow-hidden">
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-11 shrink-0 py-2.5 pr-2.5 text-right font-mono-num text-[11px] leading-[1.55] text-slate-600 bg-[#0e121a] border-r border-[#2a2e39]/70 select-none overflow-hidden"
          >
            {Array.from({ length: lineCount }, (_, idx) => (
              <div key={idx + 1}>{idx + 1}</div>
            ))}
          </div>
          <textarea
            ref={textareaRef}
            value={draftCode}
            onChange={(e) => setDraftCode(e.target.value)}
            onScroll={handleScrollSync}
            spellCheck={false}
            data-testid="pine-editor-textarea"
            placeholder="//@version=5&#10;indicator(&quot;Custom Script&quot;, overlay=true)&#10;plot(ta.ema(close, 20), color=#22d3ee)"
            className="flex-1 bg-transparent p-2.5 font-mono-num text-xs leading-[1.55] text-slate-100 placeholder:text-slate-600 focus:outline-none resize-none overflow-auto whitespace-pre"
          />
        </div>

        {/* Diagnostics Side Panel */}
        <div className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-[#2a2e39] bg-[#11151f] flex flex-col overflow-hidden">
          <div className="px-3 py-1.5 border-b border-[#2a2e39] text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Console & Diagnostics</span>
            <span className="font-mono-num text-slate-500">
              {errors.length}E / {warnings.length}W
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 font-mono-num text-[11px]">
            {errors.length === 0 && warnings.length === 0 ? (
              <div className="text-slate-500 text-[11px]">
                ✓ Script compiled cleanly with zero runtime errors. Edit parameters or formulas and click &quot;Apply to Chart&quot;.
              </div>
            ) : (
              <>
                {errors.map((err, i) => (
                  <div
                    key={`e-${i}`}
                    className="p-2 rounded bg-rose-500/10 border border-rose-500/25 text-rose-300 break-words"
                  >
                    [Error] {err}
                  </div>
                ))}
                {warnings.map((warn, i) => (
                  <div
                    key={`w-${i}`}
                    className="p-2 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300 break-words"
                  >
                    [Warn] {warn}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
