import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, Moon, Sun } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { ModelConfig } from '../lib/models';
import type { UsageSummary, UserProfile } from '../types';

interface SettingsViewProps {
  profile: UserProfile;
  models: ModelConfig[];
  providers: { geminiAvailable: boolean; openRouterAvailable: boolean };
  theme: 'dark' | 'light';
  onThemeChange: (next: 'dark' | 'light') => void;
  onProfileUpdated: (user: UserProfile) => void;
  onSignOut: () => void;
}

export function SettingsView({
  profile,
  models,
  providers,
  theme,
  onThemeChange,
  onProfileUpdated,
  onSignOut,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [defaultModelId, setDefaultModelId] = useState(profile.defaultModelId);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState(false);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(true);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setDefaultModelId(profile.defaultModelId);
  }, [profile]);

  useEffect(() => {
    let active = true;
    async function loadUsage() {
      setLoadingUsage(true);
      try {
        const res = await authFetch('/api/usage');
        if (!res.ok) return;
        const data = (await res.json()) as UsageSummary;
        if (active) setUsage(data);
      } finally {
        if (active) setLoadingUsage(false);
      }
    }
    void loadUsage();
    return () => {
      active = false;
    };
  }, []);

  async function savePreferences(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNote(false);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          defaultModelId,
          themePreference: theme,
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onProfileUpdated(data.user);
        setSavedNote(true);
        setTimeout(() => setSavedNote(false), 2000);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings &amp; Usage
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Manage your profile, appearance, model defaults, and workspace token usage.
        </p>
      </div>

      {/* Profile & Preferences */}
      <form
        onSubmit={savePreferences}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-6 space-y-6"
      >
        <div className="grid sm:grid-cols-2 gap-5">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 space-y-1.5">
            <span>Display name</span>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 space-y-1.5">
            <span>Email address</span>
            <input
              type="email"
              readOnly
              value={profile.email}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-3 py-2 text-sm text-slate-500 dark:text-slate-400"
            />
          </label>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 space-y-1.5">
            <span>Default AI model</span>
            <select
              value={defaultModelId}
              onChange={(e) => setDefaultModelId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#141622] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {models.map((m) => {
                const disabled = m.provider === 'openrouter' && !providers.openRouterAvailable;
                return (
                  <option key={m.id} value={m.id} disabled={disabled}>
                    {m.label}
                  </option>
                );
              })}
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Appearance theme
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                className={`flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                  theme === 'dark'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                    : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                className={`flex-1 inline-flex items-center justify-center gap-2 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                  theme === 'light'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                    : 'border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Providers active: {providers.geminiAvailable ? 'Gemini API' : 'Gemini unavailable'}
            {' · '}
            {providers.openRouterAvailable ? 'OpenRouter Gateway' : 'OpenRouter not configured'}
          </div>

          <div className="flex items-center gap-3">
            {savedNote && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">Saved</span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Preferences'}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </form>

      {/* Token & Cost Analytics */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-6 space-y-6">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Workspace Usage Summary
        </h2>

        {loadingUsage ? (
          <div className="py-10 flex items-center justify-center text-sm text-slate-500 gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading usage metrics…</span>
          </div>
        ) : usage ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-slate-200 dark:border-white/10">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Requests</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                  {usage.totalRequests}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Prompt tokens</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                  {usage.totalPromptTokens.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Output tokens</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                  {usage.totalCompletionTokens.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Estimated cost</div>
                <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
                  ${usage.totalCostUsd}
                </div>
              </div>
            </div>

            {usage.byFeature.length > 0 ? (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={usage.byFeature}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="feature" tick={{ fontSize: 12, fill: '#94a3b8' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#101119',
                        borderColor: 'rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="count" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No AI requests logged yet. Start a chat, comparison, or AI Council run to see usage metrics here.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-500">Usage data is currently unavailable.</p>
        )}
      </section>
    </div>
  );
}
