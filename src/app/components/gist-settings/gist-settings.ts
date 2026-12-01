import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GistStorage } from '../../core/gist-storage.service';
import { QuestionStore } from '../../core/question-store.service';

@Component({
  selector: 'app-gist-settings',
  imports: [FormsModule],
  templateUrl: './gist-settings.html',
  styleUrl: './gist-settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GistSettings {
  protected readonly gist = inject(GistStorage);
  private readonly store = inject(QuestionStore);

  protected readonly open = signal(false);
  protected readonly tokenInput = signal('');
  protected readonly gistIdInput = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  openDialog(): void {
    this.open.set(true);
    this.tokenInput.set('');
    this.gistIdInput.set('');
    this.error.set(null);
  }

  closeDialog(): void {
    this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.open()) this.closeDialog();
  }

  protected async connect(): Promise<void> {
    const token = this.tokenInput().trim();
    const gistId = this.gistIdInput().trim();
    if (!token) {
      this.error.set('Paste a GitHub token first.');
      return;
    }

    this.busy.set(true);
    this.error.set(null);

    if (gistId) {
      const result = await this.gist.connectExisting(token, gistId);
      this.busy.set(false);
      if (!result.ok) {
        this.error.set(result.error ?? 'Could not connect.');
        return;
      }
      // An existing gist without our file yet gets seeded with the local data.
      if (result.data) this.store.adoptGistPayload(result.data);
      else this.store.syncNow();
    } else {
      const result = await this.gist.connectNew(token, this.store.snapshotForGist());
      this.busy.set(false);
      if (!result.ok) {
        this.error.set(result.error ?? 'Could not connect.');
        return;
      }
    }
    this.closeDialog();
  }

  protected syncNow(): void {
    this.store.syncNow();
  }

  protected disconnect(): void {
    if (confirm('Disconnect from this gist? Your data stays on GitHub — only the local link is forgotten.')) {
      this.gist.disconnect();
    }
  }
}
