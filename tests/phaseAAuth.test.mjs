import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ApiError,
  apiClient,
  buildApiUrl,
  setUnauthorizedHandler,
} from '../src/services/apiClient.js';
import { mapCurrentUserFromBackend } from '../src/utils/userSessionMapper.js';
import { canManageCommunity } from '../src/utils/communityRequests.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

test('buildApiUrl constructs /api/v1 paths without duplicating prefixes and encodes params', () => {
  assert.equal(
    buildApiUrl('/meta/branches', null, 'http://localhost:8080'),
    'http://localhost:8080/api/v1/meta/branches'
  );
  assert.equal(
    buildApiUrl('users/me', null, 'http://localhost:8080/'),
    'http://localhost:8080/api/v1/users/me'
  );
  assert.equal(
    buildApiUrl('/api/v1/users/me', null, 'http://localhost:8080'),
    'http://localhost:8080/api/v1/users/me'
  );
  assert.equal(
    buildApiUrl('api/v1/meta/branches', null, 'http://localhost:8080'),
    'http://localhost:8080/api/v1/meta/branches'
  );
  assert.equal(
    buildApiUrl('/connections', { status: 'CONNECTED', empty: '', skip: null, tag: ['a', 'b'] }, 'http://localhost:8080'),
    'http://localhost:8080/api/v1/connections?status=CONNECTED&tag=a&tag=b'
  );
});

