import { buildClearSessionCookie, getOrigin } from './_session.js';

export default function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const isSecure = getOrigin(req).startsWith('https://');
  res.setHeader('Set-Cookie', buildClearSessionCookie(isSecure));
  res.status(200).json({ ok: true });
}
