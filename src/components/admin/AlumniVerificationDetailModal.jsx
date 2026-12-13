import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { formatLastUpdated } from '../../utils/dateFormat';
import {
  ALUMNI_VERIFICATION_STATUS,
  normalizeAlumniVerificationStatus,
} from '../../utils/alumniVerification';
import { AlumniVerificationBadge } from '../AlumniVerificationBadge';

function getInitials(name) {
  return String(name || 'A')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function AlumniVerificationDetailModal({
  isOpen,
  alumnus,
  activityLogs = [],
  onClose,
  onApprove,
  onReject,
}) {
  const dialogRef = useRef(null);
  const [imgFailed, setImgFailed] = useState(false);

  useFocusTrap(dialogRef, isOpen, onClose);

  useEffect(() => {
    setImgFailed(false);
  }, [alumnus?.id, alumnus?.avatar]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !alumnus) return null;

  const status = normalizeAlumniVerificationStatus(alumnus);
  const isApproved = status === ALUMNI_VERIFICATION_STATUS.APPROVED;
  const isRejected = status === ALUMNI_VERIFICATION_STATUS.REJECTED;
  const showAvatarImg = Boolean(alumnus.avatar) && !imgFailed;
  const alumniLogs = (activityLogs || []).filter((log) => log.targetId === alumnus.id).slice(0, 5);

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
        aria-labelledby="av-detail-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <div className="sv-detail-header-profile">
            {showAvatarImg ? (
              <img
                src={alumnus.avatar}
                alt={`${alumnus.name} portrait`}
                className="sv-avatar-lg"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="sv-avatar-monogram-lg" aria-hidden="true">
                {getInitials(alumnus.name)}
              </div>
            )}
            <div>
              <h3 id="av-detail-modal-title">{alumnus.name}</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.35rem' }}>
                <span className="um-role-badge um-role-alumni">ALUMNI</span>
                <AlumniVerificationBadge record={alumnus} showNonApproved />
              </div>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close alumni application details"
          >
            &times;
          </button>
        </div>

        {/* Career & Academic Overview */}
        <div>
          <h4 className="sv-section-heading">Alumni Identity &amp; Career</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">Current Company</span>
              <span className="um-detail-val">{alumnus.company || 'Not provided'}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Job Designation</span>
              <span className="um-detail-val">{alumnus.jobRole || 'Not provided'}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Department / Branch</span>
              <span className="um-detail-val">
                {alumnus.branchCode
                  ? `${alumnus.branchCode} · ${alumnus.department}`
                  : alumnus.department || 'Not specified'}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Graduation Year</span>
              <span className="um-detail-val">
                {alumnus.graduationYear ? `Class of ${alumnus.graduationYear}` : 'Not specified'}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Registered Email</span>
              <span className="um-detail-val">{alumnus.email || 'Not provided'}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Location</span>
              <span className="um-detail-val">{alumnus.location || 'Not provided'}</span>
            </div>
          </div>
        </div>

        {/* Submitted Verification Information */}
        <div>
          <h4 className="sv-section-heading">Submitted Verification Information</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">University Seat Number (USN)</span>
              <span className="um-detail-val sv-usn-code">{alumnus.usn || 'Not provided'}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Application Submitted Date</span>
              <span className="um-detail-val">
                {formatLastUpdated(alumnus.submittedAt || alumnus.joinedAt)}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Current Verification Status</span>
              <span className="um-detail-val">{status}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Administrator Review</span>
              <span className="um-detail-val">
                {alumnus.verifiedBy?.name
                  ? `${alumnus.verifiedBy.name}${
                      alumnus.verifiedAt ? ` on ${formatLastUpdated(alumnus.verifiedAt)}` : ''
                    }`
                  : 'Awaiting review'}
              </span>
            </div>
            {alumnus.verificationNote && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Submitted Verification Reference</span>
                <span className="um-detail-val" style={{ fontWeight: 400 }}>
                  {alumnus.verificationNote}
                </span>
              </div>
            )}
            {alumnus.verificationReason && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">
                  {isRejected ? 'Rejection Reason' : 'Administrator Decision Note'}
                </span>
                <span className="um-detail-val" style={{ fontWeight: 400 }}>
                  {alumnus.verificationReason}
                </span>
              </div>
            )}
            {(alumnus.linkedinUrl || alumnus.githubUrl || alumnus.portfolioUrl) && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">External Verification Links</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginTop: '0.25rem' }}>
                  {alumnus.linkedinUrl && (
                    <a href={alumnus.linkedinUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                      LinkedIn
                    </a>
                  )}
                  {alumnus.githubUrl && (
                    <a href={alumnus.githubUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                      GitHub
                    </a>
                  )}
                  {alumnus.portfolioUrl && (
                    <a href={alumnus.portfolioUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                      Portfolio
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {alumnus.bio && (
          <div className="um-detail-item">
            <span className="um-detail-label">Profile Bio</span>
            <span className="um-detail-val" style={{ fontWeight: 400 }}>
              {alumnus.bio}
            </span>
          </div>
        )}

        {alumniLogs.length > 0 && (
          <div>
            <h4 className="sv-section-heading">Recent Admin Review History (Provisional Log)</h4>
            <div className="um-activity-list">
              {alumniLogs.map((log) => (
                <div key={log.id} className="um-activity-item">
                  <div className="um-activity-top">
                    <strong>{log.actionType.replace(/_/g, ' ')}</strong>
                    <span className="um-activity-meta">
                      {new Date(log.timestamp).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span>{log.details}</span>
                  {log.reason && <span className="um-activity-meta">Reason: {log.reason}</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={isApproved}
            onClick={() => onApprove(alumnus)}
          >
            {isApproved ? 'Approved ✓' : 'Approve Application'}
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={isRejected}
            onClick={() => onReject(alumnus)}
          >
            {isRejected ? 'Rejected' : 'Reject Application'}
          </button>
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
