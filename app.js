'use strict';
// ===== 画面の状態 =====
const ui = {tab: 'input', calMonth: ymOf(todayStr()), calSel: todayStr(), repMode: 'month', repKind: 'out', repMonth: ymOf(todayStr()),
  repYear: parse(todayStr()).y, cardMonth: ymOf(todayStr()), catKind: 'out'};
const drafts = {main: null, edit: null};
const stack = [];
const PALETTE = ['#E08A5B', '#6BB58F', '#D9A441', '#7BA7D9', '#C987B4', '#8F8FCF', '#5BB8B0', '#C9765E', '#A3B35B', '#B59A7B', '#8896A8', '#D1A0A0'];

function newDraft(date) {
  return {type: 'out', date: date || todayStr(), amt: '', memo: '', cat: '', m: db.settings.lastMethod, acct: '', from: '', to: ''};
}
drafts.main = newDraft();

// ===== 小さな部品 =====
function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2200); }
function ask(text, yes, noButton) {
  return new Promise(done => {
    $('askText').textContent = text; $('askYes').textContent = yes || 'OK';
    $('askNo').hidden = noButton === false; $('ask').hidden = false;
    const close = v => { $('ask').hidden = true; done(v); };
    $('askYes').onclick = () => close(true); $('askNo').onclick = () => close(false);
    (noButton === false ? $('askYes') : $('askNo')).focus();
  });
}
const tell = t => ask(t, 'OK', false);
function commit() {
  const made = runFixed();
  if (!save()) tell('保存できませんでした。プライベートブラウズを解除し、バックアップを保存してください。');
  render();
  return made;
}
const opt = (v, label, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(label)}</option>`;
const sign = e => e.type === 'in' ? 'in' : e.type === 'out' ? 'out' : '';
function methodOptions(sel) {
  return (db.cards.length ? '<optgroup label="カード">' + db.cards.map(c => opt('card:' + c.id, c.name, sel)).join('') + '</optgroup>' : '') +
    (db.accounts.length ? '<optgroup label="口座">' + db.accounts.map(a => opt('acct:' + a.id, a.name, sel)).join('') + '</optgroup>' : '');
}
const parseM = v => { const a = String(v).split(':'); const k = a[0] === 'card' ? 'card' : a[0] === 'acct' ? 'acct' : ''; if (!k) return null; const id = a.slice(1).join(':'); return (k === 'card' ? cardById(id) : accById(id)) ? {k: k, id: id} : null; };
const mval = m => m.k + ':' + m.id;
const catsOf = t => db.cats.filter(c => c.type === t);
const catLabel = id => { const c = catById(id); return c ? c.emoji + ' ' + c.name : '未分類'; };
function sync(root, dr) { root.querySelectorAll('[data-f]').forEach(el => { dr[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value; }); }
function fields(root) { const o = {}; sync(root, o); return o; }

// ===== 入力フォーム(入力タブと編集で共通) =====
function fixDraft(dr) {
  const cs = catsOf(dr.type === 'in' ? 'in' : 'out');
  if (dr.type !== 'move' && !cs.some(c => c.id === dr.cat)) dr.cat = cs.length ? cs[0].id : '';
  if (!parseM(dr.m)) { const f = db.accounts[0] || db.cards[0]; dr.m = f ? (db.accounts[0] ? 'acct:' : 'card:') + f.id : ''; }
  if (!accById(dr.acct)) dr.acct = db.accounts[0] ? db.accounts[0].id : '';
  if (!accById(dr.from)) dr.from = db.accounts[0] ? db.accounts[0].id : '';
  if (!accById(dr.to) || dr.to === dr.from) { const o = db.accounts.find(a => a.id !== dr.from); dr.to = o ? o.id : ''; }
}
function entryForm(key) {
  const dr = drafts[key]; fixDraft(dr);
  const t = dr.type, label = {out: '支出', in: '収入', move: '移動'};
  let h = `<div data-draft="${key}"><div class="seg">` + ['out', 'in', 'move'].map(x => `<button class="${t === x ? 'on' : ''}" data-act="type" data-v="${x}">${label[x]}</button>`).join('') + '</div>';
  h += `<label>日付</label><div class="dnav"><button data-act="dshift" data-v="-1" aria-label="前の日">‹</button><input type="date" data-f="date" value="${esc(dr.date)}"><button data-act="dshift" data-v="1" aria-label="次の日">›</button></div>`;
  h += `<label>金額(円)</label><input class="amt" data-f="amt" inputmode="numeric" placeholder="0" value="${esc(dr.amt)}">`;
  if (t === 'out') h += `<label>支払い手段</label><select data-f="m">${methodOptions(dr.m)}</select>`;
  if (t === 'in') h += `<label>入れる口座</label><select data-f="acct">${db.accounts.map(a => opt(a.id, a.name, dr.acct)).join('')}</select>`;
  if (t === 'move') {
    h += `<label>移動元の口座</label><select data-f="from">${db.accounts.map(a => opt(a.id, a.name, dr.from)).join('')}</select>`;
    h += `<label>移動先の口座</label><select data-f="to">${db.accounts.map(a => opt(a.id, a.name, dr.to)).join('')}</select>`;
  }
  h += `<label>メモ</label><input data-f="memo" maxlength="100" placeholder="未入力" value="${esc(dr.memo)}">`;
  if (t !== 'move') {
    h += '<label>カテゴリ</label><div class="cats">' + catsOf(t).map(c => `<button class="${dr.cat === c.id ? 'on' : ''}" data-act="cat" data-v="${esc(c.id)}"><span class="e">${esc(c.emoji)}</span>${esc(c.name)}</button>`).join('') + '</div>';
  }
  if (dr.id) {
    h += '<div class="actions">';
    if (dr.est) h += '<button class="primary" data-act="entry-save" data-confirm="1">金額を確定して保存</button><button data-act="entry-save">要確認のまま保存</button>';
    else h += '<button class="primary" data-act="entry-save">保存</button>';
    h += '<button class="danger" data-act="entry-del">削除</button></div>';
  } else h += `<div class="actions"><button class="primary block" data-act="entry-save">${label[t]}を記録する</button></div>`;
  return h + '</div>';
}
function saveEntry(dr, confirmed) {
  const amt = num(dr.amt);
  if (!(amt > 0) || amt > MAX_AMT) { toast('金額を入れてください'); return false; }
  if (!isDate(dr.date)) { toast('日付を確認してください'); return false; }
  const e = {id: dr.id || uid(), type: dr.type, date: dr.date, amount: amt, memo: dr.memo.trim().slice(0, 100)};
  if (dr.type === 'out') { const m = parseM(dr.m); if (!m) { toast('支払い手段を登録してください'); return false; } e.m = m; e.cat = dr.cat; db.settings.lastMethod = mval(m); }
  else if (dr.type === 'in') { if (!accById(dr.acct)) { toast('口座を登録してください'); return false; } e.acct = dr.acct; e.cat = dr.cat; }
  else {
    if (db.accounts.length < 2) { toast('移動には口座が2つ必要です'); return false; }
    if (!accById(dr.from) || !accById(dr.to) || dr.from === dr.to) { toast('移動元と移動先を別の口座にしてください'); return false; }
    e.from = dr.from; e.to = dr.to;
  }
  if (dr.fixed) e.fixed = dr.fixed;
  if (dr.est && !confirmed) e.est = true;
  const i = db.entries.findIndex(x => x.id === e.id);
  if (i >= 0) db.entries[i] = e; else db.entries.push(e);
  return true;
}
function entryToDraft(e) {
  return {id: e.id, type: e.type, date: e.date, amt: String(e.amount), memo: e.memo || '', cat: e.cat || '', m: e.m ? mval(e.m) : '', acct: e.acct || '', from: e.from || '', to: e.to || '', fixed: e.fixed || '', est: !!e.est};
}

// ===== 記録の1行 =====
function entryRow(e, attr) {
  const ico = e.type === 'move' ? '🔁' : (catById(e.cat) ? catById(e.cat).emoji : '❔');
  const title = e.type === 'move' ? '移動' : (catById(e.cat) ? catById(e.cat).name : '未分類');
  const via = e.type === 'out' ? methodName(e.m) : e.type === 'in' ? methodName({k: 'acct', id: e.acct}) : methodName({k: 'acct', id: e.from}) + ' → ' + methodName({k: 'acct', id: e.to});
  return `<div class="item" ${attr || ''}><div class="ico">${esc(ico)}</div><div class="mid"><div>${esc(title)}${e.memo ? ' <span class="sub">' + esc(e.memo) + '</span>' : ''}${e.fixed ? '<span class="badge">固定</span>' : ''}${e.est ? '<span class="badge w">要確認</span>' : ''}</div><div class="sub">${esc(via)}</div></div><div class="num ${sign(e)}">${e.type === 'out' ? '-' : e.type === 'in' ? '+' : ''}${yen(e.amount)}</div></div>`;
}

// ===== 各タブ =====
function viewInput() {
  if (!db.accounts.length) {
    return `<h1>はじめに</h1><div class="card"><p>まず、いま持っているお金の入れ物を「口座」として登録します。現金の財布、銀行口座、電子マネーなどを、あとから増やせます。</p>
      <div data-form="quick"><label>口座の名前<input data-f="name" maxlength="20" value="財布"></label><label>いまの残高(円)<input data-f="start" inputmode="numeric" value="0"></label>
      <div class="actions"><button class="primary block" data-act="quick-account">口座を作る</button></div></div></div>
      <p class="sub">口座のあとに、メニューからクレジットカード(締め日・引き落とし日)を登録します。</p>`;
  }
  return '<h1>入力</h1>' + entryForm('main') + (db.cards.length ? '' : '<p class="sub" style="margin-top:14px">クレジットカードは、メニューの「カードの管理」から登録できます。</p>');
}

function monthTotals(ym) {
  let inc = 0, out = 0; const days = {};
  db.entries.forEach(e => {
    if (e.type === 'move' || ymOf(e.date) !== ym) return;
    const d = days[e.date] || (days[e.date] = {in: 0, out: 0});
    if (e.type === 'in') { inc += e.amount; d.in += e.amount; } else { out += e.amount; d.out += e.amount; }
  });
  return {inc: inc, out: out, days: days};
}
function viewCal() {
  const ym = ui.calMonth, t = monthTotals(ym), dues = {};
  cardDues().forEach(x => { (dues[x.due] || (dues[x.due] = [])).push(x); });
  // これから来る固定の支払い(記録は支払い日に自動で入る)
  const plans = {}, a0 = ym.split('-').map(Number), mStart = ymd(a0[0], a0[1], 1), mEnd = ymd(a0[0], a0[1], dim(a0[0], a0[1]));
  const tdy = todayStr();
  db.fixed.forEach(f => fixedDates(f, addDays(mStart, -8) > tdy ? addDays(mStart, -8) : tdy, addDays(mEnd, 8)).forEach(d => { (plans[d] || (plans[d] = [])).push(f); }));
  const a = ym.split('-').map(Number), first = ymd(a[0], a[1], 1), lead = dow(first), n = dim(a[0], a[1]);
  let cells = WD.map((w, i) => `<div class="h ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('');
  const start = addDays(first, -lead), total = Math.ceil((lead + n) / 7) * 7;
  for (let i = 0; i < total; i++) {
    const d = addDays(start, i), inM = ymOf(d) === ym, s = t.days[d], w = dow(d);
    const hol = holidays(parse(d).y)[d];
    cells += `<button class="d ${inM ? '' : 'off'} ${d === ui.calSel ? 'sel' : ''} ${w === 0 || hol ? 'sun' : w === 6 ? 'sat' : ''}" data-act="day" data-v="${d}"><span class="n">${parse(d).d}</span>` +
      (s && s.in ? `<span class="a in">${s.in.toLocaleString('ja-JP')}</span>` : '') + (s && s.out ? `<span class="a out">${s.out.toLocaleString('ja-JP')}</span>` : '') +
      (dues[d] ? '<span class="due">💳</span>' : '') + (plans[d] ? '<span class="due">🔁</span>' : '') + '</button>';
  }
  const sel = ui.calSel, rows = db.entries.filter(e => e.date === sel).sort((x, y) => x.id < y.id ? -1 : 1);
  const dayDues = dues[sel] || [], dayPlans = plans[sel] || [];
  const dayTotal = rows.reduce((s, e) => s + (e.type === 'in' ? e.amount : e.type === 'out' ? -e.amount : 0), 0);
  return `<div class="nav"><button data-act="calm" data-v="-1">‹</button><span class="t">${monthLabel(ym)}</span><button data-act="calm" data-v="1">›</button></div>
    <div class="cal">${cells}</div>
    <div class="sum"><div class="sub">収入<b class="in">${yen(t.inc)}</b></div><div class="sub">支出<b class="out">${yen(t.out)}</b></div><div class="sub">合計<b>${yen(t.inc - t.out)}</b></div></div>
    <div class="card"><div class="row"><b>${dateLabel(sel)}${holidays(parse(sel).y)[sel] ? '<span class="badge">' + esc(holidays(parse(sel).y)[sel]) + '</span>' : ''}</b><span class="num ${dayTotal < 0 ? 'out' : dayTotal > 0 ? 'in' : ''}">${yen(dayTotal)}</span></div>
    <div class="list">${rows.map(e => entryRow(e, `data-act="edit" data-v="${e.id}"`)).join('')}
    ${dayDues.map(x => { const c = cardById(x.card); return `<div class="item"><div class="ico">💳</div><div class="mid"><div>${esc(c.name)} 引き落とし</div><div class="sub">${esc(methodName({k: 'acct', id: c.acct}))}から</div></div><div class="num">${yen(x.amount)}</div></div>`; }).join('')}
    ${dayPlans.map(f => `<div class="item" data-act="fixed-edit" data-v="${f.id}"><div class="ico">${esc(catById(f.cat) ? catById(f.cat).emoji : '🔁')}</div><div class="mid"><div>${esc(f.name)}<span class="badge">固定の予定</span>${f.variable ? '<span class="badge w">変動あり</span>' : ''}</div><div class="sub">${esc(methodName(f.m))}</div></div><div class="num">${yen(f.amount)}</div></div>`).join('')}
    ${rows.length || dayDues.length || dayPlans.length ? '' : '<div class="empty">この日の記録はありません</div>'}</div>
    <button class="block" data-act="add-day">この日に記録する</button></div>`;
}

