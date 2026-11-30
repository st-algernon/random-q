import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Question, RawQuestion } from './question.model';
import { GistPayload, GistStorage } from './gist-storage.service';
import { MASTERED_CHOICE, choiceToReviewFields, pickWeight, weightedPick } from './review';

const CUSTOM_QUESTIONS_KEY = 'randomq.customQuestions';

function readLocalStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable (private mode, quota) — silently ignore
  }
}

function normalize(raw: RawQuestion[], idPrefix = 'q'): Question[] {
  return raw.map((q, index) => ({
    id: q.id?.trim() || `${idPrefix}-${index}-${q.text.slice(0, 24)}`,
    text: q.text,
    tags: (q.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean),
    followUps: (q.followUps ?? []).filter((f) => f.trim().length > 0),
    status: q.status ?? 'new',
    intervalIndex: q.intervalIndex ?? -1,
    nextReviewAt: q.nextReviewAt ?? null,
  }));
}

function uniqueId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

@Injectable({ providedIn: 'root' })
export class QuestionStore {
  readonly gist = inject(GistStorage);
  private syncTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly allQuestions = signal<Question[]>([]);
  readonly selectedTags = signal<Set<string>>(new Set());
  readonly currentQuestionId = signal<string | null>(null);
  readonly revealedFollowUpCount = signal(0);
  readonly loadError = signal<string | null>(null);
  readonly loading = signal(true);

  readonly availableTags = computed(() => {
    const tags = new Set<string>();
    for (const q of this.allQuestions()) {
      for (const t of q.tags) tags.add(t);
    }
    return [...tags].sort();
  });

  readonly newQuestions = computed(() => this.allQuestions().filter((q) => q.status === 'new'));

  readonly reviewingQuestions = computed(() =>
    this.allQuestions()
      .filter((q) => q.status === 'reviewing')
      .sort((a, b) => (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0)),
  );

  readonly masteredQuestions = computed(() =>
    this.allQuestions()
      .filter((q) => q.status === 'mastered')
      .reverse(),
  );

  /** New questions plus reviewing ones whose scheduled date has arrived — the practice pool. */
  readonly dueQuestions = computed(() => {
    const now = Date.now();
    return this.allQuestions().filter(
      (q) => q.status === 'new' || (q.status === 'reviewing' && (q.nextReviewAt ?? 0) <= now),
    );
  });

  readonly filteredPool = computed(() => {
    const selected = this.selectedTags();
    const matching = this.dueQuestions().filter(
      (q) => selected.size === 0 || q.tags.some((t) => selected.has(t)),
    );
    // Due reviews come first: new questions are only drawn once every due review is done.
    const dueReviews = matching.filter((q) => q.status === 'reviewing');
    return dueReviews.length > 0 ? dueReviews : matching;
  });

  /** Soonest nextReviewAt among reviewing questions that aren't due yet, or null if none. */
  readonly nextUpcomingReviewAt = computed(() => {
    const now = Date.now();
    const upcoming = this.reviewingQuestions()
      .map((q) => q.nextReviewAt)
      .filter((t): t is number => t !== null && t > now);
    return upcoming.length > 0 ? Math.min(...upcoming) : null;
  });

  readonly currentQuestion = computed<Question | null>(() => {
    const id = this.currentQuestionId();
    if (!id) return null;
    return this.allQuestions().find((q) => q.id === id) ?? null;
  });

  readonly allQuestionsList = computed(() => this.allQuestions());
  readonly totalCount = computed(() => this.allQuestions().length);
  readonly reviewingCount = computed(() => this.reviewingQuestions().length);
  readonly masteredCount = computed(() => this.masteredQuestions().length);
  /** Questions that have been reviewed at least once (reviewing or mastered). */
  readonly practicedCount = computed(() => this.totalCount() - this.newQuestions().length);

