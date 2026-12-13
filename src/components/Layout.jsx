import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { ScrollProgress } from './ScrollProgress';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { BackToTop } from './BackToTop';
import { FloatingContact } from './FloatingContact';
import { NotificationBell } from './NotificationBell';
import { CookieBanner } from './CookieBanner';
import { ToastContainer } from './ToastContainer';
import { useAppData } from '../context/AppDataContext';

function resizeTextareaElement(el) {
  if (!el || el.tagName !== 'TEXTAREA' || el.readOnly) return;
  el.style.height = 'auto';
  const style = window.getComputedStyle(el);
  const borderHeight =
    (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
  const maxHeight = parseFloat(style.maxHeight);
  const targetHeight = el.scrollHeight + borderHeight;
  if (!Number.isNaN(maxHeight) && maxHeight > 0 && targetHeight > maxHeight) {
    el.style.height = `${maxHeight}px`;
    el.style.overflowY = 'auto';
  } else {
    el.style.height = `${targetHeight}px`;
    el.style.overflowY = 'hidden';
  }
}

export function Layout({ children }) {
  const location = useLocation();
  const { currentUser } = useAppData();
  const isMessagesRoute = location.pathname === '/messages';
  const isAdminRoute =
    location.pathname === '/admin' || location.pathname === '/admin/login';
  const isAdminUser = currentUser?.role === 'admin';

  useEffect(() => {
    const syncAllTextareas = () => {
      document.querySelectorAll('textarea').forEach(resizeTextareaElement);
    };

    const handleInput = (event) => {
      if (event.target?.tagName === 'TEXTAREA') {
        resizeTextareaElement(event.target);
      }
    };

    const handleSubmit = () => {
      window.requestAnimationFrame(syncAllTextareas);
    };

    syncAllTextareas();

    const observer = new MutationObserver(() => {
      window.requestAnimationFrame(syncAllTextareas);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('input', handleInput);
    document.addEventListener('submit', handleSubmit);
    window.addEventListener('resize', syncAllTextareas);

    return () => {
      observer.disconnect();
      document.removeEventListener('input', handleInput);
      document.removeEventListener('submit', handleSubmit);
      window.removeEventListener('resize', syncAllTextareas);
    };
  }, []);

  return (
    <>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <ScrollProgress />
      <Navbar />
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
      {!isMessagesRoute && <Footer />}
      {!isMessagesRoute && <BackToTop />}
      {!isMessagesRoute &&
        !isAdminRoute &&
        !isAdminUser &&
        (currentUser ? <NotificationBell variant="floating" /> : <FloatingContact />)}
      <CookieBanner />
      <ToastContainer />
    </>
  );
}
