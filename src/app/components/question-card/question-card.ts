import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { QuestionStore } from '../../core/question-store.service';
import { Stopwatch, formatElapsed } from '../stopwatch/stopwatch';
import { IntervalPicker } from '../interval-picker/interval-picker';
import { dueLabel } from '../../core/review';

@Component({
  selector: 'app-question-card',
  imports: [Stopwatch, IntervalPicker],
  templateUrl: './question-card.html',
  styleUrl: './question-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionCard {
  protected readonly store = inject(QuestionStore);

  /** Per-segment durations (index 0 = main question, index i = follow-up i-1), frozen at each transition. */
  private readonly segmentDurationsMs = signal<number[]>([]);
  private lastBoundaryMs = 0;

  constructor() {
    // Track only the id: reviewing replaces the question object, which must not reset the card.
    effect(() => {
      this.store.currentQuestionId();
      this.segmentDurationsMs.set([]);
      this.lastBoundaryMs = 0;
    });
  }

  protected revealedFollowUps(): string[] {
    const q = this.store.currentQuestion();
    if (!q?.followUps) return [];
    return q.followUps.slice(0, this.store.revealedFollowUpCount());
  }

  protected nextReviewLabel(): string | null {
    const next = this.store.nextUpcomingReviewAt();
    return next === null ? null : `next review ${dueLabel(next, this.store.now())}`;
  }

  protected hasMoreFollowUps(): boolean {
    const q = this.store.currentQuestion();
    const total = q?.followUps?.length ?? 0;
    return this.store.revealedFollowUpCount() < total;
  }

  /** Frozen duration for segment `index` (0 = main question, i = follow-up i-1), or null if not finished yet. */
  protected segmentLabel(index: number): string | null {
    const list = this.segmentDurationsMs();
    return index < list.length ? formatElapsed(list[index]) : null;
  }

  protected advanceFollowUp(totalElapsedMs: number): void {
    this.recordSegment(totalElapsedMs);
    this.store.revealNextFollowUp();
  }

  /** Timer reset = start the question over: hide all follow-ups and forget segment times. */
  protected restartQuestion(): void {
    this.store.revealedFollowUpCount.set(0);
    this.segmentDurationsMs.set([]);
    this.lastBoundaryMs = 0;
  }

  protected onIntervalChosen(choice: number): void {
    const id = this.store.currentQuestionId();
    if (id) this.store.reviewQuestion(id, choice);
    this.store.advanceToNextQuestion();
  }

  private recordSegment(totalElapsedMs: number): void {
    const duration = Math.max(0, totalElapsedMs - this.lastBoundaryMs);
    this.lastBoundaryMs = totalElapsedMs;
    this.segmentDurationsMs.update((list) => [...list, duration]);
  }
}
