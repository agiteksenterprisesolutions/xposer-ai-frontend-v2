// src/pages/admin/AiRegister.jsx
//
// The organization's AI register (XPAI-144): which AI features it uses and
// what for, whether each is on (and where it is off), the models and
// providers behind each, the human oversight, the prohibited uses, where AI
// processing runs and whether customer data trains models.
//
// GET /tenant-settings/ai-register, tenant:manage. Built from the live
// settings on every call, and every call is audited, so the screen asks once
// per visit (and again only on "Refresh" or a language change).
//
// - Downloads: PDF or Excel, in English or Arabic (right-to-left).
// - Each export carries a SHA-256 of its content, without the generation
//   time: the same configuration gives the same hash in every format and
//   language, so a reader can tell two copies describe the same set-up.
// - The register's text comes from the backend, in the language asked for.
//   The screen draws whatever sections it sends, so a new section shows up
//   without a frontend release.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import { tenantSettingsAPI } from '../../api/entities';
import { describeError } from '../../utils/errors';
import { saveBlob } from '../../utils/download';
import { formatWhen } from '../../components/reports/CaseGovernance';
import useSEO from '../../hooks/useSEO';

const HASH_KEYS = ['content_hash', 'sha256', 'hash'];
const TIME_KEYS = ['generated_at', 'created_at', 'as_of'];
const META_KEYS = [...HASH_KEYS, ...TIME_KEYS, 'lang', 'language', 'format', 'version', 'organization', 'tenant'];

