import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { useIdleLogout } from './hooks/useIdleLogout';
import { auth } from './config/firebase';
import { safeNext } from './utils/intakeApi';
import Login from './pages/Login';
import UnifiedDashboard from './pages/UnifiedDashboard';
import TermsOfService from './pages/TermsOfService';
import PrivacyPolicy from './pages/PrivacyPolicy';
import SmsOptIn from './pages/SmsOptIn';
import HelpPage from './pages/HelpPage';
import SettingsPage from './pages/SettingsPage';
import HeartJournalRoute from './pages/HeartJournalRoute';
import ThinkListRoute from './pages/ThinkListRoute';
import JournalingRoute from './pages/JournalingRoute';
import TopHeader from './components/TopHeader';
import BottomNav from './components/BottomNav';
import './App.css';

// Loaded only when someone opens a form, so the everyday app stays the same size.
const IntakePage = lazy(() => import('./pages/IntakePage'));
const IntakePrint = lazy(() => import('./pages/IntakePrint'));

function EmailVerifyGate() {
  const { user, logout } = useAuth();
  const [resent, setResent] = useState(false);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const handleResend = async () => {
    try {
      const token = await auth.currentUser.getIdToken();
      const resp = await fetch('/api/notify-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'resend-verify', email: user.email })
      });
      if (!resp.ok) throw new Error('Failed to send');
      setResent(true);
      setTimeout(() => setResent(false), 30000);
      setCodeError('');
    } catch (err) {
      console.error('Resend verification error:', err);
      alert('Could not send verification code. Please try again later.');
    }
  };

  const handleVerifyCode = async () => {
    if (!code || code.length !== 6) {
      setCodeError('Please enter the 6-digit code from your email.');
      return;
    }
    setVerifying(true);
    setCodeError('');
    try {
      const token = await auth.currentUser.getIdToken();
      const resp = await fetch('/api/notify-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action: 'check-verify-code', code })
      });
      const data = await resp.json();
      if (!resp.ok) {
        setCodeError(data.error || 'Invalid code. Please try again.');
      } else {
        window.location.reload();
      }
    } catch (err) {
      setCodeError('Could not verify. Please try again.');
    }
    setVerifying(false);
  };

  return (
    <div className="login-container">
      <div className="login-card" style={{ textAlign: 'center' }}>
        <h1>Counseling Homework</h1>
        <h2 style={{ fontSize: '1.2rem', color: '#2c5282', marginBottom: '1rem' }}>Verify Your Email</h2>
        <p style={{ marginBottom: '1rem', color: '#555' }}>
          A verification code was sent to <strong>{user.email}</strong>.
        </p>
        <div style={{ marginBottom: '0.5rem' }}>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            maxLength={6}
            style={{ fontSize: '1.5rem', textAlign: 'center', letterSpacing: '8px', padding: '10px', width: '200px', border: '2px solid #cbd5e0', borderRadius: '8px' }}
          />
        </div>
        {codeError && <p style={{ color: '#e53e3e', fontSize: '0.9rem', marginBottom: '0.75rem' }}>{codeError}</p>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <button onClick={handleVerifyCode} disabled={verifying || code.length !== 6}
            style={{ background: '#2c5282', color: 'white', padding: '10px 20px', border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '1rem' }}>
            {verifying ? 'Verifying...' : 'Verify'}
          </button>
          <button onClick={handleResend} disabled={resent}
            style={{ background: 'transparent', color: '#2c5282', padding: '10px 20px', border: '1px solid #2c5282', borderRadius: '6px', cursor: 'pointer', fontSize: '0.9rem' }}>
            {resent ? 'Code Sent!' : 'Resend Code'}
          </button>
          <p style={{ color: '#888', fontSize: '0.85rem', margin: '0' }}>
            Check your spam/junk folder if you don't see it.
          </p>
          <button onClick={logout}
            style={{ background: 'transparent', color: '#999', padding: '8px 20px', border: 'none', cursor: 'pointer', fontSize: '0.85rem' }}>
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

function PendingApproval() {
  const { logout } = useAuth();
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f7fafc', padding: '20px' }}>
      <div style={{ maxWidth: '460px', textAlign: 'center', background: 'white', padding: '2rem', borderRadius: '12px', boxShadow: '0 4px 14px rgba(0,0,0,0.08)' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>⏳</div>
        <h2 style={{ margin: '0 0 0.75rem', color: '#2c5282' }}>Account pending approval</h2>
        <p style={{ color: '#555', lineHeight: 1.5 }}>
          Thanks for requesting an account! This app is run by one person and each request is
          reviewed by hand, so access isn&apos;t automatic. You&apos;ll be able to sign in once it&apos;s
          approved — usually within a day or two.
        </p>
        <p style={{ color: '#888', fontSize: '0.9rem' }}>
          Questions? Email <a href="mailto:robdorsett@gmail.com" style={{ color: '#2c5282' }}>robdorsett@gmail.com</a>.
        </p>
        <button onClick={logout}
          style={{ background: 'transparent', color: '#999', padding: '8px 20px', border: 'none', cursor: 'pointer', fontSize: '0.85rem', marginTop: '0.5rem' }}>
          Sign Out
        </button>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, userProfile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <div className="loading">Loading...</div>;
  }

  if (!user) {
    // Links in intake emails land here signed out: come back to that page after signing in.
    const next = safeNext(location.pathname + location.search);
    return <Navigate to={next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`} />;
  }

  if (!user.emailVerified) {
    return <EmailVerifyGate />;
  }

  // Public self-signups sit here until an admin approves (approved:false). Anything else
  // — invited counselees (approved:true) and all pre-existing users (no field) — passes.
  if (userProfile && userProfile.approved === false) {
    return <PendingApproval />;
  }

  return children;
}

function AuthenticatedLayout({ children }) {
  const location = useLocation();
  const contentRef = useRef(null);

  // Sign out after 30 min idle (on by default; user can disable in Settings).
  useIdleLogout();

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <TopHeader />
      <div className="app-content" ref={contentRef}>
        {children}
      </div>
      <BottomNav />
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/tos" element={<TermsOfService />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/sms-optin" element={<SmsOptIn />} />
          <Route path="/intake" element={<ProtectedRoute><Suspense fallback={<div className="loading">Loading...</div>}><IntakePage /></Suspense></ProtectedRoute>} />
          <Route path="/intake/view/:counseleeId/:docId" element={<ProtectedRoute><Suspense fallback={<div className="loading">Loading...</div>}><IntakePrint /></Suspense></ProtectedRoute>} />
          {/* old preview links (/intake/pdi, /intake/flow) */}
          <Route path="/intake/*" element={<Navigate to="/intake" replace />} />
          <Route
            path="/heart-journal"
            element={
              <ProtectedRoute>
                <AuthenticatedLayout>
                  <HeartJournalRoute />
                </AuthenticatedLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/think-list"
            element={
              <ProtectedRoute>
                <AuthenticatedLayout>
                  <ThinkListRoute />
                </AuthenticatedLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/journaling"
            element={
              <ProtectedRoute>
                <AuthenticatedLayout>
                  <JournalingRoute />
                </AuthenticatedLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <AuthenticatedLayout>
                  <SettingsPage />
                </AuthenticatedLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AuthenticatedLayout>
                  <UnifiedDashboard />
                </AuthenticatedLayout>
              </ProtectedRoute>
            }
          />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
