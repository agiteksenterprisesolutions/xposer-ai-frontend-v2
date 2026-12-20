// src/components/reports/TransferCaseModal.jsx
//
// Move a filed case to another legal entity, or to or from tenant level
// (XPAI-160, report:transfer_entity). This is the only way a case's entity
// changes.
//
// Picking the destination runs POST /transfer/preview, which changes
// nothing, and shows what would happen: the pack, each deadline (met ones
// stay), retention, tier (only ever rises), flags added and who would own
// the case. A reason is required; the transfer is audited and shown on the
// timeline. A resolved or closed case keeps its owner.
import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Building2 } from 'lucide-react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { Textarea } from '../ui/Input';
import { reportsAPI } from '../../api/reports';
import { entitiesAPI } from '../../api/entities';
import { pickLang } from '../../hooks/usePortal';
import { describeError } from '../../utils/errors';
import { CONFIDENTIALITY_TIERS } from '../../utils/reportTypes';
import { formatWhen } from './CaseGovernance';

const TENANT = '__tenant';
const REASON_MIN = 3;
const REASON_MAX = 500;
const KNOWN_ERRORS = ['unknown_entity', 'same_entity', 'not_submitted', 'case_disposed', 'people_only'];
const tierLabel = (tier) => CONFIDENTIALITY_TIERS.find((o) => o.value === tier)?.label || tier || '—';

