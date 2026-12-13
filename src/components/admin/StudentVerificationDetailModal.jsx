import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { formatLastUpdated } from '../../utils/dateFormat';
import { ACCOUNT_STATUS } from '../../utils/userManagement';
import {
  VERIFICATION_STATUS,
  getStudentYearDisplay,
  normalizeVerificationStatus,
} from '../../utils/studentVerification';

function getInitials(name) {
  return String(name || 'S')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function StudentVerificationDetailModal({
  isOpen,
  student,
  activityLogs = [],
  onClose,
  onVerify,
  onMarkUnverified,
}) {
  const dialogRef = useRef(null);
  const [imgFailed, setImgFailed] = useState(false);

  useFocusTrap(dialogRef, isOpen, onClose);

  useEffect(() => {
    setImgFailed(false);
  }, [student?.id, student?.avatar]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !student) return null;

  const verificationStatus = normalizeVerificationStatus(student);
  const isVerified = verificationStatus === VERIFICATION_STATUS.VERIFIED;
  const isSuspended = student.accountStatus === ACCOUNT_STATUS.SUSPENDED;
  const studentLogs = (activityLogs || [])
    .filter(
      (log) =>
        log.targetId === student.id ||
        String(log.targetId || '')
          .split(',')
          .includes(student.id)
    )
    .slice(0, 5);

  const showAvatarImg = Boolean(student.avatar) && !imgFailed;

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
        aria-labelledby="sv-detail-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <div className="sv-detail-header-profile">
            {showAvatarImg ? (
              <img
                src={student.avatar}
                alt={`${student.name} profile`}
                className="sv-avatar-lg"
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="sv-avatar-monogram-lg" aria-hidden="true">
                {getInitials(student.name)}
              </div>
            )}
            <div>
              <h3 id="sv-detail-modal-title">{student.name}</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.35rem' }}>
                <span className="um-role-badge um-role-student">STUDENT</span>
                <span className={`tag ${isVerified ? 'badge-success' : 'badge-warning'}`}>
                  {isVerified ? 'Verified' : 'Unverified'}
                </span>
                <span className={`tag ${isSuspended ? 'badge-error' : 'badge-success'}`}>
                  {isSuspended ? 'Suspended' : 'Active'}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close student verification details"
          >
            &times;
          </button>
        </div>

        {/* Personal Information */}
        <div>
          <h4 className="sv-section-heading">Personal Information</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">Full Name</span>
              <span className="um-detail-val">{student.name}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Email Address</span>
              <span className="um-detail-val">{student.email || 'Not provided'}</span>
            </div>
            {student.bio && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Profile Information / Bio</span>
                <span className="um-detail-val" style={{ fontWeight: 400 }}>
                  {student.bio}
                </span>
              </div>
            )}
            {Array.isArray(student.skills) && student.skills.length > 0 && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Skills &amp; Technical Profile</span>
                <div className="tag-list" style={{ marginTop: '0.25rem' }}>
                  {student.skills.map((skill) => (
                    <span key={skill} className="tag">
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Academic Information */}
        <div>
          <h4 className="sv-section-heading">Academic Information</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">USN (University Seat Number)</span>
              <span className="um-detail-val sv-usn-code">
                {student.usn || 'Not provided'}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Academic Branch</span>
              <span className="um-detail-val">
                {student.branchCode
                  ? `${student.branchCode} · ${student.department}`
                  : student.department || 'Not specified'}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Graduation / Academic Year</span>
              <span className="um-detail-val">
                {getStudentYearDisplay(student) || 'Not specified'}
                {student.graduationYear &&
                  student.academicYear &&
                  student.academicYear !== student.graduationYear &&
                  ` (${student.academicYear})`}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Membership Type</span>
              <span className="um-detail-val">STUDENT</span>
            </div>
          </div>
        </div>

        {/* Platform Information */}
        <div>
          <h4 className="sv-section-heading">Platform &amp; Verification Information</h4>
          <div className="um-detail-grid">
            <div className="um-detail-item">
              <span className="um-detail-label">Registration Date</span>
              <span className="um-detail-val">{formatLastUpdated(student.joinedAt)}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Account Status</span>
              <span className="um-detail-val">
                {isSuspended
                  ? `Suspended${student.suspendedReason ? ` — ${student.suspendedReason}` : ''}`
                  : 'Active (Open Student Access)'}
              </span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Verification Status</span>
              <span className="um-detail-val">{verificationStatus}</span>
            </div>
            <div className="um-detail-item">
              <span className="um-detail-label">Verified By / Timestamp</span>
              <span className="um-detail-val">
                {isVerified
                  ? [
                      student.verifiedBy?.name || 'Administrator',
                      student.verifiedAt ? formatLastUpdated(student.verifiedAt) : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Not verified yet'}
              </span>
            </div>
            {student.verificationReason && (
              <div className="um-detail-item is-full">
                <span className="um-detail-label">Verification Note / Reason</span>
                <span className="um-detail-val" style={{ fontWeight: 400 }}>
                  {student.verificationReason}
                </span>
              </div>
            )}
            <div className="um-detail-item is-full">
              <span className="um-detail-label">Student Platform Activity</span>
              <span className="um-detail-val">
                {student.lookingForTeam ? 'Seeking Hackathon Teammates' : 'Not seeking teammates'} ·{' '}
                {student.certificatesCount} certificate(s) · {student.experiencesCount} experience(s)
              </span>
            </div>
          </div>
        </div>

        {studentLogs.length > 0 && (
          <div>
            <h4 className="sv-section-heading">Recent Admin Actions On Student (Provisional Log)</h4>
            <div className="um-activity-list">
              {studentLogs.map((log) => (
                <div key={log.id} className="um-activity-item">
                  <div className="um-activity-top">
                    <strong>{log.actionType.replace(/_/g, ' ')}</strong>
                    <span className="um-activity-meta">
                      {new Date(log.timestamp).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span>{log.details}</span>
                  {log.reason && <span className="um-activity-meta">Note: {log.reason}</span>}
                  <span className="um-activity-meta">
                    By: {log.adminName} ({log.adminEmail})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="modal-actions">
          {isVerified ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onMarkUnverified(student)}
            >
              Mark Unverified
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onVerify(student)}
            >
              Verify Student
            </button>
          )}
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
