// iPad／iPhone（Safari）錄音比對：收得到聲音
// 用假的 Safari 語音辨識模擬 iPad 的毛病（真的麥克風在無頭瀏覽器無法測）：
//   - 不是手指點的當下重開麥克風會被拒絕（not-allowed）：這裡用「上一次開始之後有沒有再點過畫面」來模擬
//   - 一次聽到底（continuous）時，每次結果都把前面的內容重傳一遍
//   - 聲音剛播完馬上開麥克風收不到音
// 用法：node tests/ipad.js
const { chromium, devices } = require('playwright');
const { start, blockExternal } = require('./server');

let fail = 0;
const result = (name, bad) => { bad = bad || []; if (bad.length) fail++; console.log((bad.length ? 'FAIL ' : 'PASS ') + name + (bad.length ? '\n   ' + bad.slice(0, 10).join('\n   ') : '')); };

// window.__say = [[延遲毫秒, 文字], ...]：開始錄音後，第幾毫秒「說」出哪一段（一段一個結果）
// window.__endAfter：辨識自己在第幾毫秒結束（Safari 有時候會提早結束）；null＝不會自己結束
// window.__firstErr：第一次 start 就回報的錯誤（例如沒有權限）
const FAKE = () => {
  window.__recs = []; window.__say = []; window.__endAfter = null; window.__firstErr = null; window.__taps = 0;
  document.addEventListener('pointerdown', () => { window.__taps++; }, true);
  window.SpeechRecognition = undefined;
  window.webkitSpeechRecognition = class {
    constructor() { this.st = 'new'; this.timers = []; window.__recs.push(this); }
    start() {
      if (window.__recs.some(r => r !== this && r.st === 'on')) throw new Error('InvalidStateError');
      const prev = window.__recs[window.__recs.indexOf(this) - 1];
      this.st = 'on'; this.at = Date.now(); this.taps = window.__taps; this.gesture = !prev || prev.taps !== window.__taps;
      this.startedAfterTts = Date.now() - (window.__ttsMark || 0);
      const err = (e) => { this.timers.push(setTimeout(() => { if (this.st !== 'on') return; this.onerror && this.onerror({ error: e }); this.st = 'off'; this.onend && this.onend(); }, 10)); };
      // Safari：同一次點擊之後自己重開 → 不准
      if (!this.gesture) { this.rejected = true; return err('not-allowed'); }
      if (window.__firstErr && window.__recs.indexOf(this) === 0) return err(window.__firstErr);
      const said = [];
      window.__say.forEach(([ms, text]) => this.timers.push(setTimeout(() => {
        if (this.st !== 'on') return;
        said.push(text);
        // continuous：把到目前為止的每一段都重傳一遍
        const results = said.map(t => { const r = [{ transcript: t }]; r.isFinal = true; return r; });
        this.onresult && this.onresult({ resultIndex: 0, results });
      }, ms)));
      if (window.__endAfter != null) this.timers.push(setTimeout(() => { if (this.st !== 'on') return; this.st = 'off'; this.onend && this.onend(); }, window.__endAfter));
    }
    stop() { if (this.st !== 'on') return; this.st = 'stopping'; setTimeout(() => { this.st = 'off'; this.onend && this.onend(); }, 20); }
    abort() { this.timers.forEach(clearTimeout); this.st = 'aborted'; setTimeout(() => { this.onend && this.onend(); }, 30); }
  };
};

