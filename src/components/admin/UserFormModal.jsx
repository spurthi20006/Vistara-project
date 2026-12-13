import { useState, useEffect, useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { PasswordField } from '../PasswordField';
import { CAMPUS_BRANCHES, TOTAL_CAMPUS_BRANCHES } from '../../data/mockData';
import {
  ACCOUNT_ROLES,
  ROLE_META,
  checkAdminAccountGuard,
  validateUserForm,
} from '../../utils/userManagement';

const STUDENT_YEAR_OPTIONS = [
  '1st Year B.E',
  '2nd Year B.E',
  '3rd Year B.E',
  '4th Year B.E',
  'M.Tech',
  'Ph.D.',
];

function buildInitialForm(mode, user) {
  if (mode === 'edit' && user) {
    return {
      role: user.role || '',
      name: user.name || '',
      email: user.email || '',
      department:
        user.department ||
        (user.role === 'community' ? '' : 'Computer Science & Engineering'),
      year: user.academicYear || '1st Year B.E',
      graduationYear: user.graduationYear || (user.role === 'alumni' ? '2022' : ''),
      usn: user.usn || '',
      jobRole: user.jobRole || '',
      company: user.company || '',
      location: user.location || '',
      category: user.category || '',
      lead: user.lead || '',
      meetingSchedule: user.meetingSchedule || '',
      adminDepartment: user.adminDepartment || 'Campus Administration',
      bio: user.bio || '',
      password: '',
      confirmPassword: '',
      roleChangeReason: '',
    };
  }
  return {
    role: '',
    name: '',
    email: '',
    department: 'Computer Science & Engineering',
    year: '1st Year B.E',
    graduationYear: '2027',
    usn: '',
    jobRole: '',
    company: '',
    location: 'Bengaluru, Karnataka',
    category: 'Engineering',
    lead: '',
    meetingSchedule: 'Thursdays, 5:00 PM',
    adminDepartment: 'Campus Administration',
    bio: '',
    password: '',
    confirmPassword: '',
    roleChangeReason: '',
  };
}

export function UserFormModal({
  isOpen,
  mode = 'create',
  targetUser = null,
  currentUser,
  existingUsers = [],
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const [formData, setFormData] = useState(() => buildInitialForm(mode, targetUser));
  const [allowRoleChange, setAllowRoleChange] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useFocusTrap(dialogRef, isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return undefined;
    setFormData(buildInitialForm(mode, targetUser));
    setAllowRoleChange(false);
    setErrors({});
    setSubmitError('');
    setIsSubmitting(false);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, mode, targetUser]);

  if (!isOpen) return null;

  const isEdit = mode === 'edit';
  const originalRole = targetUser?.role || '';
  const selectedRole = formData.role;
  const isRoleChanging = Boolean(isEdit && allowRoleChange && selectedRole !== originalRole);
  const requireAdminPassword =
    (mode === 'create' && selectedRole === 'admin') ||
    (isRoleChanging && selectedRole === 'admin');

  const roleChangeGuard = isEdit && targetUser
    ? checkAdminAccountGuard({
        targetUser,
        currentUser,
        allUsers: existingUsers,
        actionLabel: 'change the role of',
      })
    : { allowed: true, reason: '' };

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

  const handleRoleSelectChange = (nextRole) => {
    setFormData((prev) => {
      const patch = { role: nextRole };
      if (nextRole === 'community' && prev.department === 'Computer Science & Engineering' && mode === 'create') {
        patch.department = '';
      } else if ((nextRole === 'student' || nextRole === 'alumni') && !prev.department) {
        patch.department = 'Computer Science & Engineering';
      }
      if (nextRole === 'alumni' && (!prev.graduationYear || Number(prev.graduationYear) > 2025)) {
        patch.graduationYear = '2022';
      }
      if (nextRole === 'student' && (!prev.graduationYear || Number(prev.graduationYear) < 2024)) {
        patch.graduationYear = '2027';
      }
      return { ...prev, ...patch };
    });
    setErrors((prev) => {
      const next = { ...prev };
      delete next.role;
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (isRoleChanging && !roleChangeGuard.allowed) {
      setSubmitError(roleChangeGuard.reason);
      return;
    }

    const validationErrors = validateUserForm(formData, {
      mode,
      existingUsers,
      excludeUserId: isEdit ? targetUser?.id : '',
      requireAdminPassword,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(formData, { isRoleChanging });
      onClose();
    } catch (err) {
      if (err?.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      setSubmitError(err?.message || 'Unable to save user account changes.');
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
        aria-labelledby="um-form-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h3 id="um-form-modal-title">
            {isEdit ? `Edit User: ${targetUser?.name || ''}` : 'Add New User Account'}
          </h3>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close user form dialog"
          >
            &times;
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          {submitError && (
            <div className="error-summary" role="alert">
              <h3>Unable to save account</h3>
              <p style={{ margin: 0 }}>{submitError}</p>
            </div>
          )}

          {errorEntries.length > 0 && (
            <div className="error-summary" role="alert">
              <h3>Please fix {errorEntries.length} validation error(s):</h3>
              <ul>
                {errorEntries.map(([key, msg]) => (
                  <li key={key}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {!isEdit ? (
            <div className="form-field">
              <label htmlFor="um-form-role" className="form-label">
                Account Role <span className="field-required">*</span>
              </label>
              <select
                id="um-form-role"
                className={`form-select ${errors.role ? 'input-invalid' : ''}`}
                value={selectedRole}
                onChange={(e) => handleRoleSelectChange(e.target.value)}
                disabled={isSubmitting}
              >
                <option value="">Select account role...</option>
                {ACCOUNT_ROLES.map((rKey) => (
                  <option key={rKey} value={rKey}>
                    {ROLE_META[rKey].badge} — {ROLE_META[rKey].label} Account
                  </option>
                ))}
              </select>
              {errors.role && <span className="field-error">{errors.role}</span>}
            </div>
          ) : (
            <div className="um-role-toggle-box">
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <div>
                  <span className="um-detail-label" style={{ display: 'block' }}>
                    Current Role
                  </span>
                  <strong>{ROLE_META[originalRole]?.badge || originalRole.toUpperCase()}</strong>
                </div>
                <label className="um-checkbox-label">
                  <input
                    type="checkbox"
                    checked={allowRoleChange}
                    disabled={!roleChangeGuard.allowed || isSubmitting}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAllowRoleChange(checked);
                      if (!checked) {
                        handleRoleSelectChange(originalRole);
                      }
                    }}
                  />
                  <span>Change Account Role (Explicit)</span>
                </label>
              </div>

              {!roleChangeGuard.allowed && (
                <p className="um-user-submeta" style={{ margin: 0 }}>
                  Role change locked: {roleChangeGuard.reason}
                </p>
              )}

              {allowRoleChange && roleChangeGuard.allowed && (
                <div className="modal-form-row">
                  <div className="form-field">
                    <label htmlFor="um-edit-role" className="form-label">
                      New Account Role
                    </label>
                    <select
                      id="um-edit-role"
                      className={`form-select ${errors.role ? 'input-invalid' : ''}`}
                      value={selectedRole}
                      onChange={(e) => handleRoleSelectChange(e.target.value)}
                      disabled={isSubmitting}
                    >
                      {ACCOUNT_ROLES.map((rKey) => (
                        <option key={rKey} value={rKey}>
                          {ROLE_META[rKey].badge} — {ROLE_META[rKey].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label htmlFor="um-edit-role-reason" className="form-label">
                      Role Change Note
                    </label>
                    <input
                      id="um-edit-role-reason"
                      type="text"
                      className="form-input"
                      value={formData.roleChangeReason}
                      onChange={(e) => handleFieldChange('roleChangeReason', e.target.value)}
                      placeholder="e.g., Graduated to Alumni Mentor"
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {selectedRole && (
            <>
              <div className="modal-form-row">
                <div className="form-field">
                  <label htmlFor="um-form-name" className="form-label">
                    {selectedRole === 'community' ? 'Community / Organization Name' : 'Full Name'}{' '}
                    <span className="field-required">*</span>
                  </label>
                  <input
                    id="um-form-name"
                    type="text"
                    className={`form-input ${errors.name ? 'input-invalid' : ''}`}
                    value={formData.name}
                    onChange={(e) => handleFieldChange('name', e.target.value)}
                    placeholder={
                      selectedRole === 'community'
                        ? 'e.g., Robotics & Embedded Lab'
                        : 'e.g., Anika Deshmukh'
                    }
                    disabled={isSubmitting}
                  />
                  {errors.name && <span className="field-error">{errors.name}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="um-form-email" className="form-label">
                    Email Address{' '}
                    {!(isEdit && selectedRole === 'community' && !targetUser?.email) && (
                      <span className="field-required">*</span>
                    )}
                  </label>
                  <input
                    id="um-form-email"
                    type="email"
                    className={`form-input ${errors.email ? 'input-invalid' : ''}`}
                    value={formData.email}
                    onChange={(e) => handleFieldChange('email', e.target.value)}
                    placeholder="member@vistara.edu.in"
                    disabled={isSubmitting}
                  />
                  {errors.email && <span className="field-error">{errors.email}</span>}
                </div>
              </div>

              {selectedRole === 'student' && (
                <>
                  <div className="modal-form-row">
                    <div className="form-field">
                      <label htmlFor="um-student-branch" className="form-label">
                        Academic Branch ({TOTAL_CAMPUS_BRANCHES} Branches){' '}
                        <span className="field-required">*</span>
                      </label>
                      <select
                        id="um-student-branch"
                        className={`form-select ${errors.department ? 'input-invalid' : ''}`}
                        value={formData.department}
                        onChange={(e) => handleFieldChange('department', e.target.value)}
                        disabled={isSubmitting}
                      >
                        <option value="">Select branch...</option>
                        {CAMPUS_BRANCHES.map((branch) => (
                          <option key={branch.code} value={branch.name}>
                            {branch.label}
                          </option>
                        ))}
                      </select>
                      {errors.department && <span className="field-error">{errors.department}</span>}
                    </div>

                    <div className="form-field">
                      <label htmlFor="um-student-year" className="form-label">
                        Academic Year
                      </label>
                      <select
                        id="um-student-year"
                        className={`form-select ${errors.year ? 'input-invalid' : ''}`}
                        value={formData.year}
                        onChange={(e) => handleFieldChange('year', e.target.value)}
                        disabled={isSubmitting}
                      >
                        {STUDENT_YEAR_OPTIONS.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                      {errors.year && <span className="field-error">{errors.year}</span>}
                    </div>
                  </div>

                  <div className="modal-form-row">
                    <div className="form-field">
                      <label htmlFor="um-student-grad-year" className="form-label">
                        Graduation Year{' '}
                        {mode === 'create' && <span className="field-required">*</span>}
                      </label>
                      <input
                        id="um-student-grad-year"
                        type="text"
                        inputMode="numeric"
                        className={`form-input ${errors.graduationYear ? 'input-invalid' : ''}`}
                        value={formData.graduationYear}
                        onChange={(e) => handleFieldChange('graduationYear', e.target.value)}
                        placeholder="2027"
                        disabled={isSubmitting}
                      />
                      {errors.graduationYear && (
                        <span className="field-error">{errors.graduationYear}</span>
                      )}
                    </div>

                    <div className="form-field">
                      <label htmlFor="um-student-usn" className="form-label">
                        University Seat Number (USN)
                      </label>
                      <input
                        id="um-student-usn"
                        type="text"
                        className="form-input"
                        value={formData.usn}
                        onChange={(e) => handleFieldChange('usn', e.target.value)}
                        placeholder="e.g., 1IP23CS045"
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>
                </>
              )}

              {selectedRole === 'alumni' && (
                <>
                  <div className="modal-form-row">
                    <div className="form-field">
                      <label htmlFor="um-alumni-branch" className="form-label">
                        Academic Branch ({TOTAL_CAMPUS_BRANCHES} Branches){' '}
                        <span className="field-required">*</span>
                      </label>
                      <select
                        id="um-alumni-branch"
                        className={`form-select ${errors.department ? 'input-invalid' : ''}`}
                        value={formData.department}
                        onChange={(e) => handleFieldChange('department', e.target.value)}
                        disabled={isSubmitting}
                      >
                        <option value="">Select branch...</option>
                        {CAMPUS_BRANCHES.map((branch) => (
                          <option key={branch.code} value={branch.name}>
                            {branch.label}
                          </option>
                        ))}
                      </select>
                      {errors.department && <span className="field-error">{errors.department}</span>}
                    </div>

                    <div className="form-field">
                      <label htmlFor="um-alumni-grad-year" className="form-label">
                        Graduation Year <span className="field-required">*</span>
                      </label>
                      <input
                        id="um-alumni-grad-year"
                        type="text"
                        inputMode="numeric"
                        className={`form-input ${errors.graduationYear ? 'input-invalid' : ''}`}
                        value={formData.graduationYear}
                        onChange={(e) => handleFieldChange('graduationYear', e.target.value)}
                        placeholder="2020"
                        disabled={isSubmitting}
                      />
                      {errors.graduationYear && (
                        <span className="field-error">{errors.graduationYear}</span>
                      )}
                    </div>
                  </div>

                  <div className="modal-form-row">
                    <div className="form-field">
                      <label htmlFor="um-alumni-job-role" className="form-label">
                        Current Job Role <span className="field-required">*</span>
                      </label>
                      <input
                        id="um-alumni-job-role"
                        type="text"
                        className={`form-input ${errors.jobRole ? 'input-invalid' : ''}`}
                        value={formData.jobRole}
                        onChange={(e) => handleFieldChange('jobRole', e.target.value)}
                        placeholder="e.g., Senior Backend Engineer"
                        disabled={isSubmitting}
                      />
                      {errors.jobRole && <span className="field-error">{errors.jobRole}</span>}
                    </div>

                    <div className="form-field">
                      <label htmlFor="um-alumni-company" className="form-label">
                        Company / Organization <span className="field-required">*</span>
                      </label>
                      <input
                        id="um-alumni-company"
                        type="text"
                        className={`form-input ${errors.company ? 'input-invalid' : ''}`}
                        value={formData.company}
                        onChange={(e) => handleFieldChange('company', e.target.value)}
                        placeholder="e.g., Razorpay"
                        disabled={isSubmitting}
                      />
                      {errors.company && <span className="field-error">{errors.company}</span>}
                    </div>
                  </div>

                  <div className="form-field">
                    <label htmlFor="um-alumni-location" className="form-label">
                      Location
                    </label>
                    <input
                      id="um-alumni-location"
                      type="text"
                      className="form-input"
                      value={formData.location}
                      onChange={(e) => handleFieldChange('location', e.target.value)}
                      placeholder="e.g., Bengaluru, Karnataka"
                      disabled={isSubmitting}
                    />
                  </div>
                </>
              )}

              {selectedRole === 'community' && (
                <>
                  <div className="modal-form-row">
                    <div className="form-field">
                      <label htmlFor="um-com-category" className="form-label">
                        Category <span className="field-required">*</span>
                      </label>
                      <input
                        id="um-com-category"
                        type="text"
                        className={`form-input ${errors.category ? 'input-invalid' : ''}`}
                        value={formData.category}
                        onChange={(e) => handleFieldChange('category', e.target.value)}
                        placeholder="e.g., Engineering, Research, Design, Hardware"
                        disabled={isSubmitting}
                      />
                      {errors.category && <span className="field-error">{errors.category}</span>}
                    </div>

                    <div className="form-field">
                      <label htmlFor="um-com-lead" className="form-label">
                        Coordinator / Lead Name <span className="field-required">*</span>
                      </label>
                      <input
                        id="um-com-lead"
                        type="text"
                        className={`form-input ${errors.lead ? 'input-invalid' : ''}`}
                        value={formData.lead}
                        onChange={(e) => handleFieldChange('lead', e.target.value)}
                        placeholder="e.g., Kabir Sharma"
                        disabled={isSubmitting}
                      />
                      {errors.lead && <span className="field-error">{errors.lead}</span>}
                    </div>
                  </div>

                  <div className="modal-form-row">
                    <div className="form-field">
                      <label htmlFor="um-com-location" className="form-label">
                        Campus Location / Venue <span className="field-required">*</span>
                      </label>
                      <input
                        id="um-com-location"
                        type="text"
                        className={`form-input ${errors.location ? 'input-invalid' : ''}`}
                        value={formData.location}
                        onChange={(e) => handleFieldChange('location', e.target.value)}
                        placeholder="e.g., Academic Block B, Lab 3"
                        disabled={isSubmitting}
                      />
                      {errors.location && <span className="field-error">{errors.location}</span>}
                    </div>

                    <div className="form-field">
                      <label htmlFor="um-com-branch" className="form-label">
                        Associated Branch (Optional)
                      </label>
                      <select
                        id="um-com-branch"
                        className="form-select"
                        value={formData.department}
                        onChange={(e) => handleFieldChange('department', e.target.value)}
                        disabled={isSubmitting}
                      >
                        <option value="">Cross-Campus / No Specific Branch</option>
                        {CAMPUS_BRANCHES.map((branch) => (
                          <option key={branch.code} value={branch.name}>
                            {branch.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-field">
                    <label htmlFor="um-com-schedule" className="form-label">
                      Meeting Schedule
                    </label>
                    <input
                      id="um-com-schedule"
                      type="text"
                      className="form-input"
                      value={formData.meetingSchedule}
                      onChange={(e) => handleFieldChange('meetingSchedule', e.target.value)}
                      placeholder="e.g., Thursdays, 5:30 PM - Academic Block B, Lab 3"
                      disabled={isSubmitting}
                    />
                  </div>
                </>
              )}

              {selectedRole === 'admin' && (
                <>
                  <div className="form-field">
                    <label htmlFor="um-admin-dept" className="form-label">
                      Administrative Office / Department
                    </label>
                    <input
                      id="um-admin-dept"
                      type="text"
                      className="form-input"
                      value={formData.adminDepartment}
                      onChange={(e) => handleFieldChange('adminDepartment', e.target.value)}
                      placeholder="Campus Administration"
                      disabled={isSubmitting}
                    />
                  </div>

                  {requireAdminPassword && (
                    <div className="modal-form-row">
                      <PasswordField
                        id="um-admin-password"
                        name="password"
                        label="Admin Password (Hashed Locally)"
                        value={formData.password}
                        onChange={(e) => handleFieldChange('password', e.target.value)}
                        error={errors.password}
                        autoComplete="new-password"
                        placeholder="Minimum 8 characters"
                      />
                      <PasswordField
                        id="um-admin-confirm-password"
                        name="confirmPassword"
                        label="Confirm Admin Password"
                        value={formData.confirmPassword}
                        onChange={(e) => handleFieldChange('confirmPassword', e.target.value)}
                        error={errors.confirmPassword}
                        autoComplete="new-password"
                        placeholder="Re-enter admin password"
                      />
                    </div>
                  )}
                </>
              )}

              {selectedRole !== 'admin' && (
                <div className="form-field">
                  <label htmlFor="um-form-bio" className="form-label">
                    {selectedRole === 'community' ? 'Community Description' : 'Profile Bio'}
                  </label>
                  <textarea
                    id="um-form-bio"
                    className="form-textarea"
                    rows={3}
                    value={formData.bio}
                    onChange={(e) => handleFieldChange('bio', e.target.value)}
                    placeholder="Brief background or summary..."
                    disabled={isSubmitting}
                  />
                </div>
              )}

              <div className="um-notice-box" role="note">
                {selectedRole === 'admin' ? (
                  <>
                    <strong>Credential Security Note:</strong> Administrator passwords are hashed
                    in the browser using PBKDF2-SHA256 (100,000 iterations + random 16-byte salt)
                    before saving to <code>localStorage</code>—never stored in plaintext. Full
                    server-side credential issuance and role enforcement will move to the Spring Boot
                    backend.
                  </>
                ) : (
                  <>
                    <strong>Frontend-Only Provisioning Note:</strong> Vistara member accounts (
                    <code>STUDENT</code>, <code>ALUMNI</code>, <code>COMMUNITY</code>) are stored
                    in browser state without stored member passwords. Server-side BCrypt credential
                    provisioning and email invitations require future backend authentication.
                  </>
                )}
              </div>
            </>
          )}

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
              {isSubmitting
                ? 'Saving...'
                : isEdit
                ? 'Save Account Changes'
                : 'Create User Account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
