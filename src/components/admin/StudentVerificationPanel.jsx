import { useState, useMemo, useEffect } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import { CAMPUS_BRANCHES, TOTAL_CAMPUS_BRANCHES } from '../../data/mockData';
import { formatLastUpdated } from '../../utils/dateFormat';
import { ACCOUNT_STATUS, paginateUsers } from '../../utils/userManagement';
import {
  RECENT_REGISTRATION_WINDOW_DAYS,
  VERIFICATION_STATUS,
  computeStudentVerificationStats,
  extractStudentYearOptions,
  filterAndSortStudentVerification,
  getStudentYearDisplay,
  normalizeVerificationStatus,
} from '../../utils/studentVerification';
import { StudentVerificationDetailModal } from './StudentVerificationDetailModal';
import { StudentVerificationConfirmModal } from './StudentVerificationConfirmModal';
import './UserManagementPanel.css';
import './StudentVerificationPanel.css';

const PAGE_SIZE_OPTIONS = [8, 15, 25];
const STUDENT_ACTIVITY_TYPES = new Set([
  'STUDENT_VERIFIED',
  'STUDENT_UNVERIFIED',
  'BULK_STUDENT_VERIFIED',
  'BULK_STUDENT_UNVERIFIED',
]);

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
  const {
    adminUsers,
    adminActivityLogs,
    adminVerifyStudent,
    adminUnverifyStudent,
    adminBulkUpdateStudentVerification,
  } = useAppData();
  const { showToast } = useToast();

  // Combined search, filters, sorting & pagination state
  const [searchTerm, setSearchTerm] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Selection, detail, and confirmation dialog state
  const [selectedIds, setSelectedIds] = useState([]);
  const [viewingStudentId, setViewingStudentId] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState(null); // { actionType: 'verify' | 'unverify', students: [] }
  const [showActivityFeed, setShowActivityFeed] = useState(false);

  const studentUsers = useMemo(
    () => (adminUsers || []).filter((u) => u && u.role === 'student' && !u.deletedAt),
    [adminUsers]
  );

  const stats = useMemo(
    () => computeStudentVerificationStats(studentUsers),
    [studentUsers]
  );

  const yearOptions = useMemo(
    () => extractStudentYearOptions(studentUsers),
    [studentUsers]
  );

  const filteredStudents = useMemo(
    () =>
      filterAndSortStudentVerification(studentUsers, {
        searchTerm,
        verificationFilter,
        branchFilter,
        yearFilter,
        statusFilter,
        sortBy,
      }),
    [studentUsers, searchTerm, verificationFilter, branchFilter, yearFilter, statusFilter, sortBy]
  );

  useEffect(() => {
    setPage(1);
  }, [searchTerm, verificationFilter, branchFilter, yearFilter, statusFilter, sortBy, pageSize]);

  const pagination = useMemo(
    () => paginateUsers(filteredStudents, page, pageSize),
    [filteredStudents, page, pageSize]
  );

  useEffect(() => {
    if (page !== pagination.currentPage) {
      setPage(pagination.currentPage);
    }
  }, [page, pagination.currentPage]);

  // Keep selectedIds limited to active non-deleted student records
  useEffect(() => {
    const validStudentIdSet = new Set(studentUsers.map((s) => s.id));
    setSelectedIds((prev) => prev.filter((id) => validStudentIdSet.has(id)));
  }, [studentUsers]);

  const viewingStudent = useMemo(
    () => studentUsers.find((s) => s.id === viewingStudentId) || null,
    [studentUsers, viewingStudentId]
  );

  const verificationLogs = useMemo(
    () =>
      (adminActivityLogs || []).filter((log) => STUDENT_ACTIVITY_TYPES.has(log.actionType)),
    [adminActivityLogs]
  );

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedStudents = useMemo(
    () => studentUsers.filter((s) => selectedIdSet.has(s.id)),
    [studentUsers, selectedIdSet]
  );

  const pageIds = pagination.items.map((s) => s.id);
  const allOnPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIdSet.has(id));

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
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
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

  const handleConfirmVerification = (reason) => {
    if (!pendingConfirm || !pendingConfirm.students?.length) return;
    const { actionType, students: targetStudents } = pendingConfirm;
    try {
      if (targetStudents.length === 1) {
        const target = targetStudents[0];
        if (actionType === 'verify') {
          adminVerifyStudent(target.id, reason);
          showToast({
            type: 'success',
            title: 'Student verified',
            message: `${target.name} has been marked VERIFIED.`,
          });
        } else {
          adminUnverifyStudent(target.id, reason);
          showToast({
            type: 'info',
            title: 'Marked unverified',
            message: `${target.name} has been marked UNVERIFIED.`,
          });
        }
      } else {
        const targetStatus =
          actionType === 'verify'
            ? VERIFICATION_STATUS.VERIFIED
            : VERIFICATION_STATUS.UNVERIFIED;
        const count = adminBulkUpdateStudentVerification(
          targetStudents.map((s) => s.id),
          targetStatus,
          reason
        );
        showToast({
          type: actionType === 'verify' ? 'success' : 'info',
          title: actionType === 'verify' ? 'Bulk verification complete' : 'Bulk update complete',
          message: `Updated ${count} student account(s) to ${targetStatus}.`,
        });
        setSelectedIds([]);
      }
      setPendingConfirm(null);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Verification update failed',
        message: err?.message || 'Unable to update student verification status.',
      });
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
          administrative only—it never blocks login, suspends accounts, restricts portal features, or
          modifies roles. Both User Management and Student Verification share this live student
          dataset.
        </div>

        {/* 5 Live Statistics Cards */}
        <div className="sv-stats-grid" aria-label="Student verification statistics">
          <div className="um-stat-card">
            <span className="um-stat-label">Total Students</span>
            <span className="um-stat-value">{stats.total}</span>
            <span className="um-stat-foot">
              {stats.verified} verified + {stats.unverified} unverified
            </span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Verified Students</span>
            <span className="um-stat-value">{stats.verified}</span>
            <span className="um-stat-foot">VERIFIED status</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Unverified Students</span>
            <span className="um-stat-value">{stats.unverified}</span>
            <span className="um-stat-foot">UNVERIFIED status</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Recently Registered</span>
            <span className="um-stat-value">{stats.recentlyRegistered}</span>
            <span className="um-stat-foot">
              Last {RECENT_REGISTRATION_WINDOW_DAYS} days
            </span>
          </div>
          <div className={`um-stat-card ${stats.suspended > 0 ? 'is-warning' : ''}`}>
            <span className="um-stat-label">Suspended Students</span>
            <span className="um-stat-value">{stats.suspended}</span>
            <span className="um-stat-foot">Independent of verification</span>
          </div>
        </div>
      </article>

      {/* Search, Filters & Sorting */}
      <article className="card um-controls-card" aria-label="Search and filter students">
        <div className="sv-controls-grid">
          <div className="um-control-field">
            <label htmlFor="sv-search" className="um-control-label">
              Search Name, Email, or USN
            </label>
            <input
              id="sv-search"
              type="search"
              className="form-input"
              placeholder="Search student name, email, or USN..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="um-control-field">
            <label htmlFor="sv-filter-verification" className="um-control-label">
              Verification
            </label>
            <select
              id="sv-filter-verification"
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
              Graduation Year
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
              <option value="newest">Newest registered</option>
              <option value="oldest">Oldest registered</option>
              <option value="name-asc">Name ascending (A–Z)</option>
              <option value="name-desc">Name descending (Z–A)</option>
            </select>
          </div>
        </div>

        <div className="um-controls-meta">
          <span>
            {pagination.totalItems === 0
              ? '0 matching student records'
              : `Showing ${pagination.startIndex + 1}–${pagination.endIndex} of ${pagination.totalItems} students`}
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

      {/* Bulk Selection Bar */}
      {selectedStudents.length > 0 && (
        <div className="sv-bulk-bar" role="region" aria-label="Bulk student verification actions">
          <strong>{selectedStudents.length} student(s) selected</strong>
          <div className="sv-bulk-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                setPendingConfirm({ actionType: 'verify', students: selectedStudents })
              }
            >
              Verify Selected ({selectedStudents.length})
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setPendingConfirm({ actionType: 'unverify', students: selectedStudents })
              }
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

      {/* Student Records Table */}
      <article className="card um-table-card">
        {pagination.items.length === 0 ? (
          <div className="um-empty-state" role="status">
            <h3>
              {studentUsers.length === 0
                ? 'No student accounts found'
                : 'No student accounts match your filters'}
            </h3>
            <p>
              {studentUsers.length === 0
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
                    <th scope="col">Joined Date</th>
                    <th scope="col">Verification Status</th>
                    <th scope="col">Account Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.items.map((student) => {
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

                        <td data-label="Joined Date">{formatJoinedCell(student.joinedAt)}</td>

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
                                onClick={() =>
                                  setPendingConfirm({
                                    actionType: 'unverify',
                                    students: [student],
                                  })
                                }
                                aria-label={`Mark ${student.name} unverified`}
                              >
                                Mark Unverified
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-primary um-action-btn"
                                onClick={() =>
                                  setPendingConfirm({
                                    actionType: 'verify',
                                    students: [student],
                                  })
                                }
                                aria-label={`Verify ${student.name}`}
                              >
                                Verify
                              </button>
                            )}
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
                students)
              </span>

              <div className="um-pagination-controls" role="navigation" aria-label="Student pagination">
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

      {/* Provisional Verification Activity Feed */}
      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
              Recent Verification Activity ({verificationLogs.length})
            </h3>
            <p className="um-user-submeta" style={{ margin: '0.2rem 0 0' }}>
              Provisional browser-local log (<code>vistara-admin-activity-v1</code>). Persistent,
              tamper-proof verification auditing requires the Spring Boot backend.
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
                No student verification actions recorded yet. Single and bulk verification events
                will appear here.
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

      {/* Student Details Modal */}
      <StudentVerificationDetailModal
        isOpen={Boolean(viewingStudent)}
        student={viewingStudent}
        activityLogs={adminActivityLogs}
        onClose={() => setViewingStudentId('')}
        onVerify={(stu) => setPendingConfirm({ actionType: 'verify', students: [stu] })}
        onMarkUnverified={(stu) =>
          setPendingConfirm({ actionType: 'unverify', students: [stu] })
        }
      />

      {/* Single / Bulk Verify / Unverify Confirmation Modal */}
      <StudentVerificationConfirmModal
        isOpen={Boolean(pendingConfirm)}
        actionType={pendingConfirm?.actionType || 'verify'}
        students={pendingConfirm?.students || []}
        onConfirm={handleConfirmVerification}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
}
