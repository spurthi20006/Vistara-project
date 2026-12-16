import { apiClient } from './apiClient.js';

const HACKATHON_BASE = '/hackathons';

export function canAccessHackathons(role) {
  return String(role || '').trim().toLowerCase() === 'student';
}

function assertStudentRole(role) {
  if (!canAccessHackathons(role)) {
    throw new Error('Hackathons are only available to Student accounts.');
  }
}

function requireId(id, label) {
  const value = String(id || '').trim();
  if (!value) throw new Error(`A ${label} ID is required.`);
  return encodeURIComponent(value);
}

function normalizeVisibility(value) {
  const visibility = String(value || '').trim().toUpperCase();
  if (visibility === 'PUBLIC' || visibility === 'CONNECTIONS_ONLY') return visibility;
  throw new Error('Choose Public or Connections Only visibility.');
}

function normalizePage(response, mapItem) {
  if (!response || !Array.isArray(response.content)) {
    throw new Error('The Hackathon team response was invalid.');
  }
  const page = requireInteger(response.number, 'page number');
  const size = requireInteger(response.size, 'page size');
  const totalElements = requireInteger(response.totalElements, 'total element count');
  const totalPages = requireInteger(response.totalPages, 'total page count');
  if (
    page < 0
    || size < 1
    || totalElements < 0
    || totalPages < 0
    || typeof response.first !== 'boolean'
    || typeof response.last !== 'boolean'
  ) {
    throw new Error('The Hackathon team response contains invalid pagination metadata.');
  }
  return {
    content: response.content.map(mapItem),
    page,
    size,
    totalElements,
    totalPages,
    first: response.first,
    last: response.last,
  };
}

function cleanParams(params) {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
  );
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`The Hackathon team response is missing ${label}.`);
  }
  return value;
}

function requireTimestamp(value, label, optional = false) {
  if (optional && (value === null || value === undefined)) return '';
  const timestamp = requireText(value, label);
  if (!Number.isFinite(Date.parse(timestamp))) {
    throw new Error(`The Hackathon team response contains an invalid ${label}.`);
  }
  return timestamp;
}

function requireInteger(value, label) {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`The Hackathon team response contains an invalid ${label}.`);
  }
  return value;
}

function requireEnum(value, allowedValues, label) {
  if (!allowedValues.includes(value)) {
    throw new Error(`The Hackathon team response contains an invalid ${label}.`);
  }
  return value;
}

export function mapHackathonResponse(hackathon) {
  if (!hackathon) return null;
  return {
    id: hackathon.id,
    title: hackathon.title || '',
    banner: hackathon.banner || '',
    date: hackathon.date || '',
    mode: hackathon.mode || '',
    location: hackathon.location || '',
    prizePool: hackathon.prizePool || '',
    tracks: Array.isArray(hackathon.tracks) ? hackathon.tracks : [],
    eligibility: hackathon.eligibility || '',
    registrationDeadline: hackathon.registrationDeadline || '',
    schedule: Array.isArray(hackathon.schedule) ? hackathon.schedule : [],
    sponsors: Array.isArray(hackathon.sponsors) ? hackathon.sponsors : [],
    description: hackathon.description || '',
  };
}

function mapStudentSummary(student) {
  if (!student || typeof student !== 'object') {
    throw new Error('The Hackathon team response is missing a Student summary.');
  }
  const avatar = student.avatarUrl;
  if (avatar !== null && avatar !== undefined && typeof avatar !== 'string') {
    throw new Error('The Hackathon team response contains an invalid Student avatar.');
  }
  return {
    id: requireText(student.userId, 'a Student ID'),
    name: requireText(student.fullName, 'a Student name'),
    avatar: avatar || '',
  };
}

