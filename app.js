// Steam 500円ガチャ

let games = [];
let selectedCount = 1;
let selectedBudget = 500;
let onlyJapanese = false;
let excludeOwned = true;
let isAnimating = false;
let hasDrawn = false;
let gachaHistory = [];
let isHistoryOpen = false;
let lastResult = null;
let copyFeedbackTimer = null;
const excludedGameIds = new Set();
const ownedGameIds = new Set();

const HISTORY_STORAGE_KEY = 'steam_gacha_history_v1';
const JAPANESE_ONLY_STORAGE_KEY = 'steam_gacha_ja_only_v1';
const MAX_HISTORY_ITEMS = 20;
const SHARE_SITE_URL = 'https://steamrandompick.vercel.app/';

const SEASON_CONFIG = {
  spring: {
    icon: '🌸',
    title: 'SPRING SALE',
  },
  summer: {
    icon: '☀️',
    title: 'SUMMER SALE',
  },
  autumn: {
    icon: '🍂',
    title: 'AUTUMN SALE',
  },
  winter: {
    icon: '❄️',
    title: 'WINTER SALE',
  }
};

// Steam大型セールスケジュール (JST基準)自動では更新されない
const SEASONAL_SALE_SCHEDULES = [
  { season: 'winter', start: '2026-12-18T03:00:00+09:00', end: '2027-01-05T03:00:00+09:00' },
  { season: 'spring', start: '2027-03-19T02:00:00+09:00', end: '2027-03-26T02:00:00+09:00' },
  { season: 'summer', start: '2027-06-25T02:00:00+09:00', end: '2027-07-09T02:00:00+09:00' },
  { season: 'autumn', start: '2027-11-24T03:00:00+09:00', end: '2027-12-01T03:00:00+09:00' },
  { season: 'winter', start: '2027-12-17T03:00:00+09:00', end: '2028-01-04T03:00:00+09:00' }
];

// DOM要素
const mainContainer = typeof document.querySelector === 'function' ? document.querySelector('.container') : null;
const logoText = document.getElementById('logoText');
const budgetDropdown = document.getElementById('budgetDropdown');
const budgetDropdownBtn = document.getElementById('budgetDropdownBtn');
const budgetDropdownLabel = document.getElementById('budgetDropdownLabel');
const budgetMenu = document.getElementById('budgetMenu');
const countDropdown = document.getElementById('countDropdown');
const countDropdownBtn = document.getElementById('countDropdownBtn');
const countDropdownLabel = document.getElementById('countDropdownLabel');
const countMenu = document.getElementById('countMenu');
const seasonBanner = document.getElementById('seasonBanner');
const seasonBannerIcon = document.getElementById('seasonBannerIcon');
const seasonBannerTitle = document.getElementById('seasonBannerTitle');
const seasonBannerSub = document.getElementById('seasonBannerSub');
const seasonBackdrop = document.getElementById('seasonBackdrop');
const japaneseOnlyCheckbox = document.getElementById('japaneseOnlyCheckbox');
const excludeOwnedOption = document.getElementById('excludeOwnedOption');
const excludeOwnedCheckbox = document.getElementById('excludeOwnedCheckbox');
const steamAuthArea = document.getElementById('steamAuthArea');
const steamLoginButton = document.getElementById('steamLoginButton');
const steamProfileBox = document.getElementById('steamProfileBox');
const steamAvatar = document.getElementById('steamAvatar');
const steamUserName = document.getElementById('steamUserName');
const steamOwnedBadge = document.getElementById('steamOwnedBadge');
const steamLogoutButton = document.getElementById('steamLogoutButton');
const summaryTotal = document.getElementById('summaryTotal');
const summaryRem = document.getElementById('summaryRem');
const cardArea = document.getElementById('cardArea');
const drawButton = document.getElementById('drawButton');
const drawButtonText = document.getElementById('drawButtonText');
const shareArea = document.getElementById('shareArea');
const shareXButton = document.getElementById('shareXButton');
const copyResultButton = document.getElementById('copyResultButton');
const copyResultText = document.getElementById('copyResultText');
const historyToggleButton = document.getElementById('historyToggleButton');
const historyToggleText = document.getElementById('historyToggleText');
const historyPanel = document.getElementById('historyPanel');
const historyList = document.getElementById('historyList');
const clearHistoryButton = document.getElementById('clearHistoryButton');

// 初期フォールバック用ゲームリスト（万が一のデータ未ロード時）
const fallbackGames = [
  { id: 1794680, title: "Vampire Survivors", price: 374, ja: true, overwhelming: true },
  { id: 945360, title: "Among Us", price: 300, ja: true, overwhelming: false },
  { id: 2835570, title: "Buckshot Roulette", price: 350, ja: true, overwhelming: false },
  { id: 774171, title: "Muse Dash", price: 360, ja: true, overwhelming: false },
  { id: 1599600, title: "PlateUp!", price: 230, ja: true, overwhelming: true },
  { id: 701160, title: "Kingdom Two Crowns", price: 230, ja: true, overwhelming: false },
  { id: 262060, title: "Darkest Dungeon®", price: 435, ja: true, overwhelming: false },
  { id: 2567870, title: "Chained Together", price: 464, ja: true, overwhelming: false },
  { id: 242760, title: "The Forest", price: 210, ja: true, overwhelming: true },
  { id: 387990, title: "Scrap Mechanic", price: 198, ja: true, overwhelming: false },
  { id: 322330, title: "Don't Starve Together", price: 148, ja: true, overwhelming: true },
  { id: 304650, title: "YOU HAVE TO WIN ONCE", price: 120, ja: true, overwhelming: false },
  { id: 379720, title: "DOOM", price: 220, ja: true, overwhelming: true },
  { id: 550, title: "Left 4 Dead 2", price: 120, ja: true, overwhelming: true },
  { id: 620, title: "Portal 2", price: 120, ja: true, overwhelming: true },
  { id: 400, title: "Portal", price: 120, ja: true, overwhelming: true }
];

