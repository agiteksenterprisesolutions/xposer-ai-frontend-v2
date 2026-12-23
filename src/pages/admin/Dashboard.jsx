import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  FileText,
  Settings,
  AlertTriangle,
  Layers,
  Filter,
  X,
  PieChart as PieChartIcon
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip
} from 'recharts';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import Card from '../../components/ui/Card';
import Skeleton from '../../components/ui/Skeleton';
import Button from '../../components/ui/Button';
import { reportsAPI } from '../../api';
import { useAuthStore } from '../../store/authStore';
import DashboardTour from '../../components/tour/DashboardTour';
import { useIsDesktop } from '../../components/tour/useIsDesktop';
import { tone } from '../../utils/tone';
import useSEO from '../../hooks/useSEO';
import { noTypeLabel, useReportTypeNames } from '../../hooks/useReportTypeNames';
import { useTranslation } from 'react-i18next';
import { isRtl } from '../../utils/locale';
import WaitingForPersonCard from '../../components/agents/WaitingForPersonCard';
import { useCan } from '../../hooks/useCan';
import { PERM } from '../../utils/permissions';

// Tour placements are written for left-to-right; Arabic mirrors the sidebar.
const side = (placement) =>
  isRtl() ? ({ left: 'right', right: 'left' }[placement] || placement) : placement;

const ADMIN_TOUR_KEY = 'xposer_admin_dashboard_tour_seen';

const CHART_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2', '#e11d48', '#4f46e5'];

const formatDateInput = (date) => date.toISOString().slice(0, 10);
const toStartOfDayIso = (dateString) => new Date(`${dateString}T00:00:00.000Z`).toISOString();
const toEndOfDayIso = (dateString) => new Date(`${dateString}T23:59:59.999Z`).toISOString();

const now = new Date();
const DEFAULT_FILTERS = {
  start_date: formatDateInput(new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)),
  end_date: formatDateInput(now),
  interval: 'day'
};

