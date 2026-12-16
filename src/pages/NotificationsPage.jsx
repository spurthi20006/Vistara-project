import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { useAppData } from '../context/AppDataContext';
import { useNotifications } from '../context/NotificationContext';
import { useToast } from '../hooks/useToast';
import {
  getNotificationTypeMeta,
  resolveNotificationTargetUrl,
} from '../utils/notifications';
import './NotificationsPage.css';

const FILTER_TABS = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'connections', label: 'Connections' },
  { key: 'messages', label: 'Messages' },
  { key: 'activity', label: 'Projects & Posts' },
  { key: 'events', label: 'Events & Opportunities' },
];

export function NotificationsPage() {
  const { currentUser } = useAppData();
  const {
    notifications,
    unreadCount,
    page,
    totalElements,
    totalPages,
    loading,
    error,
    loadNotifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
  } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [activeFilter, setActiveFilter] = useState('all');

  const isCommunity = currentUser?.role === 'community';

  useEffect(() => {
    void loadNotifications(0);
  }, [loadNotifications]);

  const tabs = useMemo(() => {
    if (isCommunity) {
      return [
        { key: 'all', label: 'All' },
        { key: 'unread', label: 'Unread' },
        { key: 'connections', label: 'Join Requests' },
        { key: 'events', label: 'Events' },
        { key: 'activity', label: 'Tasks & Feedback' },
        { key: 'announcements', label: 'Updates' },
      ];
    }
    return FILTER_TABS;
  }, [isCommunity]);

  const visibleNotifications = useMemo(() => {
    if (activeFilter === 'all') return notifications;
    if (activeFilter === 'unread') {
      return notifications.filter((item) => !item.read);
    }
    return notifications.filter((item) => {
      const meta = getNotificationTypeMeta(item.type);
      if (!isCommunity && activeFilter === 'events') {
        return (
          meta.filterGroup === 'events' ||
          meta.filterGroup === 'announcements' ||
          meta.filterGroup === 'opportunities'
        );
      }
      return meta.filterGroup === activeFilter;
    });
  }, [notifications, activeFilter, isCommunity]);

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

  const handleOpenNotification = async (item) => {
    const target = resolveNotificationTargetUrl(item.targetUrl, currentUser);
    if (!item.read) await handleMarkRead(item.id);
    navigate(target);
  };

  const handleMarkAll = async () => {
    try {
      const result = await markAllNotificationsAsRead();
      if (result.updatedCount > 0) {
        showToast({
          type: 'success',
          title: 'All caught up',
          message: 'All notifications have been marked as read.',
        });
      }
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

  const handlePageChange = (nextPage) => {
    void loadNotifications(nextPage);
  };

  const handleBack = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate(isCommunity ? '/profile' : '/');
    }
  };

  return (
    <section className="page-section">
      <PageMeta
        title="Notifications"
        description="View your Vistara connection updates, project activity, community decisions, and official announcements."
      />
      <div className="container notifications-page-container">
        <div className="notifications-page-header">
          <div>
            <h1 className="page-title">Notifications</h1>
            <p className="page-subtitle">
              {currentUser?.role === 'alumni'
                ? 'Connection updates, project activity, and campus announcements.'
                : isCommunity
                ? 'Membership requests, community updates, and campus announcements.'
                : 'Connection updates, project activity, community decisions, and official announcements.'}
            </p>
          </div>
          <div className="notifications-header-actions">
            {unreadCount > 0 && (
              <span className="tag notifications-unread-pill">
                {unreadCount} Unread
              </span>
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleBack}
            >
              Back
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={unreadCount === 0 || loading}
              onClick={handleMarkAll}
            >
              Mark all as read
            </button>
          </div>
        </div>

        <div className="notifications-filter-bar" role="tablist" aria-label="Filter notifications">
          {tabs.map((tab) => {
            const label =
              tab.key === 'unread'
                ? `Unread (${unreadCount})`
                : tab.key === 'all'
                ? `All (${totalElements})`
                : tab.label;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeFilter === tab.key}
                className={`btn btn-sm ${
                  activeFilter === tab.key ? 'btn-primary' : 'btn-outline'
                }`}
                onClick={() => setActiveFilter(tab.key)}
              >
                {label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="card notifications-empty-card" role="alert">
            <h2>Notifications could not be loaded</h2>
            <p className="card-muted">{error}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handlePageChange(page)}
              disabled={loading}
            >
              Retry
            </button>
          </div>
        )}

        {loading && (
          <div className="card notifications-empty-card" role="status">
            <p>Loading notifications…</p>
          </div>
        )}

        {!loading && !error && visibleNotifications.length === 0 ? (
          <div className="card notifications-empty-card">
            <span className="notifications-empty-emoji" aria-hidden="true">
              🔔
            </span>
            <h2>
              {notifications.length === 0
                ? 'No notifications yet'
                : 'No notifications in this filter'}
            </h2>
            <p className="card-muted">
              {notifications.length === 0
                ? 'Backend notifications about connections, projects, communities, and announcements will appear here.'
                : 'Try switching back to All to inspect your earlier campus activity.'}
            </p>
            {notifications.length > 0 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setActiveFilter('all')}
              >
                Show All Notifications
              </button>
            )}
          </div>
        ) : !loading && !error ? (
          <div className="notifications-list" role="list">
            {visibleNotifications.map((item) => {
              const meta = getNotificationTypeMeta(item.type);
              return (
                <article
                  key={item.id}
                  role="listitem"
                  className={`card notification-row-card ${
                    item.read ? 'is-read' : 'is-unread'
                  }`}
                >
                  <button
                    type="button"
                    className="notification-row-clickable"
                    onClick={() => handleOpenNotification(item)}
                  >
                    <div className="notification-row-avatar-col" aria-hidden="true">
                      <span className="notification-row-icon">{meta.icon}</span>
                      {!item.read && <span className="notification-row-unread-dot" />}
                    </div>

                    <div className="notification-row-content">
                      <div className="notification-row-top">
                        <span className="tag tag-sm">{meta.label}</span>
                        <time className="notification-row-time" dateTime={item.createdAt}>
                          {Number.isNaN(Date.parse(item.createdAt))
                            ? item.createdAt
                            : new Date(item.createdAt).toLocaleString()}
                        </time>
                      </div>
                      <h2 className="notification-row-title">{item.title}</h2>
                      <p className="notification-row-desc">{item.description}</p>
                    </div>
                  </button>

                  <div className="notification-row-actions">
                    {!item.read && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleMarkRead(item.id)}
                      >
                        Mark as Read
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm notification-row-delete-btn"
                      onClick={() => handleDelete(item.id)}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}
        {!loading && !error && totalPages > 1 && (
          <div className="notifications-pagination" aria-label="Notification pages">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page <= 0}
              onClick={() => handlePageChange(page - 1)}
            >
              Previous
            </button>
            <span>Page {page + 1} of {totalPages}</span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={page + 1 >= totalPages}
              onClick={() => handlePageChange(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
