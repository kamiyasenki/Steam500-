import fs from 'fs';

const REQUEST_DELAY_MS = 600; // AGENTS.md規定(300ms以上) + 429レートリミット対策
const REQUEST_TIMEOUT_MS = 10000;
const MAX_RETRIES = 3;
const MIN_EXPECTED_GAMES = 10; // 異常検知用の最小取得件数閾値
const MAX_PRICE_LIMIT = 5000; // 収集する最大価格（5000円未満）
const DEFAULT_DESC_LIMIT = 100; // 1回の実行で新規取得する説明文の上限件数

function parseCliArgs(argv = process.argv.slice(2)) {
  const descOnly = argv.includes('--desc-only');
  const limitArg = argv.find(arg => arg.startsWith('--desc-limit='));
  let descLimit = DEFAULT_DESC_LIMIT;
  if (limitArg) {
    const parsed = parseInt(limitArg.split('=')[1], 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      descLimit = parsed;
    }
  }
  return { descOnly, descLimit };
}

function cleanDescription(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadExistingDescriptions() {
  const descMap = new Map();
  if (!fs.existsSync('games.json')) return descMap;
  try {
    const existing = JSON.parse(fs.readFileSync('games.json', 'utf-8'));
    if (Array.isArray(existing)) {
      for (const item of existing) {
        if (item && typeof item.id === 'number' && typeof item.desc === 'string') {
          descMap.set(item.id, item.desc);
        }
      }
    }
  } catch (err) {
    console.warn('Warning: Failed to read existing games.json for description cache:', err.message);
  }
  return descMap;
}

async function fetchAppDescription(appId) {
  const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&l=japanese&cc=jp`;
  const data = await fetchWithRetry(url);
  const entry = data && data[String(appId)];
  if (!entry || !entry.success || !entry.data) {
    return '';
  }
  return cleanDescription(entry.data.short_description || '');
}

async function populateDescriptions(list, existingDescriptions, descLimit) {
  let fetchedCount = 0;
  let attemptedCount = 0;
  let consecutiveErrors = 0;
  let reusedCount = 0;
  const MAX_CONSECUTIVE_ERRORS = 5;

  for (const game of list) {
    if (existingDescriptions.has(game.id)) {
      const cached = existingDescriptions.get(game.id);
      game.desc = cached || '';
      reusedCount += 1;
      continue;
    }

    if (attemptedCount >= descLimit) {
      break;
    }

    attemptedCount += 1;
    try {
      const desc = await fetchAppDescription(game.id);
      game.desc = desc;
      fetchedCount += 1;
      consecutiveErrors = 0;
      console.log(`  [${fetchedCount}/${descLimit}] desc fetched for ${game.id} (${game.title}): ${desc ? desc.slice(0, 40) + '...' : '(empty)'}`);
    } catch (err) {
      consecutiveErrors += 1;
      console.warn(`  Warning: Failed to fetch description for ${game.id} (${game.title}): ${err.message}`);
      if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
        console.warn(`  Stopping description fetch after ${MAX_CONSECUTIVE_ERRORS} consecutive errors.`);
        break;
      }
    } finally {
      await new Promise(r => setTimeout(r, REQUEST_DELAY_MS));
    }
  }

  console.log(`Descriptions summary: reused=${reusedCount}, newlyFetched=${fetchedCount}, attempted=${attemptedCount}`);
}

async function fetchWithRetry(url, retries = MAX_RETRIES) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      });

      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} ${res.statusText}`);
        err.status = res.status;
        throw err;
      }

      return await res.json();
    } catch (err) {
      if (attempt === retries) {
        throw err;
      }
      const baseMs = err.status === 429 ? 3000 : 1000;
      const backoffMs = baseMs * attempt;
      console.warn(`  Retry ${attempt}/${retries} after error (${err.message}). Waiting ${backoffMs}ms...`);
      await new Promise(r => setTimeout(r, backoffMs));
    }
  }
}

