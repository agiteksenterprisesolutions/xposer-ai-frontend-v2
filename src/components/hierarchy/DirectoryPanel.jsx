// src/components/hierarchy/DirectoryPanel.jsx
//
// The people escalation resolves against.
//
// A person sits where their role sits: `role_code` places them and
// `level_code` is resolved from it (read-only). `manager_external_id` is the
// effective manager; `manager_external_id_from_hr` is shown as provenance
// ("HR says …") where a human corrected it. Two badges carry different
// meanings and are kept apart:
//   source "manual"       — added by hand; untouched by every sync.
//   has_manual_override   — synced from HR, then the manager corrected.
//
// The directory is the client's whole headcount, so it is paged and searched
// on the server (GET /org-hierarchy/members): a page of 50, a search over
// name, email, job title, department and employee id, level, role (any of
// several) and department filters, and whether to include inactive entries.
// Every filter is applied by the server before paging, never on the loaded
// page. `?unplaced=true` (the org chart's "not placed" counter) lists exactly
// the people that counter counts. Managers named on the page are looked
// up by id rather than from a full list.
//
// The Login column reads two flags. No account → "Create login" (Add person
// prefilled from the entry; needs user:create, separate from managing the
// directory). Accounts, none active → "Login deactivated" + Reactivate, never
// a second login, which would collide on the username. An active account →
// "Has a login". `accounts` can hold more than one (a staff and a reporter
// account), so the badge follows `has_active_account`, not accounts[0].
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pencil, Plus, Search, Trash2, Upload, Users, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Card from '../ui/Card';
import Table from '../ui/Table';
import Pagination from '../ui/Pagination';
import { ConfirmationModal } from '../ui/Modal';
import MemberEditorModal from './MemberEditorModal';
import AddPersonModal from '../users/AddPersonModal';
import { useCan } from '../../hooks/useCan';
import { ACCESS, PERM } from '../../utils/permissions';
import BulkImportModal from './BulkImportModal';
import RoleFilter from './RoleFilter';
import { orgHierarchyAPI } from '../../api/orgHierarchy';
import { usersAPI } from '../../api/users';
import { useAuthStore } from '../../store/authStore';
import { staffPath } from '../../utils/navigation';
import { useOrgRoles } from '../../hooks/useOrgRoles';
import { errorSummary } from '../../utils/errors';
import { useDebounce } from '../../hooks/useDebounce';
import { useMemberNames } from '../../hooks/useMemberNames';

const PAGE_SIZE = 50;

const SourceBadge = ({ member }) => {
  const { t } = useTranslation('hierarchy');
  // An import keeps source "manual" (syncs leave it alone) and is marked by
  // created_via (XPAI-22), so it reads "Imported", not "Added by hand".
  if (member.source === 'manual' && member.created_via === 'import') {
    return (
      <Badge variant="secondary" size="small" title={t('directory.importedHint')}>
        {t('directory.imported')}
      </Badge>
    );
  }
  return member.source === 'manual' ? (
    <Badge variant="secondary" size="small" title={t('directory.manualHint')}>
      {t('directory.manual')}
    </Badge>
  ) : (
    <Badge size="small" title={t('directory.fromHrHint')}>
      {t('directory.fromHr')}
    </Badge>
  );
};

