"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import API from "../../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", password: "" });
  const [mode, setMode] = useState("password");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  function finishSignIn(userData) {
    localStorage.setItem("token", userData.token);
    localStorage.setItem("role", userData.role);

    const destinations = {
      super_admin: "/admin",
      project_manager: "/manager",
      team_lead: "/team-lead",
      employee: "/employee",
    };
    const destination = destinations[userData.role];
    if (destination) router.push(destination);
  }

  const login = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setNoticeMessage("");
    setIsSubmitting(true);

    try {
      const res = await API.post("/login", form);
      finishSignIn(res.data);
    } catch (err) {
      if (!err?.response) {
        setErrorMessage("The login service is unavailable. Please try again shortly.");
      } else if (err.response.status === 401) {
        setErrorMessage("That email and password combination isn’t recognized.");
      } else {
        setErrorMessage(err.response.data?.message || `Sign-in failed (HTTP ${err.response.status}). Please try again.`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  async function requestCode(event) {
    event.preventDefault();
    setErrorMessage("");
    setNoticeMessage("");
    setIsSubmitting(true);
    try {
      const response = await API.post("/login/code", { email: form.email });
      setCodeSent(true);
      setNoticeMessage(response.data.message);
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "Unable to send a one-time code.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    setErrorMessage("");
    setNoticeMessage("");
    setIsSubmitting(true);
    try {
      const response = await API.post("/login/verify-code", { email: form.email, code });
      finishSignIn(response.data);
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "The code could not be verified.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setCode("");
    setCodeSent(false);
    setErrorMessage("");
    setNoticeMessage("");
  }

  return (
    <main className="login-shell">
      <div className="login-backdrop-orb login-backdrop-orb--one" aria-hidden="true" />
      <div className="login-backdrop-orb login-backdrop-orb--two" aria-hidden="true" />

      <div className="login-card">
        <section className="login-showcase" aria-label="People and performance">
          <div className="login-brand">
            <span className="login-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 32 32" fill="none">
                <path d="M5 22.5 13 14l5.2 5.2L27 9" />
                <path d="M19.5 9H27v7.5" />
              </svg>
            </span>
            <span className="login-brand-copy">
              <strong>pms</strong>
              <small>PEOPLE &amp; PERFORMANCE</small>
            </span>
          </div>

          <div className="login-showcase-content">
            <p className="login-eyebrow">
              <span className="login-status-dot" />
              PERFORMANCE, WITH PURPOSE
            </p>
            <h1>
              Make every
              <br />
              <span>moment matter.</span>
            </h1>
            <p className="login-showcase-description">
              A clearer view of progress starts with a better conversation.
              Bring goals, feedback, and growth together in one place.
            </p>

            <div className="login-feature-list">
              <div className="login-feature">
                <span className="login-feature-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M5 19V5m0 14h14M8 15l3-4 3 2 5-6" />
                    <path d="M16 7h3v3" />
                  </svg>
                </span>
                <span>Turn goals into meaningful progress</span>
              </div>
              <div className="login-feature">
                <span className="login-feature-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
                    <path d="m9.5 12 1.7 1.7 3.6-3.6" />
                  </svg>
                </span>
                <span>Make feedback part of everyday growth</span>
              </div>
            </div>
          </div>

        </section>

        <section className="login-form-panel" aria-labelledby="login-heading">
          <div className="login-form-content">
            <div className="login-form-heading">
              <p className="login-form-kicker">YOUR WORKSPACE</p>
              <h2 id="login-heading">{mode === "password" ? "Welcome back" : "Sign in with email code"}</h2>
              <p>{mode === "password" ? "Sign in with your work account to continue." : "We’ll email a one-time code to your account."}</p>
            </div>

            <form className="login-form" onSubmit={mode === "password" ? login : codeSent ? verifyCode : requestCode}>
              <div className="login-field">
                <label htmlFor="login-email">Work email</label>
                <div className="login-input-wrap">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
                    <path d="m5 7 7 5.5L19 7" />
                  </svg>
                  <input
                    id="login-email"
                    type="email"
                    name="email"
                    placeholder="you@company.com"
                    autoComplete="username"
                    value={form.email}
                    onChange={(event) => {
                      setForm({ ...form, email: event.target.value });
                      setErrorMessage("");
                      setNoticeMessage("");
                      setCode("");
                      setCodeSent(false);
                    }}
                    required
                  />
                </div>
              </div>

              {mode === "password" ? (
                <div className="login-field">
                  <div className="login-label-row">
                    <label htmlFor="login-password">Password</label>
                    <span className="login-password-hint">Keep it private</span>
                  </div>
                  <div className="login-input-wrap">
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <rect x="4.5" y="10" width="15" height="10" rx="2.5" />
                      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v2" />
                    </svg>
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      value={form.password}
                      onChange={(event) => {
                        setForm({ ...form, password: event.target.value });
                        setErrorMessage("");
                      }}
                      required
                    />
                    <button
                      className="login-visibility-button"
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                    >
                      {showPassword ? (
                        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="m3 3 18 18M10.6 10.7a2 2 0 0 0 2.7 2.7" />
                          <path d="M9.9 5.2A10.7 10.7 0 0 1 12 5c5.5 0 9 7 9 7a14.5 14.5 0 0 1-3.1 3.9M6.2 6.3C3.9 8 3 12 3 12s3.5 7 9 7c1.2 0 2.3-.3 3.2-.8" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                          <path d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7Z" />
                          <circle cx="12" cy="12" r="2.5" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              ) : codeSent ? (
                <div className="login-field">
                  <label htmlFor="login-code">One-time code</label>
                  <div className="login-input-wrap">
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
                      <path d="M7 10h.01M12 10h.01M17 10h.01M7 14h.01M12 14h.01M17 14h.01" />
                    </svg>
                    <input
                      id="login-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      placeholder="Enter the 6-digit code"
                      value={code}
                      onChange={(event) => {
                        setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                        setErrorMessage("");
                      }}
                      required
                    />
                  </div>
                </div>
              ) : (
                <p className="login-code-help">If email-code sign-in is enabled for this account, we’ll send a code to the address above.</p>
              )}

              {errorMessage && (
                <p className="login-error" role="alert">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="10" cy="10" r="7.5" />
                    <path d="M10 6.5v4m0 3h.01" />
                  </svg>
                  {errorMessage}
                </p>
              )}
              {noticeMessage && <p className="login-notice" role="status">{noticeMessage}</p>}

              <button
                className="login-submit"
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
              >
                <span>
                  {isSubmitting
                    ? mode === "password" ? "Signing in..." : codeSent ? "Verifying code..." : "Sending code..."
                    : mode === "password" ? "Sign in to workspace" : codeSent ? "Verify code and sign in" : "Email me a code"}
                </span>
                {!isSubmitting && (
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                )}
              </button>
              {mode === "otp" && codeSent && (
                <button className="login-mode-button" type="button" onClick={requestCode} disabled={isSubmitting}>
                  Resend code
                </button>
              )}
              <button
                className="login-mode-button"
                type="button"
                onClick={() => changeMode(mode === "password" ? "otp" : "password")}
                disabled={isSubmitting}
              >
                {mode === "password" ? "Sign in with a one-time email code" : "Use password instead"}
              </button>
            </form>

            <div className="login-form-footer">
              <span className="login-security-icon" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none">
                  <rect x="4" y="8.5" width="12" height="9" rx="2" />
                  <path d="M6.5 8.5V6a3.5 3.5 0 0 1 7 0v2.5m-3.5 3v2" />
                </svg>
              </span>
              <span>Your account is protected with secure sign-in.</span>
            </div>
          </div>

          <p className="login-help">
            Need access? <span>Contact your system administrator.</span>
          </p>
        </section>
      </div>
      <p className="login-copyright">© 2026 PMS · People &amp; Performance</p>
    </main>
  );
}
