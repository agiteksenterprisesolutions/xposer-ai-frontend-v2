// src/components/reports/TasksCard.jsx
//
// Investigation tasks on a case (XPAI-162, docs TASKS_AND_NOTES.md): who does
// what by when. Shown to people with case:investigate; adding and changing
// also need report:manage. The owner must be someone who can open the case
// and investigate it, so the picker lists people whose role has
// case:investigate (or, where role permissions aren't visible, anyone who can
// work cases, and the server refuses the rest with owner_cannot_work).
//
// No delete: a task is cancelled, and a done or cancelled task can only be
// reopened. Reminder emails go to the owner from the server.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ListTodo, Pencil, Plus } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Modal from '../ui/Modal';
import Skeleton from '../ui/Skeleton';
import Input, { Select, Textarea } from '../ui/Input';
import { tasksAPI, isFinished } from '../../api/tasks';
import { useOrgRoles } from '../../hooks/useOrgRoles';
import { PERM } from '../../utils/permissions';
import { formatDateTime } from '../../utils/formatters';
import { taskErrorText } from '../../utils/tasks';

const STATUS_VARIANT = { open: 'info', in_progress: 'primary', done: 'success', cancelled: 'default' };
// <input type="datetime-local"> works in local time without an offset.
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

export const TaskStatus = ({ task }) => {
  const { t } = useTranslation('cases');
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge variant={STATUS_VARIANT[task.status] || 'default'} size="small" dot>
        {t(`tasks.status.${task.status}`, { defaultValue: task.status })}
      </Badge>
      {task.overdue && (
        <Badge variant="danger" size="small">
          {t('tasks.overdue')}
        </Badge>
      )}
    </span>
  );
};

const TaskForm = ({ isOpen, onClose, task, owners, reportId, onSaved }) => {
  const { t } = useTranslation('cases');
  const editing = Boolean(task);
  const [form, setForm] = useState({ title: '', description: '', owner_id: '', due_at: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      title: task?.title || '',
      description: task?.description || '',
      owner_id: task?.owner?.id ? String(task.owner.id) : '',
      due_at: toLocalInput(task?.due_at),
    });
    setErrors({});
    setServerError(null);
  }, [isOpen, task]);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const save = async () => {
    const next = {};
    if (!form.title.trim()) next.title = t('tasks.errors.title_required');
    if (!form.owner_id) next.owner_id = t('tasks.form.ownerRequired');
    if (!form.due_at) next.due_at = t('tasks.form.dueRequired');
    setErrors(next);
    if (Object.keys(next).length) return;

    const body = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      owner_id: form.owner_id,
      due_at: fromLocalInput(form.due_at),
    };
    // On a change, send only what changed (new owner or due time → fresh reminders).
    const payload = editing
      ? Object.fromEntries(
          Object.entries(body).filter(([key, value]) => {
            if (key === 'owner_id') return value !== String(task.owner?.id || '');
            if (key === 'due_at') return toLocalInput(value) !== toLocalInput(task.due_at);
            return (value || '') !== (task[key] || '');
          }),
        )
      : body;
    if (editing && !Object.keys(payload).length) return onClose();

    setSaving(true);
    setServerError(null);
    try {
      const saved = editing ? await tasksAPI.update(reportId, task.id, payload) : await tasksAPI.add(reportId, payload);
      toast.success(editing ? t('tasks.toast.saved') : t('tasks.toast.added'));
      onSaved(saved);
      onClose();
    } catch (err) {
      const text = taskErrorText(t, err);
      const code = err?.response?.data?.detail?.code;
      if (code === 'owner_cannot_work') setErrors({ owner_id: text });
      else if (code === 'title_required') setErrors({ title: text });
      else setServerError(text);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => {} : onClose}
      title={editing ? t('tasks.form.editTitle') : t('tasks.form.addTitle')}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t('common:actions.cancel')}
          </Button>
          <Button onClick={save} isLoading={saving} disabled={saving}>
            {editing ? t('tasks.form.save') : t('tasks.form.add')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input label={t('tasks.form.title')} value={form.title} onChange={set('title')} error={errors.title} required maxLength={200} dir="auto" />
        <Textarea label={t('tasks.form.description')} value={form.description} onChange={set('description')} rows={3} maxLength={2000} dir="auto" />
        <Select label={t('tasks.form.owner')} value={form.owner_id} onChange={set('owner_id')} error={errors.owner_id} required helperText={t('tasks.form.ownerHint')}>
          <option value="">{t('tasks.form.ownerPick')}</option>
          {owners.map((person) => (
            <option key={person.id} value={String(person.id)}>
              {person.full_name || person.name || person.email}
            </option>
          ))}
        </Select>
        <Input
          type="datetime-local"
          label={t('tasks.form.due')}
          value={form.due_at}
          onChange={set('due_at')}
          error={errors.due_at}
          required
          helperText={t('tasks.form.dueHint')}
        />
        {serverError && <p className="text-sm text-danger-fg" role="alert">{serverError}</p>}
      </div>
    </Modal>
  );
};

