import { ComponentFixture, TestBed } from '@angular/core/testing';
import { appConfig } from './app.config';
import { HomeComponent } from './home.component';
import { VocabularyOpenAIResponse } from './ivocabulary-openai-response-interface';
import { OpenAiService } from './openai.service';

/**
 * These specs only click, choose files and read the DOM. They never call
 * detectChanges() or markForCheck(), so a component wrongly made OnPush fails them:
 * the state set after an await would never reach the screen.
 */

const SPEC_TIMEOUT_MS = 30000;
const WAIT_TIMEOUT_MS = 5000;

/**
 * Polls the DOM. Used rather than whenStable() alone, which can resolve before the
 * code after an await has run. Polling runs outside the Angular zone, so it never
 * triggers change detection.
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

describe('HomeComponent (rendered DOM)', () => {
  let savedStorage: Array<[string, string]> = [];
  let fixture: ComponentFixture<HomeComponent>;
  let root: HTMLElement;
  let extract: jasmine.Spy<(file: File) => Promise<VocabularyOpenAIResponse>>;
  let resolveExtraction: (response: VocabularyOpenAIResponse) => void;
  let rejectExtraction: (reason: Error) => void;

  beforeEach(async () => {
    savedStorage = Object.entries({ ...localStorage });
    localStorage.clear();

    // Settled by each test, after the processing state has been seen in the DOM.
    const extraction = new Promise<VocabularyOpenAIResponse>((resolve, reject) => {
      resolveExtraction = resolve;
      rejectExtraction = reject;
    });
    extract = jasmine
      .createSpy<(file: File) => Promise<VocabularyOpenAIResponse>>('extractVocabularyFromImage')
      .and.returnValue(extraction);

    // The image step starts the camera; keep real devices and permission prompts out of it.
    spyOn(navigator.mediaDevices, 'getUserMedia').and.rejectWith(new Error('no camera in tests'));

    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        ...appConfig.providers,
        { provide: OpenAiService, useValue: { extractVocabularyFromImage: extract } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.autoDetectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    localStorage.clear();
    savedStorage.forEach(([key, value]) => localStorage.setItem(key, value));
  });

  function textOf(selector: string): string {
    return normalise(root.querySelector(selector)?.textContent);
  }

  function textsOf(selector: string): string[] {
    return Array.from(root.querySelectorAll(selector)).map(el => normalise(el.textContent));
  }

  function configureButton(): HTMLButtonElement | undefined {
    return Array.from(root.querySelectorAll('button')).find(button =>
      normalise(button.textContent).includes('Configure API Settings')
    );
  }

  async function goToImageStep(): Promise<void> {
    await waitFor(() => !!configureButton(), 'the Configure API Settings button');
    configureButton()!.click();
    await waitFor(() => !!root.querySelector('app-image-upload'), 'the image upload step');
  }

  /** Chooses an image and waits until the processing state is on screen. */
  async function chooseImage(): Promise<File> {
    const file = new File(['not a real image'], 'words.png', { type: 'image/png' });
    const transfer = new DataTransfer();
    transfer.items.add(file);

    const input = root.querySelector<HTMLInputElement>('app-image-upload input[type="file"]')!;
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));

    await waitFor(
      () => textOf('.processing-message') === 'Processing vocabulary from image...',
      'the processing message'
    );
    return file;
  }

  it('swaps the API step for the image step', async () => {
    expect(textOf('.instructions-card h2')).toBe('Configure API Settings');
    expect(textOf('.workflow-step.active .step-label')).toBe('Configure API');
    expect(root.querySelector('app-image-upload')).toBeNull();

    await goToImageStep();

    expect(textOf('.instructions-card h2')).toBe('Extract Vocabulary');
    expect(textOf('.workflow-step.active .step-label')).toBe('Extract Vocabulary');
    expect(configureButton()).toBeUndefined();
  }, SPEC_TIMEOUT_MS);

  it('shows the camera error once the camera request fails', async () => {
    await goToImageStep();

    await waitFor(
      () => textOf('app-camera-capture .error') === 'Unable to access camera.',
      'the camera error'
    );
  }, SPEC_TIMEOUT_MS);

  it('shows the processing state and then the extracted vocabulary', async () => {
    await goToImageStep();
    const file = await chooseImage();

    expect(extract).toHaveBeenCalledOnceWith(file);
    expect(textOf('.instructions-card h2')).toBe('Processing Image');
    expect(root.querySelector('mat-spinner')).not.toBeNull();
    expect(root.querySelector('app-image-upload')).toBeNull();
    expect(root.querySelector('app-vocabulary-visualisation')).toBeNull();

    resolveExtraction({
      vocabulary: [
        { word: 'apple', definitions: ['fruit'] },
        { word: 'fleet', definitions: ['armada', 'convoy'] },
      ],
    });

    await waitFor(() => root.querySelectorAll('.vocab-word').length === 2, 'the vocabulary rows');
    expect(textOf('h1')).toBe('Your Vocabulary List');
    expect(textsOf('.vocab-word')).toEqual(['apple', 'fleet']);
    expect(textsOf('.definitions-container mat-chip')).toEqual(['fruit', 'armada', 'convoy']);
    expect(root.querySelector('.processing-message')).toBeNull();
  }, SPEC_TIMEOUT_MS);

  it('shows the error and returns to the image step when extraction fails', async () => {
    const consoleError = spyOn(console, 'error');
    await goToImageStep();
    await chooseImage();
    expect(root.querySelector('.error-message')).toBeNull();

    rejectExtraction(new Error('The model is unavailable'));

    await waitFor(
      () => textOf('.error-message') === 'The model is unavailable',
      'the extraction error'
    );
    expect(textOf('.error-hint')).toContain('Try uploading a clearer image');
    expect(root.querySelector('app-image-upload')).not.toBeNull();
    expect(root.querySelector('.processing-message')).toBeNull();
    expect(consoleError).toHaveBeenCalled();
  }, SPEC_TIMEOUT_MS);
});
