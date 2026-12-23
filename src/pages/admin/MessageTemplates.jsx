// src/pages/admin/MessageTemplates.jsx
//
// "Messages to reporters" (XPAI-211, docs MESSAGE_TEMPLATES.md): the text the
// platform sends reporters (acknowledgement, request for information,
// feedback, closure, check-in) in English and Arabic. The tenant admin edits
// the organization's text and each entity's (?entity=<code>); an entity admin
// only their own entity's. A level without its own text inherits: the
// entity's own text, else the organization's, else the platform default.
//
// The template text is content: it's shown as written, in its own language.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { Eye, History, MessageSquareText, RotateCcw, Save } from 'lucide-react';
import Card from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Skeleton from '../../components/ui/Skeleton';
import Alert from '../../components/ui/Alert';
import Modal from '../../components/ui/Modal';
import { Select } from '../../components/ui/Input';
import { messageTemplatesAPI, TEMPLATE_MAX_LENGTH } from '../../api/messageTemplates';
import { entitiesAPI } from '../../api/entities';
import { localized } from '../../api/jurisdiction';
import { useCan } from '../../hooks/useCan';
import { useAuthStore } from '../../store/authStore';
import { PERM } from '../../utils/permissions';
import { describeError, errorSummary } from '../../utils/errors';
import { isApprovalRequired } from '../../utils/approval';
import { formatDateTime } from '../../utils/formatters';
import useSEO from '../../hooks/useSEO';

const LANGS = ['en', 'ar'];
const codeOf = (err) => err?.response?.data?.detail?.code || err?.response?.data?.code;
const detailOf = (err) => (typeof err?.response?.data?.detail === 'object' ? err.response.data.detail : err?.response?.data) || {};

/** Where the text in use comes from, worded for this level. */
const SourceBadge = ({ item, entityCode }) => {
  const { t } = useTranslation('admin');
  if (!item.inherited) {
    return <Badge variant="info" size="small">{entityCode ? t('messageTemplates.source.ownEntity') : t('messageTemplates.source.ownTenant')}</Badge>;
  }
  return (
    <Badge variant="default" size="small">
      {item.source === 'tenant' ? t('messageTemplates.source.tenant') : t('messageTemplates.source.default')}
    </Badge>
  );
};

const PreviewModal = ({ preview, onClose }) => {
  const { t } = useTranslation('admin');
  return (
    <Modal isOpen={Boolean(preview)} onClose={onClose} title={t('messageTemplates.preview.title', { label: preview?.label })} size="large">
      <p className="mb-3 text-sm text-ink-muted">{t('messageTemplates.preview.note')}</p>
      <div className="grid gap-3 md:grid-cols-2">
        {LANGS.map((lang) => (
          <div key={lang}>
            <p className="mb-1 text-xs font-semibold uppercase text-ink-muted">{t(`messageTemplates.lang.${lang}`)}</p>
            <p
              lang={lang}
              dir={lang === 'ar' ? 'rtl' : 'ltr'}
              className="whitespace-pre-wrap rounded-lg border border-line bg-subtle p-3 text-sm text-ink"
            >
              {preview?.text?.[lang] || '—'}
            </p>
          </div>
        ))}
      </div>
    </Modal>
  );
};

