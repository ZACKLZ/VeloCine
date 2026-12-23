import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Server, User } from 'lucide-react';
import { api } from '../lib/api';
import type { AuthUser } from '../types';

interface LoginPageProps {
  onSuccess: (user: AuthUser) => void;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [serverName, setServerName] = useState('Emby 影库');
  const [serverOk, setServerOk] = useState<boolean | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getServerInfo()
      .then((info) => {
        setServerName(info.serverName || 'Emby 影库');
        setServerOk(true);
      })
      .catch(() => {
        setServerOk(false);
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError('请输入 Emby 用户名');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.login(username.trim(), password);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="safe-top safe-bottom relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#090d16] p-4">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[640px] -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-500/15 via-sky-500/15 to-cyan-500/10 blur-3xl" />

      <div className="relative w-full max-w-md rounded-3xl border border-white/10 bg-[#0f172a]/85 p-6 shadow-2xl backdrop-blur-2xl sm:p-8">
        <div className="flex items-center gap-4">
          <img
            src="/logo-icon.png"
            alt="VeloCine"
            className="h-14 w-14 shrink-0 drop-shadow-[0_4px_16px_rgba(56,189,248,0.22)]"
          />
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">VeloCine</h1>
            <p className="mt-0.5 text-xs text-slate-400">免安装 Emby Web 客户端</p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <Server className="h-4 w-4 text-sky-400" />
            <span className="font-medium">{serverName}</span>
          </div>
          <span
            className={`rounded-md px-2 py-0.5 font-medium ${
              serverOk === true
                ? 'bg-emerald-500/20 text-emerald-300'
                : serverOk === false
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-white/10 text-slate-400'
            }`}
          >
            {serverOk === true ? '连接正常' : serverOk === false ? '未连接' : '探测中...'}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Emby 账号</label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="输入你的 Emby 用户名"
                className="h-12 w-full rounded-xl border border-white/10 bg-white/5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition focus:border-sky-500 focus:bg-white/10"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">密码</label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="无密码可留空"
                className="h-12 w-full rounded-xl border border-white/10 bg-white/5 pl-10 pr-4 text-sm text-white placeholder-slate-500 outline-none transition focus:border-sky-500 focus:bg-white/10"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-cyan-400 text-sm font-bold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:brightness-110 disabled:opacity-50"
          >
            {loading ? '正在登录 Emby...' : '登录进入影院'}
          </button>
        </form>
      </div>
    </div>
  );
}
