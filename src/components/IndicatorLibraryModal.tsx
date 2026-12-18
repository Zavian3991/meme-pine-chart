import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Code2,
  Download,
  FileUp,
  Layers,
  Link2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveIndicatorInstance,
  PineMetadata,
  SavedIndicator,
} from '../types/pine';
import { exportPineScriptFile, readPineScriptFile } from '../services/storage';

const SAMPLE_IMPORT_TEMPLATE = `//@version=5
indicator("Dual EMA Crossover Signals", shorttitle="EMA Cross", overlay=true)
fastLen = input.int(9, title="Fast EMA Length", minval=1)
slowLen = input.int(21, title="Slow EMA Length", minval=1)
fastEma = ta.ema(close, fastLen)
slowEma = ta.ema(close, slowLen)
bullCross = ta.crossover(fastEma, slowEma)
bearCross = ta.crossunder(fastEma, slowEma)
plot(fastEma, title="Fast EMA", color=#22d3ee, linewidth=2)
plot(slowEma, title="Slow EMA", color=#f59e0b, linewidth=2)
plotshape(bullCross, title="Buy", style=shape.triangleup, location=location.belowbar, color=#26a69a, text="BUY")
plotshape(bearCross, title="Sell", style=shape.triangledown, location=location.abovebar, color=#ef5350, text="SELL")
`;

export type IndicatorLibraryTab = 'import' | 'community' | 'my';

interface IndicatorLibraryModalProps {
  isOpen: boolean;
  initialTab: IndicatorLibraryTab;
  communityIndicators: SavedIndicator[];
  userIndicators: SavedIndicator[];
  activeInstances: ActiveIndicatorInstance[];
  parseMetadata: (sourceCode: string) => PineMetadata;
  onAddIndicatorToChart: (indicator: SavedIndicator) => void;
  onSaveUserIndicator: (indicator: SavedIndicator, addToChart: boolean) => void;
  onDeleteUserIndicator: (indicatorId: string) => void;
  onInspectInEditor: (indicator: SavedIndicator) => void;
  onClose: () => void;
}

