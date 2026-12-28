import React, { useEffect, useRef, useState } from 'react';
import { X, Smartphone, Mail, ShieldCheck, KeyRound, UserPlus } from 'lucide-react';
import { apiFetch } from '../Services/api.ts';
import { useApp } from '../Context/AppContext.tsx';
import type { UserProfile } from '../Services/types.ts';

type AuthTab = 'otp' | 'google' | 'register' | 'password';

type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityApi = {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: 'popup' | 'redirect';
  }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
};

function getGoogleIdentity(): GoogleIdentityApi | undefined {
  const win = window as unknown as { google?: { accounts?: { id?: GoogleIdentityApi } } };
  return win.google?.accounts?.id;
}

function loadGoogleIdentityScript(): Promise<void> {
  if (getGoogleIdentity()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-jt-google-gis]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Unable to load Google Sign-In. Please try again.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.jtGoogleGis = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load Google Sign-In. Please try again.'));
    document.head.appendChild(script);
  });
}

export const AuthModal: React.FC = () => {
  const { authModalOpen, closeAuthModal, completeAuthSuccess, setSessionUser, currentLang, integrations, t } = useApp();
  const otpUnavailable = import.meta.env.PROD && !integrations.smsConfigured;
  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const googleOAuthReady = integrations.googleOAuthConfigured && Boolean(googleClientId);
  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const [googleScriptError, setGoogleScriptError] = useState('');
  const [tab, setTab] = useState<AuthTab>(() => (otpUnavailable ? 'password' : 'otp'));
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpPreview, setOtpPreview] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [forgotMode, setForgotMode] = useState(false);
  const [resetPhone, setResetPhone] = useState('');
  const [resetOtpSent, setResetOtpSent] = useState(false);
  const [resetOtpPreview, setResetOtpPreview] = useState('');
  const [resetOtpCode, setResetOtpCode] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [registerConsent, setRegisterConsent] = useState(false);

  const handleGoogleCredential = async (credential: string | undefined) => {
    if (!credential) {
      setError('Google did not return a sign-in token. Please try again.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken: credential, preferredLang: currentLang }),
      });
      setSessionUser(res.token, res.user);
      completeAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authModalOpen || tab !== 'google' || !googleOAuthReady || !googleClientId) return;
    let cancelled = false;
    setGoogleScriptError('');
    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !googleButtonRef.current) return;
        const googleIdentity = getGoogleIdentity();
        if (!googleIdentity) throw new Error('Google Sign-In is unavailable in this browser. Please try again.');
        googleIdentity.initialize({
          client_id: googleClientId,
          ux_mode: 'popup',
          callback: (response) => {
            void handleGoogleCredential(response.credential);
          },
        });
        googleButtonRef.current.innerHTML = '';
        googleIdentity.renderButton(googleButtonRef.current, {
          theme: 'outline',
          size: 'large',
          width: '100%',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setGoogleScriptError(err instanceof Error ? err.message : 'Unable to load Google Sign-In. Please try again.');
        }
      });
    return () => {
      cancelled = true;
    };
    // handleGoogleCredential is intentionally recreated with the current language/session handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authModalOpen, tab, googleOAuthReady, googleClientId, currentLang]);

  if (!authModalOpen) return null;

  const switchTab = (nextTab: AuthTab) => {
    setTab(nextTab);
    setError('');
    setSuccessMsg('');
    setForgotMode(false);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; otpPreview?: string }>('/api/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      setOtpSent(true);
      if (res.otpPreview) setOtpPreview(res.otpPreview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, code: otpCode, name: name || undefined, preferredLang: currentLang }),
      });
      setSessionUser(res.token, res.user);
      completeAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ email, name, preferredLang: currentLang }),
      });
      setSessionUser(res.token, res.user);
      completeAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!registerConsent) {
      setError('Please tick the box confirming acceptance of the Terms & Conditions and Privacy Policy.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          phone,
          email,
          password,
          preferredLang: currentLang,
          policyConsentAccepted: true,
        }),
      });
      setSessionUser(res.token, res.user);
      completeAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setSessionUser(res.token, res.user);
      completeAuthSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSendResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; otpPreview?: string }>('/api/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone: resetPhone }),
      });
      setResetOtpSent(true);
      if (res.otpPreview) setResetOtpPreview(res.otpPreview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send password reset OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string }>('/api/auth/password/reset', {
        method: 'POST',
        body: JSON.stringify({
          phone: resetPhone,
          code: resetOtpCode,
          newPassword: resetNewPassword,
        }),
      });
      setForgotMode(false);
      setResetOtpSent(false);
      setResetOtpCode('');
      setResetOtpPreview('');
      setResetNewPassword('');
      setIdentifier(resetPhone);
      setPassword('');
      setSuccessMsg(res.message || 'Password updated successfully. Please sign in.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="jt-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="jt-auth-modal">
        <div className="jt-auth-banner">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="jt-brand-mark !h-10 !w-10 !flex-[0_0_40px]">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <span className="jt-kicker !text-[#FFC400]">Secure Passenger Access</span>
                <h2 id="auth-modal-title" className="mt-1">
                  {t('signIn', 'Sign In')}
                </h2>
                <p>
                  {t('loginToConfirm', 'Sign in to your account to confirm your seat reservation.')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeAuthModal}
              aria-label="Close sign in dialog"
              className="jt-modal-close shrink-0"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="jt-auth-body">
        <div className="jt-auth-tabs">
          <button
            type="button"
            onClick={() => switchTab('otp')}
            className={`jt-auth-tab ${tab === 'otp' ? 'is-active' : ''}`}
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0" />
            OTP
          </button>
          <button
            type="button"
            onClick={() => switchTab('google')}
            className={`jt-auth-tab ${tab === 'google' ? 'is-active' : ''}`}
          >
            <Mail className="h-3.5 w-3.5 shrink-0" />
            Google
          </button>
          <button
            type="button"
            onClick={() => switchTab('register')}
            className={`jt-auth-tab ${tab === 'register' ? 'is-active' : ''}`}
          >
            <UserPlus className="h-3.5 w-3.5 shrink-0" />
            New
          </button>
          <button
            type="button"
            onClick={() => switchTab('password')}
            className={`jt-auth-tab ${tab === 'password' ? 'is-active' : ''}`}
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            Password
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
            {successMsg}
          </div>
        )}

        {tab === 'otp' && (
          <form onSubmit={otpSent ? handleVerifyOtp : handleSendOtp} className="mt-3.5 space-y-3">
            <div>
              <label className="jt-form-label">Mobile Number (10 digits)</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={otpSent}
                placeholder="9876543210"
                className="jt-field"
              />
            </div>

            {!otpSent && (
              <div>
                <label className="jt-form-label">Your Name (for new users)</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter full name"
                  className="jt-field"
                />
              </div>
            )}

            {otpSent && (
              <div>
                <div className="flex items-center justify-between">
                  <label className="jt-form-label">Enter 6-Digit OTP</label>
                  <button
                    type="button"
                    onClick={() => { setOtpSent(false); setOtpCode(''); setOtpPreview(''); }}
                    className="text-xs font-bold text-[#0756C9] hover:underline"
                  >
                    Change Number
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="6-digit code"
                  className="jt-field font-mono tracking-widest"
                />
                {otpPreview && (
                  <p className="mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-900">
                    Local SMS Sandbox OTP: <strong className="font-mono">{otpPreview}</strong>
                  </p>
                )}
              </div>
            )}

            {otpUnavailable && !otpSent && (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <p>Mobile OTP is not configured on this deployment. Please use Password sign-in or create a new account.</p>
                <button
                  type="button"
                  onClick={() => switchTab('password')}
                  className="mt-1.5 font-bold text-[#0756C9] hover:underline"
                >
                  Use Password Instead
                </button>
              </div>
            )}

            {!integrations.smsConfigured && !otpUnavailable && !otpSent && (
              <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                Local SMS sandbox active. Configure <code className="font-mono">SMS_WEBHOOK_URL</code> for live carrier SMS.
              </p>
            )}

            <button
              type="submit"
              disabled={loading || otpUnavailable}
              className="jt-btn jt-btn-yellow jt-btn-block min-h-[48px] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Please wait...' : otpUnavailable ? 'OTP Sign-In Unavailable' : otpSent ? 'Verify OTP & Continue' : 'Send OTP'}
            </button>
          </form>
        )}

        {tab === 'google' && (
          import.meta.env.PROD ? (
            <div className="mt-3.5 space-y-3">
              {!integrations.googleOAuthConfigured ? (
                <>
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Google sign-in is not configured on this deployment. Please use Password sign-in or create a new account.
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab('password')}
                    className="jt-btn jt-btn-navy jt-btn-block min-h-[48px]"
                  >
                    Sign In with Password Instead
                  </button>
                </>
              ) : !googleClientId ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Google sign-in is not ready on this frontend deployment. Please use Password sign-in or contact support.
                </div>
              ) : (
                <>
                  <div ref={googleButtonRef} className="min-h-[44px] w-full overflow-hidden rounded-md" />
                  {googleScriptError && (
                    <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
                      {googleScriptError}
                    </div>
                  )}
                  {loading && <p className="text-center text-xs font-medium text-slate-500">Signing in with Google...</p>}
                </>
              )}
            </div>
          ) : (
            <form onSubmit={handleGoogleSignIn} className="mt-3.5 space-y-3">
              {!integrations.googleOAuthConfigured && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Google Sign-In Sandbox (customer accounts only; configure GOOGLE_CLIENT_ID for live OAuth).
                </div>
              )}
              <div>
                <label className="jt-form-label">Google Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="jt-field"
                />
              </div>
              <div>
                <label className="jt-form-label">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your Google profile name"
                  className="jt-field"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="jt-btn jt-btn-outline jt-btn-block min-h-[48px]"
              >
                <ShieldCheck className="h-4 w-4 text-blue-700" />
                {loading ? 'Signing in...' : 'Continue with Google Account'}
              </button>
            </form>
          )
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegister} className="mt-3.5 space-y-3">
            <div>
              <label className="jt-form-label">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter full name"
                className="jt-field"
              />
            </div>
            <div>
              <label className="jt-form-label">Mobile Number</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="jt-field"
              />
            </div>
            <div>
              <label className="jt-form-label">Email (optional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="passenger@example.com"
                className="jt-field"
              />
            </div>
            <div>
              <label className="jt-form-label">Create Strong Password (8+ chars)</label>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8+ chars (A-Z, a-z, 0-9)"
                className="jt-field"
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                Use at least 8 characters including uppercase, lowercase, and a number.
              </p>
            </div>
            <label className="flex cursor-pointer select-none items-start gap-2.5 rounded-xl border border-[#d5e2f4] bg-[#f7faff] p-3 text-xs leading-relaxed text-slate-700">
              <input
                type="checkbox"
                checked={registerConsent}
                onChange={(e) => setRegisterConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-400 text-blue-800 shrink-0"
              />
              <span>
                I confirm I am 18+ years old and agree to the Jharkhand Tourist{' '}
                <strong className="text-slate-900">Terms &amp; Conditions</strong> and{' '}
                <strong className="text-slate-900">Privacy Policy</strong> for passenger ticketing and account security.
              </span>
            </label>
            <button
              type="submit"
              disabled={loading || !registerConsent}
              className="jt-btn jt-btn-yellow jt-btn-block min-h-[48px]"
            >
              {loading ? 'Creating Account...' : 'Create Customer Account'}
            </button>
          </form>
        )}

        {tab === 'password' && !forgotMode && (
          <form onSubmit={handlePasswordLogin} className="mt-3.5 space-y-3">
            <div>
              <label className="jt-form-label">Email or Mobile Number</label>
              <input
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com or 9876543210"
                className="jt-field"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="jt-form-label">Password</label>
                <button
                  type="button"
                  disabled={otpUnavailable}
                  onClick={() => {
                    setForgotMode(true);
                    setError('');
                    setSuccessMsg('');
                    setResetOtpSent(false);
                    setResetOtpCode('');
                    setResetOtpPreview('');
                    setResetNewPassword('');
                    if (/^\d{10}$/.test(identifier.replace(/\D/g, '').slice(-10))) {
                      setResetPhone(identifier.replace(/\D/g, '').slice(-10));
                    }
                  }}
                  title={otpUnavailable ? 'Password reset via OTP is not configured on this deployment.' : undefined}
                  className="min-h-[32px] text-xs font-bold text-[#0756C9] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Forgot Password? Reset via OTP
                </button>
              </div>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="jt-field"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="jt-btn jt-btn-navy jt-btn-block min-h-[48px]"
            >
              {loading ? 'Signing in...' : 'Sign In with Password'}
            </button>
          </form>
        )}

        {tab === 'password' && forgotMode && (
          <form onSubmit={resetOtpSent ? handleResetPasswordSubmit : handleSendResetOtp} className="mt-3.5 space-y-3">
            {otpUnavailable && (
              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Password reset via OTP is not configured on this deployment. Please contact support for account recovery.
              </p>
            )}
            <div className="jt-policy-box flex items-center justify-between gap-2">
              <span>Reset passenger password with 6-digit OTP verification</span>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError('');
                }}
                className="shrink-0 font-bold text-[#0756C9] hover:underline"
              >
                Back to Login
              </button>
            </div>
            <div>
              <label className="jt-form-label">Registered Mobile Number (10 digits)</label>
              <input
                type="tel"
                required
                disabled={resetOtpSent}
                value={resetPhone}
                onChange={(e) => setResetPhone(e.target.value)}
                placeholder="9876543210"
                className="jt-field"
              />
            </div>

            {resetOtpSent && (
              <>
                <div>
                  <div className="flex items-center justify-between">
                    <label className="jt-form-label">Enter 6-Digit OTP</label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetOtpSent(false);
                        setResetOtpCode('');
                        setResetOtpPreview('');
                      }}
                      className="text-xs font-bold text-[#0756C9] hover:underline"
                    >
                      Change Number
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={resetOtpCode}
                    onChange={(e) => setResetOtpCode(e.target.value)}
                    placeholder="6-digit OTP code"
                    className="jt-field font-mono tracking-widest"
                  />
                  {resetOtpPreview && (
                    <p className="mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-900">
                      Local SMS Sandbox OTP: <strong className="font-mono">{resetOtpPreview}</strong>
                    </p>
                  )}
                </div>
                <div>
                  <label className="jt-form-label">New Strong Password (8+ chars)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="8+ chars (A-Z, a-z, 0-9)"
                    className="jt-field"
                  />
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                    Must contain uppercase, lowercase, and a number. Staff/admin accounts cannot reset via public OTP.
                  </p>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading || otpUnavailable}
              className="jt-btn jt-btn-yellow jt-btn-block min-h-[48px] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? 'Please wait...' : resetOtpSent ? 'Verify OTP & Update Password' : 'Send Password Reset OTP'}
            </button>
          </form>
        )}
        </div>
      </div>
    </div>
  );
};
