"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import API from "../../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", password: "" });
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const login = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setIsSubmitting(true);

    try {
      const res = await API.post("/login", form);

      localStorage.setItem("token", res.data.token);
      localStorage.setItem("role", res.data.role);

      const destinations = {
        super_admin: "/admin",
        project_manager: "/manager",
        team_lead: "/team-lead",
        employee: "/employee",
      };
      const destination = destinations[res.data.role];
      if (destination) router.push(destination);
    } catch (err) {
      if (!err?.response) {
        setErrorMessage("The login service is unavailable. Please try again shortly.");
      } else if (err.response.status === 401) {
        setErrorMessage("That email and password combination isn’t recognized.");
      } else {
        setErrorMessage(`Sign-in failed (HTTP ${err.response.status}). Please try again.`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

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
              <h2 id="login-heading">Welcome back</h2>
              <p>Sign in with your work account to continue.</p>
            </div>

            <form className="login-form" onSubmit={login}>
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
                    }}
                    required
                  />
                </div>
              </div>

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

              {errorMessage && (
                <p className="login-error" role="alert">
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="10" cy="10" r="7.5" />
                    <path d="M10 6.5v4m0 3h.01" />
                  </svg>
                  {errorMessage}
                </p>
              )}

              <button
                className="login-submit"
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
              >
                <span>{isSubmitting ? "Signing in..." : "Sign in to workspace"}</span>
                {!isSubmitting && (
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                )}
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
