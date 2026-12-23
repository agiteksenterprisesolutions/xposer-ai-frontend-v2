// src/components/users/HolidayCover.jsx
//
// "Away / holiday cover" (XPAI-151, docs ROLE_HOLDERS.md §4): name someone to
// take your new and open cases while you're away. When the cover starts your
// open cases move to them; when it ends they stay with them. An admin
// (user:update) can see everyone's cover and set it for anyone.
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { CalendarOff, Plus } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import Modal from '../ui/Modal';
import { Select, Textarea } from '../ui/Input';
import { delegationsAPI } from '../../api/roleHolders';
import { usersAPI } from '../../api/users';
import { useOrgRoles, roleCanWorkReports } from '../../hooks/useOrgRoles';
import { useCan } from '../../hooks/useCan';
import { PERM } from '../../utils/permissions';
import { COVER_ERRORS } from '../../utils/roleHolders';
import { normalizeListResponse } from '../../utils/pagination';
import { describeError } from '../../utils/errors';
import { formatDateTime } from '../../utils/formatters';

const STATUS_VARIANT = { scheduled: 'info', active: 'success', ended: 'default', cancelled: 'default' };
const nameOf = (person) => person?.name || person?.full_name || person?.username || '';
const codeOf = (err) => err?.response?.data?.detail?.code || err?.response?.data?.code;

const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const coverError = (t, err) => {
  const code = codeOf(err);
  return COVER_ERRORS.includes(code) ? t(`cover.errors.${code}`) : describeError(err).summary;
};

const CoverForm = ({ isOpen, onClose, me, isAdmin, onSaved }) => {
  const { t } = useTranslation('people');
  const { roles } = useOrgRoles({ enabled: isOpen });
  const reasonId = useId();
  const [people, setPeople] = useState([]);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const start = new Date();
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + 1);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    setForm({ user_id: me.id, delegate_id: '', starts_at: toLocalInput(start), ends_at: toLocalInput(end), reason: '' });
    setErrors({});
    setError(null);
    usersAPI
      .getAllUsers({ page: 1, page_size: 100, is_active: true })
      .then((data) => setPeople(normalizeListResponse(data).items))
      .catch(() => setPeople([]));
  }, [isOpen, me.id]);

  // People whose role handles cases (where the role list says), active, sorted.
  const caseWorkers = useMemo(() => {
    const working = new Set(roles.filter(roleCanWorkReports).map((r) => r.code));
    return people
      .filter((p) => p.is_active !== false && (!roles.length || working.has(p.role)))
      .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  }, [people, roles]);
  const delegates = caseWorkers.filter((p) => String(p.id) !== String(form.user_id));

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setError(null);
  };

  const save = async () => {
    const next = {};
    if (!form.delegate_id) next.delegate_id = t('cover.form.delegateRequired');
    if (!form.starts_at) next.starts_at = t('cover.form.startRequired');
    if (!form.ends_at) next.ends_at = t('cover.form.endRequired');
    else if (form.starts_at && new Date(form.ends_at) <= new Date(form.starts_at)) next.ends_at = t('cover.errors.bad_period');
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const body = {
        delegate_id: form.delegate_id,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
      };
      if (form.reason.trim()) body.reason = form.reason.trim();
      if (isAdmin && String(form.user_id) !== String(me.id)) body.user_id = form.user_id;
      await delegationsAPI.create(body);
      toast.success(t('cover.toast.created'));
      onSaved();
      onClose();
    } catch (err) {
      const code = codeOf(err);
      if (code === 'delegate_is_self' || code === 'unknown_delegate' || code === 'delegate_cannot_handle_cases' || code === 'delegate_away') {
        setErrors({ delegate_id: coverError(t, err) });
      } else if (code === 'bad_period') {
        setErrors({ ends_at: coverError(t, err) });
      } else {
        setError(coverError(t, err));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => {} : onClose}
      title={t('cover.form.title')}
      size="medium"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>{t('common:actions.cancel')}</Button>
          <Button onClick={save} isLoading={saving}>{t('cover.form.save')}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-secondary">{t('cover.form.intro')}</p>
        {error && <Alert variant="error">{error}</Alert>}
        {isAdmin && (
          <Select label={t('cover.form.person')} value={form.user_id || ''} onChange={(e) => set('user_id', e.target.value)}>
            <option value={me.id}>{t('cover.form.me', { name: nameOf(me) })}</option>
            {caseWorkers.filter((p) => String(p.id) !== String(me.id)).map((p) => (
              <option key={p.id} value={p.id}>{nameOf(p)}</option>
            ))}
          </Select>
        )}
        <Select
          label={t('cover.form.delegate')}
          value={form.delegate_id || ''}
          onChange={(e) => set('delegate_id', e.target.value)}
          error={errors.delegate_id}
          helperText={t('cover.form.delegateHint')}
          required
        >
          <option value="">{t('cover.form.delegatePick')}</option>
          {delegates.map((p) => (
            <option key={p.id} value={p.id}>{nameOf(p)}</option>
          ))}
        </Select>
        <div className="grid gap-4 sm:grid-cols-2">
          {['starts_at', 'ends_at'].map((field) => (
            <div key={field}>
              <label htmlFor={`${reasonId}-${field}`} className="mb-1 block text-sm font-medium text-ink">
                {t(`cover.form.${field === 'starts_at' ? 'start' : 'end'}`)}
              </label>
              <input
                id={`${reasonId}-${field}`}
                type="datetime-local"
                value={form[field] || ''}
                onChange={(e) => set(field, e.target.value)}
                aria-invalid={errors[field] ? 'true' : undefined}
                aria-describedby={errors[field] ? `${reasonId}-${field}-error` : undefined}
                required
                className={`w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-ring ${errors[field] ? 'border-danger-line' : 'border-line-strong'}`}
              />
              {errors[field] && <p id={`${reasonId}-${field}-error`} className="mt-1 text-xs text-danger-fg">{errors[field]}</p>}
            </div>
          ))}
        </div>
        <p className="text-xs text-ink-muted">{t('cover.form.startHint')}</p>
        <Textarea
          label={t('cover.form.reason')}
          value={form.reason || ''}
          onChange={(e) => set('reason', e.target.value)}
          rows={2}
          maxLength={500}
          dir="auto"
        />
      </div>
    </Modal>
  );
};