const VersionsModal = ({ open, label, versions, loading, onClose }) => {
  const { t } = useTranslation('admin');
  return (
    <Modal isOpen={open} onClose={onClose} title={t('messageTemplates.versions.title', { label })} size="large">
      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : versions.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('messageTemplates.versions.none')}</p>
      ) : (
        <ol className="space-y-3">
          {versions.map((v) => (
            <li key={v.version} className="rounded-lg border border-line p-3">
              <p className="text-sm font-medium text-ink">
                {t(v.action === 'reset' ? 'messageTemplates.versions.reset' : 'messageTemplates.versions.saved', {
                  version: v.version,
                  name: v.by?.name || t('messageTemplates.versions.someone'),
                  date: formatDateTime(v.at),
                })}
              </p>
              {v.action !== 'reset' && v.text && (
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  {LANGS.map((lang) => (
                    <p
                      key={lang}
                      lang={lang}
                      dir={lang === 'ar' ? 'rtl' : 'ltr'}
                      className="whitespace-pre-wrap rounded bg-subtle p-2 text-xs text-ink-secondary"
                    >
                      {v.text[lang] || '—'}
                    </p>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
};

const TemplateCard = ({ item, entityCode, placeholders, onChanged }) => {
  const { t } = useTranslation('admin');
  const [draft, setDraft] = useState(item.text || { en: '', ar: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);
  const [preview, setPreview] = useState(null);
  const [versions, setVersions] = useState({ open: false, loading: false, items: [] });
  const [confirmReset, setConfirmReset] = useState(false);
  const refs = { en: useRef(null), ar: useRef(null) };
  const lastFocused = useRef('en');
  const label = t(`messageTemplates.kinds.${item.kind}.label`, { defaultValue: item.label || item.kind });

  useEffect(() => {
    setDraft(item.text || { en: '', ar: '' });
    setErrors({});
  }, [item]);

  const dirty = LANGS.some((lang) => (draft[lang] || '') !== (item.text?.[lang] || ''));

  const insert = (token) => {
    const lang = lastFocused.current;
    const el = refs[lang].current;
    const value = draft[lang] || '';
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    setDraft((d) => ({ ...d, [lang]: next }));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    const missing = {};
    LANGS.forEach((lang) => {
      if (!(draft[lang] || '').trim()) missing[lang] = t('messageTemplates.errors.required');
    });
    if (Object.keys(missing).length) {
      setErrors(missing);
      return;
    }
    setBusy('save');
    setErrors({});
    try {
      await messageTemplatesAPI.save(item.kind, { en: draft.en, ar: draft.ar }, entityCode);
      toast.success(t('messageTemplates.toast.saved', { label }));
      onChanged();
    } catch (err) {
      if (isApprovalRequired(err)) {
        onChanged();
        return;
      }
      const code = codeOf(err);
      const detail = detailOf(err);
      if (code === 'unknown_placeholder' && LANGS.includes(detail.language)) {
        setErrors({
          [detail.language]: t('messageTemplates.errors.unknownPlaceholder', {
            found: (detail.found || []).join(', '),
            allowed: (detail.allowed || placeholders).join(' '),
          }),
        });
      } else if (code === 'both_languages_required') {
        setErrors({ en: t('messageTemplates.errors.required'), ar: t('messageTemplates.errors.required') });
      } else {
        toast.error(errorSummary(err));
      }
    } finally {
      setBusy(null);
    }
  };

  const reset = async () => {
    setBusy('reset');
    try {
      await messageTemplatesAPI.reset(item.kind, entityCode);
      toast.success(t('messageTemplates.toast.reset', { label }));
      setConfirmReset(false);
      onChanged();
    } catch (err) {
      if (isApprovalRequired(err)) {
        setConfirmReset(false);
        onChanged();
        return;
      }
      if (codeOf(err) === 'nothing_to_reset') {
        setConfirmReset(false);
        onChanged();
        return;
      }
      toast.error(errorSummary(err));
    } finally {
      setBusy(null);
    }
  };

  const showPreview = async () => {
    setBusy('preview');
    try {
      const text = await messageTemplatesAPI.preview(item.kind, dirty ? { en: draft.en, ar: draft.ar } : null, entityCode);
      setPreview({ label, text });
    } catch (err) {
      const detail = detailOf(err);
      if (codeOf(err) === 'unknown_placeholder' && LANGS.includes(detail.language)) {
        setErrors({
          [detail.language]: t('messageTemplates.errors.unknownPlaceholder', {
            found: (detail.found || []).join(', '),
            allowed: (detail.allowed || placeholders).join(' '),
          }),
        });
      } else {
        toast.error(errorSummary(err));
      }
    } finally {
      setBusy(null);
    }
  };

  const showVersions = async () => {
    setVersions({ open: true, loading: true, items: [] });
    try {
      setVersions({ open: true, loading: false, items: await messageTemplatesAPI.versions(item.kind, entityCode) });
    } catch (err) {
      setVersions({ open: false, loading: false, items: [] });
      toast.error(errorSummary(err));
    }
  };

  const groupId = `tpl-${item.kind}-chips`;

  return (
    <Card>
      <Card.Header>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Card.Title>{label}</Card.Title>
            <Card.Description>{t(`messageTemplates.kinds.${item.kind}.when`, { defaultValue: '' })}</Card.Description>
          </div>
          <SourceBadge item={item} entityCode={entityCode} />
        </div>
      </Card.Header>
      <Card.Content className="space-y-3">
        <div className="grid gap-4 md:grid-cols-2">
          {LANGS.map((lang) => {
            const id = `tpl-${item.kind}-${lang}`;
            const length = (draft[lang] || '').length;
            return (
              <div key={lang}>
                <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
                  {t(`messageTemplates.lang.${lang}`)}
                </label>
                <textarea
                  id={id}
                  ref={refs[lang]}
                  lang={lang}
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  rows={6}
                  maxLength={TEMPLATE_MAX_LENGTH}
                  value={draft[lang] || ''}
                  onFocus={() => { lastFocused.current = lang; }}
                  onChange={(e) => setDraft((d) => ({ ...d, [lang]: e.target.value }))}
                  aria-invalid={errors[lang] ? 'true' : undefined}
                  aria-describedby={errors[lang] ? `${id}-error` : `${id}-count`}
                  className={`w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-ring ${errors[lang] ? 'border-danger-line' : 'border-line-strong'}`}
                />
                <div className="mt-1 flex items-start justify-between gap-2">
                  {errors[lang] ? (
                    <p id={`${id}-error`} className="text-xs text-danger-fg" role="alert">{errors[lang]}</p>
                  ) : <span />}
                  <p id={`${id}-count`} className="shrink-0 text-xs text-ink-subtle" dir="ltr">
                    {t('messageTemplates.count', { n: length, max: TEMPLATE_MAX_LENGTH })}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <p id={groupId} className="mb-1 text-xs font-medium text-ink-muted">{t('messageTemplates.insert')}</p>
          <div role="group" aria-labelledby={groupId} className="flex flex-wrap gap-1.5">
            {placeholders.map((token) => (
              <button
                key={token}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(token)}
                title={t(`messageTemplates.placeholders.${token.replace(/[{}\s]/g, '')}`, { defaultValue: token })}
                className="min-h-6 rounded-full border border-line bg-subtle px-2.5 py-0.5 font-mono text-xs text-ink-secondary hover:border-line-accent hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent-ring"
                dir="ltr"
              >
                {token}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
          <Button size="small" startIcon={Save} onClick={save} isLoading={busy === 'save'} disabled={!dirty || Boolean(busy)}>
            {t('messageTemplates.save')}
          </Button>
          <Button size="small" variant="secondary" startIcon={Eye} onClick={showPreview} isLoading={busy === 'preview'} disabled={Boolean(busy)}>
            {t('messageTemplates.previewButton')}
          </Button>
          <Button size="small" variant="ghost" startIcon={History} onClick={showVersions} disabled={Boolean(busy)}>
            {t('messageTemplates.versionsButton')}
          </Button>
          {dirty && (
            <Button size="small" variant="ghost" onClick={() => { setDraft(item.text || { en: '', ar: '' }); setErrors({}); }} disabled={Boolean(busy)}>
              {t('messageTemplates.discard')}
            </Button>
          )}
          {!item.inherited && (
            <Button size="small" variant="ghost" startIcon={RotateCcw} onClick={() => setConfirmReset(true)} disabled={Boolean(busy)}>
              {t('messageTemplates.useInherited')}
            </Button>
          )}
          {item.updated_at && !item.inherited && (
            <span className="ms-auto text-xs text-ink-muted">
              {t('messageTemplates.updated', { name: item.updated_by?.name || t('messageTemplates.versions.someone'), date: formatDateTime(item.updated_at) })}
            </span>
          )}
        </div>
      </Card.Content>

      <PreviewModal preview={preview} onClose={() => setPreview(null)} />
      <VersionsModal
        open={versions.open}
        label={label}
        versions={versions.items}
        loading={versions.loading}
        onClose={() => setVersions({ open: false, loading: false, items: [] })}
      />
      <Modal
        isOpen={confirmReset}
        onClose={busy ? () => {} : () => setConfirmReset(false)}
        title={t('messageTemplates.resetConfirm.title', { label })}
        size="small"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button variant="secondary" onClick={() => setConfirmReset(false)} disabled={Boolean(busy)}>
              {t('common:actions.cancel')}
            </Button>
            <Button onClick={reset} isLoading={busy === 'reset'}>
              {t('messageTemplates.useInherited')}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">
          {entityCode ? t('messageTemplates.resetConfirm.bodyEntity') : t('messageTemplates.resetConfirm.bodyTenant')}
        </p>
      </Modal>
    </Card>
  );
};

const MessageTemplates = () => {
  const { t } = useTranslation('admin');
  useSEO({ title: t('messageTemplates.title') });
  const can = useCan();
  const canTenant = can(PERM.tenantManage);
  const ownEntity = useAuthStore((s) => s.user?.entity_code) || null;
  const [searchParams, setSearchParams] = useSearchParams();
  // A tenant admin picks the level; an entity admin always works on their own.
  const entityCode = canTenant ? searchParams.get('entity') || null : ownEntity;
  const [entities, setEntities] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!canTenant) return;
    entitiesAPI
      .list({ includeInactive: false })
      .then((list) => setEntities(Array.isArray(list) ? list : list?.items || []))
      .catch(() => setEntities([]));
  }, [canTenant]);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await messageTemplatesAPI.list(entityCode));
    } catch (err) {
      setData(null);
      setError(describeError(err).summary);
    }
  }, [entityCode]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const entityName = useMemo(() => {
    const entity = entities.find((e) => e.code === entityCode);
    return entity ? localized(entity.name) : entityCode;
  }, [entities, entityCode]);

  const pickScope = (value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set('entity', value);
    else next.delete('entity');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
          <MessageSquareText className="h-6 w-6 text-ink-muted" aria-hidden="true" />
          {t('messageTemplates.title')}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('messageTemplates.subtitle')}</p>
      </div>

      <Card>
        <Card.Content className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          {canTenant ? (
            <div className="w-full sm:max-w-sm">
              <Select label={t('messageTemplates.scope.label')} value={entityCode || ''} onChange={(e) => pickScope(e.target.value)}>
                <option value="">{t('messageTemplates.scope.tenant')}</option>
                {entityCode && !entities.some((e) => e.code === entityCode) && <option value={entityCode}>{entityCode}</option>}
                {entities.map((entity) => (
                  <option key={entity.code} value={entity.code}>{localized(entity.name) || entity.code}</option>
                ))}
              </Select>
            </div>
          ) : (
            <p className="text-sm text-ink-secondary">
              {t('messageTemplates.scope.entityOnly', { name: entityName || t('messageTemplates.scope.yourEntity') })}
            </p>
          )}
          <p className="text-xs text-ink-muted sm:max-w-md">
            {entityCode ? t('messageTemplates.scope.entityHint') : t('messageTemplates.scope.tenantHint')}
          </p>
        </Card.Content>
      </Card>

      {!canTenant && !ownEntity && <Alert variant="warning">{t('messageTemplates.noEntity')}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      {!data && !error ? (
        <div className="space-y-4">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : (
        data?.items?.map((item) => (
          <TemplateCard
            key={`${entityCode || 'tenant'}-${item.kind}`}
            item={item}
            entityCode={entityCode}
            placeholders={data.placeholders || []}
            onChanged={load}
          />
        ))
      )}
    </div>
  );
};

export default MessageTemplates;
