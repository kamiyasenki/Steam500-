import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'steam_gacha_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 7; // 7日間

export function getOrigin(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || 'steamrandompick.vercel.app')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

export function getSessionSecret() {
  return process.env.SESSION_SECRET || '';
}

export function signSteamId(steamId, secret = getSessionSecret()) {
  if (!secret || !/^\d{17}$/.test(steamId)) {
    throw new Error('Invalid session secret or SteamID');
  }
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC;
  const payload = `${steamId}.${exp}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, secret = getSessionSecret()) {
  if (!token || !secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [steamId, expStr, sig] = parts;
  if (!/^\d{17}$/.test(steamId) || !/^\d+$/.test(expStr)) return null;

  const exp = parseInt(expStr, 10);
  if (exp < Math.floor(Date.now() / 1000)) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(`${steamId}.${expStr}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  return steamId;
}

export function parseCookies(cookieHeader = '') {
  const cookies = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

export function buildSessionCookie(token, isSecure = true) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_MAX_AGE_SEC}`
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookie(isSecure = true) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
