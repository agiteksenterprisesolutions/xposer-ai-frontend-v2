// src/pages/admin/EditReportType.jsx
//
// Editing a report type in the three-step builder. After a save the editor is
// reseeded from the server's copy, so new questions pick up their real ids
// and the next save edits them in place.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { reportTypesAPI } from '../../api';
import { useAuthStore } from '../../store/authStore';
import useSEO from '../../hooks/useSEO';
import { staffPath } from '../../utils/navigation';
import { reportTypeStatus, toReportTypePayload, toBuilderShape } from '../../utils/reportTypes';
import { canApproveReportTypes } from '../../utils/permissions';
import ReportTypeEditor from '../../components/reportTypeBuilder/ReportTypeEditor';
import ReportTypeEditorSkeleton from '../../components/reportTypeBuilder/ReportTypeEditorSkeleton';
import { fromLoaded } from '../../components/reportTypeBuilder/model';
import PendingApprovalNotice from '../../components/settings/PendingApprovalNotice';
import { isApprovalRequired } from '../../utils/approval';

const EditReportType = () => {
  const { id } = useParams();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const listPath = staffPath(user?.organization_slug, 'report-types');
  const { t } = useTranslation('reportTypes');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reportType, setReportType] = useState(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  // The step open when a save reseeds the editor, so it stays put.
  const stepRef = useRef(location.state?.step || 'questions');

  useSEO({
    enabled: !loading && !!reportType,
    title: reportType ? t('edit.seoTitle', { name: reportType.name }) : '',
    description: reportType?.description,
    noIndex: true,
  });

  useEffect(() => {
    let live = true;
    setLoading(true);
    reportTypesAPI
      .getReportType(id)
      .then((data) => live && setReportType(data))
      .catch(() => live && setError(t('edit.loadFailed')))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [id]);

  // Approval (XPAI-104): only the admin makes a type active or changes a live
  // one's form or settings. Anyone else may still rename a live type, change
  // its description or retire it, so that is all that is sent for them.
  const canApprove = canApproveReportTypes(user);
  const savedStatus = reportType ? reportTypeStatus(reportType) : null;
  const liveLocked = !canApprove && savedStatus === 'active';

  const save = async (form) => {
    setSaving(true);
    try {
      await saveNow(form);
    } catch (err) {
      // Held for a second person's approval (XPAI-212): an active type's tier,
      // owners or retention changed, and the whole save waits. Show the type
      // as it still is; the notice says what is waiting.
      if (!isApprovalRequired(err)) throw err;
      const fresh = await reportTypesAPI.getReportType(id).catch(() => null);
      if (fresh?.sections) setReportType(fresh);
      setVersion((v) => v + 1);
    } finally {
      setSaving(false);
    }
  };

  // The save itself; `save` above wraps it for the four-eyes case.
  const saveNow = async (form) => {
    const status = reportTypeStatus(form);
    // Every field survives the round trip — governance fields, core-field
    // flags, option labels and section keys included.
    const payload = liveLocked
      ? { name: form.name?.trim(), description: form.description || '', ...(status !== 'active' ? { status } : {}) }
      : toReportTypePayload(form, { keepIds: true });
    const saved = await reportTypesAPI.updateReportType(id, payload);
    // Changing the questions saves a new version; nothing else does.
    const before = reportType?.version;
    toast.success(
      savedStatus !== 'active' && status === 'active'
        ? t('edit.approved', { name: form.name?.trim() })
        : saved?.version != null && before != null && saved.version > before
          ? t('edit.savedVersion', { version: saved.version })
          : t('edit.saved'),
    );
    // governance_problems reflect the settings just saved; fetch them if
    // the save didn't send them back.
    const fresh =
      saved?.sections && Array.isArray(saved.governance_problems)
        ? saved
        : await reportTypesAPI.getReportType(id).catch(() => saved);
    if (fresh?.sections) {
      setReportType(fresh);
      setVersion((v) => v + 1);
    }
  };

  if (loading) return <ReportTypeEditorSkeleton />;

  if (error || !reportType) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Alert variant="error">{error || t('edit.notFound')}</Alert>
        <Button variant="secondary" onClick={() => navigate(listPath)} startIcon={ArrowLeft} className="mt-4">
          {t('edit.back')}
        </Button>
      </div>
    );
  }

  return (
    <ReportTypeEditor
      key={`${reportType.id || reportType._id}-${version}`}
      initialData={fromLoaded(toBuilderShape(reportType))}
      isNew={false}
      codeLocked={Boolean(reportType.code)}
      problems={reportType.governance_problems || []}
      typeId={reportType.id || reportType._id}
      version={reportType.version ?? null}
      saving={saving}
      canApprove={canApprove}
      liveLocked={liveLocked}
      onSave={save}
      notice={<PendingApprovalNotice kinds={['report_type']} target={reportType.id || reportType._id} />}
      onExit={() => navigate(listPath)}
      initialStep={stepRef.current}
      onStepChange={(step) => {
        stepRef.current = step;
      }}
    />
  );
};

export default EditReportType;
