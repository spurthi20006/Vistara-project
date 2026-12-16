import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import './HackathonTeamMatcher.css';

const TABS = [
  { id: 'discover', label: 'Discover teams' },
  { id: 'mine', label: 'My teams' },
  { id: 'requests', label: 'My requests' },
];

function formatExpiry(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
}

function isOpenAndCurrent(post) {
  return post.status === 'OPEN' && Date.parse(post.expiresAt) > Date.now();
}

function TeamCard({
  post,
  currentUserId,
  isOwner = false,
  onRequestJoin,
  onClose,
  onLoadRequests,
  onReviewRequest,
  requests,
  requestsLoading,
  requestsError,
  actionId,
}) {
  const [message, setMessage] = useState('');
  const actionable = isOpenAndCurrent(post);
  const requestPending = post.myJoinRequestStatus === 'PENDING';
  const alreadyMember = post.myJoinRequestStatus === 'ACCEPTED';
  const isFull = post.status === 'FULL' || post.availableCapacity <= 0;

  return (
    <article className="card">
      <div className="community-card-top">
        <div className="tag-list">
          <span className="tag">{post.visibility === 'CONNECTIONS_ONLY' ? 'Connections only' : 'Public'}</span>
          <span className={`tag ${post.status === 'OPEN' ? 'badge-success' : 'badge-warning'}`}>
            {post.status}
          </span>
        </div>
        <span className="tag">{post.currentMemberCount}/{post.capacity} members</span>
      </div>
      <h3 className="card-heading">{post.hackathonName}</h3>
      <p className="card-muted">{post.description}</p>
      <p className="application-lead">
        Created by {post.creator?.name || 'Student'}
        {post.creator?.id === currentUserId ? ' · You' : ''}
      </p>
      <div className="tag-list" aria-label="Required skills">
        {post.requiredSkills.map((skill) => <span className="tag" key={skill}>{skill}</span>)}
      </div>
      <p className="card-muted">
        {post.availableCapacity} places available · Expires {formatExpiry(post.expiresAt)}
      </p>
      <div className="selected-cards-grid" aria-label="Team roster">
        {post.roster.map((member) => (
          <div className="selected-member-pill" key={member.id}>
            {member.avatar && (
              <img src={member.avatar} alt="" width="36" height="36" className="member-mini-avatar" />
            )}
            <div className="member-info">
              <strong>{member.name || 'Student'}</strong>
              {member.creator && <span className="member-dept">Creator</span>}
            </div>
          </div>
        ))}
      </div>

      {!isOwner && (
        <div className="form-field">
          <label className="form-label" htmlFor={`join-message-${post.id}`}>
            Message to the creator <span className="field-optional">(Optional)</span>
          </label>
          <textarea
            id={`join-message-${post.id}`}
            className="form-textarea"
            rows={2}
            maxLength={1000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            disabled={!actionable || isFull || requestPending || alreadyMember}
          />
          <div className="card-actions-row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!actionable || isFull || requestPending || alreadyMember || actionId === post.id}
              onClick={() => onRequestJoin(post.id, message)}
            >
              {actionId === post.id
                ? 'Sending…'
                : alreadyMember
                ? 'Already a member'
                : requestPending
                ? 'Request pending'
                : isFull
                ? 'Team full'
                : post.myJoinRequestStatus === 'REJECTED'
                ? 'Request again'
                : 'Request to Join'}
            </button>
            {post.myJoinRequestStatus && (
              <span className={`tag ${post.myJoinRequestStatus === 'ACCEPTED' ? 'badge-success' : 'badge-warning'}`}>
                Your request: {post.myJoinRequestStatus}
              </span>
            )}
          </div>
        </div>
      )}

      {isOwner && (
        <div className="card-actions-row">
          {actionable && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onClose(post.id)}
              disabled={actionId === post.id}
            >
              Close team post
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => onLoadRequests(post.id)}
          >
            {requestsLoading ? 'Loading requests…' : 'Incoming requests'}
          </button>
        </div>
      )}

      {isOwner && requestsError && (
        <div role="alert" className="card-muted">
          <p>{requestsError}</p>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onLoadRequests(post.id)}>
            Retry
          </button>
        </div>
      )}

      {isOwner && requests && (
        <section className="detail-section" aria-label={`Requests for ${post.hackathonName}`}>
          <h4 className="section-label">Join requests</h4>
          {requests.length === 0 ? (
            <p className="card-muted">No requests have been submitted.</p>
          ) : (
            requests.map((request) => (
              <div className="card" key={request.id}>
                <strong>{request.applicant?.name || 'Student'}</strong>
                <span className="tag">{request.status}</span>
                {request.joiningMessage && <p className="card-muted">{request.joiningMessage}</p>}
                {request.status === 'PENDING' && actionable && post.availableCapacity > 0 && (
                  <div className="card-actions-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={actionId === request.id}
                      onClick={() => onReviewRequest(request.id, 'ACCEPTED', post.id)}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={actionId === request.id}
                      onClick={() => onReviewRequest(request.id, 'REJECTED', post.id)}
                    >
                      Reject
                    </button>
                  </div>
                )}
                {request.status === 'PENDING' && !actionable && (
                  <p className="card-muted">This post is no longer accepting request decisions.</p>
                )}
              </div>
            ))
          )}
        </section>
      )}
    </article>
  );
}

