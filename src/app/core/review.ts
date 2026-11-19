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
