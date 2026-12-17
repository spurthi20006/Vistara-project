import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CAMPUS_BRANCHES,
  INITIAL_ALUMNI,
  INITIAL_COMMUNITIES,
  INITIAL_STUDENTS,
} from '../src/data/mockData.js';
import {
  ACCOUNT_STATUS,
  buildUnifiedUsersList,
  paginateUsers,
} from '../src/utils/userManagement.js';
import {
  VERIFICATION_STATUS,
  computeStudentVerificationStats,
  extractStudentYearOptions,
  filterAndSortStudentVerification,
  getStudentYearDisplay,
  normalizeVerificationStatus,
} from '../src/utils/studentVerification.js';

const ROOT_DIR = process.cwd();

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function makeStudentHarness() {
  let students = INITIAL_STUDENTS.map((s) => ({ ...s }));
  const alumni = INITIAL_ALUMNI.map((a) => ({ ...a }));
  const communities = INITIAL_COMMUNITIES.map((c) => ({ ...c }));
  const activityLogs = [];
  const adminActor = {
    id: 'adm-primary',
    name: 'Vistara Chief Admin',
    email: 'admin@vistara.edu.in',
  };

  const applyVerification = (ids, nextStatus, reason = '') => {
    const idSet = new Set(Array.isArray(ids) ? ids : [ids]);
    const matched = students.filter((s) => !s.deletedAt && idSet.has(s.id));
    if (matched.length === 0) throw new Error('No matching students.');
    const nowIso = '2026-12-12T15:00:00.000Z';
    const isVerify = nextStatus === VERIFICATION_STATUS.VERIFIED;
    const patch = isVerify
      ? {
          verificationStatus: VERIFICATION_STATUS.VERIFIED,
          verifiedAt: nowIso,
          verifiedBy: adminActor,
          verificationReason: reason.trim(),
          updatedAt: '2026-12-12',
        }
      : {
          verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
          verifiedAt: '',
          verifiedBy: null,
          verificationReason: reason.trim(),
          updatedAt: '2026-12-12',
        };
    const matchedSet = new Set(matched.map((m) => m.id));
    students = students.map((s) => (matchedSet.has(s.id) ? { ...s, ...patch } : s));
    activityLogs.unshift({
      actionType:
        matched.length > 1
          ? isVerify
            ? 'BULK_STUDENT_VERIFIED'
            : 'BULK_STUDENT_UNVERIFIED'
          : isVerify
          ? 'STUDENT_VERIFIED'
          : 'STUDENT_UNVERIFIED',
      count: matched.length,
      reason: reason.trim(),
      adminId: adminActor.id,
    });
    return matched.length;
  };

  const suspendStudent = (id, reason) => {
    students = students.map((s) =>
      s.id === id
        ? { ...s, accountStatus: ACCOUNT_STATUS.SUSPENDED, suspendedReason: reason }
        : s
    );
  };

  const registerStudent = ({ name, email, department, graduationYear, usn = '' }) => {
    const stu = {
      id: `usr-${Date.now()}`,
      name,
      email,
      role: 'student',
      roleLabel: 'Student',
      department,
      graduationYear,
      year: graduationYear,
      usn: usn.toUpperCase(),
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
      verifiedAt: '',
      verifiedBy: null,
      verificationReason: '',
      createdAt: '2026-12-12',
      updatedAt: '2026-12-12',
    };
    students = [stu, ...students];
    return stu;
  };

  const getUnifiedUsers = () =>
    buildUnifiedUsersList({ students, alumni, communities, adminAccounts: [] });

  return {
    getStudents: () => students,
    getAlumni: () => alumni,
    getActivityLogs: () => activityLogs,
    applyVerification,
    suspendStudent,
    registerStudent,
    getUnifiedUsers,
  };
}

