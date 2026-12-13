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
import { generateSaltHex, hashAdminPassword } from '../src/utils/adminAuth.js';
import {
  ACCOUNT_STATUS,
  buildUnifiedUsersList,
  checkAdminAccountGuard,
  computeUserManagementStats,
  filterAndSortUsers,
  normalizeUserRecord,
  paginateUsers,
  validateUserForm,
} from '../src/utils/userManagement.js';

const ROOT_DIR = process.cwd();

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

async function buildSampleSeed() {
  const salt = generateSaltHex(16);
  const hash = await hashAdminPassword('AdminSecret#123', salt);
  const adminAccounts = [
    {
      id: 'adm-primary',
      name: 'Vistara Chief Admin',
      email: 'admin@vistara.edu.in',
      role: 'admin',
      roleLabel: 'Administrator',
      department: 'Campus Administration',
      passwordSalt: salt,
      passwordHash: hash,
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
    },
    {
      id: 'adm-secondary',
      name: 'Co-Admin Desk',
      email: 'coadmin@vistara.edu.in',
      role: 'admin',
      roleLabel: 'Administrator',
      department: 'Campus Administration',
      passwordSalt: salt,
      passwordHash: hash,
      accountStatus: ACCOUNT_STATUS.ACTIVE,
      createdAt: '2026-12-02',
      updatedAt: '2026-12-02',
    },
  ];
  return {
    students: INITIAL_STUDENTS,
    alumni: INITIAL_ALUMNI,
    communities: INITIAL_COMMUNITIES,
    adminAccounts,
  };
}

test('1-2. Normalization across all 4 roles strips secrets and computes live KPI statistics accurately', async () => {
  const seed = await buildSampleSeed();
  const users = buildUnifiedUsersList(seed);

  assert.equal(
    users.length,
    INITIAL_STUDENTS.length +
      INITIAL_ALUMNI.length +
      INITIAL_COMMUNITIES.length +
      seed.adminAccounts.length
  );

  const adminView = users.find((u) => u.id === 'adm-primary');
  assert.ok(adminView);
  assert.equal(adminView.roleDisplay, 'ADMIN');
  assert.equal('passwordHash' in adminView, false);
  assert.equal('passwordSalt' in adminView, false);

  const alumniView = users.find((u) => u.id === 'alm-aarav-mehta');
  assert.equal(alumniView.role, 'alumni');
  assert.equal(alumniView.roleDisplay, 'ALUMNI');
  assert.equal(alumniView.jobRole, 'Senior Backend Engineer');
  assert.equal(alumniView.graduationYear, '2020');

  const stats = computeUserManagementStats(users);
  assert.deepEqual(stats, {
    total: users.length,
    students: INITIAL_STUDENTS.length,
    alumni: INITIAL_ALUMNI.length,
    communities: INITIAL_COMMUNITIES.length,
    admins: 2,
    suspended: 0,
  });

  // Suspending one student updates suspended count immediately
  const modified = users.map((u) =>
    u.id === 'stu-kabir-sharma' ? { ...u, accountStatus: ACCOUNT_STATUS.SUSPENDED } : u
  );
  const statsAfterSuspend = computeUserManagementStats(modified);
  assert.equal(statsAfterSuspend.suspended, 1);
  assert.equal(statsAfterSuspend.students, INITIAL_STUDENTS.length);
});

