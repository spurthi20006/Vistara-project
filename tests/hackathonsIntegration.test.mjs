import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildCreateTeamPostPayload,
  createHackathonService,
  mapJoinRequestResponse,
  mapTeamPostResponse,
} from '../src/services/hackathonService.js';
import { resolveNotificationTargetUrl } from '../src/utils/notifications.js';

const ROOT_DIR = process.cwd();

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

function teamPostDto(overrides = {}) {
  return {
    id: 'post-1',
    hackathonName: 'Campus Buildathon',
    description: 'Build an accessible campus navigation tool.',
    requiredSkills: ['React', 'Java'],
    capacity: 4,
    visibility: 'CONNECTIONS_ONLY',
    status: 'OPEN',
    validityDays: 7,
    expiresAt: '2026-12-22T00:00:00Z',
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
    currentMemberCount: 1,
    availableCapacity: 3,
    creator: { userId: 'student-1', fullName: 'Student One', avatarUrl: null },
    roster: [{ userId: 'student-1', fullName: 'Student One', avatarUrl: null, creator: true }],
    myJoinRequestId: null,
    myJoinRequestStatus: null,
    ...overrides,
  };
}

test('create team post payload contains only user-editable fields', () => {
  assert.deepEqual(buildCreateTeamPostPayload({
    hackathonName: ' Campus Buildathon ',
    description: ' Looking for a teammate with accessibility experience. ',
    requiredSkills: ['React', ' Java ', 'React'],
    visibility: 'connections_only',
    validityDays: '7',
    creatorId: 'untrusted-user',
    capacity: 100,
    expiresAt: '2099-01-01T00:00:00Z',
  }), {
    hackathonName: 'Campus Buildathon',
    description: 'Looking for a teammate with accessibility experience.',
    requiredSkills: ['React', 'Java'],
    visibility: 'CONNECTIONS_ONLY',
    validityDays: 7,
  });
});

test('team service sends backend search, skill, and pagination parameters', async () => {
  const calls = [];
  const client = {
    get: async (url, options) => {
      calls.push({ method: 'get', url, options });
      return {
        content: [teamPostDto()],
        number: 2,
        size: 10,
        totalElements: 21,
        totalPages: 3,
        first: false,
        last: false,
      };
    },
  };
  const service = createHackathonService(client);

  const page = await service.listTeamPosts('student', {
    search: 'AI',
    skill: 'React',
    page: 2,
    size: 10,
  });

  assert.deepEqual(calls, [{
    method: 'get',
    url: '/hackathons/teams',
    options: { params: { page: 2, size: 10, search: 'AI', skill: 'React' } },
  }]);
  assert.equal(page.content[0].creator.name, 'Student One');
  assert.equal(page.content[0].roster[0].creator, true);
  assert.equal(page.page, 2);
  assert.equal(page.totalPages, 3);
});

test('join and review operations use persisted team endpoints and valid statuses', async () => {
  const calls = [];
  const request = {
    id: 'request-1',
    teamPostId: 'post-1',
    hackathonName: 'Campus Buildathon',
    applicant: { userId: 'student-2', fullName: 'Student Two' },
    joiningMessage: 'I can contribute React.',
    status: 'PENDING',
    createdAt: '2026-12-15T00:00:00Z',
    reviewedAt: null,
    reviewerId: null,
    teamStatus: 'OPEN',
    teamExpiresAt: '2026-12-22T00:00:00Z',
  };
  const client = {
    post: async (url, body) => {
      calls.push({ method: 'post', url, body });
      return request;
    },
    patch: async (url, body) => {
      calls.push({ method: 'patch', url, body });
      return {
        ...request,
        status: body.status,
        reviewedAt: '2026-12-15T01:00:00Z',
        reviewerId: 'student-1',
      };
    },
  };
  const service = createHackathonService(client);

  await service.requestToJoin('STUDENT', 'post-1', 'I can contribute React.');
  const updated = await service.reviewJoinRequest('student', 'request-1', 'ACCEPTED');
  assert.equal(updated.status, 'ACCEPTED');
  assert.deepEqual(calls, [
    {
      method: 'post',
      url: '/hackathons/teams/post-1/join-requests',
      body: { joiningMessage: 'I can contribute React.' },
    },
    {
      method: 'patch',
      url: '/hackathons/join-requests/request-1/status',
      body: { status: 'ACCEPTED' },
    },
  ]);
  await assert.rejects(() => service.reviewJoinRequest('student', 'request-1', 'PENDING'));
});

test('non-Student role fails before making Hackathon requests', async () => {
  let requestCount = 0;
  const service = createHackathonService({
    get: async () => { requestCount += 1; return []; },
  });

  await assert.rejects(() => service.listTeamPosts('alumni'));
  await assert.rejects(() => service.listTeamPosts('community'));
  await assert.rejects(() => service.listTeamPosts('admin'));
  assert.equal(requestCount, 0);
});

test('team and join response mappings expose no private contact fields', () => {
  const post = mapTeamPostResponse(teamPostDto({
    creator: {
      userId: 'student-1',
      fullName: 'Student One',
      avatarUrl: null,
      email: 'private@example.edu',
    },
  }));
  const request = mapJoinRequestResponse({
    id: 'request-1',
    teamPostId: 'post-1',
    applicant: { userId: 'student-2', fullName: 'Student Two', email: 'private@example.edu' },
    status: 'PENDING',
    hackathonName: 'Campus Buildathon',
    createdAt: '2026-12-15T00:00:00Z',
    reviewedAt: null,
    reviewerId: null,
    teamStatus: 'OPEN',
    teamExpiresAt: '2026-12-22T00:00:00Z',
  });

  assert.equal(Object.hasOwn(post.creator, 'email'), false);
  assert.equal(Object.hasOwn(request.applicant, 'email'), false);
});

test('invalid backend team response shapes fail instead of defaulting capacity or status', () => {
  assert.throws(
    () => mapTeamPostResponse(teamPostDto({ capacity: 0 })),
    /team capacity/i
  );
  assert.throws(
    () => mapTeamPostResponse(teamPostDto({ status: undefined })),
    /team status/i
  );
});

test('Hackathon pages, context, navigation and notification targets are Student-only', () => {
  const app = readSource('src/App.jsx');
  const context = readSource('src/context/AppDataContext.jsx');
  const nav = readSource('src/components/Navbar.jsx');
  const search = readSource('src/components/SiteSearch.jsx');
  const matcher = readSource('src/components/HackathonTeamMatcher.jsx');

  assert.match(app, /allowedRoles=\{\['student'\]\}>\s*<HackathonsPage/);
  assert.match(app, /allowedRoles=\{\['student'\]\}>\s*<HackathonDetailPage/);
  assert.match(context, /activeUser\.role !== 'student'/);
  assert.match(nav, /currentUser\?\.role !== 'student'/);
  assert.match(search, /currentUser\?\.role === 'student'/);
  assert.match(matcher, /myJoinRequests\.some\(\(request\) => request\.teamPostId === targetPostId\)/);
  assert.equal(matcher.includes('students.filter'), false);
  assert.equal(matcher.includes('selectedMembers'), false);
  assert.equal(resolveNotificationTargetUrl('/hackathons?teamPostId=post-1', { role: 'alumni' }), '/notifications');
  assert.equal(resolveNotificationTargetUrl('/hackathons?teamPostId=post-1', { role: 'student' }), '/hackathons?teamPostId=post-1');
});