const DirectoryPanel = ({ levels, canManage, onChanged, reloadKey }) => {
  const { t } = useTranslation('hierarchy');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim(), 400);
  const [page, setPage] = useState(1);
  // ?level=code — how an org chart role opens the people at its level;
  // ?unplaced=true — how the chart's "not placed" counter opens exactly those
  // people. Read once on arrival, then dropped so they don't come back on a
  // later visit.
  const [searchParams, setSearchParams] = useSearchParams();
  const [levelFilter, setLevelFilter] = useState(() => searchParams.get('level') || '');
  const [unplacedOnly, setUnplacedOnly] = useState(() => searchParams.get('unplaced') === 'true');
  const [roleFilter, setRoleFilter] = useState([]);
  const [departmentFilter, setDepartmentFilter] = useState('');
  useEffect(() => {
    if (!searchParams.has('level') && !searchParams.has('unplaced')) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('level');
      next.delete('unplaced');
      return next;
    }, { replace: true });
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState(null); // { member } — null member means add
  const [importing, setImporting] = useState(false);
  // Adding someone goes through the same form as Users → Add person, with its
  // "Create a login" switch, when the viewer may create users (POST
  // /users/person needs user:create). Without it, the directory-only form.
  const can = useCan();
  const canCreateUsers = can(PERM.userCreate);
  const canSeeUsers = can(ACCESS.users);
  const canReactivate = can(PERM.userUpdate);
  const orgSlug = useAuthStore((state) => state.user?.organization_slug);
  // allRoles, not just staff roles: the directory also holds reporters.
  const { allRoles, nameFor: nameForRole } = useOrgRoles();

  // Department options, from the server: one per department (case folded),
  // counting only people this viewer may see.
  const [departments, setDepartments] = useState([]);
  useEffect(() => {
    let live = true;
    orgHierarchyAPI
      .listDepartments()
      .then((list) => live && setDepartments(list))
      .catch(() => live && setDepartments([]));
    return () => {
      live = false;
    };
  }, [reloadKey]);
  const [adding, setAdding] = useState(false);
  const [creatingLoginFor, setCreatingLoginFor] = useState(null);
  const [reactivating, setReactivating] = useState(null);

  // ─── The page ────────────────────────────────────────────────────────
  const [data, setData] = useState(null); // the page envelope
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [localTick, setLocalTick] = useState(0);

  // A new search or filter starts from page 1; on page 7 it would read as "no results".
  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, levelFilter, roleFilter, departmentFilter, unplacedOnly, showInactive]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    orgHierarchyAPI
      .listMembers({
        page,
        pageSize: PAGE_SIZE,
        search: debouncedSearch,
        levelCode: levelFilter,
        roleCodes: roleFilter,
        department: departmentFilter,
        unplaced: unplacedOnly,
        activeOnly: !showInactive,
        quiet: true,
      })
      .then((result) => {
        if (!live) return;
        setData(result);
        setLoadError(null);
      })
      .catch((error) => live && setLoadError(errorSummary(error)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [page, debouncedSearch, levelFilter, roleFilter, departmentFilter, unplacedOnly, showInactive, reloadKey, localTick]);

  const members = useMemo(() => data?.items || [], [data]);
  const total = data?.total ?? 0;
  const filtering = Boolean(debouncedSearch || levelFilter || roleFilter.length || departmentFilter || unplacedOnly);
  const clearFilters = () => {
    setSearch('');
    setLevelFilter('');
    setRoleFilter([]);
    setDepartmentFilter('');
    setUnplacedOnly(false);
  };

  // Managers on this page who aren't on it themselves, looked up by id.
  const { nameOf: lookedUpName } = useMemberNames(members.flatMap((m) => [m.manager_external_id, m.manager_external_id_from_hr]));
  const onPage = useMemo(() => new Map(members.map((m) => [m.external_id, m.name])), [members]);
  const nameFor = (id) => onPage.get(id) || lookedUpName(id) || id;

  // Hierarchy reloads everything after a change, and its reloadKey refetches this page.
  const changed = () => onChanged();

  const reactivate = async (member) => {
    setReactivating(member.external_id);
    try {
      const inactive = (member.accounts || []).filter((a) => a.is_active === false);
      await Promise.all(inactive.map((a) => usersAPI.activateUser(a.id)));
      changed();
    } catch (error) {
      toast.error(errorSummary(error));
    } finally {
      setReactivating(null);
    }
  };

  /** The Login cell: whether they can sign in, and the one action that fits. */
  const loginCell = (member) => {
    if (member.has_account === undefined) return <span className="text-sm text-ink-subtle">—</span>;
    const accounts = member.accounts || [];
    if (member.has_account && !member.has_active_account) {
      return (
        <div className="flex flex-col items-start gap-1">
          <Badge variant="warning" size="small">{t('directory.loginDeactivated')}</Badge>
          {canReactivate && member.is_active !== false && accounts.some((a) => a.is_active === false) && (
            <Button variant="outline" size="small" onClick={() => reactivate(member)} isLoading={reactivating === member.external_id}>
              {t('directory.reactivate')}
            </Button>
          )}
        </div>
      );
    }
    if (member.has_account) {
      const count = accounts.length || member.account_ids?.length || 1;
      const usersLink = canSeeUsers && member.email ? `${staffPath(orgSlug, 'users')}?search=${encodeURIComponent(member.email)}` : null;
      const badge = (
        <Badge
          variant="success"
          size="small"
          title={count > 1 ? accounts.map((a) => (a.is_active === false ? t('directory.accountDeactivated', { username: a.username, role: nameForRole(a.role) }) : t('directory.account', { username: a.username, role: nameForRole(a.role) }))).join('\n') : undefined}
        >
          {count > 1 ? t('directory.logins', { count }) : t('directory.hasLogin')}
        </Badge>
      );
      return usersLink ? (
        <Link to={usersLink} title={t('directory.openInUsers')} className="hover:opacity-80">
          {badge}
        </Link>
      ) : (
        badge
      );
    }
    if (canCreateUsers && member.is_active !== false) {
      return (
        <Button variant="outline" size="small" onClick={() => setCreatingLoginFor(member)}>
          {t('directory.createLogin')}
        </Button>
      );
    }
    return <span className="text-sm text-ink-muted">{t('directory.noLogin')}</span>;
  };
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const levelTitle = useMemo(() => new Map(levels.map((l) => [l.code, l.title])), [levels]);

  const confirmRemove = async () => {
    setBusy(true);
    try {
      await orgHierarchyAPI.deleteMember(removing.id);
      toast.success(
        removing.source === 'manual' ? t('directory.removed', { name: removing.name }) : t('directory.deactivated', { name: removing.name }),
      );
      setRemoving(null);
      changed();
    } catch (error) {
      toast.error(errorSummary(error));
    } finally {
      setBusy(false);
    }
  };

  const provenance = (member, field, format) => {
    if (!member.has_manual_override) return null;
    const hr = member[`${field}_from_hr`] ?? null;
    if (hr === (member[field] ?? null)) return null;
    return <p className="text-[11px] text-ink-subtle">{t('member.hrSays')} {hr ? format(hr) : t('member.none')}</p>;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative sm:w-72">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('directory.searchPlaceholder')}
              aria-label={t('picker.searchLabel')}
              className="w-full rounded-lg border border-line bg-subtle py-2 ps-9 pe-3 text-sm text-ink outline-none transition-colors hover:border-line-strong focus:border-line-accent focus:ring-2 focus:ring-accent-ring"
            />
          </div>
          <select
            value={levelFilter}
            onChange={(event) => setLevelFilter(event.target.value)}
            aria-label={t('directory.filterLevel')}
            className="rounded-lg border border-line bg-subtle px-3 py-2 text-sm text-ink sm:w-52"
          >
            <option value="">{t('directory.allLevels')}</option>
            {levels.map((level) => (
              <option key={level.code} value={level.code}>
                {level.title}
              </option>
            ))}
          </select>
          <RoleFilter roles={allRoles} selected={roleFilter} onChange={setRoleFilter} />
          <select
            value={departmentFilter}
            onChange={(event) => setDepartmentFilter(event.target.value)}
            aria-label={t('directory.filterDepartment')}
            className={`rounded-lg border bg-subtle px-3 py-2 text-sm text-ink sm:w-48 ${departmentFilter ? 'border-line-accent' : 'border-line'}`}
          >
            <option value="">{t('directory.allDepartments')}</option>
            {departments.map((entry) => (
              <option key={entry.department} value={entry.department}>
                {t('directory.departmentOption', { department: entry.department, count: entry.count })}
              </option>
            ))}
          </select>
          {/* The unplaced list is always active people (as the chart counts them). */}
          <label className={`flex items-center gap-2 whitespace-nowrap text-sm text-ink-secondary ${unplacedOnly ? 'opacity-60' : 'cursor-pointer'}`}>
            <input
              type="checkbox"
              checked={showInactive && !unplacedOnly}
              disabled={unplacedOnly}
              onChange={(event) => setShowInactive(event.target.checked)}
              className="h-4 w-4 rounded border-line-strong"
            />
            {t('directory.includeInactive')}
          </label>
        </div>
        {/* Adding people — by hand or from a spreadsheet — is admin only (user:create). */}
        {canManage && canCreateUsers && (
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" startIcon={Upload} onClick={() => setImporting(true)}>
              {t('directory.paste')}
            </Button>
            <Button startIcon={Plus} onClick={() => setAdding(true)}>
              {t('member.add')}
            </Button>
          </div>
        )}
      </div>

      {(unplacedOnly || levelFilter || roleFilter.length > 0 || departmentFilter) && (
        <div className="flex flex-wrap items-center gap-2">
          {unplacedOnly && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-line bg-warning-soft py-1 ps-3 pe-1 text-xs font-semibold text-warning-fg">
              {t('directory.unplacedChip')}
              <button
                type="button"
                onClick={() => setUnplacedOnly(false)}
                aria-label={t('directory.removeUnplaced')}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full hover:bg-warning-line"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          )}
          <button type="button" onClick={clearFilters} className="text-xs font-medium text-link hover:underline">
            {t('directory.clearFilters')}
          </button>
        </div>
      )}
      {unplacedOnly && <p className="-mt-2 text-xs text-ink-muted">{t('directory.unplacedHint')}</p>}

      <Card padding="none">
        <Table>
          <Table.Header>
            <Table.Row hover={false}>
              <Table.Head>{t('directory.cols.person')}</Table.Head>
              <Table.Head>{t('directory.cols.jobTitle')}</Table.Head>
              <Table.Head>{t('directory.cols.roleLevel')}</Table.Head>
              <Table.Head>{t('directory.cols.manager')}</Table.Head>
              <Table.Head>{t('directory.cols.login')}</Table.Head>
              <Table.Head>{t('directory.cols.source')}</Table.Head>
              {canManage && <Table.Head className="text-end">{t('directory.cols.actions')}</Table.Head>}
            </Table.Row>
          </Table.Header>
          <Table.Body className={loading && data ? 'opacity-60 transition-opacity' : ''}>
            {loadError ? (
              <Table.Empty
                message={t('directory.loadError')}
                description={loadError}
                icon={Users}
                action={
                  <Button variant="outline" size="small" onClick={() => setLocalTick((t) => t + 1)}>
                    {t('common:actions.retry')}
                  </Button>
                }
              />
            ) : !data ? (
              <Table.Loading colSpan={canManage ? 7 : 6} rows={8} />
            ) : members.length === 0 ? (
              <Table.Empty
                message={unplacedOnly && !debouncedSearch && !levelFilter && !roleFilter.length && !departmentFilter ? t('directory.noneUnplaced') : filtering ? t('directory.noMatch') : t('directory.empty')}
                description={
                  filtering
                    ? t('directory.noMatchBody')
                    : t('directory.emptyBody')
                }
                icon={Users}
              />
            ) : (
              members.map((member) => (
                <Table.Row key={member.id} className={member.is_active === false ? 'opacity-60' : ''}>
                  <Table.Cell>
                    {member.is_active !== false ? (
                      <Link
                        to={{ search: `?tab=chart&view=people&person=${encodeURIComponent(member.external_id)}` }}
                        title={t('directory.showInChart')}
                        className="text-sm font-medium text-ink hover:text-link hover:underline"
                      >
                        {member.name}
                      </Link>
                    ) : (
                      <p className="text-sm font-medium text-ink">{member.name}</p>
                    )}
                    <p className="text-xs text-ink-muted">{member.email || member.external_id}</p>
                  </Table.Cell>
                  <Table.Cell>
                    <p className="text-sm text-ink-secondary" dir="auto">{member.designation || '—'}</p>
                    {member.department && <p className="text-xs text-ink-subtle">{member.department}</p>}
                  </Table.Cell>
                  <Table.Cell>
                    {member.role_code ? (
                      <p className="text-sm text-ink">{nameForRole(member.role_code)}</p>
                    ) : (
                      <Badge variant="warning" size="small" title={t('directory.noRoleHint')}>
                        {t('member.noRole')}
                      </Badge>
                    )}
                    {member.level_code ? (
                      <p className="text-xs text-ink-muted">
                        {levelTitle.get(member.level_code) || member.level_code}
                        {member.level_from === 'legacy' && ` · ${t('directory.legacyLevel')}`}
                      </p>
                    ) : (
                      member.role_code && <p className="text-xs text-warning-fg">{t('directory.roleNoLevel')}</p>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <p className="text-sm text-ink-secondary">
                      {member.manager_external_id ? nameFor(member.manager_external_id) : '—'}
                    </p>
                    {provenance(member, 'manager_external_id', nameFor)}
                  </Table.Cell>
                  <Table.Cell>{loginCell(member)}</Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap gap-1">
                      <SourceBadge member={member} />
                      {member.has_manual_override && (
                        <Badge variant="info" size="small" title={t('directory.correctedHint')}>
                          {t('directory.corrected')}
                        </Badge>
                      )}
                      {member.is_active === false && <Badge variant="warning" size="small">{t('levels.inactive')}</Badge>}
                    </div>
                  </Table.Cell>
                  {canManage && (
                    <Table.Cell className="text-end">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="small"
                          onClick={() => setEditing({ member })}
                          aria-label={t('directory.editLabel', { name: member.name })}
                          title={t('common:actions.edit')}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {member.is_active !== false && (
                          <Button
                            variant="ghost"
                            size="small"
                            onClick={() => setRemoving(member)}
                            aria-label={member.source === 'manual' ? t('directory.removeLabel', { name: member.name }) : t('directory.deactivateLabel', { name: member.name })}
                            title={member.source === 'manual' ? t('directory.remove') : t('directory.deactivate')}
                          >
                            <Trash2 className="h-4 w-4 text-danger-fg" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                    </Table.Cell>
                  )}
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>
      </Card>

      {data && (
        <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
          <p className="text-xs text-ink-muted" aria-live="polite">
            {loading ? t('common:status.loading') : filtering ? t('directory.matchCount', { count: total }) : t('people', { count: total })}
          </p>
          <Pagination
            currentPage={page}
            totalPages={data.total_pages || 1}
            totalItems={total}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      )}

      {editing && (
        <MemberEditorModal
          member={editing.member}
          levels={levels.filter((l) => l.is_active !== false)}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            changed();
          }}
        />
      )}

      <AddPersonModal
        isOpen={adding}
        onClose={() => setAdding(false)}
        onAdded={changed}
      />

      {/* A login for someone already here: prefilled, keyed on their stored id. */}
      <AddPersonModal
        isOpen={Boolean(creatingLoginFor)}
        member={creatingLoginFor}
        onClose={() => setCreatingLoginFor(null)}
        onAdded={changed}
      />

      {importing && (
        <BulkImportModal
          onClose={() => setImporting(false)}
          onImported={() => {
            setImporting(false);
            changed();
          }}
        />
      )}

      <ConfirmationModal
        isOpen={Boolean(removing)}
        onClose={() => setRemoving(null)}
        onConfirm={confirmRemove}
        title={removing?.source === 'manual' ? t('directory.removeTitle') : t('directory.deactivateTitle')}
        message={
          removing?.source === 'manual'
            ? t('directory.removeMessage', { name: removing.name })
            : removing
              ? t('directory.deactivateMessage', { name: removing.name })
              : ''
        }
        confirmText={removing?.source === 'manual' ? t('directory.remove') : t('directory.deactivate')}
        destructive
        isLoading={busy}
      />
    </div>
  );
};

export default DirectoryPanel;