export function mapTeamPostResponse(post) {
  if (!post || !post.id) {
    throw new Error('Hackathon team post response is missing its ID.');
  }
  if (!Array.isArray(post.requiredSkills) || post.requiredSkills.some(
    (skill) => typeof skill !== 'string' || !skill.trim()
  )) {
    throw new Error('The Hackathon team response contains invalid required skills.');
  }
  if (!Array.isArray(post.roster)) {
    throw new Error('The Hackathon team response is missing its roster.');
  }
  const capacity = requireInteger(post.capacity, 'team capacity');
  const currentMemberCount = requireInteger(post.currentMemberCount, 'current member count');
  const availableCapacity = requireInteger(post.availableCapacity, 'available capacity');
  const validityDays = requireInteger(post.validityDays, 'validity period');
  const roster = post.roster.map((member) => {
    if (typeof member?.creator !== 'boolean') {
      throw new Error('The Hackathon team response contains an invalid roster member.');
    }
    return { ...mapStudentSummary(member), creator: member.creator };
  });
  if (
    capacity !== 4
    || validityDays < 1
    || validityDays > 30
    || currentMemberCount < 1
    || currentMemberCount > capacity
    || availableCapacity !== capacity - currentMemberCount
    || roster.length !== currentMemberCount
    || roster.filter((member) => member.creator).length !== 1
  ) {
    throw new Error('The Hackathon team response contains inconsistent team capacity.');
  }
  const requestId = post.myJoinRequestId;
  const requestStatus = post.myJoinRequestStatus;
  if ((requestId === null || requestId === undefined) !== (requestStatus === null || requestStatus === undefined)) {
    throw new Error('The Hackathon team response contains an incomplete join request status.');
  }
  if (requestId !== null && requestId !== undefined) requireText(requestId, 'a join request ID');
  return {
    id: requireText(post.id, 'a team post ID'),
    hackathonName: requireText(post.hackathonName, 'a Hackathon name'),
    description: requireText(post.description, 'a description'),
    requiredSkills: post.requiredSkills,
    capacity,
    visibility: requireEnum(post.visibility, ['PUBLIC', 'CONNECTIONS_ONLY'], 'visibility'),
    status: requireEnum(post.status, ['OPEN', 'FULL', 'EXPIRED', 'CLOSED'], 'team status'),
    validityDays,
    expiresAt: requireTimestamp(post.expiresAt, 'expiration timestamp'),
    createdAt: requireTimestamp(post.createdAt, 'creation timestamp'),
    updatedAt: requireTimestamp(post.updatedAt, 'update timestamp'),
    currentMemberCount,
    availableCapacity,
    creator: mapStudentSummary(post.creator),
    roster,
    myJoinRequestId: requestId ? String(requestId) : '',
    myJoinRequestStatus: requestStatus
      ? requireEnum(requestStatus, ['PENDING', 'ACCEPTED', 'REJECTED'], 'join request status')
      : '',
  };
}

export function mapJoinRequestResponse(request) {
  if (!request || !request.id) {
    throw new Error('Hackathon join request response is missing its ID.');
  }
  if (request.reviewerId !== null && request.reviewerId !== undefined && typeof request.reviewerId !== 'string') {
    throw new Error('The Hackathon join request response contains an invalid reviewer ID.');
  }
  return {
    id: requireText(request.id, 'a join request ID'),
    teamPostId: requireText(request.teamPostId, 'a team post ID'),
    hackathonName: requireText(request.hackathonName, 'a Hackathon name'),
    applicant: mapStudentSummary(request.applicant),
    joiningMessage: request.joiningMessage === null || request.joiningMessage === undefined
      ? ''
      : requireText(request.joiningMessage, 'a joining message'),
    status: requireEnum(request.status, ['PENDING', 'ACCEPTED', 'REJECTED'], 'join request status'),
    createdAt: requireTimestamp(request.createdAt, 'request creation timestamp'),
    reviewedAt: requireTimestamp(request.reviewedAt, 'request review timestamp', true),
    reviewerId: request.reviewerId ? String(request.reviewerId) : '',
    teamStatus: requireEnum(request.teamStatus, ['OPEN', 'FULL', 'EXPIRED', 'CLOSED'], 'team status'),
    teamExpiresAt: requireTimestamp(request.teamExpiresAt, 'team expiration timestamp'),
  };
}

export function buildCreateTeamPostPayload(input) {
  const skills = [...new Set(
    (Array.isArray(input?.requiredSkills) ? input.requiredSkills : [])
      .map((skill) => String(skill || '').trim())
      .filter(Boolean)
  )];
  const validityDays = Number(input?.validityDays);
  if (!Number.isInteger(validityDays) || validityDays < 1 || validityDays > 30) {
    throw new Error('Team post validity must be between 1 and 30 days.');
  }
  if (skills.length === 0 || skills.length > 20) {
    throw new Error('Provide between 1 and 20 required skills.');
  }
  return {
    hackathonName: String(input?.hackathonName || '').trim(),
    description: String(input?.description || '').trim(),
    requiredSkills: skills,
    visibility: normalizeVisibility(input?.visibility),
    validityDays,
  };
}

function normalizePageParams({ page = 0, size = 20 } = {}) {
  return {
    page: Math.max(0, Math.floor(Number(page) || 0)),
    size: Math.min(100, Math.max(1, Math.floor(Number(size) || 20))),
  };
}

