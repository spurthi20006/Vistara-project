import { CAMPUS_BRANCHES, matchesBranch } from '../data/mockData.js';
import { normalizeAlumniVerificationStatus } from './alumniVerification.js';

export const ADMIN_ACTIVITY_STORAGE_KEY = 'vistara-admin-activity-v1';
export const COMMUNITIES_STORAGE_KEY = 'vistara-communities-v1';

export const ACCOUNT_ROLES = ['student', 'alumni', 'community', 'admin'];

export const ACCOUNT_STATUS = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
};

export const ROLE_META = {
  student: { key: 'student', label: 'Student', badge: 'STUDENT' },
  alumni: { key: 'alumni', label: 'Alumni', badge: 'ALUMNI' },
  community: { key: 'community', label: 'Community', badge: 'COMMUNITY' },
  admin: { key: 'admin', label: 'Admin', badge: 'ADMIN' },
};

const COMMUNITY_FALLBACK_EMAILS = {
  'com-systems-guild': 'systems.guild@vistara.edu.in',
};

export function normalizeRoleKey(role) {
  const lower = String(role || '').trim().toLowerCase();
  return ACCOUNT_ROLES.includes(lower) ? lower : '';
}

export function normalizeAccountStatus(record) {
  if (!record) return ACCOUNT_STATUS.ACTIVE;
  return record.accountStatus === ACCOUNT_STATUS.SUSPENDED
    ? ACCOUNT_STATUS.SUSPENDED
    : ACCOUNT_STATUS.ACTIVE;
}

export function getBranchCode(departmentName) {
  if (!departmentName) return '';
  const match = CAMPUS_BRANCHES.find(
    (b) =>
      b.name.toLowerCase() === String(departmentName).trim().toLowerCase() ||
      b.code.toLowerCase() === String(departmentName).trim().toLowerCase()
  );
  return match ? match.code : '';
}

/**
 * Normalizes records stored across students, alumni, communities, and adminAccounts
 * into a unified, secret-free view model for the User Management module.
 */
export function normalizeUserRecord(record, explicitRole) {
  if (!record) return null;
  const role = normalizeRoleKey(explicitRole || record.role);
  if (!role) return null;

  const accountStatus = normalizeAccountStatus(record);
  const joinedAt = String(
    record.createdAt || record.updatedAt || '2026-11-01'
  ).slice(0, 10);
  const updatedAt = String(record.updatedAt || joinedAt).slice(0, 10);

  let email = String(record.email || '').trim();
  if (!email && role === 'community' && COMMUNITY_FALLBACK_EMAILS[record.id]) {
    email = COMMUNITY_FALLBACK_EMAILS[record.id];
  }

  let department = '';
  if (role === 'student' || role === 'alumni') {
    department = String(record.department || '').trim();
  } else if (role === 'community') {
    department = String(record.department || '').trim();
  }

  let graduationYear = '';
  let academicYear = '';
  if (role === 'student') {
    academicYear = String(record.year || record.yearOrBatch || '').trim();
    graduationYear = record.graduationYear ? String(record.graduationYear).trim() : '';
  } else if (role === 'alumni') {
    graduationYear = record.graduationYear ? String(record.graduationYear).trim() : '';
  }

  const jobRole =
    role === 'alumni' ? String(record.jobRole || record.role || '').trim() : '';

  return {
    id: record.id,
    name: String(record.name || '').trim(),
    email,
    role,
    roleDisplay: ROLE_META[role].badge,
    roleLabel: ROLE_META[role].label,
    department,
    branchCode: department ? getBranchCode(department) : '',
    graduationYear,
    academicYear,
    accountStatus,
    suspendedReason: String(record.suspendedReason || '').trim(),
    suspendedAt: record.suspendedAt || '',
    suspendedBy: record.suspendedBy || null,
    deletedAt: record.deletedAt || '',
    deletedBy: record.deletedBy || null,
    deletionReason: String(record.deletionReason || '').trim(),
    joinedAt,
    updatedAt,
    avatar: String(record.avatar || '').trim(),
    verificationStatus:
      role === 'student'
        ? String(record.verificationStatus || record.verification_status || '')
            .trim()
            .toUpperCase() === 'VERIFIED'
          ? 'VERIFIED'
          : 'UNVERIFIED'
        : role === 'alumni'
        ? normalizeAlumniVerificationStatus(record)
        : null,
    verifiedAt:
      role === 'student' || role === 'alumni'
        ? String(record.verifiedAt || record.verified_at || '').trim()
        : '',
    verifiedBy:
      role === 'student' || role === 'alumni'
        ? record.verifiedBy || record.verified_by || null
        : null,
    verificationReason:
      role === 'student' || role === 'alumni'
        ? String(record.verificationReason || record.verification_reason || '').trim()
        : '',
    verificationNote:
      role === 'alumni' ? String(record.verificationNote || '').trim() : '',
    submittedAt:
      role === 'alumni' ? String(record.submittedAt || joinedAt).trim() : '',
    // Role-specific safe profile details (never includes passwordSalt or passwordHash)
    usn: role === 'student' || role === 'alumni' ? String(record.usn || '').trim() : '',
    jobRole,
    company: role === 'alumni' ? String(record.company || '').trim() : '',
    location:
      role === 'alumni' || role === 'community'
        ? String(record.location || '').trim()
        : '',
    category: role === 'community' ? String(record.category || '').trim() : '',
    lead: role === 'community' ? String(record.lead || '').trim() : '',
    meetingSchedule:
      role === 'community' ? String(record.meetingSchedule || '').trim() : '',
    membersCount:
      role === 'community' && typeof record.membersCount === 'number'
        ? record.membersCount
        : null,
    adminDepartment:
      role === 'admin'
        ? String(record.department || 'Campus Administration').trim()
        : '',
    bio: String(record.bio || record.description || '').trim(),
    skills: Array.isArray(record.skills) ? record.skills : [],
    interests: Array.isArray(record.interests) ? record.interests : [],
    mentorshipTopics: Array.isArray(record.mentorshipTopics)
      ? record.mentorshipTopics
      : [],
    tags: Array.isArray(record.tags) ? record.tags : [],
    linkedinUrl: String(record.linkedinUrl || '').trim(),
    githubUrl: String(record.githubUrl || '').trim(),
    portfolioUrl: String(record.portfolioUrl || '').trim(),
    lookingForTeam: Boolean(record.lookingForTeam),
    preferredTrack: String(record.preferredTrack || '').trim(),
    certificatesCount: Array.isArray(record.certificates) ? record.certificates.length : 0,
    experiencesCount: Array.isArray(record.experiences) ? record.experiences.length : 0,
  };
}