// 初期化
async function init() {
  if (typeof STEAM_GAMES !== 'undefined' && Array.isArray(STEAM_GAMES) && STEAM_GAMES.length > 0) {
    games = STEAM_GAMES;
  } else {
    try {
      const res = await fetch('games.json');
      if (res.ok) {
        games = await res.json();
      } else {
        games = fallbackGames;
      }
    } catch (err) {
      console.warn('games.json読み込みエラー。フォールバックデータを使用します:', err);
      games = fallbackGames;
    }
  }

  // 予算選択ドロップダウンの設定
  setupDropdown({
    container: budgetDropdown,
    triggerBtn: budgetDropdownBtn,
    menu: budgetMenu,
    labelEl: budgetDropdownLabel,
    optionSelector: '.budget-btn',
    onSelect: (btn) => {
      const budget = parseInt(btn.dataset.budget, 10);
      if (budget === selectedBudget) return;
      selectedBudget = budget;
      syncCountOptionsForBudget(selectedBudget);
      updateLogoText();
      resetToIdleState();
    }
  });

  // 本数選択ドロップダウンの設定
  setupDropdown({
    container: countDropdown,
    triggerBtn: countDropdownBtn,
    menu: countMenu,
    labelEl: countDropdownLabel,
    optionSelector: '.count-btn',
    onSelect: (btn) => {
      const count = parseInt(btn.dataset.count, 10);
      if (count === selectedCount) return;
      selectedCount = count;
      resetToIdleState();
    }
  });

  // セール期間に応じた季節テーマの自動適用（期間外はdefault）
  applySeasonTheme();

  // 日本語対応フィルター設定の復元とイベント設定
  loadJapaneseFilterPreference();
  if (japaneseOnlyCheckbox) {
    japaneseOnlyCheckbox.addEventListener('change', () => {
      if (isAnimating) {
        japaneseOnlyCheckbox.checked = onlyJapanese;
        return;
      }
      onlyJapanese = japaneseOnlyCheckbox.checked;
      saveJapaneseFilterPreference(onlyJapanese);

      if (hasDrawn) {
        resetToIdleState();
      }
    });
  }

  if (excludeOwnedCheckbox) {
    excludeOwnedCheckbox.addEventListener('change', () => {
      if (isAnimating) {
        excludeOwnedCheckbox.checked = excludeOwned;
        return;
      }
      excludeOwned = excludeOwnedCheckbox.checked;
      if (hasDrawn) {
        resetToIdleState();
      }
    });
  }

  if (steamLogoutButton) {
    steamLogoutButton.addEventListener('click', logoutSteam);
  }

  syncCountOptionsForBudget(selectedBudget);
  loadHistory();
  renderHistory();
  updateLogoText();
  updateButtonText();
  renderIdleState();
  loadSteamSession();
}

// Steamログイン状態・所持ゲームの取得（静的環境でAPIがない場合は静かにスキップ）
async function loadSteamSession() {
  if (typeof window === 'undefined' || !window.location || !/^https?:$/.test(window.location.protocol)) {
    return;
  }

  try {
    const res = await fetch('/api/steam/me', { credentials: 'same-origin' });
    if (!res.ok) return;

    const data = await res.json();
    if (!steamAuthArea) return;
    steamAuthArea.hidden = false;

    if (!data.loggedIn) {
      if (steamLoginButton) steamLoginButton.hidden = false;
      if (steamProfileBox) steamProfileBox.hidden = true;
      if (excludeOwnedOption) excludeOwnedOption.hidden = true;
      return;
    }

    if (steamLoginButton) steamLoginButton.hidden = true;
    if (steamProfileBox) steamProfileBox.hidden = false;
    if (steamUserName) {
      steamUserName.textContent = data.personaName || 'Steam User';
    }
    if (steamAvatar && typeof data.avatar === 'string' && data.avatar.startsWith('https://')) {
      steamAvatar.src = data.avatar;
      steamAvatar.hidden = false;
    }

    ownedGameIds.clear();
    if (Array.isArray(data.ownedAppIds)) {
      data.ownedAppIds.forEach(id => {
        if (typeof id === 'number') ownedGameIds.add(id);
      });
    }

    if (steamOwnedBadge) {
      if (data.isPrivate) {
        steamOwnedBadge.textContent = 'ゲーム詳細が非公開';
        steamOwnedBadge.classList.add('is-private');
      } else {
        steamOwnedBadge.textContent = `所持 ${ownedGameIds.size.toLocaleString()}本`;
        steamOwnedBadge.classList.remove('is-private');
      }
    }

    if (excludeOwnedOption) {
      excludeOwnedOption.hidden = data.isPrivate || ownedGameIds.size === 0;
    }
  } catch (err) {
    console.warn('Steamセッション確認をスキップしました:', err);
  }
}

// Steamログアウト
async function logoutSteam() {
  try {
    await fetch('/api/steam/logout', { method: 'POST', credentials: 'same-origin' });
  } catch (err) {
    console.warn('Steamログアウト通信エラー:', err);
  }
  ownedGameIds.clear();
  if (steamLoginButton) steamLoginButton.hidden = false;
  if (steamProfileBox) steamProfileBox.hidden = true;
  if (steamAvatar) {
    steamAvatar.hidden = true;
    steamAvatar.src = '';
  }
  if (excludeOwnedOption) excludeOwnedOption.hidden = true;
  if (hasDrawn) {
    resetToIdleState();
  }
}

// 日本語フィルター設定の読み込み・保存
function loadJapaneseFilterPreference() {
  try {
    if (typeof localStorage !== 'undefined') {
      onlyJapanese = localStorage.getItem(JAPANESE_ONLY_STORAGE_KEY) === 'true';
    } else {
      onlyJapanese = false;
    }
  } catch (err) {
    console.warn('日本語フィルター設定の読み込みに失敗しました:', err);
    onlyJapanese = false;
  }
  if (japaneseOnlyCheckbox) {
    japaneseOnlyCheckbox.checked = onlyJapanese;
  }
}

