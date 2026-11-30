const { issueToken, safeEqual } = require('./_auth');

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).end();

  const APP_PASSWORD = process.env.APP_PASSWORD;

  // No password set → open access
  if (!APP_PASSWORD) {
    return res.json({ success: true, token: 'open' });
  }

  const { password } = req.body || {};
  if (!password || !safeEqual(password, APP_PASSWORD)) {
    return res.status(401).json({ error: 'Incorrect password' });
  }

  return res.json({ success: true, token: issueToken() });
};
