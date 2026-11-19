import { Component, inject } from '@angular/core';
import { TagFilter } from './components/tag-filter/tag-filter';
import { QuestionCard } from './components/question-card/question-card';
import { QuestionListPanel } from './components/question-list-panel/question-list-panel';
import { Toolbar } from './components/toolbar/toolbar';
import { GistSettings } from './components/gist-settings/gist-settings';
import { GistStorage } from './core/gist-storage.service';

@Component({
  selector: 'app-root',
  imports: [TagFilter, QuestionCard, QuestionListPanel, Toolbar, GistSettings],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly gist = inject(GistStorage);
}
