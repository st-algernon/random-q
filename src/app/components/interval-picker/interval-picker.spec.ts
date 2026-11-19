import { TestBed } from '@angular/core/testing';
import { IntervalPicker } from './interval-picker';

describe('IntervalPicker', () => {
  function render(intervalIndex = -1) {
    const fixture = TestBed.createComponent(IntervalPicker);
    fixture.componentRef.setInput('intervalIndex', intervalIndex);
    fixture.detectChanges();
    return fixture;
  }

  it('emits the exact choice for each dropdown option clicked, by label', () => {
    const fixture = render(-1);
    const el: HTMLElement = fixture.nativeElement;

    const emitted: number[] = [];
    fixture.componentInstance.choose.subscribe((v: number) => emitted.push(v));

    const expectations = [
      ['1 day', 0],
      ['2 days', 1],
      ['1 week', 2],
      ['2 weeks', 3],
      ['1 month', 4],
      ['mastered', 5],
    ] as const;

    for (const [label, expectedChoice] of expectations) {
      // Reopen the menu for each click (it closes after a selection).
      const arrow = el.querySelector<HTMLButtonElement>('.split__arrow')!;
      arrow.click();
      fixture.detectChanges();

      const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.split__option'));
      const match = buttons.find((b) => b.textContent?.trim() === label);
      expect(match, `button for "${label}" should exist`).toBeTruthy();
      match!.click();
      fixture.detectChanges();
    }

    expect(emitted).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('main button applies the suggested choice matching its own label', () => {
    const fixture = render(2); // last reviewed at "1 week" (index 2)
    const el: HTMLElement = fixture.nativeElement;

    const emitted: number[] = [];
    fixture.componentInstance.choose.subscribe((v: number) => emitted.push(v));

    const main = el.querySelector<HTMLButtonElement>('.split__main')!;
    expect(main.textContent?.trim()).toBe('✓ 2 weeks');
    main.click();

    expect(emitted).toEqual([3]);
  });
});
