import { useCallback, useEffect, useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonDetail } from '../components/Skeleton';
import { ConfirmModal } from '../components/ConfirmModal';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { getCommunityDetails, applyToJoinCommunity, cancelOrLeaveCommunity } from '../services/communityService.js';
import { formatLastUpdated } from '../utils/dateFormat';
import { hasText, hasItems } from '../hooks/useDetailFetch';
import './DetailPages.css';

function renderCommunityLogo(logo, name) {
  if (!hasText(logo)) return null;
  if (/^(\/|https?:)/i.test(logo)) {
    return (
      <img
        src={logo}
        alt={`${name} logo`}
        width="72"
        height="72"
        className="detail-logo-img"
      />
    );
  }
  return (
    <div className="detail-logo-monogram" aria-hidden="true">
      {logo}
    </div>
  );
}

export function CommunityDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { currentUser } = useAppData();
  const { showToast } = useToast();
  const [community, setCommunity] = useState(null);
  const [status, setStatus] = useState('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [confirmMembershipAction, setConfirmMembershipAction] = useState(false);
  const [isSubmittingMembership, setIsSubmittingMembership] = useState(false);
  const backTarget = location.state?.from || '/communities';

  const loadCommunity = useCallback(async () => {
    setStatus('loading');
    setErrorMessage('');
    try {
      const result = await getCommunityDetails(id);
      setCommunity(result);
      setStatus(result ? 'ready' : 'not-found');
    } catch (loadError) {
      setErrorMessage(loadError?.message || 'Unable to load community details.');
      setStatus('error');
    }
  }, [id, attempt]);

  useEffect(() => {
    loadCommunity();
  }, [loadCommunity]);

  const retry = () => setAttempt((previous) => previous + 1);
  const membershipStatus = community?.membershipStatus || 'NONE';
  const isJoined = membershipStatus === 'APPROVED';
  const isPending = membershipStatus === 'PENDING';

  const handleApply = async () => {
    if (!community || isSubmittingMembership) return;
    setIsSubmittingMembership(true);
    try {
      await applyToJoinCommunity(community.id);
      await loadCommunity();
      showToast({
        type: 'success',
        title: 'Request sent',
        message: `Your request to join ${community.name} is pending approval.`,
      });
    } catch (requestError) {
      showToast({
        type: 'error',
        title: 'Unable to apply',
        message: requestError?.message || 'Your membership request could not be submitted.',
      });
    } finally {
      setIsSubmittingMembership(false);
    }
  };

  const handleConfirmMembershipAction = async () => {
    if (!community || isSubmittingMembership) return;
    setIsSubmittingMembership(true);
    try {
      await cancelOrLeaveCommunity(community.id);
      await loadCommunity();
      setConfirmMembershipAction(false);
      showToast({
        type: 'info',
        title: isPending ? 'Request cancelled' : 'Left community',
        message: isPending
          ? `Your request to join ${community.name} was cancelled.`
          : `You left ${community.name}.`,
      });
    } catch (requestError) {
      showToast({
        type: 'error',
        title: 'Unable to update membership',
        message: requestError?.message || 'The membership action could not be completed.',
      });
    } finally {
      setIsSubmittingMembership(false);
    }
  };

  if (status === 'loading') {
    return (
      <section className="page-section">
        <PageMeta title="Loading Community" description="Loading campus community details." />
        <div className="container detail-page-container">
          <div className="page-header-row">
            <Link to={backTarget} className="btn btn-outline btn-sm">
              &larr; Back to Communities
            </Link>
          </div>
          <SkeletonDetail label="Loading community details" />
        </div>
      </section>
    );
  }

  if (status === 'error') {
    return (
      <section className="page-section">
        <PageMeta
          title="Unable to Load Community"
          description="An error occurred while loading this campus community."
        />
        <div className="container detail-page-container">
          <div className="card detail-state-card" role="alert">
            <h1>Something went wrong</h1>
            <p className="card-muted">
              {errorMessage || 'We could not load this community right now. Please try again.'}
            </p>
            <div className="card-actions-row">
              <button type="button" className="btn btn-primary" onClick={retry}>
                Try Again
              </button>
              <Link to={backTarget} className="btn btn-outline">
                Back to Communities
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (status === 'not-found' || !community) {
    return (
      <section className="page-section">
        <PageMeta
          title="Community Not Found"
          description="The requested Vistara community could not be located."
        />
        <div className="container detail-page-container">
          <div className="card detail-state-card">
            <h1>Community not found</h1>
            <p className="card-muted">
              This community may have been archived or the address may be incorrect.
            </p>
            <div>
              <Link to={backTarget} className="btn btn-primary">
                Back to Communities
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const hasMemberCount = typeof community.membersCount === 'number';
  const hasLocation = hasText(community.location);
  const hasSchedule = hasText(community.meetingSchedule);
  const showMetaGrid = hasLocation || hasSchedule;

  return (
    <section className="page-section">
      <PageMeta
        title={community.name}
        description={hasText(community.description) ? community.description : `${community.name} campus community details.`}
      />
      <div className="container detail-page-container">
        <div className="page-header-row no-print">
          <Link to={backTarget} className="btn btn-outline btn-sm">
            &larr; Back to Communities
          </Link>
        </div>

        <article className="card detail-panel">
          {hasText(community.banner) && /^(\/|https?:)/i.test(community.banner.trim()) && (
            <div className="detail-community-banner-wrap">
              <img
                src={community.banner}
                alt={`${community.name} banner`}
                className="detail-community-banner"
                style={{
                  width: '100%',
                  maxHeight: '220px',
                  objectFit: 'cover',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: 'var(--space-4)',
                  border: '1px solid var(--border-subtle)',
                }}
              />
            </div>
          )}
          <header className="detail-hero">
            <div className="detail-hero-main">
              {renderCommunityLogo(community.logo, community.name)}
              <div className="detail-hero-text">
                {(hasText(community.category) || hasMemberCount || membershipStatus !== 'NONE') && (
                  <div className="detail-badges-row">
                    {hasText(community.category) && <span className="tag">{community.category}</span>}
                    {hasMemberCount && <span className="tag">{community.membersCount} members</span>}
                    {isJoined && <span className="tag badge-success">Joined</span>}
                    {isPending && <span className="tag badge-warning">Request Pending</span>}
                    {membershipStatus === 'REJECTED' && (
                      <span className="tag badge-error">Previous request declined</span>
                    )}
                  </div>
                )}
                <h1 className="detail-title">{community.name}</h1>
              </div>
            </div>

            <div className="detail-hero-actions">
              {isJoined ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setConfirmMembershipAction(true)}
                  disabled={isSubmittingMembership}
                >
                  Leave Community
                </button>
              ) : isPending ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setConfirmMembershipAction(true)}
                  disabled={isSubmittingMembership}
                >
                  Cancel Request
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleApply}
                  disabled={!currentUser || currentUser.role !== 'student' || isSubmittingMembership}
                >
                  {isSubmittingMembership ? 'Submitting...' : 'Apply to Join'}
                </button>
              )}
            </div>
          </header>

          {hasText(community.description) && (
            <section className="detail-section" aria-labelledby="comm-about-heading">
              <h2 id="comm-about-heading" className="detail-section-heading">About This Community</h2>
              <p className="card-muted">{community.description}</p>
            </section>
          )}

          {(hasText(community.purpose) || hasText(community.proposedActivities)) && (
            <section className="detail-section" aria-labelledby="comm-charter-heading">
              <h2 id="comm-charter-heading" className="detail-section-heading">Purpose &amp; Planned Activities</h2>
              <div className="detail-meta-grid">
                {hasText(community.purpose) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Purpose &amp; Objectives</span>
                    <span className="detail-meta-value" style={{ fontWeight: 400 }}>{community.purpose}</span>
                  </div>
                )}
                {hasText(community.proposedActivities) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Proposed Activities</span>
                    <span className="detail-meta-value" style={{ fontWeight: 400 }}>{community.proposedActivities}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          {showMetaGrid && (
            <section className="detail-section" aria-labelledby="comm-logistics-heading">
              <h2 id="comm-logistics-heading" className="detail-section-heading">Location &amp; Meetings</h2>
              <div className="detail-meta-grid">
                {hasLocation && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Location</span>
                    <span className="detail-meta-value">{community.location}</span>
                  </div>
                )}
                {hasSchedule && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Meeting Schedule</span>
                    <span className="detail-meta-value">{community.meetingSchedule}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          {hasItems(community.tags) && (
            <section className="detail-section" aria-labelledby="comm-tags-heading">
              <h2 id="comm-tags-heading" className="detail-section-heading">Focus Tags</h2>
              <div className="tag-list">
                {community.tags.map((tag) => <span key={tag} className="tag">{tag}</span>)}
              </div>
            </section>
          )}

          {hasItems(community.upcomingEvents) && (
            <section className="detail-section" aria-labelledby="comm-events-heading">
              <h2 id="comm-events-heading" className="detail-section-heading">Upcoming Events</h2>
              <div className="detail-timeline">
                {community.upcomingEvents.map((event) => (
                  <div key={event.id || event.title} className="detail-timeline-item">
                    <div className="detail-timeline-head">
                      <h3 className="detail-subcard-title">{event.title}</h3>
                      {hasText(event.date) && <span className="tag">{event.date}</span>}
                    </div>
                    {hasText(event.venue) && <p className="detail-subcard-meta">Location: {event.venue}</p>}
                    {hasText(event.description) && <p className="detail-subcard-desc">{event.description}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {hasItems(community.announcements) && (
            <section className="detail-section" aria-labelledby="comm-announcements-heading">
              <h2 id="comm-announcements-heading" className="detail-section-heading">Announcements</h2>
              <div className="detail-timeline">
                {community.announcements.map((announcement) => (
                  <div key={announcement.id} className="detail-timeline-item">
                    <div className="detail-timeline-head">
                      <h3 className="detail-subcard-title">{announcement.title}</h3>
                      <span className="tag">{announcement.status}</span>
                    </div>
                    <p className="detail-subcard-desc">{announcement.content}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {hasItems(community.discussions) && (
            <section className="detail-section" aria-labelledby="comm-discussions-heading">
              <h2 id="comm-discussions-heading" className="detail-section-heading">Discussions &amp; Feedback</h2>
              <div className="detail-timeline">
                {community.discussions.map((discussion) => (
                  <div key={discussion.id} className="detail-timeline-item">
                    <div className="detail-timeline-head">
                      <h3 className="detail-subcard-title">{discussion.subject}</h3>
                      <span className="tag">{discussion.status}</span>
                    </div>
                    <p className="detail-subcard-desc">{discussion.message}</p>
                    {discussion.reply && (
                      <p className="detail-subcard-meta">Community response: {discussion.reply}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </article>
      </div>

      <ConfirmModal
        isOpen={confirmMembershipAction}
        title={isPending ? 'Cancel join request?' : 'Leave community?'}
        message={
          isPending
            ? `Cancel your pending request to join "${community.name}"?`
            : `Are you sure you want to leave "${community.name}"?`
        }
        confirmLabel={isPending ? 'Cancel Request' : 'Leave Community'}
        cancelLabel="Keep Membership"
        variant="danger"
        onConfirm={handleConfirmMembershipAction}
        onCancel={() => setConfirmMembershipAction(false)}
      />
    </section>
  );
}
