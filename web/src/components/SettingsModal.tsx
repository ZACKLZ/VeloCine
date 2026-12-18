import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageSquareText,
  Save,
  Settings,
  Sliders,
  Sparkles,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { saveDanmuDisplaySettings, setPreferredSourceType } from '../lib/mediaSource';
import type {
  AudioLangPref,
  DanmuDisplaySettings,
  DanmuSourceMode,
  PreferredSourceType,
  ServerDefaults,
  SubtitleLangPref,
  UserPreferences,
} from '../types';

interface SettingsModalProps {
  open: boolean;
  username: string;
  preferences: UserPreferences;
  serverDefaults: ServerDefaults;
  danmuDisplay: DanmuDisplaySettings;
  onSaved: (nextPrefs: UserPreferences, nextServerDefaults: ServerDefaults, nextDisplay: DanmuDisplaySettings) => void;
  onClose: () => void;
}

const SUBTITLE_OPTIONS: Array<{ value: SubtitleLangPref; label: string }> = [
  { value: 'zh', label: '中文优先' },
  { value: 'zh_en', label: '双语/中英优先' },
  { value: 'en', label: '英文优先' },
  { value: 'ja', label: '日文优先' },
  { value: 'default', label: '跟随 Emby 默认' },
  { value: 'off', label: '默认关闭字幕' },
];

const AUDIO_OPTIONS: Array<{ value: AudioLangPref; label: string }> = [
  { value: 'default', label: '跟随 Emby 默认' },
  { value: 'zh', label: '中文/国粤语优先' },
  { value: 'en', label: '英语优先' },
  { value: 'ja', label: '日语优先' },
  { value: 'ko', label: '韩语优先' },
];