function saveJapaneseFilterPreference(enabled) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(JAPANESE_ONLY_STORAGE_KEY, String(Boolean(enabled)));
    }
  } catch (err) {
    console.warn('日本語フィルター設定の保存に失敗しました:', err);
  }
}

// 季節テーマ判定・制御（大型セール期間外は常に default）
function getActiveSaleSeason(now = new Date()) {
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (Number.isNaN(timestamp)) return 'default';

  for (const entry of SEASONAL_SALE_SCHEDULES) {
    const startMs = Date.parse(entry.start);
    const endMs = Date.parse(entry.end);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && timestamp >= startMs && timestamp < endMs) {
      return entry.season;
    }
  }
  return 'default';
}

function renderSeasonParticles(season) {
  if (!seasonBackdrop || typeof document === 'undefined' || typeof document.createElement !== 'function') return;
  if (seasonBackdrop.dataset && seasonBackdrop.dataset.renderedSeason === season) return;

  if (seasonBackdrop.dataset) {
    seasonBackdrop.dataset.renderedSeason = season;
  }
  seasonBackdrop.innerHTML = '';

  if (season === 'default') return;

  const particleCount = 24;
  for (let i = 0; i < particleCount; i++) {
    const particle = document.createElement('span');
    particle.className = i % 3 === 0 ? 'season-particle is-alt' : 'season-particle';

    // 決定論的かつ自然な散らばりになるよう計算
    const left = ((i * 41 + 7) % 96) + 2;
    const size = 7 + (i % 5) * 2.2;
    const duration = 8.5 + (i % 6) * 1.4;
    const delay = -((i * 1.37) % duration);
    const drift = ((i % 2 === 0 ? 1 : -1) * (24 + (i % 5) * 14));
    const alpha = (0.55 + (i % 4) * 0.1).toFixed(2);

    if (particle.style && typeof particle.style.setProperty === 'function') {
      particle.style.setProperty('--x', `${left}%`);
      particle.style.setProperty('--size', `${size}px`);
      particle.style.setProperty('--duration', `${duration.toFixed(2)}s`);
      particle.style.setProperty('--delay', `${delay.toFixed(2)}s`);
      particle.style.setProperty('--drift', `${drift}px`);
      particle.style.setProperty('--alpha', alpha);
    }

    seasonBackdrop.appendChild(particle);
  }
}

function applySeasonTheme(now = new Date()) {
  const effectiveSeason = getActiveSaleSeason(now);

  if (typeof document !== 'undefined' && document.body && document.body.dataset) {
    document.body.dataset.season = effectiveSeason;
  }

  if (seasonBanner) {
    const cfg = SEASON_CONFIG[effectiveSeason];
    if (effectiveSeason === 'default' || !cfg) {
      seasonBanner.hidden = true;
    } else {
      if (seasonBannerIcon) seasonBannerIcon.textContent = cfg.icon || '';
      if (seasonBannerTitle) seasonBannerTitle.textContent = cfg.title || '';
      if (seasonBannerSub) seasonBannerSub.textContent = cfg.sub || '';
      seasonBanner.hidden = false;
    }
  }

  renderSeasonParticles(effectiveSeason);
  return effectiveSeason;
}

// 共通ドロップダウン制御
const dropdownControllers = [];

function closeAllDropdowns() {
  dropdownControllers.forEach(({ setOpen }) => setOpen(false));
}

function setupDropdown({ container, triggerBtn, menu, labelEl, optionSelector, onSelect }) {
  if (!container || !triggerBtn || !menu) return;

  const setOpen = (open) => {
    menu.hidden = !open;
    triggerBtn.setAttribute('aria-expanded', String(open));
  };

  dropdownControllers.push({ container, setOpen });

  triggerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isAnimating) return;
    const willOpen = menu.hidden;
    closeAllDropdowns();
    setOpen(willOpen);
  });

  menu.addEventListener('click', (e) => {
    const btn = typeof e.target?.closest === 'function' ? e.target.closest(optionSelector) : null;
    if (!btn || !menu.contains(btn) || isAnimating) return;

    const options = menu.querySelectorAll(optionSelector);
    options.forEach(b => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    btn.classList.add('active');
    btn.setAttribute('aria-selected', 'true');

    if (labelEl) {
      labelEl.textContent = btn.textContent.trim();
    }
    setOpen(false);
    onSelect(btn);
  });
}

