// Protects secrets that must be stored but never shown again (the authenticator secret) and makes keyed hashes of codes.
// AES-256-GCM: a changed or truncated value fails to open instead of returning garbage.
//
// The key comes from MFA_ENCRYPTION_KEY (32+ characters) when it is set, otherwise from JWT_SECRET.
// Set MFA_ENCRYPTION_KEY on its own if you ever rotate JWT_SECRET: changing the key makes every stored authenticator
// secret unreadable, and an administrator would then have to reset two-factor for each user.
const crypto = require("crypto");
const { jwtSecret } = require("../config/env");

const material = () => (process.env.MFA_ENCRYPTION_KEY && process.env.MFA_ENCRYPTION_KEY.length >= 32 ? process.env.MFA_ENCRYPTION_KEY : jwtSecret);
// A separate key per purpose, so a value made for one use can never be accepted for another.
const deriveKey = (label) => crypto.createHash("sha256").update(`${label}|${material()}`).digest();

function seal(plain) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey("mfa-secret"), iv);
    const encrypted = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
    return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(":");
}

function open(sealed) {
    const [version, iv, tag, data] = String(sealed).split(":");
    if (version !== "v1" || !iv || !tag || !data) throw new Error("Unreadable secret");
    const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey("mfa-secret"), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

const keyedHash = (label, value) => crypto.createHmac("sha256", deriveKey(label)).update(String(value)).digest("hex");

module.exports = { deriveKey, keyedHash, open, seal };