function parseGamesFromHtml(html) {
  const parsed = [];
  const rows = html.split('<a href="https://store.steampowered.com/app/');
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const idMatch = row.match(/^(\d+)/);
    const titleMatch = row.match(/<span class="title">([^<]+)<\/span>/);
    const priceFinalMatch = row.match(/data-price-final="(\d+)"/);
    const imgMatch = row.match(/<div class="search_capsule">\s*<img[^>]+src="([^"]+)"/);
    const reviewMatch = row.match(/class="search_review_summary[^"]*"[^>]*data-tooltip-html="([^"]+)"/);

    if (!idMatch || !titleMatch || !priceFinalMatch) continue;

    const id = parseInt(idMatch[1], 10);
    const title = titleMatch[1].trim().replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    const rawPrice = parseInt(priceFinalMatch[1], 10);
    // 日本円の場合: 100で割った値が円
    const price = Math.round(rawPrice / 100);
    const img = imgMatch ? imgMatch[1].split('?')[0] : '';
    const reviewLabel = reviewMatch ? reviewMatch[1].split('&lt;br&gt;')[0].split('<br>')[0].trim() : '';
    const overwhelming = reviewLabel === '圧倒的に好評';

    if (id && title && price > 0 && price < MAX_PRICE_LIMIT) {
      parsed.push(img ? { id, title, price, img, overwhelming } : { id, title, price, overwhelming });
    }
  }
  return parsed;
}

function saveGamesData(list) {
  fs.writeFileSync('games.json', JSON.stringify(list, null, 2), 'utf-8');
  fs.writeFileSync('games.js', `const STEAM_GAMES = ${JSON.stringify(list, null, 2)};`, 'utf-8');
  console.log('Saved games.json and games.js successfully!');
}