const HolidayCover = ({ user }) => {
  const { t } = useTranslation('people');
  const isAdmin = useCan()(PERM.userUpdate);
  const [scope, setScope] = useState('mine');
  const [includePast, setIncludePast] = useState(false);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(null);
  const [ending, setEnding] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems(await delegationsAPI.list({ scope, includePast }));
    } catch (err) {
      setItems([]);
      setError(describeError(err).summary);
    }
  }, [scope, includePast]);

  useEffect(() => {
    setItems(null);
    load();
  }, [load]);

  const cancel = async (item) => {
    setBusy(item.id);
    try {
      await delegationsAPI.cancel(item.id);
      toast.success(item.status === 'active' ? t('cover.toast.ended') : t('cover.toast.cancelled'));
      setEnding(null);
      load();
    } catch (err) {
      toast.error(coverError(t, err));
      setEnding(null);
      load();
    } finally {
      setBusy(null);
    }
  };

  const mineAway = (item) => String(item.user?.id) === String(user.id);
  const canCancel = (item) => (item.status === 'scheduled' || item.status === 'active') && (isAdmin || mineAway(item));

  return (
    <Card>
      <Card.Header>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Card.Title className="flex items-center gap-2">
              <CalendarOff className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              {t('cover.title')}
            </Card.Title>
            <Card.Description>{t('cover.description')}</Card.Description>
          </div>
          <Button size="small" startIcon={Plus} onClick={() => setAdding(true)}>{t('cover.add')}</Button>
        </div>
      </Card.Header>
      <Card.Content className="space-y-3">
        <div className="flex flex-wrap items-center gap-4 text-sm text-ink-secondary">
          {isAdmin && (
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-line-strong text-accent-fg focus:ring-accent-ring"
                checked={scope === 'all'}
                onChange={(e) => setScope(e.target.checked ? 'all' : 'mine')}
              />
              {t('cover.everyone')}
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-line-strong text-accent-fg focus:ring-accent-ring"
              checked={includePast}
              onChange={(e) => setIncludePast(e.target.checked)}
            />
            {t('cover.includePast')}
          </label>
        </div>
        {error && <Alert variant="error">{error}</Alert>}
        {!items && !error && <Skeleton className="h-16 w-full" />}
        {items?.length === 0 && !error && <p className="text-sm text-ink-muted">{t('cover.none')}</p>}
        {items?.length > 0 && (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="rounded-lg border border-line px-3 py-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {mineAway(item)
                        ? t('cover.youAway', { delegate: nameOf(item.delegate) })
                        : String(item.delegate?.id) === String(user.id)
                          ? t('cover.youCover', { name: nameOf(item.user) })
                          : t('cover.someoneAway', { name: nameOf(item.user), delegate: nameOf(item.delegate) })}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {t('cover.period', { from: formatDateTime(item.starts_at), to: formatDateTime(item.ends_at) })}
                    </p>
                    {item.reason && <p className="mt-0.5 text-xs text-ink-secondary" dir="auto">{item.reason}</p>}
                    {item.cases_moved > 0 && (
                      <p className="mt-0.5 text-xs text-ink-muted">{t('cover.casesMoved', { count: item.cases_moved })}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={STATUS_VARIANT[item.status] || 'default'} size="small" dot>
                      {t(`cover.status.${item.status}`, { defaultValue: item.status })}
                    </Badge>
                    {canCancel(item) && (
                      <Button variant="ghost" size="small" onClick={() => setEnding(item)} disabled={busy === item.id}>
                        {item.status === 'active' ? t('cover.endNow') : t('cover.cancel')}
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card.Content>

      <CoverForm isOpen={adding} onClose={() => setAdding(false)} me={user} isAdmin={isAdmin} onSaved={load} />
      <Modal
        isOpen={Boolean(ending)}
        onClose={busy ? () => {} : () => setEnding(null)}
        title={ending?.status === 'active' ? t('cover.confirm.endTitle') : t('cover.confirm.cancelTitle')}
        size="small"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button variant="secondary" onClick={() => setEnding(null)} disabled={Boolean(busy)}>{t('common:actions.cancel')}</Button>
            <Button onClick={() => cancel(ending)} isLoading={Boolean(busy)}>
              {ending?.status === 'active' ? t('cover.endNow') : t('cover.cancel')}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-ink-secondary">
          {ending?.status === 'active' ? t('cover.confirm.endBody') : t('cover.confirm.cancelBody')}
        </p>
      </Modal>
    </Card>
  );
};

export default HolidayCover;
