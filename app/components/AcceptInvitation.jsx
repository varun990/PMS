"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import API from "../lib/api";

const roleLabels = {
  super_admin: "Super Admin",
  project_manager: "Project Manager",
  team_lead: "Team Lead",
  employee: "Employee",
};

const destinations = {
  super_admin: "/admin",
  project_manager: "/manager",
  team_lead: "/team-lead",
  employee: "/employee",
};

export default function AcceptInvitation({ token }) {
  const router = useRouter();
  const [invitation, setInvitation] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    API.get(`/invitations/${encodeURIComponent(token)}`)
      .then((response) => {
        if (active) setInvitation(response.data.invitation);
      })
      .catch((error) => {
        if (active) setErrorMessage(error.response?.data?.message || "This invitation is unavailable.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  async function sendCode() {
    setErrorMessage("");
    setNotice("");
    setIsSendingCode(true);
    try {
      await API.post("/invitations/code", { token });
      setCodeSent(true);
      setNotice(`A one-time code was sent to ${invitation.email}. It expires in 10 minutes.`);
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "Unable to send a sign-in code.");
    } finally {
      setIsSendingCode(false);
    }
  }

  async function acceptInvitation(event) {
    event.preventDefault();
    setErrorMessage("");
    setNotice("");
    if (!/^\d{6}$/.test(code)) {
      setErrorMessage("Enter the six-digit code from your email.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await API.post("/invitations/accept", { token, code });
      localStorage.setItem("token", response.data.token);
      localStorage.setItem("role", response.data.role);
      router.replace(destinations[response.data.role] || "/login");
    } catch (error) {
      setErrorMessage(error.response?.data?.message || "Unable to verify this invitation.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="workspace-invitation-shell">
      <section className="workspace-panel workspace-invitation-card" aria-labelledby="invitation-heading">
        <p className="workspace-eyebrow">PMS WORKSPACE INVITATION</p>
        <h1 id="invitation-heading">{isLoading ? "Checking your invitation..." : invitation ? "Verify your invitation" : "Invitation unavailable"}</h1>
        {isLoading ? (
          <span className="workspace-spinner" aria-label="Loading invitation" />
        ) : invitation ? (
          <>
            <p className="workspace-invitation-intro">
              Welcome, <strong>{invitation.name}</strong>. You are invited to join as a <strong>{roleLabels[invitation.role]}</strong>.
            </p>
            <p className="workspace-invitation-email">{invitation.email}</p>
            {codeSent ? (
              <form className="workspace-invitation-form" onSubmit={acceptInvitation}>
                <p className="workspace-invitation-intro">Enter the six-digit code sent to your email to sign in and accept this invitation.</p>
                <label className="workspace-field" htmlFor="invitation-code">
                  One-time code
                  <input
                    id="invitation-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                </label>
                {notice && <p className="workspace-empty-inline" role="status">{notice}</p>}
                {errorMessage && <p className="workspace-alert workspace-alert--error" role="alert">{errorMessage}</p>}
                <button
                  className="workspace-button workspace-button--primary workspace-invitation-submit"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Verifying code..." : "Verify code and continue"}
                </button>
                <button
                  className="workspace-button workspace-button--quiet workspace-invitation-submit"
                  type="button"
                  onClick={sendCode}
                  disabled={isSendingCode}
                >
                  {isSendingCode ? "Sending code..." : "Resend code"}
                </button>
              </form>
            ) : (
              <div className="workspace-invitation-form">
                <p className="workspace-invitation-intro">For security, request a one-time code sent to this email address. The code expires in 10 minutes.</p>
                {errorMessage && <p className="workspace-alert workspace-alert--error" role="alert">{errorMessage}</p>}
                <button
                  className="workspace-button workspace-button--primary workspace-invitation-submit"
                  type="button"
                  onClick={sendCode}
                  disabled={isSendingCode}
                >
                  {isSendingCode ? "Sending code..." : "Email me a one-time code"}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="workspace-invitation-intro">{errorMessage || "This invitation may have expired or already been used."}</p>
            <a className="workspace-button workspace-button--quiet" href="/login">Return to sign in</a>
          </>
        )}
      </section>
    </main>
  );
}
