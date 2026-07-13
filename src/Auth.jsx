import { useState } from 'react';
import ThreeBackground from './ThreeBackground.jsx';
import { Crown, Eye, EyeOff, TrendingUp, Shield, Zap, BarChart3 } from 'lucide-react';
import { signUpUser, signInUser } from './supabaseService';
import { supabase } from './supabaseClient';

const SESSION_KEY = 'trk_session_v1';

export const getSession = () => {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); }
  catch { return null; }
};
export const clearSession = () => localStorage.removeItem(SESSION_KEY);

// ── Feature highlights shown on the left panel ──────────────────────────
const FEATURES = [
  { icon: BarChart3, label: 'Live Trade Journal', desc: 'Log, track & analyse every execution in real time.' },
  { icon: TrendingUp, label: '3D Replay & Analytics', desc: 'Visualise trades with Three.js price-path replay.' },
  { icon: Shield,     label: 'Prop Firm Sync',   desc: 'Import MT5 reports or sync via Cloud API directly.' },
  { icon: Zap,        label: 'Smart Risk Rules',  desc: 'Auto-enforce drawdown limits and daily safeguards.' },
];

export default function Auth({ onAuthSuccess }) {
  const [mode, setMode]               = useState('login'); // 'login' | 'signup'
  const [name, setName]               = useState('');
  const [email, setEmail]             = useState('');
  const [password, setPassword]       = useState('');
  const [showPw, setShowPw]           = useState(false);
  const [error, setError]             = useState('');
  const [loading, setLoading]         = useState(false);
  const [forgotMode, setForgotMode]   = useState(false);
  const [resetSent, setResetSent]     = useState(false);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState('');

  const validate = () => {
    if (!email.trim())    return 'Email is required.';
    if (!/\S+@\S+\.\S+/.test(email)) return 'Enter a valid email address.';
    if (password.length < 6) return 'Password must be at least 6 characters.';
    if (mode === 'signup' && !name.trim()) return 'Full name is required.';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const err = validate();
    if (err) { setError(err); return; }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const session = await signUpUser(email, password, name);
        if (session) {
          localStorage.setItem(SESSION_KEY, JSON.stringify(session));
          onAuthSuccess(session);
        } else {
          // No session means Supabase requires email confirmation
          setVerifyEmail(email);
          setPendingVerification(true);
        }
      } else {
        const session = await signInUser(email, password);
        if (session) {
          localStorage.setItem(SESSION_KEY, JSON.stringify(session));
          onAuthSuccess(session);
        } else {
          setError('Session could not be established.');
        }
      }
    } catch (err) {
      console.error(err);
      setError(err.message || 'An error occurred during authentication.');
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    setMode(m => m === 'login' ? 'signup' : 'login');
    setError(''); setName(''); setEmail(''); setPassword('');
    setForgotMode(false); setResetSent(false);
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      if (resetError) throw resetError;
      setResetSent(true);
    } catch (err) {
      setError(err.message || 'Failed to send reset link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">
      {/* Immersive candlestick background */}
      <ThreeBackground particleCount={100} opacity={0.9} />

      <div className="auth-layout">
        {/* ── Left Panel — branding & features ── */}
        <div className="auth-left">
          <div className="auth-brand">
            <div className="auth-brand-logo"><Crown size={28} color="#fff" /></div>
            <div>
              <h1 className="auth-brand-name">Trading Tracker Pro</h1>
              <p className="auth-brand-tag">Institutional-grade journal for funded traders</p>
            </div>
          </div>

          <div className="auth-features">
            {FEATURES.map(({ icon: Icon, label, desc }) => (
              <div key={label} className="auth-feature-item">
                <div className="auth-feature-icon"><Icon size={18} /></div>
                <div>
                  <div className="auth-feature-label">{label}</div>
                  <div className="auth-feature-desc">{desc}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="auth-left-footer">
            <span className="auth-badge">🔒 Local-first &amp; Private</span>
            <span className="auth-badge">⚡ Zero server latency</span>
            <span className="auth-badge">🏆 Prop firm ready</span>
          </div>
        </div>

        {/* ── Right Panel — form ── */}
        <div className="auth-right">
          <div className="auth-card glass-card">

            {/* ── Feature 2: Email Verification Banner ── */}
            {pendingVerification ? (
              <div className="auth-verify-card">
                <div className="auth-verify-title">✉️ Verify Your Email</div>
                <p className="auth-verify-body">
                  We sent a confirmation link to <strong>{verifyEmail}</strong>. Check your
                  inbox and click the link to activate your account, then sign in below.
                </p>
                <button
                  type="button"
                  className="btn btn-primary auth-submit-btn"
                  onClick={() => {
                    setPendingVerification(false);
                    setMode('login');
                    setEmail(verifyEmail);
                    setPassword('');
                    setError('');
                  }}
                >
                  I've Confirmed — Sign In Now
                </button>
              </div>
            ) : forgotMode ? (
              /* ── Feature 1: Forgot Password Flow ── */
              <>
                <div className="auth-card-header">
                  <h2>Reset Password</h2>
                  <p className="auth-card-sub">Enter your email and we'll send a reset link.</p>
                </div>

                {resetSent ? (
                  <div className="auth-reset-success">
                    ✅ Password reset email sent! Check your inbox.
                  </div>
                ) : (
                  <form onSubmit={handleForgotPassword} className="auth-form" noValidate>
                    <div className="auth-field">
                      <label htmlFor="auth-reset-email">Email Address</label>
                      <input
                        id="auth-reset-email"
                        type="email"
                        className="form-control"
                        placeholder="you@example.com"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        autoComplete="email"
                      />
                    </div>

                    {error && (
                      <div className="auth-error">
                        <span>⚠</span> {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="btn btn-primary auth-submit-btn"
                      disabled={loading}
                    >
                      {loading ? <span className="auth-spinner"></span> : '→ Send Reset Link'}
                    </button>
                  </form>
                )}

                <div className="auth-switch" style={{ marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="auth-link"
                    onClick={() => { setForgotMode(false); setResetSent(false); setError(''); setEmail(''); }}
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </>
            ) : (
              /* ── Normal Login / Signup Form ── */
              <>
                <div className="auth-card-header">
                  <h2>{mode === 'login' ? 'Welcome back' : 'Create account'}</h2>
                  <p className="auth-card-sub">
                    {mode === 'login'
                      ? 'Sign in to access your trading journal'
                      : 'Start tracking smarter today — it\'s free'}
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="auth-form" noValidate>
                  {mode === 'signup' && (
                    <div className="auth-field">
                      <label htmlFor="auth-name">Full Name</label>
                      <input
                        id="auth-name"
                        type="text"
                        className="form-control"
                        placeholder="e.g. Alex Morgan"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        autoComplete="name"
                      />
                    </div>
                  )}

                  <div className="auth-field">
                    <label htmlFor="auth-email">Email Address</label>
                    <input
                      id="auth-email"
                      type="email"
                      className="form-control"
                      placeholder="you@example.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </div>

                  <div className="auth-field">
                    <label htmlFor="auth-password">Password</label>
                    <div className="auth-pw-wrapper">
                      <input
                        id="auth-password"
                        type={showPw ? 'text' : 'password'}
                        className="form-control"
                        placeholder={mode === 'signup' ? 'Minimum 6 characters' : '••••••••••••'}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      />
                      <button
                        type="button"
                        className="auth-pw-toggle"
                        onClick={() => setShowPw(v => !v)}
                        tabIndex={-1}
                        aria-label={showPw ? 'Hide password' : 'Show password'}
                      >
                        {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  {/* Forgot password link — login mode only */}
                  {mode === 'login' && (
                    <div style={{ textAlign: 'right', marginBottom: '0.25rem' }}>
                      <button
                        type="button"
                        className="auth-link"
                        style={{ fontSize: '0.78rem' }}
                        onClick={() => { setForgotMode(true); setError(''); }}
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}

                  {error && (
                    <div className="auth-error">
                      <span>⚠</span> {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="btn btn-primary auth-submit-btn"
                    disabled={loading}
                  >
                    {loading
                      ? <span className="auth-spinner"></span>
                      : mode === 'login' ? '→ Sign In' : '→ Create Account'}
                  </button>
                </form>

                <div className="auth-divider"><span>or</span></div>

                <div className="auth-switch">
                  {mode === 'login' ? (
                    <>Don't have an account?{' '}
                      <button type="button" className="auth-link" onClick={switchMode}>Create one free</button>
                    </>
                  ) : (
                    <>Already have an account?{' '}
                      <button type="button" className="auth-link" onClick={switchMode}>Sign in</button>
                    </>
                  )}
                </div>

                <p className="auth-privacy">
                  🔒 All data is stored locally on your device. Nothing is sent to any server.
                </p>
              </>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
