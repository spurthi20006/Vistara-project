import { useState, useCallback, useEffect } from 'react';
import { useAppData } from '../../context/AppDataContext';
import { useToast } from '../../hooks/useToast';
import {
  approveCommunityRequest,
  getAdminCommunityRequest,
  listAdminCommunityRequests,
  rejectCommunityRequest,
} from '../../services/communityService.js';
import { COMMUNITY_REQUEST_STATUS } from '../../utils/communityRequests';
import { CommunityRequestDetailModal } from './CommunityRequestDetailModal';
import { CommunityRequestDecisionModal } from './CommunityRequestDecisionModal';
import './UserManagementPanel.css';
import './StudentVerificationPanel.css';

const PAGE_SIZE_OPTIONS = [8, 15, 25];
function formatSubmittedCell(isoDate) {
  if (!isoDate) return '—';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function CommunityRequestsPanel() {
  const { currentUser } = useAppData();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [requestPage, setRequestPage] = useState({
    content: [],
    page: 0,
    size: 8,
    totalElements: 0,
    totalPages: 0,
    stats: { total: 0, pending: 0, approved: 0, rejected: 0 },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewingRequest, setViewingRequest] = useState(null);
  const [pendingDecision, setPendingDecision] = useState(null); // { actionType: 'approve' | 'reject', request }

  const refreshRequests = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const response = await listAdminCommunityRequests({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        search: searchTerm.trim() || undefined,
        page: page - 1,
        size: pageSize,
      });
      setRequestPage(response);
    } catch (loadError) {
      setError(loadError?.message || 'Unable to load community requests.');
    } finally {
      setIsLoading(false);
    }
  }, [page, pageSize, searchTerm, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, pageSize]);

  useEffect(() => {
    const timer = window.setTimeout(() => refreshRequests(), searchTerm.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [refreshRequests, searchTerm]);

  const stats = requestPage.stats || { total: 0, pending: 0, approved: 0, rejected: 0 };
  const requests = requestPage.content || [];
  const totalPages = Math.max(1, Number(requestPage.totalPages) || 1);
  const currentPage = (Number(requestPage.page) || 0) + 1;
  const startIndex = requestPage.totalElements ? (currentPage - 1) * pageSize : 0;
  const endIndex = Math.min(startIndex + requests.length, Number(requestPage.totalElements) || 0);

  const hasActiveFilters = searchTerm.trim() !== '' || statusFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setPage(1);
  };

  const handleViewRequest = async (request) => {
    setViewingRequest(request);
    try {
      setViewingRequest(await getAdminCommunityRequest(request.id));
    } catch (detailError) {
      showToast({
        type: 'error',
        title: 'Unable to load request details',
        message: detailError?.message || 'Please try again.',
      });
    }
  };

  const handleConfirmDecision = async (reason) => {
    if (!pendingDecision?.request) return;
    const { actionType, request } = pendingDecision;
    try {
      if (actionType === 'approve') {
        await approveCommunityRequest(request.id);
        await refreshRequests();
        showToast({
          type: 'success',
          title: 'Community approved & activated',
          message: `"${request.communityName}" is now live in Communities.`,
        });
      } else {
        await rejectCommunityRequest(request.id, reason);
        await refreshRequests();
        showToast({
          type: 'info',
          title: 'Community request rejected',
          message: `"${request.communityName}" was marked REJECTED.`,
        });
      }
      setPendingDecision(null);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Action prevented',
        message: err?.message || 'Unable to process community request.',
      });
    }
  };

  return (
    <div className="um-root">
      <article className="card adash-panel">
        <div className="um-header-bar">
          <div>
            <h2 className="um-header-title">📥 Community Requests</h2>
            <p className="um-header-subtitle">
              Review student proposals for new campus communities, inspect requester details, and
              approve or reject requests.
            </p>
          </div>
          <span className="tag badge-warning">{stats.pending} Pending Requests</span>
        </div>

        {/* 4 Summary KPI Cards */}
        <div
          className="sv-stats-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}
          aria-label="Community requests statistics"
        >
          <div className="um-stat-card">
            <span className="um-stat-label">Total Requests</span>
            <span className="um-stat-value">{stats.total}</span>
            <span className="um-stat-foot">All submissions</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Pending Requests</span>
            <span className="um-stat-value">{stats.pending}</span>
            <span className="um-stat-foot">Awaiting review</span>
          </div>
          <div className="um-stat-card">
            <span className="um-stat-label">Approved Requests</span>
            <span className="um-stat-value">{stats.approved}</span>
            <span className="um-stat-foot">Activated communities</span>
          </div>
          <div className={`um-stat-card ${stats.rejected > 0 ? 'is-warning' : ''}`}>
            <span className="um-stat-label">Rejected Requests</span>
            <span className="um-stat-value">{stats.rejected}</span>
            <span className="um-stat-foot">Historical archive</span>
          </div>
        </div>
      </article>

      {/* Search, Status Filters & Pagination Controls */}
      <article className="card um-controls-card" aria-label="Search and filter community requests">
        <div
          className="filter-bar"
          role="group"
          aria-label="Quick request status filters"
          style={{ marginBottom: 0 }}
        >
          {[
            { key: 'ALL', label: `All (${stats.total})` },
            { key: COMMUNITY_REQUEST_STATUS.PENDING, label: `Pending (${stats.pending})` },
            { key: COMMUNITY_REQUEST_STATUS.APPROVED, label: `Approved (${stats.approved})` },
            { key: COMMUNITY_REQUEST_STATUS.REJECTED, label: `Rejected (${stats.rejected})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`btn btn-sm ${statusFilter === tab.key ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setStatusFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="um-controls-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
          <div className="um-control-field">
            <label htmlFor="creq-search" className="um-control-label">
              Search Community, Student, or Email
            </label>
            <input
              id="creq-search"
              type="search"
              className="form-input"
              placeholder="Search community name, student name, or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="um-control-field">
            <label htmlFor="creq-filter-status" className="um-control-label">
              Request Status
            </label>
            <select
              id="creq-filter-status"
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value={COMMUNITY_REQUEST_STATUS.PENDING}>Pending</option>
              <option value={COMMUNITY_REQUEST_STATUS.APPROVED}>Approved</option>
              <option value={COMMUNITY_REQUEST_STATUS.REJECTED}>Rejected</option>
            </select>
          </div>

        </div>

        <div className="um-controls-meta">
          <span>
            {requestPage.totalElements === 0
              ? '0 matching requests'
              : `Showing ${startIndex + 1}–${endIndex} of ${requestPage.totalElements} requests`}
            {' · Newest submissions first'}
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
              htmlFor="creq-page-size"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem' }}
            >
              <span>Rows:</span>
              <select
                id="creq-page-size"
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

      {/* Community Requests Table */}
      <article className="card um-table-card">
        {error ? (
          <div className="um-empty-state" role="alert">
            <h3>Unable to load community requests</h3>
            <p>{error}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={refreshRequests}>
              Try Again
            </button>
          </div>
        ) : isLoading ? (
          <div className="um-empty-state" role="status">Loading community requests...</div>
        ) : requests.length === 0 ? (
          <div className="um-empty-state" role="status">
            <h3>
              {requestPage.totalElements === 0
                ? 'No community creation requests submitted yet'
                : statusFilter === COMMUNITY_REQUEST_STATUS.PENDING && !searchTerm
                ? 'No pending community requests'
                : 'No requests match your filters'}
            </h3>
            <p>
              {requestPage.totalElements === 0
                ? 'When students propose a new community via "+ Request New Community" on the Communities page, their proposal will appear here for review.'
                : 'Try adjusting your search or selecting "All" to view approved and rejected requests.'}
            </p>
            {hasActiveFilters && (
              <button type="button" className="btn btn-outline btn-sm" onClick={handleResetFilters}>
                Show All Requests
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="um-table-wrap">
              <table className="um-table sv-table">
                <thead>
                  <tr>
                    <th scope="col">Community Name</th>
                    <th scope="col">Requested By</th>
                    <th scope="col">Student USN</th>
                    <th scope="col">Branch</th>
                    <th scope="col">Community Category</th>
                    <th scope="col">Community Email</th>
                    <th scope="col">Submission Date</th>
                    <th scope="col">Request Status</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((req) => {
                    const isPending = req.status === COMMUNITY_REQUEST_STATUS.PENDING;
                    const isApproved = req.status === COMMUNITY_REQUEST_STATUS.APPROVED;
                    const isRejected = req.status === COMMUNITY_REQUEST_STATUS.REJECTED;
                    const isSelfRequester =
                      currentUser?.id === req.requesterUserId ||
                      (currentUser?.email &&
                        req.requesterEmail &&
                        currentUser.email.toLowerCase() === req.requesterEmail.toLowerCase());

                    return (
                      <tr key={req.id}>
                        <td data-label="Community Name">
                          <div className="um-user-name-cell">
                            <span className="um-user-name">{req.communityName}</span>
                            {req.approvedCommunityId && (
                              <span className="um-user-submeta">
                                Community ID: {req.approvedCommunityId}
                              </span>
                            )}
                          </div>
                        </td>

                        <td data-label="Requested By">
                          <div className="um-user-name-cell">
                            <span style={{ fontWeight: 600 }}>{req.requesterName}</span>
                            <span className="um-email-cell">{req.requesterEmail}</span>
                          </div>
                        </td>

                        <td data-label="Student USN">
                          {req.requesterUsn ? (
                            <span className="sv-usn-code">{req.requesterUsn}</span>
                          ) : (
                            <span className="um-muted-na">Not provided</span>
                          )}
                        </td>

                        <td data-label="Branch">
                          {req.requesterDepartment || <span className="um-muted-na">—</span>}
                        </td>

                        <td data-label="Community Category">
                          <span className="tag">{req.category}</span>
                        </td>

                        <td data-label="Community Email" className="um-email-cell">
                          {req.communityEmail}
                        </td>

                        <td data-label="Submission Date">{formatSubmittedCell(req.submittedAt)}</td>

                        <td data-label="Request Status">
                          <span
                            className={`tag ${
                              isApproved
                                ? 'badge-success'
                                : isRejected
                                ? 'badge-error'
                                : 'badge-warning'
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>

                        <td data-label="Actions">
                          <div className="um-actions-cell">
                            <button
                              type="button"
                              className="btn btn-outline um-action-btn"
                              onClick={() => handleViewRequest(req)}
                              aria-label={`View details for ${req.communityName}`}
                            >
                              View Details
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary um-action-btn"
                              disabled={!isPending || isSelfRequester}
                              onClick={() =>
                                setPendingDecision({ actionType: 'approve', request: req })
                              }
                              title={
                                isSelfRequester
                                  ? 'Cannot approve your own request'
                                  : !isPending
                                  ? `Already ${req.status}`
                                  : undefined
                              }
                              aria-label={`Approve ${req.communityName}`}
                            >
                              {isApproved ? 'Approved' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger um-action-btn"
                              disabled={!isPending || isSelfRequester}
                              onClick={() =>
                                setPendingDecision({ actionType: 'reject', request: req })
                              }
                              title={
                                isSelfRequester
                                  ? 'Cannot reject your own request'
                                  : !isPending
                                  ? `Already ${req.status}`
                                  : undefined
                              }
                              aria-label={`Reject ${req.communityName}`}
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
                Page {currentPage} of {requestPage.totalPages} ({requestPage.totalElements}{' '}
                requests)
              </span>

              <div
                className="um-pagination-controls"
                role="navigation"
                aria-label="Community requests pagination"
              >
                <button
                  type="button"
                  className="um-page-btn"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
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
                  disabled={currentPage >= totalPages}
                >
                  Next &rarr;
                </button>
              </div>
            </div>
          </>
        )}
      </article>

      <CommunityRequestDetailModal
        isOpen={Boolean(viewingRequest)}
        request={viewingRequest}
        currentUser={currentUser}
        onClose={() => setViewingRequest(null)}
        onApprove={(req) => setPendingDecision({ actionType: 'approve', request: req })}
        onReject={(req) => setPendingDecision({ actionType: 'reject', request: req })}
      />

      <CommunityRequestDecisionModal
        isOpen={Boolean(pendingDecision)}
        actionType={pendingDecision?.actionType || 'approve'}
        request={pendingDecision?.request || null}
        onConfirm={handleConfirmDecision}
        onCancel={() => setPendingDecision(null)}
      />
    </div>
  );
}
