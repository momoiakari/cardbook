'use strict';
// ===== 基本の道具 =====
const KEY = 'card-kakeibo.v1';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen = n => (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('ja-JP') + '円';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => (n < 10 ? '0' : '') + n;
const ymd = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
const parse = s => { const a = s.split('-').map(Number); return {y: a[0], m: a[1], d: a[2]}; };
const utc = s => { const p = parse(s); return new Date(Date.UTC(p.y, p.m - 1, p.d)); };
const fmt = dt => dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); };
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dow = s => utc(s).getUTCDay();
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && fmt(utc(v)) === v;
const ymOf = s => s.slice(0, 7);
const addMonths = (ym, n) => { const a = ym.split('-').map(Number); const t = a[0] * 12 + (a[1] - 1) + n; return Math.floor(t / 12) + '-' + pad(t % 12 + 1); };
const clampDay = (ym, day) => { const a = ym.split('-').map(Number); const l = dim(a[0], a[1]); return ymd(a[0], a[1], day === 0 ? l : Math.min(day, l)); };
const todayStr = () => { const d = new Date(); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
const WD = ['日', '月', '火', '水', '木', '金', '土'];
const dateLabel = s => { const p = parse(s); return p.y + '年' + p.m + '月' + p.d + '日(' + WD[dow(s)] + ')'; };
const shortDate = s => { const p = parse(s); return p.m + '/' + p.d; };
const monthLabel = ym => { const a = ym.split('-').map(Number); return a[0] + '年' + a[1] + '月'; };
const toHalf = s => String(s).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/[－ー−]/g, '-');
// 数字だけを読み取る(全角・カンマ・円つきでもよい)
const num = s => { const t = toHalf(s).replace(/[,\s円]/g, ''); return /^-?\d+$/.test(t) ? parseInt(t, 10) : NaN; };
const MAX_AMT = 9999999999;

// ===== 日本の祝日 =====
const hcache = {};
function holidays(y) {
  if (hcache[y]) return hcache[y];
  const h = {}, set = (m, d, n) => { h[ymd(y, m, d)] = n; };
  const mon = (m, n) => 1 + ((8 - dow(ymd(y, m, 1))) % 7) + 7 * (n - 1);
  set(1, 1, '元日'); set(1, mon(1, 2), '成人の日'); set(2, 11, '建国記念の日');
  if (y >= 2020) set(2, 23, '天皇誕生日');
  const k = y - 1980, q = Math.floor(k / 4);
  set(3, Math.floor(20.8431 + 0.242194 * k - q), '春分の日');
  set(4, 29, '昭和の日'); set(5, 3, '憲法記念日'); set(5, 4, 'みどりの日'); set(5, 5, 'こどもの日');
  set(7, mon(7, 3), '海の日'); set(8, 11, '山の日'); set(9, mon(9, 3), '敬老の日');
  set(9, Math.floor(23.2488 + 0.242194 * k - q), '秋分の日');
  set(10, mon(10, 2), 'スポーツの日'); set(11, 3, '文化の日'); set(11, 23, '勤労感謝の日');
  // 国民の休日(祝日にはさまれた平日)
  Object.keys(h).forEach(d => {
    const n = addDays(d, 2);
    if (h[n] && !h[addDays(d, 1)] && dow(addDays(d, 1)) !== 0) h[addDays(d, 1)] = '国民の休日';
  });
  // 振替休日
  Object.keys(h).sort().forEach(d => {
    if (dow(d) === 0) { let n = addDays(d, 1); while (h[n]) n = addDays(n, 1); h[n] = '振替休日'; }
  });
  return (hcache[y] = h);
}
function isBusinessDay(s, newyear) {
  const w = dow(s);
  if (w === 0 || w === 6) return false;
  if (holidays(parse(s).y)[s]) return false;
  if (newyear) { const p = parse(s); if ((p.m === 12 && p.d === 31) || (p.m === 1 && p.d <= 3)) return false; }
  return true;
}
function nextBusinessDay(s, newyear) { while (!isBusinessDay(s, newyear)) s = addDays(s, 1); return s; }

