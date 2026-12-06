const authService = require("../services/authService");
const mfaService = require("../services/mfaService");
const phoneService = require("../services/phoneService");
const { clearFailures, recordFailure } = require("../middleware/loginThrottle");
const { clearPasswordFailures, recordPasswordFailure } = require("../middleware/passwordThrottle");

const COOKIE_OPTS = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
};

const REFRESH_COOKIE_OPTS = {
    ...COOKIE_OPTS,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: "/api/auth"
};

async function register(req, res) {
    const user = await authService.register(req.body || {});
    res.status(201).json({
        success: true,
        message: "Registration successful. Please check your email to verify your account before signing in.",
        data: { user }
    });
}

// POST only, and the token is read from the body: link scanners that merely open URLs must not be able to verify anyone.
async function verifyEmail(req, res) {
    const data = await authService.verifyEmail(req.body && req.body.token, req.ip);
    res.json({ success: true, message: "Your email has been verified. You can now sign in.", data });
}

async function resendVerification(req, res) {
    const data = await authService.resendVerification(req.body || {});
    res.json({ success: true, message: "If that address belongs to an account waiting for verification, a new link has been sent.", data });
}

// Set HttpOnly cookies for enterprise browser sessions
function startSession(res, data) {
    res.cookie("auth_token", data.token, { ...COOKIE_OPTS, maxAge: 24 * 60 * 60 * 1000 });
    if (data.refreshToken) {
        res.cookie("refresh_token", data.refreshToken, REFRESH_COOKIE_OPTS);
    }
}

async function login(req, res) {
    try {
        const data = await authService.login(req.body || {}, req.ip, req.headers["user-agent"]);
        await clearFailures(req);

        // Password right, two-factor on: no session (and no cookies) until the code is checked.
        if (data.mfa_required) return res.json({ success: true, message: data.method === "EMAIL" ? "Enter the code we emailed you" : "Enter the code from your authenticator app", data });

        startSession(res, data);
        res.json({ success: true, message: "Login successful", data });
    } catch (error) {
        // A 403 means the password was right but the email is unverified: not a guessing attempt.
        if (error.status !== 403) await recordFailure(req);
        throw error;
    }
}

async function loginMfa(req, res) {
    const data = await authService.verifyMfaLogin(req.body || {}, req.ip, req.headers["user-agent"]);
    startSession(res, data);
    res.json({ success: true, message: "Login successful", data });
}

// "Send me a new code" while signing in (email method).
async function loginMfaResend(req, res) {
    res.json({ success: true, message: "A new code was sent.", data: await authService.resendMfaCode(req.body || {}) });
}

async function mfaStatus(req, res) {
    res.json({ success: true, message: "Two-factor status", data: await mfaService.status(req.user.id, req.user.role) });
}

async function mfaSetup(req, res) {
    const data = await mfaService.beginSetup(req.user, (req.body || {}).method);
    res.json({ success: true, message: data.method === "EMAIL" ? "We emailed you a code. Enter it to finish." : "Scan the QR code with your authenticator app, then enter the code it shows.", data });
}

// Emails a confirmation code to someone who uses the email method, before turning two-factor off.
async function mfaSendCode(req, res) {
    res.json({ success: true, message: "We emailed you a code.", data: await mfaService.sendConfirmCode(req.user) });
}

async function mfaDevices(req, res) {
    res.json({ success: true, message: "Remembered devices", data: await mfaService.listDevices(req.user.id) });
}
async function mfaForgetDevice(req, res) {
    res.json({ success: true, message: "That device will ask for a code next time.", data: await mfaService.forgetDevice(req.user.id, req.params.deviceId, req.ip) });
}
async function mfaForgetAllDevices(req, res) {
    res.json({ success: true, message: "Every device will ask for a code next time.", data: await mfaService.forgetAllDevices(req.user.id, req.ip) });
}

