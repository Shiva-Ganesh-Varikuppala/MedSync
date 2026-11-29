-- Migration 018: two-factor sign-in (authenticator app) and QR verification codes for prescriptions

-- One row per user who has started or finished setting up an authenticator app.
-- The secret is stored encrypted (AES-256-GCM), never as plain text. enabled_at stays NULL until the user proves
-- they can produce a code, so a half-finished setup does not lock anyone out.
-- last_used_step is the 30-second time step of the last accepted code: a code cannot be used twice.
CREATE TABLE IF NOT EXISTS user_mfa (
    user_id         INT NOT NULL PRIMARY KEY,
    secret_enc      VARCHAR(255) NOT NULL,
    enabled_at      DATETIME NULL DEFAULT NULL,
    last_used_step  BIGINT NULL DEFAULT NULL,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- One-time recovery codes for a lost phone. Only a keyed hash of each code is stored.
CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    code_hash   CHAR(64) NOT NULL,
    used_at     DATETIME NULL DEFAULT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX ix_mfa_recovery_user (user_id, code_hash),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- A random 96-bit code that identifies a prescription on its QR code. It is created the first time a QR code is needed
-- (when the PDF is made or the QR is shown), so older prescriptions need no backfill. Several rows may be NULL; a UNIQUE
-- index allows that.
ALTER TABLE prescriptions ADD COLUMN verify_code CHAR(24) NULL DEFAULT NULL;
ALTER TABLE prescriptions ADD UNIQUE KEY ux_prescriptions_verify_code (verify_code);