// ===== データ =====
function defaultCats() {
  const o = [['食費','🍽️'],['日用品','🧴'],['医療費','💊'],['趣味・娯楽','⭐'],['交際費','🥂'],['交通費','🚃'],['通信費','📶'],['住居費','🏠'],['水道光熱費','💡'],['教育費','📚'],['衣服・美容','👕'],['その他','📦']];
  const i = [['給料','💴'],['賞与','🎁'],['副業','💼'],['投資','📈'],['臨時収入','💰'],['その他','📦']];
  return o.map((x, n) => ({id: 'o' + n, name: x[0], emoji: x[1], type: 'out'}))
    .concat(i.map((x, n) => ({id: 'i' + n, name: x[0], emoji: x[1], type: 'in'})));
}
const blank = () => ({app: 'card-kakeibo', version: 1, accounts: [], cards: [], cats: defaultCats(), entries: [], fixed: [],
  settings: {theme: 'auto', newyear: true, lastBackup: '', lastMethod: ''}});

function clean(d) {
  const bad = () => { throw new Error('内容が不正です'); };
  if (!d || d.app !== 'card-kakeibo' || d.version !== 1) throw new Error('このアプリのバックアップではありません');
  const arr = x => Array.isArray(x) ? x : bad();
  const id = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x) ? x : bad();
  const str = (x, n) => typeof x === 'string' && x.length <= n ? x : bad();
  const int = (x, lo, hi) => Number.isSafeInteger(x) && x >= lo && x <= hi ? x : bad();
  const dt = x => isDate(x) ? x : bad();
  const has = (l, x) => l.indexOf(x) >= 0;
  const o = {app: 'card-kakeibo', version: 1};
  o.accounts = arr(d.accounts).map(a => ({id: id(a.id), name: str(a.name, 20), start: int(a.start, -1e10, 1e10)}));
  const aids = o.accounts.map(a => a.id);
  o.cards = arr(d.cards).map(c => ({id: id(c.id), name: str(c.name, 20), close: int(c.close, 0, 31), payMonth: int(c.payMonth, 0, 3),
    payDay: int(c.payDay, 0, 31), acct: has(aids, c.acct) ? c.acct : bad()}));
  const cids = o.cards.map(c => c.id);
  o.cats = arr(d.cats).map(c => ({id: id(c.id), name: str(c.name, 12), emoji: str(c.emoji, 8), type: c.type === 'out' || c.type === 'in' ? c.type : bad()}));
  const method = m => m && ((m.k === 'card' && has(cids, m.id)) || (m.k === 'acct' && has(aids, m.id))) ? {k: m.k, id: m.id} : bad();
  o.entries = arr(d.entries).map(e => {
    const r = {id: id(e.id), type: e.type, date: dt(e.date), amount: int(e.amount, 1, MAX_AMT), memo: e.memo ? str(e.memo, 100) : ''};
    if (e.type === 'out') { r.m = method(e.m); r.cat = e.cat ? str(e.cat, 40) : ''; }
    else if (e.type === 'in') { r.acct = has(aids, e.acct) ? e.acct : bad(); r.cat = e.cat ? str(e.cat, 40) : ''; }
    else if (e.type === 'move') { if (!has(aids, e.from) || !has(aids, e.to) || e.from === e.to) bad(); r.from = e.from; r.to = e.to; }
    else bad();
    if (e.fixed) r.fixed = id(e.fixed);
    if (e.est === true) r.est = true;
    return r;
  });
  o.fixed = arr(d.fixed).map(f => ({id: id(f.id), name: str(f.name, 20), amount: int(f.amount, 1, MAX_AMT), cat: f.cat ? str(f.cat, 40) : '',
    day: int(f.day, 0, 31), every: has([1, 2, 3, 4, 6, 12], f.every) ? f.every : bad(), m: method(f.m), start: dt(f.start),
    end: f.end ? dt(f.end) : '', variable: f.variable === true, done: f.done ? dt(f.done) : addDays(dt(f.start), -1)}));
  const s = d.settings || {};
  o.settings = {theme: has(['auto', 'light', 'dark'], s.theme) ? s.theme : 'auto', newyear: s.newyear !== false,
    lastBackup: typeof s.lastBackup === 'string' ? s.lastBackup.slice(0, 10) : '', lastMethod: typeof s.lastMethod === 'string' ? s.lastMethod.slice(0, 50) : ''};
  return o;
}

