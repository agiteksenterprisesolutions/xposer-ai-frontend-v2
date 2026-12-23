// src/pages/admin/InterviewTemplates.jsx
//
// Interview templates (XPAI-165): a name and 1–20 sections (title, optional
// guidance), in English and Arabic side by side. The built-in "Standard
// interview" can't be changed; Copy makes an editable one from it. Templates
// aren't deleted: switching one off stops it being picked. An interview keeps
// its own copy, so editing a template never changes a recorded interview.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { ArrowDown, ArrowUp, Copy, MessagesSquare, Pencil, Plus, X } from 'lucide-react';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import Skeleton from '../../components/ui/Skeleton';
import Modal from '../../components/ui/Modal';
import Input, { Textarea } from '../../components/ui/Input';
import { interviewTemplatesAPI, SECTION_KEY_PATTERN } from '../../api/interviews';
import { interviewErrorText, pickLang } from '../../utils/interviews';
import { suggestCode } from '../../utils/codes';
import useSEO from '../../hooks/useSEO';

const LANGS = ['en', 'ar'];
const MAX_SECTIONS = 20;
const blankSection = () => ({ key: '', title: { en: '', ar: '' }, guidance: { en: '', ar: '' }, keyTouched: false });
const copyOf = (tpl) => ({
  name: { en: tpl?.name?.en || '', ar: tpl?.name?.ar || '' },
  sections: (tpl?.sections || []).map((s) => ({
    key: s.key,
    title: { en: s.title?.en || '', ar: s.title?.ar || '' },
    guidance: { en: s.guidance?.en || '', ar: s.guidance?.ar || '' },
    keyTouched: true,
  })),
});

/** Both-language fields for one value. */
const Pair = ({ label, value, onChange, multiline, error, required }) => {
  const { t } = useTranslation('admin');
  const Field = multiline ? Textarea : Input;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {LANGS.map((lang) => (
        <Field
          key={lang}
          label={t('interviewTemplates.inLang', { label, lang: t(`interviewTemplates.lang.${lang}`) })}
          value={value?.[lang] || ''}
          onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
          lang={lang}
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
          rows={multiline ? 3 : undefined}
          error={lang === 'en' ? error : undefined}
          required={required}
        />
      ))}
    </div>
  );
};

