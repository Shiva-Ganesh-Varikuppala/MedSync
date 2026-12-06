const express = require("express");
const controller = require("../controllers/authController");
const { authenticate } = require("../middleware/auth");
const { checkThrottle } = require("../middleware/loginThrottle");
const { checkPasswordThrottle } = require("../middleware/passwordThrottle");
const { mfaLoginLimit, mfaResetLimit, mfaSendLimit, phoneSendLimit, phoneVerifyLimit, registerLimit, resendLimit, verifyLimit } = require("../middleware/rateLimit");
const asyncHandler = require("../utils/asyncHandler");

const router = express.Router();
router.post("/register", registerLimit, asyncHandler(controller.register));
router.post("/verify-email", verifyLimit, asyncHandler(controller.verifyEmail));
router.post("/resend-verification", resendLimit, asyncHandler(controller.resendVerification));
router.post("/login", checkThrottle, asyncHandler(controller.login));
router.post("/login/mfa", mfaLoginLimit, asyncHandler(controller.loginMfa));
router.post("/login/mfa/resend", mfaLoginLimit, asyncHandler(controller.loginMfaResend));
router.post("/refresh", asyncHandler(controller.refresh));
router.post("/logout", asyncHandler(controller.logout));
router.get("/me", authenticate, asyncHandler(controller.me));
router.put("/me", authenticate, asyncHandler(controller.updateMe));
router.post("/phone/send-code", authenticate, phoneSendLimit, asyncHandler(controller.sendPhoneCode));
router.post("/phone/verify", authenticate, phoneVerifyLimit, asyncHandler(controller.verifyPhone));
router.put("/password", authenticate, checkPasswordThrottle, asyncHandler(controller.changePassword));

// Two-factor sign-in (authenticator app). Setup, status and turning off need a signed-in session.
router.get("/mfa", authenticate, asyncHandler(controller.mfaStatus));
router.post("/mfa/setup", authenticate, asyncHandler(controller.mfaSetup));
router.post("/mfa/enable", authenticate, asyncHandler(controller.mfaEnable));
router.post("/mfa/disable", authenticate, asyncHandler(controller.mfaDisable));
router.post("/mfa/recovery-codes", authenticate, asyncHandler(controller.mfaRecoveryCodes));
// Email method: a code to confirm turning off. Remembered devices. And the public emailed-link route for a lost phone.
router.post("/mfa/send-code", authenticate, mfaSendLimit, asyncHandler(controller.mfaSendCode));
router.get("/mfa/devices", authenticate, asyncHandler(controller.mfaDevices));
router.delete("/mfa/devices", authenticate, asyncHandler(controller.mfaForgetAllDevices));
router.delete("/mfa/devices/:deviceId", authenticate, asyncHandler(controller.mfaForgetDevice));
router.post("/mfa/reset-request", mfaResetLimit, asyncHandler(controller.mfaResetRequest));
router.post("/mfa/reset-confirm", verifyLimit, asyncHandler(controller.mfaResetConfirm));

module.exports = router;
