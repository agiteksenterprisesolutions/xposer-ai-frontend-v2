// src/components/interviews/InterviewsCard.jsx
//
// "Interviews" on a case (XPAI-165): the interviews recorded, oldest first,
// with date, template, interviewee and Draft/Final; "New interview" for
// report:manage. Opening one shows it in InterviewView. Staff only; the
// timeline never shows interview content or names.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessagesSquare, Plus } from 'lucide-react';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import Table from '../ui/Table';
import InterviewEditor from './InterviewEditor';
import InterviewView from './InterviewView';
import { interviewsAPI, interviewTemplatesAPI } from '../../api/interviews';
import { interviewErrorText, intervieweesOf, pickLang } from '../../utils/interviews';
import { formatDateTime } from '../../utils/formatters';

const InterviewsCard = ({ report, canManage, onChanged }) => {
  const { t, i18n } = useTranslation('cases');
  const ui = i18n.language?.startsWith('ar') ? 'ar' : 'en';
  const reportId = report?.id;
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(null); // { interview } or { interview: null }

  const load = useCallback(async () => {
    if (!reportId) return;
    try {
      setItems(await interviewsAPI.list(reportId));
      setError(null);
    } catch (err) {
      setItems([]);
      setError(interviewErrorText(t, err));
    }
  }, [reportId, t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!canManage) return;
    interviewTemplatesAPI
      .list({ activeOnly: true })
      .then(setTemplates)
      .catch(() => setTemplates([]));
  }, [canManage]);

  // After any change: the fresh interview if the server sent it, the list,
  // and the timeline (it gets an item).
  const changed = (fresh, { deleted } = {}) => {
    if (deleted) setViewing(null);
    else if (fresh?.id) setViewing(fresh);
    else if (viewing) interviewsAPI.get(reportId, viewing.id).then(setViewing).catch(() => {});
    load();
    onChanged?.();
  };

  return (
    <Card>
      <Card.Header>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Card.Title className="flex items-center gap-2">
              <MessagesSquare className="h-4 w-4 text-accent-fg" aria-hidden="true" />
              {t('interviews.title')}
            </Card.Title>
            <Card.Description>{t('interviews.description')}</Card.Description>
          </div>
          {canManage && (
            <Button size="small" startIcon={Plus} onClick={() => setEditing({ interview: null })} disabled={!templates.length}>
              {t('interviews.new')}
            </Button>
          )}
        </div>
      </Card.Header>
      <Card.Content>
        {error && <Alert variant="error">{error}</Alert>}
        {!items && !error && <Skeleton className="h-16 w-full" />}
        {items?.length === 0 && !error && <p className="text-sm text-ink-muted">{t('interviews.none')}</p>}
        {items?.length > 0 && (
          <Table>
            <Table.Header>
              <Table.Row hover={false}>
                <Table.Head>{t('interviews.col.date')}</Table.Head>
                <Table.Head>{t('interviews.col.template')}</Table.Head>
                <Table.Head>{t('interviews.col.interviewee')}</Table.Head>
                <Table.Head>{t('interviews.col.status')}</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((item) => (
                <Table.Row key={item.id} onClick={() => setViewing(item)}>
                  <Table.Cell className="text-sm text-ink">{formatDateTime(item.held_at)}</Table.Cell>
                  <Table.Cell className="text-sm text-ink-secondary" dir="auto">{pickLang(item.template?.name, ui)}</Table.Cell>
                  <Table.Cell className="text-sm text-ink-secondary" dir="auto">{intervieweesOf(item).join(', ') || '—'}</Table.Cell>
                  <Table.Cell>
                    <Badge variant={item.status === 'final' ? 'success' : 'warning'} size="small" dot>
                      {item.status === 'final' ? t('interviews.status.final') : t('interviews.status.draft')}
                    </Badge>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Card.Content>

      {viewing && !editing && (
        <InterviewView
          interview={viewing}
          reportId={reportId}
          canManage={canManage}
          onChanged={changed}
          onEdit={(interview) => setEditing({ interview })}
          onClose={() => setViewing(null)}
        />
      )}
      <InterviewEditor
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        reportId={reportId}
        interview={editing?.interview || null}
        templates={templates}
        onSaved={(saved) => {
          setEditing(null);
          changed(saved);
        }}
      />
    </Card>
  );
};

export default InterviewsCard;
