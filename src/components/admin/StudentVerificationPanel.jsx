import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import { adminService } from '../../services/adminService.js';
import { CAMPUS_BRANCHES, TOTAL_CAMPUS_BRANCHES } from '../../data/mockData';
import { formatLastUpdated } from '../../utils/dateFormat';
import { ACCOUNT_STATUS } from '../../utils/userManagement';
import {
  VERIFICATION_STATUS,
  extractStudentYearOptions,
  filterAndSortStudentVerification,
  getStudentYearDisplay,
  normalizeVerificationStatus,
} from '../../utils/studentVerification';
import { StudentVerificationDetailModal } from './StudentVerificationDetailModal';
import { StudentVerificationConfirmModal } from './StudentVerificationConfirmModal';
import { UserActionConfirmModal } from './UserActionConfirmModal';
import './UserManagementPanel.css';
import './StudentVerificationPanel.css';

const PAGE_SIZE_OPTIONS = [8, 15, 25];

function formatJoinedCell(isoDate) {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function StudentRowAvatar({ student }) {
  const [failed, setFailed] = useState(false);
  const initials = String(student.name || 'S')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (student.avatar && !failed) {
    return (
      <img
        src={student.avatar}
        alt=""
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

export function StudentVerificationPanel() {
  const { currentUser } = useAppData();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const [verPage, setVerPage] = useState({
    content: [],
    page: 0,
    size: 8,
    totalElements: 0,
    totalPages: 0,
    stats: { total: 0, verified: 0, unverified: 0 },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isMutating, setIsMutating] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [viewingStudentId, setViewingStudentId] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState(null);
  const [pendingDeleteStudent, setPendingDeleteStudent] = useState(null);
  const [sessionLogs, setSessionLogs] = useState([]);
  const [showActivityFeed, setShowActivityFeed] = useState(false);
  const requestIdRef = useRef(0);

  const recordSessionLog = useCallback(
    (actionType, targetName, reason = '', details = '') => {
      const entry = {
        id: `sv-act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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

  const loadStudents = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError('');
    try {
      const response = await adminService.listStudentVerifications({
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
        setError(loadError?.message || 'Unable to load student verification records.');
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
      void loadStudents();
    }, searchTerm.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [loadStudents, searchTerm]);

  const studentUsers = verPage.content || [];
  const stats = verPage.stats || { total: 0, verified: 0, unverified: 0 };

  useEffect(() => {
    const validIdSet = new Set(studentUsers.map((s) => s.id));
    setSelectedIds((prev) => prev.filter((id) => validIdSet.has(id)));
  }, [studentUsers]);

  const yearOptions = useMemo(() => extractStudentYearOptions(studentUsers), [studentUsers]);

  const visibleStudents = useMemo(
    () =>
      filterAndSortStudentVerification(studentUsers, {
        searchTerm: '',
        verificationFilter: 'ALL',
        branchFilter: 'All',
        yearFilter,
        statusFilter,
        sortBy,
      }),
    [sortBy, statusFilter, studentUsers, yearFilter]
  );

  const totalPages = Math.max(1, Number(verPage.totalPages) || 1);
  const currentPage = (Number(verPage.page) || 0) + 1;
  const totalItems = Number(verPage.totalElements) || 0;
  const startIndex = totalItems ? (currentPage - 1) * pageSize : 0;
  const endIndex = Math.min(startIndex + visibleStudents.length, totalItems);

  const viewingStudent = useMemo(
    () => studentUsers.find((s) => s.id === viewingStudentId) || null,
    [studentUsers, viewingStudentId]
  );

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedStudents = useMemo(
    () => visibleStudents.filter((s) => selectedIdSet.has(s.id)),
    [visibleStudents, selectedIdSet]
  );

  const pageIds = visibleStudents.map((s) => s.id);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIdSet.has(id));

  const handleToggleSelectAllOnPage = () => {
    if (allOnPageSelected) {
      const pageIdSet = new Set(pageIds);
      setSelectedIds((prev) => prev.filter((id) => !pageIdSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const handleToggleRow = (studentId) => {
    setSelectedIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  };

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    verificationFilter !== 'ALL' ||
    branchFilter !== 'All' ||
    yearFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchTerm('');
    setVerificationFilter('ALL');
    setBranchFilter('All');
    setYearFilter('ALL');
    setStatusFilter('ALL');
    setSortBy('newest');
    setPage(1);
  };

  const handleConfirmVerification = async (reason) => {
    if (!pendingConfirm || !pendingConfirm.students?.length || isMutating) return;
    const { actionType, students: targetStudents } = pendingConfirm;
    const targetStatus =
      actionType === 'verify' ? VERIFICATION_STATUS.VERIFIED : VERIFICATION_STATUS.UNVERIFIED;

    setIsMutating(true);
    try {
      if (targetStudents.length === 1) {
        const target = targetStudents[0];
        await adminService.updateStudentVerification(target.id, {
          verificationStatus: targetStatus,
          reason,
        });
        recordSessionLog(
          actionType === 'verify' ? 'STUDENT_VERIFIED' : 'STUDENT_UNVERIFIED',
          target.name,
          reason,
          `Marked ${targetStatus}.`
        );
        showToast({
          type: actionType === 'verify' ? 'success' : 'info',
          title: actionType === 'verify' ? 'Student verified' : 'Marked unverified',
          message: `${target.name} has been marked ${targetStatus}.`,
        });
      } else {
        const result = await adminService.bulkUpdateStudentVerifications({
          userIds: targetStudents.map((s) => s.id),
          verificationStatus: targetStatus,
          reason,
        });
        const count = result?.updatedCount ?? targetStudents.length;
        recordSessionLog(
          actionType === 'verify' ? 'BULK_STUDENT_VERIFIED' : 'BULK_STUDENT_UNVERIFIED',
          `${count} students`,
          reason,
          `Bulk marked ${count} students as ${targetStatus}.`
        );
        showToast({
          type: actionType === 'verify' ? 'success' : 'info',
          title: actionType === 'verify' ? 'Bulk verification complete' : 'Bulk update complete',
          message: `Updated ${count} student account(s) to ${targetStatus}.`,
        });
        setSelectedIds([]);
      }
      setPendingConfirm(null);
      await loadStudents();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Verification update failed',
        message: err?.message || 'Unable to update student verification status.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const handleConfirmDeleteStudent = async (reason) => {
    if (!pendingDeleteStudent || isMutating) return;
    const target = pendingDeleteStudent;
    setIsMutating(true);
    try {
      await adminService.softDeleteUser(target.id, reason);
      recordSessionLog('USER_SOFT_DELETED', target.name, reason, 'Soft-deleted student account.');
      setSelectedIds((prev) => prev.filter((id) => id !== target.id));
      if (viewingStudentId === target.id) {
        setViewingStudentId('');
      }
      setPendingDeleteStudent(null);
      showToast({
        type: 'info',
        title: 'Account deactivated',
        message: `${target.name} (STUDENT) was deactivated while preserving historical records.`,
      });
      if (studentUsers.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadStudents();
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Action prevented',
        message: err?.message || 'Unable to deactivate student account.',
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
            <h2 className="um-header-title">🎓 Student Verification</h2>
            <p className="um-header-subtitle">
              Inspect registered student records and manage administrative verification status.
            </p>
          </div>
          <span className="tag badge-success">Open Registration Mode</span>
        </div>

        <div className="um-notice-box" role="note">
          <strong>Administrative Record Policy:</strong> Student registration on Vistara is open.
          Marking a student <code>VERIFIED</code> or <code>UNVERIFIED</code> is informational and
          administrative only—it never blocks login, suspends accounts, or restricts portal features.
        </div>

        <div className="sv-stats-grid" aria-label="Student verification statistics">
          <div className="um-stat-card">
            <span className="um-stat-label">Total Students</span>
            <span className="um-stat-value">{stats.total}</span>
            <span className="um-stat-foot">Active &amp; suspended</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Verified Students</span>
            <span className="um-stat-value">{stats.verified}</span>
            <span className="um-stat-foot">VERIFIED status</span>
          </div>
          <div className={`um-stat-card ${stats.unverified > 0 ? 'is-warning' : ''}`}>
            <span className="um-stat-label">Unverified Students</span>
            <span className="um-stat-value">{stats.unverified}</span>
            <span className="um-stat-foot">Pending admin verification</span>
          </div>
        </div>
      </article>

      <article className="card um-controls-card" aria-label="Search and filter student verification records">
        <div className="um-controls-grid">
          <div className="um-control-field">
            <label htmlFor="sv-search" className="um-control-label">
              Search Name, Email or USN
            </label>
            <input
              id="sv-search"
              type="search"
              className="form-input"
              placeholder="Search name, email, or USN..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="um-control-field">
            <label htmlFor="sv-filter-ver" className="um-control-label">
              Verification Status
            </label>
            <select
              id="sv-filter-ver"
              className="form-select"
              value={verificationFilter}
              onChange={(e) => setVerificationFilter(e.target.value)}
            >
              <option value="ALL">All</option>
              <option value={VERIFICATION_STATUS.VERIFIED}>Verified</option>
              <option value={VERIFICATION_STATUS.UNVERIFIED}>Unverified</option>
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="sv-filter-branch" className="um-control-label">
              Branch ({TOTAL_CAMPUS_BRANCHES})
            </label>
            <select
              id="sv-filter-branch"
              className="form-select"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
            >
              <option value="All">All Branches</option>
              {CAMPUS_BRANCHES.map((branch) => (
                <option key={branch.code} value={branch.code}>
                  {branch.label}
                </option>
              ))}
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="sv-filter-year" className="um-control-label">
              Academic / Grad Year
            </label>
            <select
              id="sv-filter-year"
              className="form-select"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
            >
              <option value="ALL">All Years</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="sv-filter-status" className="um-control-label">
              Account Status
            </label>
            <select
              id="sv-filter-status"
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All</option>
              <option value={ACCOUNT_STATUS.ACTIVE}>Active</option>
              <option value={ACCOUNT_STATUS.SUSPENDED}>Suspended</option>
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="sv-sort-by" className="um-control-label">
              Sort By
            </label>
            <select
              id="sv-sort-by"
              className="form-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">Newest first</option>
              <option value="name-asc">Name (A–Z)</option>
              <option value="name-desc">Name (Z–A)</option>
            </select>
          </div>
        </div>

        <div className="um-controls-meta">
          <span>
            {totalItems === 0
              ? '0 matching students'
              : `Showing ${startIndex + 1}–${endIndex} of ${totalItems} students`}
          </span>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.6rem' }}>
            {hasActiveFilters && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                Reset Filters
              </button>
            )}
            <label
              htmlFor="sv-page-size"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem' }}
            >
              <span>Rows:</span>
              <select
                id="sv-page-size"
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

      {selectedStudents.length > 0 && (
        <div className="sv-bulk-bar" role="region" aria-label="Bulk verification actions">
          <span>
            <strong>{selectedStudents.length}</strong> student(s) selected
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isMutating}
              onClick={() => setPendingConfirm({ actionType: 'verify', students: selectedStudents })}
            >
              Verify Selected ({selectedStudents.length})
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isMutating}
              onClick={() => setPendingConfirm({ actionType: 'unverify', students: selectedStudents })}
            >
              Mark Selected Unverified
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setSelectedIds([])}
            >
              Clear Selection
            </button>
          </div>
        </div>
      )}

      <article className="card um-table-card">
        {error ? (
          <div className="um-empty-state" role="alert">
            <h3>Unable to load student verification records</h3>
            <p>{error}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadStudents()}>
              Retry
            </button>
          </div>
        ) : isLoading ? (
          <div className="um-empty-state" role="status">
            <p>Loading student verification queue…</p>
          </div>
        ) : visibleStudents.length === 0 ? (
          <div className="um-empty-state" role="status">
            <h3>
              {totalItems === 0 ? 'No student accounts found' : 'No student accounts match your filters'}
            </h3>
            <p>
              {totalItems === 0
                ? 'Student accounts registered via /register or added in User Management will appear here.'
                : 'Try adjusting your search query, branch, graduation year, verification status, or account status.'}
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
                    <th scope="col" style={{ width: '42px' }}>
                      <input
                        type="checkbox"
                        className="sv-checkbox"
                        checked={allOnPageSelected}
                        onChange={handleToggleSelectAllOnPage}
                        aria-label="Select all students on this page"
                      />
                    </th>
                    <th scope="col">Name</th>
                    <th scope="col">Email</th>
                    <th scope="col">USN</th>
                    <th scope="col">Branch</th>
                    <th scope="col">Graduation Year</th>
                    <th scope="col">Verification Status</th>
                    <th scope="col">Account Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStudents.map((student) => {
                    const verStatus = normalizeVerificationStatus(student);
                    const isVerified = verStatus === VERIFICATION_STATUS.VERIFIED;
                    const isSuspended = student.accountStatus === ACCOUNT_STATUS.SUSPENDED;
                    const yearLabel = getStudentYearDisplay(student);

                    return (
                      <tr key={student.id}>
                        <td data-label="Select">
                          <input
                            type="checkbox"
                            className="sv-checkbox"
                            checked={selectedIdSet.has(student.id)}
                            onChange={() => handleToggleRow(student.id)}
                            aria-label={`Select ${student.name}`}
                          />
                        </td>

                        <td data-label="Name">
                          <div className="sv-student-identity">
                            <StudentRowAvatar student={student} />
                            <div className="um-user-name-cell">
                              <span className="um-user-name">{student.name}</span>
                              {isVerified && student.verifiedAt && (
                                <span className="um-user-submeta">
                                  Verified {formatJoinedCell(student.verifiedAt)}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td data-label="Email" className="um-email-cell">
                          {student.email || <span className="um-muted-na">Not provided</span>}
                        </td>

                        <td data-label="USN">
                          {student.usn ? (
                            <span className="sv-usn-code">{student.usn}</span>
                          ) : (
                            <span className="um-muted-na">Not provided</span>
                          )}
                        </td>

                        <td data-label="Branch">
                          {student.branchCode
                            ? `${student.branchCode} · ${student.department}`
                            : student.department || <span className="um-muted-na">Not provided</span>}
                        </td>

                        <td data-label="Graduation Year">
                          {yearLabel || <span className="um-muted-na">Not provided</span>}
                        </td>

                        <td data-label="Verification Status">
                          <span className={`tag ${isVerified ? 'badge-success' : 'badge-warning'}`}>
                            {isVerified ? 'Verified' : 'Unverified'}
                          </span>
                        </td>

                        <td data-label="Account Status">
                          <span className={`tag ${isSuspended ? 'badge-error' : 'badge-success'}`}>
                            {isSuspended ? 'Suspended' : 'Active'}
                          </span>
                        </td>

                        <td data-label="Actions">
                          <div className="um-actions-cell">
                            <button
                              type="button"
                              className="btn btn-outline um-action-btn"
                              onClick={() => setViewingStudentId(student.id)}
                              aria-label={`View details for ${student.name}`}
                            >
                              View
                            </button>
                            {isVerified ? (
                              <button
                                type="button"
                                className="btn btn-secondary um-action-btn"
                                disabled={isMutating}
                                onClick={() =>
                                  setPendingConfirm({ actionType: 'unverify', students: [student] })
                                }
                                aria-label={`Mark ${student.name} unverified`}
                              >
                                Mark Unverified
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-primary um-action-btn"
                                disabled={isMutating}
                                onClick={() =>
                                  setPendingConfirm({ actionType: 'verify', students: [student] })
                                }
                                aria-label={`Verify ${student.name}`}
                              >
                                Verify
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-danger um-action-btn"
                              disabled={isMutating}
                              onClick={() => setPendingDeleteStudent(student)}
                              aria-label={`Delete ${student.name}`}
                            >
                              Delete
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
                Page {currentPage} of {totalPages} ({totalItems} total)
              </span>

              <div className="um-pagination-controls" role="navigation" aria-label="Student pagination">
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
              Session Verification Activity ({sessionLogs.length})
            </h3>
            <p className="um-user-submeta" style={{ margin: '0.2rem 0 0' }}>
              Recent verification actions performed in this session (persisted on backend audit logs).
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
                No student verification actions performed in this session yet.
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

      <StudentVerificationDetailModal
        isOpen={Boolean(viewingStudent)}
        student={viewingStudent}
        activityLogs={sessionLogs}
        onClose={() => setViewingStudentId('')}
        onVerify={(stu) => setPendingConfirm({ actionType: 'verify', students: [stu] })}
        onMarkUnverified={(stu) => setPendingConfirm({ actionType: 'unverify', students: [stu] })}
      />

      <StudentVerificationConfirmModal
        isOpen={Boolean(pendingConfirm)}
        actionType={pendingConfirm?.actionType || 'verify'}
        students={pendingConfirm?.students || []}
        onConfirm={handleConfirmVerification}
        onCancel={() => setPendingConfirm(null)}
      />

      <UserActionConfirmModal
        isOpen={Boolean(pendingDeleteStudent)}
        actionType="delete"
        user={pendingDeleteStudent}
        onConfirm={handleConfirmDeleteStudent}
        onCancel={() => {
          if (!isMutating) setPendingDeleteStudent(null);
        }}
      />
    </div>
  );
}
