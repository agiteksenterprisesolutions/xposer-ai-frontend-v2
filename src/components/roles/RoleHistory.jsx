// src/components/roles/RoleHistory.jsx
//
// Dated role holdings (XPAI-151): the roles one person has held
// (RoleHistoryModal, from the users screen), and who held a role on a given
// day (RoleHoldersOn, on the role editor). Tenant admin only.
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import Badge from '../ui/Badge';
import Skeleton from '../ui/Skeleton';
import Alert from '../ui/Alert';
import { roleHoldersAPI } from '../../api/roleHolders';
import { useOrgRoles } from '../../hooks/useOrgRoles';
import { describeError } from '../../utils/errors';
import { formatDateTime } from '../../utils/formatters';

const personOf = (value) => (value && typeof value === 'object' ? value.name || value.full_name || value.username : value) || null;

const Holding = ({ item, roleName, showPerson }) => {
  const { t } = useTranslation('people');
  const current = !item.valid_to;
  const startedBy = personOf(item.started_by);
  const endedBy = personOf(item.ended_by);
  return (
    <li className="rounded-lg border border-line px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-ink">
          {roleName && roleName(item.role)}
          {showPerson && <span dir="auto">{item.user_name || item.user_id}</span>}
        </p>
        {current && <Badge variant="success" size="small" dot>{t('roleHistory.current')}</Badge>}
      </div>
      <p className="mt-0.5 text-xs text-ink-muted">
        {current
          ? t('roleHistory.since', { from: formatDateTime(item.valid_from) })
          : t('roleHistory.between', { from: formatDateTime(item.valid_from), to: formatDateTime(item.valid_to) })}
      </p>
      {(startedBy || endedBy) && (
        <p className="mt-0.5 text-xs text-ink-subtle">
          {[startedBy && t('roleHistory.startedBy', { name: startedBy }), endedBy && t('roleHistory.endedBy', { name: endedBy })]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
    </li>
  );
};

/** The roles a person has held, newest first. */
export const RoleHistoryModal = ({ user, onClose }) => {
  const { t } = useTranslation('people');
  const { nameFor } = useOrgRoles();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const name = user?.full_name || user?.username;

  useEffect(() => {
    if (!user) return undefined;
    let live = true;
    setItems(null);
    setError(null);
    roleHoldersAPI
      .ofUser(user.id)
      .then((list) => live && setItems([...list].reverse()))
      .catch((err) => live && setError(describeError(err).summary));
    return () => {
      live = false;
    };
  }, [user]);

  return (
    <Modal isOpen={Boolean(user)} onClose={onClose} title={t('roleHistory.title', { name })} size="medium">
      <p className="mb-3 text-sm text-ink-muted">{t('roleHistory.intro')}</p>
      {error && <Alert variant="error">{error}</Alert>}
      {!items && !error && (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}
      {items?.length === 0 && <p className="text-sm text-ink-muted">{t('roleHistory.none')}</p>}
      {items?.length > 0 && (
        <ol className="space-y-2">
          {items.map((item, i) => (
            <Holding key={`${item.role}-${item.valid_from}-${i}`} item={item} roleName={nameFor} />
          ))}
        </ol>
      )}
    </Modal>
  );
};

const todayInput = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** "Who held this role on…": a date, and the holders at the end of that day. */
export const RoleHoldersOn = ({ roleCode }) => {
  const { t } = useTranslation('people');
  const dateId = useId();
  const [day, setDay] = useState(todayInput());
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!roleCode || !day) return undefined;
    let live = true;
    setItems(null);
    setError(null);
    // The end of the chosen day, in the viewer's time zone; today means now.
    const at = day === todayInput() ? undefined : new Date(`${day}T23:59:59`).toISOString();
    roleHoldersAPI
      .ofRole(roleCode, at)
      .then((list) => live && setItems(list))
      .catch((err) => live && setError(describeError(err).summary));
    return () => {
      live = false;
    };
  }, [roleCode, day]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor={dateId} className="mb-1 block text-sm font-medium text-ink">{t('roleHistory.heldOn')}</label>
          <input
            id={dateId}
            type="date"
            max={todayInput()}
            value={day}
            onChange={(e) => setDay(e.target.value || todayInput())}
            className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent-ring"
          />
        </div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {!items && !error && <Skeleton className="h-12 w-full" />}
      {items?.length === 0 && <p className="text-sm text-ink-muted">{t('roleHistory.nobody')}</p>}
      {items?.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {items.map((item, i) => (
            <Holding key={`${item.user_id}-${item.valid_from}-${i}`} item={item} showPerson />
          ))}
        </ul>
      )}
    </div>
  );
};