(async () => {
  const srv = await start(), b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPad (gen 7)'] });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(FAKE);
  await blockExternal(p);
  await p.goto(srv.url); await p.waitForSelector('#pname');
  await p.fill('#pname', 'iPad 測試'); await p.click('[data-act=e-save]');
  await p.waitForFunction(() => U.view === 'home');
  if (!(await p.evaluate(() => IS_IOS))) result('iPad 要被認出來', ['IS_IOS 是 false']);

  // 目標句：Hello! How are you?
  const run = async (setup, opt) => {
    opt = opt || {};
    await p.evaluate(([setup, quiet, max]) => {
      cur.mode = 'full'; S.mode = 'full'; U.dict = false; leaveActivity(); startTopic(TOPICS[0].id); U.step = 3; render();
      window.__recs = []; window.__say = []; window.__endAfter = null; window.__firstErr = null; Object.assign(window, setup); REC_IOS_QUIET = quiet || 300; REC_MAX = max || 20000;
    }, [setup, opt.quiet, opt.max]);
    await p.waitForSelector('[data-act=mic]');
    if (opt.ttsJustEnded) await p.evaluate(() => { ttsEnd = Date.now(); window.__ttsMark = ttsEnd; });
    await p.click('[data-act=mic]');
    if (opt.stopAfter) { await p.waitForFunction(() => document.querySelector('#live') && document.querySelector('#live').textContent !== '請開始說…'); await p.click('[data-act=mic]'); }
    await p.waitForFunction(() => !U.rec, null, { timeout: 8000 }).catch(() => {});
    return p.evaluate(() => ({ rec: U.rec, heard: U.shadow && U.shadow.heard, n: window.__recs.length, cont: window.__recs[0] && window.__recs[0].continuous,
      gap: window.__recs[0] && window.__recs[0].startedAfterTts, denied: micDenied, err: micErr, rejected: window.__recs.some(r => r.rejected),
      txt: document.querySelector('#main').textContent }));
  };

  { const bad = [];
    const r = await run({ __say: [[100, 'hello'], [700, 'how are you']] });
    if (!r.cont) bad.push('iPad 應該一次聽到底（continuous）');
    if (r.n !== 1) bad.push('中間停頓時不應該重開麥克風（iPad 會被拒絕）：開了 ' + r.n + ' 次');
    if (r.heard !== 'hello how are you') bad.push('每次結果重傳時內容重複或不見：' + JSON.stringify(r.heard));
    if (r.rec) bad.push('說完後停頓沒有自動收尾');
    if (!/完美|很棒/.test(r.txt)) bad.push('沒有算出好分數');
    result('I1 念到一半停頓：同一次錄音聽到底、內容不重複，停頓夠久自動收尾', bad); }

  { const bad = [];
    const r = await run({ __say: [[50, 'hello how are you']] }, { ttsJustEnded: true });
    if (!(r.gap >= 600)) bad.push('聲音剛播完就馬上開麥克風（iPad 會收不到音）：只隔了 ' + r.gap + ' 毫秒');
    if (r.heard !== 'hello how are you') bad.push('等一下再開之後沒有收到聲音：' + JSON.stringify(r));
    const r2 = await run({ __say: [[50, 'hello how are you']] });
    if (r2.heard !== 'hello how are you') bad.push('沒有播放聲音時錄音失敗');
    result('I2 剛播完示範聲音：等一下才開麥克風；沒播放時馬上開', bad); }

  { const bad = [];
    const r = await run({ __say: [[50, 'hello']], __endAfter: 200 });
    if (r.denied) bad.push('Safari 提早結束、重開被拒絕，卻告訴孩子麥克風壞掉');
    if (r.heard !== 'hello') bad.push('已經聽到的字不見了：' + JSON.stringify(r));
    if (r.rec) bad.push('卡在錄音中');
    result('I3 Safari 自己提早結束、重開又被拒絕：用已經聽到的算分，不說麥克風壞掉', bad); }

  { const bad = [];
    const r = await run({ __say: [], __firstErr: 'not-allowed' });
    if (!r.denied) bad.push('第一次就沒有權限時應該說明');
    if (!/Safari/.test(r.txt) || !/啟用聽寫/.test(r.txt)) bad.push('說明沒有教 iPad 怎麼打開（Safari 麥克風、啟用聽寫）');
    result('I4 iPad 沒有麥克風權限：顯示 iPad 的設定步驟', bad); }

  { const bad = [];
    const r = await run({ __say: [] }, { max: 900 });
    if (r.rec) bad.push('一直沒開口時停不下來');
    if (r.denied) bad.push('只是沒開口卻說麥克風壞掉');
    result('I5 一直沒開口：等到最長時間才收工，不誤判', bad); }

  { const bad = [];
    const r = await run({ __say: [[50, 'hello'], [3000, 'how are you']] }, { stopAfter: true, quiet: 5000 });
    if (r.heard !== 'hello' || r.rec) bad.push('按「我說完了」沒有馬上收工：' + JSON.stringify(r));
    result('I6 按「我說完了」：馬上收工', bad); }

  { const bad = [];
    const p2 = await ctx.newPage();
    await p2.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; });   // iPad 上的 Chrome
    await blockExternal(p2);
    await p2.goto(srv.url);
    await p2.waitForFunction(() => typeof U !== 'undefined' && (U.view === 'home' || U.view === 'profiles'));
    await p2.evaluate(() => { if (!cur) enterProfile(P.list[0].id); cur.mode = 'full'; S.mode = 'full'; U.dict = false; startTopic(TOPICS[0].id); U.step = 3; render(); });
    const txt = await p2.textContent('#main');
    if (!/Safari/.test(txt)) bad.push('不能錄音的瀏覽器沒有提示改用 Safari');
    await p2.close();
    result('I7 iPad 上的 Chrome（不能錄音）：提示改用 Safari 或鍵盤麥克風', bad); }

  result('沒有網頁錯誤', errs);
  await b.close(); srv.close();
  process.exit(fail ? 1 : 0);
})();
