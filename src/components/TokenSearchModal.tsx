import React, { useEffect, useRef, useState } from 'react';
import { Clock, Loader2, Search, Star, TrendingUp, X } from 'lucide-react';
import type { TokenPair } from '../types/chart';
import type { RecentTokenEntry } from '../services/storage';
import { searchMemecoins } from '../services/marketData';
import {
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRelativeTime,
  getChainBadge,
} from './TopBar';

interface TokenSearchModalProps {
  isOpen: boolean;
  selectedPair: TokenPair;
  popularPairs: TokenPair[];
  watchlist: TokenPair[];
  recentTokens: RecentTokenEntry[];
  onSelectPair: (pair: TokenPair) => void;
  onToggleWatchlist: (pair: TokenPair) => void;
  onRemoveRecentToken: (pairAddress: string) => void;
  onClearRecentTokens: () => void;
  onClose: () => void;
}

export const TokenSearchModal: React.FC<TokenSearchModalProps> = ({
  isOpen,
  selectedPair,
  popularPairs,
  watchlist,
  recentTokens,
  onSelectPair,
  onToggleWatchlist,
  onRemoveRecentToken,
  onClearRecentTokens,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TokenPair[]>(popularPairs);
  const [isSearching, setIsSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setResults(popularPairs);
    const t = setTimeout(() => inputRef.current?.focus(), 40);
    return () => clearTimeout(t);
  }, [isOpen, popularPairs]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(popularPairs);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const pairs = await searchMemecoins(trimmed);
        if (!cancelled) {
          setResults(pairs);
        }
      } finally {
        if (!cancelled) {
          setIsSearching(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen, popularPairs]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const watchlistSet = new Set(watchlist.map((p) => p.pairAddress.toLowerCase()));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-3 sm:pt-14 px-2 sm:px-4 pb-3 safe-top safe-bottom bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#131722] border border-[#2a2e39] rounded-xl shadow-2xl shadow-black/70 overflow-hidden flex flex-col max-h-[88dvh] sm:max-h-[80dvh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Search Memecoins"
      >
        {/* Search Header */}
        <div className="flex items-center gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[#2a2e39] bg-[#161b26]">
          {isSearching ? (
            <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
          )}
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol, name, or address..."
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-slate-400 hover:text-slate-200 px-1.5 py-0.5 rounded bg-[#1e222d] cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#1e222d] transition-colors cursor-pointer"
            aria-label="Close token search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Recently Viewed Section (shown when search box is empty) */}
        {!query.trim() && recentTokens.length > 0 && (
          <div className="px-4 py-2.5 bg-[#10141e] border-b border-[#2a2e39] space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-slate-300">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span>Recently Viewed</span>
              </div>
              <button
                type="button"
                onClick={onClearRecentTokens}
                className="text-[11px] text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {recentTokens.slice(0, 10).map((entry) => {
                const { pair, viewedAt } = entry;
                const badge = getChainBadge(pair.chainId);
                const isUp = pair.priceChange24h >= 0;
                const isCurrent =
                  pair.pairAddress.toLowerCase() ===
                  selectedPair.pairAddress.toLowerCase();
                return (
                  <div
                    key={`recent-${pair.chainId}:${pair.pairAddress}`}
                    onClick={() => {
                      onSelectPair(pair);
                      onClose();
                    }}
                    className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-indigo-500/15 border-indigo-500/40 text-slate-100'
                        : 'bg-[#1a1f2b] hover:bg-[#232938] border-[#2a2e39] text-slate-200'
                    }`}
                    title={`${pair.baseToken.name} · viewed ${formatRelativeTime(viewedAt)}`}
                  >
                    <span className="font-bold">{pair.baseToken.symbol}</span>
                    <span
                      className={`text-[9px] font-semibold px-1 py-0.5 rounded border leading-none ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span
                      className={`font-mono-num text-[10px] font-semibold ${
                        isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'
                      }`}
                    >
                      {formatPercent(pair.priceChange24h)}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {formatRelativeTime(viewedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveRecentToken(pair.pairAddress);
                      }}
                      className="p-0.5 -mr-1 rounded text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                      aria-label={`Remove ${pair.baseToken.symbol} from recent`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Section Subtitle */}
        <div className="px-3 sm:px-4 py-2 bg-[#0f131c] border-b border-[#2a2e39] flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5 min-w-0">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="font-medium text-slate-300 truncate">
              {query.trim() ? `Search results for "${query.trim()}"` : 'Trending Memecoins'}
            </span>
          </div>
          <span className="hidden sm:inline shrink-0">Live DexScreener search · Press ESC to close</span>
        </div>

        {/* Column Headers */}
        <div className="grid grid-cols-[24px_1fr_auto_auto] md:grid-cols-[28px_1.6fr_0.9fr_0.8fr_0.85fr_0.85fr_0.85fr] gap-2 px-3 sm:px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 border-b border-[#2a2e39]/80 bg-[#131722]">
          <span />
          <span>Token / DEX</span>
          <span className="text-right">Price</span>
          <span className="hidden md:block text-right">24h %</span>
          <span className="text-right">MCAP</span>
          <span className="hidden md:block text-right">Liquidity</span>
          <span className="hidden md:block text-right">24h Vol</span>
        </div>

        {/* Token Rows */}
        <div className="overflow-y-auto overscroll-contain divide-y divide-[#2a2e39]/50">
          {results.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-slate-500">
              No memecoin pairs found. Try a ticker like PEPE, WIF, BONK, or paste a contract address.
            </div>
          ) : (
            results.map((pair) => {
              const badge = getChainBadge(pair.chainId);
              const isSelected =
                pair.pairAddress.toLowerCase() === selectedPair.pairAddress.toLowerCase();
              const isStarred = watchlistSet.has(pair.pairAddress.toLowerCase());
              const isUp = pair.priceChange24h >= 0;

              return (
                <div
                  key={`${pair.chainId}:${pair.pairAddress}`}
                  onClick={() => {
                    onSelectPair(pair);
                    onClose();
                  }}
                  className={`grid grid-cols-[24px_1fr_auto_auto] md:grid-cols-[28px_1.6fr_0.9fr_0.8fr_0.85fr_0.85fr_0.85fr] gap-2 items-center px-3 sm:px-4 py-2.5 text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-500/12 border-l-2 border-l-indigo-400'
                      : 'hover:bg-[#1e222d]/80 active:bg-[#252b3b]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(pair);
                    }}
                    className="p-0.5 text-slate-500 hover:text-amber-400 transition-colors cursor-pointer"
                    title={isStarred ? 'Remove from watchlist' : 'Add to watchlist'}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        isStarred ? 'fill-amber-400 text-amber-400' : ''
                      }`}
                    />
                  </button>

                  <div className="min-w-0 flex items-center gap-2">
                    {pair.logoUrl ? (
                      <img
                        src={pair.logoUrl}
                        alt={pair.baseToken.symbol}
                        className="w-6 h-6 rounded-full object-cover bg-[#1e222d] border border-[#2a2e39] shrink-0"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-[#1e222d] border border-[#2a2e39] flex items-center justify-center text-[10px] font-bold text-slate-300 shrink-0">
                        {pair.baseToken.symbol.slice(0, 2)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-100 truncate">
                          {pair.baseToken.symbol}
                        </span>
                        <span className="hidden sm:inline text-[11px] text-slate-500">
                          /{pair.quoteToken.symbol}
                        </span>
                        <span
                          className={`text-[9px] font-semibold px-1 py-0.5 rounded border leading-none shrink-0 ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {pair.baseToken.name} · {pair.dexId}
                      </div>
                    </div>
                  </div>

                  <div className="text-right font-mono-num">
                    <div className="font-medium text-slate-100">
                      {formatPrice(pair.priceUsd)}
                    </div>
                    <div
                      className={`md:hidden text-[10px] font-semibold ${
                        isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'
                      }`}
                    >
                      {formatPercent(pair.priceChange24h)}
                    </div>
                  </div>

                  <div
                    className={`hidden md:block text-right font-mono-num font-semibold ${
                      isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'
                    }`}
                  >
                    {formatPercent(pair.priceChange24h)}
                  </div>

                  <div className="text-right font-mono-num text-slate-200">
                    {formatCompactUsd(pair.marketCap || pair.fdv)}
                  </div>

                  <div className="hidden md:block text-right font-mono-num text-slate-300">
                    {formatCompactUsd(pair.liquidityUsd)}
                  </div>

                  <div className="hidden md:block text-right font-mono-num text-slate-300">
                    {formatCompactUsd(pair.volume24h)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
