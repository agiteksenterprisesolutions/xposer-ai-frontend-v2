// src/components/roles/RoleEditorModal.jsx
//
// Create, edit or (for the fixed admin role) view a role.
//
// Every role sits at one hierarchy level, and every holder of the role sits
// there with it: the Level picker is how a person is placed in the org chart.
// It is required once the organization has any level, editable on the fixed
// roles too (admin and reporter — their name and permissions are not), and
// moving an existing role asks first, since it moves everyone who holds it.
//
// The checkbox tree is built from GET /org-roles/permissions, never from a
// hardcoded list, and validated in two layers:
//   - locally, from each permission's `requires_any_of`, so ticking a box gives
//     instant feedback;
//   - on a debounce against POST /org-roles/validate, so the messages shown are
//     the exact sentences a save would produce.
// Errors block the save. Warnings never do — an organization may want
// something unusual — except that granting role:manage asks for a confirm,
// because its holders can rewrite their own permissions.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Lock } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Skeleton from '../ui/Skeleton';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import { orgRolesAPI } from '../../api/orgRoles';
import { orgHierarchyAPI } from '../../api/orgHierarchy';
import { usersAPI } from '../../api/users';
import { sortLevels } from '../../utils/roleLevels';
import { invalidateOrgRoles, useOrgRoles } from '../../hooks/useOrgRoles';
import { useAuthStore } from '../../store/authStore';
import { PERM, permissionLabels, togglePermissionIn } from '../../utils/permissions';
import { codeHint, CODE_PATTERN, suggestCode } from '../../utils/codes';
import PermissionPicker, { Checkbox, catalogEntries, localPrerequisiteErrors } from './PermissionPicker';
import { describeError } from '../../utils/errors';
import { useCan } from '../../hooks/useCan';
import { RoleHoldersOn } from './RoleHistory';

// Structural codes an organization cannot define for itself.
const RESERVED_CODES = ['admin', 'reporter'];
// Warnings about one checkbox sit beside it; the rest sit beside Save.
const INLINE_WARNING_CODES = new Set(['redundant', 'advisory']);
const VALIDATE_DEBOUNCE_MS = 350;

const setKey = (permissions) => [...permissions].sort().join(',');

/** Which level the role sits at — and so where everyone holding it sits. */
const LevelField = ({ levels, value, onChange, disabled, missing, currentTitle }) => {
  const { t } = useTranslation('people');
  // Hold the field's place while the ladder loads, so it doesn't pop in late (XPAI-50).
  if (levels === null) {
    return (
      <div className="space-y-1.5" aria-busy="true">
        <p className="text-sm font-medium text-ink-secondary">
          {t('roleEditor.level.label')}
          <span className="ms-0.5 text-danger-fg" aria-hidden="true">*</span>
        </p>
        <Skeleton className="h-10 w-full rounded-lg" />
        <span className="sr-only">{t('status.loading', { ns: 'common' })}</span>
      </div>
    );
  }
  if (levels.length === 0) {
    return (
      <p className="rounded-lg bg-subtle px-3 py-2.5 text-xs text-ink-muted">
        {t('roleEditor.level.none')}
      </p>
    );
  }
  return (
    <div className="space-y-1.5">
      <label htmlFor="role-level" className="block text-sm font-medium text-ink-secondary">
        {t('roleEditor.level.label')}
        <span className="ms-0.5 text-danger-fg" aria-hidden="true">*</span>
      </label>
      <select
        id="role-level"
        required
        aria-required="true"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={missing}
        className={`h-10 w-full rounded-lg border bg-surface px-3 text-sm text-ink outline-none focus:border-line-accent disabled:cursor-not-allowed disabled:bg-subtle ${
          missing ? 'border-warning-line' : 'border-line-strong'
        }`}
      >
        <option value="">{t('roleEditor.level.choose')}</option>
        {levels.map((level) => (
          <option key={level.code} value={level.code}>
            {level.title}
          </option>
        ))}
        {value && !levels.some((l) => l.code === value) && <option value={value}>{currentTitle || value}</option>}
      </select>
      <p className={`text-xs ${missing ? 'text-warning-fg' : 'text-ink-muted'}`}>
        {missing
          ? t('roleEditor.level.missing')
          : t('roleEditor.level.help')}
      </p>
    </div>
  );
};

