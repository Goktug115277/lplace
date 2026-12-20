import { getHealthInfo } from './_store.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const info = await getHealthInfo();
    res.status(200).json(info);
  } catch (err) {
    console.error('Health API error:', err.message);
    res.status(500).json({ ok: false });
  }
}
