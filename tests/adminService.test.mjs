import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createAdminService, formatAuditDetails } from '../src/services/adminService.js';
import { apiRequest } from '../src/services/apiClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

test('adminService user management endpoints map params, payloads, and responses', async () => {
  const calls = [];
  const sampleSummary = {
    id: 'user-1',
    supabaseUserId: 'sub-1',
    email: 'aarav@biet.edu',
    fullName: 'Aarav Rao',
    role: 'STUDENT',
    accountStatus: 'ACTIVE',
    avatarUrl: null,
    branchCode: 'CS&E',
    verificationStatus: 'VERIFIED',
    deletedAt: null,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
  };
  const sampleDetail = {
    ...sampleSummary,
    studentProfile: {
      branchCode: 'CS&E',
      branchName: 'Computer Science & Engineering',
      academicYear: '3rd Year B.E',
      graduationYear: 2027,
      usn: '4BD23CS001',
      verificationStatus: 'VERIFIED',
    },
  };

  const service = createAdminService({
    async get(reqPath, options) {
      calls.push({ method: 'GET', reqPath, options });
      if (reqPath === '/admin/users') {
        return {
          content: [sampleSummary],
          page: 0,
          size: 8,
          totalElements: 1,
          totalPages: 1,
          stats: {
            totalUsers: 1,
            activeUsers: 1,
            suspendedUsers: 0,
            students: 1,
            alumni: 0,
            communities: 0,
            admins: 0,
          },
        };
      }
      return sampleDetail;
    },
    async post(reqPath, body) {
      calls.push({ method: 'POST', reqPath, body });
      return sampleDetail;
    },
    async put(reqPath, body) {
      calls.push({ method: 'PUT', reqPath, body });
      return sampleDetail;
    },
    async patch(reqPath, body) {
      calls.push({ method: 'PATCH', reqPath, body });
      return { ...sampleDetail, accountStatus: body.accountStatus };
    },
    async delete(reqPath, options) {
      calls.push({ method: 'DELETE', reqPath, options });
      return null;
    },
  });

  const list = await service.listUsers({
    search: 'aarav',
    role: 'student',
    status: 'ACTIVE',
    page: 0,
    size: 8,
  });
  assert.equal(list.content[0].name, 'Aarav Rao');
  assert.equal(list.content[0].department, 'Computer Science & Engineering');
  assert.equal(list.stats.students, 1);

  const detail = await service.getUserDetail('user-1');
  assert.equal(detail.usn, '4BD23CS001');

  await service.createUser({
    name: 'Aarav Rao',
    email: 'aarav@biet.edu',
    role: 'student',
    password: 'Password123!',
    department: 'Computer Science & Engineering',
    year: '3rd Year B.E',
    graduationYear: '2027',
    usn: '4bd23cs001',
  });

  await service.updateUser('user-1', {
    name: 'Aarav Rao',
    role: 'student',
    department: 'Computer Science & Engineering',
    year: '4th Year B.E',
    graduationYear: '2027',
    usn: '4bd23cs001',
  });

  const suspended = await service.updateUserStatus('user-1', {
    accountStatus: 'SUSPENDED',
    reason: 'Policy violation',
  });
  assert.equal(suspended.accountStatus, 'SUSPENDED');

  await service.softDeleteUser('user-1', 'Graduated');

  assert.deepEqual(calls[0], {
    method: 'GET',
    reqPath: '/admin/users',
    options: {
      params: {
        page: 0,
        size: 8,
        includeDeleted: false,
        search: 'aarav',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
    },
  });
  assert.equal(calls[2].body.branchCode, 'CS&E');
  assert.equal(calls[2].body.usn, '4BD23CS001');
  assert.equal(calls[4].reqPath, '/admin/users/user-1/status');
  assert.deepEqual(calls[5], {
    method: 'DELETE',
    reqPath: '/admin/users/user-1',
    options: { body: { reason: 'Graduated' } },
  });
});

test('adminService student and alumni verification endpoints handle single, bulk, and errors', async () => {
  const calls = [];
  const service = createAdminService({
    async get(reqPath, options) {
      calls.push({ method: 'GET', reqPath, options });
      if (reqPath === '/admin/student-verifications') {
        return {
          content: [{
            userId: 'stu-1',
            fullName: 'Kabir',
            email: 'kabir@biet.edu',
            usn: '4BD23CS002',
            branchCode: 'CS&E',
            branchName: 'Computer Science & Engineering',
            academicYear: '3rd Year B.E',
            graduationYear: 2027,
            verificationStatus: 'UNVERIFIED',
            accountStatus: 'ACTIVE',
          }],
          page: 0,
          size: 8,
          totalElements: 1,
          totalPages: 1,
          stats: { total: 1, verified: 0, unverified: 1 },
        };
      }
      return {
        content: [{
          userId: 'alm-1',
          fullName: 'Priya',
          email: 'priya@biet.edu',
          branchCode: 'IS&E',
          branchName: 'Information Science & Engineering',
          graduationYear: 2021,
          company: 'CloudScale',
          jobRole: 'Architect',
          verificationStatus: 'PENDING',
          accountStatus: 'ACTIVE',
        }],
        page: 0,
        size: 8,
        totalElements: 1,
        totalPages: 1,
        stats: { total: 1, pending: 1, approved: 0, rejected: 0 },
      };
    },
    async patch(reqPath, body) {
      calls.push({ method: 'PATCH', reqPath, body });
      return { userId: reqPath.split('/').pop(), verificationStatus: body.verificationStatus || 'APPROVED' };
    },
    async post(reqPath, body) {
      calls.push({ method: 'POST', reqPath, body });
      return { updatedCount: body.userIds.length, verificationStatus: body.verificationStatus };
    },
  });

  const stuList = await service.listStudentVerifications({
    branchCode: 'Computer Science & Engineering',
    status: 'UNVERIFIED',
    page: 0,
    size: 8,
  });
  assert.equal(stuList.content[0].id, 'stu-1');
  assert.equal(calls[0].options.params.branchCode, 'CS&E');

  await service.updateStudentVerification('stu-1', {
    verificationStatus: 'VERIFIED',
    reason: 'Checked USN',
  });
  await service.bulkUpdateStudentVerifications({
    userIds: ['stu-1', 'stu-2'],
    verificationStatus: 'VERIFIED',
    reason: 'Batch check',
  });

  const almList = await service.listAlumniVerifications({ status: 'PENDING', page: 0, size: 8 });
  assert.equal(almList.content[0].id, 'alm-1');

  await service.updateAlumniVerification('alm-1', {
    action: 'REJECT',
    reason: 'Missing LinkedIn proof',
  });
  assert.deepEqual(calls[4], {
    method: 'PATCH',
    reqPath: '/admin/alumni-verifications/alm-1',
    body: { action: 'REJECT', reason: 'Missing LinkedIn proof' },
  });

  const errorService = createAdminService({
    async get() {
      throw Object.assign(new Error('Forbidden'), { status: 403 });
    },
  });
  await assert.rejects(() => errorService.listUsers(), (err) => err.status === 403);
});

test('Admin panels use adminService and AppDataContext no longer exposes mock admin arrays', () => {
  const umPanel = fs.readFileSync(path.join(ROOT_DIR, 'src/components/admin/UserManagementPanel.jsx'), 'utf8');
  const svPanel = fs.readFileSync(path.join(ROOT_DIR, 'src/components/admin/StudentVerificationPanel.jsx'), 'utf8');
  const avPanel = fs.readFileSync(path.join(ROOT_DIR, 'src/components/admin/AlumniVerificationPanel.jsx'), 'utf8');
  const appData = fs.readFileSync(path.join(ROOT_DIR, 'src/context/AppDataContext.jsx'), 'utf8');

  for (const panel of [umPanel, svPanel, avPanel]) {
    assert.match(panel, /adminService/);
    assert.doesNotMatch(panel, /adminUsers|adminActivityLogs|vistara-admin-activity-v1/);
  }
  assert.doesNotMatch(appData, /useLocalStorage\(\s*ADMIN_ACTIVITY_STORAGE_KEY/);
});

test('adminService listAuditLogs sends filters, pagination, and maps AuditLogDto safely', async () => {
  const calls = [];
  const service = createAdminService({
    async get(reqPath, options) {
      calls.push({ reqPath, options });
      return {
        content: [
          {
            id: 'log-1',
            actionType: 'USER_SUSPENDED',
            adminUserId: 'adm-1',
            adminName: 'Vistara Admin',
            adminEmail: 'admin@vistara.edu.in',
            targetEntityType: 'APP_USER',
            targetId: 'usr-1',
            targetEmail: 'student@biet.edu',
            targetRole: 'STUDENT',
            reason: 'Policy review',
            details: { accountStatus: 'SUSPENDED', token: 'secret-should-redact' },
            createdAt: '2026-12-17T06:00:00Z',
          },
        ],
        number: 1,
        size: 20,
        totalElements: 25,
        totalPages: 2,
      };
    },
  });

  const pageResult = await service.listAuditLogs({
    actionType: 'USER_SUSPENDED',
    search: 'student@biet.edu',
    page: 1,
    size: 20,
  });

  assert.deepEqual(calls, [
    {
      reqPath: '/admin/audit-logs',
      options: {
        params: {
          page: 1,
          size: 20,
          actionType: 'USER_SUSPENDED',
          search: 'student@biet.edu',
        },
      },
    },
  ]);
  assert.equal(pageResult.page, 1);
  assert.equal(pageResult.totalElements, 25);
  assert.equal(pageResult.totalPages, 2);
  assert.equal(pageResult.content[0].actionType, 'USER_SUSPENDED');

  // formatAuditDetails handles null, empty, malformed strings, and redacts sensitive keys
  assert.equal(formatAuditDetails(null), 'No additional details recorded.');
  assert.equal(formatAuditDetails({}), 'No additional details recorded.');
  assert.equal(formatAuditDetails('{not-valid-json'), '{not-valid-json');
  const formatted = formatAuditDetails(pageResult.content[0].details);
  assert.match(formatted, /"accountStatus": "SUSPENDED"/);
  assert.match(formatted, /"\[REDACTED\]"/);
  assert.doesNotMatch(formatted, /secret-should-redact/);
});

test('AuditLogsPanel and AdminDashboardPage integrate read-only audit logs safely', () => {
  const auditPanel = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/admin/AuditLogsPanel.jsx'),
    'utf8'
  );
  const adminPage = fs.readFileSync(
    path.join(ROOT_DIR, 'src/pages/AdminDashboardPage.jsx'),
    'utf8'
  );

  assert.match(auditPanel, /adminService\.listAuditLogs/);
  assert.match(auditPanel, /formatAuditDetails/);
  assert.match(auditPanel, /Retry/);
  assert.doesNotMatch(auditPanel, /dangerouslySetInnerHTML/);
  assert.match(adminPage, /activeKey === 'audit-logs' \? \(\s*<AuditLogsPanel \/>/);
});

test('UserActionConfirmModal requires a deletion reason and UserManagementPanel renders Delete for Student/Alumni', () => {
  const modalSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/admin/UserActionConfirmModal.jsx'),
    'utf8'
  );
  const umSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/admin/UserManagementPanel.jsx'),
    'utf8'
  );

  assert.match(modalSource, /if\s*\(isDelete\s*&&\s*trimmed\.length\s*<\s*5\)/);
  assert.match(modalSource, /Deletion Reason <span className="field-required">\*<\/span>/);
  assert.doesNotMatch(modalSource, /Deactivation Reason \(Optional\)/);
  assert.doesNotMatch(modalSource, /Frontend-only notice/);

  assert.match(umSource, /handleOpenAction\('delete',\s*user\)/);
  assert.match(umSource, /adminService\.softDeleteUser\(user\.id,\s*reason\)/);
});

