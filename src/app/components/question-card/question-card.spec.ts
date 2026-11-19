import { TestBed } from '@angular/core/testing';
import { QuestionCard } from './question-card';
import { QuestionStore } from '../../core/question-store.service';

describe('QuestionCard', () => {
  it('choosing an interval schedules the review and moves straight to the next question', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [QuestionCard] });
    const store = TestBed.inject(QuestionStore);
    store.importFromRaw([
      { id: 'q1', text: 'First question', tags: [] },
      { id: 'q2', text: 'Second question', tags: [] },
    ]);
    store.loading.set(false);
    store.currentQuestionId.set('q1');

    const fixture = TestBed.createComponent(QuestionCard);
    fixture.detectChanges();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;

    el.querySelector<HTMLButtonElement>('.split__main')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const q1 = store.allQuestionsList().find((q) => q.id === 'q1')!;
    expect(q1.intervalIndex).toBe(0);
    expect(store.currentQuestionId()).toBe('q2');
    expect(el.textContent).toContain('Second question');
    expect(el.textContent).not.toContain('next question');
  });
});
