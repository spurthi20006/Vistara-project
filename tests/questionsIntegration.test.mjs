import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildQuestionQueryParams,
  canEditQuestion,
  mapQuestionResponse,
  toBackendTag,
} from '../src/services/questionService.js';
import { formatDateTime } from '../src/utils/dateFormat.js';

const ROOT_DIR = process.cwd();

test('question response mapper preserves backend answers and upvote state', () => {
  const ui = mapQuestionResponse({
    id: 'q-1',
    authorUserId: 'student-1',
    authorName: 'Kabir Sharma',
    authorRoleLabel: 'STUDENT',
    title: 'How should I structure a backend internship project?',
    body: 'I have built two CRUD applications and want practical guidance.',
    tag: 'INTERNSHIPS',
    upvotesCount: 3,
    upvotedByViewer: true,
    answers: [{
      id: 'a-1',
      authorUserId: 'alumni-1',
      authorName: 'Aarav Mehta',
      authorRoleLabel: 'ALUMNI',
      body: 'Add idempotency keys and benchmark database indexes.',
      canDelete: false,
    }],
  });

  assert.equal(ui.author, 'Kabir Sharma');
  assert.equal(ui.tag, 'Internships');
  assert.equal(ui.upvotes, 3);
  assert.equal(ui.upvotedByViewer, true);
  assert.equal(ui.answers[0].author, 'Aarav Mehta');
});

test('question UI tags map to backend enum values', () => {
  assert.equal(toBackendTag('Internships'), 'INTERNSHIPS');
  assert.equal(toBackendTag('Accessibility'), 'ACCESSIBILITY');
  assert.equal(toBackendTag('Research'), 'RESEARCH');
  assert.equal(toBackendTag('Campus Life'), 'CAMPUS_LIFE');
});

test('question search, tag, and pagination use the supported backend parameters', () => {
  assert.deepEqual(
    buildQuestionQueryParams({
      search: '  database indexes ',
      tag: 'Research',
      page: 2,
      size: 10,
    }),
    { page: 2, size: 10, search: 'database indexes', tag: 'RESEARCH' }
  );
  assert.deepEqual(
    buildQuestionQueryParams({ search: '', tag: 'All', page: 0, size: 10 }),
    { page: 0, size: 10 }
  );
});

test('question edit permission expires at five minutes but Admin moderation does not', () => {
  const createdAt = '2025-06-01T12:00:00.000Z';
  const question = { authorId: 'student-1', createdAt, canEdit: true };
  const author = { id: 'student-1', role: 'student' };
  const admin = { id: 'admin-1', role: 'admin' };
  const deadline = Date.parse(createdAt) + 5 * 60 * 1000;

  assert.equal(canEditQuestion(question, author, deadline - 1), true);
  assert.equal(canEditQuestion(question, author, deadline), false);
  assert.equal(canEditQuestion(question, author, deadline + 1), false);
  assert.equal(canEditQuestion(question, admin, deadline + 1), true);
  assert.equal(canEditQuestion({ ...question, canEdit: false }, admin, deadline - 1), false);
});

test('edited indicator maps from persisted backend state and timestamps', () => {
  const base = {
    createdAt: '2025-06-01T12:00:00.000Z',
    updatedAt: '2025-06-01T12:00:00.000Z',
  };
  assert.equal(mapQuestionResponse({ ...base, edited: false }).edited, false);
  assert.equal(mapQuestionResponse({
    ...base,
    updatedAt: '2025-06-01T12:01:00.000Z',
    edited: true,
  }).edited, true);
  assert.equal(mapQuestionResponse({
    ...base,
    updatedAt: '2025-06-01T12:01:00.000Z',
  }).edited, true);
});

test('Questions frontend and context use backend question APIs instead of seeded questions', () => {
  const context = fs.readFileSync(path.join(ROOT_DIR, 'src/context/AppDataContext.jsx'), 'utf8');
  const page = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/QuestionsPage.jsx'), 'utf8');

  assert.equal(context.includes('INITIAL_QUESTIONS'), false);
  assert.equal(context.includes('listQuestionsApi'), true);
  assert.equal(context.includes('createQuestionApi'), true);
  assert.equal(context.includes('toggleQuestionUpvoteApi'), true);
  assert.equal(context.includes('addQuestionAnswerApi'), true);
  assert.equal(context.includes('updateQuestionApi'), true);
  assert.equal(context.includes('deleteQuestionApi'), true);
  assert.equal(context.includes('deleteQuestionAnswerApi'), true);
  assert.equal(page.includes('questionLoading'), true);
  assert.equal(page.includes('questionError'), true);
  assert.equal(page.includes('canEditQuestion(question, currentUser, clockNow)'), true);
  assert.equal(page.includes('question.edited &&'), true);
  assert.equal(page.includes('Delete Answer'), true);
  assert.equal(page.includes('question-pagination'), true);
  assert.equal(page.includes('window.confirm('), true);
  assert.equal(page.includes('setTimeout(() => setSearchTerm'), true);
  assert.equal(page.includes('questions.filter((q) => q.tag'), false);
});

test('formatDateTime formats UTC ISO timestamps in local timezone with AM/PM and handles invalid values safely', () => {
  const iso = '2026-12-17T09:06:52.239304Z';
  const expected = new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const formatted = formatDateTime(iso);
  assert.equal(formatted, expected);
  assert.match(formatted, /\b(am|pm)\b/i);
  assert.match(formatted, /\b2026\b/);

  assert.equal(formatDateTime(null), 'Recently');
  assert.equal(formatDateTime(undefined), 'Recently');
  assert.equal(formatDateTime(''), 'Recently');
  assert.equal(formatDateTime('not-a-date'), 'not-a-date');
});

test('QuestionsPage renders formatted timestamps for both questions and answers without altering edit window logic', () => {
  const page = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/QuestionsPage.jsx'), 'utf8');
  const dateFormatSource = fs.readFileSync(path.join(ROOT_DIR, 'src/utils/dateFormat.js'), 'utf8');

  assert.equal(page.includes('formatDateTime(question.createdAt)'), true);
  assert.equal(page.includes('formatDateTime(ans.createdAt)'), true);
  assert.equal(page.includes('<time dateTime={question.createdAt || undefined}>'), true);
  assert.equal(page.includes('<time dateTime={ans.createdAt || undefined}>'), true);
  assert.equal(/timeZone\s*:/.test(dateFormatSource), false);
});
