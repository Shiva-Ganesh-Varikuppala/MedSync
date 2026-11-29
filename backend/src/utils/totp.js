// Time-based one-time passwords (RFC 6238) for authenticator apps such as Google Authenticator, Microsoft Authenticator and Authy.
// Written with Node's crypto only. SHA-1, 6 digits and a 30-second step are what those apps expect.
const crypto = require("crypto");

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;
const DIGITS = 6;

function base32Encode(buffer) {
    let bits = 0, value = 0, out = "";
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            out += ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
        value &= (1 << bits) - 1;
    }
    if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
    return out;
}

function base32Decode(text) {
    const clean = String(text).toUpperCase().replace(/[\s=-]/g, "");
    let bits = 0, value = 0;
    const out = [];
    for (const ch of clean) {
        const index = ALPHABET.indexOf(ch);
        if (index === -1) throw new Error("Invalid base32 character");
        value = (value << 5) | index;
        bits += 5;
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 255);
            bits -= 8;
            value &= (1 << bits) - 1;
        }
    }
    return Buffer.from(out);
}

// One code for one counter value (RFC 4226).
function hotp(key, counter) {
    const message = Buffer.alloc(8);
    message.writeBigUInt64BE(BigInt(counter));
    const hash = crypto.createHmac("sha1", key).update(message).digest();
    const offset = hash[hash.length - 1] & 15;
    const binary = ((hash[offset] & 127) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
    return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / STEP_SECONDS);
const generateSecret = () => base32Encode(crypto.randomBytes(20)); // 160 bits, shown as 32 letters and digits
const codeAt = (secret, ms = Date.now()) => hotp(base32Decode(secret), stepAt(ms));

const same = (a, b) => {
    const x = Buffer.from(a), y = Buffer.from(b);
    return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Returns the time step the code belongs to, or null when it is wrong.
// `window` allows for a phone clock that is a little off (1 = one step before and after, so about 30 seconds either way).
// `after` is the last step already used: a code from that step or an earlier one is refused, so a code works only once.
function verify(secret, code, { window = 1, now = Date.now(), after = null } = {}) {
    if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
    const key = base32Decode(secret);
    const current = stepAt(now);
    let found = null;
    for (let step = current - window; step <= current + window; step++) {
        if (after !== null && step <= after) continue;
        if (same(hotp(key, step), code) && found === null) found = step; // keeps checking the rest, so timing does not show which step matched
    }
    return found;
}

function otpauthUrl({ secret, account, issuer = "MedSync" }) {
    return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

module.exports = { base32Decode, base32Encode, codeAt, generateSecret, hotp, otpauthUrl, stepAt, verify, STEP_SECONDS };
