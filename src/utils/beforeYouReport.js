// src/utils/beforeYouReport.js
//
// "Before you report" in the reporter's language (XPAI-229, XPAI-143, XPAI-112).
// The API sends the page in English only; the translations live in
// locales/<lang>/submit.json (beforeYouReport.page), next to the English they
// were made from (locales/en/…). A translation is used only while the API's
// English is exactly that English. If any text differs, or a section has a key
// we have no translation for, the whole page stays in the API's English until
// the translations are updated (BEFORE_YOU_REPORT.md §5). content_hash is never
// touched: the page sends the API's hash whatever language it shows.

const same = (a, b) => typeof a === 'string' && a === b;
const samePoints = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((p, i) => same(p, b[i]));

/**
 * `{ page, translated }`: the page with its text in the reporter's language,
 * or the page as sent with `translated: false`.
 *
 *   localizeBeforeYouReport(apiPage, enCopy, arCopy)
 */
export const localizeBeforeYouReport = (page, source, own) => {
  const asSent = { page, translated: false };
  if (!page || !source || !own || source === own) return asSent;
  if (!same(page.title, source.title) || !same(page.acknowledgement, source.acknowledgement)) return asSent;
  if ((page.intro || source.intro) && !same(page.intro, source.intro)) return asSent;

  const sections = Array.isArray(page.sections) ? page.sections : [];
  const translatedSections = [];
  for (const section of sections) {
    const from = source.sections?.[section?.key];
    const to = own.sections?.[section?.key];
    if (!from || !to || !same(section.heading, from.heading)) return asSent;
    const points = section.points || [];
    if (!samePoints(points, from.points || [])) return asSent;
    if (!Array.isArray(to.points) || to.points.length !== points.length || typeof to.heading !== 'string') return asSent;
    translatedSections.push({ ...section, heading: to.heading, points: [...to.points] });
  }
  if (typeof own.title !== 'string' || typeof own.acknowledgement !== 'string') return asSent;

  return {
    translated: true,
    page: {
      ...page,
      title: own.title,
      intro: page.intro ? own.intro : page.intro,
      acknowledgement: own.acknowledgement,
      sections: translatedSections,
    },
  };
};

/**
 * The page's `ai` facts, narrowed by the AI switches of the portal the
 * reporter came in through (XPAI-142). The page's facts can be the
 * organization's, while an entity's portal may have switched features off;
 * the portal's `false` wins, so the page never offers or describes AI that
 * the portal has off. Returns null when no AI is left to describe or offer.
 *
 *   effectiveAi(page.ai, { intake_assistant: false, triage: true })
 *     → features without 'intake_assistant'
 */
export const effectiveAi = (ai, portalAi) => {
  if (!ai || typeof ai !== 'object') return null;
  if (!portalAi || typeof portalAi !== 'object') return ai;
  const listed = Array.isArray(ai.features) ? ai.features : [];
  const features = listed.filter((feature) => portalAi[feature] !== false);
  const known = Object.keys(portalAi);
  const allOff = known.length > 0 && known.every((key) => portalAi[key] === false);
  if (allOff || (listed.length > 0 && features.length === 0)) return null;
  return { ...ai, features };
};