function donut(items) {
  const R = 54, C = 2 * Math.PI * R, tot = items.reduce((s, x) => s + x.v, 0); let off = 0;
  return '<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="カテゴリ別の内訳"><g transform="rotate(-90 70 70)">' + items.map(x => {
    const len = x.v / tot * C, s = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${x.color}" stroke-width="26" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
    off += len; return s;
  }).join('') + '</g></svg>';
}
function breakdown(es, kind) {
  const g = {}; es.forEach(e => { if (e.type === kind) g[e.cat || ''] = (g[e.cat || ''] || 0) + e.amount; });
  const tot = Object.keys(g).reduce((s, k) => s + g[k], 0);
  const items = Object.keys(g).map(k => ({id: k, v: g[k], color: PALETTE[Math.max(0, db.cats.findIndex(c => c.id === k)) % PALETTE.length]})).sort((a, b) => b.v - a.v);
  if (!items.length) return '<div class="empty">記録がありません</div>';
  return donut(items) + '<div class="list">' + items.map(x => `<div class="item"><div class="ico">${esc(catById(x.id) ? catById(x.id).emoji : '❔')}</div><div class="mid"><div><span class="dot" style="background:${x.color}"></span>${esc(catById(x.id) ? catById(x.id).name : '未分類')}</div></div><div class="num">${yen(x.v)} <span class="sub">${(x.v / tot * 100).toFixed(1)}%</span></div></div>`).join('') + '</div>';
}
function viewReport() {
  const month = ui.repMode === 'month', ym = ui.repMonth, yr = ui.repYear;
  const es = db.entries.filter(e => e.type !== 'move' && (month ? ymOf(e.date) === ym : parse(e.date).y === yr));
  const inc = es.filter(e => e.type === 'in').reduce((s, e) => s + e.amount, 0), out = es.filter(e => e.type === 'out').reduce((s, e) => s + e.amount, 0);
  let h = `<div class="seg seg2"><button class="${month ? 'on' : ''}" data-act="repmode" data-v="month">月間レポート</button><button class="${month ? '' : 'on'}" data-act="repmode" data-v="year">年間レポート</button></div>
    <div class="nav"><button data-act="repnav" data-v="-1">‹</button><span class="t">${month ? monthLabel(ym) : yr + '年'}</span><button data-act="repnav" data-v="1">›</button></div>
    <div class="sum"><div class="sub">支出<b class="out">${yen(out)}</b></div><div class="sub">収入<b class="in">${yen(inc)}</b></div><div class="sub">収支<b>${yen(inc - out)}</b></div></div>`;
  if (!month) {
    const mo = []; for (let m = 1; m <= 12; m++) mo.push({i: 0, o: 0});
    es.forEach(e => { const m = parse(e.date).m - 1; if (e.type === 'in') mo[m].i += e.amount; else mo[m].o += e.amount; });
    const mx = Math.max(1, ...mo.map(x => Math.max(x.i, x.o)));
    h += '<div class="card"><svg viewBox="0 0 360 150" width="100%" role="img" aria-label="月ごとの収入と支出">' + mo.map((x, i) => {
      const bx = 8 + i * 29.5, ho = x.o / mx * 100, hi = x.i / mx * 100;
      return `<rect x="${bx}" y="${110 - ho}" width="11" height="${ho}" fill="var(--out)" rx="2"/><rect x="${bx + 12}" y="${110 - hi}" width="11" height="${hi}" fill="var(--in)" rx="2"/><text x="${bx + 11}" y="130" font-size="10" text-anchor="middle" fill="var(--sub)">${i + 1}</text>`;
    }).join('') + '</svg><div class="sub">左が支出、右が収入(単位: 月)</div></div>';
  }
  h += `<div class="seg seg2"><button class="${ui.repKind === 'out' ? 'on' : ''}" data-act="repkind" data-v="out">支出</button><button class="${ui.repKind === 'in' ? 'on' : ''}" data-act="repkind" data-v="in">収入</button></div>`;
  return h + '<div class="card">' + breakdown(es, ui.repKind) + '</div>';
}