document.addEventListener('click', (e) => {
  dropdownControllers.forEach(({ container, setOpen }) => {
    if (!container.contains(e.target)) {
      setOpen(false);
    }
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeAllDropdowns();
  }
});

// 予算に応じた本数範囲を返す
function getCountRangeForBudget(budget) {
  return budget === 10000 ? { min: 5, max: 20 } : { min: 1, max: 4 };
}

// 予算に応じて本数選択肢と選択中本数を同期
function syncCountOptionsForBudget(budget) {
  const { min, max } = getCountRangeForBudget(budget);
  if (selectedCount < min) selectedCount = min;
  if (selectedCount > max) selectedCount = max;

  if (countDropdownLabel) {
    countDropdownLabel.textContent = `${selectedCount}本`;
  }

  if (!countMenu) return;
  const buttons = [];
  for (let count = min; count <= max; count++) {
    const isActive = count === selectedCount;
    buttons.push(
      `<button class="dropdown-option count-btn${isActive ? ' active' : ''}" data-count="${count}" role="option" aria-selected="${isActive}" type="button">${count}本</button>`
    );
  }
  countMenu.innerHTML = buttons.join('');
}

// 本数に応じたカードエリア・コンテナのレイアウトクラスを適用
function applyLayoutMode(count) {
  if (cardArea) {
    cardArea.className = `card-area count-${count}${count >= 5 ? ' count-many' : ''}`;
  }
  if (mainContainer && mainContainer.classList) {
    if (count >= 5) {
      mainContainer.classList.add('is-wide');
    } else {
      mainContainer.classList.remove('is-wide');
    }
  }
}

// ロゴタイトルの更新
function updateLogoText() {
  if (logoText) {
    logoText.textContent = `STEAM ${selectedBudget.toLocaleString()}円ガチャ`;
  }
}

// ボタンテキストの更新
function updateButtonText() {
  if (!hasDrawn) {
    if (selectedCount === 1) {
      drawButtonText.textContent = "ガチャを引く";
    } else {
      drawButtonText.textContent = `${selectedCount}本のガチャを引く`;
    }
    return;
  }

  if (selectedCount === 1) {
    drawButtonText.textContent = "別のゲームを引く";
  } else {
    drawButtonText.textContent = `${selectedCount}本の組み合わせを引く`;
  }
}

// 待機用ミステリーカードスロットを生成
function createMysteryCardElement(index, isDrawing = false) {
  const slot = document.createElement('div');
  slot.className = isDrawing ? 'mystery-card shimmering' : 'mystery-card';
  const labelText = isDrawing
    ? `SLOT ${index + 1} 抽選中...`
    : (selectedCount === 1 ? `${selectedBudget.toLocaleString()}円未満のゲームを抽選` : `SLOT ${index + 1} / ${selectedCount}`);

  slot.innerHTML = `
    <div class="mystery-visual">
      <div class="mystery-mark" aria-hidden="true">?</div>
    </div>
    <div class="mystery-content">
      <span class="mystery-label">${escapeHtml(labelText)}</span>
    </div>
  `;
  return slot;
}

// 未抽選（待機）状態を描画
function renderIdleState() {
  cardArea.innerHTML = '';
  applyLayoutMode(selectedCount);

  for (let i = 0; i < selectedCount; i++) {
    cardArea.appendChild(createMysteryCardElement(i, false));
  }

  summaryTotal.textContent = '¥0';
  summaryTotal.classList.remove('pulse');
  summaryRem.textContent = `予算 ${selectedBudget.toLocaleString()}円未満`;
  if (shareArea) shareArea.hidden = true;
}

// 設定変更時などに抽選状態をリセットして待機状態へ戻す
function resetToIdleState() {
  hasDrawn = false;
  lastResult = null;
  updateButtonText();
  renderIdleState();
}

// アニメーション短縮設定の判定
function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function wait(ms) {
  const actualMs = prefersReducedMotion() ? 0 : ms;
  return new Promise(resolve => setTimeout(resolve, actualMs));
}

function lowerBoundPrice(arr, targetPrice) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].price < targetPrice) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function pickRandomUnusedInRange(arr, lo, hi, usedIds) {
  const len = hi - lo;
  if (len <= 0) return null;
  if (len <= 16) {
    const pool = [];
    for (let idx = lo; idx < hi; idx++) {
      if (!usedIds.has(arr[idx].id)) pool.push(arr[idx]);
    }
    return pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : null;
  }
  for (let t = 0; t < 12; t++) {
    const candidate = arr[lo + Math.floor(Math.random() * len)];
    if (!usedIds.has(candidate.id)) return candidate;
  }
  for (let idx = lo; idx < hi; idx++) {
    if (!usedIds.has(arr[idx].id)) return arr[idx];
  }
  return null;
}

function findPairInWindow(arr, minSum, maxSumExclusive, usedIds) {
  let left = 0;
  let right = arr.length - 1;
  const pairs = [];

  while (left < right) {
    if (usedIds.has(arr[left].id)) {
      left++;
      continue;
    }
    if (usedIds.has(arr[right].id)) {
      right--;
      continue;
    }

    const sum = arr[left].price + arr[right].price;
    if (sum < minSum) {
      left++;
    } else if (sum >= maxSumExclusive) {
      right--;
    } else {
      pairs.push([arr[left], arr[right]]);
      if (pairs.length >= 24) break;
      if (Math.random() < 0.5) left++;
      else right--;
    }
  }

  return pairs.length > 0 ? pairs[Math.floor(Math.random() * pairs.length)] : null;
}

// 抽選対象ゲームかどうかの共通判定
function isEligibleGame(game, maxBudget, jaOnly, excludeOwnedFlag) {
  if (game.price <= 0 || game.price >= maxBudget) return false;
  if (jaOnly && game.ja !== true) return false;
  if (excludeOwnedFlag && ownedGameIds.has(game.id)) return false;
  return true;
}

