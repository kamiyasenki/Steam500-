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
    assert.equal(typeof game.overwhelming, 'boolean', `overwhelmingはbooleanであること: id=${game.id}`);
    if (game.desc !== undefined) {
      assert.equal(typeof game.desc, 'string', `descが設定されている場合は文字列であること: id=${game.id}`);
    }

    assert.ok(!idSet.has(game.id), `IDが重複していないこと: id=${game.id} (${game.title})`);
    idSet.add(game.id);
  }

  const under500Count = games.filter(g => g.price < 500).length;
  assert.ok(under500Count >= 20, `500円未満のゲームが十分に含まれていること: count=${under500Count}`);

  const jaCount = games.filter(g => g.ja === true).length;
  assert.ok(jaCount >= 20, `日本語対応ゲームが十分に含まれていること: jaCount=${jaCount}`);

  const overwhelmingCount = games.filter(g => g.overwhelming === true).length;
  assert.ok(overwhelmingCount >= 20, `圧倒的に好評ゲームが十分に含まれていること: overwhelmingCount=${overwhelmingCount}`);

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
    contains: () => false,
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
      querySelector: () => mockElement,
      createElement: () => mockElement,
      addEventListener: () => {},
      body: mockElement
    },
    window: {},
    console: { warn: () => {}, log: () => {}, error: () => {} },
    setTimeout: () => {},
    clearTimeout: () => {},
    URLSearchParams,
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
      let totalSumAcrossTrials = 0;
      const trials = 30;
      for (let trial = 0; trial < trials; trial++) {
        const combo = findCombination(count, budget);

        // 本数の一致
        assert.equal(combo.length, count, `指定本数 (${count}本, 予算${budget}円) と選出数が一致すること`);

        // 合計金額の制約（予算の99%以上〜予算未満）
        const total = combo.reduce((sum, g) => sum + g.price, 0);
        assert.ok(total < budget, `合計金額が${budget}円未満であること: ${total}円 (試行: ${count}本-${trial})`);
        assert.ok(
          total >= budget * 0.99,
          `合計金額が予算の99%以上であること: ${total}円 / ${budget}円 (${((total / budget) * 100).toFixed(2)}%) (試行: ${count}本-${trial})`
        );
        assert.ok(total > 0, `合計金額が0円より大きいこと: ${total}円`);
        totalSumAcrossTrials += total;

        // ゲームIDの重複排除
        const ids = new Set(combo.map(g => g.id));
        assert.equal(ids.size, count, `同一ゲームが重複して選ばれていないこと: count=${count}, budget=${budget}`);
      }

      const avgRatio = (totalSumAcrossTrials / trials) / budget;
      assert.ok(
        avgRatio >= 0.99,
        `予算99%以上を狙えていること (予算${budget}円, ${count}本: 平均達成率 ${(avgRatio * 100).toFixed(2)}%)`
      );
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

  // onlyJapanese=true指定時、全予算・全本数でja===trueかつ合計99%以上が選出されること
  const { findCombination } = initial.context;
  for (const budget of [500, 1000, 3000, 5000]) {
    for (let count = 1; count <= 4; count++) {
      for (let trial = 0; trial < 10; trial++) {
        const combo = findCombination(count, budget, true);
        assert.equal(combo.length, count, `日本語のみフィルタでも${count}本選出できること (予算${budget}円)`);
        const total = combo.reduce((sum, g) => sum + g.price, 0);
        assert.ok(total < budget, `日本語のみフィルタでも予算未満であること: ${total}円 < ${budget}円`);
        assert.ok(
          total >= budget * 0.99,
          `日本語のみフィルタでも予算の99%以上であること: ${total}円 / ${budget}円`
        );
        for (const game of combo) {
          assert.equal(game.ja, true, `選出されたゲームが日本語対応であること: ${game.title}`);
        }
      }
    }
  }
});

