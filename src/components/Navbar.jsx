import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { useScrollPosition } from '../hooks/useScrollPosition';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useAppData } from '../context/AppDataContext';
import { useToast } from '../hooks/useToast';
import { SiteSearch } from './SiteSearch';
import { NotificationBell } from './NotificationBell';
import './Navbar.css';

const PUBLIC_NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/alumni', label: 'Alumni' },
  { to: '/students', label: 'Students' },
  { to: '/communities', label: 'Communities' },
  { to: '/projects', label: 'Projects' },
  { to: '/questions', label: 'Q&A' },
  { to: '/hackathons', label: 'Hackathons' },
  { to: '/messages', label: 'Messages' },
];

export function Navbar() {
  const { theme, toggleTheme } = useTheme();
  const { scrollY } = useScrollPosition();
  const { currentUser, logout } = useAppData();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const isAuthPage =
    location.pathname === '/login' ||
    location.pathname === '/register' ||
    location.pathname === '/admin/login';

  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const mobilePanelRef = useRef(null);
  const userMenuRef = useRef(null);

  const closeMobileMenu = useCallback(() => {
    setMobileOpen(false);
  }, []);

  useFocusTrap(mobilePanelRef, mobileOpen, closeMobileMenu);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const handleOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
    };
    const handleEsc = (event) => {
      if (event.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    setUserMenuOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  const isCommunity = currentUser?.role === 'community';
  const isAdmin = currentUser?.role === 'admin';
  const isRestrictedShell = isCommunity || isAdmin;
  const brandTarget = isAdmin ? '/admin' : isCommunity ? '/profile' : '/';

  const roleNavItems = useMemo(() => {
    if (isAdmin) return [];
    if (isCommunity) {
      return [
        { to: '/', label: 'Home Feed', end: true },
        { to: '/profile', label: 'Community Dashboard' },
      ];
    }
    let items = [...PUBLIC_NAV_ITEMS];
    if (currentUser?.role !== 'student') {
      items = items.filter((item) => item.to !== '/hackathons');
    }
    if (currentUser?.role === 'alumni') {
      items = items.filter((item) => item.to !== '/communities');
    }
    return items;
  }, [currentUser, isAdmin, isCommunity]);

  const mobileNavItems = useMemo(() => {
    if (!currentUser) return [];
    if (isAdmin) {
      return [{ to: '/admin', label: 'Admin Dashboard' }];
    }
    if (isCommunity) {
      return [
        { to: '/', label: 'Home Feed' },
        { to: '/profile', label: 'Dashboard' },
        { to: '/notifications', label: 'Notifications' },
      ];
    }
    return [
      ...roleNavItems,
      { to: '/notifications', label: 'Notifications' },
      { to: '/profile', label: 'My Profile' },
    ];
  }, [roleNavItems, currentUser, isCommunity, isAdmin]);

  const roleShortLabel = currentUser?.roleLabel?.split(' ')[0] || 'Member';
  const avatarInitials = (currentUser?.name || 'V')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const handleLogout = async () => {
    const wasAdmin = currentUser?.role === 'admin';
    await logout();
    setUserMenuOpen(false);
    closeMobileMenu();
    showToast({
      type: 'info',
      title: 'Logged out',
      message: 'Please sign in to continue.',
    });
    navigate(wasAdmin ? '/admin/login' : '/login');
  };

  return (
    <header className={`site-header ${scrollY > 10 ? 'is-scrolled' : ''}`}>
      <div className="container navbar-single-row">
        <div className="navbar-left-group">
          <Link to={brandTarget} className="navbar-brand" aria-label="Vistara home">
            <span className="brand-mark" aria-hidden="true">
              V
            </span>
            <span className="brand-text">Vistara</span>
          </Link>

          {currentUser && !isAuthPage && !isRestrictedShell && (
            <nav className="navbar-inline-nav" aria-label="Main navigation">
              {roleNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-link ${isActive ? 'is-active' : ''}`}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}
        </div>

        <div className="navbar-right-group">
          {currentUser && !isAuthPage && !isRestrictedShell && (
            <div className="navbar-desktop-search">
              <SiteSearch />
            </div>
          )}

          {currentUser?.role === 'alumni' && !isAuthPage && (
            <button
              type="button"
              className="btn-navbar-post"
              onClick={() => navigate('/?compose=1')}
              aria-label="Create alumni broadcast post"
            >
              + Post
            </button>
          )}

          <button
            type="button"
            className="theme-toggle-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            <span className="theme-toggle-text">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>

          {currentUser && !isAuthPage && !isRestrictedShell && <NotificationBell variant="navbar" />}

          {currentUser ? (
            <div className="navbar-user-menu" ref={userMenuRef}>
              <button
                type="button"
                className="navbar-user-trigger"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                aria-label={`${currentUser.name} account menu`}
              >
                {currentUser.avatar ? (
                  <img
                    src={currentUser.avatar}
                    alt=""
                    width="28"
                    height="28"
                    className="navbar-user-avatar"
                  />
                ) : (
                  <span className="navbar-user-initials" aria-hidden="true">
                    {avatarInitials}
                  </span>
                )}
                <span className="navbar-user-role">{roleShortLabel}</span>
                <svg
                  className="navbar-user-chevron"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="m6 9 6 6 6-6"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              {userMenuOpen && (
                <div className="navbar-user-dropdown" role="menu" aria-label="Account actions">
                  <div className="navbar-user-summary">
                    <strong>{currentUser.name}</strong>
                    <span>{currentUser.roleLabel}</span>
                  </div>
                  {!isRestrictedShell && (
                    <Link
                      to="/profile"
                      role="menuitem"
                      className="navbar-dropdown-item"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      My Profile
                    </Link>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="navbar-dropdown-item navbar-dropdown-signout"
                    onClick={handleLogout}
                  >
                    Logout ({roleShortLabel})
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="navbar-auth-btns">
              <Link to="/login" className="btn btn-sm navbar-login-btn">
                Login
              </Link>
              <Link to="/register" className="btn btn-sm navbar-register-btn">
                Sign Up
              </Link>
            </div>
          )}

          {currentUser && !isAuthPage && (
            <button
              type="button"
              className="hamburger-btn"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="Open navigation menu"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M4 6h16M4 12h16M4 18h16"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>
      </div>

      {currentUser && !isAuthPage && !isRestrictedShell && (
        <div className="container navbar-mobile-search">
          <SiteSearch />
        </div>
      )}

      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="mobile-menu-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeMobileMenu();
            }
          }}
        >
          <div
            ref={mobilePanelRef}
            className="mobile-menu-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            tabIndex={-1}
          >
            <div className="mobile-menu-header">
              <Link to={brandTarget} className="navbar-brand" onClick={closeMobileMenu}>
                <span className="brand-mark" aria-hidden="true">
                  V
                </span>
                <span className="brand-text">Vistara</span>
              </Link>
              <button
                type="button"
                className="mobile-menu-close"
                onClick={closeMobileMenu}
                aria-label="Close navigation menu"
              >
                &times;
              </button>
            </div>

            {currentUser && (
              <div className="mobile-user-banner">
                <strong>{currentUser.name}</strong>
                <span>{currentUser.roleLabel}</span>
              </div>
            )}

            <nav aria-label="Mobile navigation links" className="mobile-nav-links">
              {mobileNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={closeMobileMenu}
                  className={({ isActive }) => `mobile-nav-link ${isActive ? 'is-active' : ''}`}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="mobile-menu-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={toggleTheme}
              >
                Switch to {theme === 'dark' ? 'Light' : 'Dark'} Mode
              </button>
              {currentUser && (
                <button type="button" className="btn btn-outline" onClick={handleLogout}>
                  Logout
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
