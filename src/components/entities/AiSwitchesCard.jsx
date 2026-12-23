// src/components/entities/AiSwitchesCard.jsx
//
// Which AI is on (XPAI-142), for the organization (cases with no entity) and
// each entity. Two features today: the reporters' chat and voice assistant
// (`intake_assistant`) and triage after filing (`triage`: summary and agents).
//
// A feature is off for a case when any level says so: the reporter's own
// choice, the organization, the jurisdiction pack or the entity. Each row's
// switch is its own setting; the line under it is what actually applies, and
// why when it is off. Switching an entity on can't override an organization
// or pack that has it off. Pack settings come from the platform and can't be
// changed here. Every change is audited (ai_settings_changed).
import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, Lock } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Alert from '../ui/Alert';
import Badge from '../ui/Badge';
import Skeleton from '../ui/Skeleton';
import { isApprovalRequired } from '../../utils/approval';
import PendingApprovalNotice from '../settings/PendingApprovalNotice';
import { tenantSettingsAPI } from '../../api/entities';
import { describeError } from '../../utils/errors';
import { aiFeatureLabel, aiLevelLabel } from '../../utils/aiSwitches';
import { pickLang } from '../../hooks/usePortal';

const AiSwitchesCard = () => {
  const { t } = useTranslation('entities');
  const [grid, setGrid] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); // "<row>:<feature>" while saving

  const load = useCallback(() => {
    setError(null);
    tenantSettingsAPI
      .getAi()
      .then(setGrid)
      .catch((err) => setError(describeError(err).summary));
  }, []);
  useEffect(load, [load]);

  const features = grid?.features || [];
  const levelText = (level) => aiLevelLabel(level, grid?.levels?.find((l) => l.key === level)?.label);

  const toggle = async (row, feature, on) => {
    const key = `${row.entity_code || ''}:${feature.key}`;
    setBusy(key);
    setError(null);
    try {
      const body = { [feature.key]: on };
      const next = row.entity_code
        ? await tenantSettingsAPI.setEntityAi(row.entity_code, body)
        : await tenantSettingsAPI.setAi(body);
      setGrid(next);
      toast.success(
        t(on ? 'aiSwitches.switchedOn' : 'aiSwitches.switchedOff', {
          feature: aiFeatureLabel(feature.key, feature.label),
          where: row.entity_code ? pickLang(row.entity_name) || row.entity_code : t('aiSwitches.organization'),
        }),
      );
    } catch (err) {
      // Held for a second person's approval (XPAI-212): nothing changed, the
      // switch stays as it was and the toast has said why.
      if (isApprovalRequired(err)) return;
      setError(describeError(err).summary);
    } finally {
      setBusy(null);
    }
  };

  const rows = grid ? [grid.tenant, ...(grid.entities || [])].filter(Boolean) : [];

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-accent-fg" aria-hidden="true" />
          {t('aiSwitches.title')}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-3">
        <p className="text-sm text-ink-muted">{t('aiSwitches.intro')}</p>
        <PendingApprovalNotice kinds={['ai_tenant', 'ai_entity']} />
        {error && <Alert variant="error">{error}</Alert>}
        {!grid && !error && <Skeleton className="h-24 w-full" />}
        {grid && (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {rows.map((row) => (
              <AiRow
                key={row.entity_code || '__tenant'}
                row={row}
                features={features}
                busy={busy}
                levelText={levelText}
                onToggle={toggle}
              />
            ))}
          </ul>
        )}
      </Card.Content>
    </Card>
  );
};

const AiRow = ({ row, features, busy, levelText, onToggle }) => {
  const { t } = useTranslation('entities');
  const nameId = useId();
  const isTenant = !row.entity_code;
  const name = isTenant ? t('aiSwitches.organization') : pickLang(row.entity_name) || row.entity_code;
  const packOff = row.pack?.disabled_features || [];

  return (
    <li className="space-y-3 p-4" aria-labelledby={nameId}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={nameId} className="text-sm font-semibold text-ink" dir={isTenant ? undefined : 'auto'}>
          {name}
        </h3>
        {isTenant ? (
          <span className="text-xs text-ink-muted">{t('aiSwitches.organizationHint')}</span>
        ) : (
          <span className="font-mono text-xs text-ink-muted" dir="ltr">
            {row.entity_code}
          </span>
        )}
        {!isTenant && row.is_active === false && <Badge variant="default">{t('aiSwitches.inactive')}</Badge>}
        {row.pack?.code && (
          <span className="text-xs text-ink-muted">
            {t('aiSwitches.pack', { code: row.pack.code, version: row.pack.version ?? '' })}
          </span>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {features.map((feature) => {
          const own = row.switches?.[feature.key] !== false;
          const effective = row.effective?.[feature.key];
          const on = effective ? effective.enabled !== false : own;
          const key = `${row.entity_code || ''}:${feature.key}`;
          const saving = busy === key;
          const inputId = `ai-${row.entity_code || 'tenant'}-${feature.key}`;
          const statusId = `${inputId}-status`;
          // Off here, or off higher up: say which.
          const offAt = !on ? effective?.off_at : null;
          return (
            <div key={feature.key} className="rounded-lg border border-line bg-sunken p-3">
              <label htmlFor={inputId} className="flex cursor-pointer items-start gap-3">
                <input
                  id={inputId}
                  type="checkbox"
                  role="switch"
                  checked={own}
                  disabled={busy !== null}
                  aria-describedby={statusId}
                  onChange={(e) => onToggle(row, feature, e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[var(--xp-accent)] disabled:cursor-wait"
                />
                <span className="text-sm font-medium text-ink">
                  {t('aiSwitches.switchLabel', { feature: aiFeatureLabel(feature.key, feature.label) })}
                </span>
              </label>
              <p id={statusId} className="mt-2 flex flex-wrap items-center gap-2 ps-8 text-xs" aria-live="polite">
                {saving ? (
                  <span className="text-ink-muted">{t('aiSwitches.saving')}</span>
                ) : on ? (
                  <Badge variant="success">{t('aiSwitches.on')}</Badge>
                ) : (
                  <>
                    <Badge variant="warning">{t('aiSwitches.off')}</Badge>
                    {offAt && <span className="text-ink-muted">{levelText(offAt)}</span>}
                  </>
                )}
                {packOff.includes(feature.key) && (
                  <span className="inline-flex items-center gap-1 text-ink-muted">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    {t('aiSwitches.packLocked')}
                  </span>
                )}
              </p>
            </div>
          );
        })}
      </div>
    </li>
  );
};

export default AiSwitchesCard;
