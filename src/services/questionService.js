import { apiClient } from './apiClient.js';

const QUESTION_BASE = '/questions';

function toUiTag(tag) {
  const normalized = String(tag || '').trim().toUpperCase();
  if (normalized === 'INTERNSHIPS') return 'Internships';
  if (normalized === 'ACCESSIBILITY') return 'Accessibility';
  if (normalized === 'RESEARCH') return 'Research';
  if (normalized === 'CAMPUS_LIFE') return 'Campus Life';
  return 'Internships';
}

export function toBackendTag(tag) {
  const normalized = String(tag || '').trim().toLowerCase();
  if (normalized === 'accessibility') return 'ACCESSIBILITY';
  if (normalized === 'research') return 'RESEARCH';
  if (normalized === 'campus life' || normalized === 'campus_life') return 'CAMPUS_LIFE';
  return 'INTERNSHIPS';
}

export function mapQuestionResponse(question) {
  if (!question) return null;
  const createdAt = question.createdAt || '';
  const updatedAt = question.updatedAt || '';
  const edited = typeof question.edited === 'boolean'
    ? question.edited
    : Boolean(createdAt && updatedAt && Date.parse(updatedAt) > Date.parse(createdAt));
  return {
    id: question.id,
    authorId: question.authorUserId || '',
    author: question.authorName || '',
    authorRole: question.authorRoleLabel || '',
    authorAvatar: question.authorAvatarUrl || '',
    title: question.title || '',
    body: question.body || '',
    tag: toUiTag(question.tag),
    upvotes: Number(question.upvotesCount || 0),
    upvotedByViewer: Boolean(question.upvotedByViewer),
    answers: Array.isArray(question.answers)
      ? question.answers.map((answer) => ({
          id: answer.id,
          authorId: answer.authorUserId || '',
          author: answer.authorName || '',
          authorRole: answer.authorRoleLabel || '',
          authorAvatar: answer.authorAvatarUrl || '',
          body: answer.body || '',
          createdAt: answer.createdAt || '',
          updatedAt: answer.updatedAt || '',
          canDelete: Boolean(answer.canDelete),
        }))
      : [],
    canEdit: Boolean(question.canEdit),
    canDelete: Boolean(question.canDelete),
    createdAt,
    updatedAt,
    edited,
  };
}

export function buildQuestionQueryParams(params = {}) {
  const query = {
    page: Number.isInteger(params.page) && params.page >= 0 ? params.page : 0,
    size: Number.isInteger(params.size) && params.size > 0 ? params.size : 10,
  };
  const search = String(params.search || '').trim();
  if (search) query.search = search;
  if (params.tag && params.tag !== 'All') query.tag = toBackendTag(params.tag);
  return query;
}

export function canEditQuestion(question, currentUser, now = Date.now()) {
  if (!question?.canEdit) return false;
  if (currentUser?.role === 'admin') return true;
  const deadline = Date.parse(question.createdAt) + 5 * 60 * 1000;
  return question.authorId === currentUser?.id
    && Number.isFinite(deadline)
    && now < deadline;
}

export async function listQuestions(params = {}) {
  const page = await apiClient.get(QUESTION_BASE, { params: buildQuestionQueryParams(params) });
  return {
    ...page,
    content: Array.isArray(page?.content)
      ? page.content.map(mapQuestionResponse)
      : [],
  };
}

export async function getQuestionDetails(id) {
  return mapQuestionResponse(await apiClient.get(`${QUESTION_BASE}/${id}`));
}

export async function listQuestionTags() {
  const tags = await apiClient.get(`${QUESTION_BASE}/tags`);
  return Array.isArray(tags) ? tags.map(toUiTag) : [];
}

export async function createQuestion(payload) {
  return mapQuestionResponse(await apiClient.post(QUESTION_BASE, {
    title: String(payload.title || '').trim(),
    body: String(payload.body || '').trim(),
    tag: toBackendTag(payload.tag),
  }));
}

export async function updateQuestion(id, payload) {
  return mapQuestionResponse(await apiClient.put(`${QUESTION_BASE}/${id}`, {
    title: String(payload.title || '').trim(),
    body: String(payload.body || '').trim(),
    tag: toBackendTag(payload.tag),
  }));
}

export async function deleteQuestion(id) {
  await apiClient.delete(`${QUESTION_BASE}/${id}`);
}

export async function addQuestionAnswer(id, body) {
  return apiClient.post(`${QUESTION_BASE}/${id}/answers`, { body: String(body || '').trim() });
}

export async function deleteQuestionAnswer(questionId, answerId) {
  await apiClient.delete(`${QUESTION_BASE}/${questionId}/answers/${answerId}`);
}

export async function toggleQuestionUpvote(id) {
  return apiClient.post(`${QUESTION_BASE}/${id}/upvote`);
}
