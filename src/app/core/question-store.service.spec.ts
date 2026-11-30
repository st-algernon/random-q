import { TestBed } from '@angular/core/testing';
import { QuestionStore } from './question-store.service';
import { mockQuestions } from './testing/question.mock';
import { MASTERED_CHOICE } from './review';

describe('QuestionStore', () => {
  let store: QuestionStore;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    store = TestBed.inject(QuestionStore);
    store.importFromRaw(mockQuestions);
  });

  it('loads the imported mock questions, all starting as new', () => {
    expect(store.totalCount()).toBe(mockQuestions.length);
    expect(store.newQuestions().length).toBe(mockQuestions.length);
    expect(store.availableTags()).toContain('angular');
    expect(store.availableTags()).toContain('typescript');
  });

  it('reviewQuestion schedules the next review and excludes it from the pool until due', () => {
    const [first] = mockQuestions;

    store.reviewQuestion(first.id, 0); // "1 day"

    const updated = store.allQuestionsList().find((q) => q.id === first.id);
    expect(updated?.status).toBe('reviewing');
    expect(updated?.intervalIndex).toBe(0);
    expect(updated?.nextReviewAt).toBeGreaterThan(Date.now());
    expect(store.filteredPool().some((q) => q.id === first.id)).toBe(false);
    expect(store.reviewingQuestions().some((q) => q.id === first.id)).toBe(true);
  });

  it('draws only due reviews while any are left, then falls back to new questions', () => {
    store.importFromRaw([
      { id: 'due-1', text: 'Due review', tags: [], status: 'reviewing', intervalIndex: 0, nextReviewAt: Date.now() - 1000 },
    ]);

    expect(store.filteredPool().map((q) => q.id)).toEqual(['due-1']);
    for (let i = 0; i < 20; i++) {
      store.pickRandom();
      expect(store.currentQuestionId()).toBe('due-1');
    }

    store.reviewQuestion('due-1', 1);
    expect(store.filteredPool().length).toBe(mockQuestions.length);
    expect(store.filteredPool().every((q) => q.status === 'new')).toBe(true);
  });

  it('reviewing past the last rung marks the question mastered', () => {
    const [first] = mockQuestions;

    for (let i = 0; i < 5; i++) {
      store.reviewQuestion(first.id, i);
    }
    store.reviewQuestion(first.id, MASTERED_CHOICE);

    const updated = store.allQuestionsList().find((q) => q.id === first.id);
    expect(updated?.status).toBe('mastered');
    expect(updated?.nextReviewAt).toBeNull();
    expect(store.masteredQuestions().some((q) => q.id === first.id)).toBe(true);
    expect(store.filteredPool().some((q) => q.id === first.id)).toBe(false);
  });

  it('markMastered jumps straight to mastered regardless of ladder position', () => {
    const [first] = mockQuestions;
    store.markMastered(first.id);

    const updated = store.allQuestionsList().find((q) => q.id === first.id);
    expect(updated?.status).toBe('mastered');
  });

  it('resetToNew clears review progress back to a never-seen question', () => {
    const [first] = mockQuestions;
    store.reviewQuestion(first.id, 2);

    store.resetToNew(first.id);

    const updated = store.allQuestionsList().find((q) => q.id === first.id);
    expect(updated?.status).toBe('new');
    expect(updated?.intervalIndex).toBe(-1);
    expect(updated?.nextReviewAt).toBeNull();
    expect(store.newQuestions().some((q) => q.id === first.id)).toBe(true);
  });

  it('deleteQuestion removes the question entirely', () => {
    const [first] = mockQuestions;
    store.reviewQuestion(first.id, 0);

    store.deleteQuestion(first.id);

    expect(store.totalCount()).toBe(mockQuestions.length - 1);
    expect(store.allQuestionsList().some((q) => q.id === first.id)).toBe(false);
  });

  it('importFromRaw merges new questions instead of replacing the pool', () => {
    const before = store.totalCount();

    store.importFromRaw([{ text: 'Нове тестове питання', tags: ['test'] }]);

    expect(store.totalCount()).toBe(before + 1);
  });

  it('importFromRaw rejects an empty array', () => {
    const result = store.importFromRaw([]);
    expect(result.ok).toBe(false);
  });

  it('importFromRaw rejects entries without text', () => {
    const result = store.importFromRaw([{ text: '' }]);
    expect(result.ok).toBe(false);
  });

  it('addQuestion normalizes tags to lowercase and trims them', () => {
    store.addQuestion({ text: 'Питання з тегами', tags: [' Angular ', 'RxJS'] });

    const added = store.allQuestionsList().find((q) => q.text === 'Питання з тегами');
    expect(added?.tags).toEqual(['angular', 'rxjs']);
    expect(added?.status).toBe('new');
  });

  it('updateQuestion edits the text and tags while keeping the same id and review state', () => {
    const [first] = mockQuestions;
    store.reviewQuestion(first.id, 1);

    const result = store.updateQuestion(first.id, {
      text: 'Updated text',
      tags: ['updated'],
    });

    expect(result.ok).toBe(true);
    const updated = store.allQuestionsList().find((q) => q.id === first.id);
    expect(updated?.text).toBe('Updated text');
    expect(updated?.tags).toEqual(['updated']);
    expect(updated?.status).toBe('reviewing');
    expect(updated?.intervalIndex).toBe(1);
    expect(store.totalCount()).toBe(mockQuestions.length);
  });

  it('updateQuestion rejects an empty text', () => {
    const [first] = mockQuestions;
    const result = store.updateQuestion(first.id, { text: '' });
    expect(result.ok).toBe(false);
  });
});
