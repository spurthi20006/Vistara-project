import { useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { SkeletonDetail } from '../components/Skeleton';
import { ConfirmModal } from '../components/ConfirmModal';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { useDetailFetch, hasText, hasItems } from '../hooks/useDetailFetch';
import { canManageCommunity } from '../utils/communityRequests';
import './DetailPages.css';

function renderCommunityLogo(logo, name) {
  if (!hasText(logo)) return null;
  if (/^(\/|https?:|data:)/i.test(logo)) {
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
  const { currentUser, communities, fetchCommunityById, joinCommunity, leaveCommunity } =
    useAppData();
  const { showToast } = useToast();
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  const { status, errorMessage, retry } = useDetailFetch(id, fetchCommunityById);
  const community = communities.find((item) => item.id === id);
  const isAuthorizedManager = canManageCommunity(community, currentUser);
  const backTarget = location.state?.from || '/communities';

  if (status === 'loading') {
    return (
      <section className="page-section">
        <PageMeta
          title="Loading Community"
          description="Loading campus community details."
        />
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

  const handleJoin = () => {
    joinCommunity(community.id);
    showToast({
      type: 'success',
      title: 'Community joined',
      message: `You are now following and a member of ${community.name}.`,
    });
  };

  const handleConfirmLeave = () => {
    leaveCommunity(community.id);
    setConfirmLeaveOpen(false);
    showToast({
      type: 'info',
      title: 'Left community',
      message: `You left ${community.name}. You can rejoin anytime.`,
    });
  };

  const hasMemberCount = typeof community.membersCount === 'number';
  const hasLocation = hasText(community.location);
  const hasSchedule = hasText(community.meetingSchedule);
  const showMetaGrid = hasLocation || hasSchedule;

  return (
    <section className="page-section">
      <PageMeta
        title={community.name}
        description={
          hasText(community.description)
            ? community.description
            : `${community.name} campus community details.`
        }
      />
      <div className="container detail-page-container">
        <div className="page-header-row no-print">
          <Link to={backTarget} className="btn btn-outline btn-sm">
            &larr; Back to Communities
          </Link>
        </div>

        <article className="card detail-panel">
          <header className="detail-hero">
            <div className="detail-hero-main">
              {renderCommunityLogo(community.logo, community.name)}
              <div className="detail-hero-text">
                {(hasText(community.category) || hasMemberCount || community.joined) && (
                  <div className="detail-badges-row">
                    {hasText(community.category) && (
                      <span className="tag">{community.category}</span>
                    )}
                    {hasMemberCount && (
                      <span className="tag">{community.membersCount} members</span>
                    )}
                    {community.joined && (
                      <span className="tag badge-success">Joined &middot; Following</span>
                    )}
                  </div>
                )}
                <h1 className="detail-title">{community.name}</h1>
              </div>
            </div>

            <div className="detail-hero-actions">
              {isAuthorizedManager && (
                <Link to={`/communities/${community.id}/manage`} className="btn btn-secondary">
                  Manage Community
                </Link>
              )}
              {community.joined ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setConfirmLeaveOpen(true)}
                  aria-pressed="true"
                >
                  Leave Community
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleJoin}
                  aria-pressed="false"
                >
                  Join &amp; Follow
                </button>
              )}
            </div>
          </header>

          {hasText(community.description) && (
            <section className="detail-section" aria-labelledby="comm-about-heading">
              <h2 id="comm-about-heading" className="detail-section-heading">
                About This Community
              </h2>
              <p className="card-muted">{community.description}</p>
            </section>
          )}

          {(hasText(community.purpose) || hasText(community.proposedActivities)) && (
            <section className="detail-section" aria-labelledby="comm-charter-heading">
              <h2 id="comm-charter-heading" className="detail-section-heading">
                Purpose &amp; Planned Activities
              </h2>
              <div className="detail-meta-grid">
                {hasText(community.purpose) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Purpose &amp; Objectives</span>
                    <span className="detail-meta-value" style={{ fontWeight: 400 }}>
                      {community.purpose}
                    </span>
                  </div>
                )}
                {hasText(community.proposedActivities) && (
                  <div className="detail-meta-item">
                    <span className="detail-meta-label">Proposed Activities</span>
                    <span className="detail-meta-value" style={{ fontWeight: 400 }}>
                      {community.proposedActivities}
                    </span>
                  </div>
                )}
              </div>
            </section>
          )}

          {showMetaGrid && (
            <section className="detail-section" aria-labelledby="comm-logistics-heading">
              <h2 id="comm-logistics-heading" className="detail-section-heading">
                Location &amp; Meetings
              </h2>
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
              <h2 id="comm-tags-heading" className="detail-section-heading">
                Focus Tags
              </h2>
              <div className="tag-list">
                {community.tags.map((tag) => (
                  <span key={tag} className="tag">
                    {tag}
                  </span>
                ))}
              </div>
            </section>
          )}

          {hasItems(community.organizers) && (
            <section className="detail-section" aria-labelledby="comm-organizers-heading">
              <h2 id="comm-organizers-heading" className="detail-section-heading">
                Organizers
              </h2>
              <div className="detail-cards-grid">
                {community.organizers.map((org) => {
                  const profilePath =
                    org.id && org.kind === 'alumni'
                      ? `/alumni/${org.id}`
                      : org.id && org.kind === 'student'
                      ? `/students/${org.id}`
                      : null;

                  return (
                    <div key={`${org.name}-${org.role || ''}`} className="detail-subcard">
                      <h3 className="detail-subcard-title">
                        {profilePath ? (
                          <Link to={profilePath} className="card-title-link">
                            {org.name}
                          </Link>
                        ) : (
                          org.name
                        )}
                      </h3>
                      {hasText(org.role) && (
                        <p className="detail-subcard-meta">{org.role}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {hasItems(community.upcomingEvents) && (
            <section className="detail-section" aria-labelledby="comm-events-heading">
              <h2 id="comm-events-heading" className="detail-section-heading">
                Upcoming Events
              </h2>
              <div className="detail-timeline">
                {community.upcomingEvents.map((evt) => (
                  <div key={evt.id || evt.title} className="detail-timeline-item">
                    <div className="detail-timeline-head">
                      <h3 className="detail-subcard-title">{evt.title}</h3>
                      {hasText(evt.date) && <span className="tag">{evt.date}</span>}
                    </div>
                    {hasText(evt.location) && (
                      <p className="detail-subcard-meta">Location: {evt.location}</p>
                    )}
                    {hasText(evt.description) && (
                      <p className="detail-subcard-desc">{evt.description}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </article>
      </div>

      <ConfirmModal
        isOpen={confirmLeaveOpen}
        title="Leave community?"
        message={`Are you sure you want to leave "${community.name}"? You will stop receiving weekly meeting reminders.`}
        confirmLabel="Leave Community"
        cancelLabel="Stay in Community"
        variant="danger"
        onConfirm={handleConfirmLeave}
        onCancel={() => setConfirmLeaveOpen(false)}
      />
    </section>
  );
}
