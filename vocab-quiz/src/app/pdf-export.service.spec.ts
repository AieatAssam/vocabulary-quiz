import { TestBed } from '@angular/core/testing';
import { PdfExportService } from './pdf-export.service';
import { Quiz, QuizQuestion } from './quiz.service';

const LONG_DEFINITION =
  'a large and organised group of ships that sail together under one command, ' +
  'especially when they belong to the navy of a single country or to one trading company';

function createCompletedQuiz(): Quiz {
  const questions: QuizQuestion[] = [];

  for (let i = 0; i < 8; i++) {
    questions.push(
      {
        id: questions.length,
        type: 'word',
        prompt: LONG_DEFINITION,
        answer: 'fleet',
        userAnswer: 'fleet',
        isCorrect: true,
      },
      {
        id: questions.length + 1,
        type: 'definition',
        prompt: 'ambiguous',
        answer: 'unclear',
        allAnswers: ['unclear', 'open to more than one interpretation', LONG_DEFINITION],
        matchedAnswers: [],
        userAnswer: 'obvious',
        userAnswers: ['obvious'],
        isCorrect: false,
        completeness: 0,
      },
      {
        // Skipped question with a long correct answer
        id: questions.length + 2,
        type: 'word',
        prompt: 'a small stream',
        answer: LONG_DEFINITION,
        isCorrect: false,
      }
    );
  }

  return {
    id: 'quiz_test',
    title: 'Vocabulary Quiz (mixed)',
    settings: { quizType: 'mixed', questionCount: questions.length, randomizeOrder: false },
    questions,
    startTime: new Date(2025, 0, 1, 10, 0, 0),
    endTime: new Date(2025, 0, 1, 10, 3, 25),
    currentQuestionIndex: questions.length - 1,
    score: 100 / 3,
    isComplete: true,
  };
}

describe('PdfExportService', () => {
  it('should save a multi-page PDF of the quiz results with the real jsPDF', async () => {
    // In browsers, jsPDF's bundled FileSaver passes the blob to URL.createObjectURL and then, in a
    // setTimeout, dispatches a click on a detached <a download>. Intercept both, and wait for the
    // click so that it cannot fire (and download a file) after the spies are removed.
    const createObjectURL = spyOn(URL, 'createObjectURL').and.returnValue('blob:vocab-quiz-test');
    let dispatchEvent!: jasmine.Spy;
    const clicked = new Promise<void>(resolve => {
      dispatchEvent = spyOn(HTMLAnchorElement.prototype, 'dispatchEvent').and.callFake(() => {
        resolve();
        return true;
      });
    });

    const service = TestBed.inject(PdfExportService);
    await expectAsync(service.exportQuizResults(createCompletedQuiz(), 'Ada Lovelace')).toBeResolved();

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    await clicked;
    const link = dispatchEvent.calls.mostRecent().object as HTMLAnchorElement;
    expect(link.download).toMatch(/^vocabulary-quiz-results-\d{4}-\d{2}-\d{2}\.pdf$/);

    const blob = createObjectURL.calls.mostRecent().args[0] as Blob;
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(5000);

    const content = await blob.text();
    expect(content.startsWith('%PDF-')).toBeTrue();
    expect(content.trimEnd().endsWith('%%EOF')).toBeTrue();
    expect(content).toContain('Certificate of Completion');
    expect(content).toContain('Ada Lovelace');
    expect(content).toContain('Score: 33%');
    expect(content).toContain('All accepted answers:');
    // Certificate, first results page, and at least one page added by the page-break check
    expect(content.match(/\/Type \/Page\b/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
