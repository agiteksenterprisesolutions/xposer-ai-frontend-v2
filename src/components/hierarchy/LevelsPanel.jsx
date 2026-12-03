// src/components/hierarchy/LevelsPanel.jsx
//
// The ladder, most senior first. There is no fixed set of tiers: add as many
// as the organization has.
//
// Reordering (XPAI-247) is a draft: levels are dragged, or moved with the
// arrows (the keyboard way), and nothing is sent until "Save order". The whole
// order goes in one call (orgHierarchyAPI.reorderLevels), so escalation never
// sees a half-finished ladder and conflicts are checked against the final
// order. Cancel drops the draft; leaving with one unsaved asks first.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Eye, GripVertical, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { intlLocale } from '../../utils/locale';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Alert from '../ui/Alert';
import { ConfirmationModal } from '../ui/Modal';
import LevelEditorModal from './LevelEditorModal';
import { orgHierarchyAPI } from '../../api/orgHierarchy';
import { useOrgRoles } from '../../hooks/useOrgRoles';
import { moveInOrder, nextRank, sortLevels } from '../../utils/hierarchy';
import { errorSummary } from '../../utils/errors';
import { useAuthStore } from '../../store/authStore';
import { staffPath } from '../../utils/navigation';

const ALIAS_PREVIEW = 3;

/** The roles that sit at a level — derived from the roles, read-only. */
const levelRoles = (level) => (Array.isArray(level.roles) ? level.roles : []);

// How many names to list when a level can't be deleted.
const PEOPLE_SHOWN = 5;

/** Where a dragged row would land: before or after the row under the pointer. */
const dropIndex = (event, index) => {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2 ? index : index + 1;
};

const DropLine = () => <li className="mx-4 h-0.5 list-none rounded-full bg-accent" aria-hidden="true" />;

const sameOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

