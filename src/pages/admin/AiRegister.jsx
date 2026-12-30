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
// - The register's wording comes from the backend (`labels.en` / `labels.ar`),
//   the same text the downloads use. Any field may be null: location and
//   training read "Not yet confirmed" until XPAI-145 confirms them.
// - A response without `core` falls back to drawing whatever it sends.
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
const META_KEYS = [...HASH_KEYS, ...TIME_KEYS, 'labels', 'lang', 'language', 'format', 'version', 'organization', 'tenant'];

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

/** Any value from the register: text, a list, a table of rows, or nested fields. Never throws on null. */
const Value = ({ value, depth = 0 }) => {
  if (value === undefined || isPlain(value)) return <Plain value={value} />;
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
  if (typeof value !== 'object') return <Plain value={String(value)} />;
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

/** Fallback when the register has no `core`: its sections in the order sent, or one per top-level field. */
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

const asList = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : []);

/**
 * The wording the downloads use (`labels.<lang>`), so the screen says the same
 * thing. A missing key falls back to English, then to the code made readable.
 */
const labelReader = (labels, lang) => {
  const own = (labels && typeof labels === 'object' && labels[lang]) || {};
  const en = (labels && typeof labels === 'object' && labels.en) || {};
  return (key, fallback) => {
    const text = own[key] ?? en[key];
    if (typeof text === 'string' && text) return text;
    return fallback ?? humanise(String(key).split('.').pop());
  };
};

/** An entity name: text, or `{en, ar}`. */
const entityName = (entity, lang) => {
  const name = entity?.name;
  if (name && typeof name === 'object') return name[lang] || name.en || Object.values(name).find(Boolean) || entity?.code;
  return name || entity?.code || '—';
};

const Th = ({ children }) => (
  <th scope="col" className="px-2 py-1.5 text-start text-xs font-medium">{children}</th>
);

const SimpleTable = ({ head, children }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-line text-ink-muted">{head}</tr>
      </thead>
      <tbody className="divide-y divide-line-subtle">{children}</tbody>
    </table>
  </div>
);

const Field = ({ label, children }) => (
  <div className="contents">
    <dt className="text-xs font-medium text-ink-muted">{label}</dt>
    <dd className="text-sm text-ink-secondary">{children}</dd>
  </div>
);

