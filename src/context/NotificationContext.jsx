import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  canAccessNotifications,
  mapNotificationDto,
  NOTIFICATION_PAGE_SIZE,
  notificationService,
} from '../services/notificationService.js';

const NotificationContext = createContext(null);

function notificationErrorMessage(error) {
  return error?.message || 'Unable to load notifications. Please try again.';
}

function clearLegacyNotificationStorage() {
  if (typeof window === 'undefined') return;

  try {
    const storage = window.localStorage;
    storage.removeItem('vistara-notifications-by-user-v1');
    storage.removeItem('vistara-project-notifs-v1');
    Array.from({ length: storage.length }, (_, index) => storage.key(index))
      .filter((key) => key && key.startsWith('vistara-com-notifs-'))
      .forEach((key) => storage.removeItem(key));
  } catch (error) {
    console.warn('Unable to clear legacy notification data from localStorage.', error);
  }
}

export function NotificationProvider({ currentUser, children }) {
  const role = currentUser?.role || '';
  const ownerKey = `${currentUser?.id || ''}:${role}`;
  const canAccess = canAccessNotifications(role) && Boolean(currentUser?.id);
  const [notifications, setNotifications] = useState([]);
  const [notificationsOwnerKey, setNotificationsOwnerKey] = useState(ownerKey);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(NOTIFICATION_PAGE_SIZE);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(canAccess);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);
  const ownerKeyRef = useRef(ownerKey);
  const notificationsRef = useRef(notifications);
  const stateBelongsToCurrentUser = notificationsOwnerKey === ownerKey;
  ownerKeyRef.current = ownerKey;
  notificationsRef.current = stateBelongsToCurrentUser ? notifications : [];

  const loadNotifications = useCallback(
    async (requestedPage = 0) => {
      if (!canAccess) return false;

      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError('');
      try {
        const result = await notificationService.list(role, requestedPage, NOTIFICATION_PAGE_SIZE);
        if (requestId !== requestIdRef.current) return false;
        setNotificationsOwnerKey(ownerKey);
        setNotifications(result.content);
        setPage(result.page);
        setSize(result.size);
        setTotalElements(result.totalElements);
        setTotalPages(result.totalPages);
        setUnreadCount(result.unreadCount);
        return true;
      } catch (loadError) {
        if (requestId === requestIdRef.current) {
          setError(notificationErrorMessage(loadError));
        }
        return false;
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [canAccess, ownerKey, role]
  );

  useEffect(() => {
    clearLegacyNotificationStorage();
  }, []);

  useEffect(() => {
    requestIdRef.current += 1;
    setNotificationsOwnerKey(ownerKey);
    setNotifications([]);
    setUnreadCount(0);
    setPage(0);
    setTotalElements(0);
    setTotalPages(0);
    setError('');

    if (!canAccess) {
      setLoading(false);
      return undefined;
    }

    void loadNotifications(0);
    return () => {
      requestIdRef.current += 1;
    };
  }, [canAccess, loadNotifications, ownerKey]);

  const markNotificationAsRead = useCallback(
    async (id) => {
      const requestOwnerKey = ownerKey;
      const updated = await notificationService.markRead(role, id);
      if (ownerKeyRef.current !== requestOwnerKey) return updated;
      const previous = notificationsRef.current.find((item) => item.id === updated.id);
      setNotifications((items) =>
        items.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
      );
      if (previous && !previous.read && updated.read) {
        setUnreadCount((count) => Math.max(0, count - 1));
      }
      return updated;
    },
    [ownerKey, role]
  );

  const markAllNotificationsAsRead = useCallback(async () => {
    const requestOwnerKey = ownerKey;
    const result = await notificationService.markAllRead(role);
    if (ownerKeyRef.current !== requestOwnerKey) return result;
    setNotifications((items) => items.map((item) => ({ ...item, read: true })));
    setUnreadCount((count) => Math.max(0, count - result.updatedCount));
    return result;
  }, [ownerKey, role]);

  const deleteNotification = useCallback(
    async (id) => {
      const requestOwnerKey = ownerKey;
      const previous = notificationsRef.current.find((item) => item.id === id);
      await notificationService.delete(role, id);
      if (ownerKeyRef.current !== requestOwnerKey) return;
      setNotifications((items) => items.filter((item) => item.id !== id));
      setTotalElements((count) => Math.max(0, count - (previous ? 1 : 0)));
      if (previous && !previous.read) {
        setUnreadCount((count) => Math.max(0, count - 1));
      }

      const nextTotalElements = Math.max(0, totalElements - (previous ? 1 : 0));
      const nextTotalPages = Math.ceil(nextTotalElements / size);
      if (page > 0 && page >= nextTotalPages) {
        await loadNotifications(Math.max(0, nextTotalPages - 1));
      } else {
        setTotalPages(nextTotalPages);
      }
    },
    [loadNotifications, ownerKey, page, role, size, totalElements]
  );

  const value = useMemo(
    () => ({
      canAccess,
      notifications: stateBelongsToCurrentUser ? notifications : [],
      unreadCount: stateBelongsToCurrentUser ? unreadCount : 0,
      page: stateBelongsToCurrentUser ? page : 0,
      size: stateBelongsToCurrentUser ? size : NOTIFICATION_PAGE_SIZE,
      totalElements: stateBelongsToCurrentUser ? totalElements : 0,
      totalPages: stateBelongsToCurrentUser ? totalPages : 0,
      loading: canAccess && (!stateBelongsToCurrentUser || loading),
      error: stateBelongsToCurrentUser ? error : '',
      loadNotifications,
      markNotificationAsRead,
      markAllNotificationsAsRead,
      deleteNotification,
    }),
    [
      canAccess,
      stateBelongsToCurrentUser,
      notifications,
      unreadCount,
      page,
      size,
      totalElements,
      totalPages,
      loading,
      error,
      loadNotifications,
      markNotificationAsRead,
      markAllNotificationsAsRead,
      deleteNotification,
    ]
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
