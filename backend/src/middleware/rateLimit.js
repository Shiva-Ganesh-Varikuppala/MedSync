const { HttpError } = require("../utils/httpError");
const store = require("../utils/throttleStore");

// Counts every request (not only failures) per key and answers 429 once the limit is reached.
// Backed by the same table as the login throttle, so a restart does not reset it.
const HOUR = 60 * 60 * 1000;

function rateLimit({ scope, max, windowMs = HOUR, message = "Too many requests. Please try again later.", keyOf = (req) => req.ip }) {
    return async function limiter(req, res, next) {
        try {
            const key = String(keyOf(req));
            if (await store.isBlocked(scope, key, max)) return next(new HttpError(429, message));
            await store.recordFailure(scope, key, windowMs);
            next();
        } catch (err) { next(err); }
    };
}

const emailOf = (req) => String((req.body && req.body.email) || "").trim().toLowerCase().slice(0, 150);

// Limits, per IP (and per email for resend). Override in .env if needed.
const num = (name, fallback) => Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback;

const registerLimit = rateLimit({ scope: "register", max: num("REGISTER_MAX_PER_HOUR", 20), message: "Too many sign-ups from this network. Please try again later." });
const verifyLimit = rateLimit({ scope: "verify-email", max: num("VERIFY_MAX_PER_HOUR", 30), message: "Too many attempts. Please try again later." });
const resendLimit = rateLimit({ scope: "resend-verification", max: num("RESEND_MAX_PER_HOUR", 5), keyOf: (req) => `${req.ip}|${emailOf(req)}`, message: "Too many requests. Please try again in an hour." });

// Phone codes: per signed-in user (these routes run after authenticate).
const phoneSendLimit = rateLimit({ scope: "phone-send", max: num("PHONE_SEND_MAX_PER_HOUR", 5), keyOf: (req) => `u${req.user.id}`, message: "Too many codes requested. Please try again in an hour." });
const phoneVerifyLimit = rateLimit({ scope: "phone-verify", max: num("PHONE_VERIFY_MAX_PER_HOUR", 30), keyOf: (req) => `u${req.user.id}`, message: "Too many attempts. Please try again later." });

// Second step of signing in (the code from the authenticator app). Per IP, on top of the per-user wrong-code limit in mfaService.
const mfaLoginLimit = rateLimit({ scope: "mfa-login", max: num("MFA_LOGIN_MAX_PER_15_MIN", 40), windowMs: 15 * 60 * 1000, message: "Too many attempts. Please try again in a few minutes." });

// Emailed two-factor codes asked for by a signed-in user, and the public "turn off two-factor by emailed link" request.
const mfaSendLimit = rateLimit({ scope: "mfa-send", max: num("MFA_SEND_MAX_PER_HOUR", 10), keyOf: (req) => `u${req.user.id}`, message: "Too many codes requested. Please try again in an hour." });
const mfaResetLimit = rateLimit({ scope: "mfa-reset", max: num("MFA_RESET_MAX_PER_HOUR", 5), keyOf: (req) => `${req.ip}|${emailOf(req)}`, message: "Too many requests. Please try again in an hour." });

// Public prescription check (the page behind the QR code). Per IP; a pharmacy scanning many prescriptions stays well below this.
const rxVerifyLimit = rateLimit({ scope: "rx-verify", max: num("RX_VERIFY_MAX_PER_HOUR", 120), message: "Too many checks from this network. Please try again later." });

const resetAllRateLimits = () => Promise.all(["register", "verify-email", "resend-verification", "phone-send", "phone-verify", "mfa-login", "mfa-send", "mfa-reset", "rx-verify"].map((s) => store.clearAll(s)));

module.exports = { rateLimit, registerLimit, verifyLimit, resendLimit, phoneSendLimit, phoneVerifyLimit, mfaLoginLimit, mfaSendLimit, mfaResetLimit, rxVerifyLimit, resetAllRateLimits };