test('3-8. Search, role filtering, 13-branch filtering, status filtering, sorting, and pagination work together', async () => {
  const seed = await buildSampleSeed();
  const baseUsers = buildUnifiedUsersList(seed).map((u) =>
    u.id === 'stu-zoya-khan'
      ? { ...u, accountStatus: ACCOUNT_STATUS.SUSPENDED }
      : u
  );

  assert.equal(CAMPUS_BRANCHES.length, 13);

  // Search by name and email
  const byName = filterAndSortUsers(baseUsers, { searchTerm: 'Kabir' });
  assert.ok(byName.some((u) => u.id === 'stu-kabir-sharma'));
  const byEmail = filterAndSortUsers(baseUsers, { searchTerm: 'aarav.mehta@vistara.edu.in' });
  assert.equal(byEmail.length, 1);
  assert.equal(byEmail[0].id, 'alm-aarav-mehta');

  // Role filter for all 4 roles
  assert.equal(
    filterAndSortUsers(baseUsers, { roleFilter: 'student' }).length,
    INITIAL_STUDENTS.length
  );
  assert.equal(
    filterAndSortUsers(baseUsers, { roleFilter: 'alumni' }).length,
    INITIAL_ALUMNI.length
  );
  assert.equal(
    filterAndSortUsers(baseUsers, { roleFilter: 'community' }).length,
    INITIAL_COMMUNITIES.length
  );
  assert.equal(filterAndSortUsers(baseUsers, { roleFilter: 'admin' }).length, 2);

  // Branch filter works with actual 13 branch codes
  const csResults = filterAndSortUsers(baseUsers, { branchFilter: 'CS&E' });
  assert.ok(csResults.length > 0);
  assert.ok(
    csResults.every((u) => u.department.toLowerCase().includes('computer science & engineering'))
  );

  // Status filter
  const suspendedOnly = filterAndSortUsers(baseUsers, { statusFilter: ACCOUNT_STATUS.SUSPENDED });
  assert.equal(suspendedOnly.length, 1);
  assert.equal(suspendedOnly[0].id, 'stu-zoya-khan');

  // Combined search + role + branch filter
  const combined = filterAndSortUsers(baseUsers, {
    searchTerm: 'sharma',
    roleFilter: 'student',
    branchFilter: 'CS&E',
    statusFilter: ACCOUNT_STATUS.ACTIVE,
  });
  assert.ok(combined.length >= 2);
  assert.ok(combined.every((u) => u.role === 'student'));

  // Sorting (newest, oldest, name-asc, name-desc)
  const nameAsc = filterAndSortUsers(baseUsers, { sortBy: 'name-asc' });
  const nameDesc = filterAndSortUsers(baseUsers, { sortBy: 'name-desc' });
  assert.equal(nameAsc[0].id, nameDesc[nameDesc.length - 1].id);

  const newest = filterAndSortUsers(baseUsers, { sortBy: 'newest' });
  const oldest = filterAndSortUsers(baseUsers, { sortBy: 'oldest' });
  assert.ok(newest[0].joinedAt >= newest[newest.length - 1].joinedAt);
  assert.ok(oldest[0].joinedAt <= oldest[oldest.length - 1].joinedAt);

  // Pagination & automatic clamping when filter reduces items
  const page1 = paginateUsers(baseUsers, 1, 8);
  assert.equal(page1.items.length, 8);
  assert.equal(page1.totalPages, Math.ceil(baseUsers.length / 8));
  const clamped = paginateUsers(byEmail, 4, 8);
  assert.equal(clamped.currentPage, 1);
  assert.equal(clamped.items.length, 1);
});

