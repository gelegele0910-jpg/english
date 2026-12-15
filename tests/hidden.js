// 隱藏版小怪獸測試：繪製、夥伴上鎖、神秘蛋、每個成就、收藏冊與設成夥伴
// 用法：node tests/hidden.js
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const { start, blockExternal } = require('./server');
const OUT = path.join(__dirname, 'output'); fs.mkdirSync(OUT, { recursive: true });

let fail = 0;
const result = (name, bad) => { bad = bad || []; if (bad.length) fail++; console.log((bad.length ? 'FAIL ' : 'PASS ') + name + (bad.length ? '\n   ' + bad.slice(0, 10).join('\n   ') : '')); };

(async () => {
  const srv = await start(), b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => { let s = 21; Math.random = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await blockExternal(p);
  await p.goto(srv.url); await p.waitForSelector('#pname');
  await p.fill('#pname', '隱藏版測試'); await p.click('[data-act=e-save]');
  await p.waitForFunction(() => U.view === 'home');

  const props = await p.evaluate(() => {
    const out = [], RealDate = Date;
    // 模擬換日（也可以指定幾點）：Date.now() 與 new Date() 都要跟著走
    const base = new RealDate(); base.setHours(10, 0, 0, 0);
    let day = 0, hour = 10;
    const nowMs = () => base.getTime() + day * DAY + (hour - 10) * 36e5;
    window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(nowMs()); } static now() { return nowMs(); } };
    const reset = () => { S.rw = newRw(); S.log = {}; S.sp = {}; S.done = {}; S.vk = {}; S.stars = 0; S.todays = { date: '', n: 0 }; S.streak = { last: '', count: 0 }; U.rwq = []; U.sheet = null; };
    const IDS = Object.keys(HIDDEN), EGG_IDS = IDS.filter(k => !HIDDEN[k].regular);   // 一般夥伴（米米）不從蛋孵

    // H1 8 隻 × 6 種表情都畫得出來
    let bad = [];
    for (const id of IDS) for (const e of EXPR) { const svg = monster(id, e, 80); if (!svg.includes('</svg>') || /undefined|NaN/.test(svg)) bad.push(id + '/' + e); }
    for (const id of IDS) if (/undefined|NaN/.test(silhouette(id, 80))) bad.push('黑影 ' + id);
    for (const id of Object.keys(BUDDY_ART)) for (const e of EXPR) { const svg = monster(id, e, 80); if (!svg.includes('</svg>') || /undefined|NaN/.test(svg)) bad.push('夥伴新造型 ' + id + '/' + e); }
    for (const st of [0, 1, 2]) if (/undefined|NaN/.test(eggSvg(st, 40))) bad.push('蛋 ' + st);
    for (const id of IDS) for (const k of ['greet', 'right', 'wrong', 'done']) if (!(BUDDY_LINES[id][k] || []).length) bad.push('沒有台詞 ' + id + '.' + k);
    out.push([`H1 ${IDS.length} 隻隱藏版 × ${EXPR.length} 種表情、黑影、神秘蛋都畫得出來，台詞齊全`, bad]);

    // H2 沒收集到不能當夥伴；收集到後台詞換成隱藏版的
    bad = []; reset();
    cur.partner = 'luna';
    if (partnerId() !== 'bobo') bad.push('沒收集到的隱藏版被當成夥伴');
    S.rw.own['h:luna'] = 1;
    if (partnerId() !== 'luna') bad.push('收集到後還是不能當夥伴');
    const lines = new Set([...BUDDY_LINES.luna.right]);
    for (let i = 0; i < 10; i++) if (!lines.has(bline('right'))) bad.push('台詞不是星光獨角獸的');
    cur.partner = 'bobo';
    out.push(['H2 隱藏版要收集到才能當夥伴，當夥伴後用自己的台詞', [...new Set(bad)]]);

    // H3 神秘蛋：一天只長大一次、不用連續、滿 5 天孵化、孵出來不重複、全部收集完給 100 金幣
    bad = []; reset(); day = 0;
    for (let k = 0; k < 4; k++) bump();
    if (S.rw.egg.d !== 1) bad.push('同一天練習好幾次，蛋長了 ' + S.rw.egg.d + ' 天');
    day = 3; bump(); day = 9; bump(); day = 10; bump(); day = 20; bump();   // 中間斷掉也沒關係
    if (S.rw.egg.d !== 5) bad.push('不連續的 5 天沒有長滿：' + S.rw.egg.d);
    day = 21; bump(); if (S.rw.egg.d !== 5) bad.push('長滿後還在長');
    const got = [];
    for (let n = 0; n < EGG_IDS.length; n++) {
      // 只測神秘蛋：每顆蛋之間把連續天數歸零，避免連續練習的成就（角角 10 天、獨角獸 30 天）在途中先解鎖
      if (n) { S.streak = { last: '', count: 0 }; for (let k = 0; k < 5; k++) { day++; bump(); } }
      const k = hatchEgg(); got.push(k);
      if (S.rw.egg.d !== 0) bad.push('孵化後蛋沒有重新開始');
      bump(); if (S.rw.egg.d !== 0) bad.push('孵化當天的練習又算進下一顆蛋');
    }
    if (new Set(got).size !== EGG_IDS.length || got.includes(null)) bad.push('孵出來的有重複或空的：' + got);
    for (let k = 0; k < 5; k++) { day++; bump(); }
    const c0 = S.rw.coins; if (hatchEgg() !== null || S.rw.coins !== c0 + 100) bad.push('全部收集完沒有改給 100 金幣');
    if (hatchEgg() !== null || S.rw.coins !== c0 + 100) bad.push('蛋還沒長大就能孵');
    out.push([`H3 神秘蛋：一天只長一次、不用連續、滿 5 天孵化，${EGG_IDS.length} 次孵出 ${EGG_IDS.length} 隻不重複，之後給 100 金幣`, bad]);

    // H4 8 個成就：差一點不會解鎖，達到就解鎖
    bad = [];
    const cases = {
      // 角角（連續 10 天）一定比星光獨角獸（30 天）先收到，所以這裡先放著角角，只檢查 30 天的門檻
      luna:  [() => { S.rw.own['h:jiao'] = 1; S.streak = { last: today(), count: 29 }; }, () => { S.streak.count = 30; }],
      jiao:  [() => { S.streak = { last: today(), count: 9 }; }, () => { S.streak.count = 10; }],
      mimi:  [() => { S.rw.spg = 19; }, () => { S.rw.spg = 20; }],
      zhen:  [() => { for (let i = 0; i < 9; i++) S.rw.qperf['a' + i] = 1; }, () => { S.rw.qperf.a9 = 1; }],
      rex:   [() => { for (let i = 0; i < 29; i++) S.sp['w' + i] = { m: 1, l: 5, d: 0 }; }, () => { S.sp.w29 = { m: 1, l: 5, d: 0 }; }],
      octo:  [() => { for (let i = 0; i < 19; i++) S.done['art:x' + i] = 1; }, () => { S.done['art:x19'] = 1; }],
      shroom:[() => { TOPICS.slice(1).forEach(t => t.sents[1].forEach(x => { S.done[x.id] = 1; })); }, () => { TOPICS[0].sents[1].forEach(x => { S.done[x.id] = 1; }); }],
      scoop: [() => { S.rw.taskDays = 4; }, () => { S.rw.taskDays = 5; }],
      ember: [() => { rwGame({ id: 'speed', score: 19, stars: 10 }); }, () => { rwGame({ id: 'speed', score: 20, stars: 10 }); }],
      cacti: [() => { for (let i = 0; i < 9; i++) logSpeak(95); logSpeak(89); }, () => { logSpeak(90); }],
      hoot:  [() => { hour = 21; for (let i = 0; i < 6; i++) { day++; bump(); } hour = 19; day++; bump(); }, () => { hour = 21; day++; bump(); hour = 10; }],
      sunny: [() => { hour = 7; for (let i = 0; i < 4; i++) { day++; bump(); } hour = 8; day++; bump(); }, () => { hour = 7; day++; bump(); hour = 10; }],
      tito:  [() => { for (let i = 0; i < 49; i++) S.log['2020-1-' + i] = { s: 1 }; S.log['2020-3-1'] = { t: 30 }; }, () => { S.log['2020-2-1'] = { w: 2 }; }],
      kiko:  [() => { for (let i = 0; i < 99; i++) S.vk['w' + i] = 1; }, () => { S.vk.w99 = 1; }],
      pixel: [() => { S.log['2020-1-1'] = { g: 30 }; S.log['2020-1-2'] = { g: 19 }; }, () => { S.log['2020-1-3'] = { g: 1 }; }],
      jelly: [() => { S.stars = 499; }, () => { S.stars = 500; }],
      nova:  [() => { ['a', 'b', 'c', 'd'].forEach(k => { S.rw.sky[k] = 1; }); S.rw.sky.all = 1; }, () => { S.rw.sky.e = 1; }],
      peaco: [() => { S.rw.sets.a = 1; S.rw.sets.b = 1; }, () => { S.rw.sets.c = 1; }],
      hammy: [() => { for (let i = 0; i < 39; i++) S.rw.own['t:x' + i] = 1; for (let i = 0; i < 5; i++) S.rw.own['h:y' + i] = 1; }, () => { S.rw.own['t:x39'] = 1; }]
    };
    for (const [id, [almost, reach]] of Object.entries(cases)) {
      reset(); day += 100; hour = 10;
      almost(); saveProg();
      if (S.rw.own['h:' + id]) bad.push(id + ' 還沒達到就解鎖');
      reach(); saveProg();
      if (!S.rw.own['h:' + id]) bad.push(id + ' 達到條件卻沒解鎖：' + achProgress(id));
      const others = IDS.filter(k => k !== id && S.rw.own['h:' + k] && !(id === 'luna' && k === 'jiao'));
      if (others.length) bad.push(id + ' 的條件順便解鎖了 ' + others);
    }
    out.push([`H4 ${Object.keys(cases).length} 個成就各自在剛好達到時解鎖，不會提早、不會連帶解鎖別隻`, bad]);
    if (Object.keys(cases).length !== IDS.length) bad.push('有隱藏版沒有成就測試');

    window.Date = RealDate; reset(); S.done = {}; saveProg();
    return out;
  });
  props.forEach(([n, bad]) => result(n, bad));

  // ---------- 端到端 ----------
  // E1 新增學習者時看不到隱藏版；選擇夥伴畫面有上鎖的黑影，點了不會選
  {
    const bad = [];
    await p.evaluate(() => { openEdit(); });
    if (await p.$('.pk.locked')) bad.push('新增學習者畫面出現了隱藏版');
    await p.evaluate(() => { U.view = 'home'; render(); });
    await p.evaluate(() => { U.ppick = null; U.view = 'partner'; render(); });
    const n = await p.evaluate(() => document.querySelectorAll('.pk.locked').length);
    const nH = await p.evaluate(() => Object.keys(HIDDEN).length);
    if (n !== nH) bad.push(`選擇夥伴畫面應該有 ${nH} 個上鎖的隱藏版，實際 ` + n);
    await p.click('.pk.locked[data-p=ember]');
    if ((await p.evaluate(() => U.ppick)) === 'ember') bad.push('點上鎖的隱藏版還是選到了');
    await p.evaluate(() => ACT['p-pick']({ dataset: { p: 'ember' } }));
    if ((await p.evaluate(() => U.ppick)) === 'ember') bad.push('繞過按鈕也選到了');
    if (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad.push('選擇夥伴畫面超出寬度');
    result('E1 新增學習者看不到隱藏版；選擇夥伴畫面顯示所有上鎖黑影，不能選', bad);
  }

  // E2 神秘蛋在首頁孵化 → 彈出隱藏版 → 設成學習夥伴 → 首頁與答題都換成牠
  {
    const bad = [];
    await p.evaluate(() => { U.view = 'home'; render(); });
    if (!(await p.textContent('.rwcard')).includes('神秘蛋')) bad.push('首頁沒有神秘蛋');
    await p.evaluate(() => { S.rw.egg.d = EGG_DAYS; render(); });
    await p.click('[data-act=rw-hatch]');
    const k = await p.evaluate(() => U.rwq[0] && U.rwq[0].slice(2));
    if (!k || !(await p.$('.rwpop'))) bad.push('孵化後沒有彈出隱藏版');
    else {
      if (!(await p.textContent('.rwpop')).includes('隱藏版小怪獸出現了')) bad.push('彈出視窗標題不對');
      await p.screenshot({ path: path.join(OUT, 'hidden-hatch.png') });
      await p.click('.rwpop [data-act=rw-wear]');
      const st = await p.evaluate(() => ({ partner: cur.partner, pid: partnerId(), sheet: U.sheet, saved: JSON.parse(localStorage.getItem('elp-profiles')).list[0].partner, egg: S.rw.egg.d }));
      if (st.partner !== k || st.pid !== k || st.saved !== k) bad.push('沒有設成夥伴或沒有存檔 ' + JSON.stringify(st));
      if (st.sheet) bad.push('視窗沒有關');
      if (st.egg !== 0) bad.push('孵化後蛋沒有重新開始');
      const hero = await p.textContent('.hero .bubble');
      if (!hero.startsWith(await p.evaluate(k => MON[k].name, k))) bad.push('首頁夥伴沒有換成隱藏版：' + hero);
      // 答題時的反應
      await p.evaluate(() => { U.gsrc = 'new'; startGame('meaning'); });
      const i = await p.evaluate(() => U.g.opts.indexOf(U.g.qs[0]));
      await p.click(`[data-act=gpick][data-i="${i}"]`);
      const said = await p.evaluate(() => U.react && U.react.t);
      const ok = await p.evaluate(([k, t]) => BUDDY_LINES[k].right.includes(t), [k, said]);
      if (!ok) bad.push('答對時說的不是隱藏版的台詞：' + said);
      await p.screenshot({ path: path.join(OUT, 'hidden-partner-game.png') });
      await p.evaluate(() => { leaveActivity(); U.view = 'home'; render(); });
    }
    result('E2 神秘蛋孵出隱藏版 → 設成夥伴 → 首頁問候與答題反應都換成牠', bad);
  }

  // E3 收藏冊「隱藏版」：收集到的彩色可設成夥伴，沒收集的黑影＋條件＋進度；商店不顯示這一類
  {
    const bad = [];
    await p.click('[data-act=shop-open]');
    await p.click('[data-act=shop-tab][data-t=shop]');
    if (await p.$('[data-act=shop-cat][data-c=h]')) bad.push('商店分頁出現了隱藏版分類');
    await p.click('[data-act=shop-tab][data-t=book]'); await p.click('[data-act=shop-cat][data-c=h]');
    const info = await p.evaluate(() => ({ cards: document.querySelectorAll('.shopit').length, unknown: [...document.querySelectorAll('.shopit b')].filter(b => b.textContent === '？？？').length, prog: /\d+ \/ \d+/.test(document.querySelector('#main').textContent) }));
    const nH2 = await p.evaluate(() => Object.keys(HIDDEN).filter(k => !HIDDEN[k].regular).length);   // 一般夥伴不在隱藏版
    if (info.cards !== nH2 || info.unknown !== nH2 - 1) bad.push(`收藏冊應有 ${nH2} 張、${nH2 - 1} 張未收集，實際 ` + JSON.stringify(info));
    if (!info.prog) bad.push('沒收集的沒有顯示進度');
    if (!(await p.$('.shopit.own'))) bad.push('收集到的沒有顯示');
    await p.screenshot({ path: path.join(OUT, 'hidden-book.png') });
    // 換回原本的夥伴，再從收藏冊設回來
    await p.evaluate(() => { cur.partner = 'bobo'; render(); });
    await p.click('.shopit.own [data-act=rw-wear]');
    if ((await p.evaluate(() => MON[cur.partner].hidden)) !== true) bad.push('從收藏冊設成夥伴沒有作用');
    for (const sk of ['night', 'minimaldark']) {
      await p.evaluate(sk => { cur.skin = sk; applySkin(); render(); }, sk);
      if (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bad.push(sk + ' 收藏冊超出寬度');
    }
    await p.screenshot({ path: path.join(OUT, 'hidden-book-night.png') });
    await p.evaluate(() => { cur.skin = 'sticker'; applySkin(); U.view = 'home'; render(); });
    result('E3 收藏冊隱藏版：未收集顯示黑影、條件與進度；收集到的可以設成夥伴；商店不賣', bad);
  }

  // E4 舊資料：沒有蛋與成就欄位的進度、夥伴設成沒收集的隱藏版
  {
    const bad = [];
    await p.evaluate(() => {
      const g = JSON.parse(localStorage.getItem('elp-prog-' + cur.id)); delete g.rw.egg; delete g.rw.night; delete g.rw.hi90; delete g.rw.speedBest; g.rw.own = {}; localStorage.setItem('elp-prog-' + cur.id, JSON.stringify(g));
    });
    await p.reload(); await p.waitForFunction(() => U.view === 'home');
    const s = await p.evaluate(() => ({ egg: RW().egg, pid: partnerId(), card: (document.querySelector('.rwcard') || {}).textContent || '' }));
    if (!s.egg || s.egg.d !== 0) bad.push('舊進度沒有補上神秘蛋 ' + JSON.stringify(s.egg));
    if (s.pid !== 'bobo') bad.push('沒收集到的隱藏版夥伴沒有退回啵啵：' + s.pid);
    if (!s.card.includes('神秘蛋')) bad.push('首頁沒有神秘蛋');
    result('E4 舊版進度（沒有蛋與成就欄位）正常；夥伴是沒收集的隱藏版時退回預設', bad);
  }

  // E6 偵偵的條件：文章閱讀測驗全部答對才記一篇；錯一題不記；同一篇再全對不重複算
  {
    const bad = [];
    const runArt = async (id, allRight) => {
      await p.evaluate(id => { leaveActivity(); U.view = 'articles'; render(); ACT['open-art']({ dataset: { a: id } }); U.astep = 1; render(); }, id);
      const qs = await p.evaluate(() => U.art.q.map(q => q[2]));
      for (let i = 0; i < qs.length; i++) {
        const o = (allRight || i > 0) ? qs[i] : (qs[i] + 1) % (await p.evaluate(i => U.art.q[i][1].length, i));
        await p.click(`[data-act=a-ans][data-q="${i}"][data-o="${o}"]`);
      }
      await p.evaluate(() => ACT['a-done']());
    };
    const [a1, a2] = await p.evaluate(() => { S.rw.qperf = {}; return [ARTICLES[0].id, ARTICLES[1].id]; });
    await runArt(a1, false);
    if (await p.evaluate(id => !!S.rw.qperf[id], a1)) bad.push('錯一題也算全對');
    await runArt(a1, true); await runArt(a1, true); await runArt(a2, true);
    const n = await p.evaluate(() => Object.keys(S.rw.qperf).length);
    if (n !== 2) bad.push('全對篇數應該是 2，實際 ' + n);
    if (await p.evaluate(() => achProgress('zhen')[0]) !== 2) bad.push('偵偵進度沒有跟著算');
    const card = await p.evaluate(() => { S.rw.own['h:zhen'] = 1; U.view = 'shop'; U.shopTab = 'book'; U.shopCat = 'h'; render(); return [...document.querySelectorAll('.shopit')].map(x => x.textContent).find(t => t.includes('偵偵')) || ''; });
    if (!card.includes('設計師：小布丁')) bad.push('收藏冊沒有寫設計師');
    result('E6 偵偵：閱讀測驗全對才算一篇（錯一題不算、同一篇不重複），收藏冊寫「設計師：小布丁」', bad);
  }
  // E7 米米（一般夥伴，設計師小布丁）：選夥伴畫面直接看得到樣子和進度；玩拼字遊戲才算、剛好 20 次解鎖；不在收藏冊隱藏版、神秘蛋不會孵
  {
    const bad = [];
    await p.evaluate(() => { delete S.rw.own['h:mimi']; S.rw.spg = 0; U.rwq = []; U.sheet = null; saveProg(); U.ppick = null; U.view = 'partner'; render(); });
    const card = await p.evaluate(() => { const c = document.querySelector('.pk.locked[data-p=mimi]'); return c ? { sil: !!c.querySelector('.sil'), txt: c.textContent } : null; });
    if (!card) bad.push('選夥伴畫面看不到米米');
    else { if (card.sil) bad.push('米米顯示成黑影'); if (!card.txt.includes('米米') || !card.txt.includes('0 / 20')) bad.push('沒有名字或進度：' + card.txt); }
    await p.click('.pk.locked[data-p=mimi]');
    if ((await p.evaluate(() => U.ppick)) === 'mimi') bad.push('還沒解鎖就選到了');
    // 不是拼字的遊戲不算；拼字遊戲 19 次還沒有，20 次解鎖並跳出「新夥伴加入了」
    await p.evaluate(() => { for (let i = 0; i < 5; i++) { startGame('meaning', ['apple']); finishGame(); } leaveActivity(); });
    if ((await p.evaluate(() => S.rw.spg)) !== 0) bad.push('不是拼字的遊戲也算進去了');
    await p.evaluate(() => { for (let i = 0; i < 19; i++) { startGame(['spell', 'tiles', 'type'][i % 3], ['cat']); finishGame(); } leaveActivity(); U.rwq = U.rwq.filter(x => x === 'h:mimi'); });
    if (await p.evaluate(() => !!S.rw.own['h:mimi'])) bad.push('19 次就解鎖了');
    await p.evaluate(() => { startGame('tiles', ['cat']); finishGame(); leaveActivity(); });
    if (!(await p.evaluate(() => !!S.rw.own['h:mimi']))) bad.push('20 次拼字遊戲沒有解鎖');
    const pop = await p.evaluate(() => { U.rwq = ['h:mimi']; U.sheet = 'reward'; U.view = 'home'; render(); return document.querySelector('#sheet').textContent; });
    if (!pop.includes('新夥伴加入了') || !pop.includes('設計師：小布丁')) bad.push('解鎖視窗不對：' + pop.slice(0, 120));
    await p.evaluate(() => { U.sheet = null; U.rwq = []; U.ppick = null; U.view = 'partner'; render(); });
    if (!(await p.$('.pk[data-p=mimi]:not(.locked)'))) bad.push('解鎖後選夥伴畫面還是上鎖');
    // 收藏冊隱藏版沒有米米；神秘蛋孵完所有隱藏版也不會孵到米米
    const inBook = await p.evaluate(() => { U.view = 'shop'; U.shopTab = 'book'; U.shopCat = 'h'; render(); return document.querySelector('#main').textContent.includes('米米'); });
    if (inBook) bad.push('收藏冊的隱藏版出現了米米');
    const hatched = await p.evaluate(() => { const got = []; delete S.rw.own['h:mimi']; for (let i = 0; i < 30; i++) { S.rw.egg = { d: 5, last: '', n: 0 }; const k = hatchEgg(); if (k) got.push(k); } return got; });
    if (hatched.includes('mimi')) bad.push('神秘蛋孵出了米米');
    // 米米的顏色照設計師指定（米白身體、淺粉紅內耳、全黑大眼睛），不被畫風換掉
    const svg = await p.evaluate(() => monster('mimi', 'normal', 80).toLowerCase());
    for (const c of ['#fbf0dc', '#ffd3dd', '#2f2a33']) if (!svg.includes(c)) bad.push('顏色被換掉了：' + c);
    result('E7 米米：選夥伴畫面看得到樣子與進度、拼字遊戲 20 次剛好解鎖（其他遊戲不算）、新夥伴視窗寫設計師、不在隱藏版、蛋不孵、顏色照設計', bad);
  }

  result('E5 全程沒有頁面錯誤', errs);
  await b.close(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
