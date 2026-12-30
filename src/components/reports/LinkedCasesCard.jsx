// src/components/reports/LinkedCasesCard.jsx
//
// Linked cases (XPAI-167): related cases, duplicates and retaliation
// concerns, listed from both sides. GET /reports/{id}/links needs
// message:read_internal; adding and removing need report:manage and access
// to both cases.
//
// A link to a case the viewer can't open isn't sent at all, so the panel
// never shows a count or a placeholder for one. A duplicate keeps both cases
// open; it's only counted once in statistics.
//
// The backend's `label` is English, so the label is worded here from `type`
// and `direction` (outgoing = this case is the duplicate / the concern).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Link2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { Select, Textarea } from '../ui/Input';
import CaseSearchField from './CaseSearchField';
import { StatusBadge } from '../ui/Badge';
import { ConfirmationModal } from '../ui/Modal';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { casePath } from '../../utils/navigation';
import { formatWhen } from './CaseGovernance';
import SuggestedCases from './SuggestedCases';

const LINK_TYPES = ['related', 'duplicate_of', 'retaliation_of'];
const REASON_MAX = 500;
const KNOWN_ERRORS = ['self_link', 'link_exists', 'already_duplicate', 'duplicate_of_duplicate', 'has_duplicates'];

/** "Duplicate of", "Has duplicate", … from this case's side. */
const linkLabel = (t, link) => {
  if (link?.type === 'related') return t('links.label.related');
  if (LINK_TYPES.includes(link?.type)) return t(`links.label.${link.type}_${link.direction === 'incoming' ? 'in' : 'out'}`);
  return link?.label || link?.type || '';
};

// `refreshKey`: change it to reload the links, e.g. after flagging a retaliation
// concern with an earlier case, which adds a link from outside this card (XPAI-129).
const LinkedCasesCard = ({ report, orgSlug, canManage, onChanged, refreshKey }) => {
  const { t } = useTranslation('cases');
  const [links, setLinks] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ to: '', type: 'related', reason: '' });
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null); // the link being confirmed
  const [removeBusy, setRemoveBusy] = useState(false);

  const load = useCallback(() => {
    setLoadError(null);
    reportsAPI
      .listLinks(report.id)
      .then(setLinks)
      .catch((err) => setLoadError(describeError(err).summary));
  }, [report.id]);
  useEffect(load, [load, refreshKey]);

  const closeForm = () => {
    setAdding(false);
    setForm({ to: '', type: 'related', reason: '' });
    setFormError(null);
  };

  const add = async (event) => {
    event.preventDefault();
    const to = form.to.trim().replace(/^#/, '');
    if (!to) {
      setFormError(t('links.errors.noCase'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await reportsAPI.addLink(report.id, { to, type: form.type, reason: form.reason.trim() });
      toast.success(t('links.added'));
      closeForm();
      load();
      onChanged?.();
    } catch (err) {
      const { status, code, summary } = describeError(err);
      if (KNOWN_ERRORS.includes(code)) setFormError(t(`links.errors.${code}`));
      else if (status === 404) setFormError(t('links.errors.notFound'));
      else setFormError(summary);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      const rest = await reportsAPI.removeLink(report.id, removing.id);
      if (rest) setLinks(rest);
      else load();
      toast.success(t('links.removed'));
      setRemoving(null);
      onChanged?.();
    } catch (err) {
      toast.error(describeError(err).summary);
      setRemoving(null);
      load();
    } finally {
      setRemoveBusy(false);
    }
  };

  // Nothing to show and nothing the viewer may do: stay out of the way.
  if (links && links.length === 0 && !canManage) return null;

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-accent-fg" aria-hidden="true" />
          {t('links.title')}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-3">
        {loadError && <Alert variant="error">{loadError}</Alert>}
        {!links && !loadError && <Skeleton className="h-12 w-full" />}
        {links?.length === 0 && <p className="text-sm text-ink-muted">{t('links.none')}</p>}
        {links?.length > 0 && (
          <ul className="divide-y divide-line-subtle">
            {links.map((link) => (
              <li key={link.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{linkLabel(t, link)}</p>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      to={casePath(orgSlug, link.case?.id)}
                      className="font-medium text-link underline-offset-4 hover:underline"
                    >
                      <span dir="ltr">#{link.case?.report_number}</span>
                    </Link>
                    {link.case?.title && (
                      <p className="truncate text-sm text-ink-secondary" dir="auto">{link.case.title}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {link.case?.status && <StatusBadge status={link.case.status} />}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setRemoving(link)}
                        aria-label={t('links.remove', { number: link.case?.report_number })}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-danger-soft hover:text-danger-fg"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                {link.reason && (
                  <p className="text-sm text-ink-muted">
                    {t('history.reason')} <span className="text-ink-secondary" dir="auto">{link.reason}</span>
                  </p>
                )}
                {(link.created_by?.name || link.created_at) && (
                  <p className="text-xs text-ink-muted">
                    {link.created_by?.name
                      ? t('links.byOn', { name: link.created_by.name, date: formatWhen(link.created_at, { time: false }) })
                      : formatWhen(link.created_at, { time: false })}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        {/* Suggested related and duplicate cases (XPAI-135): report:manage. */}
        {canManage && (
          <SuggestedCases
            report={report}
            orgSlug={orgSlug}
            onLinked={() => {
              load();
              onChanged?.();
            }}
          />
        )}

        {canManage && !adding && (
          <Button variant="secondary" size="small" startIcon={Plus} onClick={() => setAdding(true)} fullWidth>
            {t('links.add')}
          </Button>
        )}
        {canManage && adding && (
          <form className="space-y-3 border-t border-line-subtle pt-3" onSubmit={add} noValidate>
            <CaseSearchField
              value={form.to}
              onChange={(to) => {
                setForm((f) => ({ ...f, to }));
                setFormError(null);
              }}
              excludeIds={[report.id, ...(links || []).map((l) => l.case?.id).filter(Boolean)]}
              autoFocus
            />
            <Select
              label={t('links.type')}
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
              helperText={t(`links.typeHint.${form.type}`)}
            >
              {LINK_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`links.typeOption.${type}`)}
                </option>
              ))}
            </Select>
            <Textarea
              label={t('links.reason')}
              value={form.reason}
              onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value.slice(0, REASON_MAX) }))}
              maxLength={REASON_MAX}
              rows={2}
              dir="auto"
              helperText={t('links.reasonHint', { count: REASON_MAX - form.reason.length })}
            />
            {formError && <Alert variant="error">{formError}</Alert>}
            <div className="flex gap-2">
              <Button type="submit" size="small" startIcon={Link2} isLoading={busy} className="flex-1">
                {t('links.save')}
              </Button>
              <Button type="button" variant="ghost" size="small" onClick={closeForm} disabled={busy}>
                {t('common:actions.cancel')}
              </Button>
            </div>
          </form>
        )}
      </Card.Content>
      <ConfirmationModal
        isOpen={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        title={t('links.removeTitle')}
        message={t(removing?.type === 'duplicate_of' ? 'links.removeBodyDuplicate' : 'links.removeBody', {
          number: removing?.case?.report_number,
        })}
        confirmText={t('links.removeConfirm')}
        destructive
        isLoading={removeBusy}
      />
    </Card>
  );
};

export default LinkedCasesCard;
