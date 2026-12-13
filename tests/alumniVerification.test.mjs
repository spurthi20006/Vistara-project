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
  ALUMNI_VERIFICATION_STATUS,
  computeAlumniVerificationStats,
  extractAlumniYearOptions,
  filterAndSortAlumniVerification,
  getSubmittedVerificationInfo,
  isAlumniApproved,
  normalizeAlumniVerificationStatus,
} from '../src/utils/alumniVerification.js';

const ROOT_DIR = process.cwd();

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function createAlumniHarness() {
  let alumni = INITIAL_ALUMNI.map((a) => ({ ...a }));
  const activityLogs = [];
  let currentUser = null;
  const adminActor = {
    id: 'adm-primary',
    name: 'Vistara Chief Admin',
    email: 'admin@vistara.edu.in',
  };

  const registerAlumnus = ({
    name,
    email,
    department,
    graduationYear,
    company = 'Stripe',
    jobRole = 'Staff Engineer',
    usn = '',
    linkedinUrl = '',
    verificationNote = '',
  }) => {
    const newAlumnus = {
      id: `usr-${Date.now()}`,
      name: name.trim(),
      email: email.trim(),
      role: jobRole,
      jobRole,
      company,
      location: 'Bengaluru',
      usn: usn.toUpperCase(),
      department,
      graduationYear,
      linkedinUrl,
      verificationNote,
      submittedAt: '2026-12-12',
      verificationStatus: ALUMNI_VERIFICATION_STATUS.PENDING,
      verifiedAt: '',
      verifiedBy: null,
      verificationReason: '',
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      createdAt: '2026-12-12',
      updatedAt: '2026-12-12',
    };
    alumni = [newAlumnus, ...alumni];
    currentUser = { ...newAlumnus, role: 'alumni' };
    return newAlumnus;
  };

  const decideVerification = (alumniId, nextStatus, reason = '') => {
    const target = alumni.find((a) => a.id === alumniId && !a.deletedAt);
    if (!target) throw new Error('Target alumni application not found.');
    const patch = {
      verificationStatus: nextStatus,
      verifiedAt: '2026-12-12T16:00:00.000Z',
      verifiedBy: adminActor,
      verificationReason: reason.trim(),
      updatedAt: '2026-12-12',
    };
    alumni = alumni.map((a) => (a.id === alumniId ? { ...a, ...patch } : a));
    if (currentUser?.id === alumniId) {
      currentUser = { ...currentUser, ...patch };
    }
    activityLogs.unshift({
      actionType:
        nextStatus === ALUMNI_VERIFICATION_STATUS.APPROVED
          ? 'ALUMNI_APPROVED'
          : 'ALUMNI_REJECTED',
      targetId: alumniId,
      reason: reason.trim(),
    });
    return alumni.find((a) => a.id === alumniId);
  };

  const getUnified = () =>
    buildUnifiedUsersList({
      students: INITIAL_STUDENTS,
      alumni,
      communities: INITIAL_COMMUNITIES,
      adminAccounts: [],
    });

  return {
    getAlumni: () => alumni,
    getCurrentUser: () => currentUser,
    getActivityLogs: () => activityLogs,
    registerAlumnus,
    decideVerification,
    getUnified,
  };
}

test('Alumni registration initializes PENDING verification and preserves submitted application info', () => {
  const h = createAlumniHarness();
  const created = h.registerAlumnus({
    name: 'Nikhil Rao',
    email: 'nikhil.rao@vistara.edu.in',
    department: 'Computer Science & Engineering',
    graduationYear: '2019',
    company: 'Atlassian',
    jobRole: 'Principal Engineer',
    usn: '1IP15CS044',
    linkedinUrl: 'https://www.linkedin.com/in/nikhil-rao',
    verificationNote: 'Convocation roll #2019-CS-044',
  });

  assert.equal(normalizeAlumniVerificationStatus(created), ALUMNI_VERIFICATION_STATUS.PENDING);
  assert.equal(isAlumniApproved(created), false);

  const submitted = getSubmittedVerificationInfo(created);
  assert.ok(submitted.includes('USN: 1IP15CS044'));
  assert.ok(submitted.includes('LinkedIn Profile'));
  assert.ok(submitted.includes('Convocation roll #2019-CS-044'));

  const stats = computeAlumniVerificationStats(h.getAlumni());
  assert.equal(stats.total, INITIAL_ALUMNI.length + 1);
  assert.equal(stats.pending, INITIAL_ALUMNI.length + 1);
  assert.equal(stats.approved, 0);
  assert.equal(stats.rejected, 0);
});