test('apiClient preserves deletion reason and AppDataContext formats ACCOUNT_DELETED login error cleanly', async () => {
  const mockFetch = async () => ({
    ok: false,
    status: 403,
    headers: { get: () => 'application/json' },
    text: async () =>
      JSON.stringify({
        status: 403,
        error: 'ACCOUNT_DELETED',
        message: 'Your Vistara account has been deactivated by an administrator.',
        reason: 'Violated community policy.',
        path: '/api/v1/users/me',
      }),
  });

  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    await assert.rejects(
      () => apiRequest('/users/me', { accessToken: 'deleted-jwt' }),
      (err) => {
        assert.equal(err.status, 403);
        assert.equal(err.code, 'ACCOUNT_DELETED');
        assert.equal(err.reason, 'Violated community policy.');
        return true;
      }
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  const appDataSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/context/AppDataContext.jsx'),
    'utf8'
  );
  const loginSource = fs.readFileSync(
    path.join(ROOT_DIR, 'src/pages/LoginPage.jsx'),
    'utf8'
  );
  assert.match(appDataSource, /Your Vistara account has been deactivated by an administrator\./);
  assert.match(appDataSource, /Reason: \$\{reason\}/);
  assert.match(appDataSource, /Please contact Vistara administration if you believe this decision was made in error\./);
  assert.match(loginSource, /whiteSpace:\s*'pre-line'/);
});