test('SNS共有テスト: buildShareText と buildXShareUrl の出力検証', () => {
  const { context } = createAppContext();
  const { buildShareText, buildXShareUrl, truncateTitle } = context;

  const sampleCombo = [
    { id: 550, title: 'Left 4 Dead 2', price: 120 },
    { id: 999999, title: 'とても長いタイトルのインディーゲーム名称サンプルテスト用', price: 2500 }
  ];

  const shortTitle = truncateTitle('とても長いタイトルのインディーゲーム名称サンプルテスト用', 22);
  assert.ok(shortTitle.length <= 22 && shortTitle.endsWith('…'), '長いタイトルが22文字以内に省略されること');

  const text = buildShareText(sampleCombo, 3000);
  assert.ok(text.includes('3,000円ガチャ'), '予算が含まれること');
  assert.ok(text.includes('2本引いた'), '本数が含まれること');
  assert.ok(text.includes('¥2,620'), '合計金額が含まれること');
  assert.ok(text.includes('Left 4 Dead 2 (¥120)'), 'ゲームタイトルと価格が含まれること');
  assert.ok(text.includes('#Steam500円ガチャ'), 'ハッシュタグが含まれること');
  assert.ok(text.includes('https://steamrandompick.vercel.app/'), '共有文章内にサイトURLが含まれること');

  const intentUrl = buildXShareUrl(text);
  assert.ok(intentUrl.startsWith('https://twitter.com/intent/tweet?'), 'XのIntent URLであること');
  assert.ok(intentUrl.includes('https%3A%2F%2Fsteamrandompick.vercel.app%2F'), 'textパラメータ内にURLがエンコードされて含まれること');
  assert.ok(!intentUrl.includes('&url='), 'URLが二重にならないようurlパラメータが重複付与されないこと');
});

test('1本再抽選テスト: findReplacementGame の予算・重複・除外・日本語フィルタ検証', () => {
  const { context } = createAppContext();
  const { findCombination, findReplacementGame } = context;

  for (const budget of [500, 1000, 3000, 5000]) {
    const combo = findCombination(3, budget, false);
    const originalId = combo[1].id;
    const excluded = new Set([originalId]);

    const replacement = findReplacementGame(combo, 1, budget, false, excluded);
    assert.ok(replacement !== null, `予算${budget}円で代替ゲームが見つかること`);
    assert.notEqual(replacement.id, originalId, '元のゲーム自身は選ばれないこと');
    assert.notEqual(replacement.id, combo[0].id, '他スロット0と重複しないこと');
    assert.notEqual(replacement.id, combo[2].id, '他スロット2と重複しないこと');

    const newTotal = combo[0].price + replacement.price + combo[2].price;
    assert.ok(newTotal > 0 && newTotal < budget, `差し替え後の合計金額が予算未満であること: ${newTotal}円 < ${budget}円`);
  }

  // 日本語対応のみ指定時はja===trueのみが選ばれること
  const jaCombo = findCombination(2, 1000, true);
  const jaReplacement = findReplacementGame(jaCombo, 0, 1000, true, new Set([jaCombo[0].id]));
  assert.ok(jaReplacement !== null && jaReplacement.ja === true, '日本語フィルタ時は日本語対応ゲームのみが選ばれること');

  // 候補が存在しない極端なケースではnullを返すこと
  const tinyPoolContext = createAppContext([
    { id: 1, title: 'Only One', price: 100, ja: true }
  ]);
  const none = tinyPoolContext.context.findReplacementGame(
    [{ id: 1, title: 'Only One', price: 100, ja: true }],
    0,
    500,
    false,
    new Set([1])
  );
  assert.equal(none, null, '候補が存在しない場合はnullを返すこと');
});

