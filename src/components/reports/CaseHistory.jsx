// src/components/reports/CaseHistory.jsx
//
// Case events on the staff timeline (XPAI-155): what happened to a case
// besides messages, from GET /reports/{id}/history. The backend's `summary`
// is an English sentence, so known event types are worded here from
// `details`; an unknown type falls back to that summary.
import { useTranslation } from 'react-i18next';
import { ArrowDownUp, ArrowRightLeft, Bot, CalendarClock, ClipboardCheck, Building2, Landmark, ShieldAlert, CheckCircle2, FlaskConical, GitBranch, Inbox, Link2, ListTodo, MessageSquarePlus, MessagesSquare, Route, UserCheck, UserMinus, UserPlus, UserX } from 'lucide-react';
import { CONFIDENTIALITY_TIERS } from '../../utils/reportTypes';
import { aiFeatureLabel, aiLevelLabel } from '../../utils/aiSwitches';
import { formatDate, formatDateTime } from '../../utils/formatters';

const tierLabel = (tier) => CONFIDENTIALITY_TIERS.find((option) => option.value === tier)?.label || tier;
const TIER_RANK = { standard: 0, confidential: 1, restricted: 2 };

const ICONS = {
  status_changed: ArrowRightLeft,
  tier_changed: ArrowDownUp,
  unassigned_on_tier_change: UserMinus,
  routed: Route,
  logged_manually: Inbox,
  acknowledged: CheckCircle2,
  assigned: UserPlus,
  linked: Link2,
  unlinked: Link2,
  case_linked: Link2,
  case_unlinked: Link2,
  transferred: Building2,
  case_transferred: Building2,
  regulatory_decision_recorded: Landmark,
  regulatory_flag_added: Landmark,
  retaliation_flag_set: ShieldAlert,
  retaliation_flag_cleared: ShieldAlert,
  retaliation_flagged: ShieldAlert,
  retaliation_cleared: ShieldAlert,
  excluded: UserX,
  exclusion_removed: UserCheck,
  case_marked_test: FlaskConical,
  marked_test: FlaskConical,
  ai_step_skipped: Bot,
  checkins_scheduled: CalendarClock,
  checkin_due: CalendarClock,
  checkin_sent: CalendarClock,
  checkin_replied: CalendarClock,
  checkins_stopped: CalendarClock,
  checkins_cancelled: CalendarClock,
  outcome_recorded: ClipboardCheck,
  case_action_added: ClipboardCheck,
  case_action_updated: ClipboardCheck,
  case_action_removed: ClipboardCheck,
  feedback_sent: ClipboardCheck,
  feedback_unreachable: ClipboardCheck,
  information_requested: MessageSquarePlus,
  case_reassigned: UserPlus,
  hr_concern: ShieldAlert,
  interview_recorded: MessagesSquare,
  interview_finalised: MessagesSquare,
  interview_addendum: MessagesSquare,
  interview_deleted: MessagesSquare,
  task_added: ListTodo,
  task_updated: ListTodo,
  task_done: ListTodo,
  task_cancelled: ListTodo,
};

// Events whose `details.reason` is shown under the sentence.
const WITH_REASON = new Set(['tier_changed', 'case_marked_test', 'marked_test', 'checkins_stopped', 'feedback_unreachable']);

