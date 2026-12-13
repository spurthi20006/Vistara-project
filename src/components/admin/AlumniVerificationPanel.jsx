import { useState, useMemo, useEffect } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import { CAMPUS_BRANCHES, TOTAL_CAMPUS_BRANCHES } from '../../data/mockData';
import { formatLastUpdated } from '../../utils/dateFormat';
import { paginateUsers } from '../../utils/userManagement';
import {
  ALUMNI_VERIFICATION_STATUS,
  computeAlumniVerificationStats,
  extractAlumniYearOptions,
  filterAndSortAlumniVerification,
  getSubmittedVerificationInfo,
  normalizeAlumniVerificationStatus,
} from '../../utils/alumniVerification';
import { AlumniVerificationBadge } from '../AlumniVerificationBadge';
import { AlumniVerificationDetailModal } from './AlumniVerificationDetailModal';
import { AlumniVerificationConfirmModal } from './AlumniVerificationConfirmModal';
import './UserManagementPanel.css';
import './StudentVerificationPanel.css';

const PAGE_SIZE_OPTIONS = [8, 15, 25];
const ALUMNI_ACTIVITY_TYPES = new Set(['ALUMNI_APPROVED', 'ALUMNI_REJECTED']);

function AlumniRowAvatar({ person }) {
  const [failed, setFailed] = useState(false);
  const initials = String(person.name || 'A')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (person.avatar && !failed) {
    return (
      <img
        src={person.avatar}
        alt={`${person.name} profile`}
        className="sv-avatar-sm"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="sv-avatar-monogram-sm" aria-hidden="true">
      {initials}
    </span>
  );
}

export function AlumniVerificationPanel() {
  const {
    adminUsers,
    adminActivityLogs,
    adminApproveAlumni,
    adminRejectAlumni,
  } = useAppData();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const [viewingAlumniId, setViewingAlumniId] = useState('');
  const [pendingDecision, setPendingDecision] = useState(null); // { actionType: 'approve' | 'reject', alumnus }
  const [showActivityFeed, setShowActivityFeed] = useState(false);

  const alumniUsers = useMemo(
    () => (adminUsers || []).filter((u) => u && u.role === 'alumni' && !u.deletedAt),
    [adminUsers]
  );

  const stats = useMemo(
    () => computeAlumniVerificationStats(alumniUsers),
    [alumniUsers]
  );

  const yearOptions = useMemo(
    () => extractAlumniYearOptions(alumniUsers),
    [alumniUsers]
  );

  const filteredAlumni = useMemo(
    () =>
      filterAndSortAlumniVerification(alumniUsers, {
        searchTerm,
        verificationFilter,
        branchFilter,
        yearFilter,
        sortBy,
      }),
    [alumniUsers, searchTerm, verificationFilter, branchFilter, yearFilter, sortBy]
  );

  useEffect(() => {
    setPage(1);
  }, [searchTerm, verificationFilter, branchFilter, yearFilter, sortBy, pageSize]);

  const pagination = useMemo(
    () => paginateUsers(filteredAlumni, page, pageSize),
    [filteredAlumni, page, pageSize]
  );

  useEffect(() => {
    if (page !== pagination.currentPage) {
      setPage(pagination.currentPage);
    }
  }, [page, pagination.currentPage]);

  const viewingAlumni = useMemo(
    () => alumniUsers.find((a) => a.id === viewingAlumniId) || null,
    [alumniUsers, viewingAlumniId]
  );

  const verificationLogs = useMemo(
    () =>
      (adminActivityLogs || []).filter((log) => ALUMNI_ACTIVITY_TYPES.has(log.actionType)),
    [adminActivityLogs]
  );

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    verificationFilter !== 'ALL' ||
    branchFilter !== 'All' ||
    yearFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchTerm('');
    setVerificationFilter('ALL');
    setBranchFilter('All');
    setYearFilter('ALL');
    setSortBy('newest');
    setPage(1);
  };

  const handleConfirmDecision = (reason) => {
    if (!pendingDecision?.alumnus) return;
    const { actionType, alumnus } = pendingDecision;
    try {
      if (actionType === 'approve') {
        adminApproveAlumni(alumnus.id, reason);
        showToast({
          type: 'success',
          title: 'Alumni application approved',
          message: `${alumnus.name} is now APPROVED and displays a Verified Alumni badge.`,
        });
      } else {
        adminRejectAlumni(alumnus.id, reason);
        showToast({
          type: 'info',
          title: 'Alumni application rejected',
          message: `${alumnus.name}'s verification application was marked REJECTED.`,
        });
      }
      setPendingDecision(null);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Verification update failed',
        message: err?.message || 'Unable to update alumni verification status.',
      });
    }
  };

  return (
    <div className="um-root">
      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h2 className="um-header-title">🏅 Alumni Verification</h2>
            <p className="um-header-subtitle">
              Review alumni applications, inspect submitted verification details, and approve or
              reject verified alumni badges.
            </p>
          </div>
          <span className="tag badge-warning">{stats.pending} Pending Review</span>
        </div>

        {/* 4 Live Alumni Application KPIs */}
        <div
          className="sv-stats-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}
          aria-label="Alumni verification statistics"
        >
          <div className="um-stat-card">
            <span className="um-stat-label">Total Applications</span>
            <span className="um-stat-value">{stats.total}</span>
            <span className="um-stat-foot">All alumni profiles</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Pending Applications</span>
            <span className="um-stat-value">{stats.pending}</span>
            <span className="um-stat-foot">Awaiting admin review</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Approved Applications</span>
            <span className="um-stat-value">{stats.approved}</span>
            <span className="um-stat-foot">Verified badge active</span>
          </div>
          <div className={`um-stat-card ${stats.rejected > 0 ? 'is-warning' : ''}`}>
            <span className="um-stat-label">Rejected Applications</span>
            <span className="um-stat-value">{stats.rejected}</span>
            <span className="um-stat-foot">Verification declined</span>
          </div>
        </div>
      </article>

      {/* Search, Filters & Quick Status Tabs */}
      <article className="card um-controls-card" aria-label="Filter alumni applications">
        <div className="filter-bar" role="group" aria-label="Quick verification status filters" style={{ marginBottom: 0 }}>
          {[
            { key: 'ALL', label: `All (${stats.total})` },
            { key: ALUMNI_VERIFICATION_STATUS.PENDING, label: `Pending (${stats.pending})` },
            { key: ALUMNI_VERIFICATION_STATUS.APPROVED, label: `Approved (${stats.approved})` },
            { key: ALUMNI_VERIFICATION_STATUS.REJECTED, label: `Rejected (${stats.rejected})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`btn btn-sm ${
                verificationFilter === tab.key ? 'btn-primary' : 'btn-outline'
              }`}
              onClick={() => setVerificationFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="um-controls-grid">
          <div className="um-control-field">
            <label htmlFor="av-search" className="um-control-label">
              Search Alumni, Company, or USN
            </label>
            <input
              id="av-search"
              type="search"
              className="form-input"
              placeholder="Search name, company, role, email, or USN..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="um-control-field">
            <label htmlFor="av-filter-branch" className="um-control-label">
              Department ({TOTAL_CAMPUS_BRANCHES})
            </label>
            <select
              id="av-filter-branch"
              className="form-select"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
            >
              <option value="All">All Departments</option>
              {CAMPUS_BRANCHES.map((branch) => (
                <option key={branch.code} value={branch.code}>
                  {branch.label}
                </option>
              ))}
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="av-filter-year" className="um-control-label">
              Graduation Year
            </label>
            <select
              id="av-filter-year"
              className="form-select"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
            >
              <option value="ALL">All Years</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  Class of {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="av-filter-status" className="um-control-label">
              Verification Status
            </label>
            <select
              id="av-filter-status"
              className="form-select"
              value={verificationFilter}
              onChange={(e) => setVerificationFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value={ALUMNI_VERIFICATION_STATUS.PENDING}>Pending</option>
              <option value={ALUMNI_VERIFICATION_STATUS.APPROVED}>Approved</option>
              <option value={ALUMNI_VERIFICATION_STATUS.REJECTED}>Rejected</option>
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="av-sort-by" className="um-control-label">
              Sort By
            </label>
            <select
              id="av-sort-by"
              className="form-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">Newest applications</option>
              <option value="oldest">Oldest applications</option>
              <option value="name-asc">Name ascending (A–Z)</option>
              <option value="name-desc">Name descending (Z–A)</option>
            </select>
          </div>
        </div>

        <div className="um-controls-meta">
          <span>
            {pagination.totalItems === 0
              ? '0 matching alumni applications'
              : `Showing ${pagination.startIndex + 1}–${pagination.endIndex} of ${pagination.totalItems} applications`}
          </span>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ minHeight: '36px' }}
                onClick={handleResetFilters}
              >
                Reset Filters
              </button>
            )}
            <label
              htmlFor="av-page-size"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem' }}
            >
              <span>Rows:</span>
              <select
                id="av-page-size"
                className="form-select"
                style={{ width: 'auto', minHeight: '36px', padding: '0.25rem 0.5rem' }}
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
              >
                {PAGE_SIZE_OPTIONS.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </article>

      {/* Applications Listing */}
      <article className="card um-table-card">
        {pagination.items.length === 0 ? (
          <div className="um-empty-state" role="status">
            <h3>
              {verificationFilter === ALUMNI_VERIFICATION_STATUS.PENDING && !searchTerm
                ? 'No pending alumni applications'
                : alumniUsers.length === 0
                ? 'No alumni applications yet'
                : 'No alumni applications match your filters'}
            </h3>
            <p>
              {verificationFilter === ALUMNI_VERIFICATION_STATUS.PENDING && !searchTerm
                ? 'All current alumni applications have been reviewed. New alumni registrations will appear here automatically as PENDING.'
                : 'Try clearing or adjusting your search, department, graduation year, or status filters.'}
            </p>
            {hasActiveFilters && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                Show All Applications
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="um-table-wrap">
              <table className="um-table sv-table">
                <thead>
                  <tr>
                    <th scope="col">Alumni</th>
                    <th scope="col">Graduation Year</th>
                    <th scope="col">Department</th>
                    <th scope="col">Company &amp; Designation</th>
                    <th scope="col">Submitted Verification Info</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.items.map((person) => {
                    const status = normalizeAlumniVerificationStatus(person);
                    const isApproved = status === ALUMNI_VERIFICATION_STATUS.APPROVED;
                    const isRejected = status === ALUMNI_VERIFICATION_STATUS.REJECTED;
                    const submittedInfo = getSubmittedVerificationInfo(person);

                    return (
                      <tr key={person.id}>
                        <td data-label="Alumni">
                          <div className="sv-student-identity">
                            <AlumniRowAvatar person={person} />
                            <div className="um-user-name-cell">
                              <span className="um-user-name">{person.name}</span>
                              <span className="um-email-cell">
                                {person.email || 'No email'}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td data-label="Graduation Year">
                          {person.graduationYear ? `Class of ${person.graduationYear}` : '—'}
                        </td>

                        <td data-label="Department">
                          {person.branchCode
                            ? `${person.branchCode} · ${person.department}`
                            : person.department || '—'}
                        </td>

                        <td data-label="Company & Designation">
                          <div className="um-user-name-cell">
                            <span style={{ fontWeight: 600 }}>{person.company || 'Not specified'}</span>
                            <span className="um-user-submeta">{person.jobRole || 'Alumni Mentor'}</span>
                          </div>
                        </td>

                        <td data-label="Submitted Info">
                          <div className="um-user-name-cell">
                            {submittedInfo.length > 0 ? (
                              <div className="tag-list">
                                {submittedInfo.slice(0, 3).map((item) => (
                                  <span key={item} className="tag">
                                    {item}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="um-muted-na">Email &amp; cohort profile</span>
                            )}
                            <span className="um-user-submeta">
                              Submitted {formatLastUpdated(person.submittedAt || person.joinedAt)}
                            </span>
                          </div>
                        </td>

                        <td data-label="Status">
                          <div className="um-user-name-cell">
                            <AlumniVerificationBadge record={person} showNonApproved compact />
                            {person.verificationReason && (
                              <span className="um-user-submeta" title={person.verificationReason}>
                                {person.verificationReason.length > 36
                                  ? `${person.verificationReason.slice(0, 36)}…`
                                  : person.verificationReason}
                              </span>
                            )}
                          </div>
                        </td>

                        <td data-label="Actions">
                          <div className="um-actions-cell">
                            <button
                              type="button"
                              className="btn btn-outline um-action-btn"
                              onClick={() => setViewingAlumniId(person.id)}
                              aria-label={`View details for ${person.name}`}
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary um-action-btn"
                              disabled={isApproved}
                              onClick={() =>
                                setPendingDecision({ actionType: 'approve', alumnus: person })
                              }
                              aria-label={`Approve ${person.name}`}
                            >
                              {isApproved ? 'Approved' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger um-action-btn"
                              disabled={isRejected}
                              onClick={() =>
                                setPendingDecision({ actionType: 'reject', alumnus: person })
                              }
                              aria-label={`Reject ${person.name}`}
                            >
                              {isRejected ? 'Rejected' : 'Reject'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="um-pagination-bar">
              <span className="um-activity-meta">
                Page {pagination.currentPage} of {pagination.totalPages} ({pagination.totalItems}{' '}
                applications)
              </span>

              <div className="um-pagination-controls" role="navigation" aria-label="Alumni pagination">
                <button
                  type="button"
                  className="um-page-btn"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={pagination.currentPage <= 1}
                >
                  &larr; Prev
                </button>

                {Array.from({ length: pagination.totalPages }, (_, idx) => idx + 1).map((pg) => (
                  <button
                    key={pg}
                    type="button"
                    className={`um-page-btn ${pg === pagination.currentPage ? 'is-current' : ''}`}
                    aria-current={pg === pagination.currentPage ? 'page' : undefined}
                    onClick={() => setPage(pg)}
                  >
                    {pg}
                  </button>
                ))}

                <button
                  type="button"
                  className="um-page-btn"
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  disabled={pagination.currentPage >= pagination.totalPages}
                >
                  Next &rarr;
                </button>
              </div>
            </div>
          </>
        )}
      </article>

      {/* Provisional Alumni Verification Activity Feed */}
      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
              Recent Alumni Verification Decisions ({verificationLogs.length})
            </h3>
            <p className="um-user-submeta" style={{ margin: '0.2rem 0 0' }}>
              Provisional browser-local log (<code>vistara-admin-activity-v1</code>). Secure
              server-side verification auditing requires future backend authorization.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setShowActivityFeed((prev) => !prev)}
          >
            {showActivityFeed ? 'Hide Activity' : 'Show Activity'}
          </button>
        </div>

        {showActivityFeed && (
          <>
            {verificationLogs.length === 0 ? (
              <p className="card-muted" style={{ margin: 0 }}>
                No alumni approval or rejection decisions recorded in this browser yet.
              </p>
            ) : (
              <div className="um-activity-list">
                {verificationLogs.slice(0, 12).map((entry) => (
                  <div key={entry.id} className="um-activity-item">
                    <div className="um-activity-top">
                      <span>
                        <strong>{entry.actionType.replace(/_/g, ' ')}</strong> &mdash;{' '}
                        {entry.targetName}
                      </span>
                      <span className="um-activity-meta">
                        {formatLastUpdated(entry.timestamp.slice(0, 10))} ·{' '}
                        {new Date(entry.timestamp).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <span>{entry.details}</span>
                    {entry.reason && (
                      <span className="um-activity-meta">Reason/Note: {entry.reason}</span>
                    )}
                    <span className="um-activity-meta">
                      Administrator: {entry.adminName}
                      {entry.adminEmail ? ` (${entry.adminEmail})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </article>

      {/* Details Modal */}
      <AlumniVerificationDetailModal
        isOpen={Boolean(viewingAlumni)}
        alumnus={viewingAlumni}
        activityLogs={adminActivityLogs}
        onClose={() => setViewingAlumniId('')}
        onApprove={(alumnus) => setPendingDecision({ actionType: 'approve', alumnus })}
        onReject={(alumnus) => setPendingDecision({ actionType: 'reject', alumnus })}
      />

      {/* Approve / Reject Confirmation Dialog */}
      <AlumniVerificationConfirmModal
        isOpen={Boolean(pendingDecision)}
        actionType={pendingDecision?.actionType || 'approve'}
        alumnus={pendingDecision?.alumnus || null}
        onConfirm={handleConfirmDecision}
        onCancel={() => setPendingDecision(null)}
      />
    </div>
  );
}
