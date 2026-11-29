const express = require("express");
const { authenticate } = require("../middleware/auth");
const { rxVerifyLimit } = require("../middleware/rateLimit");
const asyncHandler = require("../utils/asyncHandler");
const verifyService = require("../services/verifyService");

const router = express.Router();

// Public: the page behind a prescription's QR code. Rate limited per IP, and it answers with very little (see verifyService).
router.get("/prescription/:code", rxVerifyLimit, asyncHandler(async (req, res) => {
    res.json({ success: true, message: "Prescription check", data: await verifyService.check(req.params.code, req.ip) });
}));

// The QR code, link and fingerprint of one prescription, for the people who may see it (its doctor, its patient, pharmacy staff).
router.get("/prescriptions/:prescriptionId/qr", authenticate, asyncHandler(async (req, res) => {
    res.json({ success: true, message: "Verification code", data: await verifyService.forUser(req.user, req.params.prescriptionId) });
}));

module.exports = router;
