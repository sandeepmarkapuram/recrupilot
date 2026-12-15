import type { ScreeningQuestion } from './types';

export const DEFAULT_TEMPLATE_TITLE = 'Lead SDET / Playwright screen';

export const defaultQuestions = (): ScreeningQuestion[] => [
  {
    id: crypto.randomUUID(),
    question: 'How would you design a scalable Playwright automation framework from scratch?',
    expected_answer:
      'Page Object Model, TypeScript, fixtures for setup and auth reuse, parallel execution with sharding, centralised config and environments, reporting (HTML/Allure), and CI/CD integration with retries and trace capture.',
    weight: 3,
  },
  {
    id: crypto.randomUUID(),
    question: 'How do you deal with flaky tests?',
    expected_answer:
      'Find the root cause instead of adding sleeps; use auto-waiting and web-first assertions, isolate test data, stub unstable network calls, review traces, quarantine and track flaky tests, and limit retries.',
    weight: 3,
  },
  {
    id: crypto.randomUUID(),
    question: 'How do you combine API and UI testing in the same suite?',
    expected_answer:
      'Use the API for setup and teardown, such as creating data and logging in, keep the UI tests for user journeys, validate contracts and schemas, and use Playwright request context to share auth state.',
    weight: 2,
  },
  {
    id: crypto.randomUUID(),
    question: 'How do you embed quality gates in a CI/CD pipeline and lead a QA team?',
    expected_answer:
      'Run smoke tests on every PR and the full regression nightly, block merges on failures, track coverage and flake rate, mentor engineers, do code reviews, and define the test strategy and pyramid with developers.',
    weight: 2,
  },
];