const cycleText = f => (f.every === 1 ? '毎月' : f.every === 12 ? '年1回・' : f.every + 'か月ごと・') + (f.day === 0 ? '月末' : f.day + '日');
const cardText = c => '締め ' + (c.close === 0 ? '月末' : c.close + '日') + ' / ' + (['当月', '翌月', '翌々月', '3か月後'][c.payMonth]) + (c.payDay === 0 ? '月末' : c.payDay + '日') + '払い';
function viewCard() {
  const ym = ui.cardMonth, today = todayStr(), bal = balances(today);
  const use = {}; db.entries.forEach(e => { if (e.type === 'out' && ymOf(e.date) === ym) { const k = mval(e.m); use[k] = (use[k] || 0) + e.amount; } });
  const methods = db.cards.map(c => ({k: 'card:' + c.id, n: c.name, ico: '💳'})).concat(db.accounts.map(a => ({k: 'acct:' + a.id, n: a.name, ico: '👛'})));
  let h = `<h1>カード</h1><div class="nav"><button data-act="cardm" data-v="-1">‹</button><span class="t">${monthLabel(ym)}の利用額</span><button data-act="cardm" data-v="1">›</button></div><div class="card list">` +
    (methods.map(x => `<div class="item"><div class="ico">${x.ico}</div><div class="mid">${esc(x.n)}</div><div class="num">${yen(use[x.k] || 0)}</div></div>`).join('') || '<div class="empty">カードや口座を登録してください</div>') + '</div>';
  // 引き落とし予定: カードに加えて、口座払いの固定の支払いと、今後の日付で入れた口座払いの記録
  const from = ym + '-01', lastM = addMonths(ymOf(today), 5), rows = [];
  cardDues().forEach(x => { if (x.due >= from && ymOf(x.due) <= lastM) { const c = cardById(x.card); rows.push({date: x.due, ico: '💳', name: c.name, sub: methodName({k: 'acct', id: c.acct}) + 'から', amount: x.amount, done: x.due <= today, plan: false}); } });
  db.fixed.forEach(f => { if (f.m.k === 'acct') fixedDates(f, today, clampDay(lastM, 0)).forEach(d => { if (d >= from) rows.push({date: d, ico: '🏦', name: f.name, sub: methodName(f.m) + 'から' + (f.variable ? '(目安)' : ''), amount: f.amount, done: false, plan: true}); }); });
  db.entries.forEach(e => {
    if (e.type !== 'out' || e.m.k !== 'acct' || e.date < from || ymOf(e.date) > lastM) return;
    if (e.fixed && e.date <= today) rows.push({date: e.date, ico: '🏦', name: e.memo || '固定の支払い', sub: methodName(e.m) + 'から' + (e.est ? '(要確認)' : ''), amount: e.amount, done: true, plan: false});
    else if (e.date > today && !e.fixed) rows.push({date: e.date, ico: '🏦', name: (catById(e.cat) ? catById(e.cat).name : '支払い') + (e.memo ? ' ' + e.memo : ''), sub: methodName(e.m) + 'から', amount: e.amount, done: false, plan: true});
  });
  rows.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0);
  h += '<h2>引き落とし予定</h2>';
  if (!rows.length) h += '<div class="card empty">予定はありません</div>';
  else {
    const g = {}; rows.forEach(x => { (g[ymOf(x.date)] || (g[ymOf(x.date)] = [])).push(x); });
    Object.keys(g).sort().forEach(m => {
      h += `<div class="card"><div class="row"><b>${monthLabel(m)}</b><span class="num">${yen(g[m].reduce((s, x) => s + x.amount, 0))}</span></div><div class="list">` + g[m].map(x =>
        `<div class="item"><div class="ico">${x.ico}</div><div class="mid"><div>${shortDate(x.date)}(${WD[dow(x.date)]}) ${esc(x.name)}${x.done ? '<span class="badge">済</span>' : ''}</div><div class="sub">${esc(x.sub)}</div></div><div class="num">${yen(x.amount)}</div></div>`).join('') + '</div></div>';
    });
  }
  const totalBal = db.accounts.reduce((s, a) => s + bal[a.id], 0);
  h += '<h2>口座の残高</h2><div class="card list">' + (db.accounts.map(a => `<div class="item"><div class="ico">👛</div><div class="mid">${esc(a.name)}</div><div class="num ${bal[a.id] < 0 ? 'out' : ''}">${yen(bal[a.id])}</div></div>`).join('') || '<div class="empty">口座がありません</div>') + '</div>';
  if (db.accounts.length > 1) h += `<div class="row" style="padding:0 4px"><span class="sub">合計</span><b class="num">${yen(totalBal)}</b></div>`;
  if (db.accounts.some(a => bal[a.id] < 0)) h += '<p class="warn">残高がマイナスの口座があります。入力した金額や口座間の移動を確認してください。</p>';
  h += '<h2>固定の支払い</h2><div class="card list">' + (db.fixed.map(f => `<div class="item" data-act="fixed-edit" data-v="${f.id}"><div class="ico">${esc(catById(f.cat) ? catById(f.cat).emoji : '🔁')}</div><div class="mid"><div>${esc(f.name)}${f.variable ? '<span class="badge w">変動あり</span>' : ''}</div><div class="sub">${cycleText(f)} / ${esc(methodName(f.m))}</div></div><div class="num">${yen(f.amount)}</div></div>`).join('') || '<div class="empty">登録がありません</div>') + '</div><button class="block" data-act="fixed-edit" data-v="">固定の支払いを追加</button>';
  return h;
}