test('10,000円モードテスト: 5〜20本の組み合わせ探索・日本語フィルタ・再抽選・共有テキスト検証', () => {
  const { context } = createAppContext();
  const { findCombination, findReplacementGame, buildShareText, syncCountOptionsForBudget } = context;

  // 予算に応じた本数レンジの自動補正
  vm.runInContext('selectedCount = 1;', context);
  syncCountOptionsForBudget(10000);
  assert.equal(vm.runInContext('selectedCount', context), 5, '10,000円選択時は最小5本に補正されること');

  vm.runInContext('selectedCount = 12;', context);
  syncCountOptionsForBudget(5000);
  assert.equal(vm.runInContext('selectedCount', context), 4, '5,000円以下選択時は最大4本に補正されること');

  // 5〜20本の全本数で通常・日本語のみの組み合わせ探索が成功すること
  const budget = 10000;
  for (let count = 5; count <= 20; count++) {
    for (const jaOnly of [false, true]) {
      const trials = 10;
      for (let trial = 0; trial < trials; trial++) {
        const combo = findCombination(count, budget, jaOnly);
        assert.equal(combo.length, count, `10,000円(${jaOnly ? '日本語のみ' : '全体'})で${count}本選出できること`);

        const total = combo.reduce((sum, g) => sum + g.price, 0);
        assert.ok(total < budget, `合計金額が10,000円未満であること: ${total}円`);
        assert.ok(
          total >= budget * 0.99,
          `合計金額が9,900円以上であること: ${total}円 (${count}本, jaOnly=${jaOnly})`
        );

        const ids = new Set(combo.map(g => g.id));
        assert.equal(ids.size, count, `ID重複がないこと: ${count}本`);
        if (jaOnly) {
          for (const g of combo) {
            assert.equal(g.ja, true, `日本語対応ゲームのみ選ばれること: ${g.title}`);
          }
        }
      }
    }
  }

  // 1本再抽選（10本選択時）
  const combo10 = findCombination(10, budget, false);
  const replaced = findReplacementGame(combo10, 5, budget, false, new Set([combo10[5].id]));
  assert.ok(replaced !== null, '10,000円モード10本でも代替ゲームが見つかること');
  const othersTotal = combo10.reduce((sum, g, idx) => (idx === 5 ? sum : sum + g.price), 0);
  assert.ok(othersTotal + replaced.price < budget, '差し替え後の合計が10,000円未満であること');
  assert.ok(!combo10.some(g => g.id === replaced.id), '既存スロットと重複しないこと');

  // SNS共有テキスト（5本以上は省略表記になること）
  const shareText = buildShareText(combo10, budget);
  assert.ok(shareText.includes('10,000円ガチャで10本引いた！'), '予算と本数が含まれること');
  assert.ok(shareText.includes('…ほか6本'), '5本以上の場合は先頭4本＋ほかN本に省略されること');
});

test('サムネイルURLフォールバックテスト: getGameImageCandidates の候補生成検証', () => {
  const { context } = createAppContext();
  const { getGameImageCandidates } = context;

  const hashedGame = {
    id: 4150720,
    title: 'Test Hashed Game',
    price: 300,
    img: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/4150720/96c0c85ade0c4ea7236c2613f5520b05f351807f/capsule_231x87_japanese.jpg'
  };

  const candidates = getGameImageCandidates(hashedGame);
  assert.equal(
    candidates[0],
    'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/4150720/96c0c85ade0c4ea7236c2613f5520b05f351807f/header.jpg',
    '1番目にハッシュ付きheader.jpgが選ばれること'
  );
  assert.equal(candidates[1], hashedGame.img, '2番目に検索API取得のimg URLが選ばれること');
  assert.ok(candidates.some(u => u.endsWith('/capsule_616x353.jpg')), 'capsule_616x353.jpgフォールバックが含まれること');

  const legacyGame = { id: 550, title: 'Left 4 Dead 2', price: 120 };
  const legacyCandidates = getGameImageCandidates(legacyGame);
  assert.equal(legacyCandidates.length, 2, 'imgがない場合は従来の2パターンが生成されること');
});

test('Steam所持ゲーム自動除外テスト: ownedGameIds とセッション署名の検証', async () => {
  const { context } = createAppContext([
    { id: 101, title: 'Owned Game 1', price: 300, ja: true },
    { id: 102, title: 'Owned Game 2', price: 400, ja: true },
    { id: 103, title: 'Unowned Game', price: 350, ja: true }
  ]);

  // 所持ゲームを登録
  vm.runInContext('ownedGameIds.add(101); ownedGameIds.add(102);', context);

  // 除外ON時は未所持ゲーム(103)のみ選ばれること
  const filteredCombo = context.findCombination(1, 500, false, true);
  assert.equal(filteredCombo.length, 1);
  assert.equal(filteredCombo[0].id, 103, '所持ゲームが除外され未所持ゲームのみ選ばれること');

  // 1本再抽選でも所持ゲームは選ばれないこと
  const replacement = context.findReplacementGame([{ id: 103, title: 'Unowned Game', price: 350, ja: true }], 0, 500, false, new Set([103]), true);
  assert.equal(replacement, null, '未所持の代替候補がない場合はnullになること');

  // セッション署名・検証ヘルパーの動作確認
  const sessionMod = await import('../api/steam/_session.js');
  const token = sessionMod.signSteamId('76561198000000000', 'test-secret-key-32-chars-minimum');
  assert.equal(
    sessionMod.verifySessionToken(token, 'test-secret-key-32-chars-minimum'),
    '76561198000000000',
    '正しいシークレットでSteamIDが復元されること'
  );
  assert.equal(
    sessionMod.verifySessionToken(token, 'wrong-secret'),
    null,
    '不正なシークレットでは検証失敗になること'
  );
});

