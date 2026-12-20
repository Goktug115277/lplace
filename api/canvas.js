import { getCanvasState, getClientIp } from './_store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const ip = getClientIp(req);
    const clientId = typeof req.query?.clientId === 'string' ? req.query.clientId : '';
    const since = req.query?.since;
    const state = await getCanvasState(ip, clientId, since);
    res.status(200).json(state);
  } catch (err) {
    console.error('Canvas API error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
}
