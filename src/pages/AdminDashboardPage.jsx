import { useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { UserManagementPanel } from '../components/admin/UserManagementPanel';
import { StudentVerificationPanel } from '../components/admin/StudentVerificationPanel';
import { AlumniVerificationPanel } from '../components/admin/AlumniVerificationPanel';
import { CommunityRequestsPanel } from '../components/admin/CommunityRequestsPanel';
import { AnnouncementsFeedPanel } from '../components/admin/AnnouncementsFeedPanel';
import './AdminDashboardPage.css';

const ADMIN_NAV_GROUPS = [
  {
    title: 'Main',
    items: [
      {
        key: 'dashboard',
        label: 'Dashboard',
        icon: '📊',
        summary:
          'Central administrator workspace overview for monitoring Vistara modules once implemented.',
      },
      {
        key: 'user-management',
        label: 'User Management',
        icon: '👥',
        implemented: true,
        summary: 'Manage campus accounts, active status, and role assignments.',
      },
      {
        key: 'student-verification',
        label: 'Student Verification',
        icon: '🎓',
        implemented: true,
        summary: 'Verify student enrollment records and USN registrations.',
      },
      {
        key: 'alumni-verification',
        label: 'Alumni Verification',
        icon: '🏅',
        implemented: true,
        summary: 'Review and verify graduating alumni mentor profiles.',
      },
    ],
  },
  {
    title: 'Campus Operations',
    items: [
      {
        key: 'community-requests',
        label: 'Community Requests',
        icon: '📥',
        implemented: true,
        summary: 'Review pending community creation and verification requests.',
      },
      {
        key: 'announcements',
        label: 'Announcements & Home Feed',
        icon: '📢',
        implemented: true,
        summary:
          'Publish official announcements with role & branch targeting, pin posts, and moderate feed content.',
      },
    ],
  },
  {
    title: 'Communication',
    items: [
      {
        key: 'direct-messages',
        label: 'Direct Messages',
        icon: '💬',
        summary: 'Administrative communication and support messaging tools.',
      },
      {
        key: 'notifications',
        label: 'Notifications',
        icon: '🔔',
        summary: 'Configure and inspect system-wide notification alerts.',
      },
    ],
  },
  {
    title: 'Administration',
    items: [
      {
        key: 'content-reports',
        label: 'Content Reports',
        icon: '🚩',
        summary: 'Moderate flagged posts, projects, comments, and Q&A threads.',
      },
      {
        key: 'analytics',
        label: 'Analytics',
        icon: '📈',
        summary: 'Platform-wide engagement, directory growth, and platform insights.',
      },
      {
        key: 'audit-logs',
        label: 'Audit Logs',
        icon: '📝',
        summary: 'Chronological record of administrative actions and security events.',
      },
    ],
  },
];

const ALL_MODULES = ADMIN_NAV_GROUPS.flatMap((group) => group.items);
const VALID_SECTION_KEYS = new Set(ALL_MODULES.map((item) => item.key));
const REMOVED_SECTION_KEYS = new Set(['communities', 'hackathons']);

export function AdminDashboardPage() {
  const { currentUser, logout } = useAppData();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSection = searchParams.get('section');
  const activeKey =
    rawSection && VALID_SECTION_KEYS.has(rawSection) ? rawSection : 'dashboard';

  useEffect(() => {
    if (rawSection && (REMOVED_SECTION_KEYS.has(rawSection) || !VALID_SECTION_KEYS.has(rawSection))) {
      const next = new URLSearchParams(searchParams);
      next.delete('section');
      setSearchParams(next, { replace: true });
    }
  }, [rawSection, searchParams, setSearchParams]);

  const activeModule = useMemo(
    () => ALL_MODULES.find((item) => item.key === activeKey) || ALL_MODULES[0],
    [activeKey]
  );

  const handleSelectSection = (key) => {
    const next = new URLSearchParams(searchParams);
    if (!key || key === 'dashboard') {
      next.delete('section');
    } else {
      next.set('section', key);
    }
    setSearchParams(next, { replace: true });
  };

  const handleLogout = async () => {
    await logout();
    showToast({
      type: 'info',
      title: 'Administrator logged out',
      message: 'Your admin session has been cleared.',
    });
    navigate('/admin/login', { replace: true });
  };

  const adminName = currentUser?.name || 'Administrator';
  const adminEmail = currentUser?.email || '';
  const adminRoleDisplay = String(currentUser?.role || 'admin').toUpperCase();

  return (
    <>
      <PageMeta
        title="Admin Dashboard"
        description="Vistara Administrator Dashboard shell."
      />

      <header className="adash-hero-band">
        <div className="container">
          <div className="adash-header-inner">
            <div className="adash-brand">
              <div className="adash-badge-mark" aria-hidden="true">
                VA
              </div>
              <div className="adash-title-group">
                <span className="adash-kicker">Vistara Administration</span>
                <h1 className="adash-title">Admin Dashboard</h1>
                <p className="adash-subtitle">
                  <span>Signed in as <strong>{adminName}</strong></span>
                  <span className="adash-role-pill">{adminRoleDisplay}</span>
                  {adminEmail && <span>· {adminEmail}</span>}
                </p>
              </div>
            </div>

            <div className="adash-header-actions">
              <button
                type="button"
                className="btn btn-sm adash-header-btn"
                onClick={handleLogout}
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </header>

      <section className="page-section">
        <div className="container adash-workspace">
          <nav className="adash-nav" aria-label="Admin dashboard navigation">
            {ADMIN_NAV_GROUPS.map((group) => (
              <div key={group.title} className="adash-nav-group">
                <span className="adash-nav-group-title">{group.title}</span>
                {group.items.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`adash-nav-btn ${activeKey === item.key ? 'is-active' : ''}`}
                    aria-current={activeKey === item.key ? 'page' : undefined}
                    onClick={() => handleSelectSection(item.key)}
                  >
                    <span className="adash-nav-label">
                      <span className="adash-nav-icon" aria-hidden="true">
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                    </span>
                  </button>
                ))}
              </div>
            ))}

            <div className="adash-nav-group">
              <span className="adash-nav-group-title">Session</span>
              <button
                type="button"
                className="adash-nav-btn adash-nav-btn-logout"
                onClick={handleLogout}
              >
                <span className="adash-nav-label">
                  <span className="adash-nav-icon" aria-hidden="true">
                    🚪
                  </span>
                  <span>Logout</span>
                </span>
              </button>
            </div>
          </nav>

          <div className="adash-main">
            {activeKey === 'dashboard' ? (
              <>
                <article className="card adash-panel">
                  <div className="adash-placeholder-head">
                    <div>
                      <h2 className="adash-placeholder-title">Administrator Overview</h2>
                      <p className="card-muted" style={{ marginBottom: 0 }}>
                        Authenticated admin shell ready for module-by-module implementation.
                      </p>
                    </div>
                    <span className="tag badge-success">
                      User Management, Verifications, Community Requests &amp; Announcements Active
                    </span>
                  </div>

                  <div className="adash-session-grid">
                    <div className="adash-session-item">
                      <span className="adash-session-label">Administrator</span>
                      <span className="adash-session-value">{adminName}</span>
                    </div>
                    <div className="adash-session-item">
                      <span className="adash-session-label">Role</span>
                      <span className="adash-session-value">{adminRoleDisplay}</span>
                    </div>
                    <div className="adash-session-item">
                      <span className="adash-session-label">Account Email</span>
                      <span className="adash-session-value">{adminEmail || 'Configured'}</span>
                    </div>
                  </div>
                </article>

                <article className="card adash-panel">
                  <div className="adash-placeholder-head">
                    <div>
                      <h2 className="adash-placeholder-title">Admin Modules</h2>
                      <p className="card-muted" style={{ marginBottom: 0 }}>
                        Select any module below or in the sidebar to open it.
                      </p>
                    </div>
                  </div>
                  <div className="adash-modules-grid">
                    {ALL_MODULES.filter((m) => m.key !== 'dashboard').map((mod) => (
                      <button
                        key={mod.key}
                        type="button"
                        className="adash-module-tile"
                        onClick={() => handleSelectSection(mod.key)}
                      >
                        <div className="adash-module-top">
                          <strong>
                            {mod.icon} {mod.label}
                          </strong>
                          <span className={`tag ${mod.implemented ? 'badge-success' : ''}`}>
                            {mod.implemented ? 'Active Module' : 'Placeholder'}
                          </span>
                        </div>
                        <span className="card-muted" style={{ fontSize: '0.86rem' }}>
                          {mod.summary}
                        </span>
                      </button>
                    ))}
                  </div>
                </article>
              </>
            ) : activeKey === 'user-management' ? (
              <UserManagementPanel />
            ) : activeKey === 'student-verification' ? (
              <StudentVerificationPanel />
            ) : activeKey === 'alumni-verification' ? (
              <AlumniVerificationPanel />
            ) : activeKey === 'community-requests' ? (
              <CommunityRequestsPanel />
            ) : activeKey === 'announcements' ? (
              <AnnouncementsFeedPanel />
            ) : (
              <article className="card adash-panel">
                <div className="adash-placeholder-head">
                  <div>
                    <h2 className="adash-placeholder-title">
                      {activeModule.icon} {activeModule.label}
                    </h2>
                    <p className="card-muted" style={{ marginBottom: 0 }}>
                      {activeModule.summary}
                    </p>
                  </div>
                  <span className="tag badge-warning">Module Placeholder</span>
                </div>

                <div className="adash-placeholder-box" role="status">
                  <h3>{activeModule.label} is not implemented yet</h3>
                  <p>
                    This section is an intentional shell placeholder for the{' '}
                    <strong>{activeModule.label}</strong> admin module. No backend API calls or
                    simulated data mutations are active here yet.
                  </p>
                </div>

                <div>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => handleSelectSection('dashboard')}
                  >
                    &larr; Back to Admin Overview
                  </button>
                </div>
              </article>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
