import { useState, useMemo, useEffect } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import { CAMPUS_BRANCHES, TOTAL_CAMPUS_BRANCHES } from '../../data/mockData';
import { formatLastUpdated } from '../../utils/dateFormat';
import {
  ACCOUNT_STATUS,
  checkAdminAccountGuard,
  computeUserManagementStats,
  filterAndSortUsers,
  paginateUsers,
} from '../../utils/userManagement';
import { UserFormModal } from './UserFormModal';
import { UserDetailModal } from './UserDetailModal';
import { UserActionConfirmModal } from './UserActionConfirmModal';
import { AlumniVerificationBadge } from '../AlumniVerificationBadge';
import './UserManagementPanel.css';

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

function renderBranchCell(user) {
  if (user.role === 'admin' || !user.department) {
    return (
      <span className="um-muted-na" title="Not applicable for this account type">
        —
      </span>
    );
  }
  return user.branchCode ? `${user.branchCode} · ${user.department}` : user.department;
}

function renderGraduationCell(user) {
  if (user.role === 'student') {
    const label = user.graduationYear || user.academicYear;
    return label || <span className="um-muted-na">—</span>;
  }
  if (user.role === 'alumni') {
    return user.graduationYear || <span className="um-muted-na">—</span>;
  }
  return (
    <span className="um-muted-na" title="Not applicable for this account type">
      —
    </span>
  );
}