// 指定された予算の99%以上（上限未満）の組み合わせを探索
function findCombination(count, maxBudget = selectedBudget, jaOnly = onlyJapanese, excludeOwnedFlag = excludeOwned) {
  if (count <= 0) return [];

  const eligible = games
    .filter(g => isEligibleGame(g, maxBudget, jaOnly, excludeOwnedFlag))
    .sort((a, b) => a.price - b.price);
  if (eligible.length === 0) return [];

  const minTarget = Math.ceil(maxBudget * 0.99 - 1e-9);

  // 1本の場合: 予算上限99%以上を最優先（フォールバック: 90% -> 80% -> 65% -> 45% -> 全体）
  if (count === 1) {
    const thresholds = [0.99, 0.9, 0.8, 0.65, 0.45, 0];
    for (const ratio of thresholds) {
      const startIdx = lowerBoundPrice(eligible, Math.ceil(maxBudget * ratio - 1e-9));
      if (startIdx < eligible.length) {
        return [eligible[startIdx + Math.floor(Math.random() * (eligible.length - startIdx))]];
      }
    }
  }

  const minPriceInPool = eligible[0].price;
  const maxPriceInPool = eligible[eligible.length - 1].price;
  const near99Combos = [];
  const validCombos = [];
  const SAMPLE_TRIALS = 80;

  // 複数本の場合: 序盤は均等付近、最終スロットは合計99%以上〜予算未満を狙うマルチサンプリング
  for (let attempt = 0; attempt < SAMPLE_TRIALS; attempt++) {
    const selected = [];
    const usedIds = new Set();
    let currentTotal = 0;
    let failed = false;

    for (let i = 0; i < count; i++) {
      const remainingSlots = count - i;
      const remainingBudget = maxBudget - currentTotal;
      const maxForThis = remainingBudget - ((remainingSlots - 1) * minPriceInPool);

      if (i === count - 1) {
        const minNeeded = minTarget - currentTotal;
        const hi = lowerBoundPrice(eligible, maxForThis);
        const lo99 = Math.min(hi, lowerBoundPrice(eligible, minNeeded));
        const exactPick = pickRandomUnusedInRange(eligible, lo99, hi, usedIds);
        if (exactPick) {
          selected.push(exactPick);
          usedIds.add(exactPick.id);
          currentTotal += exactPick.price;
        } else {
          const tightLo = Math.min(hi, lowerBoundPrice(eligible, Math.ceil(remainingBudget * 0.8)));
          const fallbackPick =
            pickRandomUnusedInRange(eligible, tightLo, hi, usedIds) ||
            pickRandomUnusedInRange(eligible, 0, hi, usedIds);
          if (!fallbackPick) {
            failed = true;
            break;
          }
          selected.push(fallbackPick);
          usedIds.add(fallbackPick.id);
          currentTotal += fallbackPick.price;
        }
      } else {
        const minForThis = Math.max(1, minTarget - currentTotal - ((remainingSlots - 1) * maxPriceInPool));
        const lo = lowerBoundPrice(eligible, minForThis);
        const hi = lowerBoundPrice(eligible, maxForThis);
        if (lo >= hi) {
          failed = true;
          break;
        }

        const ideal = remainingBudget / remainingSlots;
        const bandLo = Math.max(lo, lowerBoundPrice(eligible, Math.floor(ideal * 0.45)));
        const bandHi = Math.min(hi, lowerBoundPrice(eligible, Math.ceil(ideal * 1.55) + 1));

        const pick =
          pickRandomUnusedInRange(eligible, bandLo, bandHi, usedIds) ||
          pickRandomUnusedInRange(eligible, lo, hi, usedIds);
        if (!pick) {
          failed = true;
          break;
        }

        selected.push(pick);
        usedIds.add(pick.id);
        currentTotal += pick.price;
      }
    }

    if (!failed && currentTotal < maxBudget && selected.length === count) {
      if (currentTotal >= minTarget) {
        near99Combos.push(selected);
        if (near99Combos.length >= 10) {
          return near99Combos[Math.floor(Math.random() * near99Combos.length)];
        }
      } else {
        validCombos.push({ combo: selected, total: currentTotal });
      }
    }
  }

  if (near99Combos.length > 0) {
    return near99Combos[Math.floor(Math.random() * near99Combos.length)];
  }

  // ランダムサンプリングで99%以上に届かなかった場合、2-sum探索で確実に99%以上を狙う
  if (count >= 2) {
    const pairTrials = count === 2 ? 1 : 60;
    for (let attempt = 0; attempt < pairTrials; attempt++) {
      const selected = [];
      const usedIds = new Set();
      let currentTotal = 0;
      let failed = false;

      for (let i = 0; i < count - 2; i++) {
        const remainingSlots = count - i;
        const remainingBudget = maxBudget - currentTotal;
        const maxForThis = remainingBudget - ((remainingSlots - 1) * minPriceInPool);
        const minForThis = Math.max(1, minTarget - currentTotal - ((remainingSlots - 1) * maxPriceInPool));
        const lo = lowerBoundPrice(eligible, minForThis);
        const hi = lowerBoundPrice(eligible, maxForThis);
        const pick = pickRandomUnusedInRange(eligible, lo, hi, usedIds);
        if (!pick) {
          failed = true;
          break;
        }
        selected.push(pick);
        usedIds.add(pick.id);
        currentTotal += pick.price;
      }

      if (!failed) {
        const pair = findPairInWindow(
          eligible,
          minTarget - currentTotal,
          maxBudget - currentTotal,
          usedIds
        );
        if (pair) {
          return [...selected, ...pair];
        }
      }
    }
  }

  if (validCombos.length > 0) {
    validCombos.sort((a, b) => b.total - a.total);
    const topSlice = validCombos.slice(0, Math.min(3, validCombos.length));
    return topSlice[Math.floor(Math.random() * topSlice.length)].combo;
  }

  // フォールバック: 低価格順に先頭から選択（合計が予算未満に収まる範囲）
  const fallback = [];
  let fallbackTotal = 0;
  for (const g of eligible) {
    if (fallback.length >= count) break;
    if (fallbackTotal + g.price < maxBudget) {
      fallback.push(g);
      fallbackTotal += g.price;
    }
  }
  return fallback;
}