// Public. Always the same answer, so it cannot be used to find out who has an account or two-factor.
async function mfaResetRequest(req, res) {
    const data = await mfaService.requestReset(req.body || {}, req.ip);
    res.json({ success: true, message: "If that email and password belong to an account with two-factor on, we sent a link to turn it off.", data });
}
async function mfaResetConfirm(req, res) {
    const data = await mfaService.confirmReset((req.body || {}).token, req.ip);
    res.json({ success: true, message: "Two-factor sign-in is off. You can sign in with your password.", data });
}

async function mfaEnable(req, res) {
    const data = await mfaService.enable(req.user, (req.body || {}).code, req.ip);
    res.json({ success: true, message: "Two-factor sign-in is on. Save your recovery codes now: they are not shown again.", data });
}

async function mfaDisable(req, res) {
    res.json({ success: true, message: "Two-factor sign-in is off.", data: await mfaService.disable(req.user, req.body || {}, req.ip) });
}

async function mfaRecoveryCodes(req, res) {
    res.json({ success: true, message: "New recovery codes created. The old ones no longer work.", data: await mfaService.regenerateRecoveryCodes(req.user, req.body || {}, req.ip) });
}

async function refresh(req, res) {
    const raw = req.cookies?.refresh_token || req.body?.refreshToken;
    const data = await authService.rotateRefreshToken(raw, {
        ip: req.ip,
        userAgent: req.headers["user-agent"]
    });

    res.cookie("auth_token", data.token, { ...COOKIE_OPTS, maxAge: 24 * 60 * 60 * 1000 });
    res.cookie("refresh_token", data.refreshToken, REFRESH_COOKIE_OPTS);

    res.json({ success: true, message: "Token refreshed successfully", data });
}

async function logout(req, res) {
    const raw = req.cookies?.refresh_token || req.body?.refreshToken;
    // This route has no authenticate step (an expired access token must still be able to sign out), so req.user is never set here.
    // Holding the refresh token is enough to revoke it.
    if (raw) {
        await authService.revokeRefreshToken(raw);
    }
    res.clearCookie("auth_token", COOKIE_OPTS);
    res.clearCookie("refresh_token", REFRESH_COOKIE_OPTS);
    res.json({ success: true, message: "Logged out successfully" });
}

async function me(req, res) {
    const user = await authService.getMe(req.user.id);
    res.json({ success: true, message: "Profile retrieved successfully", data: { user } });
}

async function updateMe(req, res) {
    const user = await authService.updateProfile(req.user.id, req.user.role, req.body || {}, req.ip);
    res.json({ success: true, message: "Profile updated successfully", data: { user } });
}

async function sendPhoneCode(req, res) {
    const data = await phoneService.start(req.user.id, req.body || {}, req.ip);
    res.json({ success: true, message: data.delivery === "console" ? "SMS is not set up; the code was printed in the server terminal (development only)." : "A verification code was sent by SMS.", data });
}

async function verifyPhone(req, res) {
    const data = await phoneService.confirm(req.user.id, req.body || {}, req.ip);
    res.json({ success: true, message: "Your phone number is verified.", data });
}

async function changePassword(req, res) {
    try {
        const data = await authService.changePassword(req.user.id, req.body || {}, req.ip);
        await clearPasswordFailures(req.user.id);
        res.cookie("auth_token", data.token, { ...COOKIE_OPTS, maxAge: 24 * 60 * 60 * 1000 });
        res.json({ success: true, message: "Password changed successfully", data });
    } catch (error) {
        if (error.status === 400 && /Current password/.test(error.message)) await recordPasswordFailure(req.user.id);
        throw error;
    }
}

module.exports = {
    changePassword,
    login,
    loginMfa,
    loginMfaResend,
    logout,
    me,
    mfaDevices,
    mfaDisable,
    mfaEnable,
    mfaForgetAllDevices,
    mfaForgetDevice,
    mfaRecoveryCodes,
    mfaResetConfirm,
    mfaResetRequest,
    mfaSendCode,
    mfaSetup,
    mfaStatus,
    refresh,
    register,
    resendVerification,
    sendPhoneCode,
    updateMe,
    verifyPhone,
    verifyEmail
};
