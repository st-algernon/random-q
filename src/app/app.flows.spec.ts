/**
 * End-to-end-style flows: the whole <app-root> is rendered and driven only through the DOM,
 * the way a person uses it (draw, reveal follow-ups, rate, switch tabs, add/edit/delete,
 * export/import, come back the next day, sync to a gist). Data persists through localStorage
 * exactly as in the browser, so "reload" = a fresh TestBed reading the same storage.
 */
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { App } from './app';
import { QuestionStore } from './core/question-store.service';
import { RawQuestion } from './core/question.model';

const STORAGE_KEY = 'randomq.customQuestions';
const DAY = 24 * 60 * 60 * 1000;

type Fixture = ComponentFixture<App>;

function seed(questions: RawQuestion[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(questions));
}

function stored(): Array<RawQuestion & { id: string }> {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
}

async function open(): Promise<{ fixture: Fixture; el: HTMLElement; store: QuestionStore }> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ imports: [App] });
  const fixture = TestBed.createComponent(App);
  const store = TestBed.inject(QuestionStore);
  await vi.waitFor(() => expect(store.loading()).toBe(false));
  await settle(fixture);
  return { fixture, el: fixture.nativeElement, store };
}

async function settle(fixture: Fixture): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

function button(root: ParentNode, text: string): HTMLButtonElement {
  const match = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
    b.textContent?.replace(/\s+/g, ' ').trim().includes(text),
  );
  if (!match) throw new Error(`No button containing "${text}"`);
  return match;
}

function hasButton(root: ParentNode, text: string): boolean {
  try {
    button(root, text);
    return true;
  } catch {
    return false;
  }
}

async function click(fixture: Fixture, target: HTMLElement | string, root: ParentNode = fixture.nativeElement): Promise<void> {
  (typeof target === 'string' ? button(root, target) : target).click();
  await settle(fixture);
}

function cardQuestion(el: HTMLElement): string | null {
  return el.querySelector('.card__question')?.childNodes[0]?.textContent?.trim() ?? null;
}

async function openTab(fixture: Fixture, name: 'new' | 'reviewing' | 'mastered'): Promise<void> {
  await click(fixture, name, fixture.nativeElement.querySelector('.panel__tabs'));
}

function listedQuestions(el: HTMLElement): string[] {
  return Array.from(el.querySelectorAll('.panel__question')).map((n) => n.textContent!.trim());
}

function listRow(el: HTMLElement, text: string): HTMLElement {
  const row = Array.from(el.querySelectorAll<HTMLElement>('.panel__item')).find(
    (r) => r.querySelector('.panel__question')?.textContent?.trim() === text,
  );
  if (!row) throw new Error(`No list row "${text}"`);
  return row;
}

async function checkRow(fixture: Fixture, text: string): Promise<void> {
  const box = listRow(fixture.nativeElement, text).querySelector<HTMLInputElement>('.item-checkbox')!;
  box.click();
  await settle(fixture);
}

async function type(fixture: Fixture, field: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await settle(fixture);
}

/** Answers whatever is on the card: reveals every follow-up, then presses the picker's main button. */
async function answerCurrent(fixture: Fixture): Promise<string> {
  const el = fixture.nativeElement as HTMLElement;
  const text = cardQuestion(el)!;
  while (hasButton(el, 'next follow-up')) await click(fixture, 'next follow-up');
  await click(fixture, el.querySelector<HTMLButtonElement>('.split__main')!);
  return text;
}

/** Picks a specific interval from the picker's dropdown. */
async function answerWith(fixture: Fixture, label: string): Promise<void> {
  const el = fixture.nativeElement as HTMLElement;
  while (hasButton(el, 'next follow-up')) await click(fixture, 'next follow-up');
  await click(fixture, el.querySelector<HTMLButtonElement>('.split__arrow')!);
  const option = Array.from(el.querySelectorAll<HTMLButtonElement>('.split__option')).find(
    (b) => b.textContent?.trim() === label,
  )!;
  await click(fixture, option);
}

function setNow(date: Date): void {
  vi.setSystemTime(date);
}

