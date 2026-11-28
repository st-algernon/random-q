/** The spaced-repetition ladder: 1 day, 2 days, 1 week, 2 weeks, 1 month, then mastered. */
export const REVIEW_INTERVALS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 1, label: '1 day' },
  { days: 2, label: '2 days' },
  { days: 7, label: '1 week' },
  { days: 14, label: '2 weeks' },
  { days: 30, label: '1 month' },
];

/** A choice is either an index into REVIEW_INTERVALS, or this sentinel for "mastered". */
export const MASTERED_CHOICE = REVIEW_INTERVALS.length;

const DAY_MS = 24 * 60 * 60 * 1000;

export function choiceLabel(choice: number): string {
  return choice >= MASTERED_CHOICE ? 'mastered' : REVIEW_INTERVALS[choice].label;
}

/** The next rung up the ladder from `intervalIndex` (-1 = never reviewed), capped at mastered. */
export function suggestedChoice(intervalIndex: number): number {
  return Math.min(intervalIndex + 1, MASTERED_CHOICE);
}

export function choiceToReviewFields(choice: number): {
  status: 'reviewing' | 'mastered';
  intervalIndex: number;
  nextReviewAt: number | null;
} {
  if (choice >= MASTERED_CHOICE) {
    return { status: 'mastered', intervalIndex: MASTERED_CHOICE, nextReviewAt: null };
  }
  return {
    status: 'reviewing',
    intervalIndex: choice,
    nextReviewAt: Date.now() + REVIEW_INTERVALS[choice].days * DAY_MS,
  };
}

/** Short relative label for a due date, e.g. "due today", "due in 3d", "overdue 2d". */
export function dueLabel(nextReviewAt: number | null): string {
  if (nextReviewAt === null) return '';
  const diffDays = Math.round((nextReviewAt - Date.now()) / DAY_MS);
  if (diffDays <= 0) return diffDays === 0 ? 'due today' : `overdue ${Math.abs(diffDays)}d`;
  return `due in ${diffDays}d`;
}

/** Base pick weight of a new (never reviewed) question. */
export const NEW_WEIGHT = 1;
/** Base pick weight of a review that is due today; overdue reviews grow from here. */
export const DUE_WEIGHT = 5;
/** Upper bound so a long-forgotten review can't crowd out everything else. */
export const MAX_WEIGHT = 15;

/**
 * Pick weight for a question in the draw pool: due reviews outweigh new questions,
 * and each day overdue adds one more, up to MAX_WEIGHT.
 */
export function pickWeight(
  q: { status: string; nextReviewAt: number | null },
  now = Date.now(),
): number {
  if (q.status !== 'reviewing' || q.nextReviewAt === null) return NEW_WEIGHT;
  const daysOverdue = Math.max(0, Math.floor((now - q.nextReviewAt) / DAY_MS));
  return Math.min(DUE_WEIGHT + daysOverdue, MAX_WEIGHT);
}

/** Weighted random choice; `rand` returns a value in [0, 1). */
export function weightedPick<T>(items: readonly T[], weightOf: (item: T) => number, rand = Math.random): T {
  const weights = items.map(weightOf);
  let r = rand() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}
