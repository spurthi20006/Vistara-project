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
  NOTIFICATION_PAGE_SIZE,
  notificationService,
} from '../services/notificationService.js';
import { subscribeToNotifications } from '../services/notificationRealtime.js';
import { supabase } from '../services/supabaseClient.js';

const NotificationContext = createContext(null);
const FALLBACK_POLL_INTERVAL_MS = 30000;

export function matchesNotificationFilters(eventPayload, filters) {
  if (!eventPayload) return false;
  if (filters?.unreadOnly && eventPayload.read === true) {
    return false;
  }
  const activeType = String(filters?.type || '').trim().toUpperCase();
  if (activeType) {
    const eventType = String(eventPayload.notificationType || '').trim().toUpperCase();
    if (eventType !== activeType) {
      return false;
    }
  }
  return true;
}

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

export function NotificationProvider({ currentUser, authSession = null, children }) {
  const role = currentUser?.role || '';
  const ownerKey = `${currentUser?.id || ''}:${role}`;
  const canAccess = canAccessNotifications(role) && Boolean(currentUser?.id);
  const accessToken = authSession?.access_token || '';
  const [notifications, setNotifications] = useState([]);
  const [notificationsOwnerKey, setNotificationsOwnerKey] = useState(ownerKey);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(NOTIFICATION_PAGE_SIZE);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(canAccess);
  const [error, setError] = useState('');
  const [realtimeStatus, setRealtimeStatus] = useState('IDLE');
  const [connectionEventVersion, setConnectionEventVersion] = useState(0);
  const requestIdRef = useRef(0);
  const ownerKeyRef = useRef(ownerKey);
  const notificationsRef = useRef(notifications);
  const filtersRef = useRef({ unreadOnly: false, type: '' });
  const pageRef = useRef(0);
  const seenRealtimeInsertIdsRef = useRef(new Set());
  const stateBelongsToCurrentUser = notificationsOwnerKey === ownerKey;
  ownerKeyRef.current = ownerKey;
  notificationsRef.current = stateBelongsToCurrentUser ? notifications : [];
  pageRef.current = stateBelongsToCurrentUser ? page : 0;

  const loadNotifications = useCallback(
    async (requestedPage = 0, requestedFilters = filtersRef.current) => {
      if (!canAccess) return false;

      const normalizedFilters = {
        unreadOnly: requestedFilters?.unreadOnly === true,
        type: String(requestedFilters?.type || '').trim().toUpperCase(),
      };
      filtersRef.current = normalizedFilters;

      const requestId = ++requestIdRef.current;
      setLoading(true);
      setError('');
      try {
        const result = await notificationService.list(
          role,
          requestedPage,
          NOTIFICATION_PAGE_SIZE,
          normalizedFilters
        );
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

  const refreshUnreadCount = useCallback(async () => {
    if (!canAccess) return 0;
    const requestOwnerKey = ownerKey;
    try {
      const result = await notificationService.getUnreadCount(role);
      if (ownerKeyRef.current === requestOwnerKey) {
        setUnreadCount(result.unreadCount);
      }
      return result.unreadCount;
    } catch {
      return unreadCount;
    }
  }, [canAccess, ownerKey, role, unreadCount]);

  useEffect(() => {
    clearLegacyNotificationStorage();
  }, []);

  useEffect(() => {
    requestIdRef.current += 1;
    seenRealtimeInsertIdsRef.current = new Set();
    setNotificationsOwnerKey(ownerKey);
    setNotifications([]);
    setUnreadCount(0);
    setPage(0);
    setTotalElements(0);
    setTotalPages(0);
    setError('');
    setRealtimeStatus('IDLE');

    if (!canAccess) {
      setLoading(false);
      return undefined;
    }

    void loadNotifications(0);
    return () => {
      requestIdRef.current += 1;
    };
  }, [canAccess, loadNotifications, ownerKey]);

  const handleRealtimeEvent = useCallback(
    (eventName, payload) => {
      if (!canAccess || ownerKeyRef.current !== ownerKey || !payload?.id) {
        return;
      }
      const eventId = String(payload.id);

      if (eventName === 'INSERT') {
        const alreadySeen =
          seenRealtimeInsertIdsRef.current.has(eventId) ||
          notificationsRef.current.some((item) => item.id === eventId);
        if (alreadySeen) {
          return;
        }
        seenRealtimeInsertIdsRef.current.add(eventId);
        const eventType = String(payload.type || '').trim().toUpperCase();
        if (eventType === 'CONNECTION_REQUEST' || eventType === 'CONNECTION_ACCEPTED') {
          setConnectionEventVersion((count) => count + 1);
        }
        if (payload.read !== true) {
          setUnreadCount((count) => count + 1);
        }
        void refreshUnreadCount();

        if (pageRef.current === 0 && matchesNotificationFilters(payload, filtersRef.current)) {
          void loadNotifications(0, filtersRef.current);
        }
        return;
      }

      if (eventName === 'UPDATE') {
        const nextRead = payload.read === true;
        setNotifications((items) => {
          const updated = items.map((item) =>
            item.id === eventId ? { ...item, read: nextRead } : item
          );
          if (filtersRef.current.unreadOnly && nextRead) {
            return updated.filter((item) => item.id !== eventId);
          }
          return updated;
        });
        void refreshUnreadCount();
        return;
      }

      if (eventName === 'DELETE') {
        setNotifications((items) => items.filter((item) => item.id !== eventId));
        setTotalElements((count) => Math.max(0, count - 1));
        void refreshUnreadCount();
      }
    },
    [canAccess, loadNotifications, ownerKey, refreshUnreadCount]
  );

  useEffect(() => {
    if (!canAccess || !currentUser?.id || !accessToken || !supabase) {
      setRealtimeStatus('IDLE');
      return undefined;
    }

    let active = true;
    let unsubscribe;

    subscribeToNotifications({
      client: supabase,
      accessToken,
      userId: currentUser.id,
      onEvent: (eventName, payload) => {
        if (active) {
          handleRealtimeEvent(eventName, payload);
        }
      },
      onStatus: (status) => {
        if (!active) return;
        setRealtimeStatus(status || 'IDLE');
        if (status === 'SUBSCRIBED') {
          void refreshUnreadCount();
        }
      },
    })
      .then((removeChannel) => {
        if (active) {
          unsubscribe = removeChannel;
        } else {
          void removeChannel();
        }
      })
      .catch(() => {
        if (active) {
          setRealtimeStatus('CHANNEL_ERROR');
        }
      });

    return () => {
      active = false;
      if (unsubscribe) {
        void unsubscribe();
      }
    };
  }, [accessToken, canAccess, currentUser?.id, handleRealtimeEvent, refreshUnreadCount]);

  useEffect(() => {
    if (!canAccess || (realtimeStatus !== 'CHANNEL_ERROR' && realtimeStatus !== 'TIMED_OUT')) {
      return undefined;
    }
    const timerId = window.setInterval(() => {
      void refreshUnreadCount();
    }, FALLBACK_POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(timerId);
    };
  }, [canAccess, realtimeStatus, refreshUnreadCount]);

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
      void refreshUnreadCount();
      return updated;
    },
    [ownerKey, refreshUnreadCount, role]
  );

  const markAllNotificationsAsRead = useCallback(async () => {
    const requestOwnerKey = ownerKey;
    const result = await notificationService.markAllRead(role);
    if (ownerKeyRef.current !== requestOwnerKey) return result;
    setNotifications((items) => items.map((item) => ({ ...item, read: true })));
    setUnreadCount((count) => Math.max(0, count - result.updatedCount));
    void refreshUnreadCount();
    return result;
  }, [ownerKey, refreshUnreadCount, role]);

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
      const targetPage = page >= nextTotalPages ? Math.max(0, nextTotalPages - 1) : page;
      await loadNotifications(targetPage, filtersRef.current);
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
      realtimeStatus,
      connectionEventVersion,
      loadNotifications,
      refreshUnreadCount,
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
      realtimeStatus,
      connectionEventVersion,
      loadNotifications,
      refreshUnreadCount,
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
