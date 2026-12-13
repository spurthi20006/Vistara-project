import { matchesBranch } from '../data/mockData.js';

export const ALUMNI_VERIFICATION_STATUS = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
};

export const ALUMNI_STATUS_META = {
  PENDING: {
    key: 'PENDING',
    label: 'Pending',
    profileLabel: 'Verification Pending',
    badgeClass: 'badge-warning',
  },
  APPROVED: {
    key: 'APPROVED',
    label: 'Approved',
    profileLabel: 'Verified Alumni',
    badgeClass: 'badge-success',
  },
  REJECTED: {
    key: 'REJECTED',
    label: 'Rejected',
    profileLabel: 'Verification Rejected',
    badgeClass: 'badge-error',
  },
};

export function normalizeAlumniVerificationStatus(record) {
  const raw = String(
    record?.verificationStatus || record?.verification_status || ''
  )
    .trim()
    .toUpperCase();
  if (raw === ALUMNI_VERIFICATION_STATUS.APPROVED) {
    return ALUMNI_VERIFICATION_STATUS.APPROVED;
  }
  if (raw === ALUMNI_VERIFICATION_STATUS.REJECTED) {
    return ALUMNI_VERIFICATION_STATUS.REJECTED;
  }
  return ALUMNI_VERIFICATION_STATUS.PENDING;
}

export function isAlumniApproved(record) {
  return normalizeAlumniVerificationStatus(record) === ALUMNI_VERIFICATION_STATUS.APPROVED;
}

export function extractAlumniYearOptions(alumniUsers = []) {
  const set = new Set();
  for (const person of alumniUsers || []) {
    if (!person || person.deletedAt) continue;
    const yr = String(person.graduationYear || '').trim();
    if (yr) set.add(yr);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function computeAlumniVerificationStats(users = []) {
  const alumniList = (users || []).filter(
    (u) => u && (u.role === 'alumni' || u.graduationYear !== undefined || u.company !== undefined) && !u.deletedAt
  );

  let pending = 0;
  let approved = 0;
  let rejected = 0;

  for (const alumnus of alumniList) {
    const status = normalizeAlumniVerificationStatus(alumnus);
    if (status === ALUMNI_VERIFICATION_STATUS.APPROVED) approved += 1;
    else if (status === ALUMNI_VERIFICATION_STATUS.REJECTED) rejected += 1;
    else pending += 1;
  }

  return {
    total: pending + approved + rejected,
    pending,
    approved,
    rejected,
  };
}

export function getSubmittedVerificationInfo(alumnus) {
  if (!alumnus) return [];
  const items = [];
  if (alumnus.usn) items.push(`USN: ${alumnus.usn}`);
  if (alumnus.linkedinUrl) items.push('LinkedIn Profile');
  if (alumnus.githubUrl) items.push('GitHub Profile');
  if (alumnus.portfolioUrl) items.push('Portfolio');
  if (alumnus.verificationNote) items.push(alumnus.verificationNote);
  return items;
}

export function filterAndSortAlumniVerification(
  users = [],
  {
    searchTerm = '',
    verificationFilter = 'ALL',
    branchFilter = 'All',
    yearFilter = 'ALL',
    sortBy = 'newest',
  } = {}
) {
  const q = String(searchTerm || '').trim().toLowerCase();

  const filtered = (users || []).filter((user) => {
    if (!user || user.deletedAt) return false;
    if (user.role && user.role !== 'alumni') return false;

    const verStatus = normalizeAlumniVerificationStatus(user);
    if (
      verificationFilter &&
      verificationFilter !== 'ALL' &&
      verStatus !== verificationFilter
    ) {
      return false;
    }

    if (branchFilter && branchFilter !== 'All') {
      if (!user.department || !matchesBranch(user.department, branchFilter)) {
        return false;
      }
    }

    if (yearFilter && yearFilter !== 'ALL') {
      if (String(user.graduationYear || '').trim() !== yearFilter) {
        return false;
      }
    }

    if (q) {
      const searchable = [
        user.name,
        user.email,
        user.company,
        user.jobRole,
        user.usn,
        user.department,
        user.verificationNote,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!searchable.includes(q)) return false;
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    const aDate = String(a.submittedAt || a.joinedAt || a.createdAt || a.updatedAt || '');
    const bDate = String(b.submittedAt || b.joinedAt || b.createdAt || b.updatedAt || '');
    if (sortBy === 'oldest') {
      const cmp = aDate.localeCompare(bDate);
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
    }
    if (sortBy === 'name-asc') {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'name-desc') {
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    }
    const cmp = bDate.localeCompare(aDate);
    return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
  });
}