async function fetchUnder500Games() {
  const { descOnly, descLimit } = parseCliArgs();
  const existingDescriptions = loadExistingDescriptions();

  if (descOnly) {
    if (!fs.existsSync('games.json')) {
      console.error('Error: games.json does not exist. Run without --desc-only first.');
      process.exit(1);
    }
    const list = JSON.parse(fs.readFileSync('games.json', 'utf-8'));
    console.log(`Running in --desc-only mode (limit=${descLimit}, totalGames=${list.length})...`);
    await populateDescriptions(list, existingDescriptions, descLimit);
    saveGamesData(list);
    return;
  }

  const games = new Map();
  const japaneseAppIds = new Set();
  let yenDetected = false;

  // 様々な検索クエリで5000円未満のゲームを各価格帯からバランスよく収集（cc=jp&l=japanese で日本円・日本語を固定）
  const baseQueries = [
    // 5000円以下 (高額予算向け)
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=5000&filter=topsellers&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=5000&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=5000&specials=1&infinite=1&cc=jp&l=japanese',
    // 3000円以下
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=3000&filter=topsellers&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=3000&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese',
    // 1000円以下
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=1000&filter=topsellers&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=1000&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese',
    // 500円以下 トップセラー・高評価・セール中
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&filter=topsellers&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&specials=1&infinite=1&cc=jp&l=japanese',
    // 250円以下 (複数本組み合わせ用)
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=250&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=250&filter=topsellers&infinite=1&cc=jp&l=japanese',
    // 150円以下 (3〜4本組み合わせ用)
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=150&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese'
  ];

  // 日本語対応ゲーム判定用クエリ (supportedlang=japanese)
  const japaneseQueries = [
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=5000&filter=topsellers&supportedlang=japanese&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=5000&sort_by=Reviews_DESC&supportedlang=japanese&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=3000&filter=topsellers&supportedlang=japanese&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=1000&filter=topsellers&supportedlang=japanese&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&filter=topsellers&supportedlang=japanese&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&sort_by=Reviews_DESC&supportedlang=japanese&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=250&filter=topsellers&supportedlang=japanese&infinite=1&cc=jp&l=japanese'
  ];

  async function runQueries(urls, isJapaneseOnly) {
    for (const baseUrl of urls) {
      console.log(`Fetching (${isJapaneseOnly ? 'JA' : 'ALL'}) from ${baseUrl.slice(0, 75)}...`);
      for (let start = 0; start <= 300; start += 100) {
        try {
          const url = baseUrl.replace('{START}', start);
          const data = await fetchWithRetry(url);
          const html = data.results_html || '';

          if (html.includes('¥') || html.includes('&#165;') || html.includes('&yen;')) {
            yenDetected = true;
          }

          const items = parseGamesFromHtml(html);
          for (const item of items) {
            if (!games.has(item.id)) {
              games.set(item.id, item);
            } else if (item.overwhelming) {
              games.get(item.id).overwhelming = true;
            }
            if (isJapaneseOnly) {
              japaneseAppIds.add(item.id);
            }
          }
          console.log(`  start=${start}: unique games=${games.size}, jaIds=${japaneseAppIds.size}`);
        } catch (err) {
          console.error(`  Error at start=${start}:`, err.message);
        } finally {
          await new Promise(r => setTimeout(r, REQUEST_DELAY_MS));
        }
      }
    }
  }

  await runQueries(baseQueries, false);
  await runQueries(japaneseQueries, true);

  // 価格昇順・同一価格内はID昇順で決定的にソート（不要な差分発生を防止）
  const list = Array.from(games.values())
    .map(g => ({ ...g, ja: japaneseAppIds.has(g.id) }))
    .sort((a, b) => a.price - b.price || a.id - b.id);

  console.log(`Total collected under ${MAX_PRICE_LIMIT} yen: ${list.length}`);

  // フェイルセーフ: 通貨が日本円でない場合や取得件数が極端に少ない場合は異常終了
  if (!yenDetected) {
    console.error('Error: Japanese Yen (¥) currency was not detected in Steam API responses. Aborting file write to prevent corrupting data with non-JPY prices.');
    process.exit(1);
  }
  if (list.length < MIN_EXPECTED_GAMES) {
    console.error(`Error: Collected games count (${list.length}) is below minimum threshold (${MIN_EXPECTED_GAMES}). Aborting file write to protect existing data.`);
    process.exit(1);
  }
  const maxPrice = list[list.length - 1].price;
  if (maxPrice < 500) {
    console.error(`Error: Max collected price (${maxPrice}) is abnormally low (possible currency mismatch). Aborting file write.`);
    process.exit(1);
  }

  const jaCount = list.filter(g => g.ja).length;
  const overwhelmingCount = list.filter(g => g.overwhelming).length;
  if (jaCount < MIN_EXPECTED_GAMES) {
    console.error(`Error: Japanese-supported games count (${jaCount}) is below minimum threshold (${MIN_EXPECTED_GAMES}). Aborting file write.`);
    process.exit(1);
  }

  // 価格帯と日本語対応数の分布を表示
  const under500 = list.filter(g => g.price < 500).length;
  const under1000 = list.filter(g => g.price >= 500 && g.price < 1000).length;
  const under3000 = list.filter(g => g.price >= 1000 && g.price < 3000).length;
  const under5000 = list.filter(g => g.price >= 3000 && g.price < 5000).length;
  console.log(`Price distribution: <500円: ${under500}, 500-999円: ${under1000}, 1000-2999円: ${under3000}, 3000-4999円: ${under5000}`);
  console.log(`Japanese supported games: ${jaCount} / ${list.length}`);
  console.log(`Overwhelmingly positive games: ${overwhelmingCount} / ${list.length}`);

  if (descLimit > 0 || existingDescriptions.size > 0) {
    await populateDescriptions(list, existingDescriptions, descLimit);
  }

  saveGamesData(list);
}

fetchUnder500Games();
