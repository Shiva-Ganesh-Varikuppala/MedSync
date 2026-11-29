# MedSync Backend

## Run locally

1. Create `backend/.env` from `.env.example`, setting the database login and a JWT secret of at least 32 characters.
2. Apply `database/schema`, `database/seeds`, then **all** files in `database/migrations/` in order (001 to 018), or simply run `npm run db:migrate -- --seed`. Run `npm run db:migrate` again after pulling new code.
3. Run `npm install` and `npm run dev` (or `npm start`). The default API address is `http://localhost:5001/api`.
4. Development only: `npm run dev:passwords` sets every seed user's password to `Test@12345`.

Tip: to keep a local database apart from a cloud one, put the local settings in `.env.local` and start with `node --env-file=.env.local src/server.js`; run the tests with `node --env-file=.env.local --test test/*.test.js`.

Background jobs (marking missed doses, sending due reminders) start with the server and run every minute. An administrator can also run them on demand.

Scripts: `npm run ml:seed-demo` adds synthetic patients with dose history (local databases only), `npm run ml:train` trains the adherence-risk model from the command line. `node --test test/risk.test.js` runs the model's own tests without a database.

## Conventions

- Base path `/api`. Every response is `{ success, message, data }`; lists may add `meta` (for example `{ has_more }`).
- Sign in with `POST /api/auth/login`. The API sets HttpOnly cookies and also returns a token to send as `Authorization: Bearer <token>`.
- A user asking for someone else's record gets **404**, never 403, so IDs cannot be probed.
- Paged lists accept `limit` and `page`.
- Every mutating request is written to the audit table.

## API reference

**Auth** `/auth`: `POST /register` (patients only), `POST /login` (5 failures per 15 minutes are blocked), `POST /refresh`, `POST /logout`, `GET /me`, `PUT /me`, `PUT /password`; two-factor: `POST /login/mfa` (`mfa_token`, `code`), `GET /mfa`, `POST /mfa/setup`, `/mfa/enable`, `/mfa/disable`, `/mfa/recovery-codes` (see `docs/TWO_FACTOR.md`). When two-factor is on, `POST /login` answers `{ mfa_required, mfa_token }` and starts no session.

**Verification** `/verify`: `GET /prescription/:code` (public; state, issuer and fingerprint of a prescription, no clinical data), `GET /prescriptions/:id/qr` (signed in; QR matrix, link and fingerprint). See `docs/PRESCRIPTION_QR.md`.

**Doctor** `/doctors` (role DOCTOR): `GET /me`, `GET /me/prescriptions`, `GET /patients?q=&limit=&page=`, `GET /patients/:id`, `GET /patients/:id/current-medicines`, `GET /patients/:id/prescriptions`, `GET /me/at-risk` (own patients with a current prescription, ranked by estimated risk of poor adherence over the next 7 days; advisory, see `docs/ADHERENCE_RISK.md`).

**Prescriptions** `/prescriptions`: `POST /` (doctor), `POST /:id/cancel` (doctor), `GET /:id`, `GET /:id/items`.

**Patient** `/patients` (role PATIENT): `GET /me`, `GET /me/notifications`, `GET /me/reminders`, `GET /me/prescriptions`, `GET /me/prescriptions/active`, `GET /me/prescriptions/:id`.

**Reminders** `/reminders` (role PATIENT): `POST /`, `GET /`, `GET /due`, `PATCH /:id/status` (TAKEN, SKIPPED or PENDING), `DELETE /:id` (only upcoming unanswered doses), `POST /:id/notify` (own reminders only).

**Appointments** `/appointments`: patients: `GET /doctors`, `POST /`, `POST /:id/cancel`; doctors: `POST /:id/confirm`, `/:id/decline` (needs `note`), `/:id/reschedule` (needs `scheduled_at`), `/:id/complete`; both: `GET /?when=upcoming|past&status=&limit=&page=`. Slots are on the hour or half hour, 08:00 to 19:30, up to 90 days ahead; a doctor cannot be double-booked and a patient can hold at most 5 upcoming appointments.