// ゲーム画像のフォールバックURL候補リストを生成
function getGameImageCandidates(game) {
  const candidates = [];

  if (typeof game.img === 'string' && game.img.startsWith('https://')) {
    const hashMatch = game.img.match(/\/steam\/apps\/\d+\/([a-f0-9]{40})\//i);
    if (hashMatch) {
      candidates.push(`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.id}/${hashMatch[1]}/header.jpg`);
    }
    candidates.push(game.img);
  }

  candidates.push(`https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.id}/header.jpg`);
  candidates.push(`https://cdn.akamai.steamstatic.com/steam/apps/${game.id}/capsule_616x353.jpg`);

  // 重複排除
  return [...new Set(candidates)];
}

// 「圧倒的に好評」レアドロップ判定
function isOverwhelmingGame(game) {
  return Boolean(game && game.overwhelming === true);
}

// レアドロップ開封前の予兆演出
async function triggerRareOmen(slot, durationMs = 420) {
  if (!slot || prefersReducedMotion()) return;
  slot.classList.add('is-rare-omen');
  const label = slot.querySelector('.mystery-label');
  if (label) {
    label.textContent = '★ 圧倒的に好評の予兆…';
  }
  const mark = slot.querySelector('.mystery-mark');
  if (mark) {
    mark.textContent = '★';
  }
  await wait(durationMs);
}

// 個別ゲームカードDOM生成
function createGameCardElement(game, slotIndex = 0) {
  const isRare = isOverwhelmingGame(game);
  const card = document.createElement('article');
  card.className = isRare ? 'game-card is-rare revealing revealing-rare' : 'game-card revealing';

  const imageCandidates = getGameImageCandidates(game);
  const initialImageUrl = imageCandidates[0];
  const rareBadgeHtml = isRare
    ? '<div class="rare-badge" aria-label="評価: 圧倒的に好評"><span class="rare-badge-star" aria-hidden="true">★</span><span>圧倒的に好評</span></div>'
    : '';
  const hasDesc = typeof game.desc === 'string' && game.desc.trim().length > 0;
  const descOverlayHtml = hasDesc
    ? `
      <div class="game-desc-overlay" id="game-desc-${slotIndex}" aria-hidden="true">
        <p class="game-desc-text">${escapeHtml(game.desc)}</p>
      </div>
      <button type="button" class="btn-desc-toggle" aria-label="${escapeHtml(game.title)}の説明文を表示" aria-expanded="false" aria-controls="game-desc-${slotIndex}" title="ゲームの説明文を表示/非表示">
        <span class="btn-desc-toggle-icon" aria-hidden="true">i</span>
      </button>
    `
    : '';

  card.innerHTML = `
    <div class="image-container">
      <img src="${escapeHtml(initialImageUrl)}" alt="${escapeHtml(game.title)}" class="game-image" loading="lazy">
      <div class="image-placeholder" aria-hidden="true">
        <span class="image-placeholder-badge">NO IMAGE</span>
        <span class="image-placeholder-title">${escapeHtml(game.title)}</span>
      </div>
      <div class="image-overlay"></div>
      ${rareBadgeHtml}
      ${descOverlayHtml}
    </div>
    <div class="card-content">
      <h2 class="game-title" title="${escapeHtml(game.title)}">${escapeHtml(game.title)}</h2>
      <div class="card-footer">
        <span class="game-price">¥${game.price.toLocaleString()}</span>
        <a href="https://store.steampowered.com/app/${game.id}/" target="_blank" rel="noopener noreferrer" class="btn btn-store">
          <span>Steamで見る</span>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            <polyline points="15 3 21 3 21 9"></polyline>
            <line x1="10" y1="14" x2="21" y2="3"></line>
          </svg>
        </a>
      </div>
      <button type="button" class="btn-reroll" aria-label="${escapeHtml(game.title)}を所持済みとして引き直す">
        <svg class="reroll-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="23 4 23 10 17 10"></polyline>
          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
        </svg>
        <span class="btn-reroll-text">所持済みなので引き直す</span>
      </button>
    </div>
  `;

  const imageContainer = card.querySelector('.image-container');
  const img = card.querySelector('.game-image');
  let candidateIndex = 0;

  img.onload = () => {
    img.classList.add('loaded');
    if (imageContainer) imageContainer.classList.remove('no-image');
  };

  img.onerror = () => {
    candidateIndex += 1;
    if (candidateIndex < imageCandidates.length) {
      img.src = imageCandidates[candidateIndex];
    } else {
      img.onerror = null;
      img.style.display = 'none';
      if (imageContainer) imageContainer.classList.add('no-image');
    }
  };

  // キャッシュヒット等で既に読み込み完了している場合の取りこぼし防止
  if (img.complete && img.naturalWidth > 0) {
    img.classList.add('loaded');
  }

  const rerollBtn = card.querySelector('.btn-reroll');
  if (rerollBtn) {
    rerollBtn.addEventListener('click', () => rerollSingleCard(slotIndex));
  }

  const descToggleBtn = card.querySelector('.btn-desc-toggle');
  const descOverlay = card.querySelector('.game-desc-overlay');
  if (descToggleBtn && descOverlay) {
    descToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = card.classList.toggle('desc-open');
      descToggleBtn.setAttribute('aria-expanded', String(isOpen));
      descOverlay.setAttribute('aria-hidden', String(!isOpen));
      descToggleBtn.setAttribute(
        'aria-label',
        `${game.title}の説明文を${isOpen ? '非表示' : '表示'}`
      );
      const iconEl = descToggleBtn.querySelector('.btn-desc-toggle-icon');
      if (iconEl) {
        iconEl.textContent = isOpen ? '×' : 'i';
      }
    });
  }

  return card;
}

// 1本だけ再抽選する代替ゲームを探索
function findReplacementGame(
  combo,
  replaceIndex,
  maxBudget = selectedBudget,
  jaOnly = onlyJapanese,
  excludedIds = excludedGameIds,
  excludeOwnedFlag = excludeOwned
) {
  if (!Array.isArray(combo) || replaceIndex < 0 || replaceIndex >= combo.length) return null;

  const othersTotal = combo.reduce((sum, g, idx) => (idx === replaceIndex ? sum : sum + g.price), 0);
  const remainingBudget = maxBudget - othersTotal;
  if (remainingBudget <= 0) return null;

  const usedIds = new Set(combo.map(g => g.id));
  const candidates = games
    .filter(
      g =>
        isEligibleGame(g, remainingBudget, jaOnly, excludeOwnedFlag) &&
        !usedIds.has(g.id) &&
        !excludedIds.has(g.id)
    )
    .sort((a, b) => a.price - b.price);

  if (candidates.length === 0) return null;

  const minTarget = Math.ceil(maxBudget * 0.99 - 1e-9);
  const tight99 = candidates.filter(g => othersTotal + g.price >= minTarget);
  const tight = tight99.length > 0 ? tight99 : candidates.filter(g => g.price >= remainingBudget * 0.8);
  const mid = tight.length > 0 ? tight : candidates.filter(g => g.price >= remainingBudget * 0.6);
  const pool = mid.length > 0 ? mid : candidates.slice(-Math.min(8, candidates.length));

  return pool[Math.floor(Math.random() * pool.length)];
}

