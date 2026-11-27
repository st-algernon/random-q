import { Component, inject } from '@angular/core';
import { TagFilter } from './components/tag-filter/tag-filter';
import { QuestionCard } from './components/question-card/question-card';
import { QuestionListPanel } from './components/question-list-panel/question-list-panel';
import { Toolbar } from './components/toolbar/toolbar';
import { GistSettings } from './components/gist-settings/gist-settings';
import { GistStorage } from './core/gist-storage.service';
import { QuestionStore } from './core/question-store.service';

@Component({
  selector: 'app-root',
  imports: [TagFilter, QuestionCard, QuestionListPanel, Toolbar, GistSettings],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly gist = inject(GistStorage);
  protected readonly store = inject(QuestionStore);

  /** Downloads all questions (with review progress) as JSON that "+ add → import" accepts back. */
  protected exportData(): void {
    const json = JSON.stringify(this.store.allQuestionsList(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `randomq-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
