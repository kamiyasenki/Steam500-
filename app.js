// Steam 500円ガチャ

let games = [];
let selectedCount = 1;
let isAnimating = false;
let hasDrawn = false;

// DOM要素
const countSelector = document.getElementById('countSelector');
const summaryTotal = document.getElementById('summaryTotal');
const summaryRem = document.getElementById('summaryRem');
const cardArea = document.getElementById('cardArea');
const drawButton = document.getElementById('drawButton');
const drawButtonText = document.getElementById('drawButtonText');

// 初期フォールバック用ゲームリスト（万が一のデータ未ロード時）
const fallbackGames = [
  { id: 1794680, title: "Vampire Survivors", price: 374 },
  { id: 945360, title: "Among Us", price: 300 },
  { id: 2835570, title: "Buckshot Roulette", price: 350 },
  { id: 774171, title: "Muse Dash", price: 360 },
  { id: 1599600, title: "PlateUp!", price: 230 },
  { id: 701160, title: "Kingdom Two Crowns", price: 230 },
  { id: 262060, title: "Darkest Dungeon®", price: 435 },
  { id: 2567870, title: "Chained Together", price: 464 },
  { id: 242760, title: "The Forest", price: 210 },
  { id: 387990, title: "Scrap Mechanic", price: 198 },
  { id: 322330, title: "Don't Starve Together", price: 148 },
  { id: 304650, title: "YOU HAVE TO WIN ONCE", price: 120 },
  { id: 379720, title: "DOOM", price: 220 },
  { id: 550, title: "Left 4 Dead 2", price: 120 },
  { id: 620, title: "Portal 2", price: 120 },
  { id: 400, title: "Portal", price: 120 }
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

  // 本数選択ボタンのイベント設定
  const countButtons = countSelector.querySelectorAll('.count-btn');
  countButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      if (isAnimating) return;
      const count = parseInt(btn.dataset.count, 10);
      if (count === selectedCount) return;

      countButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedCount = count;
      updateButtonText();

      if (!hasDrawn) {
        renderIdleState();
      } else {
        drawGacha();
      }
    });
  });

  updateButtonText();
  renderIdleState();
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
    : (selectedCount === 1 ? '500円未満のゲームを抽選' : `SLOT ${index + 1} / ${selectedCount}`);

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
  cardArea.className = `card-area count-${selectedCount}`;

  for (let i = 0; i < selectedCount; i++) {
    cardArea.appendChild(createMysteryCardElement(i, false));
  }

  summaryTotal.textContent = '¥0';
  summaryTotal.classList.remove('pulse');
  summaryRem.textContent = '予算 500円未満';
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

// 合計500円未満の組み合わせを探索
function findCombination(count) {
  const maxBudget = 500; // 500円未満

  if (count === 1) {
    // 500円未満のゲームからランダムに1本
    const eligible = games.filter(g => g.price < maxBudget);
    const chosen = eligible[Math.floor(Math.random() * eligible.length)];
    return [chosen];
  }

  // 複数本の場合：合計が500円未満になる組み合わせをランダム探索
  for (let attempt = 0; attempt < 200; attempt++) {
    const selected = [];
    const usedIds = new Set();
    let currentTotal = 0;
    let failed = false;

    for (let i = 0; i < count; i++) {
      const remainingSlots = count - i;
      const remainingBudget = maxBudget - currentTotal;
      // 1本あたりの最大可能価格（最低でも他の残りのゲームに100円程度残す目安）
      const maxForThis = remainingBudget - ((remainingSlots - 1) * 60);

      const candidates = games.filter(g => !usedIds.has(g.id) && g.price < maxForThis);
      if (candidates.length === 0) {
        failed = true;
        break;
      }

      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      selected.push(pick);
      usedIds.add(pick.id);
      currentTotal += pick.price;
    }

    if (!failed && currentTotal < maxBudget && selected.length === count) {
      return selected;
    }
  }

  // フォールバック: 低価格順にソートして先頭からシャッフル選択
  const sorted = [...games].sort((a, b) => a.price - b.price);
  return sorted.slice(0, count);
}

// 個別ゲームカードDOM生成
function createGameCardElement(game) {
  const card = document.createElement('article');
  card.className = 'game-card revealing';

  const imageUrl = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.id}/header.jpg`;
  const fallbackUrl = `https://cdn.akamai.steamstatic.com/steam/apps/${game.id}/capsule_616x353.jpg`;

  card.innerHTML = `
    <div class="image-container">
      <img src="${imageUrl}" alt="${escapeHtml(game.title)}" class="game-image" loading="lazy">
      <div class="image-overlay"></div>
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
    </div>
  `;

  const img = card.querySelector('.game-image');
  img.onload = () => img.classList.add('loaded');
  img.onerror = () => {
    img.src = fallbackUrl;
    img.classList.add('loaded');
  };

  return card;
}

// ガチャ実行（抽選タメ → 1本ずつ時間差リビール）
async function drawGacha() {
  if (!games || games.length === 0 || isAnimating) return;

  isAnimating = true;
  drawButton.disabled = true;
  drawButton.classList.add('animating');
  drawButtonText.textContent = '抽選中...';

  const combo = findCombination(selectedCount);

  // 未開封スロットを並べてサマリーをリセット
  cardArea.innerHTML = '';
  cardArea.className = `card-area count-${selectedCount}`;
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
  const revealedGames = [];
  for (let i = 0; i < combo.length; i++) {
    const card = createGameCardElement(combo[i]);
    cardArea.replaceChild(card, slots[i]);

    revealedGames.push(combo[i]);
    updateSummary(revealedGames, true);

    if (i < combo.length - 1) {
      await wait(420);
    }
  }

  hasDrawn = true;
  updateButtonText();
  cleanup();
}

// 合計金額サマリーの更新
function updateSummary(combo, animate = false) {
  const total = combo.reduce((sum, g) => sum + g.price, 0);
  const diff = 500 - total;

  summaryTotal.textContent = `¥${total.toLocaleString()}`;
  summaryRem.textContent = `500円まであと ¥${diff.toLocaleString()}`;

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

// イベントリスナー
drawButton.addEventListener('click', drawGacha);

// スペースキーでも引ける
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && (e.target === document.body || e.target === drawButton)) {
    e.preventDefault();
    drawGacha();
  }
});

// 開始
init();
