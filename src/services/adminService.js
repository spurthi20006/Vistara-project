import { apiClient } from './apiClient.js';
import { CAMPUS_BRANCHES } from '../data/mockData.js';

export const ADMIN_PAGE_SIZE = 8;

export const AUDIT_ACTION_TYPES = [
  'ADMIN_BOOTSTRAPPED',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_ROLE_MIGRATED',
  'USER_SUSPENDED',
  'USER_REACTIVATED',
  'USER_SOFT_DELETED',
  'STUDENT_VERIFICATION_UPDATED',
  'STUDENT_VERIFICATION_BULK_UPDATED',
  'ALUMNI_VERIFICATION_UPDATED',
  'COMMUNITY_REQUEST_APPROVED',
  'COMMUNITY_REQUEST_REJECTED',
  'ANNOUNCEMENT_CREATED',
  'ANNOUNCEMENT_UPDATED',
  'ANNOUNCEMENT_DELETED',
  'POST_MODERATED_DELETED',
  'POST_PINNED',
  'POST_UNPINNED',
];

const SENSITIVE_METADATA_KEY_PATTERN = /(password|secret|token|jwt|apikey|api_key|authorization|credential)/i;

export function sanitizeAuditDetails(details) {
  if (details === null || details === undefined) return null;
  if (Array.isArray(details)) {
    return details.map((item) => sanitizeAuditDetails(item));
  }
  if (typeof details === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(details)) {
      if (SENSITIVE_METADATA_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeAuditDetails(value);
      }
    }
    return out;
  }
  return details;
}

export function formatAuditDetails(details) {
  if (details === null || details === undefined) {
    return 'No additional details recorded.';
  }
  if (typeof details === 'string') {
    const trimmed = details.trim();
    if (!trimmed) return 'No additional details recorded.';
    try {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(sanitizeAuditDetails(parsed), null, 2);
    } catch {
      return trimmed;
    }
  }
  if (typeof details === 'object') {
    if (!Array.isArray(details) && Object.keys(details).length === 0) {
      return 'No additional details recorded.';
    }
    try {
      return JSON.stringify(sanitizeAuditDetails(details), null, 2);
    } catch {
      return 'Unable to format audit metadata.';
    }
  }
  return String(details);
}

export function mapAuditLogItem(dto) {
  return {
    id: String(dto.id),
    actionType: String(dto.actionType || ''),
    adminUserId: dto.adminUserId ? String(dto.adminUserId) : '',
    adminName: dto.adminName || 'Administrator',
    adminEmail: dto.adminEmail || '',
    targetEntityType: dto.targetEntityType || '',
    targetId: dto.targetId ? String(dto.targetId) : '',
    targetEmail: dto.targetEmail || '',
    targetRole: dto.targetRole || '',
    reason: dto.reason || '',
    details: dto.details ?? null,
    createdAt: dto.createdAt || '',
  };
}

const ROLE_DISPLAY = {
  STUDENT: 'STUDENT',
  ALUMNI: 'ALUMNI',
  COMMUNITY: 'COMMUNITY',
  ADMIN: 'ADMIN',
};

export function resolveBranchCode(branchCodeOrDepartment) {
  const raw = String(branchCodeOrDepartment || '').trim();
  if (!raw || raw.toLowerCase() === 'all') return '';
  const byCode = CAMPUS_BRANCHES.find((b) => b.code.toLowerCase() === raw.toLowerCase());
  if (byCode) return byCode.code;
  const byName = CAMPUS_BRANCHES.find((b) => b.name.toLowerCase() === raw.toLowerCase());
  return byName ? byName.code : raw;
}

export function resolveBranchName(branchCode, fallbackName = '') {
  if (fallbackName) return fallbackName;
  if (!branchCode) return '';
  const found = CAMPUS_BRANCHES.find((b) => b.code === branchCode);
  return found ? found.name : branchCode;
}

