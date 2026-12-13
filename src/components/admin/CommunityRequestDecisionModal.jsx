import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

export function CommunityRequestDecisionModal({
  isOpen,
  actionType, // 'approve' | 'reject'
  request,
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [error, setError] = useState('');

  useFocusTrap(dialogRef, isOpen, onCancel);

  useEffect(() => {
    if (!isOpen) return undefined;
    setRejectionReason('');
    setError('');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, actionType, request?.id]);

  if (!isOpen || !request) return null;

  const isApprove = actionType === 'approve';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isApprove) {
      const trimmed = rejectionReason.trim();
      if (trimmed.length < 5) {
        setError('Please enter a clear rejection reason (at least 5 characters).');
        return;
      }
      onConfirm(trimmed);
      return;
    }
    onConfirm('');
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
        aria-labelledby="creq-decision-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h3 id="creq-decision-modal-title">
            {isApprove ? 'Approve Community Request' : 'Reject Community Request'}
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
            <span className="um-detail-label">Community Proposal</span>
            <span className="um-detail-val">{request.communityName}</span>
            <span className="um-email-cell">
              {request.category} · Requested by {request.requesterName}
              {request.requesterUsn ? ` (${request.requesterUsn})` : ''} · {request.communityEmail}
            </span>
          </div>

          {isApprove ? (
            <div className="um-notice-box" role="note">
              Approving this request will:
              <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.25rem' }}>
                <li>
                  Change request status to <strong>APPROVED</strong> and publish{' '}
                  <strong>{request.communityName}</strong> in the student Communities directory.
                </li>
                <li>
                  Assign <strong>{request.requesterName}</strong> (user ID:{' '}
                  <code>{request.requesterUserId}</code>) as the{' '}
                  <strong>Initial Community Manager</strong> without modifying their personal
                  student account.
                </li>
                <li>
                  Activate the separate dedicated community account (<code>{request.communityEmail}</code>
                  ) and notify the requesting student.
                </li>
              </ul>
            </div>
          ) : (
            <>
              <p className="confirm-modal-message">
                Rejecting this request preserves the historical application as{' '}
                <strong>REJECTED</strong>, does not create or activate the community account, and
                notifies <strong>{request.requesterName}</strong> with your rejection reason.
              </p>

              <div className="form-field">
                <label htmlFor="creq-reject-reason" className="form-label">
                  Rejection Reason <span className="field-required">*</span>
                </label>
                <textarea
                  id="creq-reject-reason"
                  rows={3}
                  className={`form-textarea ${error ? 'input-invalid' : ''}`}
                  value={rejectionReason}
                  onChange={(e) => {
                    setRejectionReason(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Provide a constructive explanation for why this community request cannot be approved..."
                />
                {error && <span className="field-error">{error}</span>}
              </div>
            </>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={onCancel}>
              Cancel
            </button>
            <button
              type="submit"
              className={`btn ${isApprove ? 'btn-primary' : 'btn-danger'}`}
            >
              {isApprove ? 'Approve & Activate Community' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
