// src/components/entities/TestLinkCard.jsx
//
// The tenant's test link (XPAI-213): /<slug>?test=<token>. Reports filed
// through it are test cases: routed, assigned and emailed like real ones
// ("[TEST]" in the subject) but left out of every statistic. tenant:manage.
//
// The token is made the first time it is read. "Replace link" makes a new
// one; links with the old one stop working, so it asks first.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FlaskConical, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';
import Card from '../ui/Card';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { ConfirmationModal } from '../ui/Modal';
import { tenantSettingsAPI } from '../../api/entities';
import { describeError } from '../../utils/errors';
import { copyToClipboard } from '../../utils/clipboard';
import { formatWhen } from '../reports/CaseGovernance';

const testLinkUrl = (slug, token) =>
  slug && token ? `${window.location.origin}/${encodeURIComponent(slug)}?test=${encodeURIComponent(token)}` : '';

const TestLinkCard = ({ orgSlug }) => {
  const { t } = useTranslation('entities');
  const [link, setLink] = useState(null);
  const [error, setError] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [rotating, setRotating] = useState(false);

  const load = useCallback(() => {
    setError(null);
    tenantSettingsAPI
      .getTestLink()
      .then(setLink)
      .catch((err) => setError(describeError(err).summary));
  }, []);
  useEffect(load, [load]);

  const url = testLinkUrl(orgSlug, link?.token);

  const copy = async () => {
    if (await copyToClipboard(url)) toast.success(t('testLink.copied'));
    else toast.error(t('testLink.copyFailed'));
  };

  const rotate = async () => {
    setRotating(true);
    try {
      setLink(await tenantSettingsAPI.rotateTestLink());
      setConfirming(false);
      toast.success(t('testLink.replaced'));
    } catch (err) {
      setConfirming(false);
      setError(describeError(err).summary);
    } finally {
      setRotating(false);
    }
  };

  return (
    <Card>
      <Card.Header>
        <Card.Title className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-accent-fg" aria-hidden="true" />
          {t('testLink.title')}
        </Card.Title>
      </Card.Header>
      <Card.Content className="space-y-3">
        <p className="text-sm text-ink-muted">{t('testLink.intro')}</p>
        {error && <Alert variant="error">{error}</Alert>}
        {!link && !error ? (
          <Skeleton className="h-10 w-full" />
        ) : link && (
          <>
            <label htmlFor="ts-test-link" className="block text-sm font-medium text-ink">
              {t('testLink.label')}
            </label>
            <input
              id="ts-test-link"
              readOnly
              dir="ltr"
              value={url}
              onFocus={(e) => e.target.select()}
              aria-describedby={link.created_at ? 'ts-test-link-made' : undefined}
              className="w-full rounded-lg border border-line-strong bg-sunken px-3 py-2 font-mono text-xs text-ink"
            />
            {link.created_at && (
              <p id="ts-test-link-made" className="text-xs text-ink-muted">
                {t('testLink.created', { date: formatWhen(link.created_at, { time: false }) })}
              </p>
            )}
          </>
        )}
      </Card.Content>
      {link && (
        <Card.Footer className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" startIcon={RefreshCw} onClick={() => setConfirming(true)}>
            {t('testLink.replace')}
          </Button>
          <Button startIcon={Copy} onClick={copy}>
            {t('testLink.copy')}
          </Button>
        </Card.Footer>
      )}
      <ConfirmationModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={rotate}
        title={t('testLink.replaceTitle')}
        message={t('testLink.replaceBody')}
        confirmText={t('testLink.replace')}
        destructive
        isLoading={rotating}
      />
    </Card>
  );
};

export default TestLinkCard;