export function mapAdminUserSummary(dto) {
  const roleUpper = String(dto.role || 'STUDENT').toUpperCase();
  const branchCode = dto.branchCode || '';
  return {
    id: String(dto.id),
    supabaseUserId: dto.supabaseUserId ? String(dto.supabaseUserId) : '',
    email: dto.email || '',
    name: dto.fullName || '',
    fullName: dto.fullName || '',
    role: roleUpper.toLowerCase(),
    roleDisplay: ROLE_DISPLAY[roleUpper] || roleUpper,
    accountStatus: String(dto.accountStatus || 'ACTIVE').toUpperCase(),
    avatar: dto.avatarUrl || '',
    branchCode,
    department: resolveBranchName(branchCode),
    verificationStatus: dto.verificationStatus || '',
    deletedAt: dto.deletedAt || null,
    joinedAt: dto.createdAt || '',
    createdAt: dto.createdAt || '',
    updatedAt: dto.updatedAt || '',
  };
}

export function mapAdminUserDetail(dto) {
  const roleUpper = String(dto.role || 'STUDENT').toUpperCase();
  const sp = dto.studentProfile || null;
  const ap = dto.alumniProfile || null;
  const branchCode = sp?.branchCode || ap?.branchCode || '';
  const branchName = sp?.branchName || ap?.branchName || resolveBranchName(branchCode);

  return {
    id: String(dto.id),
    supabaseUserId: dto.supabaseUserId ? String(dto.supabaseUserId) : '',
    email: dto.email || '',
    name: dto.fullName || '',
    fullName: dto.fullName || '',
    role: roleUpper.toLowerCase(),
    roleDisplay: ROLE_DISPLAY[roleUpper] || roleUpper,
    accountStatus: String(dto.accountStatus || 'ACTIVE').toUpperCase(),
    avatar: dto.avatarUrl || '',
    suspendedReason: dto.suspendedReason || '',
    suspendedAt: dto.suspendedAt || null,
    suspendedBy: dto.suspendedBy || null,
    deletedAt: dto.deletedAt || null,
    deletedBy: dto.deletedBy || null,
    deletionReason: dto.deletionReason || '',
    joinedAt: dto.createdAt || '',
    createdAt: dto.createdAt || '',
    updatedAt: dto.updatedAt || '',
    branchCode,
    department: branchName,
    academicYear: sp?.academicYear || '',
    graduationYear: sp?.graduationYear ?? ap?.graduationYear ?? '',
    usn: sp?.usn || ap?.usn || '',
    company: ap?.company || '',
    jobRole: ap?.jobRole || '',
    linkedinUrl: ap?.linkedinUrl || '',
    verificationStatus: sp?.verificationStatus || ap?.verificationStatus || '',
    verifiedAt: sp?.verifiedAt || ap?.verifiedAt || null,
    verifiedBy: sp?.verifiedBy || ap?.verifiedBy || null,
    verificationReason: sp?.verificationReason || ap?.verificationReason || '',
  };
}

export function mapStudentVerificationItem(dto) {
  const branchCode = dto.branchCode || '';
  return {
    id: String(dto.userId),
    userId: String(dto.userId),
    name: dto.fullName || '',
    fullName: dto.fullName || '',
    email: dto.email || '',
    avatar: dto.avatarUrl || '',
    usn: dto.usn || '',
    branchCode,
    department: dto.branchName || resolveBranchName(branchCode),
    academicYear: dto.academicYear || '',
    graduationYear: dto.graduationYear ?? '',
    verificationStatus: String(dto.verificationStatus || 'UNVERIFIED').toUpperCase(),
    verifiedAt: dto.verifiedAt || null,
    verifiedBy: dto.verifiedBy || null,
    verificationReason: dto.verificationReason || '',
    accountStatus: String(dto.accountStatus || 'ACTIVE').toUpperCase(),
    role: 'student',
    roleDisplay: 'STUDENT',
  };
}

