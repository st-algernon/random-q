import { Question } from '../question.model';

/** Small fixed question set for unit tests — covers multiple tags, with and without follow-ups. */
export const mockQuestions: Question[] = [
  {
    id: 'mock-closures',
    text: 'Що таке замикання (closure) в JavaScript?',
    tags: ['javascript', 'general'],
    followUps: ['Наведіть приклад витоку пам’яті через closure.'],
    status: 'new',
    intervalIndex: -1,
    nextReviewAt: null,
  },
  {
    id: 'mock-generics',
    text: 'Навіщо потрібні дженерики в TypeScript?',
    tags: ['typescript'],
    followUps: [],
    status: 'new',
    intervalIndex: -1,
    nextReviewAt: null,
  },
  {
    id: 'mock-change-detection',
    text: 'Як працює change detection в Angular?',
    tags: ['angular'],
    followUps: ['Чим OnPush відрізняється від Default?', 'Що таке zoneless Angular?'],
    status: 'new',
    intervalIndex: -1,
    nextReviewAt: null,
  },
  {
    id: 'mock-cors',
    text: 'Що таке CORS?',
    tags: ['web-api', 'http'],
    followUps: [],
    status: 'new',
    intervalIndex: -1,
    nextReviewAt: null,
  },
  {
    id: 'mock-box-model',
    text: 'Поясніть CSS box model.',
    tags: ['css'],
    followUps: ['Чим border-box відрізняється від content-box?'],
    status: 'new',
    intervalIndex: -1,
    nextReviewAt: null,
  },
];
