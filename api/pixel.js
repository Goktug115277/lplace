import { getClientIp, placePixel } from './_store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        res.status(400).json({ ok: false, reason: 'invalid' });
        return;
      }
    }
    const ip = getClientIp(req);
    const clientId = typeof body?.clientId === 'string' ? body.clientId : '';
    const result = await placePixel(ip, clientId, body);
    if (!result.ok) {
      res.status(result.status || 400).json(result);
      return;
    }
    res.status(200).json(result);
  } catch (err) {
    console.error('Pixel API error:', err.message);
    res.status(500).json({ ok: false, reason: 'error' });
  }
}