export function mapAlumniVerificationItem(dto) {
  const branchCode = dto.branchCode || '';
  return {
    id: String(dto.userId),
    userId: String(dto.userId),
    name: dto.fullName || '',
    fullName: dto.fullName || '',
    email: dto.email || '',
    avatar: dto.avatarUrl || '',
    usn: dto.usn || '',
    branchCode,
    department: dto.branchName || resolveBranchName(branchCode),
    graduationYear: dto.graduationYear ?? '',
    company: dto.company || '',
    jobRole: dto.jobRole || '',
    linkedinUrl: dto.linkedinUrl || '',
    verificationNote: dto.verificationNote || '',
    verificationStatus: String(dto.verificationStatus || 'PENDING').toUpperCase(),
    submittedAt: dto.submittedAt || null,
    verifiedAt: dto.verifiedAt || null,
    verifiedBy: dto.verifiedBy || null,
    verificationReason: dto.verificationReason || '',
    accountStatus: String(dto.accountStatus || 'ACTIVE').toUpperCase(),
    role: 'alumni',
    roleDisplay: 'ALUMNI',
  };
}

function normalizeUserMutationPayload(payload, includeAuthFields) {
  const roleUpper = String(payload?.role || '').trim().toUpperCase();
  const branchCode = resolveBranchCode(payload?.branchCode || payload?.department);
  const gradYearRaw = payload?.graduationYear;
  const graduationYear =
    gradYearRaw !== undefined && gradYearRaw !== null && String(gradYearRaw).trim() !== ''
      ? Number(gradYearRaw)
      : undefined;

  const body = {
    fullName: String(payload?.fullName || payload?.name || '').trim(),
    role: roleUpper,
  };

  if (includeAuthFields) {
    body.email = String(payload?.email || '').trim().toLowerCase();
    if (payload?.password) {
      body.password = payload.password;
    }
    if (payload?.supabaseUserId) {
      body.supabaseUserId = payload.supabaseUserId;
    }
  }

  if (roleUpper === 'STUDENT' || roleUpper === 'ALUMNI') {
    if (branchCode) body.branchCode = branchCode;
    if (graduationYear && Number.isFinite(graduationYear)) {
      body.graduationYear = graduationYear;
    }
    if (payload?.usn && String(payload.usn).trim()) {
      body.usn = String(payload.usn).trim().toUpperCase();
    }
  }

  if (roleUpper === 'STUDENT') {
    const academicYear = String(payload?.academicYear || payload?.year || '').trim();
    if (academicYear) body.academicYear = academicYear;
  }

  if (roleUpper === 'ALUMNI') {
    const company = String(payload?.company || '').trim();
    const jobRole = String(payload?.jobRole || '').trim();
    if (company) body.company = company;
    if (jobRole) body.jobRole = jobRole;
  }

  return body;
}

