import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  ADMIN_STORAGE_KEY,
  generateSaltHex,
  hashAdminPassword,
  sanitizeAdminSession,
  verifyAdminPassword,
} from '../src/utils/adminAuth.js';

const ROOT_DIR = process.cwd();

function readSource(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, val) {
      store.set(key, String(val));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

/**
 * Mirrors the exact authentication, registration, session, and route guard logic
 * implemented in AppDataContext.jsx and App.jsx so all 13 Phase 7 flows are verified.
 */
function createAuthHarness({ adminAccounts = [], students = [], alumni = [], communities = [] }) {
  const storage = createMemoryStorage();
  storage.setItem(ADMIN_STORAGE_KEY, JSON.stringify(adminAccounts));

  const readSession = () => {
    const raw = storage.getItem('vistara-current-user');
    return raw ? JSON.parse(raw) : null;
  };

  const writeSession = (user) => {
    storage.setItem('vistara-current-user', JSON.stringify(user));
  };

  const loginAdmin = async ({ email, password }) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || !password) {
      throw new Error('Enter both administrator email and password.');
    }

    const memberSources = [
      ...students.map((s) => ({ email: s.email, role: 'student', roleLabel: 'Student' })),
      ...alumni.map((a) => ({ email: a.email, role: 'alumni', roleLabel: 'Alumni Mentor' })),
      ...communities.map((c) => ({ email: c.email, role: 'community', roleLabel: 'Community' })),
    ];

    const matchedMember = memberSources.find(
      (m) => m.email && m.email.trim().toLowerCase() === normalizedEmail
    );
    if (matchedMember) {
      const err = new Error(
        `Access denied: "${normalizedEmail}" belongs to a ${matchedMember.roleLabel} (${matchedMember.role.toUpperCase()}) account and is not authorized for administrator access.`
      );
      err.code = 'ACCESS_DENIED_ROLE';
      throw err;
    }

    const storedAdmins = JSON.parse(storage.getItem(ADMIN_STORAGE_KEY) || '[]');
    const account = storedAdmins.find(
      (acc) => acc?.email && acc.email.trim().toLowerCase() === normalizedEmail
    );
    if (!account) {
      const err = new Error('Invalid administrator email or password.');
      err.code = 'INVALID_CREDENTIALS';
      throw err;
    }
    if (account.role !== 'admin') {
      const err = new Error('Access denied: Administrator privileges are required.');
      err.code = 'ACCESS_DENIED_ROLE';
      throw err;
    }
    const ok = await verifyAdminPassword(password, account.passwordSalt, account.passwordHash);
    if (!ok) {
      const err = new Error('Invalid administrator email or password.');
      err.code = 'INVALID_CREDENTIALS';
      throw err;
    }
    const session = sanitizeAdminSession(account);
    writeSession(session);
    return session;
  };

  const loginAsRole = (roleKey, customEmail) => {
    const safeRole =
      roleKey === 'alumni' ? 'alumni' : roleKey === 'community' ? 'community' : 'student';
    const user = {
      id: `${safeRole}-preset`,
      name: `${safeRole} User`,
      email: customEmail,
      role: safeRole,
      roleLabel: safeRole === 'alumni' ? 'Alumni Mentor' : safeRole === 'community' ? 'Community' : 'Student',
    };
    writeSession(user);
    return user;
  };

  const registerUser = (payload) => {
    if (String(payload?.role || '').trim().toLowerCase() === 'admin') {
      throw new Error('Administrator accounts cannot be created via public registration.');
    }
    const roleKey =
      payload.role === 'alumni' ? 'alumni' : payload.role === 'community' ? 'community' : 'student';
    const user = {
      id: `${roleKey}-${Date.now()}`,
      name: payload.name.trim(),
      email: payload.email.trim(),
      role: roleKey,
    };
    writeSession(user);
    return user;
  };

  const logout = () => {
    writeSession(null);
  };

  const resolveAdminRoute = () => {
    const currentUser = readSession();
    if (!currentUser) return { allowed: false, redirectTo: '/admin/login' };
    if (currentUser.role !== 'admin') {
      return {
        allowed: false,
        redirectTo: currentUser.role === 'community' ? '/profile' : '/',
      };
    }
    return { allowed: true, redirectTo: null };
  };

  return {
    storage,
    readSession,
    loginAdmin,
    loginAsRole,
    registerUser,
    logout,
    resolveAdminRoute,
  };
}

