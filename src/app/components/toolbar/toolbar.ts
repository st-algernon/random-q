import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { QuestionStore } from '../../core/question-store.service';
import { DialogState } from '../../core/dialog-state.service';
import { AddQuestionDialog } from '../add-question-dialog/add-question-dialog';

@Component({
  selector: 'app-toolbar',
  imports: [AddQuestionDialog],
  templateUrl: './toolbar.html',
  styleUrl: './toolbar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Toolbar {
  protected readonly store = inject(QuestionStore);
  protected readonly dialogState = inject(DialogState);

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
