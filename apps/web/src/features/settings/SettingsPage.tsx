import { useEffect, useState, type ReactNode } from 'react';
import { statusCounts } from '@nexus/contracts';
import type { ProviderDescriptor } from '@nexus/contracts';
import { ApiError, api } from '@/lib/nexus-api';
import { useT } from '@/lib/i18n';
import { useFormat } from '@/lib/format';
import { resetAll, updateSettings, useDb } from '@/lib/store';
import { setTheme, useTheme } from '@/lib/theme';
import {
  Button,
  Modal,
  PageHeader,
  Panel,
  Segmented,
  StatusPill,
  Toggle,
} from '@/components/ui';

function Row({ title, body, control }: { title: string; body?: string; control: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-4 py-4 last:border-b-0">
      <div className="max-w-[62ch] space-y-1">
        <p className="text-[13px] font-medium text-ink">{title}</p>
        {body ? <p className="text-[12px] leading-relaxed text-ink-soft">{body}</p> : null}
      </div>
      <div className="shrink-0 pt-0.5">{control}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-[12px] font-medium tracking-[0.02em] text-ink-soft">{title}</h2>
      <Panel className="p-0">{children}</Panel>
    </section>
  );
}

export function SettingsPage() {
  const t = useT();
  const f = useFormat();
  const db = useDb();
  const settings = db.settings;
  const theme = useTheme();
  const counts = statusCounts();
  const [resetOpen, setResetOpen] = useState(false);
  const [providerUrl, setProviderUrl] = useState('');
  const [providerModel, setProviderModel] = useState('llama3.2');
  const [providerTimeout, setProviderTimeout] = useState('180');
  const [providerKey, setProviderKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [providerHealth, setProviderHealth] = useState<ProviderDescriptor | null>(null);
  const [providerModels, setProviderModels] = useState<string[]>([]);
  const [providerError, setProviderError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allowPrivate, setAllowPrivate] = useState(false);
  const [allowedHosts, setAllowedHosts] = useState('');
  const [localPorts, setLocalPorts] = useState('');
  const [providerWarning, setProviderWarning] = useState<string | null>(null);
  const [keyPresent, setKeyPresent] = useState(false);
  const [keyNeedsReentry, setKeyNeedsReentry] = useState(false);
  const [secretBackend, setSecretBackend] = useState<string | null>(null);

  const trust = () => ({
    allowPrivate,
    allowedHosts: allowedHosts
      .split(',')
      .map((host) => host.trim())
      .filter(Boolean),
    localPorts: localPorts
      .split(',')
      .map((port) => Number.parseInt(port.trim(), 10))
      .filter((port) => Number.isInteger(port) && port > 0 && port <= 65535),
  });

  function applyEnvelope(envelope: Awaited<ReturnType<typeof api.getSettings>>) {
    setProviderHealth(envelope.providers[0] ?? null);
    setProviderModels(envelope.providers[0]?.models.map((m) => m.id) ?? []);
    setProviderWarning(envelope.providerWarning ?? null);
    setKeyPresent(envelope.providerKeyPresent ?? false);
    setKeyNeedsReentry(envelope.providerKeyNeedsReentry ?? false);
    setSecretBackend(envelope.secretBackend ?? null);
    if (envelope.providerTimeoutSeconds) {
      setProviderTimeout(String(envelope.providerTimeoutSeconds));
    }
    if (envelope.providerTrust) {
      setAllowPrivate(envelope.providerTrust.allowPrivate);
      setAllowedHosts(envelope.providerTrust.allowedHosts.join(', '));
      setLocalPorts(envelope.providerTrust.localPorts.join(', '));
    }
  }

  useEffect(() => {
    let alive = true;
    api
      .getSettings()
      .then((envelope) => {
        if (!alive) return;
        setProviderUrl(envelope.providerUrl ?? '');
        setProviderModel(envelope.providerModel || 'llama3.2');
        applyEnvelope(envelope);
      })
      .catch(() => {
        /* keep defaults */
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div>
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} />

      <div className="max-w-[920px] space-y-6">
        <Section title={t('settings.language')}>
          <Row
            title={t('settings.language')}
            body={t('settings.languageBody')}
            control={
              <Segmented<'en' | 'ar'>
                ariaLabel={t('settings.language')}
                value={settings.locale}
                onChange={(locale) => void updateSettings({ locale })}
                options={[
                  { value: 'en', label: t('settings.english') },
                  { value: 'ar', label: t('settings.arabic') },
                ]}
              />
            }
          />
        </Section>

        <Section title={t('settings.appearance')}>
          <Row
            title={t('settings.appearance')}
            body={t('settings.appearanceBody')}
            control={
              <Segmented<'light' | 'dark'>
                ariaLabel={t('settings.appearance')}
                value={theme}
                onChange={setTheme}
                options={[
                  { value: 'light', label: t('theme.light') },
                  { value: 'dark', label: t('theme.dark') },
                ]}
              />
            }
          />
          <Row
            title={t('settings.density')}
            control={
              <Segmented<'comfortable' | 'compact'>
                ariaLabel={t('settings.density')}
                value={settings.density}
                onChange={(density) => void updateSettings({ density })}
                options={[
                  { value: 'comfortable', label: t('settings.comfortable') },
                  { value: 'compact', label: t('settings.compact') },
                ]}
              />
            }
          />
        </Section>

        <Section title={t('settings.numbers')}>
          <Row
            title={t('settings.numbers')}
            body={t('settings.numbersBody')}
            control={
              <Segmented<'western' | 'arabic_indic'>
                ariaLabel={t('settings.numbers')}
                value={settings.numerals}
                onChange={(numerals) => void updateSettings({ numerals })}
                options={[
                  { value: 'western', label: t('settings.western') },
                  { value: 'arabic_indic', label: t('settings.arabicIndic') },
                ]}
              />
            }
          />
        </Section>

        <Section title={t('settings.privacy')}>
          <Row
            title={t('settings.localOnly')}
            body={t('settings.localOnlyBody')}
            control={
              <Toggle
                checked={settings.localOnly}
                onChange={() => undefined}
                label={t('settings.localOnly')}
                disabled
                describedBy="local-only-note"
              />
            }
          />
          <Row
            title={t('settings.telemetry')}
            body={t('settings.telemetryBody')}
            control={
              <Toggle
                checked={false}
                onChange={() => undefined}
                label={t('settings.telemetry')}
                disabled
                describedBy="telemetry-note"
              />
            }
          />
          <p id="local-only-note" className="sr-only">
            {t('settings.privacyBody')}
          </p>
          <p id="telemetry-note" className="sr-only">
            {t('settings.telemetryBody')}
          </p>
        </Section>

        <Section title={t('settings.providers')}>
          <div className="space-y-3 px-4 py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[12px] font-medium text-ink">{t('settings.providerUrl')}</span>
                <input
                  value={providerUrl}
                  onChange={(event) => setProviderUrl(event.target.value)}
                  placeholder="http://localhost:11434"
                  className="w-full rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[12px] font-medium text-ink">{t('settings.providerModel')}</span>
                <input
                  value={providerModel}
                  onChange={(event) => setProviderModel(event.target.value)}
                  placeholder="llama3.2"
                  className="w-full rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[12px] font-medium text-ink">
                  {t('settings.providerTimeout')}
                </span>
                <input
                  type="number"
                  min={5}
                  max={300}
                  value={providerTimeout}
                  onChange={(event) => setProviderTimeout(event.target.value)}
                  placeholder="180"
                  className="w-full rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
                <span className="block text-[11px] text-ink-faint">
                  {t('settings.providerTimeoutHint')}
                </span>
              </label>
            </div>
            <label className="space-y-1 block">
              <span className="text-[12px] font-medium text-ink">{t('settings.providerApiKey')}</span>
              <input
                type="password"
                value={providerKey}
                onChange={(event) => setProviderKey(event.target.value)}
                placeholder={t('settings.providerApiKeyHint')}
                className="w-full rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </label>
            <label className="flex items-center gap-2 text-[12px] text-ink-soft">
              <input
                type="checkbox"
                checked={clearKey}
                onChange={(event) => setClearKey(event.target.checked)}
              />
              {t('settings.clearApiKey')}
            </label>
            <fieldset className="space-y-3 rounded-[var(--radius-card)] border border-line p-3">
              <legend className="px-1 text-[12px] font-medium text-ink">
                {t('settings.providerTrust')}
              </legend>
              <p className="text-[11.5px] leading-relaxed text-ink-soft">
                {t('settings.providerTrustBody')}
              </p>
              <label className="flex items-start gap-2 text-[12px] text-ink-soft">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={allowPrivate}
                  onChange={(event) => setAllowPrivate(event.target.checked)}
                />
                <span>
                  <span className="block font-medium text-ink">{t('settings.allowPrivate')}</span>
                  {t('settings.allowPrivateBody')}
                </span>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-ink">{t('settings.allowedHosts')}</span>
                  <input
                    value={allowedHosts}
                    onChange={(event) => setAllowedHosts(event.target.value)}
                    placeholder="api.example.com"
                    className="w-full rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                  <span className="block text-[11px] text-ink-faint">{t('settings.allowedHostsHint')}</span>
                </label>
                <label className="space-y-1">
                  <span className="text-[12px] font-medium text-ink">{t('settings.localPorts')}</span>
                  <input
                    value={localPorts}
                    onChange={(event) => setLocalPorts(event.target.value)}
                    placeholder="11435"
                    className="w-full rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                  <span className="block text-[11px] text-ink-faint">{t('settings.localPortsHint')}</span>
                </label>
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={testing}
                onClick={async () => {
                  setTesting(true);
                  setProviderError(null);
                  try {
                    const desc = await api.testProvider({
                      url: providerUrl || null,
                      model: providerModel,
                      apiKey: providerKey || null,
                      trust: trust(),
                      timeoutSeconds: Number(providerTimeout) || null,
                    });
                    setProviderHealth(desc);
                    setProviderModels(desc.models.map((m) => m.id));
                  } catch (cause) {
                    setProviderError(cause instanceof ApiError ? cause.message : 'Test failed');
                  } finally {
                    setTesting(false);
                  }
                }}
              >
                {testing ? t('settings.testing') : t('settings.testProvider')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!providerHealth?.configured}
                onClick={async () => {
                  try {
                    const desc = await api.checkProviderHealth();
                    setProviderHealth(desc);
                    setProviderModels(desc.models.map((m) => m.id));
                  } catch (cause) {
                    setProviderError(cause instanceof ApiError ? cause.message : 'Check failed');
                  }
                }}
              >
                {t('settings.checkProvider')}
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  setProviderError(null);
                  try {
                    const envelope = await api.saveProvider({
                      url: providerUrl || null,
                      model: providerModel,
                      apiKey: providerKey || null,
                      clearApiKey: clearKey,
                      trust: trust(),
                      timeoutSeconds: Number(providerTimeout) || null,
                    });
                    if (providerKey || clearKey) {
                      setProviderKey('');
                      setClearKey(false);
                    }
                    setProviderUrl(envelope.providerUrl ?? '');
                    applyEnvelope(envelope);
                  } catch (cause) {
                    setProviderError(cause instanceof ApiError ? cause.message : 'Save failed');
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                {saving ? t('settings.saving') : t('settings.saveProvider')}
              </Button>
            </div>
            {providerError ? (
              <p className="text-[12px] text-danger">{providerError}</p>
            ) : null}
            {providerWarning ? (
              <p className="text-[12px] text-warn">{providerWarning}</p>
            ) : null}
            <p className="text-[11.5px] text-ink-faint">
              {t('settings.secretBackend')}: <span className="font-mono">{secretBackend ?? 'unknown'}</span>
              {' · '}
              {keyNeedsReentry
                ? t('settings.providerKeyNeedsReentry')
                : keyPresent
                  ? t('settings.providerKeyStored')
                  : t('settings.providerNotConfigured')}
            </p>
            {providerHealth ? (
              <div className="space-y-1 text-[12px]">
                <p className="text-ink-soft">
                  {t('settings.providerHealth')}: <span className="font-medium text-ink">{providerHealth.health}</span>
                  {providerHealth.configured ? '' : ` · ${t('settings.providerNotConfigured')}`}
                </p>
                {providerModels.length > 0 ? (
                  <p className="text-ink-soft">
                    {t('settings.providerModels')}: {providerModels.join(', ')}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </Section>

        <Section title={t('settings.about')}>
          <Row
            title={t('settings.aboutBody')}
            body={t('settings.build')}
            control={
              <span className="no-mirror font-mono text-[11.5px] text-ink-soft">
                nexus-web 0.2.0 · M2
              </span>
            }
          />
          <div className="border-b border-line px-4 py-4">
            <p className="pb-2 text-[12.5px] font-medium text-ink">{t('settings.registrySnapshot')}</p>
            <ul className="flex flex-wrap gap-2">
              {(Object.keys(counts) as Array<keyof typeof counts>)
                .filter((status) => counts[status] > 0)
                .map((status) => (
                  <li key={status} className="flex items-center gap-1.5">
                    <StatusPill status={status} />
                    <span className="tnum font-mono text-[11.5px] text-ink-soft">
                      {f.n(counts[status])}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
          <Row
            title={t('settings.dangerZone')}
            body={t('settings.resetBody')}
            control={
              <Button variant="danger" size="sm" onClick={() => setResetOpen(true)}>
                {t('settings.resetData')}
              </Button>
            }
          />
        </Section>
      </div>

      <Modal
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={t('settings.resetTitle')}
        description={t('settings.resetBody')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                void resetAll();
                setResetOpen(false);
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        }
      />
    </div>
  );
}
