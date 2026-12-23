import { useState, type FormEvent } from 'react';
import { Activity, ArrowLeft, Download, LogOut, Search, Server, Settings, X } from 'lucide-react';
import { usePwaInstall } from '../lib/pwa';
import type { AuthUser, ClientProbeResult } from '../types';

interface TopNavProps {
  user: AuthUser;
  probe: ClientProbeResult | null;
  canGoBack: boolean;
  showProbe: boolean;
  showConsole: boolean;
  onBack: () => void;
  onGoHome: () => void;
  onSearch: (query: string) => void;
  onOpenProbe: () => void;
  onOpenConsole: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function TopNav({
  user,
  probe,
  canGoBack,
  showProbe,
  showConsole,
  onBack,
  onGoHome,
  onSearch,
  onOpenProbe,
  onOpenConsole,
  onOpenSettings,
  onLogout,
}: TopNavProps) {
  const [query, setQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { isStandalone, canInstallPrompt, triggerInstall } = usePwaInstall();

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
      setMobileSearchOpen(false);
    }
  };

  return (
    <header className="safe-top sticky top-0 z-30 border-b border-white/10 bg-[#090d16]/75 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-2.5 px-3.5 py-2.5 sm:gap-4 sm:px-4 sm:py-3 md:px-8">
        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          {canGoBack ? (
            <>
              <button
                type="button"
                onClick={onBack}
                className="vc-btn-glass inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 text-sm font-semibold text-white sm:px-3.5"
              >
                <ArrowLeft className="h-4 w-4 text-sky-400" />
                <span>返回</span>
              </button>

              <span className="hidden h-5 w-px bg-white/15 sm:block" />

              <button
                type="button"
                onClick={onGoHome}
                title="回到首页"
                className="hidden items-center gap-2 rounded-xl px-2 py-1 text-left transition hover:bg-white/10 sm:flex"
              >
                <img
                  src="/logo-icon.png"
                  alt="VeloCine"
                  className="h-8 w-8 shrink-0 drop-shadow-[0_2px_10px_rgba(56,189,248,0.2)]"
                />
                <span className="text-sm font-bold tracking-tight text-slate-200">VeloCine</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center gap-2 rounded-xl py-1 pr-1.5 text-left transition hover:bg-white/10 sm:gap-2.5 sm:pr-2"
            >
              <img
                src="/logo-icon.png"
                alt="VeloCine"
                className="h-8 w-8 shrink-0 drop-shadow-[0_2px_10px_rgba(56,189,248,0.2)] sm:h-9 sm:w-9"
              />
              <span className="text-base font-bold tracking-tight text-white sm:text-lg">
                VeloCine
              </span>
            </button>
          )}
        </div>

        {/* Desktop / Tablet inline search */}
        <form onSubmit={handleSubmit} className="relative hidden max-w-md flex-1 sm:block">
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

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Mobile search trigger */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label="搜索"
            className={`vc-btn-icon inline-flex h-10 w-10 items-center justify-center rounded-xl border sm:hidden ${
              mobileSearchOpen
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                : 'border-white/10 bg-white/5 text-slate-200'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Optional one-click PWA install button */}
          {canInstallPrompt && !isStandalone && (
            <button
              type="button"
              onClick={() => triggerInstall()}
              title="安装到主屏幕 / 桌面"
              className="vc-btn-icon inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 sm:h-11 sm:w-11"
            >
              <Download className="h-4 w-4" />
            </button>
          )}

          {showProbe && (
            <button
              type="button"
              onClick={onOpenProbe}
              title="浏览器解码自检"
              className="vc-btn-glass inline-flex h-10 w-10 items-center justify-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/15 text-sm font-medium text-sky-200 hover:bg-sky-500/25 sm:h-11 sm:w-auto sm:px-3.5"
            >
              <Activity className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">解码自检</span>
              <span className="hidden rounded-md bg-black/30 px-2 py-0.5 text-xs text-sky-300 lg:inline-flex">
                {probeBadge}
              </span>
            </button>
          )}

          {showConsole && (
            <button
              type="button"
              onClick={onOpenConsole}
              title="Emby 控制台"
              className="vc-btn-glass inline-flex h-10 w-10 items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-sm font-medium text-emerald-200 hover:bg-emerald-500/25 sm:h-11 sm:w-auto sm:px-3"
            >
              <Server className="h-4 w-4 text-emerald-400" />
              <span className="hidden md:inline">控制台</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            title="播放与弹幕设置"
            className="vc-btn-glass inline-flex h-10 w-10 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 text-sm font-medium text-slate-200 hover:bg-white/15 sm:h-11 sm:w-auto sm:px-3"
          >
            <Settings className="h-4 w-4 text-slate-300" />
            <span className="hidden md:inline">设置</span>
          </button>

          <div className="hidden h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-slate-200 sm:flex">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="max-w-[90px] truncate">{user.name}</span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="退出登录"
            className="vc-btn-icon inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:border-rose-400/50 hover:bg-rose-500/20 hover:text-rose-200 sm:h-11 sm:w-11"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mobile expandable search bar */}
      {mobileSearchOpen && (
        <div className="border-t border-white/10 px-3.5 py-2.5 sm:hidden">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索片名、剧集..."
                className="h-10 w-full rounded-xl border border-white/15 bg-white/10 pl-9 pr-9 text-sm text-white placeholder-slate-400 outline-none focus:border-sky-500/60"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMobileSearchOpen(false)}
              className="h-10 shrink-0 rounded-xl px-2.5 text-sm font-medium text-slate-300"
            >
              取消
            </button>
          </form>
        </div>
      )}
    </header>
  );
}
