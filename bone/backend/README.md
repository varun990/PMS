# Backend email setup

New account invitations are delivered through SMTP. Copy `.env.example` to `.env` in this directory and replace the example values with credentials and a sender address supplied by your email provider. The `.env` file is ignored by Git.

Invited users open the invitation link, request a six-digit email code, and verify it to accept the invitation and enter their role workspace. They use email-code sign-in for subsequent logins. Codes expire after 10 minutes, are one-time use, and have request and attempt limits. After signing in, invited users can optionally set or change a password from **Account security**; it does not replace OTP sign-in. Existing accounts keep their current password sign-in.

- `SMTP_HOST`, `SMTP_FROM`, and a reachable SMTP server are required.
- Use port `587` with `SMTP_SECURE=false` and `SMTP_REQUIRE_TLS=true` for STARTTLS, or port `465` with `SMTP_SECURE=true` for implicit TLS.
- Set both `SMTP_USER` and `SMTP_PASS` when your provider requires authentication; otherwise leave both empty.
- Set `FRONTEND_ORIGIN` to the frontend origin so browser requests pass backend CORS checks. Set `APP_BASE_URL` to the frontend origin that invitation links should open; production URLs must use HTTPS. If omitted, `FRONTEND_ORIGIN` is used; local development defaults to `http://localhost:3000`.
- Restart the backend after changing `.env`.

For Gmail or Google Workspace, enable 2-Step Verification and create an App Password for the sending account. Put that App Password in `SMTP_PASS` without spaces; do not use the account's normal password. Some Workspace administrators disable App Passwords, in which case use an organization-approved SMTP relay instead.

The invitation is only reported as sent after the SMTP server accepts the recipient. If delivery fails, the API reports an error and revokes that invitation link so the admin can correct the configuration and resend.
