import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// 1. games.json の読み込みとスキーマ検証
const gamesJsonPath = new URL('../games.json', import.meta.url);
const rawGames = fs.readFileSync(gamesJsonPath, 'utf-8');
const games = JSON.parse(rawGames);

test('データ整合性テスト: games.json のスキーマと価格範囲', () => {
  assert.ok(Array.isArray(games), 'games.json は配列であること');
  assert.ok(games.length > 0, 'ゲームデータが1件以上存在すること');

  const idSet = new Set();
  for (const game of games) {
    assert.equal(typeof game.id, 'number', `idは数値であること: ${JSON.stringify(game)}`);
    assert.ok(Number.isInteger(game.id) && game.id > 0, `idは正の整数であること: ${game.id}`);

    assert.equal(typeof game.title, 'string', `titleは文字列であること: id=${game.id}`);
    assert.ok(game.title.trim().length > 0, `titleは空文字でないこと: id=${game.id}`);

    assert.equal(typeof game.price, 'number', `priceは数値であること: id=${game.id}`);
    assert.ok(
      game.price > 0 && game.price < 5000,
      `priceは0円超かつ5000円未満であること: ${game.title} (¥${game.price})`
    );

    assert.equal(typeof game.ja, 'boolean', `jaはbooleanであること: id=${game.id}`);

    assert.ok(!idSet.has(game.id), `IDが重複していないこと: id=${game.id} (${game.title})`);
    idSet.add(game.id);
  }

  const under500Count = games.filter(g => g.price < 500).length;
  assert.ok(under500Count >= 20, `500円未満のゲームが十分に含まれていること: count=${under500Count}`);

  const jaCount = games.filter(g => g.ja === true).length;
  assert.ok(jaCount >= 20, `日本語対応ゲームが十分に含まれていること: jaCount=${jaCount}`);

  const maxPrice = Math.max(...games.map(g => g.price));
  assert.ok(maxPrice >= 500, `最大価格が500円以上であること（通貨ズレ・高額帯収集検知: max=${maxPrice}）`);
});

// 2. app.js のロジックテスト（DOMをモックして直接実行コンテキストを生成）
const appJsPath = new URL('../app.js', import.meta.url);
const appJsCode = fs.readFileSync(appJsPath, 'utf-8');

function createAppContext(customGames = games, initialStorage = {}) {
  const storageMap = new Map(Object.entries(initialStorage));
  const localStorageMock = {
    getItem: key => (storageMap.has(key) ? storageMap.get(key) : null),
    setItem: (key, value) => storageMap.set(key, String(value)),
    removeItem: key => storageMap.delete(key)
  };

  const mockElement = {
    querySelectorAll: () => [],
    addEventListener: () => {},
    setAttribute: () => {},
    classList: { add: () => {}, remove: () => {} },
    appendChild: () => {},
    dataset: {},
    querySelector: () => ({
      addEventListener: () => {},
      classList: { add: () => {} }
    }),
    style: {}
  };

  const context = {
    STEAM_GAMES: customGames,
    localStorage: localStorageMock,
    document: {
      getElementById: () => mockElement,
      createElement: () => mockElement,
      addEventListener: () => {},
      body: mockElement
    },
    window: {},
    console: { warn: () => {}, log: () => {}, error: () => {} },
    setTimeout: () => {},
    Math
  };
  vm.createContext(context);
  vm.runInContext(appJsCode, context);
  return { context, localStorageMock };
}

test('HTMLエスケープ関数: escapeHtml のサニタイズ検証', () => {
  const { context } = createAppContext();
  const { escapeHtml } = context;

  assert.equal(typeof escapeHtml, 'function', 'escapeHtml が定義されていること');
  assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  assert.equal(escapeHtml("Tom & Jerry's"), 'Tom &amp; Jerry&#39;s');
  assert.equal(escapeHtml('Normal Game Title 123'), 'Normal Game Title 123');
});

test('組み合わせ探索テスト: 全予算(500/1000/3000/5000円) × 1〜4本の制約検証', () => {
  const { context } = createAppContext();
  const { findCombination } = context;

  assert.equal(typeof findCombination, 'function', 'findCombination が定義されていること');

  const budgets = [500, 1000, 3000, 5000];
  for (const budget of budgets) {
    for (let count = 1; count <= 4; count++) {
      for (let trial = 0; trial < 50; trial++) {
        const combo = findCombination(count, budget);

        // 本数の一致
        assert.equal(combo.length, count, `指定本数 (${count}本, 予算${budget}円) と選出数が一致すること`);

        // 合計金額の制約（選択予算未満、0円超）
        const total = combo.reduce((sum, g) => sum + g.price, 0);
        assert.ok(total < budget, `合計金額が${budget}円未満であること: ${total}円 (試行: ${count}本-${trial})`);
        assert.ok(total > 0, `合計金額が0円より大きいこと: ${total}円`);

        // ゲームIDの重複排除
        const ids = new Set(combo.map(g => g.id));
        assert.equal(ids.size, count, `同一ゲームが重複して選ばれていないこと: count=${count}, budget=${budget}`);
      }
    }
  }
});

test('履歴管理テスト: 保存・最大20件上限・クリア・破損JSON耐性', () => {
  // 破損JSONが入っていても落ちずに空配列として初期化されること
  const broken = createAppContext(games, { steam_gacha_history_v1: '{broken-json' });
  const brokenHistory = vm.runInContext('gachaHistory', broken.context);
  assert.equal(brokenHistory.length, 0, '破損JSON時は空履歴になること');

  const { context, localStorageMock } = createAppContext();
  for (let i = 1; i <= 25; i++) {
    context.saveHistoryEntry([{ id: i, title: `Game ${i}`, price: 100 }]);
  }

  const savedHistory = vm.runInContext('gachaHistory', context);
  assert.equal(savedHistory.length, 20, '履歴は最大20件まで保持されること');
  assert.equal(savedHistory[0].games[0].id, 25, '最新の履歴が先頭に保持されること');
  assert.equal(savedHistory[19].games[0].id, 6, '20件を超える古い履歴は削除されること');
  assert.ok(localStorageMock.getItem('steam_gacha_history_v1') !== null, 'localStorageに保存されること');

  context.clearHistory();
  const clearedHistory = vm.runInContext('gachaHistory', context);
  assert.equal(clearedHistory.length, 0, 'clearHistoryで履歴が空になること');
  assert.equal(localStorageMock.getItem('steam_gacha_history_v1'), null, 'localStorageからも削除されること');
});

test('日本語対応フィルターテスト: 初期値OFF・設定保存・除外ロジック検証', () => {
  // 初期状態ではOFFであること
  const initial = createAppContext();
  assert.equal(vm.runInContext('onlyJapanese', initial.context), false, '初期状態はonlyJapanese=falseであること');

  // localStorageにtrueが保存されていれば復元されること
  const restored = createAppContext(games, { steam_gacha_ja_only_v1: 'true' });
  assert.equal(vm.runInContext('onlyJapanese', restored.context), true, '保存された設定が復元されること');

  // onlyJapanese=true指定時、全予算・全本数でja===trueのみ選出されること
  const { findCombination } = initial.context;
  for (const budget of [500, 1000, 3000, 5000]) {
    for (let count = 1; count <= 4; count++) {
      const combo = findCombination(count, budget, true);
      assert.equal(combo.length, count, `日本語のみフィルタでも${count}本選出できること (予算${budget}円)`);
      for (const game of combo) {
        assert.equal(game.ja, true, `選出されたゲームが日本語対応であること: ${game.title}`);
      }
    }
  }
});
