import { describe, expect, it } from 'vitest';
import { GUIDE_FIELDS, type GuideFacts, guideFieldsToReview } from '../src';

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