function viewMenu() {
  const s = db.settings;
  return `<h1>メニュー</h1><div class="card list">
    <div class="item" data-act="page" data-v="accounts"><div class="ico">👛</div><div class="mid">口座の管理</div><span class="sub">${db.accounts.length}件 ›</span></div>
    <div class="item" data-act="page" data-v="cards"><div class="ico">💳</div><div class="mid">カードの管理</div><span class="sub">${db.cards.length}件 ›</span></div>
    <div class="item" data-act="page" data-v="cats"><div class="ico">🏷️</div><div class="mid">カテゴリの管理</div><span class="sub">›</span></div>
    <div class="item" data-act="page" data-v="fixeds"><div class="ico">🔁</div><div class="mid">固定の支払い</div><span class="sub">${db.fixed.length}件 ›</span></div></div>
    <h2>表示</h2><div class="card"><label style="margin-top:0">テーマ<select data-chg="theme">${opt('auto', '端末に合わせる', s.theme)}${opt('light', 'ライト', s.theme)}${opt('dark', 'ダーク', s.theme)}</select></label>
    <label><span><input type="checkbox" data-chg="newyear" ${s.newyear ? 'checked' : ''}> 年末年始(12/31〜1/3)も引き落とし日の休日にする</span></label>
    <p class="sub">引き落とし日が土日・祝日・休日のときは、翌営業日にずらして表示します。</p></div>
    <h2>バックアップ・引き継ぎ</h2><div class="card"><div class="sub">最後のバックアップ: ${esc(s.lastBackup || 'まだありません')}</div>
    <div class="actions"><button class="primary" data-act="backup">バックアップを保存</button><button data-act="restore">バックアップから復元</button></div>
    <p class="sub">データはこの端末のブラウザ内にだけ保存され、外には送られません。機種変更の前や、入力したあとは、バックアップを保存してください。</p></div>`;
}

