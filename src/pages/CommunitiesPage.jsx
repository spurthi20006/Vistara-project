import { useState, useEffect, useMemo } from 'react';
import { Link, useLocation, useSearchParams, useNavigationType } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonCard } from '../components/Skeleton';
import { ConfirmModal } from '../components/ConfirmModal';
import { CommunityRequestModal } from '../components/community/CommunityRequestModal';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { formatLastUpdated } from '../utils/dateFormat';
import { COMMUNITY_REQUEST_STATUS, canManageCommunity } from '../utils/communityRequests';

export function CommunitiesPage() {
  const {
    currentUser,
    communities,
    communityRequests,
    adminUsers,
    submitCommunityRequest,
    joinCommunity,
    leaveCommunity,
  } = useAppData();
  const { showToast } = useToast();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isLoading, setIsLoading] = useState(() => navigationType !== 'POP');
  const [pendingLeave, setPendingLeave] = useState(null);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);

  const isStudent = currentUser?.role === 'student';

  useEffect(() => {
    if (!isLoading) return undefined;
    const timer = window.setTimeout(() => setIsLoading(false), 360);
    return () => window.clearTimeout(timer);
  }, [isLoading]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(communities.map((c) => c.category)))],
    [communities]
  );

  const rawCategory = searchParams.get('category') || 'All';
  const category = categories.includes(rawCategory) ? rawCategory : 'All';

  const handleCategoryChange = (cat) => {
    const next = new URLSearchParams(searchParams);
    if (cat === 'All') {
      next.delete('category');
    } else {
      next.set('category', cat);
    }
    setSearchParams(next, { replace: true });
  };

  const visibleCommunities = useMemo(() => {
    if (category === 'All') return communities;
    return communities.filter((c) => c.category === category);
  }, [communities, category]);

  const mySubmittedRequests = useMemo(() => {
    if (!isStudent || !currentUser?.id) return [];
    return (communityRequests || []).filter(
      (req) => req.requesterUserId === currentUser.id
    );
  }, [communityRequests, isStudent, currentUser?.id]);

  const handleSubmitCommunityRequest = async (formData) => {
    const created = await submitCommunityRequest(formData);
    showToast({
      type: 'success',
      title: 'Community request submitted',
      message: `Proposal for "${created.communityName}" is now PENDING administrator review.`,
    });
  };

  const handleJoin = (community) => {
    joinCommunity(community.id);
    showToast({
      type: 'success',
      title: 'Community joined',
      message: `You are now a member of ${community.name}.`,
    });
  };

  const handleConfirmLeave = () => {
    if (!pendingLeave) return;
    leaveCommunity(pendingLeave.id);
    showToast({
      type: 'info',
      title: 'Left community',
      message: `You left ${pendingLeave.name}. You can rejoin anytime.`,
    });
    setPendingLeave(null);
  };

  return (
    <section className="page-section">
      <PageMeta
        title="Campus Communities"
        description="Join engineering guilds, research circles, design studios, and robotics labs across Vistara."
      />
      <div className="container">
        <h1 className="sr-only">Campus Communities</h1>

        <div className="filter-bar-toolbar">
          <div className="filter-bar" role="group" aria-label="Filter communities by category">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${category === cat ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => handleCategoryChange(cat)}
                aria-pressed={category === cat}
              >
                {cat}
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

        {isStudent && mySubmittedRequests.length > 0 && (
          <section
            className="card"
            style={{ marginBottom: 'var(--space-6)' }}
            aria-label="My submitted community requests"
          >
            <div className="community-card-top">
              <h2 className="card-heading">My Community Creation Requests ({mySubmittedRequests.length})</h2>
            </div>
            <div className="card-grid">
              {mySubmittedRequests.map((req) => (
                <article
                  key={req.id}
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
                    <strong>{req.communityName}</strong>
                    <span
                      className={`tag ${
                        req.status === COMMUNITY_REQUEST_STATUS.APPROVED
                          ? 'badge-success'
                          : req.status === COMMUNITY_REQUEST_STATUS.REJECTED
                          ? 'badge-error'
                          : 'badge-warning'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <span className="card-muted" style={{ fontSize: '0.84rem' }}>
                    {req.category} · Community email: {req.communityEmail} · Submitted{' '}
                    {formatLastUpdated(req.submittedAt)}
                  </span>
                  {req.status === COMMUNITY_REQUEST_STATUS.REJECTED && req.rejectionReason && (
                    <span className="field-error" style={{ fontSize: '0.84rem' }}>
                      Reason: {req.rejectionReason}
                    </span>
                  )}
                  {req.status === COMMUNITY_REQUEST_STATUS.APPROVED && req.approvedCommunityId && (
                    <div className="card-actions-row">
                      <Link
                        to={`/communities/${req.approvedCommunityId}`}
                        className="btn btn-outline btn-sm"
                      >
                        View Community
                      </Link>
                      <Link
                        to={`/communities/${req.approvedCommunityId}/manage`}
                        className="btn btn-primary btn-sm"
                      >
                        Manage Community
                      </Link>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        {isLoading ? (
          <div className="card-grid" role="status" aria-label="Loading communities">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <div className="card-grid">
            {visibleCommunities.map((community) => {
              const isManager = canManageCommunity(community, currentUser);
              return (
                <article key={community.id} className="card card-interactive">
                  <div className="community-card-top">
                    <span className="tag">{community.category}</span>
                    <span className="card-meta-count">{community.membersCount} members</span>
                  </div>
                  <h2 className="card-heading">
                    <Link
                      to={`/communities/${community.id}`}
                      state={{ from: `${location.pathname}${location.search}` }}
                      className="card-title-link"
                    >
                      {community.name}
                    </Link>
                  </h2>
                  <p className="card-muted">{community.description}</p>
                  <p className="community-schedule">
                    Lead: {community.lead}
                    <br />
                    {community.meetingSchedule}
                  </p>
                  <div className="card-actions-row">
                    {isManager && (
                      <Link
                        to={`/communities/${community.id}/manage`}
                        className="btn btn-secondary btn-sm"
                      >
                        Manage
                      </Link>
                    )}
                    {community.joined ? (
                      <>
                        <span className="tag badge-success">Joined</span>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setPendingLeave(community)}
                        >
                          Leave Community
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleJoin(community)}
                      >
                        Join Community
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <CommunityRequestModal
        isOpen={isRequestModalOpen}
        currentUser={currentUser}
        existingUsers={adminUsers}
        existingRequests={communityRequests}
        onSubmit={handleSubmitCommunityRequest}
        onClose={() => setIsRequestModalOpen(false)}
      />

      <ConfirmModal
        isOpen={Boolean(pendingLeave)}
        title="Leave community?"
        message={
          pendingLeave
            ? `Are you sure you want to leave "${pendingLeave.name}"? You will stop receiving weekly meeting reminders.`
            : ''
        }
        confirmLabel="Leave Community"
        cancelLabel="Stay in Community"
        variant="danger"
        onConfirm={handleConfirmLeave}
        onCancel={() => setPendingLeave(null)}
      />
    </section>
  );
}