test('Phase 10 cases 1-12: Stats invariant, combined filters (name/email/USN/branch/year/verification/status), sorting & pagination', () => {
  const h = makeStudentHarness();
  const newlyReg = h.registerStudent({
    name: 'Anika Deshmukh',
    email: 'anika.deshmukh@vistara.edu.in',
    department: 'Computer Science & Engineering',
    graduationYear: '2027',
    usn: '1IP23CS045',
  });
  h.applyVerification(['stu-kabir-sharma', 'stu-meera-iyer'], VERIFICATION_STATUS.VERIFIED);
  h.suspendStudent('stu-zoya-khan', 'Policy review');

  const unified = h.getUnifiedUsers();
  const studentRows = unified.filter((u) => u.role === 'student');

  // 1-4: Only students listed; Total === Verified + Unverified; Suspended independent
  assert.equal(studentRows.length, INITIAL_STUDENTS.length + 1);
  const stats = computeStudentVerificationStats(unified, new Date('2026-12-12T12:00:00Z'));
  assert.equal(stats.verified, 2);
  assert.equal(stats.unverified, INITIAL_STUDENTS.length + 1 - 2);
  assert.equal(stats.total, stats.verified + stats.unverified);
  assert.equal(stats.suspended, 1);
  assert.ok(stats.recentlyRegistered >= 1);

  // Newly registered student starts UNVERIFIED
  assert.equal(normalizeVerificationStatus(newlyReg), VERIFICATION_STATUS.UNVERIFIED);

  // 5-7: Search by name, email, and USN
  assert.equal(
    filterAndSortStudentVerification(unified, { searchTerm: 'Anika' }).length,
    1
  );
  assert.equal(
    filterAndSortStudentVerification(unified, { searchTerm: 'meera.iyer@vistara.edu.in' })[0].id,
    'stu-meera-iyer'
  );
  assert.equal(
    filterAndSortStudentVerification(unified, { searchTerm: '1ip23cs045' })[0].id,
    newlyReg.id
  );

  // 8-11: Branch, graduation year, verification, and account status filters
  assert.equal(CAMPUS_BRANCHES.length, 13);
  const csVerified = filterAndSortStudentVerification(unified, {
    branchFilter: 'CS&E',
    verificationFilter: VERIFICATION_STATUS.VERIFIED,
  });
  assert.equal(csVerified.length, 1);
  assert.equal(csVerified[0].id, 'stu-kabir-sharma');

  const yearOptions = extractStudentYearOptions(studentRows);
  assert.ok(yearOptions.includes('2027'));
  assert.ok(yearOptions.includes('4th Year B.E'));
  const yr2027 = filterAndSortStudentVerification(unified, { yearFilter: '2027' });
  assert.equal(yr2027.length, 1);
  assert.equal(getStudentYearDisplay(yr2027[0]), '2027');

  const suspendedStudents = filterAndSortStudentVerification(unified, {
    statusFilter: ACCOUNT_STATUS.SUSPENDED,
  });
  assert.equal(suspendedStudents.length, 1);
  assert.equal(suspendedStudents[0].id, 'stu-zoya-khan');

  // 12: Sorting & pagination clamping
  const asc = filterAndSortStudentVerification(unified, { sortBy: 'name-asc' });
  const desc = filterAndSortStudentVerification(unified, { sortBy: 'name-desc' });
  assert.equal(asc[0].id, desc[desc.length - 1].id);

  const page1 = paginateUsers(studentRows, 1, 8);
  assert.equal(page1.items.length, 8);
  assert.equal(page1.totalPages, 2);
});

test('Phase 10 cases 13-21: Verify, Mark Unverified, Bulk Verify/Unverify, User Management consistency & Independence Rules', () => {
  const h = makeStudentHarness();

  // 13. Verify a student
  h.applyVerification('stu-kabir-sharma', VERIFICATION_STATUS.VERIFIED, 'USN matched');
  let unified = h.getUnifiedUsers();
  let kabir = unified.find((u) => u.id === 'stu-kabir-sharma');
  assert.equal(kabir.verificationStatus, VERIFICATION_STATUS.VERIFIED);
  assert.equal(kabir.verifiedBy.name, 'Vistara Chief Admin');
  assert.equal(kabir.verificationReason, 'USN matched');
  // Verification does not change role or accountStatus
  assert.equal(kabir.role, 'student');
  assert.equal(kabir.accountStatus, ACCOUNT_STATUS.ACTIVE);

  // 18. Shared User Management data source sees exact same verification status
  const umStudent = buildUnifiedUsersList({ students: h.getStudents() }).find(
    (u) => u.id === 'stu-kabir-sharma'
  );
  assert.equal(umStudent.verificationStatus, VERIFICATION_STATUS.VERIFIED);

  // 21. Suspending a verified student preserves VERIFIED status; marking UNVERIFIED preserves ACTIVE status
  h.suspendStudent('stu-kabir-sharma', 'Temporary review');
  kabir = h.getUnifiedUsers().find((u) => u.id === 'stu-kabir-sharma');
  assert.equal(kabir.accountStatus, ACCOUNT_STATUS.SUSPENDED);
  assert.equal(kabir.verificationStatus, VERIFICATION_STATUS.VERIFIED);

  // 14. Mark student unverified preserves profile/account without suspending
  h.applyVerification('stu-meera-iyer', VERIFICATION_STATUS.VERIFIED);
  h.applyVerification('stu-meera-iyer', VERIFICATION_STATUS.UNVERIFIED, 'Needs transcript update');
  const meera = h.getUnifiedUsers().find((u) => u.id === 'stu-meera-iyer');
  assert.equal(meera.verificationStatus, VERIFICATION_STATUS.UNVERIFIED);
  assert.equal(meera.accountStatus, ACCOUNT_STATUS.ACTIVE);
  assert.equal(meera.verificationReason, 'Needs transcript update');

  // 15 & 16. Bulk verify & unverify ignore non-student IDs cleanly and update only matched students
  const verifiedCount = h.applyVerification(
    ['stu-devansh-verma', 'stu-rahul-verma', 'alm-aarav-mehta', 'com-systems-guild'],
    VERIFICATION_STATUS.VERIFIED,
    'Batch registrar check'
  );
  assert.equal(verifiedCount, 2);
  assert.equal(
    h.getUnifiedUsers().find((u) => u.id === 'stu-devansh-verma').verificationStatus,
    VERIFICATION_STATUS.VERIFIED
  );
  assert.equal(
    h.getUnifiedUsers().find((u) => u.id === 'stu-rahul-verma').verificationStatus,
    VERIFICATION_STATUS.VERIFIED
  );
  // Alumni record remained untouched
  assert.equal('verificationStatus' in h.getAlumni()[0], false);

  const unverifiedCount = h.applyVerification(
    ['stu-devansh-verma', 'stu-rahul-verma'],
    VERIFICATION_STATUS.UNVERIFIED
  );
  assert.equal(unverifiedCount, 2);
  assert.equal(
    h.getUnifiedUsers().find((u) => u.id === 'stu-devansh-verma').verificationStatus,
    VERIFICATION_STATUS.UNVERIFIED
  );

  // Activity log recorded
  assert.equal(h.getActivityLogs()[0].actionType, 'BULK_STUDENT_UNVERIFIED');
  assert.equal(h.getActivityLogs()[1].actionType, 'BULK_STUDENT_VERIFIED');
});