/** The sentence for one history item, in the interface language. */
const useEventText = (item, nameFor) => {
  const { t } = useTranslation('cases');
  const d = item?.details || {};
  const actor = item?.actor?.name || t('timeline.system');
  // Staff status names; an unknown status reads as itself.
  const status = (s) => t(`reportStatus.${s}`, { ns: 'common', defaultValue: String(s || '').replace(/_/g, ' ') });
  switch (item?.type) {
    // XPAI-167: every status change, including the automatic move to In
    // progress on assignment. The actor is the row's heading.
    case 'status_changed':
      if (d.from && d.to) return t('history.statusChanged', { from: status(d.from), to: status(d.to) });
      if (d.to) return t('history.statusChangedTo', { to: status(d.to) });
      return item.summary || t('history.other');
    case 'tier_changed': {
      const raised = (TIER_RANK[d.to] ?? 0) > (TIER_RANK[d.from] ?? 0);
      return t(raised ? 'history.tierRaised' : 'history.tierLowered', { from: tierLabel(d.from), to: tierLabel(d.to) });
    }
    case 'unassigned_on_tier_change':
      return d.previous_assignee_name
        ? t('history.unassignedOnTier', { name: d.previous_assignee_name, tier: tierLabel(d.tier) })
        : t('history.unassignedOnTierNoName', { tier: tierLabel(d.tier) });
    case 'routed':
      if (d.assignee_name) {
        return d.role
          ? t('history.routedTo', { name: d.assignee_name, role: nameFor(d.role) })
          : t('history.routedToNoRole', { name: d.assignee_name });
      }
      if (d.outcome === 'unassigned') return t('history.routedUnassigned');
      return item.summary || t('history.routed');
    case 'acknowledged':
      return d.how === 'message' ? t('history.ackByMessage', { name: actor }) : t('history.ackManual');
    // XPAI-213: final, so no "unmarked" event exists.
    case 'case_marked_test':
    case 'marked_test':
      return t('history.markedTest');
    // XPAI-166: findings, actions and feedback. The free text stays on the
    // findings card; the history names categories only.
    case 'outcome_recorded':
      return d.outcome
        ? t('history.outcomeRecorded', { outcome: t(`outcome.values.${d.outcome}`, { defaultValue: d.outcome_label || d.outcome }) })
        : item.summary || t('history.outcomeRecordedNoValue');
    case 'case_action_added':
    case 'case_action_updated':
    case 'case_action_removed': {
      const type = d.type ? t(`outcome.actionType.${d.type}`, { defaultValue: d.type_label || d.type }) : null;
      const key = { case_action_added: 'actionAdded', case_action_updated: 'actionUpdated', case_action_removed: 'actionRemoved' }[item.type];
      return type ? t(`history.${key}`, { type }) : item.summary || t(`history.${key}NoType`);
    }
    case 'feedback_sent':
      return t('history.feedbackSent');
    case 'feedback_unreachable':
      return t('history.feedbackUnreachable');
    // XPAI-130: check-ins with the reporter after closing.
    case 'checkins_scheduled':
      return Array.isArray(d.months) && d.months.length
        ? t('history.checkinsScheduled', { list: d.months.join(', ') })
        : item.summary || t('history.checkinsScheduledNoList');
    case 'checkin_due':
      return t('history.checkinDue', { n: d.n ?? '' });
    case 'checkin_sent':
      return t('history.checkinSent', { n: d.n ?? '' });
    case 'checkin_replied':
      return t('history.checkinReplied', { n: d.n ?? '' });
    case 'checkins_stopped':
      return t('history.checkinsStopped');
    case 'checkins_cancelled':
      return t('history.checkinsCancelled');
    // XPAI-142: once per feature; `level` says which switch had it off.
    case 'ai_step_skipped':
      return d.level
        ? t('history.aiSkipped', { feature: aiFeatureLabel(d.feature), reason: aiLevelLabel(d.level) })
        : item.summary || t('history.aiSkippedNoReason', { feature: aiFeatureLabel(d.feature) });
    // XPAI-165: never the interview's content or who was there.
    case 'interview_recorded':
    case 'interview_finalised':
    case 'interview_addendum':
    case 'interview_deleted': {
      const key = { interview_recorded: 'interviewRecorded', interview_finalised: 'interviewFinalised', interview_addendum: 'interviewAddendum', interview_deleted: 'interviewDeleted' }[item.type];
      return d.held_at ? t(`history.${key}`, { date: formatDate(d.held_at) }) : t(`history.${key}NoDate`);
    }
    // XPAI-131: the checklist itself stays with HR; only this line shows.
    case 'hr_concern':
      return d.months ? t('history.hrConcern', { count: d.months }) : t('history.hrConcernNoMonths');
    // XPAI-151: moved because someone left a role, was deactivated or is away.
    case 'case_reassigned': {
      const who = (p) => (p && typeof p === 'object' ? p.name || p.full_name || p.username : p) || null;
      const from = who(d.from) || who(d.on_behalf_of);
      const to = who(d.to);
      if (!from) return item.summary || t('history.other');
      const role = d.role ? nameFor(d.role) : null;
      if (d.reason === 'holiday_cover') return to ? t('history.reassignedCover', { from, to }) : item.summary || t('history.other');
      if (d.reason === 'deactivated') return to ? t('history.reassignedDeactivated', { from, to }) : t('history.reassignedDeactivatedQueue', { from });
      if (d.reason === 'role_changed' && role) return to ? t('history.reassignedRole', { from, role, to }) : t('history.reassignedRoleQueue', { from, role });
      return item.summary || t('history.other');
    }
    // XPAI-211: asked the reporter for more; reply_by is a plain date.
    case 'information_requested':
      return d.reply_by ? t('history.infoRequestedBy', { date: formatDate(`${d.reply_by}T12:00:00`) }) : t('history.infoRequested');
    // XPAI-162: investigation tasks. The task's title isn't in the event.
    case 'task_added':
    case 'task_updated':
    case 'task_done':
    case 'task_cancelled': {
      const owner = d.owner?.name || d.owner_name || (typeof d.owner === 'string' && !/^[0-9a-f-]{20,}$/i.test(d.owner) ? d.owner : null);
      const key = { task_added: 'taskAdded', task_updated: 'taskUpdated', task_done: 'taskDone', task_cancelled: 'taskCancelled' }[item.type];
      if (!owner) return t(`history.${key}NoOwner`);
      if (item.type === 'task_added' && d.due_at) return t('history.taskAddedDue', { owner, due: formatDateTime(d.due_at) });
      return t(`history.${key}`, { owner });
    }
    // XPAI-119: typed in by staff from a letter, a visit or a call.
    case 'logged_manually': {
      const channel = d.channel ? t(`ops.channel.${d.channel}`, { defaultValue: d.channel }) : null;
      const received = d.received_at ? formatDate(d.received_at) : null;
      if (channel && received) return t('history.loggedManually', { name: actor, channel, date: received });
      return item.summary || t('history.loggedManuallyShort', { name: actor });
    }
    default:
      return item?.summary || t('history.other');
  }
};