/** "prohibited_uses" → "Prohibited uses": the backend's own field names, for sections it doesn't title. */
const humanise = (key) => {
  const text = String(key).replace(/[_-]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const isPlain = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/** A value as text. Booleans read as yes / no. */
const Plain = ({ value }) => {
  const { t } = useTranslation('admin');
  if (value === null || value === undefined || value === '') return <span className="text-ink-subtle">—</span>;
  if (typeof value === 'boolean') return t(value ? 'aiRegister.yes' : 'aiRegister.no');
  return <span dir="auto">{String(value)}</span>;
};

/** Any value from the register: text, a list, a table of rows, or nested fields. */
const Value = ({ value, depth = 0 }) => {
  if (isPlain(value)) return <Plain value={value} />;
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-ink-subtle">—</span>;
    if (value.every(isPlain)) {
      return (
        <ul className="list-disc space-y-0.5 ps-5">
          {value.map((v, i) => (
            <li key={i}><Plain value={v} /></li>
          ))}
        </ul>
      );
    }
    const rows = value.filter((v) => v && typeof v === 'object' && !Array.isArray(v));
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-ink-muted">
              {columns.map((c) => (
                <th key={c} scope="col" className="px-2 py-1.5 text-start text-xs font-medium">{humanise(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {rows.map((row, i) => (
              <tr key={i} className="align-top text-ink-secondary">
                {columns.map((c) => (
                  <td key={c} className="px-2 py-1.5"><Value value={row[c]} depth={depth + 1} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <dl className={depth > 0 ? 'space-y-1' : 'grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(10rem,auto)_1fr]'}>
      {Object.entries(value).map(([k, v]) => (
        <div key={k} className={depth > 0 ? '' : 'contents'}>
          <dt className="text-xs font-medium text-ink-muted">{humanise(k)}</dt>
          <dd className="text-sm text-ink-secondary"><Value value={v} depth={depth + 1} /></dd>
        </div>
      ))}
    </dl>
  );
};

/** The register's sections, in the order sent: `sections: [{ title, … }]` or one per top-level field. */
const sectionsOf = (register) => {
  if (Array.isArray(register?.sections)) {
    return register.sections.map((s, i) => {
      const { title, heading, key, id, ...rest } = s || {};
      const body = rest.items ?? rest.rows ?? rest.content ?? rest.body ?? rest;
      return { key: key || id || String(i), title: title || heading || humanise(key || id || ''), body };
    });
  }
  return Object.entries(register || {})
    .filter(([k]) => !META_KEYS.includes(k))
    .map(([k, v]) => ({ key: k, title: humanise(k), body: v }));
};

const FILES = [
  { format: 'pdf', lang: 'en', icon: FileText },
  { format: 'pdf', lang: 'ar', icon: FileText },
  { format: 'xlsx', lang: 'en', icon: FileSpreadsheet },
  { format: 'xlsx', lang: 'ar', icon: FileSpreadsheet },
];

const AiRegister = () => {
  const { t, i18n } = useTranslation('admin');
  useSEO({ title: t('aiRegister.title'), description: t('aiRegister.intro'), noIndex: true });
  const lang = i18n.resolvedLanguage === 'ar' ? 'ar' : 'en';
  const [register, setRegister] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    tenantSettingsAPI
      .register(lang)
      .then(setRegister)
      .catch((err) => setError(describeError(err).summary))
      .finally(() => setLoading(false));
  }, [lang]);
  useEffect(load, [load]);

  const download = async ({ format, lang: fileLang }) => {
    const id = `${format}-${fileLang}`;
    setDownloading(id);
    try {
      const { blob, filename } = await tenantSettingsAPI.registerFile(format, fileLang);
      saveBlob(blob, filename);
    } catch (err) {
      // A blob error body: read it for the message.
      let message = describeError(err).summary;
      const data = err?.response?.data;
      if (data instanceof Blob) {
        try {
          message = describeError({ response: { ...err.response, data: JSON.parse(await data.text()) } }).summary;
        } catch {
          /* keep the generic message */
        }
      }
      toast.error(message);
    } finally {
      setDownloading(null);
    }
  };

  const hash = HASH_KEYS.map((k) => register?.[k]).find((v) => typeof v === 'string');
  const generatedAt = TIME_KEYS.map((k) => register?.[k]).find(Boolean);
  const copyHash = async () => {
    try {
      await navigator.clipboard.writeText(hash);
      toast.success(t('aiRegister.hashCopied'));
    } catch {
      toast.error(t('aiRegister.copyFailed'));
    }
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">{t('aiRegister.title')}</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('aiRegister.intro')}</p>
        </div>
        <Button variant="secondary" size="small" startIcon={RefreshCw} onClick={load} isLoading={loading}>
          {t('aiRegister.refresh')}
        </Button>
      </div>

      <Card>
        <Card.Header>
          <Card.Title>{t('aiRegister.downloadTitle')}</Card.Title>
        </Card.Header>
        <Card.Content className="space-y-3">
          <p className="text-sm text-ink-muted">{t('aiRegister.downloadIntro')}</p>
          <div className="flex flex-wrap gap-2">
            {FILES.map((file) => (
              <Button
                key={`${file.format}-${file.lang}`}
                variant="secondary"
                size="small"
                startIcon={file.icon}
                onClick={() => download(file)}
                isLoading={downloading === `${file.format}-${file.lang}`}
                disabled={Boolean(downloading)}
              >
                {t(`aiRegister.file.${file.format}`, { language: t(`aiRegister.language.${file.lang}`) })}
              </Button>
            ))}
          </div>
          {hash && (
            <div className="flex items-center gap-2 rounded-lg bg-subtle px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-ink-muted">{t('aiRegister.hash')}</p>
                <code className="block break-all font-mono text-xs text-ink-secondary" dir="ltr">{hash}</code>
              </div>
              <button
                type="button"
                onClick={copyHash}
                aria-label={t('aiRegister.copyHash')}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-hover hover:text-ink"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
          {hash && <p className="text-xs text-ink-muted">{t('aiRegister.hashHint')}</p>}
        </Card.Content>
      </Card>

      {error && <Alert variant="error">{error}</Alert>}
      {loading && !register && (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}

      {register && (
        <>
          {generatedAt && (
            <p className="text-xs text-ink-muted">{t('aiRegister.generatedAt', { when: formatWhen(generatedAt) })}</p>
          )}
          <div lang={lang} className="space-y-4">
            {sectionsOf(register).map((section) => (
              <Card key={section.key}>
                <Card.Header>
                  <Card.Title>
                    <span dir="auto">{section.title}</span>
                  </Card.Title>
                </Card.Header>
                <Card.Content>
                  <Value value={section.body} />
                </Card.Content>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default AiRegister;
