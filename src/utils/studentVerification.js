import { matchesBranch } from '../data/mockData.js';
import { ACCOUNT_STATUS } from './userManagement.js';

export const VERIFICATION_STATUS = {
  VERIFIED: 'VERIFIED',
  UNVERIFIED: 'UNVERIFIED',
};

export const RECENT_REGISTRATION_WINDOW_DAYS = 30;

export function normalizeVerificationStatus(record) {
  const raw = String(
    record?.verificationStatus || record?.verification_status || ''
  )
    .trim()
    .toUpperCase();
  return raw === VERIFICATION_STATUS.VERIFIED
    ? VERIFICATION_STATUS.VERIFIED
    : VERIFICATION_STATUS.UNVERIFIED;
}

export function isRecentlyRegisteredStudent(
  joinedAt,
  referenceDate = new Date(),
  windowDays = RECENT_REGISTRATION_WINDOW_DAYS
) {
  if (!joinedAt) return false;
  const parsed = new Date(joinedAt);
  if (Number.isNaN(parsed.getTime())) return false;
  const diffMs = referenceDate.getTime() - parsed.getTime();
  return diffMs >= -86400000 && diffMs <= windowDays * 86400000;
}

export function getStudentYearDisplay(student) {
  if (!student) return '';
  return String(student.graduationYear || student.academicYear || student.year || '').trim();
}

export function extractStudentYearOptions(studentUsers = []) {
  const set = new Set();
  for (const stu of studentUsers || []) {
    if (stu?.role !== 'student' || stu?.deletedAt) continue;
    const val = getStudentYearDisplay(stu);
    if (val) set.add(val);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function computeStudentVerificationStats(
  users = [],
  referenceDate = new Date()
) {
  const students = (users || []).filter(
    (u) => u && u.role === 'student' && !u.deletedAt
  );

  let verified = 0;
  let unverified = 0;
  let recentlyRegistered = 0;
  let suspended = 0;

  for (const stu of students) {
    const verStatus = normalizeVerificationStatus(stu);
    if (verStatus === VERIFICATION_STATUS.VERIFIED) {
      verified += 1;
    } else {
      unverified += 1;
    }

    if (stu.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
      suspended += 1;
    }

    if (isRecentlyRegisteredStudent(stu.joinedAt, referenceDate)) {
      recentlyRegistered += 1;
    }
  }

  return {
    total: verified + unverified,
    verified,
    unverified,
    recentlyRegistered,
    suspended,
  };
}

export function filterAndSortStudentVerification(
  users = [],
  {
    searchTerm = '',
    verificationFilter = 'ALL',
    branchFilter = 'All',
    yearFilter = 'ALL',
    statusFilter = 'ALL',
    sortBy = 'newest',
  } = {}
) {
  const q = String(searchTerm || '').trim().toLowerCase();

  const filtered = (users || []).filter((user) => {
    if (!user || user.role !== 'student' || user.deletedAt) return false;

    const verStatus = normalizeVerificationStatus(user);
    if (
      verificationFilter &&
      verificationFilter !== 'ALL' &&
      verStatus !== verificationFilter
    ) {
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

    if (yearFilter && yearFilter !== 'ALL') {
      const yrDisplay = getStudentYearDisplay(user);
      if (yrDisplay !== yearFilter) {
        return false;
      }
    }

    if (q) {
      const nameMatch = String(user.name || '').toLowerCase().includes(q);
      const emailMatch = String(user.email || '').toLowerCase().includes(q);
      const usnMatch = String(user.usn || '').toLowerCase().includes(q);
      if (!nameMatch && !emailMatch && !usnMatch) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'oldest') {
      const cmp = String(a.joinedAt).localeCompare(String(b.joinedAt));
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
    }
    if (sortBy === 'name-asc') {
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }
    if (sortBy === 'name-desc') {
      return b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    }
    const cmp = String(b.joinedAt).localeCompare(String(a.joinedAt));
    return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
  });
}
