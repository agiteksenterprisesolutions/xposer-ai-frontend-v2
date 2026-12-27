// src/utils/sharedSections.js
//
// Helpers for shared sections (XPAI-230).
import { toBuilderShape, toReportTypePayload } from './reportTypes';
import { fromLoaded } from '../components/reportTypeBuilder/model';

/** `published_by` as a name, whether the API sends a name or a person. */
export const personName = (value) =>
  typeof value === 'string' ? value : value?.name || value?.full_name || value?.email || '';

/** A shared section's content as the builder's form: one step. */
export const sectionToForm = (key, section) =>
  fromLoaded(
    toBuilderShape({
      name: section?.title || key,
      sections: [
        {
          title: section?.title || '',
          description: section?.description || '',
          questions: section?.questions || [],
          conditional_logic: section?.conditional_logic || null,
          section_key: key,
        },
      ],
    }),
  );

/** The builder's one step as the draft body: { title, description, questions, conditional_logic }. */
export const formToSection = (form) => {
  const [section] = toReportTypePayload({ sections: form.sections }, { keepIds: true }).sections;
  return {
    title: section?.title || '',
    description: section?.description || '',
    questions: section?.questions || [],
    conditional_logic: section?.conditional_logic || null,
  };
};

/** A list the API sends either as an array or as a count. */
export const listOf = (value) => (Array.isArray(value) ? value : []);
export const countOf = (value) => (Array.isArray(value) ? value.length : Number(value) || 0);
