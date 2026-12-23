// src/pages/compliance/MyTasks.jsx
//
// The caller's own investigation tasks across their cases (XPAI-162,
// GET /tasks/mine), soonest due first. Overdue tasks are highlighted and each
// row opens the case. Only people with case:investigate get here; the
// receiving unit gets 403 investigation_only.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListTodo } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Card from '../../components/ui/Card';
import Table, { TableLoading } from '../../components/ui/Table';
import Skeleton from '../../components/ui/Skeleton';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import { TaskStatus } from '../../components/reports/TasksCard';
import { tasksAPI } from '../../api/tasks';
import { useAuthStore } from '../../store/authStore';
import { casePath } from '../../utils/navigation';
import { formatDateTime } from '../../utils/formatters';
import { errorSummary } from '../../utils/errors';
import useSEO from '../../hooks/useSEO';

const MyTasks = () => {
  const { t } = useTranslation('cases');
  useSEO({ title: t('myTasks.title') });
  const navigate = useNavigate();
  const orgSlug = useAuthStore((s) => s.user?.organization_slug);
  const [includeFinished, setIncludeFinished] = useState(false);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTasks(await tasksAPI.mine({ includeFinished }));
    } catch (err) {
      setTasks([]);
      setError(err?.response?.status === 403 ? t('myTasks.noAccess') : `${t('myTasks.loadFailed')} ${errorSummary(err)}`);
    } finally {
      setLoading(false);
    }
  }, [includeFinished, t]);

  useEffect(() => {
    load();
  }, [load]);

  const overdue = tasks.filter((task) => task.overdue).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
            <ListTodo className="h-6 w-6 text-ink-muted" aria-hidden="true" />
            {t('myTasks.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">{t('myTasks.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {overdue > 0 && (
            <Badge variant="danger">{t('myTasks.overdueCount', { count: overdue })}</Badge>
          )}
          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-line-strong text-accent-fg focus:ring-accent-ring"
              checked={includeFinished}
              onChange={(e) => setIncludeFinished(e.target.checked)}
            />
            {t('myTasks.includeFinished')}
          </label>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <Card padding="none">
        <Table>
          <Table.Header>
            <Table.Row hover={false}>
              <Table.Head>{t('myTasks.task')}</Table.Head>
              <Table.Head>{t('myTasks.case')}</Table.Head>
              <Table.Head>{t('myTasks.due')}</Table.Head>
              <Table.Head>{t('myTasks.status')}</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {loading ? (
              <TableLoading
                rows={4}
                cells={[
                  <Skeleton.Text key="t" className="w-40" />,
                  <Skeleton.Text key="c" className="w-24" />,
                  <Skeleton.Text key="d" className="w-28" />,
                  <Skeleton.Badge key="s" className="w-20" />,
                ]}
              />
            ) : tasks.length === 0 ? (
              <Table.Empty
                message={includeFinished ? t('myTasks.noneAll') : t('myTasks.none')}
                icon={ListTodo}
              />
            ) : (
              tasks.map((task) => (
                <Table.Row
                  key={task.id}
                  onClick={() => navigate(casePath(orgSlug, task.report_id))}
                  className={task.overdue ? 'bg-danger-soft' : undefined}
                >
                  <Table.Cell>
                    <p className="font-medium text-ink" dir="auto">{task.title}</p>
                    {task.description && (
                      <p className="mt-0.5 line-clamp-2 text-sm text-ink-muted" dir="auto">{task.description}</p>
                    )}
                  </Table.Cell>
                  <Table.Cell className="text-sm text-ink-secondary">
                    <span dir="ltr">#{task.report_number}</span>
                  </Table.Cell>
                  <Table.Cell className={task.overdue ? 'text-sm font-medium text-danger-fg' : 'text-sm text-ink-secondary'}>
                    {formatDateTime(task.due_at)}
                  </Table.Cell>
                  <Table.Cell>
                    <TaskStatus task={task} />
                  </Table.Cell>
                </Table.Row>
              ))
            )}
          </Table.Body>
        </Table>
      </Card>
    </div>
  );
};

export default MyTasks;
