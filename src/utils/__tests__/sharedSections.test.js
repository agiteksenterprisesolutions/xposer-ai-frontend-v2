import { describe, expect, it } from 'vitest';
import { changesShared } from '../../components/reportTypeBuilder/useReportTypeDraft';
import { countOf, formToSection, listOf, personName, sectionToForm } from '../sharedSections';

const q = (name, label) => ({ id: `q_${name}`, type: 'text', name, label, required: false });
const form = (...sections) => ({ sections });
const reporter = { id: 's1', section_key: 'sec_reporter', title: 'About you', description: '', questions: [q('name', 'Your name')] };
const what = { id: 's2', section_key: 'sec_what', title: 'What happened', description: '', questions: [q('what', 'What?')] };
const keys = new Set(['sec_reporter']);

describe('changesShared', () => {
  it('allows any edit when nothing is shared', () => {
    const next = form({ ...reporter, title: 'Changed' }, what);
    expect(changesShared(form(reporter, what), next, new Set())).toBe(false);
  });

  it('refuses a change to a shared section', () => {
    expect(changesShared(form(reporter, what), form({ ...reporter, title: 'Changed' }, what), keys)).toBe(true);
    const added = { ...reporter, questions: [...reporter.questions, q('phone', 'Phone')] };
    expect(changesShared(form(reporter, what), form(added, what), keys)).toBe(true);
  });

  it('allows edits elsewhere, moving the step and removing it', () => {
    expect(changesShared(form(reporter, what), form(reporter, { ...what, title: 'Changed' }), keys)).toBe(false);
    expect(changesShared(form(reporter, what), form(what, reporter), keys)).toBe(false);
    expect(changesShared(form(reporter, what), form(what), keys)).toBe(false);
  });
});

describe('shared section content', () => {
  const section = {
    title: 'About you',
    description: 'Only if you want',
    questions: [{ id: 'abc123', type: 'TEXT', name: 'name', label: 'Your name', required: true, order: 0 }],
    conditional_logic: null,
  };

  it('round-trips through the builder as one step', () => {
    const f = sectionToForm('sec_reporter', section);
    expect(f.sections).toHaveLength(1);
    expect(f.sections[0].section_key).toBe('sec_reporter');
    const back = formToSection(f);
    expect(Object.keys(back).sort()).toEqual(['conditional_logic', 'description', 'questions', 'title']);
    expect(back.title).toBe('About you');
    expect(back.description).toBe('Only if you want');
    expect(back.questions[0]).toMatchObject({ id: 'abc123', name: 'name', label: 'Your name', required: true, type: 'text' });
  });

  it('starts an empty section from its key', () => {
    expect(sectionToForm('sec_x', null).sections[0]).toMatchObject({ title: '', questions: [], section_key: 'sec_x' });
  });
});

describe('helpers', () => {
  it('reads lists sent as arrays or counts', () => {
    expect(countOf([1, 2])).toBe(2);
    expect(countOf(3)).toBe(3);
    expect(countOf(undefined)).toBe(0);
    expect(listOf(3)).toEqual([]);
  });
  it('names the publisher', () => {
    expect(personName('Amna')).toBe('Amna');
    expect(personName({ name: 'Amna' })).toBe('Amna');
    expect(personName({ email: 'a@x.io' })).toBe('a@x.io');
    expect(personName(null)).toBe('');
  });
});