export function HackathonTeamMatcher({
  teamPosts = [],
  myTeamPosts = [],
  myJoinRequests = [],
  page = 0,
  totalPages = 0,
  loading = false,
  error = '',
  onRetry,
  onPageChange,
  onRequestJoin,
  onClose,
  onLoadRequests,
  onReviewRequest,
}) {
  const { currentUser } = useAppData();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('discover');
  const [requestsByPost, setRequestsByPost] = useState({});
  const [requestLoadingPostId, setRequestLoadingPostId] = useState('');
  const [requestErrorByPost, setRequestErrorByPost] = useState({});
  const [actionId, setActionId] = useState('');
  const targetPostId = searchParams.get('teamPostId');
  const showRequestsForTarget = searchParams.get('requests') === '1';

  const loadRequests = useCallback(async (postId) => {
    setRequestLoadingPostId(postId);
    setRequestErrorByPost((previous) => ({ ...previous, [postId]: '' }));
    try {
      const requests = await onLoadRequests(postId);
      setRequestsByPost((previous) => ({ ...previous, [postId]: requests }));
    } catch (loadError) {
      setRequestErrorByPost((previous) => ({
        ...previous,
        [postId]: loadError?.message || 'Unable to load join requests.',
      }));
    } finally {
      setRequestLoadingPostId('');
    }
  }, [onLoadRequests]);

  useEffect(() => {
    if (!showRequestsForTarget || !targetPostId || !myTeamPosts.some((post) => post.id === targetPostId)) {
      return;
    }
    setActiveTab('mine');
    void loadRequests(targetPostId);
  }, [loadRequests, myTeamPosts, showRequestsForTarget, targetPostId]);

  useEffect(() => {
    if (
      !showRequestsForTarget
      && targetPostId
      && myJoinRequests.some((request) => request.teamPostId === targetPostId)
    ) {
      setActiveTab('requests');
    }
  }, [myJoinRequests, showRequestsForTarget, targetPostId]);

  const handleRequestJoin = async (postId, message) => {
    setActionId(postId);
    try {
      await onRequestJoin(postId, message);
      showToast({
        type: 'success',
        title: 'Join request sent',
        message: 'The team creator has been notified.',
      });
    } catch (requestError) {
      showToast({
        type: 'error',
        title: 'Request was not sent',
        message: requestError?.message || 'Unable to send the join request.',
      });
    } finally {
      setActionId('');
    }
  };

  const handleClose = async (postId) => {
    if (!window.confirm('Close this team post? Pending requests will be rejected and the post history will remain.')) {
      return;
    }
    setActionId(postId);
    try {
      await onClose(postId);
      setRequestsByPost((previous) => {
        const next = { ...previous };
        delete next[postId];
        return next;
      });
      showToast({ type: 'success', title: 'Team post closed', message: 'The post history has been preserved.' });
    } catch (closeError) {
      showToast({
        type: 'error',
        title: 'Team post was not closed',
        message: closeError?.message || 'Unable to close this post.',
      });
    } finally {
      setActionId('');
    }
  };

  const handleReview = async (requestId, status, postId) => {
    setActionId(requestId);
    try {
      await onReviewRequest(requestId, status);
      await loadRequests(postId);
      showToast({
        type: 'success',
        title: status === 'ACCEPTED' ? 'Request accepted' : 'Request rejected',
        message: status === 'ACCEPTED' ? 'The accepted Student is now on the team roster.' : 'The applicant has been notified.',
      });
    } catch (reviewError) {
      showToast({
        type: 'error',
        title: 'Request was not updated',
        message: reviewError?.message || 'Unable to update this join request.',
      });
    } finally {
      setActionId('');
    }
  };

  const renderTeamCard = (post, isOwner) => (
    <TeamCard
      key={post.id}
      post={post}
      currentUserId={currentUser?.id}
      isOwner={isOwner}
      onRequestJoin={handleRequestJoin}
      onClose={handleClose}
      onLoadRequests={loadRequests}
      onReviewRequest={handleReview}
      requests={requestsByPost[post.id]}
      requestsLoading={requestLoadingPostId === post.id}
      requestsError={requestErrorByPost[post.id]}
      actionId={actionId}
    />
  );

  return (
    <section className="card hackathon-team-matcher" aria-labelledby="team-matcher-heading">
      <div>
        <span className="tag badge-success">Student Team Matcher</span>
        <h2 id="team-matcher-heading" className="matcher-title">Find your hackathon team</h2>
        <p className="matcher-subtitle">
          Discover teams, request to join, and manage requests for teams you created.
        </p>
      </div>

      <div className="visibility-options-row" role="tablist" aria-label="Team matching sections">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`btn btn-sm ${activeTab === tab.id ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'discover' && (
        <div className="applications-section">
          {loading ? (
            <div className="card" role="status">Loading team posts…</div>
          ) : error ? (
            <div className="card" role="alert">
              <p>{error}</p>
              <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>Try Again</button>
            </div>
          ) : teamPosts.length === 0 ? (
            <div className="card">
              <p className="card-muted">No open team posts match your search yet.</p>
            </div>
          ) : (
            <div className="card-grid">
              {teamPosts.map((post) => renderTeamCard(
                post,
                post.creator?.id === currentUser?.id
              ))}
            </div>
          )}
          {!loading && !error && totalPages > 1 && (
            <div className="card-actions-row" aria-label="Team post pages">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page <= 0}
                onClick={() => onPageChange(page - 1)}
              >
                Previous
              </button>
              <span>Page {page + 1} of {totalPages}</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page + 1 >= totalPages}
                onClick={() => onPageChange(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'mine' && (
        myTeamPosts.length === 0 ? (
          <div className="card"><p className="card-muted">You have not created a team post yet.</p></div>
        ) : (
          <div className="card-grid">{myTeamPosts.map((post) => renderTeamCard(post, true))}</div>
        )
      )}

      {activeTab === 'requests' && (
        myJoinRequests.length === 0 ? (
          <div className="card"><p className="card-muted">You have not requested to join a team yet.</p></div>
        ) : (
          <div className="card-grid">
            {myJoinRequests.map((request) => (
              <article className="card" key={request.id}>
                <div className="community-card-top">
                  <h3 className="card-heading">{request.hackathonName}</h3>
                  <span className={`tag ${request.status === 'ACCEPTED' ? 'badge-success' : 'badge-warning'}`}>
                    {request.status}
                  </span>
                </div>
                <p className="card-muted">Team status: {request.teamStatus}</p>
                {request.joiningMessage && <p className="card-muted">{request.joiningMessage}</p>}
                {request.status === 'PENDING' && request.teamStatus !== 'OPEN' && (
                  <p className="card-muted">The post is no longer accepting request decisions.</p>
                )}
                {targetPostId === request.teamPostId && <span className="tag">Opened from notification</span>}
              </article>
            ))}
          </div>
        )
      )}
    </section>
  );
}