// 指定スロットの1本だけを引き直す
async function rerollSingleCard(slotIndex) {
  if (isAnimating || !lastResult || !lastResult.combo[slotIndex]) return;

  const { combo, budget, jaOnly, excludeOwnedFlag } = lastResult;
  const oldGame = combo[slotIndex];
  const nextExcluded = new Set(excludedGameIds);
  nextExcluded.add(oldGame.id);

  const replacement = findReplacementGame(combo, slotIndex, budget, jaOnly, nextExcluded, excludeOwnedFlag);
  const targetCard = cardArea.children[slotIndex];

  if (!replacement) {
    if (targetCard) {
      const btn = targetCard.querySelector('.btn-reroll');
      const label = targetCard.querySelector('.btn-reroll-text');
      if (btn && label) {
        btn.disabled = true;
        label.textContent = '代替候補がありません';
        setTimeout(() => {
          btn.disabled = false;
          label.textContent = '所持済みなので引き直す';
        }, 1800);
      }
    }
    return;
  }

  closeAllDropdowns();
  isAnimating = true;
  drawButton.disabled = true;
  excludedGameIds.add(oldGame.id);

  const slot = createMysteryCardElement(slotIndex, true);
  if (targetCard) {
    cardArea.replaceChild(slot, targetCard);
  }

  await wait(280);

  if (isOverwhelmingGame(replacement)) {
    await triggerRareOmen(slot, 380);
  }

  const updatedCombo = combo.map((g, idx) => (idx === slotIndex ? replacement : g));
  const newCard = createGameCardElement(replacement, slotIndex);
  if (slot.parentNode === cardArea) {
    cardArea.replaceChild(newCard, slot);
  }

  lastResult = { combo: updatedCombo, budget, jaOnly, excludeOwnedFlag };
  updateSummary(updatedCombo, true, budget);
  updateShareArea(updatedCombo, budget);
  replaceLatestHistoryEntry(updatedCombo, budget);
  renderHistory();
  cleanup();
}

// ガチャ実行（抽選タメ → 1本ずつ時間差リビール）
async function drawGacha() {
  if (!games || games.length === 0 || isAnimating) return;

  closeAllDropdowns();
  isAnimating = true;
  drawButton.disabled = true;
  drawButton.classList.add('animating');
  drawButtonText.textContent = '抽選中...';
  if (shareArea) shareArea.hidden = true;

  const currentBudget = selectedBudget;
  const currentJaOnly = onlyJapanese;
  const currentExcludeOwned = excludeOwned;
  const combo = findCombination(selectedCount, currentBudget, currentJaOnly, currentExcludeOwned);

  if (combo.length === 0) {
    summaryTotal.textContent = '¥0';
    summaryRem.textContent = '条件に合うゲームがありません';
    updateButtonText();
    cleanup();
    return;
  }

  // 未開封スロットを並べてサマリーをリセット
  cardArea.innerHTML = '';
  applyLayoutMode(selectedCount);
  const slots = [];
  for (let i = 0; i < combo.length; i++) {
    const slot = createMysteryCardElement(i, true);
    slots.push(slot);
    cardArea.appendChild(slot);
  }

  summaryTotal.textContent = '¥0';
  summaryRem.textContent = '抽選中...';

  // タメ演出（1本のみの場合は少し長めに重みを持たせる）
  const suspenseDelay = combo.length === 1 ? 480 : 350;
  await wait(suspenseDelay);

  // 1本ずつ時間差でリビールし、合計金額も段階的に加算
  const revealDelay = combo.length >= 5 ? Math.max(70, Math.floor(1400 / combo.length)) : 420;
  const omenDelay = combo.length >= 5 ? 240 : 420;
  const revealedGames = [];
  for (let i = 0; i < combo.length; i++) {
    if (isOverwhelmingGame(combo[i])) {
      await triggerRareOmen(slots[i], omenDelay);
    }
    const card = createGameCardElement(combo[i], i);
    cardArea.replaceChild(card, slots[i]);

    revealedGames.push(combo[i]);
    updateSummary(revealedGames, true, currentBudget);

    if (i < combo.length - 1) {
      await wait(revealDelay);
    }
  }

  hasDrawn = true;
  lastResult = { combo, budget: currentBudget, jaOnly: currentJaOnly, excludeOwnedFlag: currentExcludeOwned };
  updateShareArea(combo, currentBudget);
  saveHistoryEntry(combo, currentBudget);
  renderHistory();
  updateButtonText();
  cleanup();
}

// 合計金額サマリーの更新
function updateSummary(combo, animate = false, maxBudget = selectedBudget) {
  const total = combo.reduce((sum, g) => sum + g.price, 0);
  const diff = maxBudget - total;

  summaryTotal.textContent = `¥${total.toLocaleString()}`;
  summaryRem.textContent = `${maxBudget.toLocaleString()}円まであと ¥${diff.toLocaleString()}`;

  if (animate) {
    summaryTotal.classList.remove('pulse');
    void summaryTotal.offsetWidth; // リフローを発生させてアニメーションを再トリガー
    summaryTotal.classList.add('pulse');
  }
}

// HTMLエスケープ
function escapeHtml(str) {
  return str.replace(/[&<>'"]/g, tag => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[tag] || tag));
}

function cleanup() {
  isAnimating = false;
  drawButton.disabled = false;
  drawButton.classList.remove('animating');
}

// 履歴の読み込み
function loadHistory() {
  try {
    if (typeof localStorage === 'undefined') {
      gachaHistory = [];
      return;
    }
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) {
      gachaHistory = [];
      return;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      gachaHistory = [];
      return;
    }
    gachaHistory = parsed
      .filter(entry =>
        entry &&
        typeof entry.drawnAt === 'string' &&
        typeof entry.total === 'number' &&
        Array.isArray(entry.games) &&
        entry.games.every(g => g && typeof g.id === 'number' && typeof g.title === 'string' && typeof g.price === 'number')
      )
      .slice(0, MAX_HISTORY_ITEMS);
  } catch (err) {
    console.warn('履歴の読み込みに失敗しました:', err);
    gachaHistory = [];
  }
}

// 履歴エントリの保存
function saveHistoryEntry(combo, budget = selectedBudget) {
  if (!Array.isArray(combo) || combo.length === 0) return;

  const total = combo.reduce((sum, g) => sum + g.price, 0);
  const entry = {
    drawnAt: new Date().toISOString(),
    budget,
    count: combo.length,
    total,
    games: combo.map(g => ({
      id: g.id,
      title: g.title,
      price: g.price
    }))
  };

  gachaHistory = [entry, ...gachaHistory].slice(0, MAX_HISTORY_ITEMS);

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(gachaHistory));
    }
  } catch (err) {
    console.warn('履歴の保存に失敗しました:', err);
  }
}

