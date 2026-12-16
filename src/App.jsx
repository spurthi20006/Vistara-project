import { useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigationType, Navigate } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { ToastProvider } from './context/ToastContext';
import { AppDataProvider, useAppData } from './context/AppDataContext';
import { Layout } from './components/Layout';
import { captureUtmParams } from './utils/utm';
import { HomePage } from './pages/HomePage';
import { AlumniPage } from './pages/AlumniPage';
import { StudentsPage } from './pages/StudentsPage';
import { ProfileDetailPage } from './pages/ProfileDetailPage';
import { CommunitiesPage } from './pages/CommunitiesPage';
import { CommunityDetailPage } from './pages/CommunityDetailPage';
import { CommunityDashboard } from './components/community/CommunityDashboard';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { QuestionsPage } from './pages/QuestionsPage';
import { HackathonsPage } from './pages/HackathonsPage';
import { HackathonDetailPage } from './pages/HackathonDetailPage';
import { MyProfilePage } from './pages/MyProfilePage';
import { MessagesPage } from './pages/MessagesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { NotFoundPage } from './pages/NotFoundPage';

const scrollPositionsByKey = new Map();

function RouteEffects() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const activeKeyRef = useRef(location.key);
  const prevPathnameRef = useRef(location.pathname);

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  useEffect(() => {
    captureUtmParams(location.search);
  }, [location.search]);

  useEffect(() => {
    const handleScroll = () => {
      scrollPositionsByKey.set(activeKeyRef.current, window.scrollY);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const prevKey = activeKeyRef.current;
    const prevPathname = prevPathnameRef.current;
    activeKeyRef.current = location.key;
    prevPathnameRef.current = location.pathname;

    if (location.pathname === prevPathname) {
      if (!scrollPositionsByKey.has(location.key)) {
        scrollPositionsByKey.set(
          location.key,
          scrollPositionsByKey.get(prevKey) ?? window.scrollY
        );
      }
      return;
    }

    if (navigationType === 'POP') {
      const savedY = scrollPositionsByKey.get(location.key) ?? 0;
      const frame = window.requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'instant' });
      });
      return () => window.cancelAnimationFrame(frame);
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
    return undefined;
  }, [location.key, location.pathname, navigationType]);

  return null;
}