export function buildUnifiedUsersList({
  students = [],
  alumni = [],
  communities = [],
  adminAccounts = [],
  includeDeleted = false,
}) {
  const combined = [
    ...(students || []).map((rec) => normalizeUserRecord(rec, 'student')),
    ...(alumni || []).map((rec) => normalizeUserRecord(rec, 'alumni')),
    ...(communities || []).map((rec) => normalizeUserRecord(rec, 'community')),
    ...(adminAccounts || []).map((rec) => normalizeUserRecord(rec, 'admin')),
  ].filter(Boolean);

  return includeDeleted ? combined : combined.filter((u) => !u.deletedAt);
}

export function computeUserManagementStats(users = []) {
  const activePool = (users || []).filter((u) => !u.deletedAt);
  let students = 0;
  let alumni = 0;
  let communities = 0;
  let admins = 0;
  let suspended = 0;

  for (const user of activePool) {
    if (user.role === 'student') students += 1;
    else if (user.role === 'alumni') alumni += 1;
    else if (user.role === 'community') communities += 1;
    else if (user.role === 'admin') admins += 1;

    if (user.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
      suspended += 1;
    }
  }

  return {
    total: activePool.length,
    students,
    alumni,
    communities,
    admins,
    suspended,
  };
}

export function filterAndSortUsers(
  users = [],
  {
    searchTerm = '',
    roleFilter = 'ALL',
    branchFilter = 'All',
    statusFilter = 'ALL',
    sortBy = 'newest',
  } = {}
) {
  const q = String(searchTerm || '').trim().toLowerCase();

  const filtered = (users || []).filter((user) => {
    if (user.deletedAt) return false;

    if (roleFilter && roleFilter !== 'ALL' && user.role !== roleFilter) {
      return false;
    }

    if (statusFilter && statusFilter !== 'ALL' && user.accountStatus !== statusFilter) {
      return false;
    }

    if (branchFilter && branchFilter !== 'All') {
      if (!user.department || !matchesBranch(user.department, branchFilter)) {
        return false;
      }
    }

    if (q) {
      const nameMatch = user.name.toLowerCase().includes(q);
      const emailMatch = user.email.toLowerCase().includes(q);
      if (!nameMatch && !emailMatch) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === 'oldest') {
      const dateCmp = String(a.joinedAt).localeCompare(String(b.joinedAt));
      return dateCmp !== 0 ? dateCmp : a.name.localeCompare(b.name);
    }
    if (sortBy === 'name-asc') {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'name-desc') {
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    }
    // Default: newest
    const dateCmp = String(b.joinedAt).localeCompare(String(a.joinedAt));
    return dateCmp !== 0 ? dateCmp : a.name.localeCompare(b.name);
  });

  return sorted;
}