/**
 * Body of one timeline row for a history item; the caller draws the row,
 * the rail and the date.
 */
export const HistoryIcon = ({ type }) => {
  const Icon = ICONS[type] || GitBranch;
  return (
    <span className="h-8 w-8 rounded-full flex items-center justify-center ring-8 ring-surface bg-subtle">
      <Icon className="h-4 w-4 text-ink-muted" aria-hidden="true" />
    </span>
  );
};

export const HistoryEntry = ({ item, nameFor = (code) => code, when }) => {
  const { t } = useTranslation('cases');
  const text = useEventText(item, nameFor);
  const d = item?.details || {};
  const notes = item?.type === 'routed' && Array.isArray(d.notes) ? d.notes.filter(Boolean) : [];
  return (
    <div className="flex-1 min-w-0">
      <div className="text-sm">
        <span className="font-medium text-ink" dir="auto">{item?.actor?.name || t('timeline.system')}</span>
        <span className="ms-2 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-subtle text-ink-muted">
          {t('history.badge')}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-ink-muted">{when}</p>
      <p className="mt-2 text-sm text-ink-secondary">{text}</p>
      {WITH_REASON.has(item?.type) && d.reason && (
        <p className="mt-1 text-sm text-ink-muted">
          {t('history.reason')}{' '}
          <span className="whitespace-pre-wrap wrap-break-word text-ink-secondary" dir="auto">{d.reason}</span>
        </p>
      )}
      {notes.length > 0 && (
        // Backend text, English for now.
        <ul className="mt-1 list-disc ps-5 text-sm text-ink-muted">
          {notes.map((note, i) => (
            <li key={i} dir="auto">{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
