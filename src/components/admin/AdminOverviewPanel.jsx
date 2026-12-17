import { useCallback, useEffect, useRef, useState } from 'react';
import { adminService } from '../../services/adminService';

const NUMBER_FORMAT = new Intl.NumberFormat('en-IN');

function formatCount(value) {
  return NUMBER_FORMAT.format(Number(value) || 0);
}

function formatActionLabel(actionType) {
  return String(actionType || 'ACTION')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatTimestamp(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function computePercent(part, total) {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.round(((Number(part) || 0) / total) * 100));
}

export function AdminOverviewPanel({ onNavigateSection }) {
  const [overview, setOverview] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const requestSeqRef = useRef(0);

  const loadOverview = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setIsLoading(true);
    setError('');
    try {
      const data = await adminService.getDashboardOverview();
      if (seq !== requestSeqRef.current) return;
      setOverview(data);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setError(err?.message || 'Unable to load dashboard overview statistics.');
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const users = overview?.users || {
    totalRegistered: 0,
    nonDeleted: 0,
    active: 0,
    suspended: 0,
    deleted: 0,
    byRole: { student: 0, alumni: 0, community: 0, admin: 0 },
  };
  const studentsVer = overview?.verifications?.students || { total: 0, verified: 0, unverified: 0 };
  const alumniVer = overview?.verifications?.alumni || { total: 0, pending: 0, approved: 0, rejected: 0 };
  const communities = overview?.communities || {
    total: 0,
    active: 0,
    requests: { pending: 0, approved: 0, rejected: 0 },
  };
  const activity = overview?.activity || {
    publishedPosts: 0,
    publishedQuestions: 0,
    publishedAnswers: 0,
    activeProjects: 0,
    acceptedConnections: 0,
  };
  const recentAuditLogs = overview?.recentAuditLogs || [];

  return (
    <div className="adash-overview-stack">
      <article className="card adash-panel">
        <div className="adash-placeholder-head">
          <div>
            <h2 className="adash-placeholder-title">Platform Overview</h2>
            <p className="card-muted" style={{ marginBottom: 0 }}>
              Live database-backed metrics across Vistara accounts, verifications, communities, and activity.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void loadOverview()}
            disabled={isLoading}
          >
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {error && (
          <div className="error-summary" role="alert">
            <div>
              <strong>Unable to load overview statistics</strong>
              <p style={{ margin: '0.25rem 0 0' }}>{error}</p>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void loadOverview()}
              style={{ marginTop: '0.5rem' }}
            >
              Retry
            </button>
          </div>
        )}

        {isLoading && !overview ? (
          <div className="adash-kpi-grid" aria-busy="true" aria-label="Loading dashboard metrics">
            {[1, 2, 3, 4].map((slot) => (
              <div key={slot} className="adash-kpi-card adash-skeleton-card">
                <span className="adash-kpi-label">Loading...</span>
                <strong className="adash-kpi-value">—</strong>
              </div>
            ))}
          </div>
        ) : overview ? (
          <div className="adash-kpi-grid">
            <div className="adash-kpi-card">
              <span className="adash-kpi-label">Total Registered Users</span>
              <strong className="adash-kpi-value">{formatCount(users.totalRegistered)}</strong>
              <span className="adash-kpi-meta">
                {formatCount(users.nonDeleted)} non-deleted · {formatCount(users.deleted)} deleted
              </span>
            </div>

            <div className="adash-kpi-card is-success">
              <span className="adash-kpi-label">Active Users</span>
              <strong className="adash-kpi-value">{formatCount(users.active)}</strong>
              <span className="adash-kpi-meta">Non-deleted with ACTIVE status</span>
            </div>

            <div className="adash-kpi-card is-warning">
              <span className="adash-kpi-label">Suspended Users</span>
              <strong className="adash-kpi-value">{formatCount(users.suspended)}</strong>
              <span className="adash-kpi-meta">Non-deleted with SUSPENDED status</span>
            </div>

            <div className="adash-kpi-card is-danger">
              <span className="adash-kpi-label">Soft-Deleted Users</span>
              <strong className="adash-kpi-value">{formatCount(users.deleted)}</strong>
              <span className="adash-kpi-meta">Deactivated accounts (preserved history)</span>
            </div>
          </div>
        ) : null}
      </article>

      {overview && (
        <>
          <div className="adash-two-col">
            <article className="card adash-panel">
              <div className="adash-placeholder-head">
                <div>
                  <h3 className="adash-section-title">Account Distribution</h3>
                  <p className="card-muted" style={{ marginBottom: 0 }}>
                    Non-deleted accounts ({formatCount(users.nonDeleted)}) by role and status.
                  </p>
                </div>
              </div>

              <div className="adash-dist-list">
                {[
                  { key: 'student', label: 'Student Accounts', count: users.byRole.student },
                  { key: 'alumni', label: 'Alumni Accounts', count: users.byRole.alumni },
                  { key: 'community', label: 'Community Accounts', count: users.byRole.community },
                  { key: 'admin', label: 'Admin Accounts', count: users.byRole.admin },
                ].map((item) => {
                  const pct = computePercent(item.count, users.nonDeleted);
                  return (
                    <div key={item.key} className="adash-dist-row">
                      <div className="adash-dist-head">
                        <span>{item.label}</span>
                        <strong>
                          {formatCount(item.count)} ({pct}%)
                        </strong>
                      </div>
                      <div className="adash-dist-track" aria-hidden="true">
                        <div className="adash-dist-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="adash-status-pills" aria-label="Account status breakdown">
                <span className="tag badge-success">Active: {formatCount(users.active)}</span>
                <span className="tag badge-warning">Suspended: {formatCount(users.suspended)}</span>
                <span className="tag badge-error">Deleted: {formatCount(users.deleted)}</span>
              </div>
            </article>

            <article className="card adash-panel">
              <div className="adash-placeholder-head">
                <div>
                  <h3 className="adash-section-title">Verifications &amp; Community Requests</h3>
                  <p className="card-muted" style={{ marginBottom: 0 }}>
                    Separate queues for Student, Alumni, and Community workflows.
                  </p>
                </div>
              </div>

              <div className="adash-ver-grid">
                <div className="adash-ver-box">
                  <div className="adash-ver-top">
                    <strong>Students ({formatCount(studentsVer.total)})</strong>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onNavigateSection?.('student-verification')}
                    >
                      Open
                    </button>
                  </div>
                  <div className="adash-ver-metrics">
                    <span>Verified: <strong>{formatCount(studentsVer.verified)}</strong></span>
                    <span>Unverified Students: <strong>{formatCount(studentsVer.unverified)}</strong></span>
                  </div>
                </div>

                <div className="adash-ver-box">
                  <div className="adash-ver-top">
                    <strong>Alumni ({formatCount(alumniVer.total)})</strong>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onNavigateSection?.('alumni-verification')}
                    >
                      Open
                    </button>
                  </div>
                  <div className="adash-ver-metrics">
                    <span>Pending Alumni: <strong>{formatCount(alumniVer.pending)}</strong></span>
                    <span>Approved: <strong>{formatCount(alumniVer.approved)}</strong></span>
                    <span>Rejected: <strong>{formatCount(alumniVer.rejected)}</strong></span>
                  </div>
                </div>

                <div className="adash-ver-box">
                  <div className="adash-ver-top">
                    <strong>
                      Communities ({formatCount(communities.active)} active / {formatCount(communities.total)} total)
                    </strong>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onNavigateSection?.('community-requests')}
                    >
                      Requests
                    </button>
                  </div>
                  <div className="adash-ver-metrics">
                    <span>Pending Requests: <strong>{formatCount(communities.requests.pending)}</strong></span>
                    <span>Approved: <strong>{formatCount(communities.requests.approved)}</strong></span>
                    <span>Rejected: <strong>{formatCount(communities.requests.rejected)}</strong></span>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <article className="card adash-panel">
            <div className="adash-placeholder-head">
              <div>
                <h3 className="adash-section-title">Platform Activity</h3>
                <p className="card-muted" style={{ marginBottom: 0 }}>
                  Live totals of published content, active projects, and accepted connections.
                </p>
              </div>
            </div>

            <div className="adash-activity-grid">
              <div className="adash-kpi-card">
                <span className="adash-kpi-label">Published Feed Posts</span>
                <strong className="adash-kpi-value">{formatCount(activity.publishedPosts)}</strong>
              </div>
              <div className="adash-kpi-card">
                <span className="adash-kpi-label">Published Questions</span>
                <strong className="adash-kpi-value">{formatCount(activity.publishedQuestions)}</strong>
              </div>
              <div className="adash-kpi-card">
                <span className="adash-kpi-label">Published Answers</span>
                <strong className="adash-kpi-value">{formatCount(activity.publishedAnswers)}</strong>
              </div>
              <div className="adash-kpi-card">
                <span className="adash-kpi-label">Active Projects</span>
                <strong className="adash-kpi-value">{formatCount(activity.activeProjects)}</strong>
              </div>
              <div className="adash-kpi-card">
                <span className="adash-kpi-label">Accepted Connections</span>
                <strong className="adash-kpi-value">{formatCount(activity.acceptedConnections)}</strong>
              </div>
            </div>
          </article>

          <article className="card adash-panel">
            <div className="adash-placeholder-head">
              <div>
                <h3 className="adash-section-title">Recent Admin Activity</h3>
                <p className="card-muted" style={{ marginBottom: 0 }}>
                  Latest five recorded administrative audit entries.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onNavigateSection?.('audit-logs')}
              >
                View All Audit Logs
              </button>
            </div>

            {recentAuditLogs.length === 0 ? (
              <p className="card-muted" style={{ margin: 0 }}>
                No administrative audit records have been logged yet.
              </p>
            ) : (
              <div className="adash-audit-list">
                {recentAuditLogs.map((entry) => (
                  <div key={entry.id} className="adash-audit-row">
                    <div className="adash-audit-main">
                      <span className="tag">{formatActionLabel(entry.actionType)}</span>
                      <span className="adash-audit-actor">
                        <strong>{entry.adminName || entry.adminEmail || 'System'}</strong>
                        {entry.targetEmail ? ` → ${entry.targetEmail}` : ''}
                        {entry.targetRole ? ` (${entry.targetRole})` : ''}
                      </span>
                    </div>
                    <span className="adash-audit-time">{formatTimestamp(entry.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </article>
        </>
      )}
    </div>
  );
}