let db = blank(), broken = false;
try { const saved = localStorage.getItem(KEY); if (saved) db = clean(JSON.parse(saved)); } catch (e) { broken = true; db = blank(); }

const accById = id => db.accounts.find(a => a.id === id);
const cardById = id => db.cards.find(c => c.id === id);
const catById = id => db.cats.find(c => c.id === id);
const methodName = m => { const x = m.k === 'card' ? cardById(m.id) : accById(m.id); return x ? x.name : '(削除済み)'; };

// ===== 引き落とし日 =====
function dueFor(card, date) {
  const p = parse(date);
  let ym = p.y + '-' + pad(p.m);
  const closeDay = card.close === 0 ? dim(p.y, p.m) : Math.min(card.close, dim(p.y, p.m));
  if (p.d > closeDay) ym = addMonths(ym, 1);
  const due = nextBusinessDay(clampDay(addMonths(ym, card.payMonth), card.payDay), db.settings.newyear);
  return {close: ym, due: due};
}
// カードごと・引き落とし日ごとの合計
function cardDues() {
  const g = {};
  db.entries.forEach(e => {
    if (e.type !== 'out' || e.m.k !== 'card') return;
    const c = cardById(e.m.id); if (!c) return;
    const d = dueFor(c, e.date), k = c.id + '|' + d.due;
    if (!g[k]) g[k] = {card: c.id, due: d.due, close: d.close, amount: 0, count: 0};
    g[k].amount += e.amount; g[k].count++;
  });
  return Object.keys(g).map(k => g[k]).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
}
// 今日までの口座残高(引き落とし日が過ぎたカード分も引く)
function balances(today) {
  const b = {};
  db.accounts.forEach(a => { b[a.id] = a.start; });
  const add = (id, v) => { if (b[id] !== undefined) b[id] += v; };
  db.entries.forEach(e => {
    if (e.date > today) return;
    if (e.type === 'in') add(e.acct, e.amount);
    else if (e.type === 'move') { add(e.from, -e.amount); add(e.to, e.amount); }
    else if (e.m.k === 'acct') add(e.m.id, -e.amount);
  });
  cardDues().forEach(x => { if (x.due <= today) { const c = cardById(x.card); if (c) add(c.acct, -x.amount); } });
  return b;
}

// ===== 固定の支払いを自動で記録 =====
// 固定の支払いを実際に払う日。口座払いは、休日なら翌営業日にずらす(カード払いは利用日のまま)
const fixedActualDate = (f, nominal) => f.m.k === 'acct' ? nextBusinessDay(nominal, db.settings.newyear) : nominal;
// 固定の支払いの実際の支払い日のうち、from より後で to までのもの
function fixedDates(f, from, to) {
  const sp = parse(f.start), sym = sp.y + '-' + pad(sp.m), out = [];
  for (let k = 0; k < 1200; k++) {
    const nominal = clampDay(addMonths(sym, k * f.every), f.day);
    if (nominal > to || (f.end && nominal > f.end)) break;
    if (nominal < f.start) continue;
    const date = fixedActualDate(f, nominal);
    if (date > to) break;
    if (date <= from) continue;
    out.push(date);
  }
  return out;
}
function runFixed() {
  const today = todayStr();
  let made = 0;
  db.fixed.forEach(f => {
    fixedDates(f, f.done, today).forEach(date => {
      const e = {id: uid(), type: 'out', date: date, amount: f.amount, memo: f.name, m: {k: f.m.k, id: f.m.id}, cat: f.cat, fixed: f.id};
      if (f.variable) e.est = true;
      db.entries.push(e); made++;
    });
    if (today > f.done) f.done = today;
  });
  return made;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); broken = false; return true; }
  catch (e) { return false; }
}