/** The register laid out as the backend's guide describes (AI_REGISTER.md §2). */
const StructuredRegister = ({ core, labels, lang }) => {
  const L = labelReader(labels, lang);
  const notConfirmed = <span className="text-ink-muted">{L('not_confirmed')}</span>;
  // null means "not yet confirmed" (XPAI-145); a value is shown as given.
  const confirmed = (v) => (v === null || v === undefined || v === '' ? notConfirmed : <span dir="auto">{String(v)}</span>);
  const training = core.trains_on_customer_data;
  const features = asList(core.features);
  const agents = asList(core.agents);
  const prohibited = asList(core.prohibited_uses);

  const model = (item) => {
    if (!item?.model) return <span className="text-ink-subtle">—</span>;
    return (
      <span dir="ltr">
        {item.model}
        {item.model_is_default && <span className="text-ink-muted"> ({L('service_default')})</span>}
      </span>
    );
  };

  return (
    <div lang={lang} className="space-y-4">
      <Card>
        <Card.Header>
          <Card.Title>{L('summary')}</Card.Title>
        </Card.Header>
        <Card.Content className="space-y-3">
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(10rem,auto)_1fr]">
            {core.organization?.name && <Field label={L('organization')}><span dir="auto">{core.organization.name}</span></Field>}
            <Field label={L('processing_location')}>{confirmed(core.processing_location)}</Field>
            <Field label={L('training')}>
              {training === false ? L('training_no') : training === true ? L('yes') : notConfirmed}
            </Field>
          </dl>
          {core.model_list_available === false && <Alert variant="warning">{L('model_list_unavailable')}</Alert>}
        </Card.Content>
      </Card>

      {features.map((feature, i) => {
        const off = asList(feature?.entities_off);
        const components = asList(feature?.components);
        return (
          <Card key={feature?.key || i}>
            <Card.Header>
              <Card.Title>{L(`feature.${feature?.key}`, humanise(feature?.key || ''))}</Card.Title>
            </Card.Header>
            <Card.Content className="space-y-4">
              <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(10rem,auto)_1fr]">
                <Field label={L('purpose')}>{L(`purpose.${feature?.key}`, '—')}</Field>
                <Field label={L('status')}>
                  {feature?.enabled ? L('on') : L('off')}
                  {!feature?.enabled && feature?.off_at && (
                    <span className="text-ink-muted"> ({L(`off_at.${feature.off_at}`)})</span>
                  )}
                </Field>
                <Field label={L('entities_off')}>
                  {off.length === 0 ? (
                    L('none')
                  ) : (
                    <ul className="list-disc space-y-0.5 ps-5">
                      {off.map((e, j) => (
                        <li key={e?.code || j}>
                          <span dir="auto">{entityName(e, lang)}</span>
                          {e?.off_at && <span className="text-ink-muted"> ({L(`off_at.${e.off_at}`)})</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </Field>
                <Field label={L('oversight')}>{L(`oversight.${feature?.key}`, '—')}</Field>
              </dl>
              {components.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-ink">{L('components')}</h3>
                  <SimpleTable
                    head={
                      <>
                        <Th>{L('role')}</Th>
                        <Th>{L('model')}</Th>
                        <Th>{L('provider')}</Th>
                        <Th>{L('location')}</Th>
                        <Th>{L('source')}</Th>
                      </>
                    }
                  >
                    {components.map((c, j) => (
                      <tr key={`${c?.role}-${j}`} className="align-top text-ink-secondary">
                        <td className="px-2 py-1.5">{L(`role.${c?.role}`, humanise(c?.role || ''))}</td>
                        <td className="px-2 py-1.5">{model(c)}</td>
                        <td className="px-2 py-1.5">{c?.provider ? <span dir="auto">{c.provider}</span> : <span className="text-ink-subtle">—</span>}</td>
                        <td className="px-2 py-1.5">{confirmed(c?.location)}</td>
                        <td className="px-2 py-1.5">{c?.source ? L(c.source) : '—'}</td>
                      </tr>
                    ))}
                  </SimpleTable>
                </div>
              )}
            </Card.Content>
          </Card>
        );
      })}

      <Card>
        <Card.Header>
          <Card.Title>{L('agents')}</Card.Title>
        </Card.Header>
        <Card.Content>
          {agents.length === 0 ? (
            <p className="text-sm text-ink-muted">{L('no_agents')}</p>
          ) : (
            <SimpleTable
              head={
                <>
                  <Th>{L('agent')}</Th>
                  <Th>{L('kind')}</Th>
                  <Th>{L('active')}</Th>
                  <Th>{L('model')}</Th>
                  <Th>{L('provider')}</Th>
                  <Th>{L('location')}</Th>
                  <Th>{L('capabilities')}</Th>
                  <Th>{L('decisions')}</Th>
                </>
              }
            >
              {agents.map((a, j) => (
                <tr key={a?.code || j} className="align-top text-ink-secondary">
                  <td className="px-2 py-1.5"><span dir="auto">{a?.name || a?.code || '—'}</span></td>
                  <td className="px-2 py-1.5">{a?.kind ? L(`kind.${a.kind}`) : '—'}</td>
                  <td className="px-2 py-1.5">{a?.active ? L('yes') : L('no')}</td>
                  <td className="px-2 py-1.5">{model(a)}</td>
                  <td className="px-2 py-1.5">{a?.provider ? <span dir="auto">{a.provider}</span> : <span className="text-ink-subtle">—</span>}</td>
                  <td className="px-2 py-1.5">{confirmed(a?.location)}</td>
                  <td className="px-2 py-1.5">
                    {asList(a?.capabilities).length ? asList(a.capabilities).map((c) => L(`cap.${c}`)).join(', ') : '—'}
                  </td>
                  <td className="px-2 py-1.5">
                    {asList(a?.decisions).length ? asList(a.decisions).map((d) => L(`decision.${d}`)).join(', ') : '—'}
                  </td>
                </tr>
              ))}
            </SimpleTable>
          )}
        </Card.Content>
      </Card>

      <Card>
        <Card.Header>
          <Card.Title>{L('prohibited')}</Card.Title>
        </Card.Header>
        <Card.Content className="space-y-2">
          <p className="text-sm text-ink-muted">{L('prohibited_intro')}</p>
          <ul className="list-disc space-y-0.5 ps-5 text-sm text-ink-secondary">
            {prohibited.map((p) => (
              <li key={p}>{L(`prohibited.${p}`)}</li>
            ))}
          </ul>
        </Card.Content>
      </Card>
    </div>
  );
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
          {register.core && typeof register.core === 'object' ? (
            <StructuredRegister core={register.core} labels={register.labels} lang={lang} />
          ) : (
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
          )}
        </>
      )}
    </div>
  );
};

export default AiRegister;