// 最新の履歴エントリを引き直し結果で更新
function replaceLatestHistoryEntry(combo, budget = selectedBudget) {
  if (!Array.isArray(combo) || combo.length === 0) return;
  if (gachaHistory.length === 0) {
    saveHistoryEntry(combo, budget);
    return;
  }

  const total = combo.reduce((sum, g) => sum + g.price, 0);
  gachaHistory[0] = {
    ...gachaHistory[0],
    budget,
    count: combo.length,
    total,
    games: combo.map(g => ({
      id: g.id,
      title: g.title,
      price: g.price
    }))
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(gachaHistory));
    }
  } catch (err) {
    console.warn('履歴の更新に失敗しました:', err);
  }
}

// 履歴のクリア
function clearHistory() {
  gachaHistory = [];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    }
  } catch (err) {
    console.warn('履歴の削除に失敗しました:', err);
  }
  renderHistory();
}

// 日時フォーマット (MM/DD HH:mm)
function formatHistoryDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// 履歴リストの描画
function renderHistory() {
  const count = gachaHistory.length;
  historyToggleText.textContent = isHistoryOpen
    ? `履歴を閉じる (${count}件)`
    : `履歴を見る (${count}件)`;

  clearHistoryButton.disabled = count === 0;

  if (count === 0) {
    historyList.innerHTML = '<p class="history-empty">まだガチャ履歴がありません。</p>';
    return;
  }

  historyList.innerHTML = gachaHistory.map(entry => {
    const dateLabel = escapeHtml(formatHistoryDate(entry.drawnAt));
    const gamesHtml = entry.games.map(g => `
      <li class="history-game-row">
        <span class="history-game-title" title="${escapeHtml(g.title)}">${escapeHtml(g.title)}</span>
        <div class="history-game-meta">
          <span class="history-game-price">¥${g.price.toLocaleString()}</span>
          <a href="https://store.steampowered.com/app/${g.id}/" target="_blank" rel="noopener noreferrer" class="history-store-link">Steam</a>
        </div>
      </li>
    `).join('');

    const entryBudget = typeof entry.budget === 'number' ? entry.budget : 500;

    return `
      <article class="history-item">
        <div class="history-item-head">
          <span class="history-date">${dateLabel}</span>
          <div class="history-item-summary">
            <span class="history-budget-badge">¥${entryBudget.toLocaleString()}枠</span>
            <span class="history-count-badge">${entry.games.length}本</span>
            <span class="history-total-price">¥${entry.total.toLocaleString()}</span>
          </div>
        </div>
        <ul class="history-games">${gamesHtml}</ul>
      </article>
    `;
  }).join('');
}

// 履歴パネルの開閉
function toggleHistoryPanel() {
  isHistoryOpen = !isHistoryOpen;
  historyPanel.hidden = !isHistoryOpen;
  historyToggleButton.setAttribute('aria-expanded', String(isHistoryOpen));
  renderHistory();
}

// タイトルの短縮（SNS共有時の文字数超過防止）
function truncateTitle(title, maxLength = 22) {
  if (typeof title !== 'string') return '';
  return title.length > maxLength ? `${title.slice(0, maxLength - 1)}…` : title;
}

// SNS共有用テキストの生成
function buildShareText(combo, budget = selectedBudget) {
  if (!Array.isArray(combo) || combo.length === 0) return '';
  const total = combo.reduce((sum, g) => sum + g.price, 0);
  const header = `Steam ${budget.toLocaleString()}円ガチャで${combo.length}本引いた！（合計 ¥${total.toLocaleString()}）`;
  const maxListed = combo.length >= 5 ? 4 : combo.length;
  const lines = combo.slice(0, maxListed).map(g => `・${truncateTitle(g.title)} (¥${g.price.toLocaleString()})`);
  if (combo.length > maxListed) {
    lines.push(`…ほか${combo.length - maxListed}本`);
  }
  return `${header}\n${lines.join('\n')}\n#Steam500円ガチャ\n${SHARE_SITE_URL}`;
}

// X (Twitter) Web Intent URLの生成
function buildXShareUrl(text) {
  const params = new URLSearchParams({ text });
  return `https://twitter.com/intent/tweet?${params.toString()}`;
}

// 共有ボタンエリアの表示更新
function updateShareArea(combo, budget) {
  if (!shareArea || !shareXButton) return;
  const text = buildShareText(combo, budget);
  shareXButton.href = buildXShareUrl(text);
  shareArea.hidden = false;
}

// 結果をクリップボードにコピー
async function copyResultToClipboard() {
  if (!lastResult) return;
  const payload = buildShareText(lastResult.combo, lastResult.budget);

  let copied = false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(payload);
      copied = true;
    }
  } catch (err) {
    console.warn('Clipboard API でのコピーに失敗しました:', err);
  }

  if (!copied && typeof document !== 'undefined' && typeof document.execCommand === 'function') {
    const textarea = document.createElement('textarea');
    textarea.value = payload;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    copied = document.execCommand('copy');
    document.body.removeChild(textarea);
  }

  if (copied && copyResultButton && copyResultText) {
    copyResultButton.classList.add('copied');
    copyResultText.textContent = 'コピーしました！';
    if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = setTimeout(() => {
      copyResultButton.classList.remove('copied');
      copyResultText.textContent = '結果をコピー';
    }, 2000);
  }
}

// イベントリスナー
drawButton.addEventListener('click', drawGacha);
historyToggleButton.addEventListener('click', toggleHistoryPanel);
clearHistoryButton.addEventListener('click', clearHistory);
if (copyResultButton) {
  copyResultButton.addEventListener('click', copyResultToClipboard);
}

// スペースキーでも引ける
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && (e.target === document.body || e.target === drawButton)) {
    e.preventDefault();
    drawGacha();
  }
});

// 開始
init();