const TransferCaseModal = ({ report, isOpen, onClose, onTransferred }) => {
  const { t, i18n } = useTranslation('cases');
  const selectId = useId();
  const [entities, setEntities] = useState(null);
  const [listError, setListError] = useState(null);
  const [target, setTarget] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const current = report?.entity_code || null;

  useEffect(() => {
    if (!isOpen) return;
    setTarget('');
    setPreview(null);
    setPreviewError(null);
    setReason('');
    setReasonError(null);
    setError(null);
    entitiesAPI
      .list()
      .then(setEntities)
      .catch((err) => setListError(describeError(err).summary));
  }, [isOpen]);

  const name = (entity) => (entity ? pickLang(entity.name, i18n.resolvedLanguage) || entity.code : t('transfer.tenantLevel'));
  const options = useMemo(
    () => (entities || []).filter((e) => e.is_active !== false && e.code !== current),
    [entities, current],
  );

  // Preview whenever the destination changes; a late answer for an older
  // choice is dropped.
  useEffect(() => {
    if (!target) return undefined;
    let live = true;
    setPreview(null);
    setPreviewError(null);
    setPreviewing(true);
    reportsAPI
      .previewTransfer(report.id, target === TENANT ? null : target)
      .then((p) => live && setPreview(p))
      .catch((err) => {
        if (!live) return;
        const { code, summary } = describeError(err);
        setPreviewError(KNOWN_ERRORS.includes(code) ? t(`transfer.errors.${code}`) : summary);
      })
      .finally(() => live && setPreviewing(false));
    return () => {
      live = false;
    };
  }, [target, report?.id, t]);

  const submit = async () => {
    if (!preview) return;
    if (reason.trim().length < REASON_MIN) {
      setReasonError(t('transfer.errors.reasonShort', { count: REASON_MIN }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await reportsAPI.transfer(report.id, { entityCode: target === TENANT ? null : target, reason: reason.trim() });
      onTransferred?.(result);
    } catch (err) {
      const { code, summary } = describeError(err);
      setError(KNOWN_ERRORS.includes(code) ? t(`transfer.errors.${code}`) : summary);
    } finally {
      setBusy(false);
    }
  };

  const currentEntity = (entities || []).find((e) => e.code === current);

  return (
    <Modal
      isOpen={isOpen}
      onClose={busy ? () => {} : onClose}
      title={t('transfer.title', { number: report?.report_number })}
      size="large"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t('common:actions.cancel')}
          </Button>
          <Button onClick={submit} isLoading={busy} disabled={!preview || previewing}>
            {t('transfer.confirm')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">{t('transfer.intro')}</p>
        <p className="flex items-center gap-2 text-sm text-ink-secondary">
          <Building2 className="h-4 w-4 text-ink-subtle" aria-hidden="true" />
          {t('transfer.now')} <span className="font-medium text-ink" dir="auto">{current ? name(currentEntity) || current : t('transfer.tenantLevel')}</span>
        </p>
        {listError && <Alert variant="error">{listError}</Alert>}
        <div>
          <label htmlFor={selectId} className="mb-1 block text-sm font-medium text-ink">
            {t('transfer.to')}
          </label>
          <select
            id={selectId}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            disabled={!entities}
            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-line-accent"
          >
            <option value="">{entities ? t('transfer.choose') : t('common:status.loading')}</option>
            {current && <option value={TENANT}>{t('transfer.tenantLevel')}</option>}
            {options.map((e) => (
              <option key={e.code} value={e.code}>
                {name(e)}
              </option>
            ))}
          </select>
        </div>

        {previewing && (
          <div className="space-y-2" aria-busy="true">
            <span className="sr-only">{t('transfer.previewing')}</span>
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {previewError && <Alert variant="error">{previewError}</Alert>}
        {preview && <PreviewTable preview={preview} name={name} />}

        {preview && (
          <Textarea
            label={t('transfer.reason')}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value.slice(0, REASON_MAX));
              setReasonError(null);
            }}
            maxLength={REASON_MAX}
            rows={3}
            required
            dir="auto"
            error={reasonError}
            helperText={reasonError ? undefined : t('transfer.reasonHint')}
          />
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </div>
    </Modal>
  );
};

/** "Before → after" for each part of the case the transfer touches. */
const PreviewTable = ({ preview, name }) => {
  const { t } = useTranslation('cases');
  const day = (v) => (v ? formatWhen(v) : t('transfer.noDeadline'));
  const pack = (j) => (j ? [j.pack_code || j.code, j.pack_version != null ? `v${j.pack_version}` : null].filter(Boolean).join(' ') || t('transfer.none') : t('transfer.none'));
  const retention = (r) =>
    !r ? t('transfer.none') : r.forever ? t('transfer.forever') : r.years != null ? t('transfer.years', { count: r.years }) : t('transfer.none');
  const owner = preview.owner || {};
  const rows = [
    [t('transfer.rows.entity'), name(preview.from), name(preview.to)],
    [t('transfer.rows.pack'), pack(preview.jurisdiction?.before), pack(preview.jurisdiction?.after)],
    ...(preview.deadlines || []).map((d) => [
      t(`transfer.clock.${d.clock}`, { defaultValue: d.clock }),
      d.met ? t('transfer.met') : day(d.before),
      d.met ? t('transfer.met') : day(d.after),
    ]),
    [t('transfer.rows.retention'), retention(preview.retention?.before), retention(preview.retention?.after)],
    [t('transfer.rows.tier'), tierLabel(preview.tier?.before), tierLabel(preview.tier?.after)],
    [t('transfer.rows.owner'), owner.before?.name || t('transfer.unassigned'), owner.after?.name || t(`transfer.outcome.${owner.outcome}`, { defaultValue: t('transfer.unassigned') })],
  ];
  const flags = preview.flags_added || [];
  const decisions = preview.regulatory_decisions_added || [];
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-ink">{t('transfer.whatChanges')}</h3>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead className="bg-subtle text-xs text-ink-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium"><span className="sr-only">{t('transfer.rows.what')}</span></th>
              <th scope="col" className="px-3 py-2 text-start font-medium">{t('transfer.before')}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium">{t('transfer.after')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {rows.map(([label, before, after]) => {
              const changed = String(before) !== String(after);
              return (
                <tr key={label}>
                  <th scope="row" className="px-3 py-2 text-start font-medium text-ink-secondary">{label}</th>
                  <td className="px-3 py-2 text-ink-muted" dir="auto">{before}</td>
                  <td className={`px-3 py-2 ${changed ? 'font-medium text-ink' : 'text-ink-muted'}`} dir="auto">
                    {changed && <ArrowRight className="me-1 inline h-3 w-3 text-accent-fg" aria-hidden="true" />}
                    {after}
                    {changed && <span className="sr-only"> {t('transfer.changed')}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {owner.kept && <p className="text-xs text-ink-muted">{t('transfer.ownerKept')}</p>}
      {owner.routing_note && <p className="text-xs text-ink-muted" dir="auto">{owner.routing_note}</p>}
      {flags.length > 0 && (
        <p className="text-xs text-ink-secondary">
          {t('transfer.flagsAdded', { flags: flags.map((f) => (typeof f === 'string' ? f : f?.label || f?.code)).join(t('records.listSeparator')) })}
        </p>
      )}
      {decisions.length > 0 && (
        <p className="text-xs text-ink-secondary">
          {t('transfer.decisionsAdded', { codes: decisions.map((d) => (typeof d === 'string' ? d : d?.label || d?.code)).join(t('records.listSeparator')) })}
        </p>
      )}
    </div>
  );
};

export default TransferCaseModal;