describe('App — user flows', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    setNow(new Date(2026, 0, 10, 10, 0));
    // No network unless a test opts in: the bundled questions.json is "missing".
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('first launch with no data and no bundled file explains how to start', async () => {
    const { el } = await open();
    expect(el.textContent).toContain('Could not load questions.json');
    expect(el.querySelector('.card')).toBeNull();
  });

  it('first launch loads the bundled questions when there is no saved data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify([{ text: 'Bundled one', tags: ['web'] }]), { status: 200 })),
    );
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');
    expect(cardQuestion(el)).toBe('Bundled one');
  });

  it('a full practice round: follow-ups gate the rating, rating moves on and is remembered after reload', async () => {
    seed([
      { id: 'a', text: 'Explain change detection', tags: ['angular'], followUps: ['What is OnPush?', 'And zoneless?'] },
      { id: 'b', text: 'What is a closure', tags: ['js'] },
    ]);
    let { fixture, el } = await open();

    expect(el.textContent).toContain('0 / 2');
    await click(fixture, 'draw a question');
    // Make the run deterministic: start from the question with follow-ups.
    while (cardQuestion(el) !== 'Explain change detection') await click(fixture, 'another question');

    // The rating picker is hidden until every follow-up is revealed.
    expect(el.querySelector('.split')).toBeNull();
    await click(fixture, 'next follow-up');
    expect(el.textContent).toContain('What is OnPush?');
    expect(el.textContent).not.toContain('And zoneless?');
    expect(el.querySelector('.split')).toBeNull();
    await click(fixture, 'next follow-up');
    expect(el.textContent).toContain('And zoneless?');
    expect(el.querySelector('.split__main')!.textContent!.trim()).toBe('✓ 1 day');

    await click(fixture, el.querySelector<HTMLButtonElement>('.split__main')!);

    // Straight to the next question — no extra "next" step, follow-ups of the old one gone.
    expect(cardQuestion(el)).toBe('What is a closure');
    expect(el.textContent).not.toContain('What is OnPush?');
    expect(el.textContent).toContain('1 / 2');

    await openTab(fixture, 'reviewing');
    expect(listedQuestions(el)).toEqual(['Explain change detection']);
    expect(listRow(el, 'Explain change detection').textContent).toContain('due in 1d');

    // Reload: progress survives.
    ({ fixture, el } = await open());
    await openTab(fixture, 'reviewing');
    expect(listedQuestions(el)).toEqual(['Explain change detection']);
    expect(el.textContent).toContain('1 / 2');
  });

  it('resetting the timer starts the question over: follow-ups hidden, segment times gone', async () => {
    seed([{ id: 'a', text: 'Main question', tags: [], followUps: ['First follow-up', 'Second follow-up'] }]);
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');
    await click(fixture, 'next follow-up');
    await click(fixture, 'next follow-up');
    expect(el.textContent).toContain('Second follow-up');
    expect(el.querySelector('.segment-time')).not.toBeNull();
    expect(el.querySelector('.split')).not.toBeNull();

    await click(fixture, el.querySelector<HTMLButtonElement>('.stopwatch__btn[title="reset timer"]')!);

    expect(cardQuestion(el)).toBe('Main question');
    expect(el.textContent).not.toContain('First follow-up');
    expect(el.querySelector('.followups')).toBeNull();
    expect(el.querySelector('.segment-time')).toBeNull();
    expect(el.querySelector('.split')).toBeNull(); // must go through the follow-ups again
    expect(el.querySelector('.stopwatch__value')!.textContent!.trim()).toBe('00:00');

    await click(fixture, 'next follow-up');
    expect(el.textContent).toContain('First follow-up');
    expect(el.textContent).not.toContain('Second follow-up');
  });

  it('every dropdown option schedules exactly what it says', async () => {
    const cases: Array<[string, string]> = [
      ['1 day', 'due in 1d'],
      ['2 days', 'due in 2d'],
      ['1 week', 'due in 7d'],
      ['2 weeks', 'due in 14d'],
      ['1 month', 'due in 30d'],
    ];
    seed(cases.map(([label]) => ({ id: label, text: `Q ${label}`, tags: [] })));
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');

    const scheduled = new Map<string, string>();
    for (let i = 0; i < cases.length; i++) {
      const text = cardQuestion(el)!;
      const label = text.slice(2);
      await answerWith(fixture, label);
      scheduled.set(text, label);
    }

    await openTab(fixture, 'reviewing');
    for (const [label, due] of cases) {
      expect(listRow(el, `Q ${label}`).textContent, label).toContain(due);
    }
  });

  it('"mastered" from the dropdown sends the question to the Mastered tab and out of practice', async () => {
    seed([{ id: 'a', text: 'Only question', tags: [] }]);
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');
    await answerWith(fixture, 'mastered');

    expect(el.querySelector('.card')).toBeNull();
    expect(el.textContent).toContain('Nothing to review yet');
    await openTab(fixture, 'mastered');
    expect(listedQuestions(el)).toEqual(['Only question']);
  });

  it('"another question" never shows the same question again when there are others', async () => {
    seed([
      { id: 'a', text: 'One', tags: [] },
      { id: 'b', text: 'Two', tags: [] },
      { id: 'c', text: 'Three', tags: [] },
    ]);
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');
    for (let i = 0; i < 30; i++) {
      const before = cardQuestion(el);
      await click(fixture, 'another question');
      expect(cardQuestion(el)).not.toBe(before);
    }
  });

  it('after a full day of practice everything is caught up, and the next morning reviews come back first', async () => {
    seed([
      { id: 'a', text: 'Old 1', tags: [] },
      { id: 'b', text: 'Old 2', tags: [] },
    ]);
    let { fixture, el } = await open();
    await click(fixture, 'draw a question');
    await answerCurrent(fixture);
    await answerCurrent(fixture);
    expect(el.textContent).toContain('All caught up — next review due in 1d');

    // Late evening: user adds new material for tomorrow.
    setNow(new Date(2026, 0, 10, 23, 30));
    await click(fixture, '+ add');
    const dialog = el.querySelector('.dialog')!;
    await type(fixture, dialog.querySelector('textarea')!, 'Brand new');
    await click(fixture, 'add question', dialog);
    await click(fixture, '✕', el.querySelector('.dialog__header')!);

    // Just after midnight it's still "today" (day rolls over at 04:00): only the new one is drawable.
    setNow(new Date(2026, 0, 11, 0, 30));
    for (let i = 0; i < 10; i++) {
      await click(fixture, hasButton(el, 'another question') ? 'another question' : 'draw a question');
      expect(cardQuestion(el)).toBe('Brand new');
    }

    // Next morning, after a reload: due reviews first, the new one only after both are done.
    setNow(new Date(2026, 0, 11, 9, 0));
    ({ fixture, el } = await open());
    await click(fixture, 'draw a question');
    const firstTwo = [await answerCurrent(fixture), await answerCurrent(fixture)].sort();
    expect(firstTwo).toEqual(['Old 1', 'Old 2']);
    expect(cardQuestion(el)).toBe('Brand new');

    // The second rung is suggested for the reviewed questions.
    await openTab(fixture, 'reviewing');
    expect(listRow(el, 'Old 1').textContent).toContain('due in 2d');
  });

  it('a tab left open overnight updates its labels and pool when the user comes back', async () => {
    seed([{ id: 'a', text: 'Overnight', tags: [] }]);
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');
    await answerCurrent(fixture);
    await openTab(fixture, 'reviewing');
    expect(listRow(el, 'Overnight').textContent).toContain('due in 1d');
    expect(el.textContent).toContain('next review due in 1d');

    setNow(new Date(2026, 0, 11, 8, 0));
    document.dispatchEvent(new Event('visibilitychange')); // tab becomes visible again
    await settle(fixture);

    expect(listRow(el, 'Overnight').textContent).toContain('due today');
    await click(fixture, 'draw a question');
    expect(cardQuestion(el)).toBe('Overnight');
  });

  it('the tag filter limits practice to that tag, and a due review elsewhere does not block it', async () => {
    seed([
      { id: 'a', text: 'Angular new', tags: ['angular'] },
      { id: 'b', text: 'JS due', tags: ['js'], status: 'reviewing', intervalIndex: 0, nextReviewAt: Date.now() - DAY },
      { id: 'c', text: 'JS new', tags: ['js'] },
    ]);
    const { fixture, el } = await open();

    await click(fixture, 'angular', el.querySelector('.tag-filter')!);
    await click(fixture, 'draw a question');
    for (let i = 0; i < 5; i++) {
      expect(cardQuestion(el)).toBe('Angular new');
      await click(fixture, 'another question');
    }

    await click(fixture, 'clear filter', el.querySelector('.tag-filter')!);
    await click(fixture, 'js', el.querySelector('.tag-filter')!);
    await click(fixture, 'another question');
    expect(cardQuestion(el)).toBe('JS due');
    await answerCurrent(fixture);
    expect(cardQuestion(el)).toBe('JS new');
  });

  it('a tag with nothing due offers to clear the filter', async () => {
    seed([
      { id: 'a', text: 'Mastered one', tags: ['css'], status: 'mastered', intervalIndex: 5, nextReviewAt: null },
      { id: 'b', text: 'Other', tags: ['js'] },
    ]);
    const { fixture, el } = await open();
    await click(fixture, 'css', el.querySelector('.tag-filter')!);
    expect(el.textContent).toContain('No due questions for the selected tags');
    await click(fixture, 'clear tag filter');
    await click(fixture, 'draw a question');
    expect(cardQuestion(el)).toBe('Other');
  });

  it('adding a question through the dialog normalizes tags and makes it practicable', async () => {
    seed([]);
    const { fixture, el } = await open();
    expect(el.textContent).toContain('No questions yet');

    await click(fixture, '+ add');
    const dialog = el.querySelector('.dialog')!;
    await click(fixture, 'add question', dialog);
    expect(dialog.textContent).toContain('Question text is required');

    await type(fixture, dialog.querySelector('textarea')!, 'What is a Promise?');
    await type(fixture, dialog.querySelector<HTMLInputElement>('input[name="tags"]')!, ' JS ,  Async ,');
    await click(fixture, '+ follow-up', dialog);
    await type(fixture, dialog.querySelector<HTMLInputElement>('.followups__row input')!, 'And async/await?');
    await click(fixture, 'add question', dialog);
    expect(dialog.textContent).toContain('✓ added');
    await click(fixture, '✕', el.querySelector('.dialog__header')!);

    expect(stored()[0]).toMatchObject({ text: 'What is a Promise?', tags: ['js', 'async'], followUps: ['And async/await?'] });
    expect(Array.from(el.querySelectorAll('.tag-filter .tag')).map((t) => t.textContent!.trim())).toEqual(['async', 'js']);
    await click(fixture, 'draw a question');
    expect(cardQuestion(el)).toBe('What is a Promise?');
    expect(el.querySelector('.split')).toBeNull();
  });

  it('editing a question from the New tab updates it everywhere, keeps it in place and deselects it', async () => {
    seed([
      { id: 'a', text: 'Typo questoin', tags: ['x'] },
      { id: 'b', text: 'Other', tags: [] },
    ]);
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');
    while (cardQuestion(el) !== 'Typo questoin') await click(fixture, 'another question');

    expect(button(el, 'edit').disabled).toBe(true);
    await checkRow(fixture, 'Typo questoin');
    await click(fixture, 'edit');
    const dialog = el.querySelector('.dialog')!;
    expect(dialog.querySelector('textarea')!.value).toBe('Typo questoin');
    expect(hasButton(dialog, 'import json')).toBe(false);
    await type(fixture, dialog.querySelector('textarea')!, 'Fixed question');
    await click(fixture, 'save', dialog);

    expect(el.querySelector('.dialog')).toBeNull();
    expect(cardQuestion(el)).toBe('Fixed question');
    expect(listedQuestions(el)).toEqual(['Fixed question', 'Other']);
    expect(el.textContent).not.toContain('1 selected');
    expect(stored().find((q) => q.id === 'a')).toMatchObject({ text: 'Fixed question', status: 'new' });
  });

  it('deleting the question currently on the card removes it from the card too', async () => {
    seed([
      { id: 'a', text: 'Delete me', tags: [] },
      { id: 'b', text: 'Keep me', tags: [] },
    ]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { fixture, el } = await open();
    await click(fixture, 'draw a question');
    while (cardQuestion(el) !== 'Delete me') await click(fixture, 'another question');

    await checkRow(fixture, 'Delete me');
    await click(fixture, 'delete');

    expect(cardQuestion(el)).not.toBe('Delete me');
    expect(listedQuestions(el)).toEqual(['Keep me']);
    expect(stored().map((q) => q.id)).toEqual(['b']);
  });

  it('cancelling the delete confirmation keeps everything', async () => {
    seed([{ id: 'a', text: 'Precious', tags: [] }]);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { fixture, el } = await open();
    await checkRow(fixture, 'Precious');
    await click(fixture, 'delete');
    expect(listedQuestions(el)).toEqual(['Precious']);
    expect(stored()).toHaveLength(1);
  });

  it('bulk actions in Reviewing: select all → mark mastered; then reset back to new from Mastered', async () => {
    const due = Date.now() + 3 * DAY;
    seed([
      { id: 'a', text: 'R1', tags: ['t'], status: 'reviewing', intervalIndex: 1, nextReviewAt: due },
      { id: 'b', text: 'R2', tags: ['u'], status: 'reviewing', intervalIndex: 2, nextReviewAt: due },
      { id: 'c', text: 'N1', tags: [] },
    ]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { fixture, el } = await open();

    await openTab(fixture, 'reviewing');
    // Tag dropdown narrows the list and "select all" only covers what's visible.
    const select = el.querySelector<HTMLSelectElement>('.tag-select')!;
    select.value = 't';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(listedQuestions(el)).toEqual(['R1']);
    await click(fixture, el.querySelector<HTMLInputElement>('.select-all')!);
    expect(el.textContent).toContain('1 selected');
    await click(fixture, 'mark mastered');

    select.value = '';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(listedQuestions(el)).toEqual(['R2']);

    await openTab(fixture, 'mastered');
    expect(listedQuestions(el)).toEqual(['R1']);
    await checkRow(fixture, 'R1');
    await click(fixture, 'reset to new');
    await openTab(fixture, 'new');
    expect(listedQuestions(el).sort()).toEqual(['N1', 'R1']);
    expect(stored().find((q) => q.id === 'a')).toMatchObject({ status: 'new', intervalIndex: -1, nextReviewAt: null });
  });

  it('a question reset to new starts the ladder again from "1 day"', async () => {
    seed([{ id: 'a', text: 'Again', tags: [], status: 'reviewing', intervalIndex: 3, nextReviewAt: Date.now() + DAY }]);
    const { fixture, el } = await open();
    await openTab(fixture, 'reviewing');
    await checkRow(fixture, 'Again');
    await click(fixture, 'reset to new');
    await click(fixture, 'draw a question');
    expect(el.querySelector('.split__main')!.textContent!.trim()).toBe('✓ 1 day');
  });

  it('climbing the whole ladder over weeks ends in Mastered', async () => {
    seed([{ id: 'a', text: 'Ladder', tags: [] }]);
    let { fixture, el } = await open();
    const expected = ['✓ 1 day', '✓ 2 days', '✓ 1 week', '✓ 2 weeks', '✓ 1 month', '✓ mastered'];
    for (const label of expected) {
      await click(fixture, 'draw a question');
      expect(cardQuestion(el)).toBe('Ladder');
      expect(el.querySelector('.split__main')!.textContent!.trim()).toBe(label);
      await answerCurrent(fixture);
      // Come back on the due day.
      const next = stored()[0].nextReviewAt;
      if (next) setNow(new Date(next + 5 * 60 * 60 * 1000));
      ({ fixture, el } = await open());
    }
    await openTab(fixture, 'mastered');
    expect(listedQuestions(el)).toEqual(['Ladder']);
  });

  it('export → import into an empty browser restores questions and their progress', async () => {
    seed([
      { id: 'a', text: 'Exported new', tags: ['x'], followUps: ['fu'] },
      { id: 'b', text: 'Exported reviewing', tags: [], status: 'reviewing', intervalIndex: 2, nextReviewAt: Date.now() + 5 * DAY },
    ]);
    let exported: Blob | null = null;
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => ((exported = b), 'blob:x')),
      revokeObjectURL: vi.fn(),
    }));
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    let { fixture, el } = await open();

    await click(fixture, 'export');
    expect(anchorClick).toHaveBeenCalled();
    const json = await exported!.text();

    localStorage.clear();
    seed([]);
    ({ fixture, el } = await open());
    expect(button(el, 'export').disabled).toBe(true);

    await click(fixture, '+ add');
    await click(fixture, 'import json', el.querySelector('.dialog')!);
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [new File([json], 'export.json')] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(el.querySelector('.dialog')!.textContent).toContain('added 2'));
    await settle(fixture);

    expect(stored()).toEqual(JSON.parse(json));
    await openTab(fixture, 'reviewing');
    expect(listRow(el, 'Exported reviewing').textContent).toContain('due in 5d');
  });

  it('importing a broken file shows an error and changes nothing', async () => {
    seed([{ id: 'a', text: 'Existing', tags: [] }]);
    const { fixture, el } = await open();
    await click(fixture, '+ add');
    await click(fixture, 'import json', el.querySelector('.dialog')!);
    const input = el.querySelector<HTMLInputElement>('input[type="file"]')!;

    for (const [content, message] of [
      ['{not json', 'Invalid JSON file'],
      ['[{"tags":["x"]}]', 'must have a "text" field'],
      ['[]', 'non-empty array'],
    ]) {
      Object.defineProperty(input, 'files', { value: [new File([content], 'bad.json')], configurable: true });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() => expect(el.querySelector('.dialog')!.textContent).toContain(message));
    }
    expect(stored().map((q) => q.text)).toEqual(['Existing']);
  });

  describe('with a connected gist', () => {
    const GIST = 'https://api.github.com/gists/g1';
    let gistContent: { questions: RawQuestion[] };
    let patches: Array<{ questions: Array<RawQuestion & { id: string }> }>;

    beforeEach(() => {
      localStorage.setItem('randomq.gistToken', 'tok');
      localStorage.setItem('randomq.gistId', 'g1');
      patches = [];
      gistContent = { questions: [{ id: 'g', text: 'From gist', tags: [] }, { id: 'h', text: 'Also gist', tags: [] }] };
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url !== GIST) return new Response('', { status: 404 });
          if (init?.method === 'PATCH') {
            const body = JSON.parse(init.body as string);
            gistContent = JSON.parse(body.files['randomq-data.json'].content);
            patches.push(gistContent as never);
            return new Response('{}', { status: 200 });
          }
          return new Response(
            JSON.stringify({ files: { 'randomq-data.json': { content: JSON.stringify(gistContent) } } }),
            { status: 200 },
          );
        }),
      );
    });

    it('the gist wins over stale local data on startup', async () => {
      seed([{ id: 'old', text: 'Stale local', tags: [] }]);
      const { fixture, el } = await open();
      await click(fixture, 'draw a question');
      expect(['From gist', 'Also gist']).toContain(cardQuestion(el));
      expect(el.textContent).toContain('☁ synced');
      expect(patches).toHaveLength(0); // merely loading must not write back
    });

    it('every rating, edit and delete is pushed to the gist', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const { fixture, el } = await open();

      await click(fixture, 'draw a question');
      const answered = await answerCurrent(fixture);
      await vi.waitFor(() => expect(patches.length).toBeGreaterThan(0));
      expect(gistContent.questions.find((q) => q.text === answered)).toMatchObject({ status: 'reviewing', intervalIndex: 0 });

      const remaining = answered === 'From gist' ? 'Also gist' : 'From gist';
      await checkRow(fixture, remaining);
      await click(fixture, 'delete');
      await vi.waitFor(() => expect(gistContent.questions.map((q) => q.text)).toEqual([answered]));

      // Reload from the gist: the scheduled review is still there.
      localStorage.removeItem(STORAGE_KEY);
      const reopened = await open();
      await openTab(reopened.fixture, 'reviewing');
      expect(listedQuestions(reopened.el)).toEqual([answered]);
    });

    it('a bulk action is saved in one request, not one per question', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const { fixture, el } = await open();
      await click(fixture, el.querySelector<HTMLInputElement>('.select-all')!);
      await click(fixture, 'delete');
      await vi.waitFor(() => expect(patches.length).toBe(1));
      expect(patches[0].questions).toEqual([]);
    });

    it('when GitHub is unreachable the app still opens with the local copy', async () => {
      seed([{ id: 'l', text: 'Local copy', tags: [] }]);
      vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
      const { fixture, el } = await open();
      await click(fixture, 'draw a question');
      expect(cardQuestion(el)).toBe('Local copy');
    });
  });
});
