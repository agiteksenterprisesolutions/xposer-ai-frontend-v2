// src/components/reports/EvidenceFile.jsx
//
// One evidence file on the staff case page, with its evidence-locker record
// (XPAI-163):
//
// - View opens the file in the browser (`purpose=view`); Download saves it
//   (`purpose=download`). The custody log records the two separately.
// - The SHA-256 fingerprint is taken by the server at upload: `sha256` of the
//   stored file, `sha256_original` of the file as received, before metadata
//   was removed (XPAI-127).
// - "Verify integrity" re-hashes the stored file: match, mismatch (also in the
//   audit log) or no_hash_recorded (uploaded before fingerprints existed).
// - The custody log lists every upload, view, download, delete and verify,
//   with who and when. A reporter shows only as "reporter".
//
// Verify and custody are for staff who can open the case; a 404 from an
// older backend just leaves the section out.
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ChevronDown, Copy, Download, Eye, FileText, Loader, ShieldCheck } from 'lucide-react';
import { toast } from 'react-toastify';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import Skeleton from '../ui/Skeleton';
import { reportsAPI } from '../../api/reports';
import { describeError } from '../../utils/errors';
import { formatFileSize, formatRelativeTime } from '../../utils/formatters';
import { formatWhen } from './CaseGovernance';

const ACTIONS = ['upload', 'view', 'download', 'delete', 'verify'];

/** One custody row, whatever the backend calls its fields. */
const normaliseEntry = (e) => {
  const actor = e?.actor || e?.user || e?.by || null;
  const actorType = e?.actor_type || actor?.type || null;
  return {
    action: e?.action || e?.event || e?.type || '',
    at: e?.at || e?.created_at || e?.timestamp || null,
    name: (typeof actor === 'string' ? actor : actor?.name) || e?.actor_name || null,
    actorType,
    result: e?.result || e?.details?.result || null,
  };
};

const shortHash = (hash) => (hash && hash.length > 20 ? `${hash.slice(0, 12)}…${hash.slice(-8)}` : hash);

const Fingerprint = ({ label, hash }) => {
  const { t } = useTranslation('cases');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(hash);
      toast.success(t('evidence.copied'));
    } catch {
      toast.error(t('evidence.copyFailed'));
    }
  };
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="text-xs text-ink-muted">{label}</p>
        <code className="block truncate font-mono text-xs text-ink-secondary" dir="ltr" title={hash}>
          {shortHash(hash)}
        </code>
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label={t('evidence.copyHash', { label })}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-hover hover:text-ink"
      >
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};

const VERDICT = {
  match: { variant: 'success' },
  mismatch: { variant: 'error' },
  no_hash_recorded: { variant: 'warning' },
};