function AuthLoadingScreen() {
  return (
    <div
      style={{
        minHeight: '55vh',
        display: 'grid',
        placeItems: 'center',
        padding: '2rem',
        color: 'var(--text-secondary)',
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <p style={{ margin: 0, fontWeight: 600 }}>Restoring your Vistara session...</p>
      </div>
    </div>
  );
}

function PublicOnlyAuthRoute({ children }) {
  const { currentUser, authLoading } = useAppData();
  if (authLoading) {
    return <AuthLoadingScreen />;
  }
  if (currentUser) {
    if (currentUser.role === 'admin') {
      return <Navigate to="/admin" replace />;
    }
    if (currentUser.role === 'community') {
      return <Navigate to="/profile" replace />;
    }
    return <Navigate to="/" replace />;
  }
  return children;
}

function ProtectedRoute({
  children,
  allowedRoles = null,
  disallowedRoles = [],
  allowCommunity = false,
  allowAdmin = false,
  roleMismatchRedirectTo = null,
}) {
  const { currentUser, authLoading } = useAppData();
  if (authLoading) {
    return <AuthLoadingScreen />;
  }
  if (!currentUser) {
    return <Navigate to="/login" replace />;
  }
  if (Array.isArray(allowedRoles) && !allowedRoles.includes(currentUser.role)) {
    if (roleMismatchRedirectTo) {
      return <Navigate to={roleMismatchRedirectTo} replace />;
    }
    if (currentUser.role === 'admin' && !allowAdmin) {
      return <Navigate to="/admin" replace />;
    }
    if (currentUser.role === 'community') {
      return <Navigate to="/profile" replace />;
    }
    return <Navigate to="/" replace />;
  }
  if (currentUser.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }
  if (currentUser.role === 'community' && !allowCommunity) {
    return <Navigate to="/profile" replace />;
  }
  if (disallowedRoles.includes(currentUser.role)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function AdminProtectedRoute({ children }) {
  const { currentUser, authLoading } = useAppData();
  if (authLoading) {
    return <AuthLoadingScreen />;
  }
  if (!currentUser) {
    return <Navigate to="/admin/login" replace />;
  }
  if (currentUser.role !== 'admin') {
    return <Navigate to={currentUser.role === 'community' ? '/profile' : '/'} replace />;
  }
  return children;
}

export function App() {
  return (
    <HelmetProvider>
      <ToastProvider>
        <AppDataProvider>
          <BrowserRouter>
            <RouteEffects />
            <Layout>
              <Routes>
                <Route
                  path="/login"
                  element={
                    <PublicOnlyAuthRoute>
                      <LoginPage />
                    </PublicOnlyAuthRoute>
                  }
                />
                <Route
                  path="/register"
                  element={
                    <PublicOnlyAuthRoute>
                      <RegisterPage />
                    </PublicOnlyAuthRoute>
                  }
                />
                <Route
                  path="/admin/login"
                  element={
                    <PublicOnlyAuthRoute>
                      <AdminLoginPage />
                    </PublicOnlyAuthRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <AdminProtectedRoute>
                      <AdminDashboardPage />
                    </AdminProtectedRoute>
                  }
                />
                <Route
                  path="/admin/communities/*"
                  element={
                    <AdminProtectedRoute>
                      <Navigate to="/admin" replace />
                    </AdminProtectedRoute>
                  }
                />
                <Route
                  path="/admin/hackathons/*"
                  element={
                    <AdminProtectedRoute>
                      <Navigate to="/admin" replace />
                    </AdminProtectedRoute>
                  }
                />

                <Route path="/" element={<ProtectedRoute allowCommunity><HomePage /></ProtectedRoute>} />
                <Route path="/alumni" element={<ProtectedRoute><AlumniPage /></ProtectedRoute>} />
                <Route path="/alumni/:id" element={<ProtectedRoute allowCommunity><ProfileDetailPage kind="alumni" /></ProtectedRoute>} />
                <Route path="/students" element={<ProtectedRoute><StudentsPage /></ProtectedRoute>} />
                <Route path="/students/:id" element={<ProtectedRoute allowCommunity><ProfileDetailPage kind="student" /></ProtectedRoute>} />
                <Route path="/communities" element={<ProtectedRoute disallowedRoles={['alumni']}><CommunitiesPage /></ProtectedRoute>} />
                <Route path="/communities/:id" element={<ProtectedRoute disallowedRoles={['alumni']}><CommunityDetailPage /></ProtectedRoute>} />
                <Route path="/communities/:id/manage" element={<ProtectedRoute allowedRoles={['community']} allowCommunity roleMismatchRedirectTo="/login"><CommunityDashboard /></ProtectedRoute>} />
                <Route path="/projects" element={<ProtectedRoute><ProjectsPage /></ProtectedRoute>} />
                <Route path="/projects/:id" element={<ProtectedRoute><ProjectDetailPage /></ProtectedRoute>} />
                <Route path="/questions" element={<ProtectedRoute><QuestionsPage /></ProtectedRoute>} />
                <Route path="/hackathons" element={<ProtectedRoute allowedRoles={['student']}><HackathonsPage /></ProtectedRoute>} />
                <Route path="/hackathons/:id" element={<ProtectedRoute allowedRoles={['student']}><HackathonDetailPage /></ProtectedRoute>} />
                <Route path="/messages" element={<ProtectedRoute allowedRoles={['student', 'alumni']}><MessagesPage /></ProtectedRoute>} />
                <Route path="/notifications" element={<ProtectedRoute allowCommunity><NotificationsPage /></ProtectedRoute>} />
                <Route path="/profile" element={<ProtectedRoute allowCommunity><MyProfilePage /></ProtectedRoute>} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Layout>
          </BrowserRouter>
        </AppDataProvider>
      </ToastProvider>
    </HelmetProvider>
  );
}

export default App;