export function UserManagementPanel() {
  const {
    currentUser,
    adminUsers,
    adminActivityLogs,
    adminCreateUser,
    adminUpdateUser,
    adminSuspendUser,
    adminReactivateUser,
    adminSoftDeleteUser,
  } = useAppData();
  const { showToast } = useToast();

  // Search, Filters, Sorting & Pagination state
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [viewingUserId, setViewingUserId] = useState('');
  const [pendingAction, setPendingAction] = useState(null); // { type: 'suspend' | 'reactivate' | 'delete', user }
  const [showActivityFeed, setShowActivityFeed] = useState(false);

  const stats = useMemo(() => computeUserManagementStats(adminUsers), [adminUsers]);

  const filteredUsers = useMemo(
    () =>
      filterAndSortUsers(adminUsers, {
        searchTerm,
        roleFilter,
        branchFilter,
        statusFilter,
        sortBy,
      }),
    [adminUsers, searchTerm, roleFilter, branchFilter, statusFilter, sortBy]
  );

  // Reset pagination to page 1 when search, filters, sorting, or page size change
  useEffect(() => {
    setPage(1);
  }, [searchTerm, roleFilter, branchFilter, statusFilter, sortBy, pageSize]);

  const pagination = useMemo(
    () => paginateUsers(filteredUsers, page, pageSize),
    [filteredUsers, page, pageSize]
  );

  useEffect(() => {
    if (page !== pagination.currentPage) {
      setPage(pagination.currentPage);
    }
  }, [page, pagination.currentPage]);

  const viewingUser = useMemo(
    () => adminUsers.find((u) => u.id === viewingUserId) || null,
    [adminUsers, viewingUserId]
  );

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    roleFilter !== 'ALL' ||
    branchFilter !== 'All' ||
    statusFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchTerm('');
    setRoleFilter('ALL');
    setBranchFilter('All');
    setStatusFilter('ALL');
    setSortBy('newest');
    setPage(1);
  };

  const handleCreateUserSubmit = async (formData) => {
    const created = await adminCreateUser(formData);
    showToast({
      type: 'success',
      title: 'User account created',
      message: `${created.name} (${created.roleDisplay}) added to Vistara.`,
    });
  };

  const handleEditUserSubmit = async (formData, { isRoleChanging }) => {
    if (!editingUser) return;
    const updated = await adminUpdateUser(editingUser.id, formData);
    showToast({
      type: 'success',
      title: isRoleChanging ? 'Account updated & role changed' : 'Account updated',
      message: `Saved changes for ${updated.name} (${updated.roleDisplay}).`,
    });
  };

  const handleOpenAction = (type, user) => {
    setPendingAction({ type, user });
  };

  const handleConfirmAction = (reason) => {
    if (!pendingAction?.user) return;
    const { type, user } = pendingAction;
    try {
      if (type === 'suspend') {
        adminSuspendUser(user.id, reason);
        showToast({
          type: 'info',
          title: 'Account suspended',
          message: `${user.name} (${user.roleDisplay}) has been marked SUSPENDED.`,
        });
      } else if (type === 'reactivate') {
        adminReactivateUser(user.id, reason);
        showToast({
          type: 'success',
          title: 'Account reactivated',
          message: `${user.name} (${user.roleDisplay}) is now ACTIVE.`,
        });
      } else if (type === 'delete') {
        adminSoftDeleteUser(user.id, reason);
        if (viewingUserId === user.id) {
          setViewingUserId('');
        }
        showToast({
          type: 'info',
          title: 'Account deactivated',
          message: `${user.name} (${user.roleDisplay}) was deactivated while preserving historical records.`,
        });
      }
      setPendingAction(null);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Action prevented',
        message: err?.message || 'Unable to complete administrative action.',
      });
    }
  };

  const pendingGuard = pendingAction?.user
    ? pendingAction.type === 'reactivate'
      ? { allowed: true, reason: '' }
      : checkAdminAccountGuard({
          targetUser: pendingAction.user,
          currentUser,
          allUsers: adminUsers,
          actionLabel: pendingAction.type === 'suspend' ? 'suspend' : 'deactivate',
        })
    : { allowed: true, reason: '' };

  const viewingGuard = viewingUser
    ? checkAdminAccountGuard({
        targetUser: viewingUser,
        currentUser,
        allUsers: adminUsers,
        actionLabel: 'suspend or deactivate',
      })
    : { allowed: true, reason: '' };

  return (
    <div className="um-root">
      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h2 className="um-header-title">👥 User Management</h2>
            <p className="um-header-subtitle">
              Manage Student, Alumni, Community, and Administrator accounts across Vistara.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setIsAddOpen(true)}
          >
            + Add User
          </button>
        </div>

        {/* 6 Live KPI Statistics */}
        <div className="um-stats-grid" aria-label="User management statistics">
          <div className="um-stat-card">
            <span className="um-stat-label">Total Users</span>
            <span className="um-stat-value">{stats.total}</span>
            <span className="um-stat-foot">Active &amp; suspended</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Students</span>
            <span className="um-stat-value">{stats.students}</span>
            <span className="um-stat-foot">STUDENT role</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Alumni</span>
            <span className="um-stat-value">{stats.alumni}</span>
            <span className="um-stat-foot">ALUMNI role</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Community Accounts</span>
            <span className="um-stat-value">{stats.communities}</span>
            <span className="um-stat-foot">COMMUNITY role</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Administrators</span>
            <span className="um-stat-value">{stats.admins}</span>
            <span className="um-stat-foot">ADMIN role</span>
          </div>
          <div className={`um-stat-card ${stats.suspended > 0 ? 'is-warning' : ''}`}>
            <span className="um-stat-label">Suspended Accounts</span>
            <span className="um-stat-value">{stats.suspended}</span>
            <span className="um-stat-foot">Temporarily restricted</span>
          </div>
        </div>
      </article>

      {/* Search, Filters & Sorting */}
      <article className="card um-controls-card" aria-label="Search and filter users">
        <div className="um-controls-grid">
          <div className="um-control-field">
            <label htmlFor="um-search" className="um-control-label">
              Search Name or Email
            </label>
            <input
              id="um-search"
              type="search"
              className="form-input"
              placeholder="Search by full name or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="um-control-field">
            <label htmlFor="um-filter-role" className="um-control-label">
              Role
            </label>
            <select
              id="um-filter-role"
              className="form-select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="ALL">All Roles</option>
              <option value="student">Student</option>
              <option value="alumni">Alumni</option>
              <option value="community">Community</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div className="um-control-field">
            <label htmlFor="um-filter-branch" className="um-control-label">
              Branch ({TOTAL_CAMPUS_BRANCHES})
            </label>
            <select
              id="um-filter-branch"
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
            <label htmlFor="um-filter-status" className="um-control-label">
              Account Status
            </label>
            <select
              id="um-filter-status"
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
            <label htmlFor="um-sort-by" className="um-control-label">
              Sort By
            </label>
            <select
              id="um-sort-by"
              className="form-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">Newest registrations</option>
              <option value="oldest">Oldest registrations</option>
              <option value="name-asc">Name ascending (A–Z)</option>
              <option value="name-desc">Name descending (Z–A)</option>
            </select>
          </div>
        </div>

        <div className="um-controls-meta">
          <span>
            {pagination.totalItems === 0
              ? '0 matching accounts'
              : `Showing ${pagination.startIndex + 1}–${pagination.endIndex} of ${pagination.totalItems} accounts`}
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
              htmlFor="um-page-size"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem' }}
            >
              <span>Rows:</span>
              <select
                id="um-page-size"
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

      {/* Structured Responsive User Listing Table */}
      <article className="card um-table-card">
        {pagination.items.length === 0 ? (
          <div className="um-empty-state" role="status">
            <h3>{adminUsers.length === 0 ? 'No users found in Vistara' : 'No users match your filters'}</h3>
            <p>
              {adminUsers.length === 0
                ? 'Start by creating a Student, Alumni, Community, or Administrator account.'
                : 'Try adjusting your search query, role filter, branch selection, or account status.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {hasActiveFilters && (
                <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                  Clear All Filters
                </button>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setIsAddOpen(true)}>
                + Add User
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="um-table-wrap">
              <table className="um-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Email</th>
                    <th scope="col">Role</th>
                    <th scope="col">Branch</th>
                    <th scope="col">Graduation Year</th>
                    <th scope="col">Account Status</th>
                    <th scope="col">Joined Date</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.items.map((user) => {
                    const isSuspended = user.accountStatus === ACCOUNT_STATUS.SUSPENDED;
                    const rowGuard = checkAdminAccountGuard({
                      targetUser: user,
                      currentUser,
                      allUsers: adminUsers,
                      actionLabel: 'suspend or deactivate',
                    });

                    return (
                      <tr key={user.id}>
                        <td data-label="Name">
                          <div className="um-user-name-cell">
                            <span className="um-user-name">
                              {user.name}
                              {currentUser?.id === user.id && (
                                <span className="um-user-submeta"> (You)</span>
                              )}
                            </span>
                            {user.role === 'alumni' && user.company && (
                              <span className="um-user-submeta">
                                {user.jobRole ? `${user.jobRole} · ` : ''}
                                {user.company}
                              </span>
                            )}
                            {user.role === 'community' && user.category && (
                              <span className="um-user-submeta">{user.category}</span>
                            )}
                            {user.role === 'student' && user.usn && (
                              <span className="um-user-submeta">USN: {user.usn}</span>
                            )}
                          </div>
                        </td>

                        <td data-label="Email" className="um-email-cell">
                          {user.email || <span className="um-muted-na">Not provided</span>}
                        </td>

                        <td data-label="Role">
                          <span className={`um-role-badge um-role-${user.role}`}>
                            {user.roleDisplay}
                          </span>
                        </td>

                        <td data-label="Branch">{renderBranchCell(user)}</td>

                        <td data-label="Graduation Year">{renderGraduationCell(user)}</td>

                        <td data-label="Account Status">
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center' }}>
                            <span className={`tag ${isSuspended ? 'badge-error' : 'badge-success'}`}>
                              {isSuspended ? 'Suspended' : 'Active'}
                            </span>
                            {user.role === 'student' && (
                              <span
                                className={`tag ${
                                  user.verificationStatus === 'VERIFIED'
                                    ? 'badge-success'
                                    : 'badge-warning'
                                }`}
                              >
                                {user.verificationStatus === 'VERIFIED' ? 'Verified' : 'Unverified'}
                              </span>
                            )}
                            {user.role === 'alumni' && (
                              <AlumniVerificationBadge record={user} showNonApproved compact />
                            )}
                          </div>
                        </td>

                        <td data-label="Joined Date">{formatJoinedCell(user.joinedAt)}</td>

                        <td data-label="Actions">
                          <div className="um-actions-cell">
                            <button
                              type="button"
                              className="btn btn-outline um-action-btn"
                              onClick={() => setViewingUserId(user.id)}
                              aria-label={`View details for ${user.name}`}
                            >
                              View
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary um-action-btn"
                              onClick={() => setEditingUser(user)}
                              aria-label={`Edit ${user.name}`}
                            >
                              Edit
                            </button>
                            {isSuspended ? (
                              <button
                                type="button"
                                className="btn btn-primary um-action-btn"
                                onClick={() => handleOpenAction('reactivate', user)}
                                aria-label={`Reactivate ${user.name}`}
                              >
                                Reactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-outline um-action-btn"
                                onClick={() => handleOpenAction('suspend', user)}
                                disabled={!rowGuard.allowed}
                                title={!rowGuard.allowed ? rowGuard.reason : undefined}
                                aria-label={`Suspend ${user.name}`}
                              >
                                Suspend
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-danger um-action-btn"
                              onClick={() => handleOpenAction('delete', user)}
                              disabled={!rowGuard.allowed}
                              title={!rowGuard.allowed ? rowGuard.reason : undefined}
                              aria-label={`Delete ${user.name}`}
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

            {/* Pagination Footer */}
            <div className="um-pagination-bar">
              <span className="um-activity-meta">
                Page {pagination.currentPage} of {pagination.totalPages} ({pagination.totalItems}{' '}
                total)
              </span>

              <div className="um-pagination-controls" role="navigation" aria-label="User pagination">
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

      {/* Provisional User Management Activity Log */}
      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem' }}>
              Recent User Management Activity ({adminActivityLogs.length})
            </h3>
            <p className="um-user-submeta" style={{ margin: '0.2rem 0 0' }}>
              Provisional browser-local log (<code>vistara-admin-activity-v1</code>). Tamper-proof
              persistent auditing requires the future Spring Boot backend.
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
            {adminActivityLogs.length === 0 ? (
              <p className="card-muted" style={{ margin: 0 }}>
                No administrative actions recorded in this browser yet. Actions such as user
                creation, updates, role changes, suspensions, reactivations, and soft deletions will
                appear here.
              </p>
            ) : (
              <div className="um-activity-list">
                {adminActivityLogs.slice(0, 12).map((entry) => (
                  <div key={entry.id} className="um-activity-item">
                    <div className="um-activity-top">
                      <span>
                        <strong>{entry.actionType.replace(/_/g, ' ')}</strong> &mdash;{' '}
                        {entry.targetName} ({entry.targetRole})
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
                      <span className="um-activity-meta">Reason: {entry.reason}</span>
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

      {/* Add User Modal */}
      <UserFormModal
        isOpen={isAddOpen}
        mode="create"
        currentUser={currentUser}
        existingUsers={adminUsers}
        onSubmit={handleCreateUserSubmit}
        onClose={() => setIsAddOpen(false)}
      />

      {/* Edit User Modal */}
      <UserFormModal
        isOpen={Boolean(editingUser)}
        mode="edit"
        targetUser={editingUser}
        currentUser={currentUser}
        existingUsers={adminUsers}
        onSubmit={handleEditUserSubmit}
        onClose={() => setEditingUser(null)}
      />

      {/* View User Details Modal */}
      <UserDetailModal
        isOpen={Boolean(viewingUser)}
        user={viewingUser}
        activityLogs={adminActivityLogs}
        onClose={() => setViewingUserId('')}
        onEdit={(u) => {
          setViewingUserId('');
          setEditingUser(u);
        }}
        onSuspendOrReactivate={(u) => {
          const isSuspended = u.accountStatus === ACCOUNT_STATUS.SUSPENDED;
          handleOpenAction(isSuspended ? 'reactivate' : 'suspend', u);
        }}
        onDelete={(u) => handleOpenAction('delete', u)}
        disableDangerActions={!viewingGuard.allowed}
        dangerDisabledReason={viewingGuard.reason}
      />

      {/* Suspend / Reactivate / Soft Delete Confirmation Modal */}
      <UserActionConfirmModal
        isOpen={Boolean(pendingAction)}
        actionType={pendingAction?.type || 'suspend'}
        user={pendingAction?.user || null}
        guardReason={pendingGuard.allowed ? '' : pendingGuard.reason}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
