import { buildSessionCookie, getOrigin, getSessionSecret, signSteamId } from './_session.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const secret = getSessionSecret();
  if (!secret) {
    res.status(500).json({ error: 'Server configuration error: SESSION_SECRET is not set' });
    return;
  }

  const origin = getOrigin(req);
  const query = req.query || {};

  if (query['openid.mode'] !== 'id_res' || !query['openid.claimed_id']) {
    res.writeHead(302, { Location: `${origin}/?steam_auth=cancelled` });
    res.end();
    return;
  }

  // Steam OpenID 2.0 署名検証
  const verifyParams = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith('openid.') && typeof value === 'string') {
      verifyParams.set(key, value);
    }
  }
  verifyParams.set('openid.mode', 'check_authentication');

  try {
    const verifyRes = await fetch('https://steamcommunity.com/openid/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: verifyParams.toString(),
      signal: AbortSignal.timeout(10000)
    });

    const bodyText = await verifyRes.text();
    if (!verifyRes.ok || !bodyText.includes('is_valid:true')) {
      res.writeHead(302, { Location: `${origin}/?steam_auth=invalid` });
      res.end();
      return;
    }

    const idMatch = String(query['openid.claimed_id']).match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
    if (!idMatch) {
      res.writeHead(302, { Location: `${origin}/?steam_auth=invalid_id` });
      res.end();
      return;
    }

    const steamId = idMatch[1];
    const token = signSteamId(steamId, secret);
    const isSecure = origin.startsWith('https://');

    res.setHeader('Set-Cookie', buildSessionCookie(token, isSecure));
    res.writeHead(302, { Location: `${origin}/` });
    res.end();
  } catch (err) {
    console.error('Steam OpenID callback error:', err);
    res.writeHead(302, { Location: `${origin}/?steam_auth=error` });
    res.end();
  }
}
