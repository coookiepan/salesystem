// H3：2026-12 健檢修的錯，一條一條重現（真後端程式＋真前端）
//   編輯表單保護雲端版本、在途時又改、回應遺失、全部推送遇到衝突、晚上傳的修改別台拉得到、
//   成約客戶加試被拒、試用成約、跨年週報、未來兩週規劃只列真的要去的店。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM, VirtualConsole } = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const APPS = eval('`' + html.match(/const APPS_SCRIPT_CODE=`([\s\S]*?)`;/)[1] + '`');

let failed = 0;
function assert(name, cond, extra) { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : (extra !== undefined ? ' — ' + extra : ''))); if (!cond) failed++; }
const wait = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));

// 把內嵌的 Apps Script 跑起來，clients 分頁用陣列代替
function backend(rows) {
  const sheets = { clients: [['data']].concat(rows.map(r => [JSON.stringify(r)])) };
  const mk = n => {
    const g = sheets[n] || (sheets[n] = [['data']]);
    return {
      getLastRow: () => g.length, deleteRow: r => g.splice(r - 1, 1),
      getRange: (r, c, n2 = 1) => ({
        getValues: () => Array.from({ length: n2 }, (_, i) => [(g[r - 1 + i] || [''])[0]]),
        getValue: () => (g[r - 1] || [''])[0],
        setValue(v) { while (g.length < r) g.push(['']); g[r - 1] = [v]; return this; }, setNumberFormat() { return this; }
      })
    };
  };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: mk, getName: () => 't' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) }, console
  };
  vm.createContext(ctx); vm.runInContext(APPS, ctx);
  return {
    call: b => JSON.parse(ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(b) } })),
    row: id => sheets.clients.slice(1).map(r => JSON.parse(r[0])).find(c => c.id === id)
  };
}
const respond = o => ({ json: async () => o, text: async () => JSON.stringify(o) });
// now：假的今天（YYYY-MM-DD），不給就用真的時間
async function boot(clients, fetchFn, opt) {
  const { now, outbox } = opt || {};
  const store = {
    migration_v: '99',
    duskin_v2: JSON.stringify({ clients: clone(clients), products: [], inventory: null, sheetUrl: fetchFn ? 'https://script.google.com/x/exec' : '', lastPullAt: 0 })
  };
  if (outbox) store.duskin_outbox = JSON.stringify(outbox);
  const w = new JSDOM(html, {
    runScripts: 'dangerously', url: 'https://x.github.io/salesystem/', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
    beforeParse(win) {
      Object.defineProperty(win, 'localStorage', { value: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }, clear() {} }, configurable: true });
      win.scrollTo = () => {}; win.fetch = fetchFn || (async () => { throw new Error('offline'); });
      if (now) {
        const D = win.Date, off = new D(now + 'T09:00:00').getTime() - D.now();
        win.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } };
      }
    }
  }).window;
  w.appConfirm = async () => true; w.appAlert = () => {};
  await wait(300);
  return w;
}
const base = extra => Object.assign({
  id: 'a', name: '測試店', status: '成約', tier: 2, handoff: 'done', custNo: '1000001', addr: '某路1號', lat: 22.9, lng: 120.2,
  geocodeSource: 'geocode_ok', geoLocationType: 'ROOFTOP', todos: [], visits: [{ date: '2026-12-01' }], trials: [],
  contractedItems: [{ product: 'DOME', qty: 1, cycle: '4W', quoted: 200, contractDate: '2026-12-01' }], note: '原本', updatedAt: Date.now() - 3600e3
}, extra);

