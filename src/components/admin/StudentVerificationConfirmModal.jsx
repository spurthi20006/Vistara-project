import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

export function StudentVerificationConfirmModal({
  isOpen,
  actionType, // 'verify' | 'unverify'
  students = [], // array of 1 student (single) or N students (bulk)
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
  }, [isOpen, actionType, students.length]);

  if (!isOpen || students.length === 0) return null;

  const isBulk = students.length > 1;
  const isVerify = actionType === 'verify';

  const title = isBulk
    ? isVerify
      ? `Bulk Verify ${students.length} Students`
      : `Mark ${students.length} Students Unverified`
    : isVerify
    ? 'Verify Student Account'
    : 'Mark Student as Unverified';

  const confirmLabel = isBulk
    ? isVerify
      ? `Verify ${students.length} Students`
      : `Mark ${students.length} Unverified`
    : isVerify
    ? 'Verify Student'
    : 'Mark Unverified';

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
        aria-labelledby="sv-confirm-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h3 id="sv-confirm-modal-title">{title}</h3>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            aria-label="Close verification dialog"
          >
            &times;
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          <div className="um-detail-item">
            <span className="um-detail-label">
              {isBulk ? `Selected Students (${students.length})` : 'Target Student'}
            </span>
            {isBulk ? (
              <span className="um-detail-val" style={{ fontSize: '0.88rem' }}>
                {students
                  .slice(0, 5)
                  .map((s) => `${s.name}${s.usn ? ` (${s.usn})` : ''}`)
                  .join(', ')}
                {students.length > 5 && ` +${students.length - 5} more`}
              </span>
            ) : (
              <>
                <span className="um-detail-val">{students[0].name}</span>
                <span className="um-email-cell">
                  {students[0].email || 'No email'}
                  {students[0].usn ? ` · USN: ${students[0].usn}` : ''}
                </span>
              </>
            )}
          </div>

          <p className="confirm-modal-message">
            {isVerify ? (
              <>
                Marking {isBulk ? `these ${students.length} student accounts` : 'this student'} as{' '}
                <strong>VERIFIED</strong> records the verification timestamp and administrator
                identity.
              </>
            ) : (
              <>
                Marking {isBulk ? `these ${students.length} student accounts` : 'this student'} as{' '}
                <strong>UNVERIFIED</strong> preserves all student profile data and does not suspend
                or block access to Vistara.
              </>
            )}
          </p>

          <div className="form-field">
            <label htmlFor="sv-confirm-reason" className="form-label">
              {isVerify ? 'Verification Note (Optional)' : 'Reason (Optional)'}
            </label>
            <textarea
              id="sv-confirm-reason"
              rows={3}
              className="form-textarea"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isVerify
                  ? 'Optional administrative note (e.g., USN matched registrar list)...'
                  : 'Optional reason for marking account unverified...'
              }
            />
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={onCancel}>
              Cancel
            </button>
            <button
              type="submit"
              className={`btn ${isVerify ? 'btn-primary' : 'btn-secondary'}`}
            >
              {confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
