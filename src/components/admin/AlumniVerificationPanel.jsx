import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import { adminService } from '../../services/adminService.js';
import { CAMPUS_BRANCHES, TOTAL_CAMPUS_BRANCHES } from '../../data/mockData';
import { formatLastUpdated } from '../../utils/dateFormat';
import {
  ALUMNI_VERIFICATION_STATUS,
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
  const { currentUser } = useAppData();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const [verPage, setVerPage] = useState({
    content: [],
    page: 0,
    size: 8,
    totalElements: 0,
    totalPages: 0,
    stats: { total: 0, pending: 0, approved: 0, rejected: 0 },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isMutating, setIsMutating] = useState(false);

  const [viewingAlumniId, setViewingAlumniId] = useState('');
  const [pendingDecision, setPendingDecision] = useState(null);
  const [sessionLogs, setSessionLogs] = useState([]);
  const [showActivityFeed, setShowActivityFeed] = useState(false);
  const requestIdRef = useRef(0);

  const recordSessionLog = useCallback(
    (actionType, targetName, reason = '', details = '') => {
      const entry = {
        id: `av-act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actionType,
        timestamp: new Date().toISOString(),
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        targetName,
        reason: String(reason || '').trim(),
        details: String(details || '').trim(),
      };
      setSessionLogs((prev) => [entry, ...prev].slice(0, 50));
    },
    [currentUser?.email, currentUser?.name]
  );

  const loadAlumni = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');
    try {
      const response = await adminService.listAlumniVerifications({
        search: searchTerm.trim() || undefined,
        branchCode: branchFilter === 'All' ? undefined : branchFilter,
        status: verificationFilter === 'ALL' ? undefined : verificationFilter,
        page: page - 1,
        size: pageSize,
      });
      if (requestId !== requestIdRef.current) return;
      setVerPage(response);
    } catch (loadError) {
      if (requestId === requestIdRef.current) {
        setError(loadError?.message || 'Unable to load alumni verification records.');
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [branchFilter, page, pageSize, searchTerm, verificationFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, verificationFilter, branchFilter, pageSize]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAlumni();
    }, searchTerm.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [loadAlumni, searchTerm]);

  const alumniUsers = verPage.content || [];
  const stats = verPage.stats || { total: 0, pending: 0, approved: 0, rejected: 0 };

  const yearOptions = useMemo(() => extractAlumniYearOptions(alumniUsers), [alumniUsers]);

  const visibleAlumni = useMemo(
    () =>
      filterAndSortAlumniVerification(alumniUsers, {
        searchTerm: '',
        verificationFilter: 'ALL',
        branchFilter: 'All',
        yearFilter,
        sortBy,
      }),
    [alumniUsers, sortBy, yearFilter]
  );

  const totalPages = Math.max(1, Number(verPage.totalPages) || 1);
  const currentPage = (Number(verPage.page) || 0) + 1;
  const totalItems = Number(verPage.totalElements) || 0;
  const startIndex = totalItems ? (currentPage - 1) * pageSize : 0;
  const endIndex = Math.min(startIndex + visibleAlumni.length, totalItems);

  const viewingAlumni = useMemo(
    () => alumniUsers.find((a) => a.id === viewingAlumniId) || null,
    [alumniUsers, viewingAlumniId]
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

  const handleConfirmDecision = async (reason) => {
    if (!pendingDecision?.alumnus || isMutating) return;
    const { actionType, alumnus } = pendingDecision;
    const trimmedReason = String(reason || '').trim();

    if (actionType === 'reject' && !trimmedReason) {
      showToast({
        type: 'error',
        title: 'Rejection reason required',
        message: 'Please provide a reason when rejecting an alumni verification application.',
      });
      return;
    }

    setIsMutating(true);
    try {
      await adminService.updateAlumniVerification(alumnus.id, {
        action: actionType === 'approve' ? 'APPROVE' : 'REJECT',
        reason: trimmedReason,
      });
      recordSessionLog(
        actionType === 'approve' ? 'ALUMNI_APPROVED' : 'ALUMNI_REJECTED',
        alumnus.name,
        trimmedReason,
        actionType === 'approve' ? 'Approved alumni verification.' : 'Rejected alumni verification.'
      );
      showToast({
        type: actionType === 'approve' ? 'success' : 'info',
        title:
          actionType === 'approve'
            ? 'Alumni application approved'
            : 'Alumni application rejected',
        message:
          actionType === 'approve'
            ? `${alumnus.name} is now APPROVED and displays a Verified Alumni badge.`
            : `${alumnus.name}'s verification application was marked REJECTED.`,
      });
      setPendingDecision(null);
      await loadAlumni();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Verification update failed',
        message: err?.message || 'Unable to update alumni verification status.',
      });
    } finally {
      setIsMutating(false);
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
              className={`btn btn-sm ${verificationFilter === tab.key ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setVerificationFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="um-controls-grid">
          <div className="um-control-field">
            <label htmlFor="av-search" className="um-control-label">
              Search Name, Email, or Company
            </label>
            <input
              id="av-search"
              type="search"
              className="form-input"
              placeholder="Search name, email, company, role..."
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
            <label htmlFor="av-sort-by" className="um-control-label">
              Sort By
            </label>
            <select
              id="av-sort-by"
              className="form-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">Newest submissions</option>
              <option value="name-asc">Name (A–Z)</option>
              <option value="name-desc">Name (Z–A)</option>
            </select>
          </div>
        </div>

        <div className="um-controls-meta">
          <span>
            {totalItems === 0
              ? '0 matching applications'
              : `Showing ${startIndex + 1}–${endIndex} of ${totalItems} applications`}
          </span>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
            {hasActiveFilters && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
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

      <article className="card um-table-card">
        {error ? (
          <div className="um-empty-state" role="alert">
            <h3>Unable to load alumni verification applications</h3>
            <p>{error}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadAlumni()}>
              Retry
            </button>
          </div>
        ) : isLoading ? (
          <div className="um-empty-state" role="status">
            <p>Loading alumni verification applications…</p>
          </div>
        ) : visibleAlumni.length === 0 ? (
          <div className="um-empty-state" role="status">
            <h3>
              {totalItems === 0 ? 'No alumni applications found' : 'No applications match your filters'}
            </h3>
            <p>
              {totalItems === 0
                ? 'Alumni profiles awaiting verification will appear here.'
                : 'Try clearing your search query, status, department, or graduation year filter.'}
            </p>
            {hasActiveFilters && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                Clear All Filters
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
                    <th scope="col">Submitted Info</th>
                    <th scope="col">Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAlumni.map((person) => {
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
                              <span className="um-user-submeta">{person.email}</span>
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
                            {person.submittedAt && (
                              <span className="um-user-submeta">
                                Submitted {formatLastUpdated(person.submittedAt)}
                              </span>
                            )}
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
                              disabled={isApproved || isMutating}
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
                              disabled={isRejected || isMutating}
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

            <div className="um-pagination-bar">
              <span className="um-activity-meta">
                Page {currentPage} of {totalPages} ({totalItems} applications)
              </span>

              <div className="um-pagination-controls" role="navigation" aria-label="Alumni pagination">
                <button
                  type="button"
                  className="um-page-btn"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1 || isLoading}
                >
                  &larr; Prev
                </button>

                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pg) => (
                  <button
                    key={pg}
                    type="button"
                    className={`um-page-btn ${pg === currentPage ? 'is-current' : ''}`}
                    aria-current={pg === currentPage ? 'page' : undefined}
                    onClick={() => setPage(pg)}
                  >
                    {pg}
                  </button>
                ))}

                <button
                  type="button"
                  className="um-page-btn"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages || isLoading}
                >
                  Next &rarr;
                </button>
              </div>
            </div>
          </>
        )}
      </article>

      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
              Session Alumni Verification Activity ({sessionLogs.length})
            </h3>
            <p className="um-user-submeta" style={{ margin: '0.2rem 0 0' }}>
              Recent decisions performed in this session (persisted on backend audit logs).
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
            {sessionLogs.length === 0 ? (
              <p className="card-muted" style={{ margin: 0 }}>
                No alumni approval or rejection decisions performed in this session yet.
              </p>
            ) : (
              <div className="um-activity-list">
                {sessionLogs.slice(0, 12).map((entry) => (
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
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </article>

      <AlumniVerificationDetailModal
        isOpen={Boolean(viewingAlumni)}
        alumnus={viewingAlumni}
        activityLogs={sessionLogs}
        onClose={() => setViewingAlumniId('')}
        onApprove={(alumnus) => setPendingDecision({ actionType: 'approve', alumnus })}
        onReject={(alumnus) => setPendingDecision({ actionType: 'reject', alumnus })}
      />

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