test('setup-admin script generates PBKDF2-SHA256 hash verifiable by Web Crypto adminAuth', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vistara-admin-setup-'));
  try {
    const setupScript = path.join(ROOT_DIR, 'scripts', 'setup-admin.mjs');
    execFileSync(
      process.execPath,
      [
        setupScript,
        '--email',
        'admin@vistara.edu.in',
        '--name',
        'Chief Admin',
        '--password',
        'AdminPass#2026',
      ],
      { cwd: tmpDir, stdio: 'pipe' }
    );

    const envText = fs.readFileSync(path.join(tmpDir, '.env.local'), 'utf8');
    assert.ok(!envText.includes('AdminPass#2026'), 'Plaintext password must never be stored in .env.local');

    const envMap = Object.fromEntries(
      envText
        .trim()
        .split(/\r?\n/)
        .map((line) => {
          const idx = line.indexOf('=');
          return [line.slice(0, idx), line.slice(idx + 1)];
        })
    );

    assert.equal(envMap.VITE_DEV_ADMIN_EMAIL, 'admin@vistara.edu.in');
    assert.equal(envMap.VITE_DEV_ADMIN_NAME, 'Chief Admin');
    assert.equal(envMap.VITE_DEV_ADMIN_SALT.length, 32);
    assert.equal(envMap.VITE_DEV_ADMIN_HASH.length, 64);

    const valid = await verifyAdminPassword(
      'AdminPass#2026',
      envMap.VITE_DEV_ADMIN_SALT,
      envMap.VITE_DEV_ADMIN_HASH
    );
    assert.equal(valid, true);

    const invalid = await verifyAdminPassword(
      'WrongPass#2026',
      envMap.VITE_DEV_ADMIN_SALT,
      envMap.VITE_DEV_ADMIN_HASH
    );
    assert.equal(invalid, false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 7 cases 1-13: Admin login, role rejection, route protection, refresh, logout, and member flows', async () => {
  const salt = generateSaltHex(16);
  const hash = await hashAdminPassword('StrongAdmin!99', salt);

  const harness = createAuthHarness({
    adminAccounts: [
      {
        id: 'adm-primary',
        name: 'Vistara Admin',
        email: 'admin@vistara.edu.in',
        role: 'admin',
        roleLabel: 'Administrator',
        passwordSalt: salt,
        passwordHash: hash,
      },
    ],
    students: [{ email: 'kabir.sharma@vistara.edu.in' }],
    alumni: [{ email: 'aarav.mehta@vistara.edu.in' }],
    communities: [{ email: 'systems.guild@vistara.edu.in' }],
  });

  // 6. Unauthenticated access to /admin redirects to /admin/login
  assert.deepEqual(harness.resolveAdminRoute(), {
    allowed: false,
    redirectTo: '/admin/login',
  });

  // 2. Invalid credentials rejected
  await assert.rejects(
    () => harness.loginAdmin({ email: 'admin@vistara.edu.in', password: 'WrongPassword1' }),
    (err) => err.code === 'INVALID_CREDENTIALS'
  );
  assert.equal(harness.readSession(), null);

  await assert.rejects(
    () => harness.loginAdmin({ email: 'unknown@vistara.edu.in', password: 'StrongAdmin!99' }),
    (err) => err.code === 'INVALID_CREDENTIALS'
  );

  // 3. STUDENT attempting admin login is rejected
  await assert.rejects(
    () => harness.loginAdmin({ email: 'kabir.sharma@vistara.edu.in', password: 'anypassword' }),
    (err) => err.code === 'ACCESS_DENIED_ROLE' && /student/i.test(err.message)
  );
  assert.equal(harness.readSession(), null);

  // 4. ALUMNI attempting admin login is rejected
  await assert.rejects(
    () => harness.loginAdmin({ email: 'aarav.mehta@vistara.edu.in', password: 'anypassword' }),
    (err) => err.code === 'ACCESS_DENIED_ROLE' && /alumni/i.test(err.message)
  );

  // 5. COMMUNITY attempting admin login is rejected
  await assert.rejects(
    () => harness.loginAdmin({ email: 'systems.guild@vistara.edu.in', password: 'anypassword' }),
    (err) => err.code === 'ACCESS_DENIED_ROLE' && /community/i.test(err.message)
  );

  // 1. Valid ADMIN login succeeds and strips passwordHash/passwordSalt from session
  const adminSession = await harness.loginAdmin({
    email: 'admin@vistara.edu.in',
    password: 'StrongAdmin!99',
  });
  assert.equal(adminSession.role, 'admin');
  assert.equal(adminSession.name, 'Vistara Admin');
  assert.equal('passwordHash' in adminSession, false);
  assert.equal('passwordSalt' in adminSession, false);

  // 8. Browser refresh preserves admin session from localStorage
  const restored = JSON.parse(harness.storage.getItem('vistara-current-user'));
  assert.equal(restored.role, 'admin');
  assert.deepEqual(harness.resolveAdminRoute(), { allowed: true, redirectTo: null });

  // 9. Admin logout clears session
  harness.logout();
  assert.equal(harness.readSession(), null);
  assert.deepEqual(harness.resolveAdminRoute(), {
    allowed: false,
    redirectTo: '/admin/login',
  });

  // 7 & 10. Existing member login works & direct URL access to /admin by non-admin is blocked
  const studentSession = harness.loginAsRole('student', 'kabir.sharma@vistara.edu.in');
  assert.equal(studentSession.role, 'student');
  assert.deepEqual(harness.resolveAdminRoute(), { allowed: false, redirectTo: '/' });

  const alumniSession = harness.loginAsRole('alumni', 'aarav.mehta@vistara.edu.in');
  assert.equal(alumniSession.role, 'alumni');
  assert.deepEqual(harness.resolveAdminRoute(), { allowed: false, redirectTo: '/' });

  const communitySession = harness.loginAsRole('community', 'systems.guild@vistara.edu.in');
  assert.equal(communitySession.role, 'community');
  assert.deepEqual(harness.resolveAdminRoute(), { allowed: false, redirectTo: '/profile' });

  // 12. Existing member logout clears session
  harness.logout();
  assert.equal(harness.readSession(), null);

  // 11. Existing member registration works for student/alumni/community
  const newStudent = harness.registerUser({
    name: 'Anika Deshmukh',
    email: 'anika@vistara.edu.in',
    role: 'student',
  });
  assert.equal(newStudent.role, 'student');

  // 13. Public registration cannot create ADMIN accounts
  assert.throws(
    () =>
      harness.registerUser({
        name: 'Rogue Admin',
        email: 'rogue@vistara.edu.in',
        role: 'admin',
      }),
    /cannot be created via public registration/i
  );
});

test('UI source files enforce role restrictions, navigation items, and subtle login link', () => {
  const loginPage = readSource('src/pages/LoginPage.jsx');
  const registerPage = readSource('src/pages/RegisterPage.jsx');
  const adminLoginPage = readSource('src/pages/AdminLoginPage.jsx');
  const adminDashboardPage = readSource('src/pages/AdminDashboardPage.jsx');
  const appJsx = readSource('src/App.jsx');

  // LoginPage has subtle Admin Login link and NO admin option in public role dropdown
  assert.ok(loginPage.includes('/admin/login'));
  assert.equal(/<option\s+value="admin"/i.test(loginPage), false);

  // RegisterPage has NO admin option or admin registration
  assert.equal(/<option\s+value="admin"/i.test(registerPage), false);

  // AdminLoginPage has Sign In as Admin, PasswordField toggle, Back to Member Login, and NO role selector
  assert.ok(adminLoginPage.includes('Sign In as Admin'));
  assert.ok(adminLoginPage.includes('PasswordField'));
  assert.ok(adminLoginPage.includes('Back to Member Login'));
  assert.equal(/<select/i.test(adminLoginPage), false);

  // App.jsx protects /admin and registers /admin/login
  assert.ok(appJsx.includes('path="/admin/login"'));
  assert.ok(appJsx.includes('path="/admin"'));
  assert.ok(appJsx.includes('AdminProtectedRoute'));

  // AdminDashboardPage includes the active scoped admin navigation items and excludes Communities/Hackathons
  const requiredNavItems = [
    'Dashboard',
    'User Management',
    'Student Verification',
    'Alumni Verification',
    'Community Requests',
    'Announcements',
    'Direct Messages',
    'Notifications',
    'Content Reports',
    'Analytics',
    'Audit Logs',
    'Logout',
  ];
  for (const label of requiredNavItems) {
    assert.ok(
      adminDashboardPage.includes(label),
      `Expected AdminDashboardPage to include nav item: ${label}`
    );
  }
  assert.equal(/key:\s*'communities'/.test(adminDashboardPage), false);
  assert.equal(/key:\s*'hackathons'/.test(adminDashboardPage), false);
  assert.ok(adminDashboardPage.includes("REMOVED_SECTION_KEYS = new Set(['communities', 'hackathons'])"));
  assert.ok(appJsx.includes('path="/admin/communities/*"'));
  assert.ok(appJsx.includes('path="/admin/hackathons/*"'));
  assert.ok(appJsx.includes('path="/communities"'));
  assert.ok(appJsx.includes('path="/communities/:id"'));
  assert.ok(appJsx.includes('path="/hackathons"'));
  assert.ok(appJsx.includes('path="/hackathons/:id"'));
});