// ===== 管理画面(シート) =====
function openSheet(v) { stack.push(v); $('sheet').hidden = false; document.body.classList.add('lock'); renderSheet(); }
function renderSheet() {
  if (!stack.length) return;
  const v = stack[stack.length - 1];
  $('sheet').innerHTML = `<div class="sh-head"><button class="link" data-act="sback">${stack.length > 1 ? '‹ 戻る' : '&nbsp;'}</button><b>${esc(v.title)}</b><button class="link" data-act="sclose">閉じる</button></div><div class="sh-body">${v.html()}</div>`;
}
function popSheet() { stack.pop(); if (!stack.length) closeSheet(); else renderSheet(); }
function closeSheet() { stack.length = 0; $('sheet').hidden = true; document.body.classList.remove('lock'); render(); }

const listRow = (ico, name, sub, right, act, v) => `<div class="item" data-act="${act}" data-v="${esc(v)}"><div class="ico">${esc(ico)}</div><div class="mid"><div>${esc(name)}</div><div class="sub">${esc(sub)}</div></div><div class="num">${right}</div></div>`;
const days = (sel, endLabel) => (endLabel ? opt(0, '月末', sel) : '') + Array.from({length: 31}, (_, i) => opt(i + 1, (i + 1) + '日', sel)).join('');

