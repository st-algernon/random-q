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

export function choiceToReviewFields(choice: number, now = Date.now()): {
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
    // "1 day" means the start of the next review day, never "a few minutes later after midnight".
    nextReviewAt: addReviewDays(reviewDayStart(now), REVIEW_INTERVALS[choice].days),
  };
}

/** A new review day starts at this local hour, so late-night sessions still count as the same day. */
export const DAY_ROLLOVER_HOUR = 4;

/** Start (04:00 local) of the review day containing `ts`; anything before 04:00 belongs to the previous day. */
export function reviewDayStart(ts: number): number {
  const d = new Date(ts);
  if (d.getHours() < DAY_ROLLOVER_HOUR) d.setDate(d.getDate() - 1);
  d.setHours(DAY_ROLLOVER_HOUR, 0, 0, 0);
  return d.getTime();
}

/** 04:00 local, `days` calendar days later (DST-safe, unlike adding days * 24h). */
function addReviewDays(ts: number, days: number): number {
  const d = new Date(ts);
  d.setDate(d.getDate() + days);
  d.setHours(DAY_ROLLOVER_HOUR, 0, 0, 0);
  return d.getTime();
}

/** Whole review days from `now`'s day to `ts`'s day (negative = in the past). */
export function calendarDaysUntil(ts: number, now = Date.now()): number {
  // Rounding absorbs the ±1h a DST transition adds to the gap.
  return Math.round((reviewDayStart(ts) - reviewDayStart(now)) / DAY_MS);
}

/** A review is due for the whole review day it's scheduled on (also covers older exact-time data). */
export function isDue(nextReviewAt: number | null, now = Date.now()): boolean {
  return calendarDaysUntil(nextReviewAt ?? 0, now) <= 0;
}

/** Short relative label for a due date, e.g. "due today", "due in 3d", "overdue 2d". */
export function dueLabel(nextReviewAt: number | null, now = Date.now()): string {
  if (nextReviewAt === null) return '';
  const diffDays = calendarDaysUntil(nextReviewAt, now);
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
  const daysOverdue = Math.max(0, -calendarDaysUntil(q.nextReviewAt, now));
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
