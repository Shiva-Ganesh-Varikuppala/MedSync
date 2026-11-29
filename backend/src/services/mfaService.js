// Two-factor sign-in with an authenticator app (time-based codes) and one-time recovery codes.
//
//   setup:    beginSetup -> the user scans the QR code -> enable (proves a code works, receives 8 recovery codes once)
//   sign in:  password is checked first (authService.login), then a short-lived "challenge" token is handed out and the
//             session only starts when completeLogin-style checks (authService.verifyMfaLogin) accept a code
//   turn off: needs the password AND a current code (or a recovery code), so a stolen session alone cannot remove it
//
// Wrong codes are counted per user (5 in 15 minutes, kept in the database like the login throttle), so a six-digit code
// cannot be guessed. A code works once, and a recovery code works once.
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const pool = require("../config/database");
const { HttpError, badRequest, unauthorized } = require("../utils/httpError");
const { writeAudit } = require("../utils/audit");
const { withTransaction } = require("../utils/transaction");
const totp = require("../utils/totp");
const box = require("../utils/secretBox");
const qr = require("../utils/qr");
const throttle = require("../utils/throttleStore");

const SCOPE = "mfa";
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const RECOVERY_COUNT = 8;
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0 or 1: easy to read from paper
const CHALLENGE_MINUTES = 5;

const normalizeRecovery = (value) => String(value || "").replace(/[\s-]/g, "").toUpperCase();
const hashRecovery = (value) => box.keyedHash("mfa-recovery", normalizeRecovery(value));
const looksLikeRecovery = (value) => /^[A-HJ-NP-Z2-9]{10}$/.test(normalizeRecovery(value));