const TemplateEditor = ({ isOpen, onClose, template, base, onSaved }) => {
  const { t } = useTranslation('admin');
  const editing = Boolean(template);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const source = template || base;
    const next = source ? copyOf(source) : { name: { en: '', ar: '' }, sections: [blankSection()] };
    if (!template && base) {
      // Each name gets its own language's "(copy)", whatever the interface language.
      next.name = {
        en: base.name?.en ? t('interviewTemplates.copyName', { name: base.name.en, lng: 'en' }) : '',
        ar: base.name?.ar ? t('interviewTemplates.copyName', { name: base.name.ar, lng: 'ar' }) : '',
      };
    }
    setDraft(next);
    setErrors({});
    setError(null);
  }, [isOpen, template, base, t]);

  if (!draft) return null;

  const setSection = (i, changes) =>
    setDraft((d) => ({ ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, ...changes } : s)) }));
  const move = (i, by) =>
    setDraft((d) => {
      const list = [...d.sections];
      const [item] = list.splice(i, 1);
      list.splice(i + by, 0, item);
      return { ...d, sections: list };
    });

  const validate = () => {
    const next = {};
    const has = (v) => Boolean(v?.en?.trim() || v?.ar?.trim());
    if (!has(draft.name)) next.name = t('interviewTemplates.errors.nameRequired');
    const keys = new Set();
    draft.sections.forEach((s, i) => {
      if (!has(s.title)) next[`title-${i}`] = t('interviewTemplates.errors.titleRequired');
      if (!SECTION_KEY_PATTERN.test(s.key)) next[`key-${i}`] = t('interviewTemplates.errors.keyPattern');
      else if (keys.has(s.key)) next[`key-${i}`] = t('interviewTemplates.errors.keyDuplicate');
      keys.add(s.key);
    });
    if (!draft.sections.length) next.sections = t('interviewTemplates.errors.noSections');
    return next;
  };

  const save = async () => {
    const next = validate();
    if (Object.keys(next).length) {
      setErrors(next);
      return;
    }
    const clean = (v) => Object.fromEntries(LANGS.map((l) => [l, (v?.[l] || '').trim()]).filter(([, x]) => x));
    const body = {
      name: clean(draft.name),
      sections: draft.sections.map((s) => {
        const section = { key: s.key, title: clean(s.title) };
        const guidance = clean(s.guidance);
        if (Object.keys(guidance).length) section.guidance = guidance;
        return section;
      }),
    };
    setSaving(true);
    setError(null);
    try {
      if (editing) await interviewTemplatesAPI.update(template.id, body);
      else await interviewTemplatesAPI.create(body);
      toast.success(editing ? t('interviewTemplates.toast.saved') : t('interviewTemplates.toast.created'));
      onSaved();
      onClose();
    } catch (err) {
      setError(interviewErrorText(t, err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? () => {} : onClose}
      title={editing ? t('interviewTemplates.editTitle') : t('interviewTemplates.newTitle')}
      size="xlarge"
      closeOnOverlayClick={false}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button variant="secondary" onClick={onClose} disabled={saving}>{t('common:actions.cancel')}</Button>
          <Button onClick={save} isLoading={saving}>{t('interviewTemplates.save')}</Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && <Alert variant="error">{error}</Alert>}
        <Pair label={t('interviewTemplates.name')} value={draft.name} onChange={(name) => setDraft((d) => ({ ...d, name }))} error={errors.name} required />
        <p className="text-xs text-ink-muted">{t('interviewTemplates.bothHint')}</p>
        <div className="space-y-4">
          {draft.sections.map((s, i) => (
            <fieldset key={i} className="space-y-3 rounded-lg border border-line p-4">
              <legend className="px-1 text-sm font-semibold text-ink">{t('interviewTemplates.section', { n: i + 1 })}</legend>
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-64">
                  <Input
                    label={t('interviewTemplates.key')}
                    value={s.key}
                    onChange={(e) => setSection(i, { key: e.target.value, keyTouched: true })}
                    error={errors[`key-${i}`]}
                    helperText={t('interviewTemplates.keyHint')}
                    className="font-mono"
                    dir="ltr"
                    required
                  />
                </div>
                <div className="ms-auto flex gap-1">
                  <Button variant="ghost" size="small" aria-label={t('interviewTemplates.moveUp', { n: i + 1 })} onClick={() => move(i, -1)} disabled={i === 0}>
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button variant="ghost" size="small" aria-label={t('interviewTemplates.moveDown', { n: i + 1 })} onClick={() => move(i, 1)} disabled={i === draft.sections.length - 1}>
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="small"
                    aria-label={t('interviewTemplates.removeSection', { n: i + 1 })}
                    onClick={() => setDraft((d) => ({ ...d, sections: d.sections.filter((_, j) => j !== i) }))}
                    disabled={draft.sections.length <= 1}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <Pair
                label={t('interviewTemplates.sectionTitle')}
                value={s.title}
                onChange={(title) => setSection(i, s.keyTouched ? { title } : { title, key: suggestCode(title.en || '').replace(/-/g, '_') })}
                error={errors[`title-${i}`]}
                required
              />
              <Pair label={t('interviewTemplates.guidance')} value={s.guidance} onChange={(guidance) => setSection(i, { guidance })} multiline />
            </fieldset>
          ))}
          {errors.sections && <p className="text-xs text-danger-fg">{errors.sections}</p>}
          <Button
            variant="secondary"
            size="small"
            startIcon={Plus}
            onClick={() => setDraft((d) => ({ ...d, sections: [...d.sections, blankSection()] }))}
            disabled={draft.sections.length >= MAX_SECTIONS}
          >
            {t('interviewTemplates.addSection')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

const InterviewTemplates = () => {
  const { t, i18n } = useTranslation('admin');
  useSEO({ title: t('interviewTemplates.title') });
  const ui = i18n.language?.startsWith('ar') ? 'ar' : 'en';
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [editor, setEditor] = useState(null); // { template } | { base } | {}
  const [toggling, setToggling] = useState(null);

  const load = useCallback(async () => {
    try {
      setItems(await interviewTemplatesAPI.list());
      setError(null);
    } catch (err) {
      setItems([]);
      setError(interviewErrorText(t, err));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = async (tpl) => {
    setToggling(tpl.id);
    try {
      await interviewTemplatesAPI.update(tpl.id, { is_active: !tpl.is_active });
      toast.success(tpl.is_active ? t('interviewTemplates.toast.off') : t('interviewTemplates.toast.on'));
      load();
    } catch (err) {
      toast.error(interviewErrorText(t, err));
    } finally {
      setToggling(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-ink">
            <MessagesSquare className="h-6 w-6 text-ink-muted" aria-hidden="true" />
            {t('interviewTemplates.title')}
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-muted">{t('interviewTemplates.intro')}</p>
        </div>
        <Button startIcon={Plus} onClick={() => setEditor({})}>{t('interviewTemplates.new')}</Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {!items && !error && <Skeleton className="h-40 w-full rounded-xl" />}

      {items?.map((tpl) => (
        <Card key={tpl.id}>
          <Card.Header>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Card.Title dir="auto">{pickLang(tpl.name, ui)}</Card.Title>
                <Card.Description>{t('interviewTemplates.sectionsCount', { count: tpl.sections?.length || 0 })}</Card.Description>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {tpl.built_in && <Badge size="small" variant="info">{t('interviewTemplates.builtIn')}</Badge>}
                <Badge size="small" variant={tpl.is_active ? 'success' : 'default'} dot>
                  {tpl.is_active ? t('interviewTemplates.active') : t('interviewTemplates.off')}
                </Badge>
              </div>
            </div>
          </Card.Header>
          <Card.Content className="space-y-3">
            <ol className="list-decimal space-y-1 ps-5 text-sm text-ink-secondary">
              {(tpl.sections || []).map((s) => (
                <li key={s.key} dir="auto">{pickLang(s.title, ui)}</li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2 border-t border-line-subtle pt-3">
              {tpl.built_in ? (
                <p className="me-auto self-center text-xs text-ink-muted">{t('interviewTemplates.builtInHint')}</p>
              ) : (
                <>
                  <Button size="small" variant="secondary" startIcon={Pencil} onClick={() => setEditor({ template: tpl })}>
                    {t('interviewTemplates.edit')}
                  </Button>
                  <Button size="small" variant="ghost" onClick={() => toggle(tpl)} isLoading={toggling === tpl.id}>
                    {tpl.is_active ? t('interviewTemplates.switchOff') : t('interviewTemplates.switchOn')}
                  </Button>
                </>
              )}
              <Button size="small" variant="ghost" startIcon={Copy} onClick={() => setEditor({ base: tpl })}>
                {t('interviewTemplates.copy')}
              </Button>
            </div>
          </Card.Content>
        </Card>
      ))}

      <TemplateEditor
        isOpen={Boolean(editor)}
        onClose={() => setEditor(null)}
        template={editor?.template || null}
        base={editor?.base || null}
        onSaved={load}
      />
    </div>
  );
};

export default InterviewTemplates;