const TasksCard = ({ report, users = [], canManage = false, onChanged }) => {
  const { t } = useTranslation('cases');
  const reportId = report?.id;
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // null | 'new' | task
  const [busy, setBusy] = useState(null);
  const [showFinished, setShowFinished] = useState(false);
  const { roles } = useOrgRoles({ enabled: canManage });

  const load = useCallback(async () => {
    if (!reportId) return;
    try {
      setTasks(await tasksAPI.list(reportId));
      setError(null);
    } catch (err) {
      setTasks([]);
      setError(taskErrorText(t, err));
    }
  }, [reportId, t]);

  useEffect(() => {
    load();
  }, [load]);

  // People who can investigate, by role permissions. Non-admins see roles
  // without permissions; then any listed role counts and the server has the
  // last word (owner_cannot_work).
  const owners = useMemo(() => {
    const investigating = new Set(
      roles
        .filter((role) => !Array.isArray(role.permissions) || role.permissions.includes(PERM.caseInvestigate))
        .map((role) => role.code),
    );
    return users
      .filter((u) => u.is_active !== false && investigating.has(u.role))
      .sort((a, b) => String(a.full_name || a.name || a.email).localeCompare(String(b.full_name || b.name || b.email)));
  }, [roles, users]);

  const changeStatus = async (task, status) => {
    setBusy(task.id);
    try {
      await tasksAPI.update(reportId, task.id, { status });
      toast.success(t(`tasks.toast.${status}`));
      await load();
      onChanged?.();
    } catch (err) {
      toast.error(taskErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const active = (tasks || []).filter((task) => !isFinished(task));
  const finished = (tasks || []).filter(isFinished);
  const shown = showFinished ? [...active, ...finished] : active;

  return (
    <Card>
      <Card.Header className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle">
        <Card.Title className="flex items-center gap-2">
          <ListTodo className="h-5 w-5 text-accent-fg" aria-hidden="true" />
          {t('tasks.title')}
          {tasks && active.length > 0 && <span className="text-sm font-normal text-ink-muted">({active.length})</span>}
        </Card.Title>
        {canManage && (
          <Button variant="secondary" size="small" startIcon={Plus} onClick={() => setEditing('new')}>
            {t('tasks.add')}
          </Button>
        )}
      </Card.Header>
      <Card.Content className="pt-4">
        {!tasks ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : error ? (
          <p className="text-sm text-danger-fg">{error}</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-ink-muted">{finished.length ? t('tasks.noneOpen') : t('tasks.none')}</p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {shown.map((task) => {
              const done = isFinished(task);
              return (
                <li key={task.id} className={`py-3 ${task.overdue ? 'rounded-lg bg-danger-soft px-2' : ''}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-medium ${done ? 'text-ink-muted line-through' : 'text-ink'}`} dir="auto">
                        {task.title}
                      </p>
                      {task.description && (
                        <p className="mt-0.5 whitespace-pre-wrap text-sm text-ink-secondary" dir="auto">
                          {task.description}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-ink-muted">
                        {t('tasks.meta', {
                          owner: task.owner?.name || t('tasks.noOwner'),
                          due: formatDateTime(task.due_at),
                        })}
                      </p>
                    </div>
                    <TaskStatus task={task} />
                  </div>
                  {canManage && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {done ? (
                        <Button variant="ghost" size="small" onClick={() => changeStatus(task, 'open')} disabled={busy === task.id}>
                          {t('tasks.reopen')}
                        </Button>
                      ) : (
                        <>
                          {task.status === 'open' && (
                            <Button variant="ghost" size="small" onClick={() => changeStatus(task, 'in_progress')} disabled={busy === task.id}>
                              {t('tasks.start')}
                            </Button>
                          )}
                          <Button variant="ghost" size="small" onClick={() => changeStatus(task, 'done')} disabled={busy === task.id}>
                            {t('tasks.markDone')}
                          </Button>
                          <Button variant="ghost" size="small" startIcon={Pencil} onClick={() => setEditing(task)} disabled={busy === task.id}>
                            {t('tasks.edit')}
                          </Button>
                          <Button variant="ghost" size="small" onClick={() => changeStatus(task, 'cancelled')} disabled={busy === task.id}>
                            {t('tasks.cancel')}
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {tasks && finished.length > 0 && (
          <button
            type="button"
            className="mt-3 text-sm font-medium text-link hover:underline"
            aria-expanded={showFinished}
            onClick={() => setShowFinished((v) => !v)}
          >
            {showFinished ? t('tasks.hideFinished') : t('tasks.showFinished', { count: finished.length })}
          </button>
        )}
      </Card.Content>

      <TaskForm
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        task={editing === 'new' ? null : editing}
        owners={owners}
        reportId={reportId}
        onSaved={() => {
          load();
          onChanged?.();
        }}
      />
    </Card>
  );
};

export default TasksCard;
