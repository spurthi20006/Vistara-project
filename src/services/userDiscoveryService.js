import { apiClient } from './apiClient.js';
import { sanitizeAvatarUrl } from './profileService.js';

const DISCOVERY_ROLES = new Set(['student', 'alumni']);

export function canDiscoverUsers(role) {
  return DISCOVERY_ROLES.has(String(role || '').toLowerCase());
}

function assertDiscoveryRole(role) {
  if (!canDiscoverUsers(role)) {
    throw new Error('Only Student and Alumni accounts can discover users.');
  }
}

function mapStudentSummary(dto) {
  return {
    id: dto.userId,
    name: dto.fullName || '',
    avatar: sanitizeAvatarUrl(dto.avatarUrl) || '/images/avatar-5.webp',
    usn: dto.usn || '',
    branchCode: dto.branchCode || '',
    department: dto.branchName || dto.branchCode || '',
    year: dto.academicYear || '',
    academicYear: dto.academicYear || '',
    graduationYear: dto.graduationYear ?? '',
    bio: dto.bio || '',
    skills: Array.isArray(dto.skills) ? dto.skills : [],
    verificationStatus: dto.verificationStatus || 'UNVERIFIED',
  };
}

function mapAlumniSummary(dto) {
  return {
    id: dto.userId,
    name: dto.fullName || '',
    avatar: sanitizeAvatarUrl(dto.avatarUrl) || '/images/avatar-1.webp',
    branchCode: dto.branchCode || '',
    department: dto.branchName || dto.branchCode || '',
    graduationYear: dto.graduationYear ?? '',
    company: dto.company || '',
    role: dto.jobRole || '',
    location: dto.location || '',
    skills: Array.isArray(dto.skills) ? dto.skills : [],
    mentorshipTopics: Array.isArray(dto.mentorshipTopics) ? dto.mentorshipTopics : [],
    verificationStatus: dto.verificationStatus || 'PENDING',
  };
}

function mapPageResponse(response, mapItem) {
  if (!response || !Array.isArray(response.content)) {
    throw new Error('The user directory response was invalid.');
  }

  return {
    content: response.content.map(mapItem),
    page: Number(response.number) || 0,
    size: Number(response.size) || 0,
    totalElements: Number(response.totalElements) || 0,
    totalPages: Number(response.totalPages) || 0,
    first: Boolean(response.first),
    last: Boolean(response.last),
  };
}

function cleanFilters(filters) {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== '')
  );
}

export function createUserDiscoveryService(client = apiClient) {
  return {
    async listStudents(role, filters = {}) {
      assertDiscoveryRole(role);
      const response = await client.get('/users/students', {
        params: cleanFilters({
          search: filters.search,
          branchCode: filters.branchCode,
          academicYear: filters.academicYear,
          skill: filters.skill,
          verificationStatus: filters.verificationStatus,
          page: filters.page,
          size: filters.size,
          excludeSelf: true,
        }),
      });
      return mapPageResponse(response, mapStudentSummary);
    },

    async listAlumni(role, filters = {}) {
      assertDiscoveryRole(role);
      const response = await client.get('/users/alumni', {
        params: cleanFilters({ ...filters, excludeSelf: true }),
      });
      return mapPageResponse(response, mapAlumniSummary);
    },
  };
}

export const userDiscoveryService = createUserDiscoveryService();
