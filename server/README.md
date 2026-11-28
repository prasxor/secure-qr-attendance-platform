# Event QR API (prototype)

This is the replacement API scaffold. The existing Flask backend remains in
`../backend` as a reference and is not used by this server.

## Local setup

Requirements: Node.js 20 or newer and a Supabase project.

1. Copy `.env.example` to `.env`.
2. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the Supabase project.
   The service role key is server-only. Never add it to React/Vite environment
   variables or commit `.env`.
3. Run `sql/001_initial_schema.sql` in the Supabase SQL Editor.
4. Start the API with `npm run dev`.

Copy `../frontend/.env.example` to `../frontend/.env` and set its Supabase project
URL and public anon key. Replace `SCAN_OTP_SECRET` with a fresh value generated locally, for example
`openssl rand -hex 32`. Configure Supabase Auth Google and phone providers and
add your local frontend URL to its redirect allow list. For phone-based test
accounts, Supabase supports configured test phone numbers/codes. For WhatsApp
delivery, configure the supported provider first; it is not a free delivery
channel by itself. For numeric email codes, configure the Supabase email OTP
template to include `{{ .Token }}`.

The health endpoint works without Supabase configured:

```text
GET http://localhost:5001/api/health
```

For tablet/phone testing on the same Wi-Fi, replace `192.168.1.6` in both
environment examples with the Mac's current LAN IP. Run Vite with
`npm run dev -- --host 0.0.0.0`; set `CLIENT_ORIGIN` to include both
`http://localhost:5173` and `http://<mac-lan-ip>:5173`; add that frontend URL to
Supabase Auth's redirect allow list. The API listens on all interfaces. Stop the
old Flask process first because it previously used port 5001.
Camera access on phones/tablets generally requires HTTPS; a plain HTTP LAN URL
may not be allowed to use the camera. For in-person device trials, use an HTTPS
development tunnel or HTTPS hosting.

## Implemented API routes

All protected routes expect `Authorization: Bearer <Supabase access token>`.

- `POST /api/events` — authenticated host creates an event. JSON: `name`,
  optional `customMessage`, `startsAt`, `endsAt`.
- `GET /api/events` — returns events hosted by or assigned to the current user.
- `POST /api/events/:eventId/staff` — host assigns an existing Supabase Auth
  account the `scanner` or `manager` role. JSON: `userId`, `role`, optional
  `deviceLabel`.
- `POST /api/events/:eventId/invitations` — host creates an invitation. JSON:
  `phone` or `email`, and optional `guestLimit` (1–100). The one-time raw
  `claim_token` is returned once for manual sharing during the trial.
- `GET /api/events/:eventId/invitations` — host or manager views invitation
  status and registered members. Scanner roles do not receive this list.
- `POST /api/invitations/claim` — recipient claims with JSON `claimToken` after
  signing in with the matching verified email or phone.
- `PATCH /api/invitations/:invitationId/revoke` — host/manager revokes an
  unscanned invitation.
- `POST /api/invitations/:invitationId/members` — claimant registers names in
  JSON `members`; a Postgres row lock enforces the invitation's total guest cap.
- `GET /api/invitations/:invitationId/members` — claimant retrieves their group.
- `POST /api/invitations/:invitationId/pass` — claimant rotates and retrieves the
  private QR pass token; previously issued screenshots stop working.
- `POST /api/scans/:eventId/start` — assigned scanner submits a decoded pass.
  Starts a five-minute OTP challenge and records the device label.
- `POST /api/scans/:eventId/:challengeId/verify` — scanner submits the OTP;
  Postgres atomically checks in all registered members once and logs duplicates.
- `GET /api/events/:eventId/scans` — host/manager reviews the latest 100 scan
  attempts and device labels.
- `PATCH /api/events/:eventId/status` — host activates, closes, or cancels event.
- `GET /api/profile` and `POST /api/profile` — retrieve or update the signed-in
  user's display name, bio, and photo URL. Verified email/phone come from Auth.

## Prototype limitations

- Invitation messages are not automatically sent. Share claim links manually.
- For free local trials, set `SCAN_OTP_MODE=console` and a long random
  `SCAN_OTP_SECRET`; codes appear only in the development server terminal. In
  provider mode, set `SCAN_OTP_MODE=supabase` and configure Supabase email/phone
  delivery. WhatsApp requires a configured provider and can incur charges.
- Scanner refuses access when offline. It does not cache approvals, so it cannot
  accidentally admit the same pass on disconnected devices.
- The server uses a service-role Supabase client, so every route must verify the
  caller and authorization before database access. Keep this key private.
- The schema enables RLS. Current privileged API operations use the service role
  after Express authorization; add user-scoped policies before exposing direct
  database access from the browser.