// `canInvestigate` false (the receiving unit, XPAI-156): no evidence locker,
// since the custody log and "Verify integrity" are investigation material.
const EvidenceFile = ({ file, reportNumber, canInvestigate = true }) => {
  const { t } = useTranslation('cases');
  const panelId = useId();
  const [opening, setOpening] = useState(null); // 'view' | 'download'
  const [open, setOpen] = useState(false);
  const [custody, setCustody] = useState(null); // null = not loaded
  const [custodyError, setCustodyError] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verdict, setVerdict] = useState(null); // { result, at }
  const name = file.filename || t('detail.unnamedFile');

  const loadCustody = () => {
    setCustodyError(null);
    reportsAPI
      .getAttachmentCustody(reportNumber, file.key)
      .then((rows) => setCustody(rows.map(normaliseEntry)))
      .catch((err) => {
        if (err?.response?.status === 404) setUnavailable(true);
        else setCustodyError(describeError(err).summary);
      });
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && custody === null) loadCustody();
  };

  const openFile = async (purpose) => {
    setOpening(purpose);
    try {
      const result = await reportsAPI.getAttachmentDownloadUrl(reportNumber, file.key, null, null, { purpose });
      if (result?.download_url) window.open(result.download_url, '_blank', 'noopener,noreferrer');
      else toast.error(t('detail.downloadUnavailable'));
      if (open) loadCustody();
    } catch {
      toast.error(t('detail.downloadFailed'));
    } finally {
      setOpening(null);
    }
  };

  const verify = async () => {
    setVerifying(true);
    try {
      const data = await reportsAPI.verifyAttachment(reportNumber, file.key);
      setVerdict({ result: data?.result || data?.status, at: new Date().toISOString() });
      loadCustody();
    } catch (err) {
      if (err?.response?.status === 404) setUnavailable(true);
      else toast.error(describeError(err).summary);
    } finally {
      setVerifying(false);
    }
  };

  const shown = VERDICT[verdict?.result];
  const hasOriginal = file.sha256_original && file.sha256_original !== file.sha256;

  return (
    <li className="rounded-lg border border-line-subtle">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="shrink-0 rounded bg-active p-2">
            <FileText className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          </div>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-ink-secondary" title={file.filename} dir="auto">
              {name}
            </span>
            <span className="text-xs text-ink-muted">
              {formatFileSize(file.size || 0)}
              {file.uploaded_at && ` · ${t('detail.uploaded', { when: formatRelativeTime(file.uploaded_at) })}`}
              {/* Who added it (XPAI-156): null on files stored before this was recorded. */}
              {file.uploaded_by === 'staff' && (
                <span className="ms-2 rounded bg-sunken px-1.5 py-0.5 font-medium text-ink-secondary">{t('evidence.addedByStaff')}</span>
              )}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="small"
            onClick={() => openFile('view')}
            disabled={Boolean(opening)}
            aria-label={t('evidence.view', { name })}
          >
            {opening === 'view' ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </Button>
          <Button
            variant="ghost"
            size="small"
            onClick={() => openFile('download')}
            disabled={Boolean(opening)}
            aria-label={t('detail.download', { name })}
          >
            {opening === 'download' ? <Loader className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </div>
      </div>

      {!unavailable && canInvestigate && (
        <div className="border-t border-line-subtle">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={panelId}
            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs font-medium text-ink-muted hover:bg-hover hover:text-ink"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t('evidence.locker')}
            </span>
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {open && (
            <div id={panelId} className="space-y-3 px-3 pb-3">
              {file.sha256 ? (
                <div className="space-y-2">
                  <Fingerprint label={t('evidence.fingerprint')} hash={file.sha256} />
                  {hasOriginal && <Fingerprint label={t('evidence.fingerprintOriginal')} hash={file.sha256_original} />}
                  {hasOriginal && <p className="text-xs text-ink-muted">{t('evidence.originalHint')}</p>}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">{t('evidence.noFingerprint')}</p>
              )}

              <div className="space-y-2">
                <Button variant="secondary" size="small" startIcon={ShieldCheck} onClick={verify} isLoading={verifying}>
                  {t('evidence.verify')}
                </Button>
                {shown && (
                  <Alert variant={shown.variant}>
                    {t(`evidence.result.${verdict.result}`, { when: formatWhen(verdict.at) })}
                  </Alert>
                )}
                {verdict && !shown && <Alert variant="info">{t('evidence.result.unknown')}</Alert>}
              </div>

              <div>
                <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">{t('evidence.custody')}</h4>
                {custodyError && <Alert variant="error">{custodyError}</Alert>}
                {custody === null && !custodyError && <Skeleton className="h-10 w-full" />}
                {custody?.length === 0 && <p className="text-xs text-ink-muted">{t('evidence.custodyEmpty')}</p>}
                {custody?.length > 0 && (
                  <table className="w-full text-xs">
                    <caption className="sr-only">{t('evidence.custodyCaption', { name })}</caption>
                    <thead>
                      <tr className="text-ink-muted">
                        <th scope="col" className="py-1 pe-2 text-start font-medium">{t('evidence.col.when')}</th>
                        <th scope="col" className="py-1 pe-2 text-start font-medium">{t('evidence.col.action')}</th>
                        <th scope="col" className="py-1 text-start font-medium">{t('evidence.col.who')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line-subtle">
                      {custody.map((row, index) => (
                        <tr key={`${row.at}-${index}`} className="text-ink-secondary">
                          <td className="whitespace-nowrap py-1 pe-2">{formatWhen(row.at)}</td>
                          <td className="py-1 pe-2">
                            {ACTIONS.includes(row.action) ? t(`evidence.action.${row.action}`) : row.action}
                            {row.action === 'verify' && row.result === 'mismatch' && (
                              <span className="ms-1 font-medium text-danger-fg">({t('evidence.action.mismatch')})</span>
                            )}
                          </td>
                          <td className="py-1">
                            {row.actorType === 'reporter' || row.name === 'reporter' ? (
                              t('evidence.reporter')
                            ) : row.actorType === 'agent' || row.actorType === 'ai_agent' ? (
                              <>
                                {t('evidence.agent')} <bdi>{row.name}</bdi>
                              </>
                            ) : row.name ? (
                              <bdi>{row.name}</bdi>
                            ) : (
                              t('evidence.unknownActor')
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {unavailable && file.sha256 && (
        <p className="flex items-center gap-1.5 border-t border-line-subtle px-3 py-2 text-xs text-ink-muted">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <code dir="ltr" className="font-mono">{shortHash(file.sha256)}</code>
        </p>
      )}
    </li>
  );
};

export default EvidenceFile;