test('レアドロップ判定とカード強調生成: isOverwhelmingGame と createGameCardElement', () => {
  const { context } = createAppContext();
  const { isOverwhelmingGame, createGameCardElement } = context;

  assert.equal(isOverwhelmingGame({ id: 1, title: 'Rare', price: 300, overwhelming: true }), true);
  assert.equal(isOverwhelmingGame({ id: 2, title: 'Normal', price: 300, overwhelming: false }), false);
  assert.equal(isOverwhelmingGame({ id: 3, title: 'Legacy', price: 300 }), false);

  const rareCard = createGameCardElement({ id: 550, title: 'Left 4 Dead 2', price: 120, overwhelming: true }, 0);
  assert.ok(rareCard.className.includes('is-rare'), '圧倒的に好評カードに is-rare クラスが付与されること');
  assert.ok(rareCard.className.includes('revealing-rare'), '圧倒的に好評カードに revealing-rare クラスが付与されること');
  assert.ok(rareCard.innerHTML.includes('rare-badge'), '圧倒的に好評バッジが描画されること');
  assert.ok(rareCard.innerHTML.includes('圧倒的に好評'), '圧倒的に好評テキストが含まれること');

  const normalCard = createGameCardElement({ id: 999, title: 'Normal Game', price: 200, overwhelming: false }, 1);
  assert.ok(!normalCard.className.includes('is-rare'), '通常カードには is-rare クラスが付与されないこと');
  assert.ok(!normalCard.innerHTML.includes('rare-badge'), '通常カードには rare-badge が描画されないこと');
  assert.ok(!normalCard.innerHTML.includes('game-desc-overlay'), 'descがない場合は説明文オーバーレイが描画されないこと');
  assert.ok(!normalCard.innerHTML.includes('btn-desc-toggle'), 'descがない場合はトグルボタンが描画されないこと');

  const descCard = createGameCardElement(
    { id: 1234, title: 'Desc Game', price: 300, overwhelming: false, desc: 'これは<script>alert(1)</script>テスト説明文です' },
    2
  );
  assert.ok(descCard.innerHTML.includes('game-desc-overlay'), 'descがある場合は説明文オーバーレイが描画されること');
  assert.ok(descCard.innerHTML.includes('btn-desc-toggle'), 'descがある場合はトグルボタンが描画されること');
  assert.ok(descCard.innerHTML.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'desc内のHTMLタグがescapeHtmlでサニタイズされること');
  assert.ok(!descCard.innerHTML.includes('<script>alert(1)</script>'), '生のscriptタグが出力されないこと');
});


test('季節セールテーマ自動判定: getActiveSaleSeason / applySeasonTheme', () => {
  const { context } = createAppContext();
  const { getActiveSaleSeason, applySeasonTheme } = context;

  // セール期間内の判定（2026冬・2027春夏秋冬）
  assert.equal(getActiveSaleSeason('2026-12-20T12:00:00+09:00'), 'winter', '2026年ウィンターセール期間中は winter');
  assert.equal(getActiveSaleSeason('2027-03-20T12:00:00+09:00'), 'spring', '2027年スプリングセール期間中は spring');
  assert.equal(getActiveSaleSeason('2027-07-01T12:00:00+09:00'), 'summer', '2027年サマーセール期間中は summer');
  assert.equal(getActiveSaleSeason('2027-11-26T12:00:00+09:00'), 'autumn', '2027年オータムセール期間中は autumn');

  // 境界値・期間外の判定（期間外は必ず default）
  assert.equal(getActiveSaleSeason('2026-12-18T02:59:59+09:00'), 'default', '開始直前は default');
  assert.equal(getActiveSaleSeason('2027-01-05T03:00:00+09:00'), 'default', '終了時刻ちょうどは default');
  assert.equal(getActiveSaleSeason('2027-05-01T12:00:00+09:00'), 'default', '大型セール期間外は default');

  // 期間内と期間外で body.dataset.season が自動反映されること
  assert.equal(applySeasonTheme('2027-05-01T12:00:00+09:00'), 'default');
  assert.equal(context.document.body.dataset.season, 'default', 'セール期間外は body.dataset.season が default になること');

  assert.equal(applySeasonTheme('2026-12-20T12:00:00+09:00'), 'winter');
  assert.equal(context.document.body.dataset.season, 'winter', 'セール期間中は body.dataset.season が対象季節になること');
});