const pages = {
  accounts: () => ({title: '口座の管理', html: () => { const bal = balances(todayStr());
    return '<div class="card list">' + (db.accounts.map(a => listRow('👛', a.name, '開始時点 ' + yen(a.start), yen(bal[a.id]), 'acct-edit', a.id)).join('') || '<div class="empty">口座がありません</div>') + '</div><button class="block primary" data-act="acct-edit" data-v="">口座を追加</button>'; }}),
  cards: () => ({title: 'カードの管理', html: () => '<div class="card list">' + (db.cards.map(c => listRow('💳', c.name, cardText(c) + ' / ' + methodName({k: 'acct', id: c.acct}), '', 'card-edit', c.id)).join('') || '<div class="empty">カードがありません</div>') + '</div><button class="block primary" data-act="card-edit" data-v="">カードを追加</button>'}),
  cats: () => ({title: 'カテゴリの管理', html: () => `<div class="seg seg2"><button class="${ui.catKind === 'out' ? 'on' : ''}" data-act="catkind" data-v="out">支出</button><button class="${ui.catKind === 'in' ? 'on' : ''}" data-act="catkind" data-v="in">収入</button></div><div class="card list">` + (catsOf(ui.catKind).map((c, i, l) => `<div class="item"><div class="ico">${esc(c.emoji)}</div><div class="mid" data-act="cat-edit" data-v="${esc(c.id)}"><div>${esc(c.name)}</div></div><button class="small" data-act="cat-move" data-v="${esc(c.id)}" data-d="-1" aria-label="上へ" ${i === 0 ? 'disabled' : ''}>▲</button><button class="small" style="margin-left:6px" data-act="cat-move" data-v="${esc(c.id)}" data-d="1" aria-label="下へ" ${i === l.length - 1 ? 'disabled' : ''}>▼</button></div>`).join('') || '<div class="empty">カテゴリがありません</div>') + '</div><button class="block primary" data-act="cat-edit" data-v="">カテゴリを追加</button>'}),
  fixeds: () => ({title: '固定の支払い', html: () => '<div class="card list">' + (db.fixed.map(f => listRow(catById(f.cat) ? catById(f.cat).emoji : '🔁', f.name + (f.variable ? '(変動あり)' : ''), cycleText(f) + ' / ' + methodName(f.m), yen(f.amount), 'fixed-edit', f.id)).join('') || '<div class="empty">登録がありません</div>') + '</div><button class="block primary" data-act="fixed-edit" data-v="">固定の支払いを追加</button>'})
};
function acctForm(id) {
  const a = id ? accById(id) : null;
  return {title: a ? '口座を編集' : '口座を追加', html: () => `<div data-form="acct" data-id="${esc(id || '')}"><label>名前<input data-f="name" maxlength="20" value="${esc(a ? a.name : '')}"></label>
    <label>いまの残高(円)<input data-f="start" inputmode="numeric" value="${a ? a.start : 0}"></label>
    <p class="sub">記録を始める時点の残高です。収入・支出・移動の記録で、残高が増減します。</p>
    <div class="actions"><button class="primary" data-act="acct-save">保存</button>${a ? '<button class="danger" data-act="acct-del">削除</button>' : ''}</div></div>`};
}
function cardForm(id) {
  const c = id ? cardById(id) : null, v = c || {name: '', close: 15, payMonth: 1, payDay: 10, acct: db.accounts[0] ? db.accounts[0].id : ''};
  return {title: c ? 'カードを編集' : 'カードを追加', html: () => `<div data-form="card" data-id="${esc(id || '')}"><label>名前<input data-f="name" maxlength="20" value="${esc(v.name)}"></label>
    <label>締め日<select data-f="close">${days(v.close, true)}</select></label>
    <label>引き落とし月<select data-f="payMonth">${opt(1, '翌月', v.payMonth)}${opt(2, '翌々月', v.payMonth)}${opt(0, '当月', v.payMonth)}</select></label>
    <label>引き落とし日<select data-f="payDay">${days(v.payDay, true)}</select></label>
    <label>引き落とし元の口座<select data-f="acct">${db.accounts.map(a => opt(a.id, a.name, v.acct)).join('')}</select></label>
    <p class="sub">締め日までの利用は、その月の締めに入ります。引き落とし日が休日のときは、翌営業日にずらします。</p>
    <div class="actions"><button class="primary" data-act="card-save">保存</button>${c ? '<button class="danger" data-act="card-del">削除</button>' : ''}</div></div>`};
}
const EMOJIS = ['🍽️', '☕', '🍞', '🧴', '💊', '⭐', '🎮', '🥂', '🚃', '🚗', '📶', '📱', '🏠', '💡', '🚿', '📚', '👕', '💄', '🎁', '✈️', '🐶', '👶', '💴', '💼', '📈', '💰', '🏥', '🔧', '📦', '🎬'];
function catForm(id) {
  const c = id ? catById(id) : null, v = c || {name: '', emoji: '📦', type: ui.catKind};
  return {title: c ? 'カテゴリを編集' : 'カテゴリを追加', html: () => `<div data-form="cat" data-id="${esc(id || '')}" data-type="${v.type}"><label>名前<input data-f="name" maxlength="12" value="${esc(v.name)}"></label>
    <label>絵文字<input data-f="emoji" maxlength="8" value="${esc(v.emoji)}"></label><div class="emojis">${EMOJIS.map(e => `<button data-act="pick-emoji" data-v="${e}">${e}</button>`).join('')}</div>
    <div class="actions"><button class="primary" data-act="cat-save">保存</button>${c ? '<button class="danger" data-act="cat-del">削除</button>' : ''}</div></div>`};
}
function fixedForm(id) {
  const f = id ? db.fixed.find(x => x.id === id) : null, m0 = db.accounts[0] ? 'acct:' + db.accounts[0].id : '';
  const v = f || {name: '', amount: '', cat: (catsOf('out')[0] || {}).id, day: 25, every: 1, m: null, start: todayStr(), end: '', variable: false};
  return {title: f ? '固定の支払いを編集' : '固定の支払いを追加', html: () => `<div data-form="fixed" data-id="${esc(id || '')}"><label>名前<input data-f="name" maxlength="20" placeholder="例: 家賃" value="${esc(v.name)}"></label>
    <label>金額(円)<input data-f="amount" inputmode="numeric" value="${esc(v.amount)}"></label>
    <label>カテゴリ<select data-f="cat">${catsOf('out').map(c => opt(c.id, c.emoji + ' ' + c.name, v.cat)).join('')}</select></label>
    <label>支払い先<select data-f="m">${methodOptions(v.m ? mval(v.m) : m0)}</select></label>
    <label>周期<select data-f="every">${[1, 2, 3, 4, 6, 12].map(n => opt(n, n === 1 ? '毎月' : n === 12 ? '年1回' : n + 'か月ごと', v.every)).join('')}</select></label>
    <label>支払い日<select data-f="day">${days(v.day, true)}</select></label>
    <label>開始日<input type="date" data-f="start" value="${esc(v.start)}"></label>
    <label>終了日(ない場合は空のまま)<input type="date" data-f="end" value="${esc(v.end)}"></label>
    <label><span><input type="checkbox" data-f="variable" ${v.variable ? 'checked' : ''}> 毎月金額が変わる(目安の金額で記録し、「要確認」の印を付ける)</span></label>
    <div class="actions"><button class="primary" data-act="fixed-save">保存</button>${f ? '<button class="danger" data-act="fixed-del">削除</button>' : ''}</div></div>`};
}

