import { useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { formatLastUpdated } from '../../utils/dateFormat';
import { COMMUNITY_REQUEST_STATUS } from '../../utils/communityRequests';

export function CommunityRequestDetailModal({
  isOpen,
  request,
  currentUser,
  onClose,
  onApprove,
  onReject,
}) {
  const dialogRef = useRef(null);

  useFocusTrap(dialogRef, isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !request) return null;

  const isPending = request.status === COMMUNITY_REQUEST_STATUS.PENDING;
  const isApproved = request.status === COMMUNITY_REQUEST_STATUS.APPROVED;
  const isRejected = request.status === COMMUNITY_REQUEST_STATUS.REJECTED;
  const isSelfRequester =
    currentUser?.id === request.requesterUserId ||
    (currentUser?.email &&
      request.requesterEmail &&
      currentUser.email.toLowerCase() === request.requesterEmail.toLowerCase());

  const hasImageLogo =
    Boolean(request.logo) && /^(\/|https?:)/i.test(request.logo);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="modal-content um-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="creq-detail-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <div className="sv-detail-header-profile">
            {hasImageLogo ? (
              <img
                src={request.logo}
                alt={`${request.communityName} logo`}
                className="sv-avatar-lg"
                style={{ borderRadius: 'var(--radius-md)' }}
              />
            ) : (
              <div
                className="sv-avatar-monogram-lg"
                style={{ borderRadius: 'var(--radius-md)' }}
                aria-hidden="true"
              >
                {request.communityName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h3 id="creq-detail-modal-title">{request.communityName}</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.35rem' }}>
                <span className="tag">{request.category}</span>
                <span
                  className={`tag ${
                    isApproved
                      ? 'badge-success'
                      : isRejected
                      ? 'badge-error'
                      : 'badge-warning'
                  }`}
                >
                  {request.status}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close community request details"
          >
            &times;
          </button>
        </div>

        {/* Community Proposal Information */}
        <div>
          <h4 className="sv-section-heading">Community Proposal Details</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">Community Name</span>
              <span className="um-detail-val">{request.communityName}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Category</span>
              <span className="um-detail-val">{request.category}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Dedicated Community Email</span>
              <span className="um-detail-val">{request.communityEmail}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Campus Location &amp; Schedule</span>
              <span className="um-detail-val">
                {[request.location, request.meetingSchedule].filter(Boolean).join(' · ')}
              </span>
            </div>
            <div className="um-detail-item is-full">
              <span className="um-detail-label">Description</span>
              <span className="um-detail-val" style={{ fontWeight: 400 }}>
                {request.description}
              </span>
            </div>
            <div className="um-detail-item is-full">
              <span className="um-detail-label">Purpose &amp; Objectives</span>
              <span className="um-detail-val" style={{ fontWeight: 400 }}>
                {request.purpose}
              </span>
            </div>
            <div className="um-detail-item is-full">
              <span className="um-detail-label">Proposed Activities</span>
              <span className="um-detail-val" style={{ fontWeight: 400 }}>
                {request.proposedActivities}
              </span>
            </div>
          </div>
        </div>

        {/* Requester Profile Information (from saved Student Profile) */}
        <div>
          <h4 className="sv-section-heading">Submitting Student Profile</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">Student Name &amp; ID</span>
              <span className="um-detail-val">
                {request.requesterName} ({request.requesterUserId})
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Personal Student Email</span>
              <span className="um-detail-val">{request.requesterEmail || 'Not provided'}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">USN</span>
              <span className="um-detail-val sv-usn-code">
                {request.requesterUsn || 'Not provided'}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Branch &amp; Academic Year</span>
              <span className="um-detail-val">
                {[request.requesterDepartment, request.requesterYear]
                  .filter(Boolean)
                  .join(' · ') || 'Not specified'}
              </span>
            </div>
          </div>
        </div>

        {/* Review Status */}
        <div>
          <h4 className="sv-section-heading">Submission &amp; Review Record</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">Submission Date</span>
              <span className="um-detail-val">{formatLastUpdated(request.submittedAt)}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Request Status</span>
              <span className="um-detail-val">{request.status}</span>
            </div>
            {request.reviewedAt && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Admin Decision</span>
                <span className="um-detail-val">
                  {request.status} on {formatLastUpdated(request.reviewedAt)}
                  {request.reviewedBy?.name ? ` by ${request.reviewedBy.name}` : ''}
                  {request.approvedCommunityId
                    ? ` · Community ID: ${request.approvedCommunityId}`
                    : ''}
                </span>
              </div>
            )}
            {isRejected && request.rejectionReason && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Rejection Reason</span>
                <span className="um-detail-val" style={{ fontWeight: 400 }}>
                  {request.rejectionReason}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="um-notice-box" role="note">
          <strong>Credential Privacy:</strong> The submitted password is handled by the backend to
          provision a separate Supabase Auth identity. It is not stored in Vistara PostgreSQL or
          returned in request details.
        </div>

        <div className="modal-actions">
          {isPending && !isSelfRequester && (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onApprove(request)}
              >
                Approve Request
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => onReject(request)}
              >
                Reject Request
              </button>
            </>
          )}
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
