// src/pages/public/EditAnonymousDraft.jsx
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Trans, useTranslation } from 'react-i18next';
import { ArrowLeft, AlertCircle, ChevronRight, FileText, Lock, Eye, EyeOff } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import Input from '../../components/ui/Input';
import Skeleton from '../../components/ui/Skeleton';
import MultiStepReportForm, { ReportFormSkeleton } from '../../components/forms/MultiStepReportForm';
import { readReportCredentials, saveReportCredentials } from '../../utils/reportSession';
import { errorSummary, reporterLockout } from '../../utils/errors';
import { reportsAPI } from '../../api/reports';
import { reportTypesAPI } from '../../api/reportTypes';
import { isDraftReport } from '../../utils/reports';
import { toast } from 'react-toastify';
import useSEO from '../../hooks/useSEO';

/**
 * Resume an unsubmitted anonymous report. Reached from Track Report when the
 * credentials belong to a draft, so the report and password normally arrive in
 * router state; on a refresh the password is asked for again.
 */
const EditAnonymousDraft = () => {
  const { orgSlug, reportNumber } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation('submit');

  const [report, setReport] = useState(location.state?.report || null);
  const [password, setPassword] = useState(location.state?.password || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  // Only needed for drafts that were started but never got a type assigned.
  const [reportTypes, setReportTypes] = useState([]);
  const [chosenTypeId, setChosenTypeId] = useState(null);
  const [isLoadingTypes, setIsLoadingTypes] = useState(false);

  useSEO({
    title: t('draft.seoTitle', { number: reportNumber }),
    noIndex: true,
  });

  const trackBase = `/${orgSlug || ''}/track-report`;

  // Fall back to the credentials the submit flow stashed for this report.
  useEffect(() => {
    if (password) return;
    try {
      const stored = readReportCredentials();
      if (stored?.reportNumber === reportNumber && stored?.password) {
        setPassword(stored.password);
      }
    } catch {
      // Malformed storage — fall through to the password prompt.
    }
  }, [password, reportNumber]);

  // Load (or reload) the draft whenever we have a password but no report yet.
  useEffect(() => {
    if (!password || report) return;

    const loadDraft = async () => {
      setIsLoading(true);
      setError('');
      try {
        const data = await reportsAPI.trackReport({ report_number: reportNumber, password }, { quiet: true });
        // The draft keeps the form version it was started on (XPAI-93 AC8).
        // Tracking may not say which; progress always answers on that version.
        let version = data?.report_type_version ?? null;
        if (version == null && data?.report_type_id) {
          version = await reportsAPI
            .getProgress(reportNumber, password, orgSlug || data.organization_slug || null, { quiet: true })
            .then((progress) => progress?.report_type_version ?? progress?.report_type?.version ?? null)
            .catch(() => null);
        }
        setReport(version != null ? { ...data, report_type_version: version } : data);
      } catch (err) {
        console.error('Failed to load draft:', err);
        setPassword('');
        // 429 locked gets its own sentence; an object detail must never reach the screen.
        const detail = err.response?.data?.detail;
        setError(reporterLockout(err) ? errorSummary(err) : typeof detail === 'string' ? detail : t('draft.invalidCredentials'));
      } finally {
        setIsLoading(false);
      }
    };

    loadDraft();
  }, [password, report, reportNumber]);

  // Submitted reports are read-only — send them to the details view instead.
  useEffect(() => {
    if (!report || isDraftReport(report)) return;
    toast.info(t('draft.alreadySubmitted'));
    navigate(`/${orgSlug || ''}/report-details/${report.report_number || reportNumber}`, {
      replace: true,
      state: { report, password, fromTrackReport: true },
    });
  }, [report, orgSlug, reportNumber, password, navigate]);

  // Keep the widget/session credentials in sync, same as the submit flow.
  useEffect(() => {
    if (!report || !password) return;
    saveReportCredentials({
      reportNumber,
      password,
      ...(orgSlug ? { organization_slug: orgSlug } : {}),
    });
  }, [report, password, reportNumber, orgSlug]);

  // A draft that never picked a type needs one before the form can be built.
  useEffect(() => {
    if (!report || report.report_type_id || reportTypes.length > 0) return;

    const fetchReportTypes = async () => {
      setIsLoadingTypes(true);
      try {
        const types = await reportTypesAPI.getReportTypes(true, true, orgSlug);
        setReportTypes(types || []);
      } catch (err) {
        console.error('Failed to fetch report types:', err);
        toast.error(t('shared.loadTypesFailed'));
      } finally {
        setIsLoadingTypes(false);
      }
    };

    fetchReportTypes();
  }, [report, reportTypes.length, orgSlug]);

  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    if (!passwordInput.trim()) return;
    setPassword(passwordInput.trim());
    setPasswordInput('');
  };

  const backLink = (
    <button
      onClick={() => navigate(trackBase)}
      className="inline-flex items-center text-sm font-medium text-ink-muted hover:text-ink transition-colors mb-6"
    >
      <ArrowLeft className="w-4 h-4 me-2" />
      {t('draft.back')}
    </button>
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-28 sm:pb-12">
        <ReportFormSkeleton message={t('shared.loadingDraft')} onBack={() => navigate(trackBase)} />
      </div>
    );
  }

  // No usable password — ask for it rather than bouncing the reporter away.
  if (!report) {
    return (
      <div className="min-h-screen bg-canvas px-4 sm:px-6 lg:px-8 py-12">
        <div className="max-w-md mx-auto">
          {backLink}
          <Card>
            <div className="mb-6">
              <div className="inline-flex items-center justify-center w-12 h-12 bg-accent-soft border border-line-accent rounded-xl mb-3">
                <Lock className="w-6 h-6 text-accent-fg" />
              </div>
              <h1 className="text-xl font-bold text-ink">{t('draft.title', { number: reportNumber })}</h1>
              <p className="text-sm text-ink-muted mt-1">
                {t('draft.intro')}
              </p>
            </div>

            {error && (
              <Alert variant="error" className="mb-4">
                {error}
              </Alert>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="relative">
                <Input
 autoComplete="current-password"
                  label={t('draft.passwordLabel')}
                  type={showPassword ? 'text' : 'password'}
                  // Typed as stored, left to right, also when shown (XPAI-229).
                  dir="ltr"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  startAdornment={<Lock className="w-4 h-4" />}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-ink-subtle hover:text-ink transition-colors absolute end-3 top-1/2 -translate-y-1/2"
                  aria-label={showPassword ? t('shared.hidePassword') : t('shared.showPassword')}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <Button type="submit" variant="primary" fullWidth disabled={!passwordInput.trim()}>
                {t('draft.continue')}
              </Button>
            </form>
          </Card>
        </div>
      </div>
    );
  }

  const reportTypeId = report.report_type_id || chosenTypeId;

  if (!reportTypeId) {
    return (
      <div className="min-h-screen bg-canvas px-4 sm:px-6 lg:px-8 py-12">
        <div className="max-w-5xl mx-auto">
          {backLink}
          <h1 className="text-2xl font-bold text-ink mb-2">{t('draft.pickTitle')}</h1>
          <p className="text-ink-muted mb-6">
            <Trans
              t={t}
              i18nKey="draft.pickIntro"
              values={{ number: reportNumber }}
              components={{ number: <span className="font-mono font-semibold text-ink" dir="ltr" /> }}
            />
          </p>

          {isLoadingTypes ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" aria-busy="true">
              {[0, 1].map((i) => (
                <div key={i} className="bg-surface rounded-xl border-2 border-line h-full p-6">
                  <Skeleton.Text size="lg" className="mb-2 w-3/4" />
                  <Skeleton.Lines lines={2} />
                </div>
              ))}
            </div>
          ) : reportTypes.length === 0 ? (
            <Card>
              <Alert variant="warning">
                <p>{t('shared.noTypesNow')}</p>
              </Alert>
            </Card>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {reportTypes.map((type) => (
                <button
                  key={type.id}
                  onClick={() => setChosenTypeId(type.id)}
                  className="text-start h-full group focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus rounded-xl"
                >
                  <Card className="h-full flex flex-col transition-[border-color,box-shadow,transform] duration-200 ease-out-xp group-hover:border-line-accent group-hover:shadow-md group-hover:-translate-y-0.5">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <h3 className="font-semibold text-ink text-base leading-snug">{type.name}</h3>
                      <ChevronRight className="w-5 h-5 text-ink-subtle shrink-0 transition-colors group-hover:text-accent-fg" />
                    </div>
                    <p className="text-sm text-ink-muted leading-relaxed mb-4">
                      {type.description || t('draft.noDescription')}
                    </p>
                    {type.sections && (
                      <div className="mt-auto">
                        <span className="inline-flex items-center rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-medium text-ink-muted">
                          <FileText className="w-3 h-3 me-1.5" />
                          {t('shared.steps', { count: type.sections.length })}
                        </span>
                      </div>
                    )}
                  </Card>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    // Extra bottom padding on mobile keeps content clear of the floating chat button
    <div className="min-h-screen bg-canvas px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-28 sm:pb-12">
      <MultiStepReportForm
        reportTypeId={reportTypeId}
        reportNumber={reportNumber}
        password={password}
        existingReportNumber={reportNumber}
        initialStepData={report.step_data || null}
        initialFormData={report.form_data || null}
        defaultCurrency={report.default_currency || null}
        initialStep={report.current_step ?? null}
        // A type picked just now still needs the server-side select-type call.
        skipTypeSelection={Boolean(report.report_type_id)}
        // Tracking returns the draft's own form version as report_type.
        pinnedForm={report.report_type ?? null}
        pinnedVersion={report.report_type_version ?? null}
        isEditingDraft
        isAnonymous
        organizationSlug={orgSlug || report.organization_slug || null}
        onSuccess={(submitted) =>
          navigate(`/${orgSlug || ''}/report-details/${reportNumber}`, {
            replace: true,
            state: { report: submitted || report, password, fromTrackReport: true },
          })
        }
        onCancel={() => navigate(trackBase)}
      />
    </div>
  );
};

export default EditAnonymousDraft;