export function createAdminService(client = apiClient) {
  return {
    async listUsers({
      search,
      role,
      status,
      includeDeleted = false,
      page = 0,
      size = ADMIN_PAGE_SIZE,
    } = {}) {
      const params = {
        page: Math.max(0, Math.floor(Number(page) || 0)),
        size: Math.max(1, Math.min(100, Math.floor(Number(size) || ADMIN_PAGE_SIZE))),
        includeDeleted: Boolean(includeDeleted),
      };
      if (search && String(search).trim()) params.search = String(search).trim();
      if (role && role !== 'ALL') params.role = String(role).trim().toUpperCase();
      if (status && status !== 'ALL') params.status = String(status).trim().toUpperCase();

      const response = await client.get('/admin/users', { params });
      return {
        content: Array.isArray(response?.content) ? response.content.map(mapAdminUserSummary) : [],
        page: Number(response?.page) || 0,
        size: Number(response?.size) || params.size,
        totalElements: Number(response?.totalElements) || 0,
        totalPages: Number(response?.totalPages) || 0,
        stats: response?.stats || {
          totalUsers: 0,
          activeUsers: 0,
          suspendedUsers: 0,
          students: 0,
          alumni: 0,
          communities: 0,
          admins: 0,
        },
      };
    },

    async getUserDetail(id) {
      const response = await client.get(`/admin/users/${encodeURIComponent(id)}`);
      return mapAdminUserDetail(response);
    },

    async createUser(payload) {
      const body = normalizeUserMutationPayload(payload, true);
      const response = await client.post('/admin/users', body);
      return mapAdminUserDetail(response);
    },

    async updateUser(id, payload) {
      const body = normalizeUserMutationPayload(payload, false);
      const response = await client.put(`/admin/users/${encodeURIComponent(id)}`, body);
      return mapAdminUserDetail(response);
    },

    async updateUserStatus(id, { accountStatus, reason } = {}) {
      const response = await client.patch(`/admin/users/${encodeURIComponent(id)}/status`, {
        accountStatus: String(accountStatus || '').trim().toUpperCase(),
        reason: reason ? String(reason).trim() : undefined,
      });
      return mapAdminUserDetail(response);
    },

    async softDeleteUser(id, reason) {
      const body = reason && String(reason).trim() ? { reason: String(reason).trim() } : undefined;
      return client.delete(`/admin/users/${encodeURIComponent(id)}`, body ? { body } : {});
    },

    async listStudentVerifications({
      search,
      branchCode,
      status,
      page = 0,
      size = ADMIN_PAGE_SIZE,
    } = {}) {
      const params = {
        page: Math.max(0, Math.floor(Number(page) || 0)),
        size: Math.max(1, Math.min(100, Math.floor(Number(size) || ADMIN_PAGE_SIZE))),
      };
      if (search && String(search).trim()) params.search = String(search).trim();
      const resolvedBranch = resolveBranchCode(branchCode);
      if (resolvedBranch) params.branchCode = resolvedBranch;
      if (status && status !== 'ALL') params.status = String(status).trim().toUpperCase();

      const response = await client.get('/admin/student-verifications', { params });
      return {
        content: Array.isArray(response?.content)
          ? response.content.map(mapStudentVerificationItem)
          : [],
        page: Number(response?.page) || 0,
        size: Number(response?.size) || params.size,
        totalElements: Number(response?.totalElements) || 0,
        totalPages: Number(response?.totalPages) || 0,
        stats: response?.stats || { total: 0, verified: 0, unverified: 0 },
      };
    },

    async updateStudentVerification(userId, { verificationStatus, reason } = {}) {
      const response = await client.patch(
        `/admin/student-verifications/${encodeURIComponent(userId)}`,
        {
          verificationStatus: String(verificationStatus || '').trim().toUpperCase(),
          reason: reason ? String(reason).trim() : undefined,
        }
      );
      return mapStudentVerificationItem(response);
    },

    async bulkUpdateStudentVerifications({ userIds, verificationStatus, reason } = {}) {
      return client.post('/admin/student-verifications/bulk', {
        userIds,
        verificationStatus: String(verificationStatus || '').trim().toUpperCase(),
        reason: reason ? String(reason).trim() : undefined,
      });
    },

    async listAlumniVerifications({
      search,
      branchCode,
      status,
      page = 0,
      size = ADMIN_PAGE_SIZE,
    } = {}) {
      const params = {
        page: Math.max(0, Math.floor(Number(page) || 0)),
        size: Math.max(1, Math.min(100, Math.floor(Number(size) || ADMIN_PAGE_SIZE))),
      };
      if (search && String(search).trim()) params.search = String(search).trim();
      const resolvedBranch = resolveBranchCode(branchCode);
      if (resolvedBranch) params.branchCode = resolvedBranch;
      if (status && status !== 'ALL') params.status = String(status).trim().toUpperCase();

      const response = await client.get('/admin/alumni-verifications', { params });
      return {
        content: Array.isArray(response?.content)
          ? response.content.map(mapAlumniVerificationItem)
          : [],
        page: Number(response?.page) || 0,
        size: Number(response?.size) || params.size,
        totalElements: Number(response?.totalElements) || 0,
        totalPages: Number(response?.totalPages) || 0,
        stats: response?.stats || { total: 0, pending: 0, approved: 0, rejected: 0 },
      };
    },

    async updateAlumniVerification(userId, { action, reason } = {}) {
      const response = await client.patch(
        `/admin/alumni-verifications/${encodeURIComponent(userId)}`,
        {
          action: String(action || '').trim().toUpperCase(),
          reason: reason ? String(reason).trim() : undefined,
        }
      );
      return mapAlumniVerificationItem(response);
    },

    async listAuditLogs({
      actionType,
      search,
      page = 0,
      size = 20,
    } = {}) {
      const params = {
        page: Math.max(0, Math.floor(Number(page) || 0)),
        size: Math.max(1, Math.min(100, Math.floor(Number(size) || 20))),
      };
      if (actionType && actionType !== 'ALL') {
        params.actionType = String(actionType).trim();
      }
      if (search && String(search).trim()) {
        params.search = String(search).trim();
      }

      const response = await client.get('/admin/audit-logs', { params });
      const pageMeta = response?.page && typeof response.page === 'object' ? response.page : response;
      return {
        content: Array.isArray(response?.content) ? response.content.map(mapAuditLogItem) : [],
        page: Number(pageMeta?.number ?? response?.number) || 0,
        size: Number(pageMeta?.size ?? response?.size) || params.size,
        totalElements: Number(pageMeta?.totalElements ?? response?.totalElements) || 0,
        totalPages: Number(pageMeta?.totalPages ?? response?.totalPages) || 0,
      };
    },

    async getDashboardOverview() {
      const response = await client.get('/admin/dashboard/overview');
      return mapDashboardOverview(response);
    },
  };
}

