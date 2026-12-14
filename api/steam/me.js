import { parseCookies, SESSION_COOKIE_NAME, verifySessionToken } from './_session.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  res.setHeader('Cache-Control', 'no-store');

  const cookies = parseCookies(req.headers.cookie);
  const steamId = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  if (!steamId) {
    res.status(200).json({ loggedIn: false });
    return;
  }

  const apiKey = process.env.STEAM_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'STEAM_API_KEY is not configured' });
    return;
  }

  try {
    const [summaryRes, ownedRes] = await Promise.all([
      fetch(
        `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(apiKey)}&steamids=${steamId}`,
        { signal: AbortSignal.timeout(8000) }
      ),
      fetch(
        `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${encodeURIComponent(apiKey)}&steamid=${steamId}&include_played_free_games=1&format=json`,
        { signal: AbortSignal.timeout(8000) }
      )
    ]);

    let personaName = `Steam User (${steamId.slice(-4)})`;
    let avatar = '';
    if (summaryRes.ok) {
      const summaryData = await summaryRes.json();
      const player = summaryData?.response?.players?.[0];
      if (player) {
        personaName = player.personaname || personaName;
        avatar = player.avatarmedium || player.avatar || '';
      }
    }

    let ownedAppIds = [];
    let isPrivate = false;
    if (ownedRes.ok) {
      const ownedData = await ownedRes.json();
      const games = ownedData?.response?.games;
      if (Array.isArray(games)) {
        ownedAppIds = games.map(g => g.appid).filter(id => typeof id === 'number');
      } else {
        // Steamの「ゲームの詳細」が非公開の場合、responseが空オブジェクトになる
        isPrivate = true;
      }
    }

    res.status(200).json({
      loggedIn: true,
      steamId,
      personaName,
      avatar,
      ownedAppIds,
      isPrivate
    });
  } catch (err) {
    console.error('Steam API fetch error:', err);
    res.status(502).json({ error: 'Failed to communicate with Steam Web API' });
  }
}