(async () => {
  console.log('H3 — 編輯客戶表單：不掉欄位、另一台改過會問');
  let be = backend([base()]);
  const via = b => async (u, o) => respond(b.call(JSON.parse(o.body)));
  let w = await boot([base()], via(be));
  await w.syncFromSheet(true);
  be.call({ action: 'save', force: true, client: base({ note: '電腦改的', updatedAt: Date.now() + 5 }) });
  let asked = 0; w.appConfirm = async () => { asked++; return false; };
  await wait(20);
  w.eval('openCF(0)'); w.document.getElementById('cf-contact').value = '王先生'; await w.saveClient(); await wait(100);
  assert('另一台剛改過 → 跳衝突詢問', asked === 1, asked);
  assert('選保留雲端 → 電腦改的還在', be.row('a').note === '電腦改的' && w.eval('DB.clients[0].note') === '電腦改的');
  w.eval('openCF(0)'); w.document.getElementById('cf-contact').value = '王先生'; await w.saveClient(); await wait(100);
  let r = be.row('a');
  assert('沒衝突時正常存、不多問', asked === 1 && r.contact === '王先生', asked);
  assert('公司顧客編號、定位精度、座標都留著', r.custNo === '1000001' && r.geoLocationType === 'ROOFTOP' && r.lat === 22.9);
  w.eval('openCF(0)'); w.document.getElementById('cf-addr').value = '別的路2號'; await w.saveClient(); await wait(100);
  r = be.row('a');
  assert('改地址 → 座標清掉重新定位，編號不受影響', !r.lat && !r.geoLocationType && r.custNo === '1000001');
  w.close();

  console.log('H3 — 上傳途中又改同一家：後面那次不能掉');
  be = backend([base()]);
  let gate = null;
  w = await boot([base({ srvAt: base().updatedAt })], async (u, o) => { const b = JSON.parse(o.body); if (b.action === 'save' && gate) await gate; return respond(be.call(b)); });
  await w.syncFromSheet(true);
  let open; gate = new Promise(res => { open = res; });
  w.appConfirm = async () => { asked++; return false; }; asked = 0;
  const edit = n => w.eval("DB.clients[0].note='" + n + "';DB.clients[0].updatedAt=Date.now();autoSync('save',{client:DB.clients[0]})");
  const first = edit('第一次'); await wait(20); edit('第二次'); await wait(20);
  open(); gate = null; await first; await wait(100);
  assert('雲端是第二次的內容', be.row('a').note === '第二次', be.row('a').note);
  assert('不會跟自己衝突', asked === 0, asked);
  assert('佇列清空', w.eval('OUTBOX.length') === 0);
  w.close();

  console.log('H3 — 已送到但回應沒收到：重送不算衝突');
  be = backend([base()]);
  let lose = false;
  w = await boot([base()], async (u, o) => { const b = JSON.parse(o.body), res = be.call(b); if (b.action === 'save' && lose) { lose = false; throw new Error('斷線'); } return respond(res); });
  await w.syncFromSheet(true);
  asked = 0; w.appConfirm = async () => { asked++; return true; };
  lose = true;
  await w.eval("DB.clients[0].note='斷線那次';DB.clients[0].updatedAt=Date.now();autoSync('save',{client:DB.clients[0]})");
  assert('失敗先留在佇列', w.eval('OUTBOX.length') === 1);
  await wait(10); await w.flushOutbox();
  assert('重送成功、沒有跳詢問', asked === 0 && w.eval('OUTBOX.length') === 0 && be.row('a').note === '斷線那次', asked);
  w.close();

  console.log('H3 — 全部推送：雲端比較新的不能說成已推送');
  const T = Date.now() - 3600e3;
  be = backend([base({ note: '雲端較新', updatedAt: T + 5000 }), base({ id: 'b', name: '乙店', note: '乙雲端', updatedAt: T + 5000 })]);
  let online = false;   // 開 App 時沒訊號，之後才按推送
  const mine = base({ srvAt: T, updatedAt: T + 1000, note: '手機離線改的' });
  w = await boot([mine, base({ id: 'b', name: '乙店', note: '乙舊', srvAt: T, updatedAt: T })], async (u, o) => { if (!online) throw new Error('offline'); return respond(be.call(JSON.parse(o.body))); }, { outbox: [{ key: 'save:a', action: 'save', payload: { client: mine }, ts: T }] });
  const toast = []; w.showToast = m => toast.push(m);
  const q = []; w.appConfirm = async (m, o) => { q.push((o || {}).title); return (o || {}).title === '推送到雲端'; };
  online = true; await w.pushAllToSheet();
  assert('兩邊都改過的那家會問', q.filter(t => t === '同步衝突').length === 1, q.join());
  assert('選保留雲端 → 兩邊都是雲端內容', be.row('a').note === '雲端較新' && w.eval("DB.clients.find(c=>c.id==='a').note") === '雲端較新');
  assert('沒在這台改過的，直接改用雲端版本並講清楚', w.eval("DB.clients.find(c=>c.id==='b').note") === '乙雲端' && /1 筆雲端比較新/.test(toast.join()), toast.join());
  w.close();

  console.log('H3 — 沒訊號時改、晚點才上傳：別台拉得到');
  be = backend([base()]);
  let net = false;
  const phone = await boot([base()], async (u, o) => { if (!net) throw new Error('offline'); return respond(be.call(JSON.parse(o.body))); });
  net = true; await phone.syncFromSheet(true); net = false;
  await phone.eval("DB.clients[0].note='沒訊號時改的';DB.clients[0].updatedAt=Date.now()-40*60000;autoSync('save',{client:DB.clients[0]})");
  const pc = await boot([base()], via(be));
  await pc.syncFromSheet(true);                       // 電腦先拉過
  await wait(20); net = true; await phone.flushOutbox();
  await pc.syncFromSheet(true);
  assert('電腦看得到晚上傳的修改', pc.eval('DB.clients[0].note') === '沒訊號時改的', pc.eval('DB.clients[0].note'));
  assert('手機那筆視為已同步', phone.eval('DB.clients[0].srvAt===DB.clients[0].updatedAt'));
  phone.close(); pc.close();

  console.log('H3 — 成約客戶加試別的商品，結果不成也還是成約');
  const second = { n: 1, start: '2026-12-01', due: '2026-12-15', open: true, items: [{ product: 'DECSLR', qty: 1, cycle: '2W', quoted: 0 }], recovered: '', result: '' };
  for (const res of ['拒絕', '再試用', '報價中']) {
    w = await boot([base({ trials: [clone(second)], todos: [{ text: '安排報價', source: 'auto-quote', trialN: 1, done: false }] })]);
    w.eval('openCD(0)'); w.eval('openRecoverModal(1,0)'); w.finishRecover(res);
    assert(res + ' → 還是成約', w.eval('DB.clients[0].status') === '成約', w.eval('DB.clients[0].status'));
    if (res === '拒絕') assert('「安排報價」一併關掉', !w.eval("DB.clients[0].todos.some(t=>!t.done&&t.source==='auto-quote')"));
    w.close();
  }
  w = await boot([base({ contractedItems: [], status: '試用', trials: [clone(second)] })]);
  w.eval('openCD(0)'); w.eval('openRecoverModal(1,0)'); w.finishRecover('拒絕');
  assert('沒有在租的 → 照舊轉擱置', w.eval('DB.clients[0].status') === '擱置');
  assert('「試用成約」算成約', w.dealKind('試用成約') === 'new' && w.dealKind('新成約') === 'new' && w.dealKind('解約') === 'cancel' && w.dealKind('同一商品既減') === 'dec');
  w.close();

  console.log('H3 — 週報跨年');
  const trialing = base({ status: '試用', contractedItems: [], visits: [], trials: [Object.assign(clone(second), { start: '2026-12-20', due: '2027-01-03' })] });
  w = await boot([trialing, base({ id: 'b', name: '年底成約', contractedItems: [{ product: 'DOME', qty: 1, cycle: '4W', quoted: 210, contractDate: '2026-12-30' }] })], null, { now: '2027-01-02' });
  w.openReportModal();
  assert('預設起始月份＝這週週一的月份（12 月）', w.document.getElementById('rpt-start-month').value === '12');
  w.genReport();
  const cells = n => w.document.getElementById('rpt-4w').value.split('\n').map(l => l.split('\t')).find(l => l[1] === n).slice(7, 13).join();
  assert('試用中的金額落在 1 月那格', cells('測試店') === ',440,,,,', cells('測試店'));
  assert('12/30 成約落在 12 月那格', cells('年底成約') === '200,,,,,', cells('年底成約'));
  w.document.getElementById('rpt-start-month').value = '1'; w.genReport();
  assert('月份放不進去會提醒', /1 筆的月份不在這 6 格內/.test(w.document.getElementById('rpt-4w-cnt').textContent));
  w.close();

  console.log('H3 — 未來兩週規劃：只列有排日期或勾選的');
  const plain = e => base(Object.assign({ status: '待拜訪', contractedItems: [], visits: [], custNo: '' }, e));
  w = await boot([
    plain({ id: 'p1', name: '沒排的店' }), plain({ id: 'p2', name: '有排日期', nextdate: '2027-01-06' }),
    plain({ id: 'p3', name: '排在一個月後', nextdate: '2027-02-06' }), plain({ id: 'p4', name: '過期的日期', nextdate: '2026-11-06' }),
    plain({ id: 'p5', name: '任務排了', todos: [{ text: '初訪', type: 'visit', plan: '2027-01-08', dueDate: '', done: false }] }),
    plain({ id: 'p6', name: '開發中有約', status: '開發中', need: '有', nextdate: '2027-01-07' }),
    plain({ id: 'p7', name: '已報價', status: '開發中', need: '有', quoted: true, nextdate: '2027-01-07' }),
    plain({ id: 'p8', name: '擱置的', status: '擱置', shelveReason: '嫌貴', nextdate: '2027-01-07' })
  ], null, { now: '2027-01-02' });
  w.openReportModal(); w.genReport();
  const plan = () => w.document.getElementById('rpt-plan').value.split('\n').filter(Boolean).map(l => l.split('\t')[1]).sort().join();
  assert('只列兩週內有排的（待拜訪＋開發中未報價）', plan() === ['有排日期', '任務排了', '開發中有約'].sort().join(), plan());
  assert('其他店收在下面可以勾', w.document.querySelectorAll('#rpt-plan-pick details .rpt-pick').length === 3);
  w.rptPlanPick('p1', true); w.rptPlanPick('p2', false);
  assert('勾選的加進來、取消的拿掉', plan() === ['沒排的店', '任務排了', '開發中有約'].sort().join(), plan());
  assert('勾選記在客戶上，下週還在', w.eval("DB.clients.find(c=>c.id==='p1').inPlan") === true);
  w.close();

  console.log(failed ? `H3 FAILED (${failed})` : 'H3 PASSED ✅');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('THROWN', e); process.exit(1); });
