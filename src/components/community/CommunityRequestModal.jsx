import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { PasswordField } from '../PasswordField';
import {
  COMMUNITY_CATEGORIES,
  validateCommunityRequestForm,
} from '../../utils/communityRequests';

const INITIAL_FORM = {
  communityName: '',
  category: 'Technical',
  description: '',
  purpose: '',
  proposedActivities: '',
  logo: '',
  location: 'Main Campus',
  meetingSchedule: 'Thursdays, 5:30 PM',
  communityEmail: '',
  password: '',
  confirmPassword: '',
};

export function CommunityRequestModal({
  isOpen,
  currentUser,
  existingUsers = [],
  existingRequests = [],
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useFocusTrap(dialogRef, isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return undefined;
    setFormData(INITIAL_FORM);
    setErrors({});
    setSubmitError('');
    setIsSubmitting(false);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || !currentUser) return null;

  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    const validationErrors = validateCommunityRequestForm(formData, {
      requesterEmail: currentUser.email,
      existingUsers,
      existingRequests,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(formData);
      // Clear password fields immediately from component memory before closing
      setFormData((prev) => ({ ...prev, password: '', confirmPassword: '' }));
      onClose();
    } catch (err) {
      if (err?.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      setSubmitError(err?.message || 'Unable to submit community creation request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const errorEntries = Object.entries(errors);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="modal-content um-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="creq-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <div>
            <h3 id="creq-modal-title">Request New Campus Community</h3>
            <p className="card-muted" style={{ margin: '0.2rem 0 0', fontSize: '0.86rem' }}>
              Submit a new community proposal for campus administrator review and approval.
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close community request dialog"
          >
            &times;
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          {/* Auto-populated Requester Information (Read-only from Student Profile) */}
          <div className="um-detail-item" role="region" aria-label="Submitting student profile">
            <span className="um-detail-label">
              Requester Profile (Automatically Attached from Your Vistara Account)
            </span>
            <span className="um-detail-val">
              {currentUser.name}
              {currentUser.usn ? ` · USN: ${currentUser.usn}` : ''}
            </span>
            <span className="um-email-cell">
              {currentUser.email}
              {currentUser.department ? ` · ${currentUser.department}` : ''}
              {currentUser.year || currentUser.graduationYear
                ? ` · ${currentUser.year || currentUser.graduationYear}`
                : ''}
            </span>
          </div>

          {submitError && (
            <div className="error-summary" role="alert">
              <h3>Submission Error</h3>
              <p style={{ margin: 0 }}>{submitError}</p>
            </div>
          )}

          {errorEntries.length > 0 && (
            <div className="error-summary" role="alert">
              <h3>Please fix {errorEntries.length} error(s):</h3>
              <ul>
                {errorEntries.map(([field, msg]) => (
                  <li key={field}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="modal-form-row">
            <div className="form-field">
              <label htmlFor="creq-name" className="form-label">
                Community Name <span className="field-required">*</span>
              </label>
              <input
                id="creq-name"
                type="text"
                className={`form-input ${errors.communityName ? 'input-invalid' : ''}`}
                value={formData.communityName}
                onChange={(e) => handleFieldChange('communityName', e.target.value)}
                placeholder="e.g., Campus Cybersecurity Guild"
                disabled={isSubmitting}
              />
              {errors.communityName && <span className="field-error">{errors.communityName}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="creq-category" className="form-label">
                Category <span className="field-required">*</span>
              </label>
              <select
                id="creq-category"
                className={`form-select ${errors.category ? 'input-invalid' : ''}`}
                value={formData.category}
                onChange={(e) => handleFieldChange('category', e.target.value)}
                disabled={isSubmitting}
              >
                {COMMUNITY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {errors.category && <span className="field-error">{errors.category}</span>}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="creq-description" className="form-label">
              Community Description <span className="field-required">*</span>
            </label>
            <textarea
              id="creq-description"
              rows={2}
              className={`form-textarea ${errors.description ? 'input-invalid' : ''}`}
              value={formData.description}
              onChange={(e) => handleFieldChange('description', e.target.value)}
              placeholder="Summarize what the community is about and who can participate..."
              disabled={isSubmitting}
            />
            {errors.description && <span className="field-error">{errors.description}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="creq-purpose" className="form-label">
              Purpose and Objectives <span className="field-required">*</span>
            </label>
            <textarea
              id="creq-purpose"
              rows={2}
              className={`form-textarea ${errors.purpose ? 'input-invalid' : ''}`}
              value={formData.purpose}
              onChange={(e) => handleFieldChange('purpose', e.target.value)}
              placeholder="Explain the campus mission, learning goals, and student impact..."
              disabled={isSubmitting}
            />
            {errors.purpose && <span className="field-error">{errors.purpose}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="creq-activities" className="form-label">
              Proposed Activities <span className="field-required">*</span>
            </label>
            <textarea
              id="creq-activities"
              rows={2}
              className={`form-textarea ${errors.proposedActivities ? 'input-invalid' : ''}`}
              value={formData.proposedActivities}
              onChange={(e) => handleFieldChange('proposedActivities', e.target.value)}
              placeholder="e.g., Weekly CTF clinics, peer code audits, guest alumni talks..."
              disabled={isSubmitting}
            />
            {errors.proposedActivities && (
              <span className="field-error">{errors.proposedActivities}</span>
            )}
          </div>

          <div className="modal-form-row">
            <div className="form-field">
              <label htmlFor="creq-location" className="form-label">
                Proposed Campus Venue (Optional)
              </label>
              <input
                id="creq-location"
                type="text"
                className="form-input"
                value={formData.location}
                onChange={(e) => handleFieldChange('location', e.target.value)}
                placeholder="e.g., Academic Block B, Lab 2"
                disabled={isSubmitting}
              />
            </div>

            <div className="form-field">
              <label htmlFor="creq-logo" className="form-label">
                Logo / Image URL (Optional)
              </label>
              <input
                id="creq-logo"
                type="url"
                className={`form-input ${errors.logo ? 'input-invalid' : ''}`}
                value={formData.logo}
                onChange={(e) => handleFieldChange('logo', e.target.value)}
                placeholder="https://... or /images/... (auto-monogram if blank)"
                disabled={isSubmitting}
              />
              {errors.logo && <span className="field-error">{errors.logo}</span>}
            </div>
          </div>

          {/* Dedicated Community Credentials */}
          <div className="um-role-toggle-box">
            <div>
              <span className="um-detail-label">Dedicated Community Account Credentials</span>
              <p className="um-user-submeta" style={{ margin: '0.2rem 0 0' }}>
                These credentials belong exclusively to the community account—separate from your
                personal student login. After admin approval, you can manage the community both
                from your student account (as Initial Community Manager) and via these dedicated
                credentials.
              </p>
            </div>

            <div className="form-field">
              <label htmlFor="creq-email" className="form-label">
                Dedicated Community Email <span className="field-required">*</span>
              </label>
              <input
                id="creq-email"
                type="email"
                autoComplete="off"
                className={`form-input ${errors.communityEmail ? 'input-invalid' : ''}`}
                value={formData.communityEmail}
                onChange={(e) => handleFieldChange('communityEmail', e.target.value)}
                placeholder="cyber.guild@vistara.edu.in"
                disabled={isSubmitting}
              />
              {errors.communityEmail && (
                <span className="field-error">{errors.communityEmail}</span>
              )}
            </div>

            <div className="modal-form-row">
              <PasswordField
                id="creq-password"
                name="communityPassword"
                label="Community Password"
                value={formData.password}
                onChange={(e) => handleFieldChange('password', e.target.value)}
                error={errors.password}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
              />
              <PasswordField
                id="creq-confirm-password"
                name="communityConfirmPassword"
                label="Confirm Community Password"
                value={formData.confirmPassword}
                onChange={(e) => handleFieldChange('confirmPassword', e.target.value)}
                error={errors.confirmPassword}
                autoComplete="new-password"
                placeholder="Re-enter community password"
              />
            </div>

            <p className="um-user-submeta" style={{ margin: 0 }}>
              <strong>Security Notice:</strong> Passwords are hashed locally with PBKDF2-SHA256 and
              never stored in plaintext or exposed to administrators. Full server-side BCrypt
              hashing and multi-user authentication require the Spring Boot backend.
            </p>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting Request...' : 'Submit Community Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