const AdminDashboard = () => {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  // `filters` is what the page is showing; `draftFilters` is what the inputs
  // hold until Apply is pressed. Splitting them stops every keystroke in a
  // date field from firing a request.
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [draftFilters, setDraftFilters] = useState(DEFAULT_FILTERS);
  const tourRef = useRef(null);
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { t, i18n } = useTranslation('dashboards');
  // User figures are for user:read_all only; an entity admin gets none
  // (null), so the tile is left out rather than showing 0 (XPAI-232).
  const canSeeUsers = useCan()(PERM.userReadAll);

  useSEO({
    title: t('admin.seo.title'),
    description: t('admin.seo.description'),
    noIndex: true,
  });

  const fetchStats = useCallback(async (activeFilters) => {
    setLoading(true);
    try {
      const data = await reportsAPI.getDetailedStats({
        start_date: toStartOfDayIso(activeFilters.start_date),
        end_date: toEndOfDayIso(activeFilters.end_date),
        interval: activeFilters.interval
      });
      setStats(data);
    } catch (error) {
      console.error('Error fetching admin stats:', error);
      toast.error(i18n.t('dashboards:admin.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [i18n]);

  useEffect(() => {
    fetchStats(filters);
  }, [fetchStats, filters]);

  // Helper to safely extract a value from the stats.summary array
  const getSummaryValue = (label) => {
    if (!stats?.summary) return '0';
    const item = stats.summary.find(s => s.label === label);
    return item ? item.value : '0';
  };

  // Every card drills into the page that lists what it counts, pre-filtered to
  // the same slice the number describes.
  const basePath = `/${user?.organization_slug}/staff`;
  // The counts cover the chosen dates and leave test cases out (XPAI-213), so
  // the list they open does the same.
  const reportsLink = (query = {}) => {
    const params = new URLSearchParams(query);
    params.set('test', 'false');
    params.set('start_date', toStartOfDayIso(filters.start_date));
    params.set('end_date', toEndOfDayIso(filters.end_date));
    return `${basePath}/reports?${params.toString()}`;
  };
  const statCards = [
    {
      title: t('admin.cards.total'),
      value: getSummaryValue('Total Reports'),
      change: '+12%',
      trend: 'up',
      icon: FileText,
      color: 'blue',
      to: reportsLink()
    },
    {
      title: t('admin.cards.activeUsers'),
      value: getSummaryValue('Active Users'),
      change: '+5%',
      trend: 'up',
      icon: Users,
      color: 'green',
      to: `${basePath}/users?status=active`,
      hidden: !canSeeUsers || (stats?.summary && stats.summary.find((s) => s.label === 'Active Users')?.value == null),
    },
    {
      title: t('admin.cards.pending'),
      value: getSummaryValue('Pending'),
      change: '-2%',
      trend: 'down',
      icon: AlertTriangle,
      color: 'orange',
      to: reportsLink({ status: 'pending' })
    },
    {
      title: t('admin.cards.anonymous'),
      value: getSummaryValue('Anonymous Reports'),
      change: '+8%',
      trend: 'up',
      icon: Settings,
      color: 'purple',
      to: reportsLink({ anonymous: 'true' })
    }
  ];

  // Removing the filter only makes sense once something has actually been
  // changed away from the default 30-day / daily view.
  const hasActiveFilters = Object.keys(DEFAULT_FILTERS).some(
    (key) => filters[key] !== DEFAULT_FILTERS[key]
  );

  // While the inputs differ from what is on screen, the button offers Apply
  // even if a filter is already active.
  const isDraftDirty = Object.keys(DEFAULT_FILTERS).some(
    (key) => draftFilters[key] !== filters[key]
  );

  const handleClearFilters = () => {
    setDraftFilters(DEFAULT_FILTERS);
    setFilters(DEFAULT_FILTERS);
  };

  const totalReports = Number(getSummaryValue('Total Reports')) || 0;
  const { loaded: typesLoaded, categoryFor } = useReportTypeNames();
  // Categories read the same as in every case list: the AI assistant's
  // placeholder type (named "Flexible Reporting" by the stats) reads "AI
  // Assistant", and buckets that end up with the same label are merged.
  const reportTypeData = useMemo(() => {
    if (!typesLoaded) return [];
    const merged = new Map();
    (stats?.report_types || []).forEach((item) => {
      const id = item.id || item.report_type_id || item.type_id || '';
      const name = categoryFor(id, item.name) || item.name || noTypeLabel();
      const total = Number(item.total) || 0;
      const prev = merged.get(name);
      merged.set(name, prev ? { ...prev, total: prev.total + total, id: prev.id || id } : { id, name, total });
    });
    return [...merged.values()].filter((item) => item.total > 0).sort((a, b) => b.total - a.total);
  }, [stats, typesLoaded, categoryFor]);

  // Filter by id when the payload gives one, otherwise send the name and let
  // All Reports resolve it against its own report-type list.
  const openCategory = useCallback((type) => {
    if (!type?.id && !type?.name) return;
    navigate(reportsLink(type.id ? { report_type_id: type.id } : { report_type: type.name }));
    // reportsLink changes with the dates, which are in filters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, basePath, filters]);

  const tourSteps = useMemo(() => {
    const steps = [];
    if (isDesktop) {
      steps.push({
        target: '[data-tour="sidebar-user"]',
        title: t('admin.tour.welcome.title'),
        content: t('admin.tour.welcome.content'),
        placement: side('right'),
        skipBeacon: true,
      });
    }

    steps.push(
      {
        target: '[data-tour="admin-stats"]',
        title: t('admin.tour.stats.title'),
        content: t('admin.tour.stats.content'),
        placement: 'bottom',
        skipBeacon: !isDesktop,
      },
      {
        target: '[data-tour="admin-filters"]',
        title: t('admin.tour.filters.title'),
        content: t('admin.tour.filters.content'),
        placement: 'bottom',
      }
    );

    if (isDesktop) {
      steps.push(
        {
          target: '[data-tour="sidebar-all-reports"]',
          title: t('admin.tour.allReports.title'),
          content: t('admin.tour.allReports.content'),
          placement: side('right'),
        },
        {
          target: '[data-tour="sidebar-user-management"]',
          title: t('admin.tour.users.title'),
          content: t('admin.tour.users.content'),
          placement: side('right'),
        },
        {
          target: '[data-tour="sidebar-roles-permissions"]',
          title: t('admin.tour.roles.title'),
          content: t('admin.tour.roles.content'),
          placement: side('right'),
        },
        {
          target: '[data-tour="sidebar-ai-agents"]',
          title: t('admin.tour.agents.title'),
          content: t('admin.tour.agents.content'),
          placement: side('right'),
        },
        {
          target: '[data-tour="sidebar-workflows"]',
          title: t('admin.tour.workflows.title'),
          content: t('admin.tour.workflows.content'),
          placement: side('right'),
        }
      );
    }

    steps.push(
      {
        target: '[data-tour="admin-categories"]',
        title: t('admin.tour.categories.title'),
        content: t('admin.tour.categories.content'),
        placement: 'top',
      },
      {
        target: '[data-tour="admin-distribution"]',
        title: t('admin.tour.distribution.title'),
        content: t('admin.tour.distribution.content'),
        placement: 'top',
      },
      {
        target: '[data-tour="tour-user-menu"]',
        title: t('admin.tour.account.title'),
        content: t('admin.tour.account.content'),
        placement: 'bottom',
      }
    );

    return steps;
  }, [isDesktop, t, i18n.resolvedLanguage]);

  return (
    <div className="space-y-8">
      <DashboardTour ref={tourRef} storageKey={ADMIN_TOUR_KEY} steps={tourSteps} />

      {/* Stat Cards — 2-up on phones so the row stays scannable */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" data-tour="admin-stats">
        {statCards.filter((stat) => !stat.hidden).map((stat, idx) => (
          <Card
            key={idx}
            hover
            shadow="sm"
            padding="small"
            role="button"
            tabIndex={0}
            onClick={() => navigate(stat.to)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate(stat.to);
              }
            }}
            className="min-w-0 sm:p-5 cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-medium text-ink-muted truncate">{stat.title}</p>
                {loading ? (
                  <Skeleton.Text size="2xl" className="mt-1 w-12 sm:h-9" />
                ) : (
                  <p className="text-2xl sm:text-3xl font-bold text-ink mt-1 tabular-nums tracking-[-0.02em]">
                    {stat.value}
                  </p>
                )}
              </div>
              <span className={`inline-flex items-center justify-center h-9 w-9 shrink-0 rounded-lg ${tone(stat.color).soft} ${tone(stat.color).fg}`}>
                <stat.icon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
            </div>
            <span className="sr-only">{t('admin.cards.openList')}</span>
            {/* <div className="flex items-baseline gap-1.5 mt-3">
              <span className={`text-xs font-semibold tabular-nums ${stat.trend === 'up' ? 'text-success-fg'
                  : stat.trend === 'down' ? 'text-danger-fg'
                    : 'text-ink-muted'
                }`}>
                {stat.change}
              </span>
              <span className="text-xs text-ink-subtle truncate">vs last month</span>
            </div> */}
          </Card>
        ))}
      </div>

      <WaitingForPersonCard />

      {/* The filter bar stays open: hiding it behind a toggle made it easy to
          forget the page was still scoped to a narrowed period. */}
      <Card shadow="sm" data-tour="admin-filters">
        <Card.Content>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4 items-end">
            <div className="space-y-1">
              <label htmlFor="dash-start-date" className="text-sm font-medium text-ink-secondary">{t('admin.filters.startDate')}</label>
              <input
                id="dash-start-date"
                type="date"
                className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent-ring focus:border-line-accent"
                value={draftFilters.start_date}
                max={draftFilters.end_date}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, start_date: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="dash-end-date" className="text-sm font-medium text-ink-secondary">{t('admin.filters.endDate')}</label>
              <input
                id="dash-end-date"
                type="date"
                className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent-ring focus:border-line-accent"
                value={draftFilters.end_date}
                min={draftFilters.start_date}
                max={formatDateInput(new Date())}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, end_date: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="dash-interval" className="text-sm font-medium text-ink-secondary">{t('admin.filters.interval')}</label>
              <select
                id="dash-interval"
                className="w-full rounded-lg border border-line-strong px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent-ring focus:border-line-accent"
                value={draftFilters.interval}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, interval: e.target.value }))}
              >
                <option value="day">{t('admin.filters.day')}</option>
                <option value="week">{t('admin.filters.week')}</option>
                <option value="month">{t('admin.filters.month')}</option>
              </select>
            </div>
            {/* Once a non-default period is showing and the inputs match it,
                the only useful action left is clearing it. */}
            {hasActiveFilters && !isDraftDirty ? (
              <Button variant="secondary" startIcon={X} fullWidth onClick={handleClearFilters}>
                {t('admin.filters.remove')}
              </Button>
            ) : (
              <Button
                variant="primary"
                startIcon={Filter}
                fullWidth
                disabled={!isDraftDirty}
                onClick={() => setFilters(draftFilters)}
              >
                {t('admin.filters.apply')}
              </Button>
            )}
          </div>
        </Card.Content>
      </Card>

      {/* min-w-0 on the grid children: without it a grid item's automatic
          minimum size is its content, so a long category name or a wide chart
          pushes the card past the container instead of shrinking. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
        <Card className="min-w-0" data-tour="admin-categories">
          <Card.Header>
            <Card.Title className="flex items-center">
              <Layers className="h-5 w-5 me-2 shrink-0 text-accent-fg" />
              {t('admin.categories.title')}
            </Card.Title>
          </Card.Header>
          <Card.Content>
            {/* Scrolls internally so the card height stays fixed no matter how
                many categories come back. */}
            <div className="flex flex-col gap-4 max-h-80 overflow-y-auto -m-1 p-1 pe-3">
              {loading || !typesLoaded ? (
                <Skeleton.Bars className="block space-y-1.5 p-1 -m-1" />
              ) : reportTypeData.length > 0 ? (
                reportTypeData.map((type, i) => {
                  const percentage = totalReports > 0 ? Math.round((type.total / totalReports) * 100) : 0;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => openCategory(type)}
                      title={t('admin.categories.viewReports', { name: type.name })}
                      className="w-full space-y-1.5 min-w-0 text-start rounded-md p-1 -m-1 cursor-pointer transition-colors hover:bg-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="font-medium text-ink-secondary truncate" title={type.name}>{type.name}</span>
                        <span className="text-ink-muted shrink-0 tabular-nums">{t('admin.categories.cases', { count: type.total })}</span>
                      </div>
                      <div className="w-full bg-active rounded-full h-2 text-start">
                        <div className="bg-accent h-2 rounded-full" style={{ width: `${percentage}%` }} />
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="text-center py-8 text-ink-muted text-sm">{t('shared.noData')}</div>
              )}
            </div>
          </Card.Content>
        </Card>

        <Card className="min-w-0" data-tour="admin-distribution">
          <Card.Header>
            <Card.Title className="flex items-center">
              <PieChartIcon className="h-5 w-5 me-2 shrink-0 text-accent-fg" />
              {t('admin.distribution.title')}
            </Card.Title>
          </Card.Header>
          <Card.Content>
            {loading || !typesLoaded ? (
              <div className="min-w-0" aria-hidden="true">
                <Skeleton.Donut />
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                  <div className="py-0.5"><Skeleton.Text size="xs" className="w-40" /></div>
                </div>
              </div>
            ) : reportTypeData.length > 0 ? (
              <div className="min-w-0">
                {/* Percentage radii so the pie scales with the container, and a
                    shorter chart on phones. */}
                <div className="w-full h-56 sm:h-64 lg:h-72"
                  role="img"
                  aria-label={t('admin.distribution.chartLabel', { items: reportTypeData.map((item) => `${item.name} ${item.total}`).join(', ') })}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                      <Pie
                        data={reportTypeData}
                        dataKey="total"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="55%"
                        outerRadius="80%"
                        paddingAngle={2}
                        cursor="pointer"
                        // Recharts hands the sector props through; depending on
                        // the shape the original row sits one or two levels deep.
                        onClick={(slice) => openCategory(slice?.payload?.payload || slice?.payload)}
                      >
                        {reportTypeData.map((entry, index) => (
                          <Cell key={`slice-${entry.name}-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => [t('admin.categories.cases', { count: value }), t('admin.distribution.tooltipName')]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                {/* Custom legend: recharts' own legend lays out in one un-scrollable
                    row and overflows once there are more than a handful of
                    categories. This one wraps, truncates, and scrolls. */}
                <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 max-h-32 overflow-y-auto pe-2">
                  {reportTypeData.map((entry, index) => (
                    <li key={`legend-${entry.name}-${index}`} className="min-w-0 text-xs">
                      <button
                        type="button"
                        onClick={() => openCategory(entry)}
                        title={t('admin.categories.viewReports', { name: entry.name })}
                        className="flex w-full items-center gap-2 min-w-0 rounded-md px-1 py-0.5 -mx-1 text-start cursor-pointer transition-colors hover:bg-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}
                        />
                        <span className="truncate text-ink-secondary" title={entry.name}>{entry.name}</span>
                        <span className="ms-auto shrink-0 tabular-nums text-ink-muted">{entry.total}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="h-72 flex flex-col justify-center items-center text-center bg-subtle border-dashed border-2 border-line rounded-xl px-4">
                <PieChartIcon className="h-14 w-14 text-ink-subtle mb-3" />
                <h4 className="text-base font-semibold text-ink">{t('admin.distribution.emptyTitle')}</h4>
                <p className="text-sm text-ink-muted mt-1">{t('admin.distribution.emptyText')}</p>
              </div>
            )}
          </Card.Content>
        </Card>
      </div>
    </div >
  );
};

export default AdminDashboard;
