import {
  DUE_WEIGHT,
  MAX_WEIGHT,
  NEW_WEIGHT,
  pickWeight,
  weightedPick,
  MASTERED_CHOICE,
  REVIEW_INTERVALS,
  choiceLabel,
  choiceToReviewFields,
  dueLabel,
  suggestedChoice,
} from './review';

describe('review', () => {
  describe('suggestedChoice', () => {
    it('suggests the first rung for a never-reviewed question', () => {
      expect(suggestedChoice(-1)).toBe(0);
    });

    it('suggests the next rung up the ladder', () => {
      expect(suggestedChoice(0)).toBe(1);
      expect(suggestedChoice(2)).toBe(3);
    });

    it('caps at mastered once the last rung is passed', () => {
      expect(suggestedChoice(REVIEW_INTERVALS.length - 1)).toBe(MASTERED_CHOICE);
    });
  });

  describe('choiceToReviewFields', () => {
    it('schedules a future review date for a ladder choice', () => {
      const before = Date.now();
      const fields = choiceToReviewFields(0);
      expect(fields.status).toBe('reviewing');
      expect(fields.intervalIndex).toBe(0);
      expect(fields.nextReviewAt).not.toBeNull();
      expect(fields.nextReviewAt!).toBeGreaterThan(before);
    });

    it('marks mastered with no further review date', () => {
      const fields = choiceToReviewFields(MASTERED_CHOICE);
      expect(fields.status).toBe('mastered');
      expect(fields.nextReviewAt).toBeNull();
    });
  });

  describe('choiceLabel', () => {
    it('labels ladder choices by their interval text', () => {
      expect(choiceLabel(0)).toBe('1 day');
      expect(choiceLabel(2)).toBe('1 week');
    });

    it('labels the mastered sentinel', () => {
      expect(choiceLabel(MASTERED_CHOICE)).toBe('mastered');
    });
  });

  describe('dueLabel', () => {
    it('reports a future date as due in N days', () => {
      const future = Date.now() + 3 * 24 * 60 * 60 * 1000;
      expect(dueLabel(future)).toBe('due in 3d');
    });

    it('reports a past date as overdue', () => {
      const past = Date.now() - 2 * 24 * 60 * 60 * 1000;
      expect(dueLabel(past)).toBe('overdue 2d');
    });

    it('counts review days (rolling over at 04:00), not 24h blocks', () => {
      const now = new Date(2026, 0, 10, 22, 0).getTime();
      expect(dueLabel(new Date(2026, 0, 11, 6, 0).getTime(), now)).toBe('due in 1d');
      expect(dueLabel(new Date(2026, 0, 10, 23, 30).getTime(), now)).toBe('due today');
      expect(dueLabel(new Date(2026, 0, 11, 3, 0).getTime(), now)).toBe('due today');
      expect(dueLabel(new Date(2026, 0, 9, 23, 0).getTime(), now)).toBe('overdue 1d');
    });

    it('schedules ladder choices at the start (04:00) of a later review day', () => {
      const lateEvening = new Date(2026, 0, 10, 23, 55).getTime();
      expect(choiceToReviewFields(0, lateEvening).nextReviewAt).toBe(new Date(2026, 0, 11, 4, 0).getTime());
      expect(choiceToReviewFields(2, lateEvening).nextReviewAt).toBe(new Date(2026, 0, 17, 4, 0).getTime());

      // 02:00 still belongs to the previous review day.
      const afterMidnight = new Date(2026, 0, 11, 2, 0).getTime();
      expect(choiceToReviewFields(0, afterMidnight).nextReviewAt).toBe(new Date(2026, 0, 11, 4, 0).getTime());
    });

    it('keeps 04:00 across a DST change', () => {
      // Spans the EU spring-forward (29 Mar 2026) and fall-back (25 Oct 2026) nights in any timezone.
      const spring = choiceToReviewFields(0, new Date(2026, 2, 28, 12, 0).getTime()).nextReviewAt!;
      const autumn = choiceToReviewFields(0, new Date(2026, 9, 24, 12, 0).getTime()).nextReviewAt!;
      expect(new Date(spring).getHours()).toBe(4);
      expect(new Date(autumn).getHours()).toBe(4);
      expect(new Date(autumn).getDate()).toBe(25);
    });

    it('reports today as due today', () => {
      expect(dueLabel(Date.now())).toBe('due today');
    });

    it('returns an empty string for null', () => {
      expect(dueLabel(null)).toBe('');
    });
  });
});

describe('pick weighting', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = 1_000 * DAY;

  it('weights a due review above a new question', () => {
    expect(pickWeight({ status: 'new', nextReviewAt: null }, now)).toBe(NEW_WEIGHT);
    expect(pickWeight({ status: 'reviewing', nextReviewAt: now }, now)).toBe(DUE_WEIGHT);
  });

  it('adds weight per day overdue, capped', () => {
    expect(pickWeight({ status: 'reviewing', nextReviewAt: now - 3 * DAY }, now)).toBe(DUE_WEIGHT + 3);
    expect(pickWeight({ status: 'reviewing', nextReviewAt: now - 100 * DAY }, now)).toBe(MAX_WEIGHT);
  });

  it('weightedPick lands proportionally to weights', () => {
    const items = ['new', 'due'];
    const weight = (s: string) => (s === 'new' ? 1 : 5);
    // total 6: [0,1) -> new, [1,6) -> due
    expect(weightedPick(items, weight, () => 0.1)).toBe('new');
    expect(weightedPick(items, weight, () => 0.2)).toBe('due');
    expect(weightedPick(items, weight, () => 0.99)).toBe('due');
  });
});
