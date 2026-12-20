// src/utils/aiSwitches.js
//
// AI switches (XPAI-142). Two features today: `intake_assistant` (the chat
// and voice assistant for reporters) and `triage` (the summary and agents
// after a report is filed). A feature is off for a case when any level says
// so: the reporter's own choice, the organization, the jurisdiction pack or
// the entity.
//
// Labels are read at call time so they follow a language change. Unknown
// features and levels fall back to the server's own label, then the key.
import i18n from '../i18n';

export const AI_FEATURES = ['intake_assistant', 'triage'];
export const AI_LEVELS = ['reporter', 'tenant', 'jurisdiction_pack', 'entity'];

/** "AI chat and voice assistant", or the server's label for a feature we don't know. */
export const aiFeatureLabel = (key, fallback = null) =>
  AI_FEATURES.includes(key) ? i18n.t(`common:ai.feature.${key}`) : fallback || key || '';

/** Why it is off, as a phrase: "switched off for the organization". */
export const aiLevelLabel = (level, fallback = null) =>
  AI_LEVELS.includes(level) ? i18n.t(`common:ai.level.${level}`) : fallback || level || '';

/** 403 `ai_disabled` (LiveKit token, voice submit): the assistant is off here. */
export const isAiDisabled = (error) => {
  const detail = error?.response?.data?.detail ?? error?.response?.data;
  return error?.response?.status === 403 && (detail?.code === 'ai_disabled' || detail?.error === 'ai_disabled');
};

/** The reporter-facing sentence for a 403 `ai_disabled`, naming the level when sent. */
export const aiDisabledMessage = (error) => {
  const detail = error?.response?.data?.detail ?? error?.response?.data ?? {};
  const level = detail.level || detail.off_at || null;
  return level && AI_LEVELS.includes(level)
    ? i18n.t('common:ai.disabledAt', { reason: aiLevelLabel(level) })
    : i18n.t('common:ai.disabled');
};

/** A case's skipped AI steps (`ai_skipped`), or [] when all AI ran. */
export const aiSkippedOf = (report) => (Array.isArray(report?.ai_skipped) ? report.ai_skipped.filter((s) => s?.feature) : []);
