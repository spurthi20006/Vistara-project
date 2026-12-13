import { useState, useRef } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { PasswordField } from '../components/PasswordField';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import './AuthPages.css';

export function AdminLoginPage() {
  const { currentUser, loginAdmin, hasConfiguredAdmin } = useAppData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [authError, setAuthError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  if (currentUser?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setAuthError('');

    const nextErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid administrator email address.';
    }
    if (!password) {
      nextErrors.password = 'Enter your administrator password.';
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.email && emailRef.current) {
        emailRef.current.focus();
      } else if (nextErrors.password && passwordRef.current) {
        passwordRef.current.focus();
      }
      showToast({
        type: 'error',
        title: 'Admin sign in incomplete',
        message: 'Check the highlighted fields and try again.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const adminUser = await loginAdmin({ email, password });
      showToast({
        type: 'success',
        title: 'Administrator signed in',
        message: `Welcome, ${adminUser.name} (${adminUser.roleLabel}).`,
      });
      navigate('/admin', { replace: true });
    } catch (err) {
      const message = err?.message || 'Unable to authenticate administrator account.';
      setAuthError(message);
      showToast({
        type: 'error',
        title: err?.code === 'ACCESS_DENIED_ROLE' ? 'Access Denied' : 'Sign in failed',
        message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const errorEntries = Object.entries(errors);
  const showDevSetupHint = Boolean(import.meta.env.DEV && !hasConfiguredAdmin);

  return (
    <section className="page-section">
      <PageMeta
        title="Admin Login"
        description="Restricted administrator sign-in for the Vistara Campus & Alumni Network."
      />
      <div className="container auth-container">
        <div className="card auth-card">
          <div className="page-header">
            <div>
              <span className="tag">Administrator Access</span>
            </div>
            <h1 className="page-title">Admin Login</h1>
            <p className="page-subtitle">
              Sign in with an authorized Vistara administrator account to open the Admin Dashboard.
            </p>
          </div>

          {showDevSetupHint && (
            <div className="utm-notice" role="note" style={{ marginBottom: 'var(--space-4)' }}>
              <strong>Development Setup Required:</strong> No administrator account is initialized
              yet. Run <code>npm run setup:admin</code> locally and restart the dev server to
              configure an initial hashed admin account.
            </div>
          )}

          {currentUser && currentUser.role !== 'admin' && (
            <div className="utm-notice" role="note" style={{ marginBottom: 'var(--space-4)' }}>
              Currently signed in as <strong>{currentUser.name}</strong> ({currentUser.roleLabel}).
              Non-admin accounts are not permitted to access the Admin Dashboard.
            </div>
          )}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            {authError && (
              <div className="error-summary" role="alert">
                <h3>Authentication Error</h3>
                <p style={{ margin: 0 }}>{authError}</p>
              </div>
            )}

            {errorEntries.length > 0 && (
              <div className="error-summary" role="alert">
                <h3>Unable to sign in ({errorEntries.length} error(s)):</h3>
                <ul>
                  {errorEntries.map(([field, msg]) => (
                    <li key={field}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="admin-login-email" className="form-label">
                Administrator Email
              </label>
              <input
                ref={emailRef}
                id="admin-login-email"
                type="email"
                autoComplete="email"
                className={`form-input ${errors.email ? 'input-invalid' : ''}`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'admin-login-email-err' : undefined}
                placeholder="admin@vistara.edu.in"
                disabled={isSubmitting}
              />
              {errors.email && (
                <span id="admin-login-email-err" className="field-error">
                  {errors.email}
                </span>
              )}
            </div>

            <PasswordField
              ref={passwordRef}
              id="admin-login-password"
              name="password"
              label="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              autoComplete="current-password"
              placeholder="Enter your administrator password"
            />

            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign In as Admin'}
            </button>
          </form>

          <p className="auth-switch-link">
            Not an administrator? <Link to="/login">Back to Member Login</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