test('apiClient handles public calls, Bearer headers, 401 vs 403 distinction, and network errors', async () => {
  const originalFetch = globalThis.fetch;
  let unauthorizedCount = 0;
  setUnauthorizedHandler(() => {
    unauthorizedCount += 1;
  });

  try {
    // Missing session throws 401 NO_SESSION cleanly
    await assert.rejects(
      () => apiClient.get('/users/me'),
      (err) => err instanceof ApiError && err.status === 401 && err.code === 'NO_SESSION'
    );

    // Public endpoint omits Authorization header
    let capturedHeaders = null;
    let capturedMethod = null;
    globalThis.fetch = async (_url, init) => {
      capturedHeaders = init.headers;
      capturedMethod = init.method;
      return new Response(JSON.stringify([{ code: 'CS&E', name: 'Computer Science & Engineering', label: 'CS&E', displayOrder: 1 }]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const branches = await apiClient.get('/meta/branches', { auth: false });
    assert.equal(capturedMethod, 'GET');
    assert.equal(branches.length, 1);
    assert.equal(capturedHeaders.Authorization, undefined);

    // Authenticated POST sends Bearer token & JSON content-type
    let capturedBody = null;
    globalThis.fetch = async (_url, init) => {
      capturedHeaders = init.headers;
      capturedMethod = init.method;
      capturedBody = init.body;
      return new Response(JSON.stringify({ id: 'u-1', role: 'STUDENT' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    };
    const created = await apiClient.post(
      '/auth/register/student',
      { branchCode: 'CS&E' },
      { accessToken: 'jwt-abc' }
    );
    assert.equal(capturedMethod, 'POST');
    assert.equal(capturedHeaders.Authorization, 'Bearer jwt-abc');
    assert.equal(capturedHeaders['Content-Type'], 'application/json');
    assert.equal(capturedBody, JSON.stringify({ branchCode: 'CS&E' }));
    assert.equal(created.role, 'STUDENT');

    // 403 MUST NOT trigger unauthorizedHandler
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          error: 'ACCESS_DENIED',
          message: 'Unregistered Supabase user',
          fieldErrors: { branchCode: 'Invalid branch' },
        }),
        { status: 403, headers: { 'content-type': 'application/json' } }
      );
    await assert.rejects(
      () => apiClient.get('/users/me', { accessToken: 'jwt-abc' }),
      (err) =>
        err instanceof ApiError &&
        err.status === 403 &&
        err.code === 'ACCESS_DENIED' &&
        err.fieldErrors?.branchCode === 'Invalid branch'
    );
    assert.equal(unauthorizedCount, 0);

    // 401 MUST trigger unauthorizedHandler once
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: 'UNAUTHORIZED', message: 'Expired token' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    await assert.rejects(
      () => apiClient.get('/users/me', { accessToken: 'jwt-expired' }),
      (err) => err instanceof ApiError && err.status === 401
    );
    assert.equal(unauthorizedCount, 1);

    // Network failure produces NETWORK_ERROR ApiError
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(
      () => apiClient.get('/meta/branches', { auth: false }),
      (err) => err instanceof ApiError && err.status === 0 && err.code === 'NETWORK_ERROR'
    );
  } finally {
    globalThis.fetch = originalFetch;
    setUnauthorizedHandler(null);
  }
});

test('mapCurrentUserFromBackend normalizes STUDENT, ALUMNI, COMMUNITY, and ADMIN responses', () => {
  assert.equal(mapCurrentUserFromBackend(null), null);
  assert.equal(mapCurrentUserFromBackend({}), null);

  const student = mapCurrentUserFromBackend({
    id: 'uuid-stu',
    supabaseUserId: 'sup-stu',
    email: 'stu@vistara.edu.in',
    fullName: 'Anika Deshmukh',
    role: 'STUDENT',
    accountStatus: 'ACTIVE',
    studentProfile: {
      branchCode: 'CS&E',
      branchName: 'Computer Science & Engineering',
      academicYear: '3rd Year B.E',
      graduationYear: 2027,
      usn: '1IP23CS010',
      verificationStatus: 'UNVERIFIED',
    },
  });
  assert.equal(student.role, 'student');
  assert.equal(student.backendRole, 'STUDENT');
  assert.equal(student.branchCode, 'CS&E');
  assert.equal(student.department, 'Computer Science & Engineering');
  assert.equal(student.year, '3rd Year B.E');

  const alumni = mapCurrentUserFromBackend({
    id: 'uuid-alm',
    supabaseUserId: 'sup-alm',
    email: 'alm@vistara.edu.in',
    fullName: 'Rohan Kulkarni',
    role: 'ALUMNI',
    accountStatus: 'ACTIVE',
    alumniProfile: {
      branchCode: 'EC&E',
      branchName: 'Electronics & Communication Engineering',
      graduationYear: 2020,
      company: 'Stripe',
      jobRole: 'Staff Engineer',
      verificationStatus: 'APPROVED',
    },
  });
  assert.equal(alumni.role, 'alumni');
  assert.equal(alumni.roleLabel, 'Alumni Mentor');
  assert.equal(alumni.yearOrBatch, 'Class of 2020');
  assert.equal(alumni.company, 'Stripe');

  const community = mapCurrentUserFromBackend({
    id: 'uuid-com',
    supabaseUserId: 'sup-com',
    communityId: 'uuid-club-1',
    email: 'guild@vistara.edu.in',
    fullName: 'Systems Guild',
    role: 'COMMUNITY',
    accountStatus: 'ACTIVE',
  });
  assert.equal(community.role, 'community');
  assert.equal(community.communityId, 'uuid-club-1');

  const admin = mapCurrentUserFromBackend({
    id: 'uuid-adm',
    supabaseUserId: 'sup-adm',
    email: 'admin@vistara.edu.in',
    fullName: 'Vistara Admin',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
  });
  assert.equal(admin.role, 'admin');
  assert.equal(admin.roleLabel, 'Administrator');
});

test('Phase A source verification: real Supabase + backend auth wiring and env hygiene', () => {
  const loginSrc = readSource('src/pages/LoginPage.jsx');
  const registerSrc = readSource('src/pages/RegisterPage.jsx');
  const adminLoginSrc = readSource('src/pages/AdminLoginPage.jsx');
  const contextSrc = readSource('src/context/AppDataContext.jsx');
  const appSrc = readSource('src/App.jsx');
  const envExample = readSource('.env.example');

  assert.doesNotMatch(loginSrc, /<select|roleChoice|loginAsRole/i);
  assert.match(loginSrc, /loginMember/);

  assert.doesNotMatch(registerSrc, /value="community"|Campus Community/i);
  assert.match(registerSrc, /\/meta\/branches/);
  assert.match(registerSrc, /branch\.code/);
  assert.match(registerSrc, /academicYear/);
  assert.match(registerSrc, /registerMember/);

  assert.doesNotMatch(adminLoginSrc, /hasConfiguredAdmin|setup:admin|VITE_DEV_ADMIN_/);
  assert.match(adminLoginSrc, /loginAdmin/);

  assert.doesNotMatch(contextSrc, /DEFAULT_MEMBER_PROFILES|getEnvDevAdminRecord|loginAsRole/);
  assert.match(contextSrc, /\/users\/me/);
  assert.match(contextSrc, /\/auth\/register\/student/);
  assert.match(contextSrc, /\/auth\/register\/alumni/);

  assert.match(appSrc, /authLoading/);
  assert.match(appSrc, /allowedRoles=\{\['community'\]\}/);

  assert.match(envExample, /VITE_SUPABASE_URL=/);
  assert.match(envExample, /VITE_SUPABASE_ANON_KEY=/);
  assert.match(envExample, /VITE_API_BASE_URL=http:\/\/localhost:8080/);
  assert.doesNotMatch(envExample, /^\s*(?:VITE_)?SUPABASE_SERVICE_ROLE_KEY\s*=/m);
  assert.doesNotMatch(readSource('src/services/supabaseClient.js'), /SERVICE_ROLE/i);

  assert.equal(
    canManageCommunity(
      { id: 'com-uuid-1', email: 'guild@vistara.edu.in' },
      { role: 'community', id: 'app-user-uuid', communityId: 'com-uuid-1', email: 'other@vistara.edu.in' }
    ),
    true
  );
  assert.equal(
    canManageCommunity(
      { id: 'com-uuid-2', email: 'otherguild@vistara.edu.in' },
      { role: 'community', id: 'app-user-uuid', communityId: 'com-uuid-1', email: 'guild@vistara.edu.in' }
    ),
    false
  );
  assert.equal(
    canManageCommunity(
      { id: 'com-uuid-1' },
      { role: 'admin', id: 'admin-uuid' }
    ),
    false
  );
});

test('Community dashboard route redirects every non-community role to member login', () => {
  const appSrc = readSource('src/App.jsx');
  const guardStart = appSrc.indexOf('function ProtectedRoute(');
  const guardEnd = appSrc.indexOf('function AdminProtectedRoute(');
  const protectedRoute = appSrc.slice(guardStart, guardEnd);

  assert.match(protectedRoute, /roleMismatchRedirectTo = null/);
  assert.match(
    protectedRoute,
    /if \(roleMismatchRedirectTo\) \{\s*return <Navigate to=\{roleMismatchRedirectTo\} replace \/>;\s*\}/
  );
  assert.match(
    appSrc,
    /path="\/communities\/:id\/manage" element=\{<ProtectedRoute allowedRoles=\{\['community'\]\} allowCommunity roleMismatchRedirectTo="\/login">/
  );
  assert.equal((appSrc.match(/roleMismatchRedirectTo=/g) || []).length, 1);
});