// ===== 描画 =====
function applyTheme() {
  const t = db.settings.theme; if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
}
function render() {
  applyTheme();
  const views = {input: viewInput, cal: viewCal, report: viewReport, card: viewCard, menu: viewMenu};
  $('view').innerHTML = (broken ? '<p class="warn">保存データを読み込めません。メニューのバックアップから復元してください。</p>' : '') + views[ui.tab]();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === ui.tab));
  if (stack.length) renderSheet();
}

// ===== 操作 =====
const dataOf = b => b.dataset.v;
const dr = b => { const root = b.closest('[data-draft]'); return {root: root, d: drafts[root.dataset.draft], key: root.dataset.draft}; };
function redraw(key) { if (key === 'main') render(); else renderSheet(); }
const acts = {
  tab: b => { ui.tab = dataOf(b); render(); window.scrollTo(0, 0); },
  type: b => { const x = dr(b); sync(x.root, x.d); x.d.type = dataOf(b); x.d.cat = ''; redraw(x.key); },
  cat: b => { const x = dr(b); sync(x.root, x.d); x.d.cat = dataOf(b); redraw(x.key); },
  dshift: b => { const x = dr(b); sync(x.root, x.d); if (isDate(x.d.date)) x.d.date = addDays(x.d.date, Number(dataOf(b))); redraw(x.key); },
  'entry-save': async b => {
    const x = dr(b); sync(x.root, x.d);
    if (!saveEntry(x.d, !!b.dataset.confirm)) return;
    if (x.key === 'main') { const keep = {type: x.d.type, date: x.d.date, m: x.d.m, cat: x.d.cat, acct: x.d.acct, from: x.d.from, to: x.d.to}; drafts.main = Object.assign(newDraft(), keep); commit(); toast('記録しました'); }
    else { commit(); closeSheet(); toast('保存しました'); }
  },
  'entry-del': async b => { const x = dr(b); if (!await ask('この記録を削除しますか？', '削除する')) return; db.entries = db.entries.filter(e => e.id !== x.d.id); commit(); closeSheet(); },
  'quick-account': b => {
    const f = fields(b.closest('[data-form]')), name = f.name.trim(), start = num(f.start);
    if (!name || isNaN(start)) { toast('名前と残高を入れてください'); return; }
    db.accounts.push({id: uid(), name: name.slice(0, 20), start: start}); commit(); toast('口座を作りました');
  },
  day: b => { ui.calSel = dataOf(b); if (ymOf(ui.calSel) !== ui.calMonth) ui.calMonth = ymOf(ui.calSel); render(); },
  calm: b => { ui.calMonth = addMonths(ui.calMonth, Number(dataOf(b))); ui.calSel = ui.calMonth === ymOf(todayStr()) ? todayStr() : ui.calMonth + '-01'; render(); },
  'add-day': () => { drafts.main = newDraft(ui.calSel); ui.tab = 'input'; render(); },
  edit: b => { drafts.edit = entryToDraft(db.entries.find(e => e.id === dataOf(b))); openSheet({title: '記録を編集', html: () => entryForm('edit')}); },
  repmode: b => { ui.repMode = dataOf(b); render(); },
  repkind: b => { ui.repKind = dataOf(b); render(); },
  repnav: b => { const n = Number(dataOf(b)); if (ui.repMode === 'month') ui.repMonth = addMonths(ui.repMonth, n); else ui.repYear += n; render(); },
  cardm: b => { ui.cardMonth = addMonths(ui.cardMonth, Number(dataOf(b))); render(); },
  page: b => openSheet(pages[dataOf(b)]()),
  sback: () => popSheet(), sclose: () => closeSheet(),
  catkind: b => { ui.catKind = dataOf(b); renderSheet(); },
  'pick-emoji': b => { const f = b.closest('[data-form]').querySelector('[data-f=emoji]'); f.value = dataOf(b); },
  'acct-edit': b => openSheet(acctForm(dataOf(b))),
  'card-edit': b => { if (!db.accounts.length) { tell('先に口座を登録してください(引き落とし元になります)'); return; } openSheet(cardForm(dataOf(b))); },
  'cat-move': b => {
    if (b.disabled) return;
    const id = dataOf(b), d = Number(b.dataset.d), c = catById(id); if (!c) return;
    const same = db.cats.filter(x => x.type === c.type), i = same.findIndex(x => x.id === id), o = same[i + d]; if (!o) return;
    const a = db.cats.indexOf(c), z = db.cats.indexOf(o);
    db.cats[a] = o; db.cats[z] = c;
    commit(); renderSheet();
  },
  'cat-edit': b => openSheet(catForm(dataOf(b))),
  'fixed-edit': b => { if (!db.accounts.length) { tell('先に口座を登録してください'); return; } openSheet(fixedForm(dataOf(b))); },
  'acct-save': b => {
    const root = b.closest('[data-form]'), f = fields(root), name = f.name.trim(), start = num(f.start);
    if (!name || isNaN(start) || Math.abs(start) > 1e10) { toast('名前と残高を確認してください'); return; }
    const a = accById(root.dataset.id); if (a) { a.name = name.slice(0, 20); a.start = start; } else db.accounts.push({id: uid(), name: name.slice(0, 20), start: start});
    commit(); popSheet();
  },
  'acct-del': async b => {
    const id = b.closest('[data-form]').dataset.id;
    if (db.entries.some(e => e.acct === id || e.from === id || e.to === id || (e.m && e.m.k === 'acct' && e.m.id === id)) || db.cards.some(c => c.acct === id) || db.fixed.some(f => f.m.k === 'acct' && f.m.id === id)) { tell('記録・カード・固定の支払いで使われているため、削除できません。'); return; }
    if (!await ask('この口座を削除しますか？', '削除する')) return; db.accounts = db.accounts.filter(a => a.id !== id); commit(); popSheet();
  },
  'card-save': b => {
    const root = b.closest('[data-form]'), f = fields(root), name = f.name.trim();
    if (!name || !accById(f.acct)) { toast('名前と引き落とし元を確認してください'); return; }
    const v = {name: name.slice(0, 20), close: Number(f.close), payMonth: Number(f.payMonth), payDay: Number(f.payDay), acct: f.acct}, c = cardById(root.dataset.id);
    if (c) Object.assign(c, v); else db.cards.push(Object.assign({id: uid()}, v));
    commit(); popSheet();
  },
  'card-del': async b => {
    const id = b.closest('[data-form]').dataset.id;
    if (db.entries.some(e => e.m && e.m.k === 'card' && e.m.id === id) || db.fixed.some(f => f.m.k === 'card' && f.m.id === id)) { tell('記録や固定の支払いで使われているため、削除できません。'); return; }
    if (!await ask('このカードを削除しますか？', '削除する')) return; db.cards = db.cards.filter(c => c.id !== id); commit(); popSheet();
  },
  'cat-save': b => {
    const root = b.closest('[data-form]'), f = fields(root), name = f.name.trim(), emoji = f.emoji.trim();
    if (!name || !emoji) { toast('名前と絵文字を入れてください'); return; }
    const c = catById(root.dataset.id); if (c) { c.name = name.slice(0, 12); c.emoji = emoji.slice(0, 8); } else db.cats.push({id: uid(), name: name.slice(0, 12), emoji: emoji.slice(0, 8), type: root.dataset.type});
    commit(); popSheet();
  },
  'cat-del': async b => {
    const id = b.closest('[data-form]').dataset.id;
    if (!await ask('このカテゴリを削除しますか？\n記録は「未分類」になります。', '削除する')) return;
    db.cats = db.cats.filter(c => c.id !== id); commit(); popSheet();
  },
  'fixed-save': b => {
    const root = b.closest('[data-form]'), f = fields(root), amount = num(f.amount), m = parseM(f.m), name = f.name.trim();
    if (!name || !(amount > 0) || amount > MAX_AMT) { toast('名前と金額を確認してください'); return; }
    if (!m) { toast('支払い先を選んでください'); return; }
    if (!isDate(f.start) || (f.end && (!isDate(f.end) || f.end < f.start))) { toast('開始日・終了日を確認してください'); return; }
    const v = {name: name.slice(0, 20), amount: amount, cat: f.cat, day: Number(f.day), every: Number(f.every), m: m, start: f.start, end: f.end || '', variable: !!f.variable};
    const old = db.fixed.find(x => x.id === root.dataset.id);
    if (old) { Object.assign(old, v); if (old.done < addDays(v.start, -1)) old.done = addDays(v.start, -1); }
    else db.fixed.push(Object.assign({id: uid(), done: addDays(v.start, -1)}, v));
    const made = commit(); popSheet(); if (made) toast(made + '件を記録しました');
  },
  'fixed-del': async b => {
    const id = b.closest('[data-form]').dataset.id;
    if (!await ask('この固定の支払いを削除しますか？\nすでに記録された分は残ります。', '削除する')) return;
    db.fixed = db.fixed.filter(x => x.id !== id); commit(); popSheet();
  },
  backup: () => {
    if (broken) { tell('読み込めないデータがあるため、バックアップできません。'); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(Object.assign({exportedAt: new Date().toISOString()}, db), null, 2)], {type: 'application/json'}));
    const a = Object.assign(document.createElement('a'), {href: url, download: 'card-kakeibo-backup-' + todayStr() + '.json'});
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    db.settings.lastBackup = todayStr(); save(); render();
  },
  restore: () => $('file').click()
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || !acts[b.dataset.act]) return;
  acts[b.dataset.act](b, e);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.chg === 'theme') { db.settings.theme = t.value; save(); render(); }
  else if (t.dataset.chg === 'newyear') { db.settings.newyear = t.checked; save(); render(); }
});
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const next = clean(JSON.parse(await f.text()));
    if (!await ask('今のデータを、バックアップの内容(記録' + next.entries.length + '件)に置き換えます。よろしいですか？', '置き換える')) return;
    db = next; broken = false; drafts.main = newDraft(); stack.length = 0; $('sheet').hidden = true; document.body.classList.remove('lock'); commit(); tell('復元しました');
  } catch (err) { tell('復元できませんでした: ' + err.message); }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && runFixed()) { save(); render(); } });

// ===== 起動 =====
const made0 = runFixed(); if (made0) save();
render();
if ('serviceWorker' in navigator && location.protocol !== 'file:') window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