const LevelsPanel = ({ levels, memberCounts, canManage, onChanged, onDirtyChange }) => {
  const { t } = useTranslation('hierarchy');
  const { nameFor } = useOrgRoles();
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState(null); // { level } — null level means create
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  // 409 level_in_use from the last delete: { title, message, roles }.
  const [deleteBlocked, setDeleteBlocked] = useState(null);
  const orgSlug = useAuthStore((state) => state.user?.organization_slug);

  // The saved order, and the draft one (ids, most senior first) while the
  // admin is rearranging. A level added or deleted meanwhile is merged in.
  const saved = useMemo(() => sortLevels(levels), [levels]);
  const savedIds = useMemo(() => saved.map((l) => l.id), [saved]);
  const [draft, setDraft] = useState(null);
  const orderIds = useMemo(() => {
    if (!draft) return savedIds;
    const known = new Set(savedIds);
    const kept = draft.filter((id) => known.has(id));
    return [...kept, ...savedIds.filter((id) => !kept.includes(id))];
  }, [draft, savedIds]);
  const dirty = Boolean(draft) && !sameOrder(orderIds, savedIds);
  const byId = useMemo(() => new Map(levels.map((l) => [l.id, l])), [levels]);
  const ordered = orderIds.map((id) => byId.get(id)).filter(Boolean);

  const visible = showInactive ? ordered : ordered.filter((l) => l.is_active !== false);
  const visibleIds = visible.map((l) => l.id);
  // Most senior first, so the last active level is the bottom of the ladder.
  const lowestCode = ordered.filter((l) => l.is_active !== false).at(-1)?.code;
  const inactiveCount = ordered.length - ordered.filter((l) => l.is_active !== false).length;

  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(null); // 422 reorder_conflict detail
  const [announcement, setAnnouncement] = useState('');
  const [dragging, setDragging] = useState(null); // level id
  const [dropAt, setDropAt] = useState(null); // index among visible rows

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const moveTo = (id, at) => {
    const next = moveInOrder(orderIds, visibleIds, id, at);
    if (sameOrder(next, orderIds)) return;
    setDraft(next);
    setConflict(null);
    const level = byId.get(id);
    const position = next.filter((x) => visibleIds.includes(x)).indexOf(id) + 1;
    setAnnouncement(t('levels.moved', { title: level?.title, position, total: visibleIds.length }));
  };

  // Arrows: one step up or down among the rows on screen.
  const move = (index, delta) => moveTo(visible[index].id, delta < 0 ? index - 1 : index + 2);

  const endDrag = () => {
    setDragging(null);
    setDropAt(null);
  };

  const cancelOrder = () => {
    setDraft(null);
    setConflict(null);
    setAnnouncement(t('levels.orderCancelled'));
  };

  const saveOrder = async () => {
    setSaving(true);
    setConflict(null);
    try {
      await orgHierarchyAPI.reorderLevels(ordered);
      setDraft(null);
      toast.success(t('levels.orderSaved'));
      onChanged();
    } catch (error) {
      const detail = error?.response?.data?.detail;
      if (detail?.code === 'reorder_conflict') {
        // Keep the draft so the admin can rearrange and try again.
        setConflict(detail);
      } else if (detail?.code === 'levels_changed') {
        setDraft(null);
        toast.warning(t('levels.levelsChanged'));
        onChanged();
      } else {
        // The draft stays; the reload shows what the server kept, and Save
        // finishes the job.
        toast.error(t('levels.reorderFailed', { error: errorSummary(error) }));
        onChanged();
      }
    } finally {
      setSaving(false);
    }
  };

  const conflictLine = (item) => {
    if (item?.code === 'manager_not_above' && item.member?.name && item.manager?.name) {
      return t('levels.conflictManager', { member: item.member.name, manager: item.manager.name });
    }
    return item?.message || item?.code || '';
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await orgHierarchyAPI.deleteLevel(deleting.id);
      toast.success(t('levels.deleted', { title: deleting.title }));
      setDeleting(null);
      setDeleteBlocked(null);
      onChanged();
    } catch (error) {
      const detail = error?.response?.data?.detail;
      // 409 level_in_use: roles still sit here; deleting it would leave
      // everyone holding them unplaceable.
      if (detail?.code === 'level_in_use') {
        const level = deleting;
        setDeleteBlocked({ title: level.title, message: detail.message, roles: detail.roles || [], people: null });
        setDeleting(null);
        // The error names the roles; the people sitting at the level come
        // from the directory, so the admin sees who would be left unplaced.
        orgHierarchyAPI
          .listMembers({ levelCode: level.code, pageSize: PEOPLE_SHOWN, quiet: true })
          .then(({ items, total }) =>
            setDeleteBlocked((prev) => (prev && prev.title === level.title ? { ...prev, people: { names: items.map((m) => m.name).filter(Boolean), total } } : prev)),
          )
          .catch(() => {});
      } else {
        toast.error(errorSummary(error));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {deleteBlocked && (
        <Alert variant="warning" title={t('levels.cantDelete', { title: deleteBlocked.title })} dismissible onDismiss={() => setDeleteBlocked(null)}>
          <p>{deleteBlocked.message}</p>
          {deleteBlocked.roles.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-1.5">
              {deleteBlocked.roles.map((code) => (
                <Link
                  key={code}
                  to={`${staffPath(orgSlug, 'roles')}?role=${encodeURIComponent(code)}`}
                  className="rounded-full border border-warning-line bg-surface px-2.5 py-0.5 text-xs font-semibold hover:underline"
                >
                  {nameFor(code)}
                </Link>
              ))}
            </p>
          )}
          {deleteBlocked.people?.total > 0 && (
            <p className="mt-2 text-sm">
              {t('levels.peopleHere', { count: deleteBlocked.people.total })}{' '}
              <span dir="auto">{deleteBlocked.people.names.join(t('permJoin.list', { ns: 'people' }))}</span>
              {deleteBlocked.people.total > deleteBlocked.people.names.length &&
                ` ${t('levels.andMore', { count: deleteBlocked.people.total - deleteBlocked.people.names.length })}`}
            </p>
          )}
          <p className="mt-2 text-xs">{t('levels.moveRolesFirst')}</p>
        </Alert>
      )}
      {conflict && (
        <Alert variant="error" title={t('levels.conflictTitle')} dismissible onDismiss={() => setConflict(null)}>
          {conflict.message && <p>{conflict.message}</p>}
          {Array.isArray(conflict.conflicts) && conflict.conflicts.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
              {conflict.conflicts.map((item, i) => (
                <li key={i} dir="auto">
                  {conflictLine(item)}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs">{t('levels.conflictFix')}</p>
        </Alert>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-ink-muted">{t('levels.intro')}</p>
          {canManage && visible.length > 1 && <p className="mt-0.5 text-xs text-ink-subtle">{t('levels.dragHint')}</p>}
        </div>
        <div className="flex items-center gap-3">
          {inactiveCount > 0 && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(event) => setShowInactive(event.target.checked)}
                className="h-4 w-4 rounded border-line-strong"
              />
              {t('levels.showInactive', { count: inactiveCount })}
            </label>
          )}
          {canManage && (
            <Button startIcon={Plus} onClick={() => setEditing({ level: null })}>
              {t('levelEditor.newTitle')}
            </Button>
          )}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      {dirty && (
        <div className="sticky top-2 z-10 flex flex-col gap-2 rounded-xl border border-line-accent bg-accent-soft px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-ink">{t('levels.unsaved')}</p>
          <div className="flex gap-2">
            <Button variant="ghost" size="small" onClick={cancelOrder} disabled={saving}>
              {t('common:actions.cancel')}
            </Button>
            <Button size="small" onClick={saveOrder} isLoading={saving}>
              {t('levels.saveOrder')}
            </Button>
          </div>
        </div>
      )}

      {visible.length === 0 ? (
        <Card className="py-10 text-center">
          <Layers className="mx-auto h-8 w-8 text-ink-subtle" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-ink">{t('levelChart.noLevels')}</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">
            {t('levels.emptyBody')}
          </p>
        </Card>
      ) : (
        <Card padding="none">
          <ul
            className="divide-y divide-line-subtle"
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setDropAt(null);
            }}
          >
            {visible.map((level, index) => {
              const aliases = level.designation_aliases || [];
              const count = memberCounts.get(level.code);
              const canDrag = canManage && !saving && visible.length > 1;
              return [
                dropAt === index && dragging && <DropLine key={`drop-${level.id}`} />,
                <li
                  key={level.id}
                  draggable={canDrag}
                  onDragStart={(event) => {
                    if (!canDrag) return;
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', level.id);
                    setDragging(level.id);
                  }}
                  onDragEnd={endDrag}
                  onDragOver={(event) => {
                    if (!dragging) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    const at = dropIndex(event, index);
                    setDropAt((prev) => (prev === at ? prev : at));
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragging && dropAt != null) moveTo(dragging, dropAt);
                    endDrag();
                  }}
                  className={`flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center ${level.is_active === false ? 'opacity-60' : ''} ${
                    dragging === level.id ? 'bg-subtle opacity-50' : ''
                  }`}
                >
                  {canManage && (
                    <div className="flex shrink-0 items-center gap-1">
                      {canDrag && (
                        <span title={t('levels.dragLabel')} className="hidden cursor-grab text-ink-subtle active:cursor-grabbing sm:block" aria-hidden="true">
                          <GripVertical className="h-4 w-4" />
                        </span>
                      )}
                      <div className="flex gap-1 sm:flex-col">
                      <Button
                        variant="ghost"
                        size="small"
                        disabled={saving || index === 0}
                        onClick={() => move(index, -1)}
                        aria-label={t('levels.moveUp', { title: level.title })}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="small"
                        disabled={saving || index === visible.length - 1}
                        onClick={() => move(index, 1)}
                        aria-label={t('levels.moveDown', { title: level.title })}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      </div>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink" dir="auto">{level.title}</span>
                      <span className="font-mono text-[11px] text-ink-subtle">
                        {t('coverage.codeRank', { code: level.code, rank: level.rank })}
                      </span>
                      {level.department && <Badge size="small">{level.department}</Badge>}
                      {level.is_active === false && <Badge variant="warning" size="small">{t('levels.inactive')}</Badge>}
                      {/* Escalation never stops here: the bottom rung by rule, or an oversight level by choice. */}
                      {level.code === lowestCode ? (
                        <Badge size="small">{t('levelChart.lowestNeverTarget')}</Badge>
                      ) : (
                        level.can_receive_escalations === false && <Badge size="small">{t('levelChart.notTarget')}</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                      {aliases.length === 0 ? (
                        <span>{t('levels.noAliases')}</span>
                      ) : (
                        <>
                          {aliases.slice(0, ALIAS_PREVIEW).map((alias) => (
                            <span key={alias} className="rounded-full border border-line px-2 py-0.5" dir="auto">
                              {alias}
                            </span>
                          ))}
                          {aliases.length > ALIAS_PREVIEW && <span>{t('levels.more', { count: aliases.length - ALIAS_PREVIEW })}</span>}
                        </>
                      )}
                      {levelRoles(level).length > 0 ? (
                        <span>· {new Intl.ListFormat(intlLocale(), { type: 'unit' }).format(levelRoles(level).map(nameFor))}</span>
                      ) : (
                        <span>· {t('levels.noRoleHere')}</span>
                      )}
                      {count != null && (
                        <span>
                          · {t('people', { count })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    {canManage ? (
                      <>
                        <Button variant="outline" size="small" startIcon={Pencil} onClick={() => setEditing({ level })}>
                          {t('common:actions.edit')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="small"
                          onClick={() => setDeleting(level)}
                          aria-label={t('levels.deleteLabel', { title: level.title })}
                        >
                          <Trash2 className="h-4 w-4 text-danger-fg" aria-hidden="true" />
                        </Button>
                      </>
                    ) : (
                      <Button variant="outline" size="small" startIcon={Eye} onClick={() => setEditing({ level })}>
                        {t('common:actions.view')}
                      </Button>
                    )}
                  </div>
                </li>,
              ];
            })}
            {dropAt === visible.length && dragging && <DropLine />}
          </ul>
        </Card>
      )}

      {editing && (
        <LevelEditorModal
          level={editing.level}
          defaultRank={nextRank(levels)}
          readOnly={!canManage}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}

      <ConfirmationModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title={t('levels.deleteTitle')}
        message={
          deleting
            ? t('levels.deleteMessage', { title: deleting.title })
            : ''
        }
        confirmText={t('levels.deleteConfirm')}
        destructive
        isLoading={busy}
      />
    </div>
  );
};

export default LevelsPanel;
