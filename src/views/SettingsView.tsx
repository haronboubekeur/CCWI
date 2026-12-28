import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Moon,
  Plus,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildRuleKeyForTopic, DEFAULT_SERVERS, getEffectiveRuleLevel } from '../lib/safety';
import { EmbedServerConfig, RuleLevel } from '../types';

export const SettingsView: React.FC = () => {
  const {
    workspace,
    updateSettings,
    dtddTopics,
    health,
    refreshHealth,
    exportJson,
    importJson,
    pushToast,
    liteMode,
    toggleLiteMode,
    activeProfile,
    setProfilePickerOpen,
  } = useApp();

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [newServerName, setNewServerName] = useState('');
  const [newMovieTpl, setNewMovieTpl] = useState('https://example.com/movie/{tmdbId}');
  const [newTvTpl, setNewTvTpl] = useState('https://example.com/tv/{tmdbId}/{season}/{episode}');
  const [topicFilter, setTopicFilter] = useState('');

  const { settings } = workspace;

  const setRule = (key: string, level: RuleLevel) => {
    updateSettings({
      categoryRules: {
        ...settings.categoryRules,
        [key]: level,
      },
    });
  };

  const categories = Array.from(new Set(dtddTopics.map((t) => t.category)));

  const handleAddServer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServerName.trim() || !newMovieTpl.trim()) return;
    const srv: EmbedServerConfig = {
      id: `srv_${Date.now()}`,
      name: newServerName.trim(),
      movieTemplate: newMovieTpl.trim(),
      tvTemplate: (newTvTpl.trim() || newMovieTpl.trim()),
      enabled: true,
      order: settings.servers.length,
    };
    updateSettings({ servers: [...settings.servers, srv] });
    setNewServerName('');
    pushToast(`Added server "${srv.name}".`, 'success');
  };

  const updateServer = (id: string, patch: Partial<EmbedServerConfig>) => {
    updateSettings({
      servers: settings.servers.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const moveServer = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= settings.servers.length) return;
    const copy = [...settings.servers];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    updateSettings({ servers: copy.map((s, i) => ({ ...s, order: i })) });
  };

  const removeServer = (id: string) => {
    updateSettings({ servers: settings.servers.filter((s) => s.id !== id) });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importJson(text);
    if (!res.ok) pushToast(res.error || 'Import failed.', 'error');
    e.target.value = '';
  };

  const visibleTopics = dtddTopics.filter((t) =>
    !topicFilter.trim()
      ? true
      : t.name.toLowerCase().includes(topicFilter.toLowerCase()) ||
        t.category.toLowerCase().includes(topicFilter.toLowerCase())
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10 pb-24">
      <div className="border-b border-[var(--hairline)] pb-4">
        <h1 className="text-3xl font-bold text-[var(--ink)] tracking-tight">Settings</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-0.5">
          Configure appearance, save behavior, DoesTheDogDie safety rules, editable embed servers, and JSON backups.
        </p>
      </div>

      {/* Appearance & Save Mode */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] space-y-4">
          <h2 className="text-lg font-semibold text-[var(--ink)]">Appearance & Profile</h2>
          <label className="block">
            <span className="text-xs font-medium text-[var(--ink-muted)] block mb-1.5">Shared profile label</span>
            <input
              type="text"
              value={settings.displayName}
              onChange={(e) => updateSettings({ displayName: e.target.value })}
              maxLength={80}
              className="w-full rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-sm text-[var(--ink)]"
            />
          </label>
          <div className="flex items-center justify-between">
            <span className="text-sm text-[var(--ink)]">Color theme</span>
            <div className="flex p-1 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)]">
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'light' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  settings.theme === 'light' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                }`}
              >
                <Sun className="w-3.5 h-3.5" /> Day Blush
              </button>
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'dark' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  settings.theme === 'dark' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-muted)]'
                }`}
              >
                <Moon className="w-3.5 h-3.5" /> Night Plum
              </button>
            </div>
          </div>
          <label className="flex items-center justify-between cursor-pointer pt-1">
            <div>
              <div className="text-sm font-medium text-[var(--ink)]">Auto-Save to Cloud</div>
              <div className="text-xs text-[var(--ink-muted)]">Off by default (manual Save button with draft recovery)</div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSave}
              onChange={(e) => updateSettings({ autoSave: e.target.checked })}
              className="accent-[var(--accent)] w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer pt-1 border-t border-[var(--hairline)]">
            <div>
              <div className="text-sm font-medium text-[var(--ink)]">TV / Xbox Lite Mode</div>
              <div className="text-xs text-[var(--ink-muted)]">Disables heavy blurs, shadows &amp; offscreen layout for consoles</div>
            </div>
            <input
              type="checkbox"
              checked={liteMode}
              onChange={toggleLiteMode}
              className="accent-[var(--accent)] w-4 h-4"
            />
          </label>
          <div className="flex items-center justify-between pt-2 border-t border-[var(--hairline)]">
            <div className="text-xs text-[var(--ink-muted)]">
              Active profile: <strong className="text-[var(--ink)]">{activeProfile.avatarEmoji} {activeProfile.name}</strong>
            </div>
            <button
              type="button"
              onClick={() => setProfilePickerOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold hover:brightness-95"
            >
              Switch / Customize
            </button>
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[var(--ink)]">Backend Proxy & Backup</h2>
            <button
              type="button"
              onClick={() => void refreshHealth()}
              className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Recheck
            </button>
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between py-1.5 border-b border-[var(--hairline)]">
              <span className="text-[var(--ink-muted)]">TMDB_API_KEY (server secret)</span>
              <span className={health.tmdbConfigured ? 'text-[var(--safe)] font-medium' : 'text-[var(--warn)] font-medium'}>
                {health.tmdbConfigured ? 'Configured' : 'Missing'}
              </span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[var(--hairline)]">
              <span className="text-[var(--ink-muted)]">DTDD_API_KEY (server secret)</span>
              <span className={health.dtddConfigured ? 'text-[var(--safe)] font-medium' : 'text-[var(--warn)] font-medium'}>
                {health.dtddConfigured ? 'Configured' : 'Missing'}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" /> Export JSON Backup
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--hairline)] bg-[var(--surface-soft)] text-xs font-medium text-[var(--ink)]"
            >
              <Upload className="w-3.5 h-3.5" /> Import JSON Backup
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
          </div>
        </div>
      </section>

      {/* DoesTheDogDie Content Warning Rules */}
      <section className="p-5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--ink)] flex items-center gap-2">
              <Shield className="w-5 h-5 text-[var(--accent)]" />
              DoesTheDogDie Content Warning Rules
            </h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              Animal categories default to Block; all other categories default to Off.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            Min votes before verdict:
            <input
              type="number"
              min={1}
              max={50}
              value={settings.minVoteThreshold}
              onChange={(e) => updateSettings({ minVoteThreshold: Math.max(1, Number(e.target.value) || 3) })}
              className="w-16 rounded-md bg-[var(--surface-soft)] border border-[var(--hairline)] px-2 py-1 font-mono-num text-[var(--ink)]"
            />
          </label>
        </div>

        {/* Category-level defaults */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {categories.map((cat) => {
            const current = settings.categoryRules[cat] || (cat === 'Animals' ? 'block' : 'off');
            return (
              <div key={cat} className="p-3 rounded-xl bg-[var(--surface-soft)]/70 border border-[var(--hairline)] flex flex-col gap-2">
                <span className="text-xs font-semibold text-[var(--ink)]">{cat}</span>
                <div className="grid grid-cols-3 gap-1">
                  {(['block', 'warn', 'off'] as RuleLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setRule(cat, lvl)}
                      className={`py-1 rounded text-[11px] font-medium capitalize transition-colors ${
                        current === lvl
                          ? lvl === 'block'
                            ? 'bg-[var(--block)] text-white'
                            : lvl === 'warn'
                            ? 'bg-[var(--warn)] text-white'
                            : 'bg-[var(--ink)] text-[var(--surface)]'
                          : 'bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Granular topic overrides */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--hairline)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Individual Topics</h3>
            <input
              type="text"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              placeholder="Filter topics..."
              className="rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-1.5 text-xs text-[var(--ink)]"
            />
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--hairline)] border border-[var(--hairline)] rounded-xl">
            {visibleTopics.map((topic) => {
              const effective = getEffectiveRuleLevel(
                topic.name,
                topic.category,
                topic.isAnimal,
                settings.categoryRules,
                topic.topicId
              );
              const topicKey = buildRuleKeyForTopic(topic.name, topic.topicId);
              return (
                <div key={topic.topicId} className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[var(--surface)]">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--ink)] truncate">{topic.name}</div>
                    <div className="text-[11px] text-[var(--ink-muted)]">{topic.category}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(['block', 'warn', 'off'] as RuleLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setRule(topicKey, lvl)}
                        className={`px-2 py-1 rounded text-[11px] font-medium capitalize ${
                          effective === lvl
                            ? lvl === 'block'
                              ? 'bg-[var(--block)] text-white'
                              : lvl === 'warn'
                              ? 'bg-[var(--warn)] text-white'
                              : 'bg-[var(--ink-muted)] text-white'
                            : 'bg-[var(--surface-soft)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Editable Embed Servers + Reliability Tracking */}
      <section className="p-5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[var(--ink)]">Editable Streaming Servers</h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              Use <code className="font-mono-num">{'{tmdbId}'}</code>, <code className="font-mono-num">{'{imdbId}'}</code>, <code className="font-mono-num">{'{season}'}</code>, <code className="font-mono-num">{'{episode}'}</code>, <code className="font-mono-num">{'{startAt}'}</code>. Sandbox stays off by default so VidFast works cleanly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {Object.keys(settings.serverStats).length > 0 && (
              <button
                type="button"
                onClick={() => {
                  updateSettings({ serverStats: {} });
                  pushToast('Cleared server reliability stats.', 'info');
                }}
                className="text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] whitespace-nowrap"
              >
                Reset Stats
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                updateSettings({ servers: DEFAULT_SERVERS.map((s) => ({ ...s })) });
                pushToast(`Restored all ${DEFAULT_SERVERS.length} sources (VidFast #1).`, 'success');
              }}
              className="text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
            >
              Restore All {DEFAULT_SERVERS.length} Sources (VidFast #1)
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {settings.servers.map((srv, idx) => {
            const stat = settings.serverStats[srv.id];
            const total = stat ? stat.successes + stat.failures : 0;
            const rate = total > 0 ? Math.round((stat!.successes / total) * 100) : null;
            return (
              <div key={srv.id} className="p-3.5 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)]/50 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={srv.enabled}
                      onChange={(e) => updateServer(srv.id, { enabled: e.target.checked })}
                      className="accent-[var(--accent)] w-4 h-4"
                    />
                    <input
                      type="text"
                      value={srv.name}
                      onChange={(e) => updateServer(srv.id, { name: e.target.value })}
                      className="bg-transparent font-semibold text-sm text-[var(--ink)] focus:outline-none border-b border-transparent focus:border-[var(--accent)]"
                    />
                    {srv.qualityTag && (
                      <span className="text-[11px] font-medium text-[var(--accent)]">
                        {srv.qualityTag}
                      </span>
                    )}
                    {rate !== null && (
                      <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                        {rate}% ok · {stat!.avgLatencyMs}ms
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] cursor-pointer mr-1"
                      title="Optional iframe sandbox (off by default — breaks VidFast & VidLink)"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(srv.sandbox)}
                        onChange={(e) => updateServer(srv.id, { sandbox: e.target.checked })}
                        className="accent-[var(--accent)] w-3.5 h-3.5"
                      />
                      Sandbox
                    </label>
                    <button type="button" onClick={() => moveServer(idx, -1)} disabled={idx === 0} className="p-1 text-[var(--ink-muted)] disabled:opacity-30">
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => moveServer(idx, 1)} disabled={idx === settings.servers.length - 1} className="p-1 text-[var(--ink-muted)] disabled:opacity-30">
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => removeServer(srv.id)} className="p-1 text-[var(--ink-subtle)] hover:text-[var(--block)]">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={srv.movieTemplate}
                    onChange={(e) => updateServer(srv.id, { movieTemplate: e.target.value })}
                    placeholder="Movie URL template"
                    className="rounded-md bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink)]"
                  />
                  <input
                    type="text"
                    value={srv.tvTemplate}
                    onChange={(e) => updateServer(srv.id, { tvTemplate: e.target.value })}
                    placeholder="TV URL template"
                    className="rounded-md bg-[var(--surface)] border border-[var(--hairline)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink)]"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Xbox & Browser Non-Sandbox Ad-Reduction Reference */}
        <div className="p-4 rounded-xl border border-[var(--hairline)] bg-[var(--surface-soft)]/70 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--ink)]">Xbox / Router DNS Ad Blocking (No Sandbox Needed)</div>
            <p className="text-[var(--ink-muted)] leading-relaxed">
              On Xbox: <strong>Settings → General → Network settings → Advanced settings → DNS settings → Manual</strong>. Enter AdGuard Public DNS:
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono-num">
              {['94.140.14.14', '94.140.15.15'].map((ip) => (
                <button
                  key={ip}
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(ip);
                    pushToast(`Copied DNS ${ip}.`, 'success');
                  }}
                  className="px-2.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--hairline-strong)] text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  Copy {ip}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--ink)]">Desktop &amp; Mobile Recommendations</div>
            <p className="text-[var(--ink-muted)] leading-relaxed">
              Pair this site with <strong>uBlock Origin</strong> (Firefox/Edge) or <strong>Brave Browser</strong> to silently block redirect tabs and ad scripts inside third-party video frames while keeping VidFast playback unbroken.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddServer} className="grid grid-cols-1 md:grid-cols-12 gap-2 pt-2 border-t border-[var(--hairline)]">
          <input
            type="text"
            value={newServerName}
            onChange={(e) => setNewServerName(e.target.value)}
            placeholder="Server name"
            className="md:col-span-3 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-xs text-[var(--ink)]"
          />
          <input
            type="text"
            value={newMovieTpl}
            onChange={(e) => setNewMovieTpl(e.target.value)}
            placeholder="Movie template"
            className="md:col-span-4 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-xs font-mono-num text-[var(--ink)]"
          />
          <input
            type="text"
            value={newTvTpl}
            onChange={(e) => setNewTvTpl(e.target.value)}
            placeholder="TV template"
            className="md:col-span-3 rounded-lg bg-[var(--surface-soft)] border border-[var(--hairline)] px-3 py-2 text-xs font-mono-num text-[var(--ink)]"
          />
          <button
            type="submit"
            className="md:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Add Server
          </button>
        </form>
      </section>
    </div>
  );
};
