import { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageMeta } from '../components/PageMeta';
import { PasswordField } from '../components/PasswordField';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import './AuthPages.css';

export function LoginPage() {
  const { loginAsRole } = useAppData();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleChoice, setRoleChoice] = useState('student');
  const [errors, setErrors] = useState({});

  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Enter a valid university email address.';
    }
    if (password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters long.';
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
        title: 'Sign in failed',
        message: 'Check the highlighted login fields and try again.',
      });
      return;
    }

    try {
      const user = await loginAsRole(roleChoice, email, password);
      showToast({
        type: 'success',
        title: 'Welcome back',
        message: `Signed in as ${user.name} (${user.roleLabel}).`,
      });
      navigate(user.role === 'community' ? '/profile' : '/');
    } catch (err) {
      const message = err?.message || 'Unable to sign in to this account.';
      setErrors({ account: message });
      showToast({
        type: 'error',
        title: 'Sign in unavailable',
        message,
      });
    }
  };

  const errorEntries = Object.entries(errors);

  return (
    <section className="page-section">
      <PageMeta
        title="Member Login"
        description="Sign in to Vistara as a student, alumni mentor, or campus community."
      />
      <div className="container auth-container">
        <div className="card auth-card">
          <div className="page-header">
            <h1 className="page-title">Member Login</h1>
            <p className="page-subtitle">
              Access your profile, manage community memberships, and collaborate on campus builds.
            </p>
          </div>

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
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
                  <label htmlFor="login-role" className="form-label">
                    Account Role
                  </label>
                  <select
                    id="login-role"
                    className="form-select"
                    value={roleChoice}
                    onChange={(e) => setRoleChoice(e.target.value)}
                  >
                    <option value="student">Student</option>
                    <option value="alumni">Alumni</option>
                    <option value="community">Community</option>
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="login-email" className="form-label">
                    Email
                  </label>
                  <input
                    ref={emailRef}
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    className={`form-input ${errors.email ? 'input-invalid' : ''}`}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? 'login-email-err' : undefined}
                    placeholder={
                      roleChoice === 'community'
                        ? 'systems.guild@vistara.edu.in'
                        : roleChoice === 'alumni'
                        ? 'aarav.mehta@vistara.edu.in'
                        : 'kabir.sharma@vistara.edu.in'
                    }
                  />
                  {errors.email && (
                    <span id="login-email-err" className="field-error">
                      {errors.email}
                    </span>
                  )}
                </div>

                <PasswordField
                  ref={passwordRef}
                  id="login-password"
                  name="password"
                  label="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  error={errors.password}
                  autoComplete="current-password"
                  placeholder="Enter your account password"
                />

                <button type="submit" className="btn btn-primary">
                  Sign In
                </button>
              </form>

              <p className="auth-switch-link">
                New to campus? <Link to="/register">Create a Vistara account</Link>
              </p>
              <p className="auth-switch-link" style={{ fontSize: '0.85rem' }}>
                Campus administrator? <Link to="/admin/login">Admin Login</Link>
              </p>
        </div>
      </div>
    </section>
  );
}