export const IndicatorLibraryModal: React.FC<IndicatorLibraryModalProps> = ({
  isOpen,
  initialTab,
  communityIndicators,
  userIndicators,
  activeInstances,
  parseMetadata,
  onAddIndicatorToChart,
  onSaveUserIndicator,
  onDeleteUserIndicator,
  onInspectInEditor,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<IndicatorLibraryTab>(initialTab);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'overlay' | 'oscillator'>('all');

  // Import tab state
  const [importCode, setImportCode] = useState('');
  const [importDescription, setImportDescription] = useState('');
  const [tvUrl, setTvUrl] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setImportError(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const parsedPreview = useMemo(() => {
    const trimmed = importCode.trim();
    if (!trimmed) return null;
    try {
      return parseMetadata(trimmed);
    } catch {
      return null;
    }
  }, [importCode, parseMetadata]);

  const activeIndicatorIds = useMemo(
    () => new Set(activeInstances.map((a) => a.indicatorId)),
    [activeInstances]
  );

  const filteredCommunity = useMemo(() => {
    const q = search.trim().toLowerCase();
    return communityIndicators.filter((ind) => {
      if (typeFilter === 'overlay' && !ind.overlay) return false;
      if (typeFilter === 'oscillator' && ind.overlay) return false;
      if (!q) return true;
      return (
        ind.name.toLowerCase().includes(q) ||
        ind.shortName.toLowerCase().includes(q) ||
        ind.author.toLowerCase().includes(q) ||
        ind.description.toLowerCase().includes(q) ||
        ind.category.toLowerCase().includes(q)
      );
    });
  }, [communityIndicators, search, typeFilter]);

  const handleFileUpload = async (file: File) => {
    try {
      const { sourceCode } = await readPineScriptFile(file);
      setImportCode(sourceCode);
      setImportError(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read file');
    }
  };

  const handleImportSubmit = (addToChart: boolean) => {
    const trimmed = importCode.trim();
    if (!trimmed) {
      setImportError('Paste TradingView Pine Script source code or upload a .pine file first.');
      return;
    }
    const meta = parseMetadata(trimmed);
    const id = `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const saved: SavedIndicator = {
      id,
      name: meta.title || 'Custom Pine Indicator',
      shortName: meta.shortTitle || meta.title || 'Custom',
      author: 'Imported',
      description:
        importDescription.trim() ||
        `Imported Pine Script v${meta.version} ${meta.overlay ? 'overlay' : 'oscillator'} indicator`,
      category: meta.overlay ? 'Overlay' : 'Oscillator',
      overlay: meta.overlay,
      sourceCode: trimmed,
      isBuiltIn: false,
      createdAt: Date.now(),
    };
    onSaveUserIndicator(saved, addToChart);
    setImportCode('');
    setImportDescription('');
    setTvUrl('');
    setImportError(null);
    if (addToChart) {
      onClose();
    } else {
      setActiveTab('my');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 safe-top safe-bottom bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-[#131722] border border-[#2a2e39] rounded-xl shadow-2xl shadow-black/75 overflow-hidden flex flex-col max-h-[90dvh] sm:max-h-[86dvh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Indicator Library & Pine Script Importer"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-[#2a2e39] bg-[#161b26]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-100 truncate">
                Indicators & Pine Script Importer
              </h2>
              <p className="hidden sm:block text-[11px] text-slate-400">
                Run TradingView Pine Script v4/v5/v6 community indicators directly on live memecoin charts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#1e222d] transition-colors cursor-pointer shrink-0"
            aria-label="Close indicator library"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-2.5 sm:px-5 pt-2 sm:pt-2.5 border-b border-[#2a2e39] bg-[#131722] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'import'
                ? 'border-indigo-500 text-indigo-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Import Pine Script</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('community')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'community'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Community Scripts</span>
            <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded-full bg-[#1e222d] text-slate-400">
              {communityIndicators.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('my')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'my'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>My Imported Scripts</span>
            <span className="font-mono-num text-[10px] px-1.5 py-0.2 rounded-full bg-[#1e222d] text-slate-400">
              {userIndicators.length}
            </span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5">
          {activeTab === 'import' && (
            <div className="space-y-4">
              {/* TradingView URL Helper + Sample Loader */}
              <div className="p-3 rounded-lg bg-[#0f131c] border border-[#2a2e39] flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={tvUrl}
                    onChange={(e) => setTvUrl(e.target.value)}
                    placeholder="Optional: Paste TradingView script URL (open its 'Source code' tab & copy code below)"
                    className="flex-1 bg-transparent text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setImportCode(SAMPLE_IMPORT_TEMPLATE);
                      setImportError(null);
                    }}
                    className="px-2.5 py-1 rounded-md bg-[#1e222d] hover:bg-[#272c3a] border border-[#2a2e39] text-[11px] font-medium text-cyan-300 transition-colors cursor-pointer"
                  >
                    Load Sample Template
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1e222d] hover:bg-[#272c3a] border border-[#2a2e39] text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
                  >
                    <FileUp className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Upload .pine</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pine,.txt,.pinescript"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFileUpload(f);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              {/* Code Textarea with Drag & Drop */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFileUpload(f);
                }}
                className={`relative rounded-lg border transition-colors ${
                  isDragging
                    ? 'border-indigo-400 bg-indigo-500/10'
                    : 'border-[#2a2e39] bg-[#0b0e14]'
                }`}
              >
                <textarea
                  value={importCode}
                  onChange={(e) => {
                    setImportCode(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  rows={11}
                  spellCheck={false}
                  data-testid="import-pine-textarea"
                  placeholder={`//@version=5\nindicator("My TradingView Indicator", overlay=true)\n// Paste any TradingView Pine Script v4/v5/v6 source code here, or drag & drop a .pine file...`}
                  className="w-full bg-transparent p-3.5 font-mono-num text-xs leading-relaxed text-slate-100 placeholder:text-slate-600 focus:outline-none resize-y"
                />
              </div>

              {/* Live Metadata Preview */}
              {parsedPreview && (
                <div className="p-3 rounded-lg bg-[#161b26] border border-[#2a2e39] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-400">Detected:</span>
                    <span className="font-bold text-slate-100">{parsedPreview.title}</span>
                    <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      Pine v{parsedPreview.version}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        parsedPreview.overlay
                          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {parsedPreview.overlay ? 'Chart Overlay' : 'Lower Oscillator'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono-num">
                    {parsedPreview.inputs.length} configurable input
                    {parsedPreview.inputs.length === 1 ? '' : 's'}
                  </span>
                </div>
              )}

              {importError && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{importError}</span>
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-1">
                <input
                  type="text"
                  value={importDescription}
                  onChange={(e) => setImportDescription(e.target.value)}
                  placeholder="Optional note / description..."
                  className="w-full sm:flex-1 sm:max-w-sm bg-[#0b0e14] border border-[#2a2e39] focus:border-indigo-500 rounded-md px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleImportSubmit(false)}
                    className="px-3.5 py-2 rounded-md bg-[#1e222d] hover:bg-[#272c3a] border border-[#2a2e39] text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                  >
                    Save to Library
                  </button>
                  <button
                    type="button"
                    onClick={() => handleImportSubmit(true)}
                    data-testid="import-and-add-btn"
                    className="flex items-center gap-1.5 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Import & Add to Chart</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'community' && (
            <div className="space-y-4">
              {/* Search + Filter */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0b0e14] border border-[#2a2e39] focus-within:border-cyan-500/60">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter TradingView community scripts by name, author, or style..."
                    className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-center bg-[#0b0e14] border border-[#2a2e39] rounded-lg p-0.5 shrink-0">
                  {(['all', 'overlay', 'oscillator'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTypeFilter(f)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                        typeFilter === f
                          ? 'bg-[#1e222d] text-slate-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Community Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredCommunity.map((ind) => {
                  const isAdded = activeIndicatorIds.has(ind.id);
                  return (
                    <div
                      key={ind.id}
                      className="p-3.5 rounded-lg bg-[#161b26] border border-[#2a2e39] hover:border-slate-600/80 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-bold text-slate-100">{ind.name}</h3>
                            <p className="text-[11px] text-slate-400">by {ind.author}</p>
                          </div>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                              ind.overlay
                                ? 'bg-cyan-500/12 text-cyan-300 border-cyan-500/30'
                                : 'bg-amber-500/12 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {ind.overlay ? 'Overlay' : 'Oscillator'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">
                          {ind.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2a2e39]/70">
                        <button
                          type="button"
                          onClick={() => {
                            onInspectInEditor(ind);
                            onClose();
                          }}
                          className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          <span>Inspect / Fork Code</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddIndicatorToChart(ind)}
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                            isAdded
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Added · Add Copy</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" />
                              <span>Add to Chart</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'my' && (
            <div className="space-y-3">
              {userIndicators.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm text-slate-400">
                    You haven&apos;t imported any custom Pine Scripts yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('import')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Import Your First Pine Script</span>
                  </button>
                </div>
              ) : (
                userIndicators.map((ind) => {
                  const isAdded = activeIndicatorIds.has(ind.id);
                  return (
                    <div
                      key={ind.id}
                      className="p-3.5 rounded-lg bg-[#161b26] border border-[#2a2e39] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {ind.name}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                              ind.overlay
                                ? 'bg-cyan-500/12 text-cyan-300 border-cyan-500/30'
                                : 'bg-amber-500/12 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {ind.overlay ? 'Overlay' : 'Oscillator'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">
                          {ind.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onInspectInEditor(ind);
                            onClose();
                          }}
                          className="p-1.5 rounded-md bg-[#1e222d] hover:bg-[#272c3a] text-slate-300 hover:text-emerald-300 border border-[#2a2e39] cursor-pointer"
                          title="Edit in Pine Editor"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => exportPineScriptFile(ind.name, ind.sourceCode)}
                          className="p-1.5 rounded-md bg-[#1e222d] hover:bg-[#272c3a] text-slate-300 hover:text-cyan-300 border border-[#2a2e39] cursor-pointer"
                          title="Export .pine file"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteUserIndicator(ind.id)}
                          className="p-1.5 rounded-md bg-[#1e222d] hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-[#2a2e39] cursor-pointer"
                          title="Delete indicator"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddIndicatorToChart(ind)}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          {isAdded ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{isAdded ? 'Added' : 'Add to Chart'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