export function SettingsModal({
  open,
  username,
  preferences,
  serverDefaults,
  danmuDisplay,
  onSaved,
  onClose,
}: SettingsModalProps) {
  const [draftPrefs, setDraftPrefs] = useState<UserPreferences>(preferences);
  const [draftDisplay, setDraftDisplay] = useState<DanmuDisplaySettings>(danmuDisplay);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const [testingDanmu, setTestingDanmu] = useState(false);
  const [danmuTestResult, setDanmuTestResult] = useState<{
    ok: boolean;
    latencyMs?: number;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setDraftPrefs(preferences);
      setDraftDisplay(danmuDisplay);
      setSaveError(null);
      setSaveSuccess(false);
      setDanmuTestResult(null);
    }
  }, [open, preferences, danmuDisplay]);

  if (!open) return null;

  const handleTestDanmu = async () => {
    setTestingDanmu(true);
    setDanmuTestResult(null);
    try {
      const mode = draftPrefs.danmuSourceMode === 'custom' ? 'custom' : 'server';
      const res = await api.testDanmu({
        mode,
        url: mode === 'custom' ? draftPrefs.customDanmuApiUrl : undefined,
        token: mode === 'custom' ? draftPrefs.customDanmuApiToken : undefined,
      });
      setDanmuTestResult(res);
    } catch (err) {
      setDanmuTestResult({
        ok: false,
        error: err instanceof Error ? err.message : '测试失败',
      });
    } finally {
      setTestingDanmu(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);
    try {
      const res = await api.updatePreferences(draftPrefs);
      setPreferredSourceType(res.preferences.preferredSourceType);
      saveDanmuDisplaySettings(draftDisplay);
      onSaved(res.preferences, res.serverDefaults, draftDisplay);
      setSaveSuccess(true);
      setTimeout(() => {
        onClose();
      }, 450);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : '保存设置失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm md:p-6">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0f1624] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">播放与弹幕设置</h2>
              <p className="text-xs text-slate-400">
                账号偏好随 Emby 账号（{username}）跨设备同步，弹幕外观保存在当前设备
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="vc-btn-icon flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 text-slate-300 hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Section 1: Playback Preferences */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sliders className="h-4 w-4 text-sky-400" />
                <span>播放默认偏好</span>
              </div>
              <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                跨设备同步
              </span>
            </div>

            {/* Preferred source */}
            <div className="space-y-2">
              <div className="text-xs text-slate-400">默认片源版本（多版本共存时优先选用）</div>
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    { value: 'strm', title: 'STRM 直链优先', desc: '不占家庭上行带宽' },
                    { value: 'local', title: 'NAS 本地文件优先', desc: '局域网/公网直出原文件' },
                  ] as Array<{ value: PreferredSourceType; title: string; desc: string }>
                ).map((opt) => {
                  const active = draftPrefs.preferredSourceType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setDraftPrefs((p) => ({ ...p, preferredSourceType: opt.value }))
                      }
                      className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                        active
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <span className="text-xs font-semibold">{opt.title}</span>
                      <span className="mt-0.5 text-[11px] text-slate-400">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Subtitle Language */}
            <div className="space-y-2">
              <div className="text-xs text-slate-400">默认字幕语言</div>
              <div className="flex flex-wrap gap-2">
                {SUBTITLE_OPTIONS.map((opt) => {
                  const active = draftPrefs.defaultSubtitleLang === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setDraftPrefs((p) => ({ ...p, defaultSubtitleLang: opt.value }))
                      }
                      className={`h-10 rounded-xl border px-3.5 text-xs font-medium transition ${
                        active
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Audio Language */}
            <div className="space-y-2">
              <div className="text-xs text-slate-400">默认音轨语言（多音轨时优先匹配）</div>
              <div className="flex flex-wrap gap-2">
                {AUDIO_OPTIONS.map((opt) => {
                  const active = draftPrefs.defaultAudioLang === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setDraftPrefs((p) => ({ ...p, defaultAudioLang: opt.value }))
                      }
                      className={`h-10 rounded-xl border px-3.5 text-xs font-medium transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-white'
                          : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 2: Danmu API Configuration */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <MessageSquareText className="h-4 w-4 text-emerald-400" />
                <span>弹幕接口配置</span>
              </div>
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                后端统一代理 · 跨设备同步
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    value: 'server',
                    title: '跟随服务器默认',
                    badge: serverDefaults.danmuConfigured ? '已配置' : '未配置',
                    badgeOk: serverDefaults.danmuConfigured,
                  },
                  {
                    value: 'custom',
                    title: '自定义弹幕 API',
                    badge: '个人独立源',
                    badgeOk: true,
                  },
                  {
                    value: 'off',
                    title: '关闭弹幕功能',
                    badge: '不拉取弹幕',
                    badgeOk: false,
                  },
                ] as Array<{
                  value: DanmuSourceMode;
                  title: string;
                  badge: string;
                  badgeOk: boolean;
                }>
              ).map((opt) => {
                const active = draftPrefs.danmuSourceMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setDanmuTestResult(null);
                      setDraftPrefs((p) => ({ ...p, danmuSourceMode: opt.value }));
                    }}
                    className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.title}</span>
                    <span
                      className={`mt-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        opt.badgeOk
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {opt.badge}
                    </span>
                  </button>
                );
              })}
            </div>

            {draftPrefs.danmuSourceMode === 'custom' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">
                    弹幕 API 地址（支持 danmu_api / 弹弹play v2 协议）
                  </label>
                  <input
                    type="url"
                    value={draftPrefs.customDanmuApiUrl}
                    onChange={(e) =>
                      setDraftPrefs((p) => ({ ...p, customDanmuApiUrl: e.target.value }))
                    }
                    placeholder="http://DanMu_API:9321 或 https://..."
                    className="h-11 w-full rounded-xl border border-white/15 bg-black/40 px-3 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs text-slate-400">
                    访问 Token（可选，无鉴权留空）
                  </label>
                  <input
                    type="text"
                    value={draftPrefs.customDanmuApiToken}
                    onChange={(e) =>
                      setDraftPrefs((p) => ({ ...p, customDanmuApiToken: e.target.value }))
                    }
                    placeholder="留空或填写 API Token"
                    className="h-11 w-full rounded-xl border border-white/15 bg-black/40 px-3 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            )}

            {draftPrefs.danmuSourceMode !== 'off' && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={draftPrefs.danmuEnabledByDefault}
                    onChange={(e) =>
                      setDraftPrefs((p) => ({ ...p, danmuEnabledByDefault: e.target.checked }))
                    }
                    className="h-4 w-4 rounded accent-sky-400"
                  />
                  <span>开始播放时默认开启弹幕显示</span>
                </label>

                <button
                  type="button"
                  onClick={handleTestDanmu}
                  disabled={testingDanmu}
                  className="vc-btn-glass inline-flex h-10 items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  {testingDanmu ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wifi className="h-3.5 w-3.5" />
                  )}
                  <span>{testingDanmu ? '测试中...' : '测试弹幕连接'}</span>
                </button>
              </div>
            )}

            {danmuTestResult && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                  danmuTestResult.ok
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                    : 'border-rose-500/35 bg-rose-500/15 text-rose-200'
                }`}
              >
                {danmuTestResult.ok ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>连接成功（延迟 {danmuTestResult.latencyMs} ms）</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 shrink-0" />
                    <span>连接失败：{danmuTestResult.error || '未知错误'}</span>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Section 3: Local Device Danmu Display Style */}
          <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>本机弹幕样式</span>
              </div>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-slate-300">
                当前设备独立保存
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-xs text-slate-400">不透明度</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([0.5, 0.75, 0.9, 1] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDraftDisplay((d) => ({ ...d, opacity: val }))}
                      className={`h-9 rounded-lg text-xs font-medium ${
                        draftDisplay.opacity === val
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-black/30 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {Math.round(val * 100)}%
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs text-slate-400">弹幕字号</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 'sm', label: '小' },
                      { value: 'md', label: '中' },
                      { value: 'lg', label: '大' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraftDisplay((d) => ({ ...d, fontSize: opt.value }))}
                      className={`h-9 rounded-lg text-xs font-medium ${
                        draftDisplay.fontSize === opt.value
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-black/30 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs text-slate-400">显示区域</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 0.25, label: '顶部 25%' },
                      { value: 0.5, label: '顶部 50%' },
                      { value: 1, label: '全屏' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraftDisplay((d) => ({ ...d, area: opt.value }))}
                      className={`h-9 rounded-lg text-xs font-medium ${
                        draftDisplay.area === opt.value
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-black/30 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs text-slate-400">滚动速度与密度</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 'slow', label: '慢速' },
                      { value: 'normal', label: '适中' },
                      { value: 'fast', label: '快速' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraftDisplay((d) => ({ ...d, speed: opt.value }))}
                      className={`h-9 rounded-lg text-xs font-medium ${
                        draftDisplay.speed === opt.value
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-black/30 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="mb-1.5 text-xs text-slate-400">同屏弹幕密度</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 'low', label: '简洁（车机推荐）' },
                      { value: 'normal', label: '标准' },
                      { value: 'full', label: '完整' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraftDisplay((d) => ({ ...d, density: opt.value }))}
                      className={`h-9 rounded-lg text-xs font-medium ${
                        draftDisplay.density === opt.value
                          ? 'bg-sky-500 text-slate-950 font-bold'
                          : 'bg-black/30 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-black/25 px-5 py-4">
          <div className="text-xs">
            {saveError && <span className="text-rose-300">{saveError}</span>}
            {saveSuccess && <span className="text-emerald-300">设置已保存</span>}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-medium text-slate-300 hover:bg-white/10"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="vc-btn-primary inline-flex h-11 items-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>{saving ? '保存中...' : '保存设置'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