  constructor() {
    // Push to the gist whenever data changes (never fires until the initial load settles).
    // Coalesced onto the next tick (not a real debounce) so a burst of synchronous writes —
    // e.g. a bulk action looping over several ids — collapses into a single save, while a
    // single action (review, delete, ...) still syncs essentially immediately.
    effect(() => {
      const snapshot: GistPayload = { questions: this.allQuestions() };
      if (this.loading() || !this.gist.connected()) return;
      untracked(() => this.scheduleSync(snapshot));
    });

    // Best-effort flush if the tab is closed/hidden before the scheduled sync above fires.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.flushPendingSync();
      });
      window.addEventListener('pagehide', () => this.flushPendingSync());
    }

    this.initialize();
  }

  private scheduleSync(payload: GistPayload): void {
    if (this.syncTimer !== null) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      this.gist.save(payload);
    }, 0);
  }

  private flushPendingSync(): void {
    if (this.syncTimer === null) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = null;
    if (!this.gist.connected()) return;
    this.gist.save({ questions: this.allQuestions() });
  }

  /** Force an immediate sync, bypassing the debounce (e.g. for a manual "sync now"). */
  syncNow(): void {
    if (this.syncTimer !== null) clearTimeout(this.syncTimer);
    this.gist.save({ questions: this.allQuestions() });
  }

  private async initialize(): Promise<void> {
    if (this.gist.connected()) {
      const data = await this.gist.load();
      if (data) {
        this.applyGistPayload(data);
        this.loading.set(false);
        return;
      }
      // Gist fetch failed (offline, revoked token, etc.) — fall back to the local cache below.
    }

    const custom = readLocalStorage<RawQuestion[]>(CUSTOM_QUESTIONS_KEY);
    if (custom !== null) {
      this.allQuestions.set(normalize(custom));
      this.loading.set(false);
    } else {
      this.loadDefaultQuestions();
    }
  }

  private applyGistPayload(data: GistPayload): void {
    this.allQuestions.set(normalize(data.questions as RawQuestion[]));
  }

  /** Current state as a plain payload, for seeding a new gist. */
  snapshotForGist(): GistPayload {
    return { questions: this.allQuestions() };
  }

  /** Replaces local state with data pulled from an existing gist on connect. */
  adoptGistPayload(data: GistPayload): void {
    this.applyGistPayload(data);
    this.persistAsCustom(this.allQuestions());
  }

  private async loadDefaultQuestions(): Promise<void> {
    try {
      const res = await fetch('questions.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as RawQuestion[];
      this.allQuestions.set(normalize(raw));
    } catch (err) {
      this.loadError.set(
        'Could not load questions.json. Import your own file instead.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  /** Merges imported questions into the existing pool (does not replace it). */
  importFromRaw(raw: RawQuestion[]): { ok: boolean; error?: string; added?: number } {
    if (!Array.isArray(raw) || raw.length === 0) {
      return { ok: false, error: 'Expected a non-empty array of questions.' };
    }
    if (raw.some((q) => typeof q?.text !== 'string' || !q.text.trim())) {
      return { ok: false, error: 'Every question must have a "text" field.' };
    }
    const incoming = normalize(raw, `import-${Date.now()}`);
    const existingIds = new Set(this.allQuestions().map((q) => q.id));
    const withUniqueIds = incoming.map((q) => {
      const id = uniqueId(q.id, existingIds);
      existingIds.add(id);
      return { ...q, id };
    });
    const merged = [...this.allQuestions(), ...withUniqueIds];
    this.allQuestions.set(merged);
    this.loadError.set(null);
    this.persistAsCustom(merged);
    return { ok: true, added: withUniqueIds.length };
  }

  addQuestion(raw: RawQuestion): { ok: boolean; error?: string } {
    if (!raw.text || !raw.text.trim()) {
      return { ok: false, error: 'Question text is required.' };
    }
    const [normalized] = normalize([raw], `manual-${Date.now()}`);
    const existingIds = new Set(this.allQuestions().map((q) => q.id));
    const question: Question = { ...normalized, id: uniqueId(normalized.id, existingIds) };
    const merged = [...this.allQuestions(), question];
    this.allQuestions.set(merged);
    this.persistAsCustom(merged);
    return { ok: true };
  }

  updateQuestion(id: string, raw: RawQuestion): { ok: boolean; error?: string } {
    if (!raw.text || !raw.text.trim()) {
      return { ok: false, error: 'Question text is required.' };
    }
    const existing = this.allQuestions().find((q) => q.id === id);
    const [normalized] = normalize([
      { ...raw, id, status: existing?.status, intervalIndex: existing?.intervalIndex, nextReviewAt: existing?.nextReviewAt },
    ]);
    const merged = this.allQuestions().map((q) => (q.id === id ? normalized : q));
    this.allQuestions.set(merged);
    this.persistAsCustom(merged);
    return { ok: true };
  }

  private persistAsCustom(list: Question[]): void {
    writeLocalStorage(CUSTOM_QUESTIONS_KEY, list);
  }

  toggleTag(tag: string): void {
    const next = new Set(this.selectedTags());
    if (next.has(tag)) next.delete(tag);
    else next.add(tag);
    this.selectedTags.set(next);
  }

  clearTagFilter(): void {
    this.selectedTags.set(new Set());
  }

  pickRandom(): void {
    const pool = this.filteredPool();
    if (pool.length === 0) {
      this.currentQuestionId.set(null);
      return;
    }
    // Due reviews are drawn more often than new questions (see pickWeight).
    const now = Date.now();
    this.currentQuestionId.set(weightedPick(pool, (q) => pickWeight(q, now)).id);
    this.revealedFollowUpCount.set(0);
  }

  revealNextFollowUp(): void {
    const q = this.currentQuestion();
    if (!q) return;
    const max = q.followUps?.length ?? 0;
    this.revealedFollowUpCount.update((n) => Math.min(n + 1, max));
  }

  /** Schedules the next review per `choice` (an index into REVIEW_INTERVALS, or MASTERED_CHOICE). */
  reviewQuestion(id: string, choice: number): void {
    const fields = choiceToReviewFields(choice);
    const merged = this.allQuestions().map((q) => (q.id === id ? { ...q, ...fields } : q));
    this.allQuestions.set(merged);
    this.persistAsCustom(merged);
  }

  /** Jumps straight to mastered, regardless of ladder position. */
  markMastered(id: string): void {
    this.reviewQuestion(id, MASTERED_CHOICE);
  }

  /** Clears all review progress — back to a never-seen question. */
  resetToNew(id: string): void {
    const merged = this.allQuestions().map((q) =>
      q.id === id ? { ...q, status: 'new' as const, intervalIndex: -1, nextReviewAt: null } : q,
    );
    this.allQuestions.set(merged);
    this.persistAsCustom(merged);
  }

  advanceToNextQuestion(): void {
    this.currentQuestionId.set(null);
    this.revealedFollowUpCount.set(0);
    this.pickRandom();
  }

  deleteQuestion(id: string): void {
    const remaining = this.allQuestions().filter((q) => q.id !== id);
    this.allQuestions.set(remaining);
    if (this.currentQuestionId() === id) {
      this.currentQuestionId.set(null);
      this.revealedFollowUpCount.set(0);
    }
    this.persistAsCustom(remaining);
  }
}