test('9-10. Add/Edit form validation requires explicit role, role-specific fields, strong admin password, and prevents duplicate emails', async () => {
  const seed = await buildSampleSeed();
  const users = buildUnifiedUsersList(seed);

  // Missing explicit role & required fields
  const emptyErrors = validateUserForm(
    { role: '', name: '', email: 'bad-email' },
    { mode: 'create', existingUsers: users }
  );
  assert.ok(emptyErrors.role);
  assert.ok(emptyErrors.name);
  assert.ok(emptyErrors.email);

  // Duplicate email across roles is rejected
  const dupErrors = validateUserForm(
    {
      role: 'student',
      name: 'Clone Student',
      email: 'AARAV.MEHTA@vistara.edu.in',
      department: 'Computer Science & Engineering',
      graduationYear: '2027',
    },
    { mode: 'create', existingUsers: users }
  );
  assert.ok(/already exists/i.test(dupErrors.email));

  // Admin creation requires >= 8 char password & matching confirmation
  const weakAdminErr = validateUserForm(
    {
      role: 'admin',
      name: 'New Admin',
      email: 'newadmin@vistara.edu.in',
      password: '123',
      confirmPassword: '456',
    },
    { mode: 'create', existingUsers: users, requireAdminPassword: true }
  );
  assert.ok(weakAdminErr.password);
  assert.ok(weakAdminErr.confirmPassword);

  // Valid Alumni passes cleanly
  const validAlumni = validateUserForm(
    {
      role: 'alumni',
      name: 'Meghana Hegde',
      email: 'meghana.hegde@vistara.edu.in',
      department: 'Computer Science & Engineering',
      graduationYear: '2021',
      jobRole: 'Product Engineer',
      company: 'Stripe',
    },
    { mode: 'create', existingUsers: users }
  );
  assert.deepEqual(validAlumni, {});
});

test('16-17. Admin safety guards block deleting or suspending the current admin or the last active admin', async () => {
  const seed = await buildSampleSeed();
  const users = buildUnifiedUsersList(seed);
  const currentUser = normalizeUserRecord(seed.adminAccounts[0], 'admin');
  const secondaryAdmin = normalizeUserRecord(seed.adminAccounts[1], 'admin');
  const student = normalizeUserRecord(INITIAL_STUDENTS[0], 'student');

  // Cannot deactivate or suspend own currently signed-in account
  const selfGuard = checkAdminAccountGuard({
    targetUser: currentUser,
    currentUser,
    allUsers: users,
    actionLabel: 'deactivate',
  });
  assert.equal(selfGuard.allowed, false);
  assert.ok(/own currently signed-in/i.test(selfGuard.reason));

  // Can deactivate secondary admin when 2 active admins exist
  const secondaryGuard = checkAdminAccountGuard({
    targetUser: secondaryAdmin,
    currentUser,
    allUsers: users,
    actionLabel: 'deactivate',
  });
  assert.equal(secondaryGuard.allowed, true);

  // If only 1 active admin remains (even acted on by another session or system check), block removal
  const singleAdminPool = users.filter((u) => u.id !== 'adm-secondary');
  const lastAdminGuard = checkAdminAccountGuard({
    targetUser: currentUser,
    currentUser: { id: 'system-check' },
    allUsers: singleAdminPool,
    actionLabel: 'deactivate',
  });
  assert.equal(lastAdminGuard.allowed, false);
  assert.ok(/last active administrator/i.test(lastAdminGuard.reason));

  // Students can always be suspended/deactivated
  const studentGuard = checkAdminAccountGuard({
    targetUser: student,
    currentUser,
    allUsers: users,
    actionLabel: 'suspend',
  });
  assert.equal(studentGuard.allowed, true);
});

test('18-19. Scope guard: User Management mounted in AdminDashboardPage while other 11 modules stay placeholders and no Coordinator role leaked', () => {
  const adminDashboard = readSource('src/pages/AdminDashboardPage.jsx');
  const userPanel = readSource('src/components/admin/UserManagementPanel.jsx');
  const userForm = readSource('src/components/admin/UserFormModal.jsx');
  const userUtils = readSource('src/utils/userManagement.js');

  assert.ok(adminDashboard.includes('<UserManagementPanel />'));
  assert.ok(adminDashboard.includes('Module Placeholder'));

  // No alert() in any User Management module files
  assert.equal(/\balert\s*\(/i.test(userPanel), false);
  assert.equal(/\balert\s*\(/i.test(userForm), false);

  // COORDINATOR role must not be reintroduced in User Management roles
  assert.equal(/'coordinator'|"coordinator"/i.test(userUtils), false);

  // Password secrets must never be stored as plaintext or rendered in detail view
  const detailModal = readSource('src/components/admin/UserDetailModal.jsx');
  assert.equal(/passwordHash|passwordSalt/i.test(detailModal), false);
});