export function paginateUsers(items = [], requestedPage = 1, pageSize = 8) {
  const safeSize = Math.max(1, Number(pageSize) || 8);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.min(Math.max(1, Number(requestedPage) || 1), totalPages);
  const startIndex = totalItems === 0 ? 0 : (currentPage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);
  return {
    items: items.slice(startIndex, endIndex),
    totalItems,
    totalPages,
    currentPage,
    pageSize: safeSize,
    startIndex,
    endIndex,
  };
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

export function validateUserForm(
  formData,
  {
    mode = 'create',
    existingUsers = [],
    excludeUserId = '',
    requireAdminPassword = false,
  } = {}
) {
  const errors = {};
  const role = normalizeRoleKey(formData?.role);

  if (!role) {
    errors.role = 'Please explicitly select an account role.';
  }

  const trimmedName = String(formData?.name || '').trim();
  if (trimmedName.length < 2) {
    errors.name =
      role === 'community'
        ? 'Enter a community or organization name (at least 2 characters).'
        : 'Enter full name (at least 2 characters).';
  }

  const trimmedEmail = String(formData?.email || '').trim().toLowerCase();
  const allowBlankLegacyCommunityEmail =
    mode === 'edit' && role === 'community' && trimmedEmail === '';

  if (!allowBlankLegacyCommunityEmail) {
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      errors.email = 'Enter a valid email address (e.g. member@vistara.edu.in).';
    } else {
      const duplicate = (existingUsers || []).find(
        (u) =>
          u.id !== excludeUserId &&
          u.email &&
          String(u.email).trim().toLowerCase() === trimmedEmail
      );
      if (duplicate) {
        errors.email = `An account with email "${trimmedEmail}" already exists (${duplicate.roleDisplay}).`;
      }
    }
  }

  if (role === 'student') {
    if (!String(formData?.department || '').trim()) {
      errors.department = 'Select an academic branch for the student account.';
    }
    const gradYearStr = String(formData?.graduationYear || '').trim();
    const academicYearStr = String(formData?.year || '').trim();
    if (mode === 'create') {
      if (!/^\d{4}$/.test(gradYearStr)) {
        errors.graduationYear = 'Enter a 4-digit graduation year (e.g. 2027).';
      }
    } else if (gradYearStr && !/^\d{4}$/.test(gradYearStr)) {
      errors.graduationYear = 'Enter a 4-digit graduation year (e.g. 2027).';
    } else if (!gradYearStr && !academicYearStr) {
      errors.year = 'Specify either an academic year or 4-digit graduation year.';
    }
  }

  if (role === 'alumni') {
    if (!String(formData?.department || '').trim()) {
      errors.department = 'Select an academic branch for the alumni account.';
    }
    const gradYearStr = String(formData?.graduationYear || '').trim();
    if (!/^\d{4}$/.test(gradYearStr)) {
      errors.graduationYear = 'Enter a 4-digit graduation year (e.g. 2020).';
    }
    if (!String(formData?.jobRole || '').trim()) {
      errors.jobRole = 'Enter current job role or title.';
    }
    if (!String(formData?.company || '').trim()) {
      errors.company = 'Enter current company or organization.';
    }
  }

  if (role === 'community') {
    if (!String(formData?.category || '').trim()) {
      errors.category = 'Enter a community category (e.g. Engineering, Research).';
    }
    if (!String(formData?.lead || '').trim()) {
      errors.lead = 'Enter the primary coordinator or lead name.';
    }
    if (!String(formData?.location || '').trim()) {
      errors.location = 'Enter campus location or venue.';
    }
  }

  if (role === 'admin' && requireAdminPassword) {
    const pw = String(formData?.password || '');
    const confirmPw = String(formData?.confirmPassword || '');
    if (pw.length < 8) {
      errors.password = 'Administrator password must be at least 8 characters long.';
    }
    if (confirmPw !== pw) {
      errors.confirmPassword = 'Passwords do not match.';
    }
  }

  return errors;
}

export function checkAdminAccountGuard({ targetUser, currentUser, allUsers = [], actionLabel = 'modify' }) {
  if (!targetUser) {
    return { allowed: false, reason: 'Target user account was not found.' };
  }

  if (currentUser?.id && targetUser.id === currentUser.id) {
    return {
      allowed: false,
      reason: `You cannot ${actionLabel} your own currently signed-in administrator account.`,
    };
  }

  if (
    targetUser.role === 'admin' &&
    targetUser.accountStatus === ACCOUNT_STATUS.ACTIVE &&
    !targetUser.deletedAt
  ) {
    const activeAdminsCount = (allUsers || []).filter(
      (u) => u.role === 'admin' && u.accountStatus === ACCOUNT_STATUS.ACTIVE && !u.deletedAt
    ).length;

    if (activeAdminsCount <= 1) {
      return {
        allowed: false,
        reason: `Cannot ${actionLabel} the last active administrator account.`,
      };
    }
  }

  return { allowed: true, reason: '' };
}