export function createHackathonService(client = apiClient) {
  return {
    async listHackathons(role) {
      assertStudentRole(role);
      const response = await client.get(HACKATHON_BASE);
      if (!Array.isArray(response)) {
        throw new Error('The Hackathon event response was invalid.');
      }
      return response.map(mapHackathonResponse);
    },

    async getHackathonDetails(role, id) {
      assertStudentRole(role);
      return mapHackathonResponse(await client.get(`${HACKATHON_BASE}/${requireId(id, 'Hackathon')}`));
    },

    async listTeamPosts(role, filters = {}) {
      assertStudentRole(role);
      const response = await client.get(`${HACKATHON_BASE}/teams`, {
        params: cleanParams({
          ...normalizePageParams(filters),
          search: String(filters.search || '').trim(),
          skill: String(filters.skill || '').trim(),
        }),
      });
      return normalizePage(response, mapTeamPostResponse);
    },

    async listMyTeamPosts(role, filters = {}) {
      assertStudentRole(role);
      const response = await client.get(`${HACKATHON_BASE}/teams/mine`, {
        params: normalizePageParams(filters),
      });
      return normalizePage(response, mapTeamPostResponse);
    },

    async listMyJoinRequests(role, filters = {}) {
      assertStudentRole(role);
      const response = await client.get(`${HACKATHON_BASE}/teams/my-requests`, {
        params: normalizePageParams(filters),
      });
      return normalizePage(response, mapJoinRequestResponse);
    },

    async getTeamPost(role, id) {
      assertStudentRole(role);
      return mapTeamPostResponse(await client.get(
        `${HACKATHON_BASE}/teams/${requireId(id, 'team post')}`
      ));
    },

    async createTeamPost(role, input) {
      assertStudentRole(role);
      return mapTeamPostResponse(await client.post(
        `${HACKATHON_BASE}/teams`,
        buildCreateTeamPostPayload(input)
      ));
    },

    async requestToJoin(role, teamPostId, joiningMessage = '') {
      assertStudentRole(role);
      return mapJoinRequestResponse(await client.post(
        `${HACKATHON_BASE}/teams/${requireId(teamPostId, 'team post')}/join-requests`,
        { joiningMessage: String(joiningMessage || '').trim() || null }
      ));
    },

    async listTeamJoinRequests(role, teamPostId) {
      assertStudentRole(role);
      const response = await client.get(
        `${HACKATHON_BASE}/teams/${requireId(teamPostId, 'team post')}/join-requests`
      );
      if (!Array.isArray(response)) {
        throw new Error('The team join request response was invalid.');
      }
      return response.map(mapJoinRequestResponse);
    },

    async reviewJoinRequest(role, requestId, status) {
      assertStudentRole(role);
      const normalizedStatus = String(status || '').trim().toUpperCase();
      if (!['ACCEPTED', 'REJECTED'].includes(normalizedStatus)) {
        throw new Error('Join requests can only be accepted or rejected.');
      }
      return mapJoinRequestResponse(await client.patch(
        `${HACKATHON_BASE}/join-requests/${requireId(requestId, 'join request')}/status`,
        { status: normalizedStatus }
      ));
    },

    async closeTeamPost(role, id) {
      assertStudentRole(role);
      return mapTeamPostResponse(await client.patch(
        `${HACKATHON_BASE}/teams/${requireId(id, 'team post')}/close`
      ));
    },
  };
}

const service = createHackathonService();

export const listHackathons = (role) => service.listHackathons(role);
export const getHackathonDetails = (role, id) => service.getHackathonDetails(role, id);
export const listTeamPosts = (role, filters) => service.listTeamPosts(role, filters);
export const listMyTeamPosts = (role, filters) => service.listMyTeamPosts(role, filters);
export const listMyJoinRequests = (role, filters) => service.listMyJoinRequests(role, filters);
export const getTeamPost = (role, id) => service.getTeamPost(role, id);
export const createTeamPost = (role, input) => service.createTeamPost(role, input);
export const requestToJoin = (role, teamPostId, message) =>
  service.requestToJoin(role, teamPostId, message);
export const listTeamJoinRequests = (role, teamPostId) =>
  service.listTeamJoinRequests(role, teamPostId);
export const reviewJoinRequest = (role, requestId, status) =>
  service.reviewJoinRequest(role, requestId, status);
export const closeTeamPost = (role, id) => service.closeTeamPost(role, id);
