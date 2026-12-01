import fs from 'fs';

const REQUEST_DELAY_MS = 350; // AGENTS.md規定: 300ms以上のウェイトを維持
const REQUEST_TIMEOUT_MS = 10000;
const MAX_RETRIES = 3;
const MIN_EXPECTED_GAMES = 10; // 異常検知用の最小取得件数閾値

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
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      return await res.json();
    } catch (err) {
      if (attempt === retries) {
        throw err;
      }
      const backoffMs = 1000 * attempt;
      console.warn(`  Retry ${attempt}/${retries} after error (${err.message}). Waiting ${backoffMs}ms...`);
      await new Promise(r => setTimeout(r, backoffMs));
    }
  }
}

async function fetchUnder500Games() {
  const games = new Map();
  let yenDetected = false;

  // 様々な検索クエリで500円以下のゲームを収集（cc=jp&l=japanese で日本円・日本語を固定）
  const urls = [
    // 500円以下 トップセラー
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&filter=topsellers&infinite=1&cc=jp&l=japanese',
    // 500円以下 レビュー高評価順
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese',
    // 500円以下 セール中
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=500&specials=1&infinite=1&cc=jp&l=japanese',
    // 250円以下 (複数本組み合わせ用)
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=250&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese',
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=250&filter=topsellers&infinite=1&cc=jp&l=japanese',
    // 150円以下 (3〜4本組み合わせ用)
    'https://store.steampowered.com/search/results/?query&start={START}&count=100&dynamic_data=&force_infinite=1&category1=998&maxprice=150&sort_by=Reviews_DESC&infinite=1&cc=jp&l=japanese'
  ];

  for (const baseUrl of urls) {
    console.log(`Fetching from ${baseUrl.slice(0, 75)}...`);
    for (let start = 0; start <= 300; start += 100) {
      try {
        const url = baseUrl.replace('{START}', start);
        const data = await fetchWithRetry(url);
        const html = data.results_html || '';

        if (html.includes('¥') || html.includes('&#165;') || html.includes('&yen;')) {
          yenDetected = true;
        }

        const rows = html.split('<a href="https://store.steampowered.com/app/');
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          const idMatch = row.match(/^(\d+)/);
          const titleMatch = row.match(/<span class="title">([^<]+)<\/span>/);
          const priceFinalMatch = row.match(/data-price-final="(\d+)"/);

          if (!idMatch || !titleMatch || !priceFinalMatch) continue;

          const id = parseInt(idMatch[1], 10);
          const title = titleMatch[1].trim().replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
          const rawPrice = parseInt(priceFinalMatch[1], 10);
          // 日本円の場合: 100で割った値が円
          const price = Math.round(rawPrice / 100);

          // 500円未満かつ0円より大きい有料ゲーム
          if (id && title && price > 0 && price < 500) {
            if (!games.has(id)) {
              games.set(id, { id, title, price });
            }
          }
        }
        console.log(`  start=${start}: current unique games: ${games.size}`);
      } catch (err) {
        console.error(`  Error at start=${start}:`, err.message);
      } finally {
        await new Promise(r => setTimeout(r, REQUEST_DELAY_MS));
      }
    }
  }

  // 価格昇順・同一価格内はID昇順で決定的にソート（不要な差分発生を防止）
  const list = Array.from(games.values()).sort((a, b) => a.price - b.price || a.id - b.id);
  console.log(`Total collected under 500 yen: ${list.length}`);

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
  if (maxPrice < 200) {
    console.error(`Error: Max collected price (${maxPrice}) is abnormally low (possible currency mismatch). Aborting file write.`);
    process.exit(1);
  }

  // 価格帯の分布を表示
  const under150 = list.filter(g => g.price <= 150).length;
  const under250 = list.filter(g => g.price > 150 && g.price <= 250).length;
  const under500 = list.filter(g => g.price > 250 && g.price < 500).length;
  console.log(`Price distribution: <=150円: ${under150}, 151-250円: ${under250}, 251-499円: ${under500}`);

  fs.writeFileSync('games.json', JSON.stringify(list, null, 2), 'utf-8');
  fs.writeFileSync('games.js', `const STEAM_GAMES = ${JSON.stringify(list, null, 2)};`, 'utf-8');
  console.log('Saved games.json and games.js successfully!');
}

fetchUnder500Games();
