// Two-factor sign-in. Two methods, chosen by each user:
//   APP    a time-based code from an authenticator app
//   EMAIL  a six-digit code sent to the account's email address (works without a phone app)
// Both come with one-time recovery codes.
//
//   setup:    beginSetup(method) -> the user proves the method works (scans + types a code, or types the emailed code) ->
//             enable() gives 8 recovery codes once
//   sign in:  password is checked first (authService.login). Unless this browser is a remembered device, a short-lived
//             "challenge" token is handed out and the session only starts when authService.verifyMfaLogin accepts a code.
//             "Remember this device" skips the second step on that browser for 30 days.
//   turn off: needs the password AND a current code (or a recovery code), so a stolen session alone cannot remove it.
//             Someone who lost the phone and the recovery codes can ask for an emailed link (requestReset/confirmReset).
//   policy:   an administrator can require two-factor for a role. Those users cannot turn it off, and cannot use the
//             app until they have set it up (see setupRequired and the check in middleware/auth.js).
//
// Wrong codes are counted per user (5 in 15 minutes, kept in the database like the login throttle), so a six-digit code
// cannot be guessed. A code works once, and a recovery code works once.
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const pool = require("../config/database");
const { HttpError, badRequest, forbidden, unauthorized } = require("../utils/httpError");
const { writeAudit } = require("../utils/audit");
const { withTransaction } = require("../utils/transaction");
const totp = require("../utils/totp");
const box = require("../utils/secretBox");
const qr = require("../utils/qr");
const throttle = require("../utils/throttleStore");
const messageSender = require("./messageSender");

const SCOPE = "mfa";
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const RECOVERY_COUNT = 8;
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0 or 1: easy to read from paper
const CHALLENGE_MINUTES = 5;
const METHODS = ["APP", "EMAIL"];
const EMAIL_CODE_MINUTES = 10;
const EMAIL_CODE_COOLDOWN_SECONDS = 30;
const DEVICE_DAYS = 30;
const MAX_DEVICES = 10;
const RESET_LINK_MINUTES = 60;
const RESET_LINK_COOLDOWN_SECONDS = 60;
const POLICY_ROLES = ["PATIENT", "DOCTOR", "PHARMACY_STAFF", "ADMIN"];
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

const normalizeRecovery = (value) => String(value || "").replace(/[\s-]/g, "").toUpperCase();
const hashRecovery = (value) => box.keyedHash("mfa-recovery", normalizeRecovery(value));
const looksLikeRecovery = (value) => /^[A-HJ-NP-Z2-9]{10}$/.test(normalizeRecovery(value));