test('adminService.getDashboardOverview calls overview endpoint and maps all metric groups', async () => {
  const calls = [];
  const service = createAdminService({
    get: async (path, options) => {
      calls.push({ method: 'GET', path, options });
      return {
        users: {
          totalRegistered: 20,
          nonDeleted: 18,
          active: 16,
          suspended: 2,
          deleted: 2,
          byRole: { student: 10, alumni: 5, community: 2, admin: 1 },
        },
        verifications: {
          students: { total: 10, verified: 6, unverified: 4 },
          alumni: { total: 5, pending: 2, approved: 2, rejected: 1 },
        },
        communities: {
          total: 2,
          active: 2,
          requests: { pending: 3, approved: 2, rejected: 1 },
        },
        activity: {
          publishedPosts: 12,
          publishedQuestions: 7,
          publishedAnswers: 15,
          activeProjects: 6,
          acceptedConnections: 19,
        },
        recentAuditLogs: [
          {
            id: 'log-1',
            actionType: 'USER_SOFT_DELETED',
            adminName: 'Chief Admin',
            adminEmail: 'admin@vistara.edu.in',
            targetEntityType: 'APP_USER',
            targetId: 'user-9',
            targetEmail: 'stu@biet.edu',
            targetRole: 'STUDENT',
            reason: 'Graduated',
            createdAt: '2026-12-17T01:00:00Z',
          },
        ],
      };
    },
  });

  const overview = await service.getDashboardOverview();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/admin/dashboard/overview');
  assert.equal(overview.users.totalRegistered, 20);
  assert.equal(overview.users.deleted, 2);
  assert.equal(overview.verifications.students.unverified, 4);
  assert.equal(overview.verifications.alumni.pending, 2);
  assert.equal(overview.communities.requests.pending, 3);
  assert.equal(overview.activity.acceptedConnections, 19);
  assert.equal(overview.recentAuditLogs.length, 1);
});

