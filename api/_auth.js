// Shared request guard for every /api endpoint.
//
// Accepted credentials (sent as "Authorization: Bearer <token>"):
//   - a session token issued by /api/auth (HMAC-signed with APP_PASSWORD, 30-day expiry)
//   - the older v2 session token, so browsers that are already signed in stay signed in
//   - INGEST_API_KEY, for automations such as the nightly Zoom import
// If APP_PASSWORD is not set at all the CRM runs in open mode, as before.
const crypto = require('crypto');

const SESSION_DAYS = 30;

function sign(payload, secret) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function issueToken() {
  const secret = process.env.APP_PASSWORD;
  if (!secret) return 'open';
  const exp = Date.now() + SESSION_DAYS * 24 * 3600 * 1000;
  const payload = `v3.${exp}`;
  return `${payload}.${sign(payload, secret)}`;
}

function isValidToken(token) {
  const secret = process.env.APP_PASSWORD;
  if (!secret) return true;
  if (!token) return false;

  const ingestKey = process.env.INGEST_API_KEY;
  if (ingestKey && safeEqual(token, ingestKey)) return true;

  const parts = token.split('.');
  if (parts.length === 3 && parts[0] === 'v3') {
    const payload = `${parts[0]}.${parts[1]}`;
    const exp = Number(parts[1]);
    return Number.isFinite(exp) && exp > Date.now() && safeEqual(parts[2], sign(payload, secret));
  }

  const legacy = Buffer.from(`${secret}:synersage-crm:v2`).toString('base64');
  return safeEqual(token, legacy);
}

function bearer(req) {
  const h = req.headers && (req.headers.authorization || req.headers.Authorization);
  if (!h || typeof h !== 'string') return '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

// Returns true when the handler may continue. Answers OPTIONS and 401 itself.
function guard(req, res) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return false;
  }
  if (!isValidToken(bearer(req))) {
    res.status(401).json({ error: 'Not signed in' });
    return false;
  }
  return true;
}

module.exports = { guard, issueToken, isValidToken, safeEqual };