// "ABCDE-FGHJK": ten characters, 50 bits.
function newRecoveryCode() {
    const bytes = crypto.randomBytes(10);
    const chars = Array.from(bytes, (b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join(""); // 256 / 32 is exact, so no bias
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

// A database without migration 018 or 019 simply means nobody has two-factor (or a policy) yet.
const missingTable = (err) => err && (err.code === "ER_NO_SUCH_TABLE" || err.code === "ER_BAD_FIELD_ERROR");

async function getRow(userId, db = pool) {
    try {
        const [rows] = await db.query("SELECT user_id, secret_enc, enabled_at, last_used_step, method FROM user_mfa WHERE user_id = ?", [userId]);
        return rows[0] || null;
    } catch (err) {
        if (err && err.code === "ER_BAD_FIELD_ERROR") { // migration 019 not applied yet: everything is the authenticator app
            const [rows] = await db.query("SELECT user_id, secret_enc, enabled_at, last_used_step FROM user_mfa WHERE user_id = ?", [userId]);
            return rows[0] ? { ...rows[0], method: "APP" } : null;
        }
        throw err;
    }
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

// { enabled, method } in one query, for the sign-in step.
async function info(userId) {
    try {
        const row = await getRow(userId);
        return { enabled: Boolean(row && row.enabled_at), method: row ? row.method : null };
    } catch (err) {
        if (missingTable(err)) return { enabled: false, method: null };
        throw err;
    }
}

// ---------------- Administrator policy ----------------

let policyCache = { at: 0, map: null };
const POLICY_CACHE_MS = 30 * 1000; // read often (every request), changed rarely
const clearPolicyCache = () => { policyCache = { at: 0, map: null }; };

async function policyMap() {
    if (policyCache.map && Date.now() - policyCache.at < POLICY_CACHE_MS) return policyCache.map;
    let map = {};
    try {
        const [rows] = await pool.query("SELECT role, required FROM mfa_policy");
        map = Object.fromEntries(rows.map((r) => [r.role, Boolean(r.required)]));
    } catch (err) {
        if (!missingTable(err)) throw err;
    }
    policyCache = { at: Date.now(), map };
    return map;
}
const isRequired = async (role) => Boolean((await policyMap())[role]);

// True when this person's role requires two-factor and they have not turned it on yet.
async function setupRequired(role, userId) {
    if (!(await isRequired(role))) return false;
    return !(await isEnabled(userId));
}

async function getPolicy() {
    const map = await policyMap();
    const [rows] = await pool.query(
        `SELECT u.role, COUNT(*) AS total, SUM(m.user_id IS NOT NULL) AS with_mfa
           FROM users u LEFT JOIN user_mfa m ON m.user_id = u.user_id AND m.enabled_at IS NOT NULL
          WHERE u.is_active = 1 GROUP BY u.role`);
    const by = Object.fromEntries(rows.map((r) => [r.role, r]));
    return POLICY_ROLES.map((role) => {
        const total = by[role] ? Number(by[role].total) : 0;
        const withMfa = by[role] ? Number(by[role].with_mfa) : 0;
        return { role, required: Boolean(map[role]), users: total, with_two_factor: withMfa, without_two_factor: total - withMfa };
    });
}

async function setPolicy(admin, input, ip) {
    const role = String(input.role || "");
    if (!POLICY_ROLES.includes(role)) throw badRequest(`role must be one of ${POLICY_ROLES.join(", ")}`);
    if (typeof input.required !== "boolean") throw badRequest("required must be true or false");
    await pool.execute(
        "INSERT INTO mfa_policy (role, required, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE required = ?, updated_by = ?",
        [role, input.required ? 1 : 0, admin.id, input.required ? 1 : 0, admin.id]
    );
    clearPolicyCache();
    await writeAudit({ userId: admin.id, action: "MFA_POLICY_SET", entityType: "role", details: { role, required: input.required }, ip });
    return getPolicy();
}

// ---------------- Status ----------------

async function status(userId, role) {
    const row = await getRow(userId);
    const enabled = Boolean(row && row.enabled_at);
    let left = 0;
    if (enabled) {
        const [[c]] = await pool.query("SELECT COUNT(*) AS n FROM mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL", [userId]);
        left = Number(c.n);
    }
    const required = role ? await isRequired(role) : false;
    return {
        enabled,
        method: row ? row.method : null,
        enabled_at: enabled ? row.enabled_at : null,
        recovery_codes_left: left,
        required_by_policy: required,
        setup_required: required && !enabled,
        email_available: messageSender.emailConfigured()
    };
}

// ---------------- Emailed codes ----------------

const maskEmail = (email) => {
    const [name, domain] = String(email || "").split("@");
    if (!domain) return "";
    return `${name.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(name.length - 1, 6)))}@${domain}`;
};
const emailCodeHash = (userId, code) => box.keyedHash("mfa-email-code", `${userId}:${code}`);

// Makes and emails a new six-digit code. Returns "sent", or "cooldown" when one was sent a moment ago (nothing is sent then).
// Throws 502 when the email could not be sent; the stored code is removed so the person can try again at once.
async function sendEmailCode(target, purpose) {
    const [recent] = await pool.query(
        "SELECT 1 FROM mfa_email_codes WHERE user_id = ? AND purpose = ? AND created_at > DATE_SUB(NOW(), INTERVAL ? SECOND) LIMIT 1",
        [target.user_id, purpose, EMAIL_CODE_COOLDOWN_SECONDS]
    );
    if (recent.length) return "cooldown";
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    const hash = emailCodeHash(target.user_id, code);
    await pool.execute(
        `INSERT INTO mfa_email_codes (user_id, purpose, code_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))
         ON DUPLICATE KEY UPDATE code_hash = ?, expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE), created_at = NOW()`,
        [target.user_id, purpose, hash, EMAIL_CODE_MINUTES, hash, EMAIL_CODE_MINUTES]
    );
    const what = purpose === "LOGIN" ? "sign-in" : purpose === "SETUP" ? "two-factor setup" : "confirmation";
    try {
        await messageSender.sendEmail({
            to: target.email,
            subject: `Your MedSync ${what} code`,
            text: [
                target.name ? `Hi ${target.name},` : "Hello,", "",
                `Your MedSync ${what} code is: ${code}`, "",
                `It works once and expires in ${EMAIL_CODE_MINUTES} minutes. Never share it with anyone, including MedSync staff.`, "",
                purpose === "LOGIN" ? "If you did not try to sign in, someone may know your password. Please change it." : "If you did not ask for this code, you can ignore this email.", "",
                "MedSync"
            ].join("\n")
        });
    } catch (err) {
        await pool.execute("DELETE FROM mfa_email_codes WHERE user_id = ? AND purpose = ?", [target.user_id, purpose]).catch(() => {});
        console.warn(`[mfa] code email could not be sent: ${String(err && err.message || "unknown error").slice(0, 120)}`);
        throw new HttpError(502, "We could not send the email just now. Try again in a moment, or use a recovery code.");
    }
    return "sent";
}

// A matching, unexpired code is deleted in the same statement, so two requests with the same code cannot both succeed.
async function consumeEmailCode(userId, purpose, code) {
    const [gone] = await pool.execute(
        "DELETE FROM mfa_email_codes WHERE user_id = ? AND purpose = ? AND code_hash = ? AND expires_at > NOW()",
        [userId, purpose, emailCodeHash(userId, code)]
    );
    return gone.affectedRows === 1;
}

const emailTarget = async (userId) => (await pool.query("SELECT user_id, name, email FROM users WHERE user_id = ? AND is_active = 1", [userId]))[0][0];

// ---------------- Setup ----------------

// Starts (or restarts) setup. A new secret replaces any earlier unfinished one. Nothing changes at sign-in until enable() succeeds.
async function beginSetup(user, rawMethod) {
    const method = rawMethod === undefined || rawMethod === null || rawMethod === "" ? "APP" : String(rawMethod).toUpperCase();
    if (!METHODS.includes(method)) throw badRequest("method must be APP or EMAIL");
    const existing = await getRow(user.id);
    if (existing && existing.enabled_at) throw new HttpError(409, "Two-factor sign-in is already on. Turn it off first if you want to set it up again.");

    // The email method keeps a random placeholder in the secret column, which is never used.
    const secret = totp.generateSecret();
    const sealed = box.seal(secret);
    if (method === "EMAIL" && !messageSender.emailConfigured()) throw badRequest("Email is not set up on this server, so codes cannot be sent by email. Use an authenticator app instead.");
    await pool.execute(
        "INSERT INTO user_mfa (user_id, secret_enc, method) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE secret_enc = ?, method = ?, enabled_at = NULL, last_used_step = NULL, created_at = NOW()",
        [user.id, sealed, method, sealed, method]
    );
    if (method === "EMAIL") {
        const target = await emailTarget(user.id);
        const result = await sendEmailCode(target, "SETUP");
        if (result === "cooldown") throw new HttpError(429, "A code was just sent. Check your inbox, or wait a few seconds to ask for another.");
        return { method, email_hint: maskEmail(target.email), expires_minutes: EMAIL_CODE_MINUTES };
    }
    const url = totp.otpauthUrl({ secret, account: user.email });
    return { method, secret, otpauth_url: url, qr: qr.matrix(url) };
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

// Checks a six-digit code or a recovery code for a user who has two-factor ON. Returns "totp", "email", "recovery" or null.
// purpose is which emailed code counts (LOGIN when signing in, CONFIRM when turning off). A matching code is used up here,
// in one atomic statement, so two requests with the same code cannot both succeed.
async function matchCode(userId, rawCode, purpose = "LOGIN") {
    const code = String(rawCode || "").trim();
    const row = await getRow(userId);
    if (!row || !row.enabled_at) return null;
    if (/^\d{6}$/.test(code)) {
        if (row.method === "EMAIL") return (await consumeEmailCode(userId, purpose, code)) ? "email" : null;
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
async function checkCode(userId, rawCode, purpose = "LOGIN") {
    await assertNotBlocked(userId);
    const method = await matchCode(userId, rawCode, purpose);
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

// Finishes setup: the user types the code their app shows (or the one emailed to them). Returns the recovery codes, which are never shown again.
async function enable(user, rawCode, ip) {
    await assertNotBlocked(user.id);
    const row = await getRow(user.id);
    if (!row) throw badRequest("Start the setup first.");
    if (row.enabled_at) throw new HttpError(409, "Two-factor sign-in is already on.");
    const code = String(rawCode || "").trim();
    let step = null;
    let ok = false;
    if (row.method === "EMAIL") {
        ok = /^\d{6}$/.test(code) && await consumeEmailCode(user.id, "SETUP", code);
    } else {
        const secret = readSecret(row);
        step = secret ? totp.verify(secret, code) : null;
        ok = step !== null;
    }
    if (!ok) {
        await countFailure(user.id);
        throw badRequest(row.method === "EMAIL"
            ? "That code is not correct or has expired. Ask for a new one."
            : "That code is not correct. Check that your phone's clock is automatic and try the newest code.");
    }
    const codes = await withTransaction(async (conn) => {
        await conn.execute("UPDATE user_mfa SET enabled_at = NOW(), last_used_step = ? WHERE user_id = ?", [step, user.id]);
        const written = await writeNewRecoveryCodes(conn, user.id);
        await writeAudit({ userId: user.id, action: "MFA_ENABLED", entityType: "user", entityId: user.id, details: { method: row.method }, ip }, conn);
        return written;
    });
    await clearFailures(user.id);
    return { enabled: true, method: row.method, recovery_codes: codes };
}

// Emails a CONFIRM code, so someone who uses the email method can turn two-factor off or make new recovery codes.
async function sendConfirmCode(user) {
    const row = await getRow(user.id);
    if (!row || !row.enabled_at) throw badRequest("Two-factor sign-in is not on.");
    if (row.method !== "EMAIL") throw badRequest("You use an authenticator app. Open it to get the code.");
    const target = await emailTarget(user.id);
    if ((await sendEmailCode(target, "CONFIRM")) === "cooldown") throw new HttpError(429, "A code was just sent. Check your inbox, or wait a few seconds to ask for another.");
    return { sent: true, email_hint: maskEmail(target.email), expires_minutes: EMAIL_CODE_MINUTES };
}

// Turning off, and making new recovery codes, both need the password and a current code.
async function confirmSensitive(user, input) {
    if (!(await isEnabled(user.id))) throw badRequest("Two-factor sign-in is not on.");
    await requirePassword(user.id, input.password);
    const method = await checkCode(user.id, input.code, "CONFIRM");
    if (!method) throw badRequest("That code is not correct.");
    return method;
}

async function disable(user, input, ip) {
    if (user.role && await isRequired(user.role)) throw forbidden("Your administrator requires two-factor sign-in for your role, so it cannot be turned off.");
    const method = await confirmSensitive(user, input);
    await withTransaction(async (conn) => {
        await removeAll(conn, user.id);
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

// Everything two-factor keeps for one person: the method, recovery codes, emailed codes, remembered devices and open reset links.
async function removeAll(conn, userId) {
    await conn.execute("DELETE FROM mfa_recovery_codes WHERE user_id = ?", [userId]);
    const [gone] = await conn.execute("DELETE FROM user_mfa WHERE user_id = ?", [userId]);
    await conn.execute("DELETE FROM mfa_email_codes WHERE user_id = ?", [userId]).catch((e) => { if (!missingTable(e)) throw e; });
    await conn.execute("DELETE FROM mfa_trusted_devices WHERE user_id = ?", [userId]).catch((e) => { if (!missingTable(e)) throw e; });
    await conn.execute("DELETE FROM mfa_reset_links WHERE user_id = ?", [userId]).catch((e) => { if (!missingTable(e)) throw e; });
    return gone.affectedRows > 0;
}

// An administrator removes two-factor from someone who lost their phone and recovery codes. Also signs them out everywhere.
async function adminReset(conn, userId) {
    const had = await removeAll(conn, userId);
    await conn.execute("UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL", [userId]);
    return had;
}

// ---------------- Remembered devices ----------------

const deviceHash = (token) => box.keyedHash("mfa-device", token);

// "Chrome on Windows": enough for the owner to recognise the browser in their list.
function describeAgent(userAgent) {
    const ua = String(userAgent || "");
    const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
    const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "an unknown system";
    return `${browser} on ${os}`;
}

async function rememberDevice(userId, userAgent) {
    const token = crypto.randomBytes(32).toString("hex");
    await pool.execute(
        "INSERT INTO mfa_trusted_devices (user_id, token_hash, label, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))",
        [userId, deviceHash(token), describeAgent(userAgent).slice(0, 120), DEVICE_DAYS]
    );
    // Keep the list short: the oldest ones go first.
    await pool.query(
        "DELETE FROM mfa_trusted_devices WHERE user_id = ? AND id NOT IN (SELECT id FROM (SELECT id FROM mfa_trusted_devices WHERE user_id = ? ORDER BY id DESC LIMIT ?) keep)",
        [userId, userId, MAX_DEVICES]
    );
    return { device_token: token, device_days: DEVICE_DAYS };
}

// True when this browser's token belongs to this user, is not expired and has not been forgotten.
async function isTrusted(userId, rawToken) {
    if (typeof rawToken !== "string" || !/^[0-9a-f]{64}$/.test(rawToken)) return false;
    try {
        const [rows] = await pool.query("SELECT id FROM mfa_trusted_devices WHERE user_id = ? AND token_hash = ? AND expires_at > NOW()", [userId, deviceHash(rawToken)]);
        if (!rows.length) return false;
        await pool.execute("UPDATE mfa_trusted_devices SET last_used_at = NOW() WHERE id = ?", [rows[0].id]);
        return true;
    } catch (err) {
        if (missingTable(err)) return false;
        throw err;
    }
}

async function listDevices(userId) {
    const [rows] = await pool.query(
        "SELECT id, label, created_at, last_used_at, expires_at FROM mfa_trusted_devices WHERE user_id = ? AND expires_at > NOW() ORDER BY COALESCE(last_used_at, created_at) DESC", [userId]);
    return rows;
}

async function forgetDevice(userId, id, ip) {
    const [gone] = await pool.execute("DELETE FROM mfa_trusted_devices WHERE user_id = ? AND id = ?", [userId, Number(id) || 0]);
    if (!gone.affectedRows) throw new HttpError(404, "Device not found");
    await writeAudit({ userId, action: "MFA_DEVICE_FORGOTTEN", entityType: "user", entityId: userId, ip }).catch(() => {});
    return { forgotten: 1 };
}

async function forgetAllDevices(userId, ip, db = pool) {
    const [gone] = await db.execute("DELETE FROM mfa_trusted_devices WHERE user_id = ?", [userId]).catch((e) => { if (missingTable(e)) return [{ affectedRows: 0 }]; throw e; });
    if (gone.affectedRows) await writeAudit({ userId, action: "MFA_DEVICES_FORGOTTEN", entityType: "user", entityId: userId, details: { count: gone.affectedRows }, ip }).catch(() => {});
    return { forgotten: gone.affectedRows };
}

// ---------------- Turning off by emailed link ----------------

const resetHash = (token) => box.keyedHash("mfa-reset", token);

// Needs the email AND the password, so only someone who knows the password can ask. The answer is always the same,
// so it cannot be used to learn which emails have accounts or which have two-factor.
async function requestReset(input, ip) {
    const address = String(input.email || "").trim().toLowerCase();
    const [rows] = address ? await pool.execute("SELECT user_id, name, email, password_hash, is_active FROM users WHERE email = ?", [address]) : [[]];
    const user = rows[0];
    const passwordOk = await bcrypt.compare(String(input.password || ""), user ? user.password_hash : DUMMY_HASH);
    if (user && user.is_active && passwordOk && (await isEnabled(user.user_id))) {
        const [recent] = await pool.query("SELECT 1 FROM mfa_reset_links WHERE user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL ? SECOND) LIMIT 1", [user.user_id, RESET_LINK_COOLDOWN_SECONDS]);
        if (!recent.length) {
            const token = crypto.randomBytes(32).toString("hex");
            await pool.execute("DELETE FROM mfa_reset_links WHERE user_id = ? AND used_at IS NULL", [user.user_id]);
            await pool.execute("INSERT INTO mfa_reset_links (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))", [user.user_id, resetHash(token), RESET_LINK_MINUTES]);
            await writeAudit({ userId: user.user_id, action: "MFA_RESET_REQUESTED", entityType: "user", entityId: user.user_id, ip }).catch(() => {});
            const link = `${messageSender.frontendUrl()}/reset-two-factor?token=${encodeURIComponent(token)}`;
            try {
                await messageSender.sendEmail({
                    to: user.email,
                    subject: "Turn off two-factor sign-in for MedSync",
                    text: [
                        user.name ? `Hi ${user.name},` : "Hello,", "",
                        "Someone (hopefully you) asked to turn off two-factor sign-in for your MedSync account because the phone and recovery codes are not available.", "",
                        "Open this link to turn it off:", link, "",
                        `The link works once and expires in ${RESET_LINK_MINUTES} minutes. After that you can sign in with your password and set two-factor up again from your profile.`, "",
                        "If this was not you, do NOT open the link. Your password is still needed to sign in, but please change it.", "",
                        "MedSync"
                    ].join("\n")
                });
            } catch (err) {
                console.warn(`[mfa] reset email could not be sent: ${String(err && err.message || "unknown error").slice(0, 120)}`);
            }
        }
    }
    return { sent: true };
}

// The page opened from the emailed link sends the token here with POST (never GET: mail scanners open links).
async function confirmReset(rawToken, ip) {
    if (typeof rawToken !== "string" || rawToken.length < 20 || rawToken.length > 200) throw badRequest("This link is not valid.");
    let userId = null;
    await withTransaction(async (conn) => {
        const [rows] = await conn.execute("SELECT id, user_id, used_at, (expires_at < NOW()) AS expired FROM mfa_reset_links WHERE token_hash = ? FOR UPDATE", [resetHash(rawToken)]);
        if (!rows.length) throw badRequest("This link is not valid.");
        const row = rows[0];
        if (row.used_at) throw new HttpError(409, "This link has already been used.");
        if (Number(row.expired)) throw new HttpError(410, "This link has expired. Ask for a new one from the sign-in page.");
        await conn.execute("UPDATE mfa_reset_links SET used_at = NOW() WHERE id = ?", [row.id]);
        await adminReset(conn, row.user_id); // also removes the open links; this one stays marked as used below
        await conn.execute("INSERT INTO mfa_reset_links (user_id, token_hash, expires_at, used_at) VALUES (?, ?, NOW(), NOW())", [row.user_id, resetHash(rawToken)]).catch(() => {});
        await writeAudit({ userId: row.user_id, action: "MFA_RESET_BY_EMAIL", entityType: "user", entityId: row.user_id, ip }, conn);
        userId = row.user_id;
    });
    const target = await emailTarget(userId);
    if (target) {
        messageSender.sendEmail({
            to: target.email,
            subject: "Two-factor sign-in was turned off",
            text: [target.name ? `Hi ${target.name},` : "Hello,", "", "Two-factor sign-in was turned off for your MedSync account using the emailed link, and you were signed out everywhere.", "If this was not you, change your password now and set two-factor up again.", "", "MedSync"].join("\n")
        }).catch(() => {});
    }
    return { reset: true };
}

// ---------------- Sign-in challenge ----------------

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

// "Send me a new code" on the sign-in step. Only for the email method.
async function resendLoginCode(mfaToken) {
    const userId = readChallenge(mfaToken);
    const state = await info(userId);
    if (!state.enabled || state.method !== "EMAIL") throw badRequest("This sign-in does not use emailed codes.");
    const target = await emailTarget(userId);
    if (!target) throw unauthorized("Invalid sign-in");
    if ((await sendEmailCode(target, "LOGIN")) === "cooldown") throw new HttpError(429, "A code was just sent. Check your inbox, or wait a few seconds to ask for another.");
    return { sent: true, email_hint: maskEmail(target.email), expires_minutes: EMAIL_CODE_MINUTES };
}

module.exports = {
    adminReset, beginSetup, challengeToken, checkCode, clearPolicyCache, confirmReset, disable, enable, forgetAllDevices, forgetDevice, getPolicy,
    info, isEnabled, isRequired, isTrusted, listDevices, maskEmail, readChallenge, regenerateRecoveryCodes, rememberDevice, requestReset, resendLoginCode,
    sendConfirmCode, sendEmailCode, setPolicy, setupRequired, status, METHODS, POLICY_ROLES
};
