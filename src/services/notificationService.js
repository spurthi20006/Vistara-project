import { apiClient } from './apiClient.js';

const ALLOWED_NOTIFICATION_ROLES = new Set(['STUDENT', 'ALUMNI', 'COMMUNITY']);
export const NOTIFICATION_PAGE_SIZE = 20;

export function canAccessNotifications(role) {
  return ALLOWED_NOTIFICATION_ROLES.has(String(role || '').trim().toUpperCase());
}

function assertNotificationRole(role) {
  if (!canAccessNotifications(role)) {
    throw new Error('Notifications are not available for this account.');
  }
}

function requireNumber(value, field) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Notification response is missing a valid ${field}.`);
  }
  return parsed;
}

export function mapNotificationDto(dto) {
  if (!dto || typeof dto !== 'object' || !dto.id || !dto.notificationType) {
    throw new Error('Notification response is missing required fields.');
  }

  return {
    id: String(dto.id),
    type: String(dto.notificationType).trim().toUpperCase(),
    title: String(dto.title || ''),
    description: String(dto.description || ''),
    actorUserId: dto.actorUserId ? String(dto.actorUserId) : '',
    communityId: dto.communityId ? String(dto.communityId) : '',
    targetUrl: typeof dto.targetUrl === 'string' ? dto.targetUrl : '',
    read: dto.read === true,
    createdAt: String(dto.createdAt || ''),
  };
}

export function mapNotificationPage(response) {
  if (!response || !Array.isArray(response.content)) {
    throw new Error('Notification list response is invalid.');
  }

  return {
    content: response.content.map(mapNotificationDto),
    page: requireNumber(response.page, 'page'),
    size: requireNumber(response.size, 'size'),
    totalElements: requireNumber(response.totalElements, 'totalElements'),
    totalPages: requireNumber(response.totalPages, 'totalPages'),
    unreadCount: requireNumber(response.unreadCount, 'unreadCount'),
  };
}

function normalizePageSize(size) {
  const parsed = Number(size);
  if (!Number.isFinite(parsed) || parsed <= 0) return NOTIFICATION_PAGE_SIZE;
  return Math.min(Math.floor(parsed), 100);
}

function requireNotificationId(id) {
  const notificationId = String(id || '').trim();
  if (!notificationId) {
    throw new Error('A notification ID is required.');
  }
  return encodeURIComponent(notificationId);
}

export function createNotificationService(client = apiClient) {
  return {
    async list(role, page = 0, size = NOTIFICATION_PAGE_SIZE, filters = {}) {
      assertNotificationRole(role);
      const requestedPage = Math.max(0, Math.floor(Number(page) || 0));
      const params = { page: requestedPage, size: normalizePageSize(size) };
      if (filters?.unreadOnly === true) {
        params.unreadOnly = true;
      }
      const normalizedType = String(filters?.type || '').trim().toUpperCase();
      if (normalizedType) {
        params.type = normalizedType;
      }
      const response = await client.get('/notifications', { params });
      return mapNotificationPage(response);
    },

    async getUnreadCount(role) {
      assertNotificationRole(role);
      const response = await client.get('/notifications/unread-count');
      const unreadCount = Number(response?.unreadCount);
      if (!Number.isInteger(unreadCount) || unreadCount < 0) {
        throw new Error('Notification unread-count response is invalid.');
      }
      return { unreadCount };
    },

    async markRead(role, id) {
      assertNotificationRole(role);
      const response = await client.patch(
        `/notifications/${requireNotificationId(id)}/read`
      );
      return mapNotificationDto(response);
    },

    async markAllRead(role) {
      assertNotificationRole(role);
      const response = await client.post('/notifications/read-all');
      const updatedCount = Number(response?.updatedCount);
      if (!Number.isInteger(updatedCount) || updatedCount < 0) {
        throw new Error('Notification read-all response is invalid.');
      }
      return { updatedCount };
    },

    async delete(role, id) {
      assertNotificationRole(role);
      return client.delete(`/notifications/${requireNotificationId(id)}`);
    },
  };
}

export const notificationService = createNotificationService();