/**
 * "Can see users with these roles": the only setting that decides whose
 * accounts this role's holders see on the users screen. Everyone always sees
 * their own account. `admin` is never offered — admin accounts are visible to
 * admins only — and a role created later isn't added by itself.
 */
const ViewableRolesField = ({ roles, selfCode, value, onChange, fixedText, readOnly }) => {
  const { t } = useTranslation('people');
  return (
  <div className="space-y-2">
    <div>
      <h4 className="text-sm font-semibold text-ink">{t('roleEditor.viewable.title')}</h4>
      <p className="text-xs text-ink-muted">
        {t('roleEditor.viewable.help')}
      </p>
    </div>
    {fixedText ? (
      <p className="flex items-center gap-2 rounded-lg bg-subtle px-3 py-2.5 text-xs text-ink-secondary">
        <Lock className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
        {fixedText}
      </p>
    ) : (
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('roleEditor.viewable.title')}>
        {selfCode && (
          <span
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-subtle px-3 py-1.5 text-sm text-ink-muted"
            title={t('roleEditor.viewable.sameRoleTitle')}
          >
            <input
              type="checkbox"
              checked={value.has(selfCode)}
              disabled={readOnly}
              onChange={() => {
                const next = new Set(value);
                if (next.has(selfCode)) next.delete(selfCode);
                else next.add(selfCode);
                onChange(next);
              }}
              className="h-4 w-4 rounded border-line-strong"
            />
            {t('roleEditor.viewable.sameRole')}
          </span>
        )}
        {roles.map((r) => {
          const on = value.has(r.code);
          return (
            <label
              key={r.code}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                on ? 'border-line-accent bg-accent-soft text-ink' : 'border-line text-ink-secondary hover:border-line-strong'
              } ${readOnly ? 'cursor-not-allowed opacity-70' : ''} ${r.is_active === false ? 'opacity-60' : ''}`}
            >
              <input
                type="checkbox"
                checked={on}
                disabled={readOnly}
                onChange={() => {
                  const next = new Set(value);
                  if (on) next.delete(r.code);
                  else next.add(r.code);
                  onChange(next);
                }}
                className="h-4 w-4 rounded border-line-strong"
              />
              {r.code === 'reporter' ? t('roleEditor.viewable.reporter') : r.name}
            </label>
          );
        })}
        {!readOnly && roles.length === 0 && <p className="text-xs text-ink-muted">{t('roleEditor.viewable.noOther')}</p>}
      </div>
    )}
  </div>
  );
};

/**
 * Props:
 *   role     – the role to edit or view; omit to create one
 *   catalog  – GET /org-roles/permissions
 *   readOnly – show the role without editing (fixed roles always are)
 *   onClose  – dismiss without saving
 *   onSaved  – called with the saved role
 */
const RoleEditorModal = ({ role = null, catalog, readOnly: viewOnly = false, focusField = null, onClose, onSaved }) => {
  const { t } = useTranslation('people');
  const isCreate = !role;
  const isFixed = Boolean(role?.is_fixed);
  const canSeeHolders = useCan()(PERM.userUpdate);
  // Name, permissions and active state. A fixed role's level stays editable.
  const readOnly = isFixed || viewOnly;

  const [name, setName] = useState(role?.name || '');
  const [code, setCode] = useState(role?.code || '');
  const [codeTouched, setCodeTouched] = useState(false);
  const [isActive, setIsActive] = useState(role?.is_active ?? true);
  const [selected, setSelected] = useState(() => new Set(role?.permissions || []));
  const [validation, setValidation] = useState({ key: null, result: null });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [confirmingEscalation, setConfirmingEscalation] = useState(false);
  const [levelCode, setLevelCode] = useState(role?.level_code || '');
  // The role codes whose holders this role can see on the users screen.
  const [viewable, setViewable] = useState(() => new Set(role?.viewable_roles || []));
  const { allRoles } = useOrgRoles({ activeOnly: false });
  const [levels, setLevels] = useState(null); // null while loading
  // Opened from a "Give that role a level" link (XPAI-52): once the ladder has
  // loaded, put the cursor on the Level picker. A timeout lets the dialog's own
  // first focus happen before this one.
  const levelFocused = useRef(false);
  useEffect(() => {
    if (focusField !== 'level' || levels === null || levelFocused.current) return undefined;
    levelFocused.current = true;
    const timer = setTimeout(() => {
      const field = document.getElementById('role-level');
      if (!field) return;
      field.scrollIntoView({ block: 'center' });
      field.focus();
    }, 50);
    return () => clearTimeout(timer);
  }, [focusField, levels]);
  // A level move, waiting for the admin to confirm: { from, to, holders }.
  const [confirmingMove, setConfirmingMove] = useState(null);
  // 409 level_move_inverts_chain: the people the move would put at or above their manager.
  const [conflicts, setConflicts] = useState([]);

  // The ladder to choose from. Quiet: a role editor without hierarchy access
  // still works, and a 400 level_required brings the choices with it.
  useEffect(() => {
    let live = true;
    orgHierarchyAPI
      .listLevels({ activeOnly: true, quiet: true })
      .then((data) => live && setLevels(sortLevels(Array.isArray(data) ? data : [])))
      .catch(() => live && setLevels([]));
    return () => {
      live = false;
    };
  }, []);
  const levelTitle = (code) => levels?.find((l) => l.code === code)?.title || role?.level_title || code;
  const levelChanged = !isCreate && levelCode !== (role.level_code || '');
  // Required as soon as any level exists; optional only on an empty ladder.
  const levelMissing = Boolean(levels?.length) && !levelCode;

  const entries = useMemo(() => catalogEntries(catalog), [catalog]);
  const currentKey = setKey(selected);

  // Suggest a code from the name until the user edits the code themselves.
  useEffect(() => {
    if (isCreate && !codeTouched) setCode(suggestCode(name, 'role'));
  }, [name, isCreate, codeTouched]);

  // The server's verdict on the current set, fetched once ticking settles. A
  // response for a set the user has since changed is dropped, so a slow reply
  // can never overwrite a newer one.
  const latestKey = useRef(currentKey);
  latestKey.current = currentKey;
  useEffect(() => {
    if (readOnly) return undefined;
    const requestKey = currentKey;
    const timer = setTimeout(async () => {
      try {
        const result = await orgRolesAPI.validate(requestKey ? requestKey.split(',') : []);
        if (latestKey.current === requestKey) setValidation({ key: requestKey, result });
      } catch {
        // Local checks still stand; the save is the final word anyway.
      }
    }, VALIDATE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [currentKey, readOnly]);

  const serverResult = validation.key === currentKey ? validation.result : null;

  // Prerequisites the local check can already see are missing.
  const localErrors = useMemo(() => localPrerequisiteErrors(selected, entries), [selected, entries]);

  // Server messages win where they exist — they are the sentences a save
  // would return, written for whoever is looking at the screen.
  const errorsByPermission = useMemo(() => {
    const merged = new Map(localErrors);
    (serverResult?.errors || []).forEach((error) => {
      if (error.permission) {
        merged.set(error.permission, { requires: error.requires || merged.get(error.permission)?.requires || [], message: error.message });
      }
    });
    return merged;
  }, [localErrors, serverResult]);

  const unplacedErrors = (serverResult?.errors || []).filter((error) => !error.permission || !selected.has(error.permission));
  const warnings = serverResult?.warnings || [];
  const inlineWarnings = new Map(
    warnings.filter((w) => w.permission && INLINE_WARNING_CODES.has(w.code)).map((w) => [w.permission, w.message]),
  );
  const saveWarnings = warnings.filter((w) => !(w.permission && INLINE_WARNING_CODES.has(w.code)));

  const addsRoleManage = selected.has(PERM.roleManage) && !(role?.permissions || []).includes(PERM.roleManage);

  const codeError = (() => {
    if (!isCreate) return null;
    if (!code) return t('roleEditor.codeRequired');
    if (!CODE_PATTERN.test(code)) return codeHint();
    if (RESERVED_CODES.includes(code)) return t('roleEditor.codeReserved', { code });
    return null;
  })();

  const viewableChanged = !isCreate && setKey(viewable) !== setKey(role.viewable_roles || []);
  const isDirty =
    isCreate ||
    levelChanged ||
    (!isFixed &&
      (name.trim() !== role.name ||
        isActive !== (role.is_active ?? true) ||
        currentKey !== setKey(role.permissions || []) ||
        viewableChanged));

  const blocked = isFixed
    ? levelMissing
    : errorsByPermission.size > 0 || serverResult?.valid === false || !name.trim() || Boolean(codeError) || levelMissing;

  const toggle = (permission) => {
    setSaveError(null);
    setConfirmingEscalation(false);
    setSelected((prev) => togglePermissionIn(prev, permission));
  };

  const add = (permission) => {
    setSelected((prev) => new Set(prev).add(permission));
  };

  const save = async () => {
    if (blocked || saving) return;
    if (!isFixed && addsRoleManage && !confirmingEscalation) {
      setConfirmingEscalation(true);
      return;
    }
    // Moving a role moves every holder in the org chart: say how many first.
    // member_count (XPAI-50) counts everyone in the chart who holds it, with
    // or without a login; holder_count counts logins only, so it undercounts.
    if (levelChanged && !confirmingMove) {
      let holders = typeof role.member_count === 'number' ? role.member_count : null;
      if (holders == null) {
        setSaving(true);
        holders = await usersAPI
          .getAllUsers({ role: role.code, page: 1, page_size: 1 })
          .then((data) => (typeof data?.total === 'number' ? data.total : null))
          .catch(() => null);
        setSaving(false);
      }
      setConfirmingMove({ from: role.level_code, to: levelCode, holders });
      return;
    }

    setSaving(true);
    setSaveError(null);
    setConflicts([]);
    const permissions = [...selected];
    try {
      const saved = isCreate
        ? await orgRolesAPI.create({
            code,
            name: name.trim(),
            permissions,
            level_code: levelCode || null,
            ...(allRoles.some((r) => Array.isArray(r.viewable_roles)) ? { viewable_roles: [...viewable] } : {}),
          })
        : isFixed
          ? // Only the level of admin and reporter may change; sending anything else is a 409.
            await orgRolesAPI.update(role.id, { level_code: levelCode || null })
          : await orgRolesAPI.update(role.id, {
              name: name.trim(),
              permissions,
              is_active: isActive,
              ...(viewableChanged ? { viewable_roles: [...viewable] } : {}),
              ...(levelChanged ? { level_code: levelCode || null } : {}),
            });

      // Warnings never block a save (XPAI-20). They are listed on the roles
      // page, which stays open after this closes; the toast says to look.
      if (saved?.warnings?.length) {
        toast.warning(t('roleEditor.savedWithWarnings', { name: name.trim(), count: saved.warnings.length }));
      } else {
        toast.success(isCreate ? t('roleEditor.created', { name: name.trim() }) : t('roleEditor.saved', { name: name.trim() }));
      }
      invalidateOrgRoles();
      // The change applies on the server's next request; our copy of the
      // signed-in user's permissions has to be told.
      useAuthStore.getState().refreshUser();
      onSaved?.(saved);
    } catch (error) {
      const detail = error?.response?.data?.detail;
      // 400 level_required carries the levels to choose from.
      if (detail?.code === 'level_required' && Array.isArray(detail.available_levels) && !levels?.length) {
        setLevels(sortLevels(detail.available_levels));
      }
      // Take them straight to the one field to fix (once the list has rendered).
      if (detail?.code === 'level_required') setTimeout(() => document.getElementById('role-level')?.focus(), 50);
      if (detail?.code === 'level_move_inverts_chain') setConflicts(Array.isArray(detail.conflicts) ? detail.conflicts : []);
      const described = describeError(error);
      if (detail?.code === 'admin_not_viewable') described.summary = t('roleEditor.adminNotViewable');
      if (detail?.code === 'invalid_viewable_roles' && Array.isArray(detail.available)) {
        described.problems = [...described.problems, { message: t('roleEditor.rolesThatExist', { roles: detail.available.join(t('permJoin.list')) }) }];
      }
      setSaveError(described);
      setConfirmingEscalation(false);
      setConfirmingMove(null);
    } finally {
      setSaving(false);
    }
  };

  const title = isCreate ? t('roleEditor.newTitle') : readOnly ? role.name : t('roleEditor.editTitle', { name: role.name });

  const footer = viewOnly ? (
    <div className="flex justify-end">
      <Button variant="secondary" onClick={onClose}>
        {t('common:actions.close')}
      </Button>
    </div>
  ) : (
    <div className="space-y-3">
      {saveWarnings.length > 0 && !confirmingEscalation && (
        <div className="space-y-1.5">
          {saveWarnings.map((warning, index) => (
            <p key={`${warning.code}-${index}`} className="flex items-start gap-2 text-xs text-warning-fg">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              <span>{warning.message}</span>
            </p>
          ))}
        </div>
      )}

      {confirmingMove && (
        <Alert variant="warning" title={t('roleEditor.move.title')}>
          {t(confirmingMove.holders == null ? 'roleEditor.move.bodyUnknown' : 'roleEditor.move.body', {
            name: role.name,
            from: confirmingMove.from ? levelTitle(confirmingMove.from) : t('roleEditor.move.noLevel'),
            to: confirmingMove.to ? levelTitle(confirmingMove.to) : t('roleEditor.move.noLevel'),
            count: confirmingMove.holders ?? 0,
          })}
        </Alert>
      )}

      {confirmingEscalation && (
        <Alert variant="warning" title={t('roleEditor.escalation.title')}>
          {t('roleEditor.escalation.body')}
        </Alert>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-ink-subtle">
          {!isFixed && (
            <>
              {t('roleEditor.selectedCount', { count: selected.size })}
              {!serverResult && selected.size > 0 && ` · ${t('roleEditor.checking')}`}
            </>
          )}
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            variant="secondary"
            onClick={
              confirmingMove
                ? () => setConfirmingMove(null)
                : confirmingEscalation
                  ? () => setConfirmingEscalation(false)
                  : onClose
            }
            disabled={saving}
          >
            {confirmingEscalation || confirmingMove ? t('common:actions.back') : t('common:actions.cancel')}
          </Button>
          <Button onClick={save} isLoading={saving} disabled={blocked || !isDirty}>
            {confirmingMove ? t('roleEditor.moveThem') : confirmingEscalation ? t('roleEditor.saveAnyway') : isCreate ? t('roleEditor.create') : t('roleEditor.saveChanges')}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} title={title} size="xl" footer={footer} closeOnOverlayClick={false}>
      <div className="space-y-5">
        {role?.is_fixed && (
          <Alert variant="dark" title={t('roleEditor.fixed.title')}>
            {role.code === 'reporter'
              ? t('roleEditor.fixed.reporter', { name: role.name })
              : t('roleEditor.fixed.admin', { name: role.name })}{' '}
            {!viewOnly && t('roleEditor.fixed.levelOnly')}
          </Alert>
        )}

        {saveError && (
          <Alert variant="error" title={saveError.summary}>
            {saveError.problems.length > 0 && (
              <ul className="list-disc space-y-1 ps-4">
                {saveError.problems.map((problem, index) => (
                  <li key={index}>{problem.message}</li>
                ))}
              </ul>
            )}
            {conflicts.length > 0 && (
              <>
                <ul className="list-disc space-y-1 ps-4">
                  {conflicts.map((conflict, index) => (
                    <li key={index}>{conflict}</li>
                  ))}
                </ul>
                <p className="mt-2 text-xs">{t('roleEditor.conflictsHelp')}</p>
              </>
            )}
          </Alert>
        )}

        {!readOnly && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label={t('roleEditor.name')}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
              placeholder={t('roleEditor.namePlaceholder')}
            />
            <Input
              label={t('roleEditor.code')}
              value={code}
              onChange={(event) => {
                setCodeTouched(true);
                setCode(event.target.value);
              }}
              readOnly={!isCreate}
              required={isCreate}
              error={codeError}
              className="font-mono"
              helperText={
                isCreate
                  ? t('roleEditor.codeHelpNew')
                  : t('roleEditor.codeHelpExisting')
              }
            />
          </div>
        )}

        <LevelField
          levels={levels}
          value={levelCode}
          onChange={(code) => {
            setLevelCode(code);
            setConfirmingMove(null);
            setSaveError(null);
          }}
          disabled={viewOnly}
          missing={levelMissing}
          currentTitle={role?.level_title}
        />

        {!isCreate && !readOnly && (
          <label className="flex items-start gap-3">
            <Checkbox checked={isActive} onChange={() => setIsActive((value) => !value)} labelledBy="role-active-label" />
            <span>
              <span id="role-active-label" className="block text-sm font-medium text-ink">
                {t('roleEditor.active')}
              </span>
              <span className="block text-xs text-ink-muted">
                {t('roleEditor.activeHelp')}
              </span>
            </span>
          </label>
        )}

        {/* Only once the server knows the setting (roles carry viewable_roles). */}
        {allRoles.some((r) => Array.isArray(r.viewable_roles)) && <ViewableRolesField
          roles={allRoles.filter((r) => r.code !== 'admin' && r.code !== role?.code)}
          selfCode={role?.code || code}
          value={viewable}
          onChange={(next) => {
            setViewable(next);
            setSaveError(null);
          }}
          fixedText={
            role?.code === 'admin'
              ? t('roleEditor.viewable.fixedAdmin')
              : role?.code === 'reporter'
                ? t('roleEditor.viewable.fixedReporter')
                : null
          }
          readOnly={readOnly}
        />}

        {unplacedErrors.length > 0 && (
          <Alert variant="error" title={t('roleEditor.cantSave')}>
            <ul className="list-disc space-y-1 ps-4">
              {unplacedErrors.map((error, index) => (
                <li key={index}>{error.message}</li>
              ))}
            </ul>
          </Alert>
        )}

        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h4 className="text-sm font-semibold text-ink">{t('roleEditor.permissions')}</h4>
            {!readOnly && (
              <p className="text-xs text-ink-subtle">
                <Lock className="-mt-0.5 me-1 inline h-3 w-3" aria-hidden="true" />
                {t('roleEditor.grantOnlyOwn')}
              </p>
            )}
          </div>

          <PermissionPicker
            catalog={catalog}
            selected={selected}
            onToggle={toggle}
            onAdd={add}
            errorsByPermission={errorsByPermission}
            warningsByPermission={inlineWarnings}
            readOnly={readOnly}
          />
        </div>

        {!readOnly && selected.size > 0 && serverResult?.not_grantable?.length > 0 && (
          <p className="text-xs text-ink-muted">
            <Badge variant="warning" size="small" className="me-1.5">
              {t('roleEditor.notGrantableBadge')}
            </Badge>
            {t('roleEditor.notGrantable', {
              labels: permissionLabels(serverResult.not_grantable, t('permJoin.list')),
              count: serverResult.not_grantable.length,
            })}
          </p>
        )}

        {/* Who held this role on a given day (XPAI-151); tenant admin. */}
        {!isCreate && role.code !== 'reporter' && canSeeHolders && (
          <details className="rounded-lg border border-line px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold text-ink">{t('roleHistory.heldOnTitle')}</summary>
            <div className="mt-3">
              <RoleHoldersOn roleCode={role.code} />
            </div>
          </details>
        )}
      </div>
    </Modal>
  );
};

export default RoleEditorModal;
