import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

export function AlumniVerificationConfirmModal({
  isOpen,
  actionType, // 'approve' | 'reject'
  alumnus,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const [reason, setReason] = useState('');

  useFocusTrap(dialogRef, isOpen, onCancel);

  useEffect(() => {
    if (!isOpen) return undefined;
    setReason('');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, actionType, alumnus?.id]);

  if (!isOpen || !alumnus) return null;

  const isApprove = actionType === 'approve';

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm(reason.trim());
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="modal-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="av-confirm-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h3 id="av-confirm-modal-title">
            {isApprove ? 'Approve Alumni Verification' : 'Reject Alumni Verification'}
          </h3>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
          >
            &times;
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          <div className="um-detail-item">
            <span className="um-detail-label">Alumni Applicant</span>
            <span className="um-detail-val">{alumnus.name}</span>
            <span className="um-email-cell">
              {[
                alumnus.jobRole && alumnus.company
                  ? `${alumnus.jobRole} at ${alumnus.company}`
                  : alumnus.jobRole || alumnus.company,
                alumnus.graduationYear ? `Class of ${alumnus.graduationYear}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>

          <p className="confirm-modal-message">
            {isApprove ? (
              <>
                Approving this application sets verification status to{' '}
                <strong>APPROVED</strong> and displays the <strong>Verified Alumni</strong> badge
                on their Vistara profile.
              </>
            ) : (
              <>
                Rejecting this application updates verification status to{' '}
                <strong>REJECTED</strong> and removes verified alumni status without deleting the
                underlying account.
              </>
            )}
          </p>

          <div className="form-field">
            <label htmlFor="av-confirm-reason" className="form-label">
              {isApprove ? 'Approval Note (Optional)' : 'Rejection Reason (Optional)'}
            </label>
            <textarea
              id="av-confirm-reason"
              rows={3}
              className="form-textarea"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isApprove
                  ? 'Optional verification note (e.g., Batch records and LinkedIn verified)...'
                  : 'Optional explanation shown on review status (e.g., Unable to confirm graduation batch)...'
              }
            />
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={onCancel}>
              Cancel
            </button>
            <button
              type="submit"
              className={`btn ${isApprove ? 'btn-primary' : 'btn-danger'}`}
            >
              {isApprove ? 'Confirm Approval' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
