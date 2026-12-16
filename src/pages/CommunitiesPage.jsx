import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonCard } from '../components/Skeleton';
import { ConfirmModal } from '../components/ConfirmModal';
import { CommunityRequestModal } from '../components/community/CommunityRequestModal';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { getBranches } from '../services/profileService.js';
import {
  applyToJoinCommunity,
  cancelOrLeaveCommunity,
  createCommunityRequest,
  getMyCommunityRequests,
  listCommunities,
} from '../services/communityService.js';
import { COMMUNITY_CATEGORIES, COMMUNITY_REQUEST_STATUS } from '../utils/communityRequests';
import { formatLastUpdated } from '../utils/dateFormat';

const PAGE_SIZE = 12;

function isValidPage(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function CommunitiesPage() {
  const { currentUser } = useAppData();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [category, setCategory] = useState(searchParams.get('category') || '');
  const [branchCode, setBranchCode] = useState(searchParams.get('branchCode') || '');
  const [pageNumber, setPageNumber] = useState(() => isValidPage(searchParams.get('page')));
  const [communitiesPage, setCommunitiesPage] = useState({
    content: [],
    totalElements: 0,
    totalPages: 0,
  });
  const [myRequests, setMyRequests] = useState([]);
  const [branches, setBranches] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [error, setError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [actionId, setActionId] = useState('');
  const isStudent = currentUser?.role === 'student';

  const updateQueryParams = useCallback(
    (updates) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        if (value === '' || value === null || value === undefined) next.delete(key);
        else next.set(key, String(value));
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    setSearch(searchParams.get('search') || '');
    setCategory(searchParams.get('category') || '');
    setBranchCode(searchParams.get('branchCode') || '');
    setPageNumber(isValidPage(searchParams.get('page')));
  }, [searchParams]);

  const loadRequests = useCallback(async () => {
    if (!isStudent || !currentUser?.id) {
      setMyRequests([]);
      return;
    }
    setIsLoadingRequests(true);
    setRequestError('');
    try {
      setMyRequests(await getMyCommunityRequests(currentUser));
    } catch (requestLoadError) {
      setRequestError(requestLoadError?.message || 'Unable to load your community requests.');
    } finally {
      setIsLoadingRequests(false);
    }
  }, [currentUser, isStudent]);

  useEffect(() => {
    if (!isStudent) {
      setIsLoading(false);
      return undefined;
    }
    let active = true;
    setIsLoading(true);
    setError('');
    const timer = window.setTimeout(() => {
      listCommunities({
        search: search.trim() || undefined,
        category: category || undefined,
        branchCode: branchCode || undefined,
        page: pageNumber,
        size: PAGE_SIZE,
      })
        .then((result) => {
          if (active) setCommunitiesPage(result);
        })
        .catch((loadError) => {
          if (active) setError(loadError?.message || 'Unable to load communities.');
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    }, search.trim() ? 250 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isStudent, search, category, branchCode, pageNumber]);

  useEffect(() => {
    let active = true;
    getBranches()
      .then((branchList) => {
        if (active) setBranches(branchList);
      })
      .catch((branchError) => {
        if (active) {
          setError((current) => current || branchError?.message || 'Unable to load branch filters.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const categoryOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...COMMUNITY_CATEGORIES,
          ...communitiesPage.content.map((community) => community.category).filter(Boolean),
        ])
      ).sort((a, b) => a.localeCompare(b)),
    [communitiesPage.content]
  );

  const changeFilter = (key, value, setter) => {
    setter(value);
    setPageNumber(0);
    updateQueryParams({ [key]: value, page: null });
  };

  const handleSearchChange = (value) => {
    setSearch(value);
    setPageNumber(0);
    updateQueryParams({ search: value.trim(), page: null });
  };

  const handleSubmitCommunityRequest = async (formData) => {
    const created = await createCommunityRequest(formData, currentUser);
    await loadRequests();
    showToast({
      type: 'success',
      title: 'Community request submitted',
      message: `Proposal for "${created.communityName}" is now PENDING administrator review.`,
    });
  };

  const handleApply = async (community) => {
    setActionId(community.id);
    try {
      await applyToJoinCommunity(community.id);
      const result = await listCommunities({
        search: search.trim() || undefined,
        category: category || undefined,
        branchCode: branchCode || undefined,
        page: pageNumber,
        size: PAGE_SIZE,
      });
      setCommunitiesPage(result);
      showToast({
        type: 'success',
        title: 'Request sent',
        message: `Your request to join ${community.name} is pending approval.`,
      });
    } catch (joinError) {
      showToast({
        type: 'error',
        title: 'Unable to apply',
        message: joinError?.message || 'Your membership request could not be submitted.',
      });
    } finally {
      setActionId('');
    }
  };

  const handleConfirmMembershipAction = async () => {
    if (!pendingAction) return;
    setActionId(pendingAction.id);
    try {
      await cancelOrLeaveCommunity(pendingAction.id);
      const result = await listCommunities({
        search: search.trim() || undefined,
        category: category || undefined,
        branchCode: branchCode || undefined,
        page: pageNumber,
        size: PAGE_SIZE,
      });
      setCommunitiesPage(result);
      showToast({
        type: 'info',
        title: pendingAction.membershipStatus === 'PENDING' ? 'Request cancelled' : 'Left community',
        message:
          pendingAction.membershipStatus === 'PENDING'
            ? `Your request to join ${pendingAction.name} was cancelled.`
            : `You left ${pendingAction.name}.`,
      });
      setPendingAction(null);
    } catch (membershipError) {
      showToast({
        type: 'error',
        title: 'Unable to update membership',
        message: membershipError?.message || 'The membership action could not be completed.',
      });
    } finally {
      setActionId('');
    }
  };

  const retryLoad = () => {
    setPageNumber((current) => current);
    setError('');
    setIsLoading(true);
    listCommunities({
      search: search.trim() || undefined,
      category: category || undefined,
      branchCode: branchCode || undefined,
      page: pageNumber,
      size: PAGE_SIZE,
    })
      .then(setCommunitiesPage)
      .catch((loadError) => setError(loadError?.message || 'Unable to load communities.'))
      .finally(() => setIsLoading(false));
  };

  const handlePageChange = (nextPage) => {
    setPageNumber(nextPage);
    updateQueryParams({ page: nextPage || null });
  };

  const pageCount = Number(communitiesPage.totalPages) || 0;
  const currentPage = Number(communitiesPage.number) || pageNumber;
  const mySubmittedRequests = myRequests;

  return (
    <section className="page-section">
      <PageMeta
        title="Campus Communities"
        description="Discover campus communities, view details, and request membership."
      />
      <div className="container">
        <h1 className="sr-only">Campus Communities</h1>

        <div className="filter-bar-toolbar">
          <div className="filter-bar" role="group" aria-label="Filter communities by category">
            <button
              type="button"
              className={`btn btn-sm ${!category ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => changeFilter('category', '', setCategory)}
              aria-pressed={!category}
            >
              All
            </button>
            {categoryOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`btn btn-sm ${category === option ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => changeFilter('category', option, setCategory)}
                aria-pressed={category === option}
              >
                {option}
              </button>
            ))}
          </div>

          {isStudent && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setIsRequestModalOpen(true)}
            >
              + Request New Community
            </button>
          )}
        </div>

        <div className="filter-bar-toolbar" style={{ marginTop: 'var(--space-4)' }}>
          <input
            type="search"
            className="form-input"
            aria-label="Search communities"
            placeholder="Search communities..."
            value={search}
            onChange={(event) => handleSearchChange(event.target.value)}
          />
          <select
            className="form-select"
            aria-label="Filter communities by branch"
            value={branchCode}
            onChange={(event) => changeFilter('branchCode', event.target.value, setBranchCode)}
          >
            <option value="">All Branches</option>
            {branches.map((branch) => (
              <option key={branch.code} value={branch.code}>
                {branch.name || branch.code}
              </option>
            ))}
          </select>
        </div>

        {isStudent && (isLoadingRequests || mySubmittedRequests.length > 0 || requestError) && (
          <section
            className="card"
            style={{ marginTop: 'var(--space-5)', marginBottom: 'var(--space-6)' }}
            aria-label="My submitted community requests"
          >
            <div className="community-card-top">
              <h2 className="card-heading">
                My Community Creation Requests ({mySubmittedRequests.length})
              </h2>
              {requestError && (
                <span className="field-error" role="alert">
                  {requestError}{' '}
                  <button type="button" className="btn btn-outline btn-sm" onClick={loadRequests}>
                    Retry
                  </button>
                </span>
              )}
            </div>
            {isLoadingRequests ? (
              <p className="card-muted" role="status">Loading your requests...</p>
            ) : mySubmittedRequests.length === 0 ? (
              <p className="card-muted">No community requests submitted yet.</p>
            ) : (
              <div className="card-grid">
                {mySubmittedRequests.map((request) => (
                  <article
                    key={request.id}
                    style={{
                      padding: 'var(--space-3)',
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'var(--bg-page)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.4rem',
                    }}
                  >
                    <div className="community-card-top">
                      <strong>{request.communityName}</strong>
                      <span
                        className={`tag ${
                          request.status === COMMUNITY_REQUEST_STATUS.APPROVED
                            ? 'badge-success'
                            : request.status === COMMUNITY_REQUEST_STATUS.REJECTED
                              ? 'badge-error'
                              : 'badge-warning'
                        }`}
                      >
                        {request.status}
                      </span>
                    </div>
                    <span className="card-muted" style={{ fontSize: '0.84rem' }}>
                      {request.category} · Community email: {request.communityEmail} · Submitted{' '}
                      {formatLastUpdated(request.submittedAt)}
                    </span>
                    {request.status === COMMUNITY_REQUEST_STATUS.REJECTED &&
                      request.rejectionReason && (
                        <span className="field-error" style={{ fontSize: '0.84rem' }}>
                          Reason: {request.rejectionReason}
                        </span>
                      )}
                    {request.status === COMMUNITY_REQUEST_STATUS.APPROVED &&
                      request.approvedCommunityId && (
                        <div className="card-actions-row">
                          <Link
                            to={`/communities/${request.approvedCommunityId}`}
                            className="btn btn-outline btn-sm"
                          >
                            View Community
                          </Link>
                        </div>
                      )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {error && (
          <div className="card detail-state-card" role="alert">
            <h2>Unable to load communities</h2>
            <p className="card-muted">{error}</p>
            <button type="button" className="btn btn-primary" onClick={retryLoad}>
              Try Again
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="card-grid" role="status" aria-label="Loading communities">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : !error && communitiesPage.content.length === 0 ? (
          <div className="card detail-state-card" role="status">
            <h2>No communities found</h2>
            <p className="card-muted">Try changing your search or filters.</p>
          </div>
        ) : !error ? (
          <>
            <div className="card-grid">
              {communitiesPage.content.map((community) => (
                <article key={community.id} className="card card-interactive">
                  <div className="community-card-top">
                    <span className="tag">{community.category}</span>
                    <span className="card-meta-count">{community.membersCount} members</span>
                  </div>
                  <h2 className="card-heading">
                    <Link
                      to={`/communities/${community.id}`}
                      className="card-title-link"
                    >
                      {community.name}
                    </Link>
                  </h2>
                  <p className="card-muted">{community.description}</p>
                  <p className="community-schedule">
                    Lead: {community.lead || 'Community team'}
                    <br />
                    {community.meetingSchedule}
                  </p>
                  <div className="card-actions-row">
                    {community.membershipStatus === 'APPROVED' ? (
                      <>
                        <span className="tag badge-success">Joined</span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={actionId === community.id}
                          onClick={() => setPendingAction(community)}
                        >
                          Leave Community
                        </button>
                      </>
                    ) : community.membershipStatus === 'PENDING' ? (
                      <>
                        <span className="tag badge-warning">Request Pending</span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={actionId === community.id}
                          onClick={() => setPendingAction(community)}
                        >
                          Cancel Request
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!isStudent || actionId === community.id}
                        onClick={() => handleApply(community)}
                      >
                        {actionId === community.id ? 'Submitting...' : 'Apply to Join'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
            {pageCount > 1 && (
              <nav
                className="um-pagination-bar"
                aria-label="Community pages"
                style={{ marginTop: 'var(--space-5)' }}
              >
                <span className="um-activity-meta">
                  Page {currentPage + 1} of {pageCount} ({communitiesPage.totalElements} communities)
                </span>
                <div className="um-pagination-controls">
                  <button
                    type="button"
                    className="um-page-btn"
                    onClick={() => handlePageChange(Math.max(0, currentPage - 1))}
                    disabled={currentPage <= 0}
                  >
                    &larr; Prev
                  </button>
                  <button
                    type="button"
                    className="um-page-btn"
                    onClick={() => handlePageChange(Math.min(pageCount - 1, currentPage + 1))}
                    disabled={currentPage >= pageCount - 1}
                  >
                    Next &rarr;
                  </button>
                </div>
              </nav>
            )}
          </>
        ) : null}
      </div>

      <CommunityRequestModal
        isOpen={isRequestModalOpen}
        currentUser={currentUser}
        onSubmit={handleSubmitCommunityRequest}
        onClose={() => setIsRequestModalOpen(false)}
      />

      <ConfirmModal
        isOpen={Boolean(pendingAction)}
        title={pendingAction?.membershipStatus === 'PENDING' ? 'Cancel join request?' : 'Leave community?'}
        message={
          pendingAction?.membershipStatus === 'PENDING'
            ? `Cancel your pending request to join "${pendingAction.name}"?`
            : pendingAction
              ? `Are you sure you want to leave "${pendingAction.name}"?`
              : ''
        }
        confirmLabel={pendingAction?.membershipStatus === 'PENDING' ? 'Cancel Request' : 'Leave Community'}
        cancelLabel="Keep Membership"
        variant="danger"
        onConfirm={handleConfirmMembershipAction}
        onCancel={() => setPendingAction(null)}
      />
    </section>
  );
}
