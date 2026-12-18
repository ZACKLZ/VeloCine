import { useState, type FormEvent } from 'react';
import { Activity, ArrowLeft, Home, LogOut, Search, X } from 'lucide-react';
import type { AuthUser, ClientProbeResult } from '../types';

interface TopNavProps {
  user: AuthUser;
  probe: ClientProbeResult | null;
  canGoBack: boolean;
  historyDepth: number;
  onBack: () => void;
  onGoHome: () => void;
  onSearch: (query: string) => void;
  onOpenProbe: () => void;
  onLogout: () => void;
}

export function TopNav({
  user,
  probe,
  canGoBack,
  historyDepth,
  onBack,
  onGoHome,
  onSearch,
  onOpenProbe,
  onLogout,
}: TopNavProps) {
  const [query, setQuery] = useState('');

  const hevcSupported = probe?.codecs.hevc8?.supported;
  const probeBadge = !probe
    ? '未自检'
    : hevcSupported
      ? 'H264+H265'
      : '仅H264直链';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      onSearch(query.trim());
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090d16]/75 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 md:px-6">
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-white/10"
          >
            <img
              src="/logo-icon.png"
              alt="VeloCine"
              className="h-10 w-10 rounded-xl shadow-lg shadow-amber-500/15"
            />
            <div className="hidden sm:block">
              <div className="text-base font-bold tracking-tight text-white">VeloCine</div>
              <div className="text-[11px] text-slate-400">车机影视</div>
            </div>
          </button>

          {canGoBack && (
            <div className="flex items-center gap-1.5 pl-1">
              <button
                type="button"
                onClick={onBack}
                className="vc-btn-glass inline-flex h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 text-sm font-semibold text-white"
              >
                <ArrowLeft className="h-4 w-4 text-sky-400" />
                <span>返回</span>
              </button>

              {historyDepth > 1 && (
                <button
                  type="button"
                  onClick={onGoHome}
                  title="回到首页"
                  className="vc-btn-glass hidden md:inline-flex h-11 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-medium text-slate-200"
                >
                  <Home className="h-4 w-4 text-slate-300" />
                  <span>首页</span>
                </button>
              )}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索片名、剧集..."
            className="h-11 w-full rounded-xl border border-white/10 bg-white/5 pl-10 pr-10 text-sm text-white placeholder-slate-400 outline-none transition focus:border-sky-500/60 focus:bg-white/10"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="vc-btn-icon absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </form>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenProbe}
            className="vc-btn-glass inline-flex h-11 items-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/15 px-3.5 text-sm font-medium text-sky-200 hover:bg-sky-500/25"
          >
            <Activity className="h-4 w-4 text-sky-400" />
            <span>车机自检</span>
            <span className="hidden lg:inline-flex rounded-md bg-black/30 px-2 py-0.5 text-xs text-sky-300">
              {probeBadge}
            </span>
          </button>

          <div className="hidden sm:flex h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-slate-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="max-w-[90px] truncate">{user.name}</span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="退出登录"
            className="vc-btn-icon inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:border-rose-400/50 hover:bg-rose-500/20 hover:text-rose-200"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
