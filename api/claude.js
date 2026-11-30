const { guard } = require('./_auth');

module.exports = async function handler(req, res) {
  if (!guard(req, res)) return;
  if (req.method !== 'POST') return res.status(405).end();

  try {
    // Allow model override from body, default to Sonnet
    const body = req.body;
    if (!body.model) body.model = 'claude-sonnet-4-6';

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (e) {
    console.error('Claude proxy error:', e);
    return res.status(500).json({ error: { message: e.message } });
  }
};
