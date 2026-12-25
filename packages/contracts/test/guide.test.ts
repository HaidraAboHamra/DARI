import { describe, expect, it } from 'vitest';
import { GUIDE_FIELDS, type GuideFacts, guideFieldsToReview, guidePublishBlockers } from '../src';

const empty: GuideFacts = { summary: null, description: ' ', history: null, images: [], directions: null, bestTime: null, duration: null, siteCondition: null, safety: null, sources: [] };

describe('guideFieldsToReview («يحتاج مراجعة»)', () => {
  it('marks every empty field', () => expect(guideFieldsToReview(empty, [])).toEqual(GUIDE_FIELDS));
  it('marks a filled field until it is confirmed', () => {
    const facts = { ...empty, history: 'بناها…', sources: [{ title: 'كتاب', url: null }] };
    expect(guideFieldsToReview(facts, ['history'])).toContain('history');
    expect(guideFieldsToReview(facts, [])).not.toContain('history');
    expect(guideFieldsToReview(facts, [])).not.toContain('sources');
  });
});

describe('guidePublishBlockers', () => {
  const ready = { ...empty, summary: 'نبذة', description: 'وصف', sources: [{ title: 'كتاب', url: null }] };
  it('lets unknown facts stay empty', () => expect(guidePublishBlockers(ready, [])).toEqual([]));
  it('names what is missing and what nobody confirmed', () => {
    expect(guidePublishBlockers(empty, [])).toHaveLength(3);
    expect(guidePublishBlockers({ ...ready, history: 'بناها…' }, ['history', 'safety'])).toEqual(['«التاريخ» لم يُؤكَّد بعد']);
  });
});
