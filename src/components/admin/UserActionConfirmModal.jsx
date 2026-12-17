import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

export function UserActionConfirmModal({
  isOpen,
  actionType, // 'suspend' | 'reactivate' | 'delete'
  user,
  guardReason = '',
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useFocusTrap(dialogRef, isOpen, onCancel);

  useEffect(() => {
    if (!isOpen) return undefined;
    setReason('');
    setError('');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, actionType, user?.id]);

  if (!isOpen || !user) return null;

  const isSuspend = actionType === 'suspend';
  const isReactivate = actionType === 'reactivate';
  const isDelete = actionType === 'delete';
  const blocked = Boolean(guardReason);

  const handleConfirmSubmit = (e) => {
    e.preventDefault();
    if (blocked) return;
    const trimmed = reason.trim();
    if (isSuspend && trimmed.length < 5) {
      setError('Enter a suspension reason (at least 5 characters).');
      return;
    }
    if (isDelete && trimmed.length < 5) {
      setError('Enter a deletion reason (at least 5 characters).');
      return;
    }
    onConfirm(trimmed);
  };

  const title = isSuspend
    ? 'Suspend User Account'
    : isReactivate
    ? 'Reactivate User Account'
    : 'Deactivate / Soft-Delete User Account';

  const confirmLabel = isSuspend
    ? 'Suspend Account'
    : isReactivate
    ? 'Reactivate Account'
    : 'Deactivate Account';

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
        aria-labelledby="um-action-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h3 id="um-action-modal-title">{title}</h3>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
          >
            &times;
          </button>
        </div>

        <form className="modal-form" onSubmit={handleConfirmSubmit} noValidate>
          <div className="um-detail-item">
            <span className="um-detail-label">Target Account</span>
            <span className="um-detail-val">
              {user.name} · <strong>{user.roleDisplay}</strong>
            </span>
            <span className="um-email-cell">
              {user.email || 'No email set'} ({user.id})
            </span>
          </div>

          {blocked ? (
            <div className="error-summary" role="alert">
              <h3>Action Blocked by Safety Rule</h3>
              <p style={{ margin: 0 }}>{guardReason}</p>
            </div>
          ) : (
            <>
              {isSuspend && (
                <p className="confirm-modal-message">
                  Suspending this account immediately excludes it from active campus directories and
                  frontend authentication, while preserving historical profiles, projects, messages,
                  and community records.
                </p>
              )}

              {isReactivate && (
                <p className="confirm-modal-message">
                  Reactivating this account restores its <strong>ACTIVE</strong> status across
                  campus directories and login flows.
                </p>
              )}

              {isDelete && (
                <div className="um-notice-box is-warning" role="note">
                  <strong>Soft Deletion / Account Deactivation:</strong> This deactivates{' '}
                  <strong>{user.name}</strong> and removes the account from active listings without
                  deleting historical projects, posts, direct messages, or community records.
                </div>
              )}

              <div className="form-field">
                <label htmlFor="um-action-reason" className="form-label">
                  {isSuspend ? (
                    <>
                      Suspension Reason <span className="field-required">*</span>
                    </>
                  ) : isReactivate ? (
                    'Reactivation Note (Optional)'
                  ) : (
                    <>
                      Deletion Reason <span className="field-required">*</span>
                    </>
                  )}
                </label>
                <textarea
                  id="um-action-reason"
                  rows={3}
                  className={`form-textarea ${error ? 'input-invalid' : ''}`}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={
                    isSuspend
                      ? 'Provide the policy or administrative reason for suspending this account...'
                      : isDelete
                      ? 'Provide the administrative reason for deactivating this account...'
                      : 'Optional note recorded in administrative activity history...'
                  }
                />
                {error && <span className="field-error">{error}</span>}
              </div>
            </>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={onCancel}>
              {blocked ? 'Close' : 'Cancel'}
            </button>
            {!blocked && (
              <button
                type="submit"
                className={`btn ${isReactivate ? 'btn-primary' : 'btn-danger'}`}
              >
                {confirmLabel}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
