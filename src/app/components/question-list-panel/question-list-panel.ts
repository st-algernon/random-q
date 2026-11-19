import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { QuestionStore } from '../../core/question-store.service';
import { DialogState } from '../../core/dialog-state.service';
import { Question } from '../../core/question.model';
import { dueLabel } from '../../core/review';

type Tab = 'new' | 'reviewing' | 'mastered';

@Component({
  selector: 'app-question-list-panel',
  templateUrl: './question-list-panel.html',
  styleUrl: './question-list-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionListPanel {
  protected readonly store = inject(QuestionStore);
  protected readonly dialogState = inject(DialogState);
  protected readonly activeTab = signal<Tab>('new');
  protected readonly dueLabel = dueLabel;
  protected readonly selectedTag = signal('');
  protected readonly selectedIds = signal<Set<string>>(new Set());

  protected readonly filteredNew = computed(() => this.byTag(this.store.newQuestions()));
  protected readonly filteredReviewing = computed(() =>
    this.byTag(this.store.reviewingQuestions()),
  );
  protected readonly filteredMastered = computed(() =>
    this.byTag(this.store.masteredQuestions()),
  );

  protected readonly currentList = computed<Question[]>(() => {
    switch (this.activeTab()) {
      case 'new':
        return this.filteredNew();
      case 'reviewing':
        return this.filteredReviewing();
      case 'mastered':
        return this.filteredMastered();
    }
  });

  protected readonly allSelected = computed(() => {
    const list = this.currentList();
    return list.length > 0 && list.every((q) => this.selectedIds().has(q.id));
  });

  protected setTab(tab: Tab): void {
    this.activeTab.set(tab);
    this.selectedIds.set(new Set());
  }

  protected onTagChange(event: Event): void {
    this.selectedTag.set((event.target as HTMLSelectElement).value);
    this.selectedIds.set(new Set());
  }

  protected toggleSelect(id: string): void {
    const next = new Set(this.selectedIds());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selectedIds.set(next);
  }

  protected toggleSelectAll(): void {
    if (this.allSelected()) {
      this.selectedIds.set(new Set());
    } else {
      this.selectedIds.set(new Set(this.currentList().map((q) => q.id)));
    }
  }

  protected editSelected(): void {
    const ids = [...this.selectedIds()];
    if (ids.length !== 1) return;
    const [id] = ids;
    const question = this.currentList().find((q) => q.id === id);
    if (!question) return;
    this.dialogState.openForEdit(question, () => {
      this.selectedIds.update((set) => {
        if (!set.has(id)) return set;
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    });
  }

  protected deleteSelected(): void {
    const ids = [...this.selectedIds()];
    if (ids.length === 0) return;
    if (confirm(`Delete ${ids.length} question(s)? This can't be undone.`)) {
      for (const id of ids) this.store.deleteQuestion(id);
      this.selectedIds.set(new Set());
    }
  }

  protected masterSelected(): void {
    const ids = [...this.selectedIds()];
    if (ids.length === 0) return;
    if (confirm(`Mark ${ids.length} question(s) as mastered?`)) {
      for (const id of ids) this.store.markMastered(id);
      this.selectedIds.set(new Set());
    }
  }

  protected resetSelectedToNew(): void {
    const ids = [...this.selectedIds()];
    if (ids.length === 0) return;
    for (const id of ids) this.store.resetToNew(id);
    this.selectedIds.set(new Set());
  }

  private byTag(list: Question[]): Question[] {
    const tag = this.selectedTag();
    if (!tag) return list;
    return list.filter((q) => q.tags.includes(tag));
  }
}