test('Admin Approve and Reject update verification status consistently across Alumni list, session, and User Management', () => {
  const h = createAlumniHarness();
  const reg = h.registerAlumnus({
    name: 'Meghana Hegde',
    email: 'meghana.hegde@vistara.edu.in',
    department: 'Information Science & Engineering',
    graduationYear: '2021',
    company: 'Stripe',
    jobRole: 'Product Engineer',
  });

  // Approve registrant
  const approved = h.decideVerification(
    reg.id,
    ALUMNI_VERIFICATION_STATUS.APPROVED,
    'Confirmed 2021 IS&E cohort'
  );
  assert.equal(approved.verificationStatus, ALUMNI_VERIFICATION_STATUS.APPROVED);
  assert.equal(isAlumniApproved(approved), true);
  assert.equal(h.getCurrentUser().verificationStatus, ALUMNI_VERIFICATION_STATUS.APPROVED);

  // Reject another seed alumnus without deleting account
  const rejected = h.decideVerification(
    'alm-aarav-mehta',
    ALUMNI_VERIFICATION_STATUS.REJECTED,
    'Additional employment verification needed'
  );
  assert.equal(rejected.verificationStatus, ALUMNI_VERIFICATION_STATUS.REJECTED);
  assert.equal(isAlumniApproved(rejected), false);
  assert.equal(h.getAlumni().some((a) => a.id === 'alm-aarav-mehta'), true);

  // Stats match Approved + Rejected + Pending === Total
  const unifiedAlumni = h.getUnified().filter((u) => u.role === 'alumni');
  const stats = computeAlumniVerificationStats(unifiedAlumni);
  assert.equal(stats.approved, 1);
  assert.equal(stats.rejected, 1);
  assert.equal(stats.pending, INITIAL_ALUMNI.length - 1);
  assert.equal(stats.total, stats.pending + stats.approved + stats.rejected);

  // User Management sees identical statuses
  assert.equal(
    unifiedAlumni.find((u) => u.id === reg.id).verificationStatus,
    ALUMNI_VERIFICATION_STATUS.APPROVED
  );
  assert.equal(
    unifiedAlumni.find((u) => u.id === 'alm-aarav-mehta').verificationStatus,
    ALUMNI_VERIFICATION_STATUS.REJECTED
  );

  // Filtering & Search & Pagination
  assert.equal(CAMPUS_BRANCHES.length, 13);
  const approvedOnly = filterAndSortAlumniVerification(unifiedAlumni, {
    verificationFilter: ALUMNI_VERIFICATION_STATUS.APPROVED,
  });
  assert.equal(approvedOnly.length, 1);
  assert.equal(approvedOnly[0].id, reg.id);

  const byCompany = filterAndSortAlumniVerification(unifiedAlumni, {
    searchTerm: 'Stripe',
  });
  assert.equal(byCompany.length, 1);

  const yearOptions = extractAlumniYearOptions(unifiedAlumni);
  assert.ok(yearOptions.includes('2021'));

  const page1 = paginateUsers(unifiedAlumni, 1, 8);
  assert.equal(page1.items.length, 8);
  assert.equal(page1.totalPages, 2);

  // Audit activity logs
  assert.equal(h.getActivityLogs()[0].actionType, 'ALUMNI_REJECTED');
  assert.equal(h.getActivityLogs()[1].actionType, 'ALUMNI_APPROVED');
});

test('UI wiring uses shared AlumniVerificationBadge, keeps only APPROVED verified, and leaves Community Requests untouched', () => {
  const badgeComp = readSource('src/components/AlumniVerificationBadge.jsx');
  const alumniPage = readSource('src/pages/AlumniPage.jsx');
  const detailPage = readSource('src/pages/ProfileDetailPage.jsx');
  const myProfile = readSource('src/pages/MyProfilePage.jsx');
  const registerPage = readSource('src/pages/RegisterPage.jsx');
  const adminDash = readSource('src/pages/AdminDashboardPage.jsx');

  // Badge renders checkmark verified badge strictly for APPROVED
  assert.ok(badgeComp.includes('ALUMNI_VERIFICATION_STATUS.APPROVED'));
  assert.ok(badgeComp.includes('if (!showNonApproved)'));

  // Profiles consume centralized AlumniVerificationBadge rather than hardcoding
  assert.ok(alumniPage.includes('AlumniVerificationBadge'));
  assert.ok(detailPage.includes('AlumniVerificationBadge'));
  assert.ok(myProfile.includes('AlumniVerificationBadge'));

  // RegisterPage supports alumni fields & initial pending status notice
  assert.ok(registerPage.includes('PENDING'));

  // AdminDashboardPage mounts AlumniVerificationPanel & leaves DirectMessages as placeholder
  assert.ok(adminDash.includes('<AlumniVerificationPanel />'));
  assert.equal(/DirectMessagesPanel/i.test(adminDash), false);
});
