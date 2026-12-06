-- Migration 019: flexible two-factor sign-in
--   * a second method (a code sent by email) next to the authenticator app
--   * "remember this device" (skip the code for 30 days on a browser the user trusts)
--   * turning two-factor off by an emailed link (lost phone AND recovery codes)
--   * an administrator policy: two-factor can be required for a role

-- Which method a user chose. Existing rows are authenticator-app users.
ALTER TABLE user_mfa ADD COLUMN method VARCHAR(10) NOT NULL DEFAULT 'APP';

-- One live emailed code per user and purpose (SETUP = finishing setup, LOGIN = signing in, CONFIRM = turning off or new recovery codes).
-- Only a keyed hash is stored. A code works once and for ten minutes.
CREATE TABLE IF NOT EXISTS mfa_email_codes (
    user_id     INT NOT NULL,
    purpose     VARCHAR(10) NOT NULL,
    code_hash   CHAR(64) NOT NULL,
    expires_at  DATETIME NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, purpose),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Browsers that may skip the second step. The browser keeps a random token; only its keyed hash is stored here.
CREATE TABLE IF NOT EXISTS mfa_trusted_devices (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id       INT NOT NULL,
    token_hash    CHAR(64) NOT NULL,
    label         VARCHAR(120) NOT NULL,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_used_at  DATETIME NULL DEFAULT NULL,
    expires_at    DATETIME NOT NULL,
    UNIQUE KEY ux_mfa_device_token (token_hash),
    INDEX ix_mfa_device_user (user_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Links that turn two-factor off for someone who has lost their phone and recovery codes. Valid for one hour, once.
CREATE TABLE IF NOT EXISTS mfa_reset_links (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT NOT NULL,
    token_hash  CHAR(64) NOT NULL,
    expires_at  DATETIME NOT NULL,
    used_at     DATETIME NULL DEFAULT NULL,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY ux_mfa_reset_token (token_hash),
    INDEX ix_mfa_reset_user (user_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Roles for which an administrator requires two-factor. No row (or required = 0) means optional.
CREATE TABLE IF NOT EXISTS mfa_policy (
    role        VARCHAR(20) NOT NULL PRIMARY KEY,
    required    TINYINT(1) NOT NULL DEFAULT 0,
    updated_by  INT NULL DEFAULT NULL,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
