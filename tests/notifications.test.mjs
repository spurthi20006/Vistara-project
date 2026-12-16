import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  canAccessNotifications,
  createNotificationService,
} from '../src/services/notificationService.js';
import {
  getNotificationTypeMeta,
  resolveNotificationTargetUrl,
} from '../src/utils/notifications.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const backendNotification = {
  id: 'notice-1',
  notificationType: 'OFFICIAL_ANNOUNCEMENT',
  title: 'Campus update',
  description: 'The campus will be closed tomorrow.',
  actorUserId: 'actor-1',
  communityId: null,
  targetUrl: '/home',
  read: false,
  createdAt: '2026-12-14T10:15:30Z',
};

test('notification list uses the paginated backend response and its unread count', async () => {
  const calls = [];
  const service = createNotificationService({
    async get(path, options) {
      calls.push({ path, options });
      return {
        content: [backendNotification],
        page: 2,
        size: 20,
        totalElements: 41,
        totalPages: 3,
        unreadCount: 7,
      };
    },
  });

  const result = await service.list('STUDENT', 2, 20);
  assert.deepEqual(calls, [
    { path: '/notifications', options: { params: { page: 2, size: 20 } } },
  ]);
  assert.deepEqual(result, {
    content: [{
      id: 'notice-1',
      type: 'OFFICIAL_ANNOUNCEMENT',
      title: 'Campus update',
      description: 'The campus will be closed tomorrow.',
      actorUserId: 'actor-1',
      communityId: '',
      targetUrl: '/home',
      read: false,
      createdAt: '2026-12-14T10:15:30Z',
    }],
    page: 2,
    size: 20,
    totalElements: 41,
    totalPages: 3,
    unreadCount: 7,
  });
});

test('notification mutations call the backend endpoints with the required methods and payloads', async () => {
  const calls = [];
  const service = createNotificationService({
    async patch(path, body) {
      calls.push({ method: 'PATCH', path, body });
      return { ...backendNotification, read: true };
    },
    async post(path, body) {
      calls.push({ method: 'POST', path, body });
      return { updatedCount: 4 };
    },
    async delete(path) {
      calls.push({ method: 'DELETE', path });
      return null;
    },
  });

  const marked = await service.markRead('ALUMNI', 'notice-1');
  const allRead = await service.markAllRead('COMMUNITY');
  await service.delete('STUDENT', 'notice-1');

  assert.equal(marked.read, true);
  assert.deepEqual(allRead, { updatedCount: 4 });
  assert.deepEqual(calls, [
    { method: 'PATCH', path: '/notifications/notice-1/read', body: undefined },
    { method: 'POST', path: '/notifications/read-all', body: undefined },
    { method: 'DELETE', path: '/notifications/notice-1' },
  ]);
});

test('notification API access is limited to STUDENT, ALUMNI, and COMMUNITY roles', async () => {
  for (const role of ['STUDENT', 'ALUMNI', 'COMMUNITY']) {
    assert.equal(canAccessNotifications(role), true);
  }
  assert.equal(canAccessNotifications('ADMIN'), false);

  let requestCount = 0;
  const service = createNotificationService({
    async get() {
      requestCount += 1;
      return {
        content: [],
        page: 0,
        size: 20,
        totalElements: 0,
        totalPages: 0,
        unreadCount: 0,
      };
    },
  });

  await assert.rejects(() => service.list('ADMIN'), /not available for this account/i);
  assert.equal(requestCount, 0);

  for (const role of ['STUDENT', 'ALUMNI', 'COMMUNITY']) {
    await service.list(role);
  }
  assert.equal(requestCount, 3);
});

test('backend notification types are normalized and mapped to labels and icons', () => {
  const supportedTypes = [
    'OFFICIAL_ANNOUNCEMENT',
    'COMMUNITY_MEMBERSHIP_REQUEST',
    'COMMUNITY_MEMBERSHIP_APPROVED',
    'COMMUNITY_MEMBERSHIP_REJECTED',
    'COMMUNITY_REQUEST_APPROVED',
    'COMMUNITY_REQUEST_REJECTED',
    'connection_request',
    'connection_accepted',
    'engagement',
    'project_interaction',
    'HACKATHON_JOIN_REQUEST',
    'HACKATHON_JOIN_ACCEPTED',
    'HACKATHON_JOIN_REJECTED',
    'HACKATHON_TEAM_FULL',
    'HACKATHON_TEAM_CLOSED',
  ];

  for (const type of supportedTypes) {
    const meta = getNotificationTypeMeta(type);
    assert.ok(meta.label);
    assert.ok(meta.icon);
  }
  assert.equal(getNotificationTypeMeta('OFFICIAL_ANNOUNCEMENT').filterGroup, 'announcements');
  assert.equal(getNotificationTypeMeta('COMMUNITY_MEMBERSHIP_REQUEST').filterGroup, 'connections');
  assert.equal(getNotificationTypeMeta('HACKATHON_JOIN_REQUEST').filterGroup, 'events');
});

test('notification targets normalize home and reject invalid or outdated destinations', () => {
  assert.equal(resolveNotificationTargetUrl('/home', { role: 'student' }), '/');
  assert.equal(resolveNotificationTargetUrl('/home?source=notice', { role: 'student' }), '/?source=notice');
  assert.equal(resolveNotificationTargetUrl('https://outside.example/path', { role: 'student' }), '/notifications');
  assert.equal(resolveNotificationTargetUrl('//outside.example/path', { role: 'student' }), '/notifications');
  assert.equal(resolveNotificationTargetUrl('/not-a-route', { role: 'student' }), '/notifications');
  assert.equal(
    resolveNotificationTargetUrl('/community/dashboard', {
      role: 'community',
      communityId: 'community-1',
    }),
    '/communities/community-1/manage'
  );
  assert.equal(
    resolveNotificationTargetUrl('/community/dashboard', { role: 'student' }),
    '/notifications'
  );
  assert.equal(
    resolveNotificationTargetUrl('/hackathons?teamPostId=post-1&requests=1', { role: 'student' }),
    '/hackathons?teamPostId=post-1&requests=1'
  );
  assert.equal(
    resolveNotificationTargetUrl('/hackathons?teamPostId=post-1', { role: 'community' }),
    '/notifications'
  );
});

test('notification API errors preserve 401 and 403 statuses', async () => {
  for (const status of [401, 403]) {
    const service = createNotificationService({
      async get() {
        throw Object.assign(new Error(`HTTP ${status}`), { status });
      },
    });
    await assert.rejects(
      () => service.list('STUDENT'),
      (error) => error.status === status
    );
  }
});

test('notifications do not use or merge local seeded notification records', () => {
  const appDataContext = fs.readFileSync(
    path.join(ROOT_DIR, 'src/context/AppDataContext.jsx'),
    'utf8'
  );
  const notificationContext = fs.readFileSync(
    path.join(ROOT_DIR, 'src/context/NotificationContext.jsx'),
    'utf8'
  );
  const notificationUtils = fs.readFileSync(
    path.join(ROOT_DIR, 'src/utils/notifications.js'),
    'utf8'
  );

  assert.doesNotMatch(appDataContext, /notificationsByUser|appendNotifications|buildInitialNotificationsForUser/);
  assert.doesNotMatch(notificationContext, /useLocalStorage|buildInitialNotificationsForUser/);
  assert.doesNotMatch(notificationUtils, /buildInitialNotificationsForUser|createNotificationRecord/);
  assert.match(notificationContext, /vistara-notifications-by-user-v1/);
});