**Medicines** `/medicines`: `GET /`, `GET /search`, `GET /:id`, `GET /external/search`, `GET /external/forms`, `GET /external/properties/:rxcui`; `POST /`, `PUT /:id`, `DELETE /:id` (pharmacy staff). `GET /api/interactions/check` and `GET /api/interactions/:medicineId` check interactions.

**Pharmacy** `/pharmacies` (role PHARMACY_STAFF, own pharmacy only): `GET /`, `GET /:id`, `GET /:id/inventory?q=&limit=&page=`, `GET /:id/low-stock`, `GET /:id/expiring`, `POST /:id/batches`, `GET /:id/prescriptions/pending`, `GET /:id/prescriptions/:rxId/stock`, `POST /:id/prescriptions/:rxId/dispense`, `GET /:id/dispensations`. **Batches** `/batches`: `PUT /:id`, `PATCH /:id/quantity`, `DELETE /:id` (soft delete, history is kept).

**Calendars:** `GET /patients/me/calendar` and `GET /patients/me/calendar.ics` (patient), `GET /doctors/me/calendar?from=&to=` (appointments and course follow-ups), `GET /pharmacies/:id/stock-calendar?from=&to=` (own pharmacy; batch expiry dates). Ranges are limited to 62 days.

**Refill requests** `/refills`: patient: `GET /eligible`, `POST /` (`prescription_id`, optional `note`), `POST /:id/cancel`; doctor: `POST /:id/approve` (creates a new prescription from the old one; a severe interaction needs `interaction_override_reason`), `POST /:id/decline` (needs `note`); both: `GET /?status=`. Window: 7 days before the course ends to 30 days after (`REFILL_DAYS_BEFORE_END` / `REFILL_DAYS_AFTER_END`); at most 3 open requests per patient.

**Exports** `/export`: prescription PDF, a patient's own data (JSON or CSV), and administrator CSV reports (`/export/admin/users|stock|audit`). Every export is written to the audit log.

Other route groups (email and phone verification, attachments, prescription templates, notifications, analytics) are documented in `docs/` and defined in `src/routes/`.

**Search** `GET /api/search?q=` (2+ characters, any signed-in role): results are limited to what that role may see.

**Admin** `/admin` (role ADMIN): `GET /summary`, `GET /analytics`, `GET /audit?q=&action=&entity_type=&user_id=&from=&to=&limit=&page=` (newest first; free-text details are never returned), `GET /audit/facets`, `GET /risk/model` and `POST /risk/train` (adherence-risk model: test results, and learn a new model from the reminder history; training is refused when there is too little data), `GET /users?q=&role=&limit=&page=`, `POST /users` (doctor or pharmacy staff), `PATCH /users/:id/active`, `POST /users/:id/password`, `POST /users/:id/mfa/reset`, `DELETE /users/:id` (needs `confirm_email`; permanent), `POST /pharmacies`, `POST /cron/run`, `GET /delivery`, `POST /delivery/test` (`channel` is EMAIL or SMS; sends to the admin's own address or phone).

## Two-factor and QR settings

- `npm install` adds the `qrcode` package. Apply migration 018.
- `FRONTEND_URL`: the public address of the site. Printed QR codes open `FRONTEND_URL/verify-prescription/<code>`.
- `MFA_ENCRYPTION_KEY` (optional, 32+ characters): the key that protects stored authenticator secrets. If unset, `JWT_SECRET` is used, and rotating it then makes secrets unreadable.
- `node --test test/mfa.test.js` runs the code, QR and fingerprint tests without a database.

## Email and SMS

Off by default. Set `SMTP_HOST` (and `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) for email, and `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` for SMS. A failed send is stored on the notification as `FAILED` with the reason; it never breaks the action that caused it.

## Production checklist

- Set `NODE_ENV=production` and provide secret-managed database credentials and a unique JWT secret.
- Apply migrations before release; terminate TLS at a reverse proxy.
- Restrict CORS to the deployed frontend origin and run API tests against an isolated MySQL database in CI.
