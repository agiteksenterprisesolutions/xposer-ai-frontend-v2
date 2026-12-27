// src/components/reportTypes/ImportReportTypesModal.jsx
//
// Import report types from the Excel template (XPAI-38). The file is checked
// first (dry run, nothing written): every problem is listed with its sheet,
// row, column, value and code, and warnings (an unknown column, say) are shown
// but never block. Import is all-or-nothing, and a type whose code already
// exists is updated rather than duplicated.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronRight, FileSpreadsheet, RefreshCw, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { reportTypesAPI } from '../../api';
import { describeError } from '../../utils/errors';
import { ProblemTable, Warnings } from '../users/ImportUsersModal';

const nameOf = (item) => (typeof item === 'string' ? item : item?.name || item?.code || '');

const ImportReportTypesModal = ({ initialFile = null, onClose, onImported, rolesPath = null }) => {
  const { t } = useTranslation('reportTypes');
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [check, setCheck] = useState(null); // { ok, result }
  const [done, setDone] = useState(null);

  // A refusal lists its problems; a request cut off before the server answered
  // (network error, gateway timeout) has none, and must not read as "fix the
  // problems below" over an empty list (XPAI-38).
  const failed = (error, stage) => ({
    ok: false,
    lost: !error?.response,
    stage,
    result: error.importResult || { message: error?.response ? describeError(error).summary : '', problems: [], warnings: [] },
  });

  const runCheck = async (picked) => {
    setCheck(null);
    setDone(null);
    if (!picked) return;
    setChecking(true);
    try {
      setCheck({ ok: true, result: await reportTypesAPI.importReportTypes(picked, { dryRun: true }) });
    } catch (error) {
      setCheck(failed(error, 'check'));
    } finally {
      setChecking(false);
    }
  };

  const choose = (picked) => {
    setFile(picked);
    runCheck(picked);
  };

  // Opened from the menu's file picker: check that file straight away.
  useEffect(() => {
    if (initialFile) choose(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the file it opened with
  }, []);

  const runImport = async () => {
    setImporting(true);
    try {
      const result = await reportTypesAPI.importReportTypes(file, { dryRun: false });
      setDone(result);
      onImported?.(result);
    } catch (error) {
      setCheck(failed(error, 'import'));
    } finally {
      setImporting(false);
    }
  };

  const problems = check?.result?.problems || [];
  const fileProblems = problems.filter((p) => p.row == null);
  const rowProblems = problems.filter((p) => p.row != null);
  const ownerProblem = problems.some((p) => /owner_role|unknown_role/.test(p.code || '') || /is not a role in this organization|cannot own cases/i.test(p.message || ''));
  const counts = check?.ok ? check.result : null;

  return (
    <Modal
      isOpen
      onClose={importing ? () => {} : onClose}
      title={t('list.import.dialogTitle')}
      size="large"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose} disabled={importing}>
            {done ? t('common:actions.close') : t('common:actions.cancel')}
          </Button>
          {!done && (
            <Button variant="outline" startIcon={RefreshCw} onClick={() => runCheck(file)} disabled={!file || checking || importing}>
              {t('list.import.checkFile')}
            </Button>
          )}
          {!done && (
            <Button onClick={runImport} isLoading={importing} disabled={!file || checking || !check?.ok}>
              {t('list.import.import')}
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {done ? (
          <>
            <div className="py-2 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-success-fg" aria-hidden="true" />
              <p className="mt-3 text-base font-semibold text-ink">{t('list.import.done')}</p>
              {done.message && <p className="mx-auto mt-1 max-w-md text-sm text-ink-secondary">{done.message}</p>}
            </div>
            {[...done.created, ...done.updated, ...(done.unchanged || [])].length > 0 && (
              <ul className="space-y-1 text-sm text-ink-secondary">
                {done.created.map((item, index) => (
                  <li key={`c${index}`} className="flex items-center gap-2">
                    <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                    <span dir="auto">{nameOf(item)}</span>
                    <span className="text-xs text-ink-subtle">{t('list.import.created')}</span>
                  </li>
                ))}
                {done.updated.map((item, index) => (
                  <li key={`u${index}`} className="flex items-center gap-2">
                    <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                    <span dir="auto">{nameOf(item)}</span>
                    <span className="text-xs text-ink-subtle">
                      {item?.version != null ? t('list.import.updatedVersion', { version: item.version }) : t('list.import.updated')}
                    </span>
                  </li>
                ))}
                {(done.unchanged || []).map((item, index) => (
                  <li key={`n${index}`} className="flex items-center gap-2">
                    <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" aria-hidden="true" />
                    <span dir="auto">{nameOf(item)}</span>
                    <span className="text-xs text-ink-subtle">{t('list.import.unchanged')}</span>
                  </li>
                ))}
              </ul>
            )}
            <Warnings warnings={done.warnings} />
          </>
        ) : (
          <>
            <p className="text-sm text-ink-secondary">{t('list.import.intro')}</p>

            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-6 text-center transition-colors hover:border-line-accent hover:bg-hover"
            >
              {file ? <FileSpreadsheet className="h-6 w-6 text-accent-fg" aria-hidden="true" /> : <Upload className="h-6 w-6 text-ink-subtle" aria-hidden="true" />}
              <span className="text-sm font-medium text-ink">{file ? file.name : t('list.import.choose')}</span>
              {file && <span className="text-xs text-ink-subtle">{t('list.import.chooseAnother')}</span>}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(event) => {
                choose(event.target.files?.[0] || null);
                event.target.value = '';
              }}
            />

            {checking && <p role="status" className="text-sm text-ink-muted">{t('list.import.checking')} {t('list.import.mayTakeMinutes')}</p>}
            {importing && <p role="status" className="text-sm text-ink-muted">{t('list.import.importing')} {t('list.import.mayTakeMinutes')}</p>}

            {counts && (
              <Alert variant="success" title={t('list.import.valid')}>
                {counts.willUnchange != null
                  ? t('list.import.wouldDoAll', { create: counts.willCreate ?? 0, update: counts.willUpdate ?? 0, unchanged: counts.willUnchange })
                  : counts.willCreate != null || counts.willUpdate != null
                    ? t('list.import.wouldDo', { create: counts.willCreate ?? 0, update: counts.willUpdate ?? 0 })
                    : counts.message}
                {counts.willUpdateList?.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs">
                    {counts.willUpdateList.map((item, index) => (
                      <li key={item.code || index} className="flex flex-wrap items-center gap-x-2">
                        <span dir="auto">{nameOf(item)}</span>
                        {item.current_version != null && item.new_version != null && (
                          <span className="text-ink-muted">{t('list.import.versionChange', { from: item.current_version, to: item.new_version })}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Alert>
            )}

            {check && !check.ok && check.lost && (
              <Alert variant="error" title={check.stage === 'import' ? t('list.import.lostImportTitle') : t('list.import.lostCheckTitle')}>
                {check.stage === 'import' ? t('list.import.lostImportBody') : t('list.import.lostCheckBody')}
              </Alert>
            )}

            {check && !check.ok && !check.lost && (
              <div className="space-y-3">
                <Alert variant="error" title={check.result.message || t('list.import.nothingImported')}>
                  {problems.length > 0 ? t('list.import.allOrNothing') : t('list.import.noProblemsListed')}
                </Alert>
                {fileProblems.length > 0 && <ProblemTable problems={fileProblems} />}
                {rowProblems.length > 0 && <ProblemTable problems={rowProblems} />}
                {ownerProblem && (
                  <p className="text-xs text-ink-muted">
                    {rolesPath ? (
                      <>
                        {t('list.import.ownerHint')}{' '}
                        <Link to={rolesPath} className="font-medium text-link hover:underline">{t('list.import.openRoles')}</Link>
                      </>
                    ) : (
                      t('list.import.unknownOwnerAsk')
                    )}
                  </p>
                )}
              </div>
            )}

            {check && <Warnings warnings={check.result?.warnings} />}
          </>
        )}
      </div>
    </Modal>
  );
};

export default ImportReportTypesModal;
