import { NgZone } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AppComponent } from './app.component';
import { appConfig } from './app.config';
import { VocabularyStorageService } from './vocabulary-storage.service';

/**
 * These specs drive the real app through the DOM and only ever read the DOM back.
 * They never call detectChanges() or markForCheck() after start-up, so a view that
 * stops refreshing itself makes them fail.
 */

const VOCABULARY_KEY = 'vocabulary_data';
const SPEC_TIMEOUT_MS = 30000;
const WAIT_TIMEOUT_MS = 5000;

/**
 * Polls the DOM. Used rather than whenStable() alone because it does not depend on
 * pending timers and its failure says what never rendered. Polling runs outside the
 * Angular zone, so it never triggers change detection.
 */
async function waitFor(condition: () => boolean, description: string): Promise<void> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for the DOM to show: ${description}`);
    }
    await new Promise<void>(resolve => setTimeout(resolve, 10));
  }
}

function normalise(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

describe('Quiz flow (rendered DOM)', () => {
  let savedStorage: Array<[string, string]> = [];
  let fixture: ComponentFixture<AppComponent>;
  let root: HTMLElement;

  beforeEach(() => {
    savedStorage = Object.entries({ ...localStorage });
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    savedStorage.forEach(([key, value]) => localStorage.setItem(key, value));
  });

  function seedVocabulary(vocabulary: Array<{ word: string; definitions: string[] }>): void {
    localStorage.setItem(VOCABULARY_KEY, JSON.stringify({ vocabulary }));
  }

  async function openApp(url: string): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [...appConfig.providers],
    }).compileComponents();

    fixture = TestBed.createComponent(AppComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.autoDetectChanges();

    const router = TestBed.inject(Router);
    await TestBed.inject(NgZone).run(() => router.navigateByUrl(url));
  }

  function textOf(selector: string): string {
    return normalise(root.querySelector(selector)?.textContent);
  }

  function textsOf(selector: string): string[] {
    return Array.from(root.querySelectorAll(selector)).map(el => normalise(el.textContent));
  }

  function quizText(): string {
    return textOf('app-quiz-interface');
  }

  function findButton(label: string): HTMLButtonElement | undefined {
    return Array.from(
      root.querySelectorAll<HTMLButtonElement>('app-quiz-interface button')
    ).find(button => normalise(button.textContent).includes(label));
  }

  async function clickButton(label: string): Promise<void> {
    await waitFor(() => findButton(label)?.disabled === false, `an enabled "${label}" button`);
    findButton(label)!.click();
  }

  function answerInput(): HTMLInputElement | null {
    return root.querySelector<HTMLInputElement>('.answer-field input');
  }

  async function waitForEmptyAnswerInput(): Promise<void> {
    await waitFor(() => {
      const input = answerInput();
      return !!input && !input.disabled && input.value === '';
    }, 'an empty, enabled answer input');
  }

  async function typeAnswer(answer: string): Promise<void> {
    await waitForEmptyAnswerInput();
    const input = answerInput()!;
    input.value = answer;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function pressEnter(): void {
    answerInput()!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );
  }

  /** Picks the quiz type, turns off random order and starts the quiz. */
  async function startQuiz(typeLabel: string): Promise<void> {
    await waitFor(() => !!root.querySelector('app-quiz-settings'), 'the quiz settings form');
    await fixture.whenStable();

    const radio = Array.from(root.querySelectorAll('mat-radio-button')).find(option =>
      normalise(option.textContent).includes(typeLabel)
    );
    const radioInput = radio?.querySelector<HTMLInputElement>('input[type="radio"]');
    const randomise = root.querySelector<HTMLInputElement>('mat-checkbox input[type="checkbox"]');
    if (!radioInput || !randomise) {
      throw new Error(`Quiz settings form is missing "${typeLabel}" or the random order checkbox`);
    }
    expect(randomise.checked).withContext('random order default').toBeTrue();

    radioInput.click();
    randomise.click();
    await clickButton('Start Quiz');
    await waitFor(() => !root.querySelector('app-quiz-settings'), 'the settings form going away');
  }

  it('runs a word quiz from settings to results', async () => {
    seedVocabulary([
      { word: 'apple', definitions: ['a crisp orchard fruit'] },
      { word: 'river', definitions: ['a large stream of water'] },
    ]);
    await openApp('/quiz');
    await startQuiz('Word Quiz');

    // Question 1, answered correctly.
    await waitFor(() => textOf('.question-prompt') === 'a crisp orchard fruit', 'the first prompt');
    expect(quizText()).toContain('Question 1 of 2');
    await typeAnswer('apple');
    await clickButton('Submit (Enter)');
    await waitFor(() => textOf('.feedback-text').includes('Correct!'), 'the correct feedback');
    await waitFor(() => answerInput()?.disabled === true, 'a locked answer input');
    expect(findButton('Submit (Enter)')).toBeUndefined();

    // Question 2, answered wrongly.
    await clickButton('Next (Enter)');
    await waitFor(() => textOf('.question-prompt') === 'a large stream of water', 'the second prompt');
    expect(quizText()).toContain('Question 2 of 2');
    expect(root.querySelector('.feedback-text')).toBeNull();
    await typeAnswer('mountain');
    await clickButton('Submit (Enter)');
    await waitFor(() => textOf('.feedback-text').includes('Incorrect!'), 'the incorrect feedback');
    expect(textOf('.correct-answer')).toBe('Correct answer: river');

    // Results.
    await clickButton('Finish Quiz (Enter)');
    await waitFor(() => !!root.querySelector('.results-card'), 'the results card');
    expect(textOf('.results-score')).toContain('Score: 50%');
    expect(textOf('.results-summary')).toContain('Correct answers: 1 / 2');
    expect(textOf('.results-summary')).toContain('Quiz type: Word');
    expect(root.querySelector('.question-prompt')).toBeNull();
  }, SPEC_TIMEOUT_MS);

  it('runs a multi-definition quiz with buttons and then the Enter key', async () => {
    seedVocabulary([
      { word: 'fleet', definitions: ['armada', 'convoy'] },
      { word: 'happy', definitions: ['glad', 'cheerful'] },
    ]);
    await openApp('/quiz');
    await startQuiz('Definition Quiz');

    // Question 1 with the buttons: match one of the two definitions.
    await waitFor(() => textOf('.question-prompt') === 'fleet', 'the first prompt');
    expect(textOf('.matched-answers-title')).toContain('0/2 complete');
    await typeAnswer('armada');
    await clickButton('Add Definition');
    await waitFor(
      () => textOf('.matched-answers-title').includes('1/2 complete'),
      'one matched definition'
    );
    expect(textOf('.chip-container')).toContain('armada');
    await waitForEmptyAnswerInput();

    await clickButton('Next Question');
    await waitFor(() => !!root.querySelector('.unmatched-list'), 'the unmatched definitions');
    expect(textsOf('.unmatched-list li')).toEqual(['convoy']);

    await clickButton('Continue');
    await waitFor(() => textOf('.question-prompt') === 'happy', 'the second prompt');
    expect(root.querySelector('.unmatched-list')).toBeNull();
    expect(textOf('.matched-answers-title')).toContain('0/2 complete');

    // Question 2 with the Enter key: a wrong answer, then the two-step finish.
    await typeAnswer('banana');
    await waitFor(() => !!findButton('Add Definition'), 'the Add Definition button');
    pressEnter();
    await waitForEmptyAnswerInput();
    expect(textOf('.matched-answers-title')).toContain('0/2 complete');

    pressEnter();
    await waitFor(() => !!root.querySelector('.unmatched-list'), 'the unmatched definitions');
    expect(textsOf('.unmatched-list li')).toEqual(['glad', 'cheerful']);

    pressEnter();
    await waitFor(() => !!root.querySelector('.results-card'), 'the results card');
    expect(textOf('.results-score')).toContain('Score: 50%');
    expect(textOf('.results-summary')).toContain('Correct answers: 1 / 2');
    expect(textOf('.results-summary')).toContain('Quiz type: Definition');
  }, SPEC_TIMEOUT_MS);

  // The quiz screens change state inside template listeners, which mark even an OnPush
  // view dirty. The header changes state in a subscription, which does not.
  it('updates the header when vocabulary arrives from the storage service', async () => {
    await openApp('/');
    const quizStep = () => root.querySelectorAll('app-header .wizard-step')[2];
    await waitFor(() => !!quizStep()?.classList.contains('disabled'), 'a disabled quiz step');

    const storage = TestBed.inject(VocabularyStorageService);
    TestBed.inject(NgZone).run(() =>
      storage.setVocabulary({ vocabulary: [{ word: 'apple', definitions: ['fruit'] }] })
    );

    await waitFor(() => !quizStep().classList.contains('disabled'), 'an enabled quiz step');
    await waitFor(() => textsOf('.vocab-word').includes('apple'), 'the new word on the home page');
  }, SPEC_TIMEOUT_MS);
});
