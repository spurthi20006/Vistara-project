import { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { PasswordField } from '../components/PasswordField';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { getStoredUtmParams } from '../utils/utm';
import { apiClient } from '../services/apiClient';
import './AuthPages.css';

const STUDENT_YEAR_OPTIONS = [
  '1st Year B.E',
  '2nd Year B.E',
  '3rd Year B.E',
  '4th Year B.E',
  'M.Tech',
  'Ph.D.',
];

export function RegisterPage() {
  const { registerMember, authSession, currentUser, logout } = useAppData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const utmParams = useMemo(() => getStoredUtmParams(), []);
  const hasUtm = Boolean(utmParams.utm_source || utmParams.utm_medium || utmParams.utm_campaign);

  const pendingAuthEmail =
    !currentUser && authSession?.user?.email
      ? String(authSession.user.email).trim().toLowerCase()
      : '';

  const [branches, setBranches] = useState([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [branchesError, setBranchesError] = useState('');

  const [formData, setFormData] = useState({
    fullName: '',
    email: pendingAuthEmail || '',
    role: 'student',
    branchCode: '',
    graduationYear: '2027',
    academicYear: STUDENT_YEAR_OPTIONS[2],
    company: '',
    jobRole: '',
    usn: '',
    linkedinUrl: '',
    verificationNote: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const refs = {
    fullName: useRef(null),
    email: useRef(null),
    graduationYear: useRef(null),
    branchCode: useRef(null),
    academicYear: useRef(null),
    company: useRef(null),
    jobRole: useRef(null),
    usn: useRef(null),
    linkedinUrl: useRef(null),
    password: useRef(null),
    confirmPassword: useRef(null),
  };

  useEffect(() => {
    if (pendingAuthEmail && !formData.email) {
      setFormData((prev) => ({ ...prev, email: pendingAuthEmail }));
    }
  }, [pendingAuthEmail, formData.email]);

  const loadBranches = useCallback(async () => {
    setBranchesLoading(true);
    setBranchesError('');
    try {
      const response = await apiClient.get('/meta/branches', {
        auth: false,
        skipUnauthorizedHandler: true,
      });
      const list = Array.isArray(response)
        ? [...response].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        : [];
      if (list.length === 0) {
        throw new Error('No campus branches returned by the server.');
      }
      setBranches(list);
      setFormData((prev) => {
        const hasMatch = list.some((b) => b.code === prev.branchCode);
        return hasMatch ? prev : { ...prev, branchCode: list[0].code };
      });
    } catch (err) {
      setBranches([]);
      setBranchesError(
        err?.message || 'Unable to load campus branches from the backend.'
      );
    } finally {
      setBranchesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  const normalizedFormEmail = formData.email.trim().toLowerCase();
  const isResumingPendingSupabaseSession = Boolean(
    pendingAuthEmail && normalizedFormEmail === pendingAuthEmail
  );

  const validate = () => {
    const nextErrors = {};
    const trimmedName = formData.fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      nextErrors.fullName = 'Enter your full name (2 to 150 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      nextErrors.email = 'Enter a valid university or alumni email address.';
    }
    if (!formData.branchCode) {
      nextErrors.branchCode = 'Select your branch / department.';
    }

    const gradYearNum = Number(formData.graduationYear.trim());
    const minGradYear = formData.role === 'alumni' ? 1970 : 2000;
    if (
      !/^\d{4}$/.test(formData.graduationYear.trim()) ||
      gradYearNum < minGradYear ||
      gradYearNum > 2100
    ) {
      nextErrors.graduationYear = `Enter a valid graduation year (${minGradYear}-2100).`;
    }

    if (formData.role === 'student' && !formData.academicYear.trim()) {
      nextErrors.academicYear = 'Select your current academic year.';
    }

    if (formData.role === 'alumni') {
      if (!formData.company.trim()) {
        nextErrors.company = 'Enter your current company.';
      }
      if (!formData.jobRole.trim()) {
        nextErrors.jobRole = 'Enter your current job designation.';
      }
      if (formData.linkedinUrl.trim() && !/^https?:\/\/.+/i.test(formData.linkedinUrl.trim())) {
        nextErrors.linkedinUrl = 'LinkedIn URL must start with http:// or https://.';
      }
    }

    if (formData.usn.trim() && !/^[A-Za-z0-9]{5,20}$/.test(formData.usn.trim())) {
      nextErrors.usn = 'USN must be 5 to 20 letters or digits (no spaces or symbols).';
    }

    if (!isResumingPendingSupabaseSession) {
      if (formData.password.length < 8) {
        nextErrors.password = 'Choose a password with at least 8 characters.';
      }
      if (formData.confirmPassword !== formData.password) {
        nextErrors.confirmPassword = 'Passwords do not match.';
      }
    }

    return nextErrors;
  };

  const handleResetPendingSession = async () => {
    await logout();
    setFormData((prev) => ({ ...prev, password: '', confirmPassword: '' }));
    setErrors({});
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const validationErrors = validate();
    setErrors(validationErrors);

    const keys = Object.keys(validationErrors);
    if (keys.length > 0) {
      const firstKey = keys[0];
      if (refs[firstKey]?.current) {
        refs[firstKey].current.focus();
      }
      showToast({
        type: 'error',
        title: 'Registration incomplete',
        message: 'Review the highlighted fields before creating your account.',
      });
      return;
    }

    const latestUtm = getStoredUtmParams();
    setIsSubmitting(true);
    try {
      const created = await registerMember({
        fullName: formData.fullName.trim(),
        email: formData.email.trim(),
        role: formData.role,
        branchCode: formData.branchCode,
        graduationYear: formData.graduationYear.trim(),
        academicYear: formData.academicYear,
        usn: formData.usn.trim(),
        company: formData.company.trim(),
        jobRole: formData.jobRole.trim(),
        linkedinUrl: formData.linkedinUrl.trim(),
        verificationNote: formData.verificationNote.trim(),
        password: formData.password,
        utm: latestUtm,
      });

      showToast({
        type: 'success',
        title: 'Registration successful',
        message:
          created.role === 'alumni'
            ? `Account created for ${created.name}. Alumni verification is pending administrator review.`
            : `Account created for ${created.name}.`,
      });
      navigate('/');
    } catch (err) {
      const nextServerErrors = {};
      if (err?.fieldErrors && typeof err.fieldErrors === 'object') {
        Object.entries(err.fieldErrors).forEach(([k, msg]) => {
          nextServerErrors[k] = msg;
        });
      }
      nextServerErrors.account =
        err?.message || 'Unable to complete registration. Check your details and try again.';
      setErrors(nextServerErrors);
      showToast({
        type: 'error',
        title: 'Registration failed',
        message: nextServerErrors.account,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const errorEntries = Object.entries(errors);

  return (
    <section className="page-section">
      <PageMeta
        title="Register"
        description="Create your Vistara student or alumni account to join campus clubs and publish builds."
      />
      <div className="container auth-container">
        <div className="card auth-card">
          <div className="page-header">
            <h1 className="page-title">Join Vistara</h1>
            <p className="page-subtitle">
              Create your Student or Alumni profile to connect with mentors, campus communities,
              and hackathon teammates.
            </p>
          </div>

          {hasUtm && (
            <div className="utm-notice" role="note">
              <strong>Referral Attribution Captured:</strong>{' '}
              {[
                utmParams.utm_source && `source=${utmParams.utm_source}`,
                utmParams.utm_medium && `medium=${utmParams.utm_medium}`,
                utmParams.utm_campaign && `campaign=${utmParams.utm_campaign}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}

          {pendingAuthEmail && (
            <div className="utm-notice" role="status" style={{ marginBottom: '1rem' }}>
              <div>
                <strong>Authentication active for {pendingAuthEmail}.</strong> Submit your Vistara
                profile details below to finish registration.
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: '0.5rem' }}
                onClick={handleResetPendingSession}
                disabled={isSubmitting}
              >
                Use a different email (Sign out)
              </button>
            </div>
          )}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            {errorEntries.length > 0 && (
              <div className="error-summary" role="alert">
                <h3>Please fix {errorEntries.length} registration error(s):</h3>
                <ul>
                  {errorEntries.map(([field, msg]) => (
                    <li key={field}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="reg-name" className="form-label">
                Full Name
              </label>
              <input
                ref={refs.fullName}
                id="reg-name"
                type="text"
                autoComplete="name"
                className={`form-input ${errors.fullName ? 'input-invalid' : ''}`}
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? 'reg-name-err' : undefined}
                placeholder="Anika Deshmukh"
              />
              {errors.fullName && (
                <span id="reg-name-err" className="field-error">
                  {errors.fullName}
                </span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="reg-email" className="form-label">
                University or Alumni Email
              </label>
              <input
                ref={refs.email}
                id="reg-email"
                type="email"
                autoComplete="email"
                className={`form-input ${errors.email ? 'input-invalid' : ''}`}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'reg-email-err' : undefined}
                placeholder="anika.deshmukh@vistara.edu.in"
              />
              {errors.email && (
                <span id="reg-email-err" className="field-error">
                  {errors.email}
                </span>
              )}
            </div>

            <div className="two-col-grid">
              <div className="form-field">
                <label htmlFor="reg-role" className="form-label">
                  Membership Type
                </label>
                <select
                  id="reg-role"
                  className="form-select"
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                >
                  <option value="student">Current Student</option>
                  <option value="alumni">Alumni Mentor</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="reg-grad-year" className="form-label">
                  Graduation Year
                </label>
                <input
                  ref={refs.graduationYear}
                  id="reg-grad-year"
                  type="text"
                  inputMode="numeric"
                  className={`form-input ${errors.graduationYear ? 'input-invalid' : ''}`}
                  value={formData.graduationYear}
                  onChange={(e) => setFormData({ ...formData, graduationYear: e.target.value })}
                  aria-invalid={Boolean(errors.graduationYear)}
                  aria-describedby={errors.graduationYear ? 'reg-year-err' : undefined}
                  placeholder={formData.role === 'alumni' ? '2020' : '2027'}
                />
                {errors.graduationYear && (
                  <span id="reg-year-err" className="field-error">
                    {errors.graduationYear}
                  </span>
                )}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="reg-dept" className="form-label">
                Branch / Department
                {!branchesLoading && branches.length > 0
                  ? ` (${branches.length} Branches Available)`
                  : ''}
              </label>
              <select
                ref={refs.branchCode}
                id="reg-dept"
                className={`form-select ${errors.branchCode ? 'input-invalid' : ''}`}
                value={formData.branchCode}
                disabled={branchesLoading || branches.length === 0}
                onChange={(e) => setFormData({ ...formData, branchCode: e.target.value })}
                aria-invalid={Boolean(errors.branchCode)}
                aria-describedby={errors.branchCode ? 'reg-dept-err' : undefined}
              >
                {branchesLoading ? (
                  <option value="">Loading branches...</option>
                ) : branches.length === 0 ? (
                  <option value="">Branches unavailable</option>
                ) : (
                  branches.map((branch) => (
                    <option key={branch.code} value={branch.code}>
                      {branch.label}
                    </option>
                  ))
                )}
              </select>
              {errors.branchCode && (
                <span id="reg-dept-err" className="field-error">
                  {errors.branchCode}
                </span>
              )}
              {branchesError && (
                <div className="field-error" style={{ marginTop: '0.35rem' }}>
                  {branchesError}{' '}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: '0.5rem' }}
                    onClick={loadBranches}
                    disabled={branchesLoading}
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>

            {formData.role === 'student' && (
              <div className="two-col-grid">
                <div className="form-field">
                  <label htmlFor="reg-academic-year" className="form-label">
                    Academic Year
                  </label>
                  <select
                    ref={refs.academicYear}
                    id="reg-academic-year"
                    className={`form-select ${errors.academicYear ? 'input-invalid' : ''}`}
                    value={formData.academicYear}
                    onChange={(e) => setFormData({ ...formData, academicYear: e.target.value })}
                  >
                    {STUDENT_YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                  {errors.academicYear && (
                    <span className="field-error">{errors.academicYear}</span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="reg-student-usn" className="form-label">
                    University Seat Number (Optional)
                  </label>
                  <input
                    ref={refs.usn}
                    id="reg-student-usn"
                    type="text"
                    className={`form-input ${errors.usn ? 'input-invalid' : ''}`}
                    value={formData.usn}
                    onChange={(e) => setFormData({ ...formData, usn: e.target.value })}
                    placeholder="e.g., 1IP22CS042"
                  />
                  {errors.usn && <span className="field-error">{errors.usn}</span>}
                </div>
              </div>
            )}

            {formData.role === 'alumni' && (
              <>
                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="reg-alumni-company" className="form-label">
                      Current Company
                    </label>
                    <input
                      ref={refs.company}
                      id="reg-alumni-company"
                      type="text"
                      className={`form-input ${errors.company ? 'input-invalid' : ''}`}
                      value={formData.company}
                      onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                      placeholder="e.g., Razorpay"
                    />
                    {errors.company && <span className="field-error">{errors.company}</span>}
                  </div>
                  <div className="form-field">
                    <label htmlFor="reg-alumni-designation" className="form-label">
                      Job Designation
                    </label>
                    <input
                      ref={refs.jobRole}
                      id="reg-alumni-designation"
                      type="text"
                      className={`form-input ${errors.jobRole ? 'input-invalid' : ''}`}
                      value={formData.jobRole}
                      onChange={(e) => setFormData({ ...formData, jobRole: e.target.value })}
                      placeholder="e.g., Senior Backend Engineer"
                    />
                    {errors.jobRole && <span className="field-error">{errors.jobRole}</span>}
                  </div>
                </div>

                <div className="two-col-grid">
                  <div className="form-field">
                    <label htmlFor="reg-alumni-usn" className="form-label">
                      University Seat Number (Optional)
                    </label>
                    <input
                      ref={refs.usn}
                      id="reg-alumni-usn"
                      type="text"
                      className={`form-input ${errors.usn ? 'input-invalid' : ''}`}
                      value={formData.usn}
                      onChange={(e) => setFormData({ ...formData, usn: e.target.value })}
                      placeholder="e.g., 1IP16CS014"
                    />
                    {errors.usn && <span className="field-error">{errors.usn}</span>}
                  </div>
                  <div className="form-field">
                    <label htmlFor="reg-alumni-linkedin" className="form-label">
                      LinkedIn Profile (Optional)
                    </label>
                    <input
                      ref={refs.linkedinUrl}
                      id="reg-alumni-linkedin"
                      type="url"
                      className={`form-input ${errors.linkedinUrl ? 'input-invalid' : ''}`}
                      value={formData.linkedinUrl}
                      onChange={(e) => setFormData({ ...formData, linkedinUrl: e.target.value })}
                      placeholder="https://www.linkedin.com/in/..."
                    />
                    {errors.linkedinUrl && (
                      <span className="field-error">{errors.linkedinUrl}</span>
                    )}
                  </div>
                </div>

                <div className="form-field">
                  <label htmlFor="reg-alumni-ver-note" className="form-label">
                    Verification Details / Reference (Optional)
                  </label>
                  <input
                    id="reg-alumni-ver-note"
                    type="text"
                    className="form-input"
                    value={formData.verificationNote}
                    onChange={(e) => setFormData({ ...formData, verificationNote: e.target.value })}
                    placeholder="e.g., Degree certificate ID or faculty reference"
                  />
                </div>

                <div className="utm-notice" role="note">
                  New alumni applications enter <strong>PENDING</strong> status and receive the Verified
                  Alumni badge once approved by a Vistara administrator.
                </div>
              </>
            )}

            {!isResumingPendingSupabaseSession && (
              <>
                <PasswordField
                  ref={refs.password}
                  id="reg-password"
                  name="password"
                  label="Password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  error={errors.password}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                />

                <PasswordField
                  ref={refs.confirmPassword}
                  id="reg-confirm-password"
                  name="confirmPassword"
                  label="Confirm Password"
                  value={formData.confirmPassword}
                  onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                  error={errors.confirmPassword}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                />
              </>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting || branchesLoading || branches.length === 0}
            >
              {isSubmitting
                ? 'Creating Account...'
                : isResumingPendingSupabaseSession
                ? 'Complete Registration'
                : 'Create Account'}
            </button>
          </form>

          <p className="auth-switch-link">
            Already registered? <Link to="/login">Sign in to your account</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
