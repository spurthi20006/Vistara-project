import { useState, useRef, useEffect, useId, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { useConnections } from '../context/ConnectionContext';
import { useNotifications } from '../context/NotificationContext';
import { useToast } from '../hooks/useToast';
import {
  getNotificationTypeMeta,
  resolveNotificationTargetUrl,
} from '../utils/notifications';
import './NotificationBell.css';

export function NotificationBell({ variant = 'navbar' }) {
  const {
    currentUser,
  } = useAppData();
  const {
    canManage,
    loading: connectionsLoading,
    error: connectionsError,
    incoming,
    loadConnections,
    acceptRequest,
    removeConnection,
  } = useConnections();
  const {
    canAccess,
    notifications,
    unreadCount,
    page,
    loading,
    error,
    loadNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
  } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const panelId = useId();
  const wrapperRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [connectionActionId, setConnectionActionId] = useState('');

  const isRequestsDropdown = variant === 'navbar';

  const incomingRequests = useMemo(() => {
    return incoming.map((connection) => ({
      id: connection.id,
      peerId: connection.peer.userId,
      name: connection.peer.name,
      avatar: connection.peer.avatar,
      subtitle: connection.peer.subtitle,
      targetUrl: connection.peer.targetUrl,
    }));
  }, [incoming]);

  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  if (!currentUser) return null;
  if (isRequestsDropdown && !canManage) return null;
  if (!isRequestsDropdown && !canAccess) return null;

  const badgeCount = isRequestsDropdown ? incomingRequests.length : unreadCount;
  const badgeText = badgeCount > 99 ? '99+' : String(badgeCount);
  const recentNotifications = notifications.slice(0, 7);

  const handleOpenRequester = (req) => {
    setIsOpen(false);
    navigate(resolveNotificationTargetUrl(req.targetUrl, currentUser));
  };

  const handleAcceptRequest = async (req) => {
    setConnectionActionId(req.peerId);
    try {
      await acceptRequest(req.peerId);
      showToast({
        type: 'success',
        title: 'Connection accepted',
        message: `You are now connected with ${req.name}.`,
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Connection update failed',
        message: error.message || 'Could not accept this request.',
      });
    } finally {
      setConnectionActionId('');
    }
  };

  const handleDeclineRequest = async (req) => {
    setConnectionActionId(req.peerId);
    try {
      await removeConnection(req.peerId);
      showToast({
        type: 'info',
        title: 'Request declined',
        message: `Removed connection request from ${req.name}.`,
      });
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Connection update failed',
        message: error.message || 'Could not decline this request.',
      });
    } finally {
      setConnectionActionId('');
    }
  };

  const handleNotificationClick = async (item) => {
    const target = resolveNotificationTargetUrl(item.targetUrl, currentUser);
    if (!item.read) {
      try {
        await markNotificationAsRead(item.id);
      } catch (error) {
        showToast({
          type: 'error',
          title: 'Could not update notification',
          message: error.message,
        });
      }
    }
    setIsOpen(false);
    navigate(target);
  };

  const handleToggleNotifications = () => {
    const shouldOpen = !isOpen;
    setIsOpen(shouldOpen);
    if (shouldOpen) {
      void loadNotifications(0, { unreadOnly: false, type: '' });
    }
  };

  const handleMarkRead = async (id) => {
    try {
      await markNotificationAsRead(id);
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Could not update notification',
        message: error.message,
      });
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsAsRead();
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Could not update notifications',
        message: error.message,
      });
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteNotification(id);
    } catch (error) {
      showToast({
        type: 'error',
        title: 'Could not delete notification',
        message: error.message,
      });
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={
        variant === 'floating' ? 'floating-notification-wrap' : 'navbar-notification-wrap'
      }
    >
      <button
        type="button"
        className={
          variant === 'floating' ? 'floating-notif-trigger' : 'navbar-notif-trigger'
        }
        onClick={isRequestsDropdown ? () => setIsOpen((prev) => !prev) : handleToggleNotifications}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={
          isRequestsDropdown
            ? `Connection requests (${badgeCount} pending)`
            : `Notifications (${badgeCount} unread)`
        }
        title={isRequestsDropdown ? 'Connection Requests' : 'Notifications'}
      >
        {isRequestsDropdown ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="12"
              cy="7"
              r="4"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M13.73 21a2 2 0 0 1-3.46 0"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        {badgeCount > 0 && (
          <span className="notif-unread-badge" aria-hidden="true">
            {badgeText}
          </span>
        )}
      </button>

      {isOpen && isRequestsDropdown && (
        <section
          id={panelId}
          className="notif-popover notif-popover-navbar"
          aria-label="Connection requests"
        >
          <div className="notif-popover-header">
            <div className="notif-popover-title-row">
              <h2>Connection Requests</h2>
              {badgeCount > 0 && (
                <span className="notif-popover-count">{badgeCount} pending</span>
              )}
            </div>
          </div>

          {connectionsError ? (
            <div className="notif-empty-state" role="alert">
              <strong>Connection requests could not be loaded</strong>
              <p>{connectionsError}</p>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={loadConnections}
              >
                Retry
              </button>
            </div>
          ) : connectionsLoading ? (
            <div className="notif-empty-state" role="status">
              Loading connection requests...
            </div>
          ) : incomingRequests.length === 0 ? (
            <div className="notif-empty-state">
              <span className="notif-empty-icon" aria-hidden="true">
                🤝
              </span>
              <strong>No pending connection requests</strong>
              <p>Incoming peer and mentor connection requests will appear here.</p>
            </div>
          ) : (
            <div className="notif-requests-section">
              <div className="notif-requests-list" role="list">
                {incomingRequests.map((req) => (
                  <div key={req.id} role="listitem" className="notif-request-item">
                    <button
                      type="button"
                      className="notif-request-person"
                      onClick={() => handleOpenRequester(req)}
                    >
                      {req.avatar ? (
                        <img
                          src={req.avatar}
                          alt=""
                          width="34"
                          height="34"
                          className="notif-item-avatar"
                        />
                      ) : (
                        <span className="notif-item-icon-badge" aria-hidden="true">
                          🤝
                        </span>
                      )}
                      <div className="notif-request-meta">
                        <span className="notif-item-title">{req.name}</span>
                        <span className="notif-request-sub">{req.subtitle}</span>
                      </div>
                    </button>
                    <div className="notif-request-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        disabled={Boolean(connectionActionId)}
                        onClick={() => handleAcceptRequest(req)}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        disabled={Boolean(connectionActionId)}
                        onClick={() => handleDeclineRequest(req)}
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {isOpen && !isRequestsDropdown && (
        <section
          id={panelId}
          className="notif-popover notif-popover-floating"
          aria-label="Recent notifications"
        >
          <div className="notif-popover-header">
            <div className="notif-popover-title-row">
              <h2>Notifications</h2>
              {unreadCount > 0 && (
                <span className="notif-popover-count">{unreadCount} new</span>
              )}
            </div>
            {notifications.length > 0 && unreadCount > 0 && (
              <button
                type="button"
                className="notif-mark-all-btn"
                onClick={handleMarkAll}
              >
                Mark all as read
              </button>
            )}
          </div>

          {error ? (
            <div className="notif-empty-state" role="alert">
              <strong>Notifications could not be loaded</strong>
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void loadNotifications(page)}
                disabled={loading}
              >
                Retry
              </button>
            </div>
          ) : loading ? (
            <div className="notif-empty-state" role="status">
              <strong>Loading notifications…</strong>
            </div>
          ) : recentNotifications.length === 0 ? (
            <div className="notif-empty-state">
              <span className="notif-empty-icon" aria-hidden="true">
                🔔
              </span>
              <strong>You&apos;re all caught up</strong>
              <p>
                {currentUser?.role === 'alumni'
                  ? 'Connection updates, project interactions, and campus announcements will appear here.'
                  : currentUser?.role === 'community'
                  ? 'Membership requests and community updates will appear here.'
                  : 'Connection updates, project activity, community decisions, and official announcements will appear here.'}
              </p>
            </div>
          ) : (
            <div className="notif-popover-list" role="list">
              {recentNotifications.map((item) => {
                const meta = getNotificationTypeMeta(item.type);
                return (
                  <div
                    key={item.id}
                    role="listitem"
                    className={`notif-item ${item.read ? 'is-read' : 'is-unread'}`}
                  >
                    <button
                      type="button"
                      className="notif-item-main"
                      onClick={() => handleNotificationClick(item)}
                    >
                      <div className="notif-item-avatar-wrap" aria-hidden="true">
                        <span className="notif-item-icon-badge">{meta.icon}</span>
                        {!item.read && <span className="notif-unread-dot" />}
                      </div>
                      <div className="notif-item-body">
                        <div className="notif-item-top">
                          <span className="notif-item-title">{item.title}</span>
                        </div>
                        <p className="notif-item-desc">{item.description}</p>
                        <div className="notif-item-meta">
                          <span className="tag tag-xs">{meta.label}</span>
                          <time dateTime={item.createdAt}>
                            {Number.isNaN(Date.parse(item.createdAt))
                              ? item.createdAt
                              : new Date(item.createdAt).toLocaleString()}
                          </time>
                        </div>
                      </div>
                    </button>
                    <div className="notif-item-actions">
                      {!item.read && (
                        <button
                          type="button"
                          className="notif-action-icon"
                          onClick={() => handleMarkRead(item.id)}
                          aria-label={`Mark "${item.title}" as read`}
                          title="Mark as read"
                        >
                          ✓
                        </button>
                      )}
                      <button
                        type="button"
                        className="notif-action-icon notif-action-delete"
                        onClick={() => handleDelete(item.id)}
                        aria-label={`Delete notification "${item.title}"`}
                        title="Delete notification"
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="notif-popover-footer">
            <Link
              to="/notifications"
              className="btn btn-primary btn-sm notif-view-all-btn"
              onClick={() => setIsOpen(false)}
            >
              View All
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
