import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MASTERED_CHOICE, REVIEW_INTERVALS, choiceLabel, suggestedChoice } from '../../core/review';

/**
 * Split button: clicking the main (left) segment applies the system-suggested review interval;
 * the arrow (right) segment opens a menu to override it with any other interval, or "mastered".
 */
@Component({
  selector: 'app-interval-picker',
  templateUrl: './interval-picker.html',
  styleUrl: './interval-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IntervalPicker {
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly intervalIndex = input(-1);
  readonly choose = output<number>();

  protected readonly menuOpen = signal(false);
  protected readonly suggested = computed(() => suggestedChoice(this.intervalIndex()));
  protected readonly allChoices = [...REVIEW_INTERVALS.map((_, i) => i), MASTERED_CHOICE];

  protected readonly label = choiceLabel;

  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (this.menuOpen() && !this.host.nativeElement.contains(event.target as Node)) {
      this.menuOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    this.menuOpen.set(false);
  }

  protected toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }

  protected select(choice: number): void {
    this.menuOpen.set(false);
    this.choose.emit(choice);
  }
}
