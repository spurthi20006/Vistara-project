import { useRef, useEffect } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { formatLastUpdated } from '../../utils/dateFormat';
import { ACCOUNT_STATUS } from '../../utils/userManagement';
import { AlumniVerificationBadge } from '../AlumniVerificationBadge';

export function UserDetailModal({
  isOpen,
  user,
  activityLogs = [],
  onClose,
  onEdit,
  onSuspendOrReactivate,
  onDelete,
  disableDangerActions = false,
  dangerDisabledReason = '',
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

  if (!isOpen || !user) return null;

  const isSuspended = user.accountStatus === ACCOUNT_STATUS.SUSPENDED;
  const userLogs = (activityLogs || []).filter((log) => log.targetId === user.id).slice(0, 5);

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
        aria-labelledby="um-detail-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <div>
            <h3 id="um-detail-modal-title">{user.name}</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.35rem' }}>
              <span className={`um-role-badge um-role-${user.role}`}>{user.roleDisplay}</span>
              <span className={`tag ${isSuspended ? 'badge-error' : 'badge-success'}`}>
                {isSuspended ? 'Suspended' : 'Active'}
              </span>
              {user.role === 'student' && (
                <span
                  className={`tag ${
                    user.verificationStatus === 'VERIFIED' ? 'badge-success' : 'badge-warning'
                  }`}
                >
                  {user.verificationStatus === 'VERIFIED' ? 'Verified Student' : 'Unverified Student'}
                </span>
              )}
              {user.role === 'alumni' && (
                <AlumniVerificationBadge record={user} showNonApproved />
              )}
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close user details dialog"
          >
            &times;
          </button>
        </div>

        {isSuspended && (
          <div className="error-summary" role="status">
            <h3>Account Suspended</h3>
            <p style={{ margin: 0 }}>
              <strong>Reason:</strong> {user.suspendedReason || 'No reason recorded.'}
              {user.suspendedAt && (
                <>
                  {' '}
                  · <strong>Since:</strong> {formatLastUpdated(user.suspendedAt)}
                </>
              )}
            </p>
          </div>
        )}

        <div className="um-detail-grid">
          <div className="um-detail-item">
            <span className="um-detail-label">Account ID</span>
            <span className="um-detail-val">{user.id}</span>
          </div>

          <div className="um-detail-item">
            <span className="um-detail-label">Registered Email</span>
            <span className="um-detail-val">{user.email || 'Not provided'}</span>
          </div>

          <div className="um-detail-item">
            <span className="um-detail-label">
              {user.role === 'admin' ? 'Administrative Unit' : 'Academic Branch'}
            </span>
            <span className="um-detail-val">
              {user.role === 'admin'
                ? user.adminDepartment || 'Campus Administration'
                : user.department || 'Not applicable'}
            </span>
          </div>

          <div className="um-detail-item">
            <span className="um-detail-label">
              {user.role === 'student'
                ? 'Academic Cohort / Grad Year'
                : user.role === 'alumni'
                ? 'Graduation Year'
                : 'Graduation Year'}
            </span>
            <span className="um-detail-val">
              {user.role === 'student'
                ? [user.academicYear, user.graduationYear].filter(Boolean).join(' · ') || 'Not specified'
                : user.role === 'alumni'
                ? user.graduationYear || 'Not specified'
                : 'Not applicable'}
            </span>
          </div>

          <div className="um-detail-item">
            <span className="um-detail-label">Joined Date</span>
            <span className="um-detail-val">{formatLastUpdated(user.joinedAt)}</span>
          </div>

          <div className="um-detail-item">
            <span className="um-detail-label">Last Updated</span>
            <span className="um-detail-val">{formatLastUpdated(user.updatedAt)}</span>
          </div>

          {user.role === 'student' && (
            <>
              <div className="um-detail-item">
                <span className="um-detail-label">USN</span>
                <span className="um-detail-val">{user.usn || 'Not provided'}</span>
              </div>
              <div className="um-detail-item">
                <span className="um-detail-label">Student Verification</span>
                <span className="um-detail-val">
                  {user.verificationStatus === 'VERIFIED'
                    ? `Verified${user.verifiedAt ? ` on ${formatLastUpdated(user.verifiedAt)}` : ''}${
                        user.verifiedBy?.name ? ` by ${user.verifiedBy.name}` : ''
                      }`
                    : 'Unverified'}
                </span>
              </div>
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Team Matching & Credentials</span>
                <span className="um-detail-val">
                  {user.lookingForTeam ? 'Seeking Hackathon Teammates' : 'Not seeking teammates'} ·{' '}
                  {user.certificatesCount} cert(s), {user.experiencesCount} experience(s)
                </span>
              </div>
            </>
          )}

          {user.role === 'alumni' && (
            <>
              <div className="um-detail-item">
                <span className="um-detail-label">Current Position</span>
                <span className="um-detail-val">
                  {[user.jobRole, user.company].filter(Boolean).join(' at ') || 'Not specified'}
                </span>
              </div>
              <div className="um-detail-item">
                <span className="um-detail-label">Location</span>
                <span className="um-detail-val">{user.location || 'Not specified'}</span>
              </div>
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Alumni Verification Status</span>
                <span className="um-detail-val">
                  {user.verificationStatus || 'PENDING'}
                  {user.verifiedAt ? ` · Reviewed ${formatLastUpdated(user.verifiedAt)}` : ''}
                  {user.verifiedBy?.name ? ` by ${user.verifiedBy.name}` : ''}
                  {user.verificationReason ? ` (${user.verificationReason})` : ''}
                </span>
              </div>
            </>
          )}

          {user.role === 'community' && (
            <>
              <div className="um-detail-item">
                <span className="um-detail-label">Category & Lead</span>
                <span className="um-detail-val">
                  {[user.category, user.lead ? `Lead: ${user.lead}` : ''].filter(Boolean).join(' · ') ||
                    'Not specified'}
                </span>
              </div>
              <div className="um-detail-item">
                <span className="um-detail-label">Location & Members</span>
                <span className="um-detail-val">
                  {user.location || 'Campus'}
                  {typeof user.membersCount === 'number' ? ` · ${user.membersCount} members` : ''}
                </span>
              </div>
              {user.meetingSchedule && (
                <div className="um-detail-item is-full">
                  <span className="um-detail-label">Meeting Schedule</span>
                  <span className="um-detail-val">{user.meetingSchedule}</span>
                </div>
              )}
            </>
          )}

          {user.bio && (
            <div className="um-detail-item is-full">
              <span className="um-detail-label">
                {user.role === 'community' ? 'Community Description' : 'Bio'}
              </span>
              <span className="um-detail-val" style={{ fontWeight: 400 }}>
                {user.bio}
              </span>
            </div>
          )}

          {(user.skills.length > 0 || user.tags.length > 0 || user.mentorshipTopics.length > 0) && (
            <div className="um-detail-item is-full">
              <span className="um-detail-label">
                {user.role === 'alumni'
                  ? 'Skills & Mentorship Topics'
                  : user.role === 'community'
                  ? 'Community Tags'
                  : 'Skills'}
              </span>
              <div className="tag-list" style={{ marginTop: '0.25rem' }}>
                {Array.from(
                  new Set([...user.skills, ...user.mentorshipTopics, ...user.tags])
                ).map((item) => (
                  <span key={item} className="tag">
                    {item}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {userLogs.length > 0 && (
          <div>
            <span className="um-detail-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
              Recent Admin Actions On This Account (Provisional Log)
            </span>
            <div className="um-activity-list">
              {userLogs.map((log) => (
                <div key={log.id} className="um-activity-item">
                  <div className="um-activity-top">
                    <strong>{log.actionType.replace(/_/g, ' ')}</strong>
                    <span className="um-activity-meta">
                      {new Date(log.timestamp).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span>{log.details}</span>
                  {log.reason && (
                    <span className="um-activity-meta">Reason: {log.reason}</span>
                  )}
                  <span className="um-activity-meta">
                    By: {log.adminName} ({log.adminEmail})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onEdit(user)}>
            Edit Account
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isSuspended ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => onSuspendOrReactivate(user)}
            disabled={!isSuspended && disableDangerActions}
            title={!isSuspended && disableDangerActions ? dangerDisabledReason : undefined}
          >
            {isSuspended ? 'Reactivate Account' : 'Suspend Account'}
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => onDelete(user)}
            disabled={disableDangerActions}
            title={disableDangerActions ? dangerDisabledReason : undefined}
          >
            Delete Account
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