test('AdminOverviewPanel and AdminDashboardPage integrate database-backed overview safely', () => {
  const overviewPanel = fs.readFileSync(
    path.join(ROOT_DIR, 'src/components/admin/AdminOverviewPanel.jsx'),
    'utf8'
  );
  const adminPage = fs.readFileSync(
    path.join(ROOT_DIR, 'src/pages/AdminDashboardPage.jsx'),
    'utf8'
  );

  assert.match(overviewPanel, /adminService\.getDashboardOverview/);
  assert.match(overviewPanel, /Unverified Students/);
  assert.match(overviewPanel, /Pending Alumni/);
  assert.match(overviewPanel, /Pending Requests/);
  assert.match(overviewPanel, /Platform Activity/);
  assert.match(overviewPanel, /Recent Admin Activity/);
  assert.match(overviewPanel, /Retry/);
  assert.match(overviewPanel, /Refresh/);
  assert.match(overviewPanel, /student-verification/);
  assert.match(overviewPanel, /alumni-verification/);
  assert.match(overviewPanel, /community-requests/);
  assert.match(overviewPanel, /audit-logs/);
  assert.match(overviewPanel, /No administrative audit records have been logged yet\./);
  assert.match(adminPage, /<AdminOverviewPanel\s+onNavigateSection=\{handleSelectSection\}\s*\/>/);
});