export function mapDashboardOverview(dto) {
  const users = dto?.users || {};
  const byRole = users.byRole || {};
  const verifications = dto?.verifications || {};
  const students = verifications.students || {};
  const alumni = verifications.alumni || {};
  const communities = dto?.communities || {};
  const requests = communities.requests || {};
  const activity = dto?.activity || {};
  const recentAuditLogs = Array.isArray(dto?.recentAuditLogs)
    ? dto.recentAuditLogs.map(mapAuditLogItem)
    : [];

  return {
    users: {
      totalRegistered: Number(users.totalRegistered) || 0,
      nonDeleted: Number(users.nonDeleted) || 0,
      active: Number(users.active) || 0,
      suspended: Number(users.suspended) || 0,
      deleted: Number(users.deleted) || 0,
      byRole: {
        student: Number(byRole.student) || 0,
        alumni: Number(byRole.alumni) || 0,
        community: Number(byRole.community) || 0,
        admin: Number(byRole.admin) || 0,
      },
    },
    verifications: {
      students: {
        total: Number(students.total) || 0,
        verified: Number(students.verified) || 0,
        unverified: Number(students.unverified) || 0,
      },
      alumni: {
        total: Number(alumni.total) || 0,
        pending: Number(alumni.pending) || 0,
        approved: Number(alumni.approved) || 0,
        rejected: Number(alumni.rejected) || 0,
      },
    },
    communities: {
      total: Number(communities.total) || 0,
      active: Number(communities.active) || 0,
      requests: {
        pending: Number(requests.pending) || 0,
        approved: Number(requests.approved) || 0,
        rejected: Number(requests.rejected) || 0,
      },
    },
    activity: {
      publishedPosts: Number(activity.publishedPosts) || 0,
      publishedQuestions: Number(activity.publishedQuestions) || 0,
      publishedAnswers: Number(activity.publishedAnswers) || 0,
      activeProjects: Number(activity.activeProjects) || 0,
      acceptedConnections: Number(activity.acceptedConnections) || 0,
    },
    recentAuditLogs,
  };
}

export const adminService = createAdminService();
