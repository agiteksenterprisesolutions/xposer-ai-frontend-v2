// src/pages/hr/HrCase.jsx
//
// One case's HR view (XPAI-131): the detriment checklist for each check-in
// (pay, promotion, appraisal, dismissal or discipline; locked once saved) and
// the register of protective measures (never deleted; ended measures can't
// change). Nothing about what was reported is shown or available here.
import { useCallback, useEffect, useId, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ArrowLeft, Lock, Pencil, Plus, ShieldCheck } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import Modal from '../../components/ui/Modal';
import Input, { Textarea } from '../../components/ui/Input';
import { hrChecksAPI, HR_ITEMS, HR_STATUSES } from '../../api/hrChecks';
import { useAuthStore } from '../../store/authStore';
import { staffPath } from '../../utils/navigation';
import { formatDate, formatDateTime } from '../../utils/formatters';
import { describeError, errorSummary } from '../../utils/errors';
import useSEO from '../../hooks/useSEO';

const codeOf = (err) => err?.response?.data?.detail?.code || err?.response?.data?.code;
const STATE_VARIANT = { not_due: 'default', due: 'warning', completed: 'success' };
const STATUS_VARIANT = { no_concern: 'success', concern: 'danger', not_applicable: 'default' };
const today = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** A saved checklist: read-only rows. */
const CompletedItems = ({ items }) => {
  const { t } = useTranslation('hr');
  return (
    <dl className="divide-y divide-line-subtle">
      {HR_ITEMS.map((key) => {
        const item = items?.[key] || {};
        return (
          <div key={key} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:justify-between">
            <dt className="text-sm text-ink">{t(`items.${key}`)}</dt>
            <dd className="sm:text-end">
              <Badge size="small" variant={STATUS_VARIANT[item.status] || 'default'} dot>
                {t(`status.${item.status}`, { defaultValue: item.status || '—' })}
              </Badge>
              {item.note && <p className="mt-1 max-w-md whitespace-pre-wrap text-xs text-ink-secondary" dir="auto">{item.note}</p>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
};

/** The four rows to fill in, with a confirm before saving (it locks). */
const ChecklistForm = ({ reportId, checklist, onSaved }) => {
  const { t } = useTranslation('hr');
  const formId = useId();
  const [values, setValues] = useState(() => Object.fromEntries(HR_ITEMS.map((k) => [k, { status: '', note: '' }])));
  const [missing, setMissing] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const due = checklist.state === 'due';

  const set = (key, changes) => {
    setValues((v) => ({ ...v, [key]: { ...v[key], ...changes } }));
    setMissing((m) => m.filter((k) => k !== key));
  };

  const ask = () => {
    const empty = HR_ITEMS.filter((k) => !values[k].status);
    if (empty.length) {
      setMissing(empty);
      return;
    }
    setConfirming(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const body = Object.fromEntries(
        HR_ITEMS.map((k) => [k, values[k].note.trim() ? { status: values[k].status, note: values[k].note.trim() } : { status: values[k].status }]),
      );
      const view = await hrChecksAPI.complete(reportId, checklist.checkin, body);
      toast.success(HR_ITEMS.some((k) => values[k].status === 'concern') ? t('checklist.savedConcern') : t('checklist.saved'));
      setConfirming(false);
      onSaved(view);
    } catch (err) {
      const code = codeOf(err);
      setConfirming(false);
      if (code === 'already_completed' || code === 'not_due_yet') {
        toast.error(t(`checklist.errors.${code}`));
        onSaved(null);
      } else {
        setError(errorSummary(err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {!due && <p className="text-sm text-ink-muted">{t('checklist.notDue', { date: formatDate(checklist.due_at) })}</p>}
      {error && <Alert variant="error">{error}</Alert>}
      <div className="divide-y divide-line-subtle">
        {HR_ITEMS.map((key) => {
          const groupId = `${formId}-${key}`;
          const invalid = missing.includes(key);
          return (
            <div key={key} className="space-y-2 py-3">
              <div
                role="radiogroup"
                aria-labelledby={groupId}
                aria-required="true"
                aria-invalid={invalid ? 'true' : undefined}
                aria-describedby={invalid ? `${groupId}-error` : undefined}
                className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <p id={groupId} className="text-sm font-medium text-ink">{t(`items.${key}`)}</p>
                <div className="flex flex-wrap gap-2">
                  {HR_STATUSES.map((status) => {
                    const on = values[key].status === status;
                    return (
                      <label
                        key={status}
                        className={`flex min-h-6 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                          on ? 'border-line-accent bg-accent-soft font-medium text-ink' : 'border-line text-ink-secondary hover:border-line-strong'
                        } ${due ? '' : 'cursor-not-allowed opacity-60'}`}
                      >
                        <input
                          type="radio"
                          name={`${formId}-${key}`}
                          value={status}
                          checked={on}
                          disabled={!due}
                          onChange={() => set(key, { status })}
                          className="accent-accent"
                        />
                        {t(`status.${status}`)}
                      </label>
                    );
                  })}
                </div>
              </div>
              {invalid && <p id={`${groupId}-error`} className="text-xs text-danger-fg">{t('checklist.chooseOne')}</p>}
              <Textarea
                label={t('checklist.note')}
                value={values[key].note}
                onChange={(e) => set(key, { note: e.target.value })}
                rows={2}
                maxLength={1000}
                disabled={!due}
                dir="auto"
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={ask} disabled={!due}>{t('checklist.save')}</Button>
        <p className="flex items-center gap-1 text-xs text-ink-muted">
          <Lock className="h-3 w-3" aria-hidden="true" /> {t('checklist.locksHint')}
        </p>
      </div>
      <Modal
        isOpen={confirming}
        onClose={saving ? () => {} : () => setConfirming(false)}
        title={t('checklist.confirmTitle')}
        size="small"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={saving}>{t('common:actions.cancel')}</Button>
            <Button onClick={save} isLoading={saving}>{t('checklist.confirm')}</Button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">{t('checklist.confirmBody')}</p>
      </Modal>
    </div>
  );
};

/** Add a measure, or change an active one's owner, end date or note. */
const MeasureForm = ({ isOpen, onClose, reportId, measure, onSaved }) => {
  const { t } = useTranslation('hr');
  const editing = Boolean(measure);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      measure: measure?.measure || '',
      owner: measure?.owner || '',
      start_date: measure?.start_date || today(),
      end_date: measure?.end_date || '',
      note: measure?.note || '',
    });
    setErrors({});
    setError(null);
  }, [isOpen, measure]);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const save = async () => {
    const next = {};
    if (!editing && form.measure.trim().length < 3) next.measure = t('measures.form.measureRequired');
    if (!form.owner.trim()) next.owner = t('measures.form.ownerRequired');
    if (!editing && !form.start_date) next.start_date = t('measures.form.startRequired');
    if (form.end_date && form.start_date && form.end_date < form.start_date) next.end_date = t('measures.form.endBeforeStart');
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        const changes = {};
        if (form.owner.trim() !== (measure.owner || '')) changes.owner = form.owner.trim();
        if ((form.end_date || null) !== (measure.end_date || null)) changes.end_date = form.end_date || null;
        if (form.note.trim() !== (measure.note || '')) changes.note = form.note.trim() || null;
        if (Object.keys(changes).length) await hrChecksAPI.updateMeasure(reportId, measure.id, changes);
      } else {
        await hrChecksAPI.addMeasure(reportId, {
          measure: form.measure.trim(),
          owner: form.owner.trim(),
          start_date: form.start_date,
          end_date: form.end_date || null,
          note: form.note.trim() || null,
        });
      }
      toast.success(editing ? t('measures.toast.saved') : t('measures.toast.added'));
      onSaved();
      onClose();
    } catch (err) {
      if (codeOf(err) === 'measure_ended') {
        setError(t('measures.errors.measure_ended'));
        onSaved();
      } else {
        setError(errorSummary(err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => {} : onClose}
      title={editing ? t('measures.form.editTitle') : t('measures.form.addTitle')}
      size="medium"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>{t('common:actions.cancel')}</Button>
          <Button onClick={save} isLoading={saving}>{editing ? t('measures.form.save') : t('measures.form.add')}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        {editing ? (
          <p className="whitespace-pre-wrap rounded-lg bg-subtle px-3 py-2 text-sm text-ink" dir="auto">{measure.measure}</p>
        ) : (
          <Textarea
            label={t('measures.form.measure')}
            value={form.measure || ''}
            onChange={(e) => set('measure', e.target.value)}
            rows={3}
            maxLength={1000}
            error={errors.measure}
            helperText={t('measures.form.measureHint')}
            required
            dir="auto"
          />
        )}
        <Input
          label={t('measures.form.owner')}
          value={form.owner || ''}
          onChange={(e) => set('owner', e.target.value)}
          maxLength={200}
          error={errors.owner}
          helperText={t('measures.form.ownerHint')}
          required
          dir="auto"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            type="date"
            label={t('measures.form.start')}
            value={form.start_date || ''}
            onChange={(e) => set('start_date', e.target.value)}
            error={errors.start_date}
            disabled={editing}
            required={!editing}
          />
          <Input
            type="date"
            label={t('measures.form.end')}
            value={form.end_date || ''}
            onChange={(e) => set('end_date', e.target.value)}
            error={errors.end_date}
            helperText={t('measures.form.endHint')}
          />
        </div>
        <Textarea
          label={t('measures.form.note')}
          value={form.note || ''}
          onChange={(e) => set('note', e.target.value)}
          rows={2}
          maxLength={1000}
          dir="auto"
        />
      </div>
    </Modal>
  );
};

const HrCase = () => {
  const { t } = useTranslation('hr');
  const { reportId } = useParams();
  const orgSlug = useAuthStore((s) => s.user?.organization_slug);
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // { measure } or { measure: null } to add
  const [ending, setEnding] = useState(null);
  const [busy, setBusy] = useState(false);
  useSEO({ title: view ? t('case.seoTitle', { number: view.report_number }) : t('queue.title') });

  const load = useCallback(async () => {
    try {
      setView(await hrChecksAPI.getCase(reportId));
      setError(null);
    } catch (err) {
      const d = describeError(err);
      setError(d.status === 404 ? t('case.notFound') : d.summary);
    }
  }, [reportId, t]);

  useEffect(() => {
    load();
  }, [load]);

  const endMeasure = async () => {
    setBusy(true);
    try {
      await hrChecksAPI.updateMeasure(reportId, ending.id, { ended: true });
      toast.success(t('measures.toast.ended'));
    } catch (err) {
      toast.error(codeOf(err) === 'measure_ended' ? t('measures.errors.measure_ended') : errorSummary(err));
    } finally {
      setBusy(false);
      setEnding(null);
      load();
    }
  };

  const back = (
    <Button variant="ghost" size="small" to={staffPath(orgSlug, 'hr-checks')} startIcon={ArrowLeft}>
      {t('case.back')}
    </Button>
  );

  if (error && !view) {
    return (
      <div className="space-y-4">
        {back}
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="space-y-4">
        {back}
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  const measures = view.measures || [];

  return (
    <div className="space-y-6">
      {back}
      <div>
        <h1 className="text-2xl font-bold text-ink">
          {t('case.title')} <span dir="ltr">#{view.report_number}</span>
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {t('case.meta', { entity: view.entity_code || t('stats.tenant'), date: formatDate(view.closed_at) })}
        </p>
        <p className="mt-2 max-w-3xl text-xs text-ink-muted">{t('case.privacy')}</p>
      </div>

      {(view.checklists || []).map((checklist) => (
        <Card key={checklist.checkin}>
          <Card.Header>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Card.Title>{t('checklist.title', { count: checklist.months })}</Card.Title>
                <Card.Description>{t('checklist.dueOn', { date: formatDate(checklist.due_at) })}</Card.Description>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge size="small" variant={STATE_VARIANT[checklist.state] || 'default'} dot>
                  {t(`state.${checklist.state}`, { defaultValue: checklist.state })}
                </Badge>
                {checklist.concern && <Badge size="small" variant="danger">{t('checklist.concern')}</Badge>}
              </div>
            </div>
          </Card.Header>
          <Card.Content>
            {checklist.state === 'completed' ? (
              <>
                <CompletedItems items={checklist.items} />
                <p className="mt-2 text-xs text-ink-muted">
                  {t('checklist.completedBy', {
                    name: checklist.completed_by?.name || t('checklist.someone'),
                    date: formatDateTime(checklist.completed_at),
                  })}
                </p>
              </>
            ) : (
              <ChecklistForm reportId={reportId} checklist={checklist} onSaved={(v) => (v ? setView(v) : load())} />
            )}
          </Card.Content>
        </Card>
      ))}
      {(view.checklists || []).length === 0 && <Alert variant="info">{t('case.noCheckins')}</Alert>}

      <Card>
        <Card.Header>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <Card.Title className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                {t('measures.title')}
              </Card.Title>
              <Card.Description>{t('measures.description')}</Card.Description>
            </div>
            <Button size="small" startIcon={Plus} onClick={() => setEditing({ measure: null })}>{t('measures.add')}</Button>
          </div>
        </Card.Header>
        <Card.Content>
          {measures.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('measures.none')}</p>
          ) : (
            <ul className="space-y-2">
              {measures.map((m) => {
                const active = m.status !== 'ended';
                return (
                  <li key={m.id} className="rounded-lg border border-line px-3 py-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="whitespace-pre-wrap text-sm font-medium text-ink" dir="auto">{m.measure}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {t('measures.owner', { owner: m.owner })} ·{' '}
                          {m.end_date
                            ? t('measures.period', { from: formatDate(`${m.start_date}T12:00:00`), to: formatDate(`${m.end_date}T12:00:00`) })
                            : t('measures.since', { from: formatDate(`${m.start_date}T12:00:00`) })}
                        </p>
                        {m.note && <p className="mt-0.5 whitespace-pre-wrap text-xs text-ink-secondary" dir="auto">{m.note}</p>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge size="small" variant={active ? 'success' : 'default'} dot>
                          {t(`measures.status.${m.status}`, { defaultValue: m.status })}
                        </Badge>
                        {active && (
                          <>
                            <Button
                              variant="ghost"
                              size="small"
                              aria-label={t('measures.editAria', { measure: m.measure.slice(0, 60) })}
                              onClick={() => setEditing({ measure: m })}
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button variant="ghost" size="small" onClick={() => setEnding(m)}>{t('measures.end')}</Button>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card.Content>
      </Card>

      <MeasureForm
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        reportId={reportId}
        measure={editing?.measure || null}
        onSaved={load}
      />
      <Modal
        isOpen={Boolean(ending)}
        onClose={busy ? () => {} : () => setEnding(null)}
        title={t('measures.confirmEnd.title')}
        size="small"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button variant="secondary" onClick={() => setEnding(null)} disabled={busy}>{t('common:actions.cancel')}</Button>
            <Button onClick={endMeasure} isLoading={busy}>{t('measures.end')}</Button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">{t('measures.confirmEnd.body')}</p>
      </Modal>
    </div>
  );
};

export default HrCase;
