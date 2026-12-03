'use strict';
const PaperFilters = (() => {
  const fold = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

  function matchingGroups(paper, groups) {
    const fields = [paper.title, ...(paper.keywords || [])].map(fold);
    return groups.flatMap((terms, index) => terms.some(term => {
      const phrase = fold(term);
      return phrase && fields.some(field => field.includes(phrase));
    }) ? [index] : []);
  }

  function validateRange({from = '', to = ''} = {}) {
    for (const value of [from, to]) {
      if (value === '') continue;
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('INVALID_DATE_RANGE');
      const day = new Date(value + 'T00:00:00Z');
      if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value) throw Error('INVALID_DATE_RANGE');
    }
    if (from && to && from > to) throw Error('INVALID_DATE_RANGE');
    return {from, to};
  }

  function withinDates(paper, {from, to}) {
    if (!from && !to) return true;
    const day = paper.publicationDate;
    return !!day && (!from || day >= from) && (!to || day <= to);
  }

  return {matchingGroups, validateRange, withinDates};
})();
if (typeof module !== 'undefined') module.exports = PaperFilters;
