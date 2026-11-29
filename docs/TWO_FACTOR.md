# Two-factor sign-in

An optional second step at sign-in: after the password, the user types a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy and similar). Lost phone? One of eight recovery codes works instead.

## For users

1. **My profile → Two-factor sign-in → Set up two-factor.**
2. Scan the QR code with the app (or type the key shown under it).
3. Type the 6-digit code the app shows and press **Turn on**.
4. Save the eight recovery codes (copy or download). They are shown once. Each works once.

At the next sign-in, after the password, a "Two-factor check" step asks for the code.

- **New recovery codes** and **Turn off** both need the password and a current code (or a recovery code), so a stolen session alone cannot weaken the account.
- **Lost phone and recovery codes:** an administrator opens Admin → Users and presses **Reset 2FA** for that person. They are signed out everywhere and can sign in with just the password until they set it up again.

## How it works

| Part | Detail |
|---|---|
| Codes | TOTP, RFC 6238: HMAC-SHA1, 6 digits, 30-second step. One step of clock drift is accepted either way. Checked against the RFC test values in `backend/test/mfa.test.js`. |
| Replay | The last accepted time step is stored (`user_mfa.last_used_step`); a code works once, even inside its window. |
| Secret at rest | AES-256-GCM encrypted in `user_mfa.secret_enc`. The key is `MFA_ENCRYPTION_KEY` (32+ characters) if set, otherwise derived from `JWT_SECRET`. |
| Recovery codes | Format `XXXXX-XXXXX` (50 bits). Only an HMAC-SHA256 hash is stored (`mfa_recovery_codes`). Each is marked used on first success. |
| Sign-in flow | `POST /auth/login` with a correct password answers `{ mfa_required: true, mfa_token }` and sets **no cookies**. `POST /auth/login/mfa` with `{ mfa_token, code }` starts the session. |
| Challenge token | A JWT valid for 5 minutes, signed with a separate derived key, so it can never be used as an access token. |
| Guessing | 5 wrong codes per user in 15 minutes (kept in the database), then HTTP 429. A per-IP limit applies as well. |
| Audit | `MFA_ENABLED`, `MFA_DISABLED`, `MFA_RECOVERY_REGENERATED`, `LOGIN_MFA_REQUIRED`, `MFA_FAILED`, `USER_MFA_RESET`. |

It is optional and not forced by role. A database without migration 018 behaves as "nobody has it on".

## Endpoints

`GET /auth/mfa` (status), `POST /auth/mfa/setup`, `POST /auth/mfa/enable` (`code`), `POST /auth/mfa/disable` (`password`, `code`), `POST /auth/mfa/recovery-codes` (`password`, `code`), `POST /auth/login/mfa`, `POST /admin/users/:id/mfa/reset`.

## Operating notes

- Run migration `018_two_factor_and_prescription_qr.sql`.
- **If you rotate `JWT_SECRET`**, stored authenticator secrets become unreadable unless `MFA_ENCRYPTION_KEY` was set to a fixed value first. Set `MFA_ENCRYPTION_KEY` before enabling two-factor for real users; otherwise an admin must reset 2FA for each person after a rotation.
- The phone's clock must be automatic, or codes will be refused.

## Limits

No SMS or email codes, no hardware keys, and no "remember this device". Two-factor does not stop a user who approves their own phishing; it stops password reuse and guessing.