test('17 & 19-20 & Scope Guard: Registration, open login for unverified students, and unimplemented modules remain placeholders', () => {
  const appCtx = readSource('src/context/AppDataContext.jsx');
  const adminDash = readSource('src/pages/AdminDashboardPage.jsx');
  const detailModal = readSource('src/components/admin/StudentVerificationDetailModal.jsx');
  const svPanel = readSource('src/components/admin/StudentVerificationPanel.jsx');
  const svConfirm = readSource('src/components/admin/StudentVerificationConfirmModal.jsx');

  // Unverified students are NEVER blocked on loginAsRole
  assert.equal(/verificationStatus.*throw|UNVERIFIED.*Access denied/i.test(appCtx), false);

  // StudentVerificationDetailModal shows Personal, Academic, Platform sections and zero secrets
  assert.ok(detailModal.includes('Personal Information'));
  assert.ok(detailModal.includes('Academic Information'));
  assert.ok(detailModal.includes('Platform &amp; Verification Information'));
  assert.equal(/passwordHash|passwordSalt/i.test(detailModal), false);

  // No alert() in Student Verification components
  assert.equal(/\balert\s*\(/i.test(svPanel), false);
  assert.equal(/\balert\s*\(/i.test(svConfirm), false);

  // StudentVerificationPanel mounted in AdminDashboardPage while DirectMessages remains placeholder
  assert.ok(adminDash.includes('<StudentVerificationPanel />'));
  assert.equal(/DirectMessagesPanel/i.test(adminDash), false);
});

test('StudentVerificationPanel exposes Delete beside Verify/Unverify, reuses UserActionConfirmModal, and calls softDeleteUser safely', () => {
  const svPanel = readSource('src/components/admin/StudentVerificationPanel.jsx');
  const confirmModal = readSource('src/components/admin/UserActionConfirmModal.jsx');

  // Delete button rendered per row beside Verify/Mark Unverified
  assert.ok(svPanel.includes('className="btn btn-danger um-action-btn"'));
  assert.ok(svPanel.includes('onClick={() => setPendingDeleteStudent(student)}'));
  assert.ok(svPanel.includes('aria-label={`Delete ${student.name}`}'));

  // Reuses UserActionConfirmModal with actionType="delete" and 5-char reason validation
  assert.ok(svPanel.includes("import { UserActionConfirmModal } from './UserActionConfirmModal';"));
  assert.ok(svPanel.includes('<UserActionConfirmModal'));
  assert.ok(svPanel.includes('actionType="delete"'));
  assert.ok(svPanel.includes('user={pendingDeleteStudent}'));
  assert.ok(confirmModal.includes('isDelete && trimmed.length < 5'));

  // Calls adminService.softDeleteUser with in-flight guard, refreshes list/counts, and handles last-item page step-back
  assert.ok(svPanel.includes('if (!pendingDeleteStudent || isMutating) return;'));
  assert.ok(svPanel.includes('await adminService.softDeleteUser(target.id, reason);'));
  assert.ok(svPanel.includes('if (studentUsers.length === 1 && page > 1)'));
  assert.ok(svPanel.includes('setPage((p) => Math.max(1, p - 1));'));
  assert.ok(svPanel.includes('await loadStudents();'));

  // Existing verification actions remain intact
  assert.ok(svPanel.includes("setPendingConfirm({ actionType: 'verify', students: [student] })"));
  assert.ok(svPanel.includes("setPendingConfirm({ actionType: 'unverify', students: [student] })"));
});