// "ABCDE-FGHJK": ten characters, 50 bits.
function newRecoveryCode() {
    const bytes = crypto.randomBytes(10);
    const chars = Array.from(bytes, (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join(""); // 256 / 32 is exact, so no bias
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

// A database without migration 018 simply means nobody has two-factor yet.
const missingTable = (err) => err && err.code === "ER_NO_SUCH_TABLE";

async function getRow(userId, db = pool) {
    const [rows] = await db.query("SELECT user_id, secret_enc, enabled_at, last_used_step FROM user_mfa WHERE user_id = ?", [userId]);
    return rows[0] || null;
}

async function isEnabled(userId) {
    try {
        const row = await getRow(userId);
        return Boolean(row && row.enabled_at);
    } catch (err) {
        if (missingTable(err)) return false;
        throw err;
    }
}

async function status(userId) {
    const row = await getRow(userId);
    const enabled = Boolean(row && row.enabled_at);
    let left = 0;
    if (enabled) {
        const [[c]] = await pool.query("SELECT COUNT(*) AS n FROM mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL", [userId]);
        left = Number(c.n);
    }
    return { enabled, enabled_at: enabled ? row.enabled_at : null, recovery_codes_left: left };
}

// Starts (or restarts) setup. A new secret replaces any earlier unfinished one. Nothing changes at sign-in until enable() succeeds.
async function beginSetup(user) {
    const existing = await getRow(user.id);
    if (existing && existing.enabled_at) throw new HttpError(409, "Two-factor sign-in is already on. Turn it off first if you want to set it up again.");
    const secret = totp.generateSecret();
    const sealed = box.seal(secret);
    await pool.execute(
        "INSERT INTO user_mfa (user_id, secret_enc) VALUES (?, ?) ON DUPLICATE KEY UPDATE secret_enc = ?, enabled_at = NULL, last_used_step = NULL, created_at = NOW()",
        [user.id, sealed, sealed]
    );
    const url = totp.otpauthUrl({ secret, account: user.email });
    return { secret, otpauth_url: url, qr: qr.matrix(url) };
}

async function assertNotBlocked(userId) {
    if (await throttle.isBlocked(SCOPE, `u${userId}`, MAX_FAILURES)) throw new HttpError(429, "Too many wrong codes. Please try again in 15 minutes.");
}
const countFailure = (userId) => throttle.recordFailure(SCOPE, `u${userId}`, WINDOW_MS);
const clearFailures = (userId) => throttle.clear(SCOPE, `u${userId}`);

function readSecret(row) {
    try { return box.open(row.secret_enc); }
    catch { console.warn(`[mfa] the stored secret for user ${row.user_id} cannot be read (was JWT_SECRET or MFA_ENCRYPTION_KEY changed?). An administrator can reset two-factor for this user.`); return null; }
}

// Checks a six-digit code or a recovery code for a user who has two-factor ON. Returns "totp", "recovery" or null.
// A matching code is used up here, in one atomic UPDATE, so two requests with the same code cannot both succeed.
async function matchCode(userId, rawCode) {
    const code = String(rawCode || "").trim();
    const row = await getRow(userId);
    if (!row || !row.enabled_at) return null;
    if (/^\d{6}$/.test(code)) {
        const secret = readSecret(row);
        if (!secret) return null;
        const after = row.last_used_step === null ? null : Number(row.last_used_step);
        const step = totp.verify(secret, code, { after });
        if (step === null) return null;
        const [claimed] = await pool.execute("UPDATE user_mfa SET last_used_step = ? WHERE user_id = ? AND (last_used_step IS NULL OR last_used_step < ?)", [step, userId, step]);
        return claimed.affectedRows === 1 ? "totp" : null;
    }
    if (looksLikeRecovery(code)) {
        const [used] = await pool.execute("UPDATE mfa_recovery_codes SET used_at = NOW() WHERE user_id = ? AND code_hash = ? AND used_at IS NULL LIMIT 1", [userId, hashRecovery(code)]);
        return used.affectedRows === 1 ? "recovery" : null;
    }
    return null;
}

// matchCode with the wrong-code counter around it. Throws 429 when blocked; returns the method or null.
async function checkCode(userId, rawCode) {
    await assertNotBlocked(userId);
    const method = await matchCode(userId, rawCode);
    if (method) { await clearFailures(userId); return method; }
    await countFailure(userId);
    return null;
}

async function requirePassword(userId, password) {
    if (typeof password !== "string" || !password) throw badRequest("password is required");
    const [[row]] = await pool.query("SELECT password_hash FROM users WHERE user_id = ? AND is_active = 1", [userId]);
    if (!row || !(await bcrypt.compare(password, row.password_hash))) throw badRequest("Password is incorrect");
}

async function writeNewRecoveryCodes(conn, userId) {
    const codes = Array.from({ length: RECOVERY_COUNT }, newRecoveryCode);
    await conn.execute("DELETE FROM mfa_recovery_codes WHERE user_id = ?", [userId]);
    for (const code of codes) await conn.execute("INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES (?, ?)", [userId, hashRecovery(code)]);
    return codes;
}

// Finishes setup: the user types the code their app shows. Returns the recovery codes, which are never shown again.
async function enable(user, rawCode, ip) {
    await assertNotBlocked(user.id);
    const row = await getRow(user.id);
    if (!row) throw badRequest("Start the setup first.");
    if (row.enabled_at) throw new HttpError(409, "Two-factor sign-in is already on.");
    const secret = readSecret(row);
    const step = secret ? totp.verify(secret, String(rawCode || "").trim()) : null;
    if (step === null) {
        await countFailure(user.id);
        throw badRequest("That code is not correct. Check that your phone's clock is automatic and try the newest code.");
    }
    const codes = await withTransaction(async (conn) => {
        await conn.execute("UPDATE user_mfa SET enabled_at = NOW(), last_used_step = ? WHERE user_id = ?", [step, user.id]);
        const written = await writeNewRecoveryCodes(conn, user.id);
        await writeAudit({ userId: user.id, action: "MFA_ENABLED", entityType: "user", entityId: user.id, ip }, conn);
        return written;
    });
    await clearFailures(user.id);
    return { enabled: true, recovery_codes: codes };
}

// Turning off, and making new recovery codes, both need the password and a current code.
async function confirmSensitive(user, input) {
    if (!(await isEnabled(user.id))) throw badRequest("Two-factor sign-in is not on.");
    await requirePassword(user.id, input.password);
    const method = await checkCode(user.id, input.code);
    if (!method) throw badRequest("That code is not correct.");
    return method;
}

async function disable(user, input, ip) {
    const method = await confirmSensitive(user, input);
    await withTransaction(async (conn) => {
        await conn.execute("DELETE FROM mfa_recovery_codes WHERE user_id = ?", [user.id]);
        await conn.execute("DELETE FROM user_mfa WHERE user_id = ?", [user.id]);
        await writeAudit({ userId: user.id, action: "MFA_DISABLED", entityType: "user", entityId: user.id, details: { confirmed_with: method }, ip }, conn);
    });
    return { enabled: false };
}

async function regenerateRecoveryCodes(user, input, ip) {
    const method = await confirmSensitive(user, input);
    const codes = await withTransaction(async (conn) => {
        const written = await writeNewRecoveryCodes(conn, user.id);
        await writeAudit({ userId: user.id, action: "MFA_RECOVERY_REGENERATED", entityType: "user", entityId: user.id, details: { confirmed_with: method }, ip }, conn);
        return written;
    });
    return { recovery_codes: codes };
}

// An administrator removes two-factor from someone who lost their phone and recovery codes. Also signs them out everywhere.
async function adminReset(conn, userId) {
    await conn.execute("DELETE FROM mfa_recovery_codes WHERE user_id = ?", [userId]);
    const [gone] = await conn.execute("DELETE FROM user_mfa WHERE user_id = ?", [userId]);
    await conn.execute("UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL", [userId]);
    return gone.affectedRows > 0;
}

// The "password was right, now the code" token. It is signed with a different key than access tokens, so it can never be
// used as one (the normal check rejects it), and it expires after 5 minutes.
const challengeKey = () => box.deriveKey("mfa-login");
function challengeToken(userId) {
    return jwt.sign({ sub: userId, typ: "mfa" }, challengeKey(), { algorithm: "HS256", expiresIn: `${CHALLENGE_MINUTES}m` });
}
function readChallenge(token) {
    try {
        const payload = jwt.verify(String(token || ""), challengeKey(), { algorithms: ["HS256"] });
        if (payload.typ !== "mfa" || !payload.sub) throw new Error("wrong token");
        return payload.sub;
    } catch {
        throw unauthorized("Your sign-in took too long. Please sign in again.");
    }
}

module.exports = { adminReset, beginSetup, challengeToken, checkCode, disable, enable, isEnabled, readChallenge, regenerateRecoveryCodes, status };
