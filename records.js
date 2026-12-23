'use strict';
/* records.js
 * 記録：すぐ記録、線グラフ、区間、しぼりこみ、大会の記録、練習量、計算
 */
/* ---- 記録 ---- */
const ensureValidEvent = () => {
  if (
    !eventList().includes(currentEvent) &&
    !listDocs('records').some(r => r.dist === currentEvent) &&
    !logDistances().includes(currentEvent)
  )
    currentEvent = eventList()[0];
};
/* 記録は「練習」と「大会」に分ける。kind がない古い記録は、大会名があれば大会とみなす */
const recordKind = r => r.kind || (r.meet ? 'race' : 'practice');
const KIND_NAMES = { practice: '練習', race: '大会' };
const shownKind = () => (activeTabs.rec === 'race' ? 'race' : 'practice');
const recordFilter = { gear: '', sky: '', how: '', wind: '' };
/* 日誌に入れたタイムも、「記録」から見られるようにする。
 * 助走つきの30mと、止まった所からの30mは比べられないので、混ぜずにメニューの名前ごとに分ける */
/* 1日分の読み取りは覚えておく。日誌を直すと中身が新しい物に置き換わるので、その日だけ読み直す */
const readLogs = new WeakMap();
function logTimesOf(date) {
  const day = store.sessions[date],
    known = readLogs.get(day);
  if (!day || typeof day !== 'object') return [];
  if (known) return known;
  const rows = sessionOf(date).items.flatMap((m, i) => {
    if (!m.times?.length) return [];
    const e = effectiveSets(m),
      tp = isCombo(e) && timeParts(m);
    return m.times.map((time, k) => ({
      id: `log-${date}-${i}-${k}`,
      date,
      time,
      dist: String(tp ? e.parts[tp[k]] : isCombo(e) ? '' : metresPerRep(m) || ''),
      menu: m.name,
      memo: m.name,
      how: '手動',
      at: i * 100 + k,
    }));
  });
  readLogs.set(day, rows);
  return rows;
}
const logTimes = () => Object.keys(store.sessions).flatMap(logTimesOf);
const logDistances = () => [...new Set(logTimes().map(r => r.dist))].filter(isRunEvent);
let recordMenu = ''; // '' は「記録」に入れたタイム。それ以外は日誌のメニューの名前
const logMenus = () => [...new Set(logTimes().filter(r => r.dist === currentEvent).map(r => r.menu))];
/* 今見ているひとまとまり */
const shownRecords = () =>
  shownKind() === 'practice' && recordMenu
    ? logTimes()
        .filter(r => r.dist === currentEvent && r.menu === recordMenu)
        .sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
    : currentRecords(shownKind());
onClick('recordmenu', x => {
  recordMenu = x;
  selectedRecordId = null;
  render();
});
const filteredRecords = () =>
  shownRecords().filter(
    r =>
      (!recordFilter.gear || r.gear === recordFilter.gear) &&
      (!recordFilter.sky || r.sky === recordFilter.sky) &&
      (!recordFilter.how || r.how === recordFilter.how) &&
      (!recordFilter.wind || (r.wind != null && isLegalWind(r))),
  );
/* 通過タイムから区間ごとの時間を出す */
function splitSegments(r) {
  if (!isRunEvent(r.dist) || !r.sp) return [];
  const p = Object.entries(r.sp)
    .map(([d, t]) => [+d, +t])
    .filter(([d, t]) => d < +r.dist && t > 0)
    .sort((a, b) => a[0] - b[0]);
  if (!p.length) return [];
  p.push([+r.dist, r.time]);
  let d = 0,
    t = 0;
  return p.map(([D, T_]) => {
    const o = { k: `${d}〜${D}m`, t: T_ - t, v: (D - d) / (T_ - t) };
    d = D;
    t = T_;
    return o;
  });
}
const recordDetails = r =>
  [
    r.sp &&
      Object.keys(r.sp).length &&
      '通過 ' +
        Object.entries(r.sp)
          .map(([d, t]) => d + 'm ' + (+t).toFixed(2))
          .join('・'),
    r.gear,
    r.place,
    r.sky,
  ]
    .filter(Boolean)
    .join('　');
function drawSegments(l) {
  const G = {};
  l.forEach(r => splitSegments(r).forEach(g => (G[g.k] ??= []).push({ d: r.date, t: g.t, v: g.v })));
  const K = Object.keys(G).sort((a, b) => parseFloat(a) - parseFloat(b));
  byId('segD').hidden = !K.length;
  setHtml(
    byId('segs'),
    K.length
      ? `${K.map(k => {
          const q = G[k],
            a = q[0].t,
            z = q.at(-1),
            m = Math.min(...q.map(x => x.t)),
            M = Math.max(...q.map(x => x.t)),
            P = q.map((x, i) => [
              8 + (q.length < 2 ? 0.5 : i / (q.length - 1)) * 124,
              48 - (M > m ? (M - x.t) / (M - m) : 0.5) * 36,
            ]);
          return `<div class="item row sp"><span><b>${k}</b><br><span class="s">${z.v.toFixed(2)} m/s</span></span><svg viewBox="0 0 140 56" width="120" height="48" aria-hidden="true"><path d="M${P.map(p => p.join(' ')).join('L')}" fill="none" stroke="var(--act)" stroke-width="2.5"/>${P.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="var(--act)"/>`).join('')}</svg><span style="text-align:right"><span class="t">${z.t.toFixed(2)}</span><br><span class="s">${q.length > 1 ? `最初から ${z.t - a > 0 ? '+' : ''}${(z.t - a).toFixed(2)}秒` : '1回目'}</span></span></div>`;
        }).join('')}`
      : '',
  );
}
function drawFilter() {
  const all = shownRecords(),
    values = k => [...new Set([...all.map(r => r[k]).filter(Boolean), ...(recordFilter[k] ? [recordFilter[k]] : [])])],
    used = Object.values(recordFilter).filter(Boolean),
    shown = [
      ['gear', 'スパイク', values('gear')],
      ['sky', '天気', values('sky')],
      ['how', '計測', values('how').length > 1 || recordFilter.how ? values('how') : []],
      ['wind', '風', all.some(r => r.wind != null) || recordFilter.wind ? ['+2.0以内'] : []],
    ].filter(x => x[2].length);
  byId('fltD').hidden = !shown.length;
  byId('fltD').querySelector('summary').textContent = '条件でしぼる' + (used.length ? `（${used.join('・')}）` : '');
  setHtml(
    byId('flt'),
    shown
      .map(
        ([k, t, l]) =>
          `<label>${t}${k === 'sky' ? '<button type="button" class="txt" data-act="skies">編集</button>' : ''}<select data-filter="${k}"><option value="">すべて</option>${l.map(x => `<option ${recordFilter[k] === x ? 'selected' : ''}>${escapeHtml(x)}</option>`).join('')}</select></label>`,
      )
      .join(''),
  );
}
/* 選んでいる種目の記録。kind（practice / race）を渡すと、その分だけ */
const currentRecords = kind =>
  listDocs('records')
    .filter(r => r.dist === currentEvent && (!kind || recordKind(r) === kind))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0));
const isLegalWind = r => !(r.wind > 2);
const currentGoal = () => store.settings.main?.goals?.[currentEvent];
/* 目標の期日：日付か、登録した試合。試合の日付を直すと、期日も一緒に動く */
function goalDue() {
  const by = store.settings.main?.goalBy?.[currentEvent];
  if (!by) return null;
  const meet = by.meet && store.meets[by.meet];
  if (by.meet && !meet) return null;
  return { date: meet ? meet.date : by.date, name: meet ? meet.name : '' };
}
/* 「あと42日・1週間に0.025秒」 */
function goalPaceText(best, goal) {
  const due = goalDue();
  if (!due || !isISODate(due.date)) return '';
  const days = daysLeft(due),
    where = due.name || formatDate(due.date);
  if (days < 0) return where + 'の期日を過ぎました';
  if (!best || isGoalReached(best, goal)) return `${where}まで${days}日`;
  const pace = Math.abs(best.time - goal) / (days / 7);
  return `${where}まで${days}日` + (days >= 7 ? `・1週間に${pace.toFixed(3)}${eventUnit(currentEvent)}` : '');
}
/* グラフに出す目標。日誌のメニュー（加速走など）を見ているときは、種目の目標とは別物なので出さない */
const shownGoal = () => (recordMenu && shownKind() === 'practice' ? null : currentGoal());
const isGoalReached = (best, goal) => (isHigherBetter(currentEvent) ? best.time >= goal : best.time <= goal);
/* 自己ベストを更新した記録だけを、古い順に取り出す */
function bestHistory(l) {
  const steps = [];
  l.filter(isLegalWind).forEach(r => {
    if (!steps.length || isBetter(r, steps.at(-1))) steps.push(r);
  });
  return steps;
}
function drawBestHistory(l) {
  const steps = bestHistory(l);
  byId('pbs').hidden = steps.length < 2;
  setHtml(
    byId('pbsL'),
    steps
      .map((r, i) => {
        const before = steps[i - 1],
          days = before && Math.round((parseDate(r.date) - parseDate(before.date)) / 864e5);
        return `<div class="item row sp"><span class="t">${r.time.toFixed(2)}</span><span class="s">${formatDate(r.date)}${r.meet ? '　' + escapeHtml(r.meet) : ''}<br>${before ? `${r.time > before.time ? '+' : '−'}${Math.abs(r.time - before.time).toFixed(2)}　${days ? days + '日ぶり' : '同じ日'}` : '最初の記録'}</span></div>`;
      })
      .reverse()
      .join(''),
  );
}
const bestRecord = l => l.filter(isLegalWind).reduce((m, r) => (!m || isBetter(r, m) ? r : m), null);
const eventList = () => store.settings.main?.dists || ['60', '100', '200', '400'];
const EVENT_EDIT_BUTTON =
  '<button type="button" data-act="dists" aria-label="距離や種目を追加・削除">＋ −</button>';
const customEvents = () => store.settings.main?.evs || {};
const isRunEvent = d => /^\d+(\.\d+)?$/.test(d);
const eventName = d => (isRunEvent(d) ? d + 'm' : customEvents()[d]?.n || '計測');
const eventUnit = d => (isRunEvent(d) ? '秒' : customEvents()[d]?.u || '');
const isHigherBetter = d => !isRunEvent(d) && !!customEvents()[d]?.hi;
const isBetter = (a, b) => (isHigherBetter(a.dist) ? a.time > b.time : a.time < b.time);
function setCurrentEvent(d) {
  currentEvent = d;
  selectedRecordId = null;
  try {
    localStorage.setItem(APP_KEY + '-dist', d);
  } catch (err) {
    logError('setDist', err);
  }
}
/* すぐ記録：数字だけで保存。計り方は前回と同じにする */
async function addQuickRecords(txt, date, memo) {
  const v = String(txt)
    .normalize('NFKC')
    .split(/[^0-9.]+/)
    .filter(Boolean)
    .map(Number)
    .filter(t => t > 0 && t < 1e5);
  if (!v.length) return (showToast('数字を入れてください（例 11.50）'), false);
  if (isRunEvent(currentEvent) && v.some(t => t < 1 || t >= 6000))
    return (showToast('タイムは秒で入れてください（例 11.50）'), false);
  const l = currentRecords('practice'),
    b = bestRecord(l),
    how = l.at(-1)?.how || '手動';
  recordMenu = ''; // 入れた記録が見えるようにする
  let k = true,
    q = null;
  for (const [i, t] of v.entries()) {
    const o = {
      dist: currentEvent,
      date: date || todayISO(),
      time: Math.round(t * 100) / 100,
      how,
      wind: null,
      kind: 'practice',
      memo: memo || '',
      at: Date.now() + i,
    };
    k = (await saveDoc('records', newId(), o)) && k;
    if (!q || isBetter(o, q)) q = o;
  }
  if (k)
    showToast(
      b && isBetter(q, b)
        ? `練習ベスト更新。${Math.abs(b.time - q.time).toFixed(2)}${eventUnit(currentEvent)}`
        : `${eventName(currentEvent)} ${v.map(t => t.toFixed(2)).join(' / ')} を記録しました`,
    );
  return k;
}
/* 「予選　2位」 */
const raceText = r => [r.round, r.rank && r.rank + (/^\d+$/.test(r.rank) ? '位' : '')].filter(Boolean).join('　');
const windText = r => (r.wind != null ? '風 ' + (r.wind > 0 ? '+' : '') + r.wind.toFixed(1) : '');
const recordRowHtml = (r, best) =>
  r.menu
    ? `<div class="item row"><span class="t">${r.time.toFixed(2)}</span><span class="s">${formatDate(r.date)}${r.id === best?.id ? '　<b class="best">ベスト</b>' : ''}</span><span class="nw" style="margin-left:auto"><button class="txt" data-day="${r.date}">日誌を開く</button></span></div>`
    : `<div class="item"><div class="row"><span class="t">${r.time.toFixed(2)}</span><span class="s">${formatDate(r.date)}${r.id === best?.id ? '　<b class="best">自己ベスト</b>' : ''}</span><span class="nw" style="margin-left:auto"><button class="txt" data-edit="records/${r.id}">編集</button><button class="txt" data-remove="records/${r.id}">削除</button></span></div>${
    [r.meet && `<b>${escapeHtml(r.meet)}</b>`, escapeHtml(raceText(r)), escapeHtml(r.memo)].filter(Boolean).join('　')
  }<span class="s block">${escapeHtml([windText(r), isLegalWind(r) ? '' : '追い風参考', recordDetails(r)].filter(Boolean).join('　'))}</span></div>`;
/* 試合の日を過ぎたのに、まだ結果が入っていないもの */
const meetsWithoutResult = () =>
  listDocs('meets')
    .filter(
      m =>
        m.date <= todayISO() &&
        m.date >= dayAgo(30) &&
        !listDocs('records').some(r => recordKind(r) === 'race' && r.meet === m.name && r.date >= m.date),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
const askResultHtml = () =>
  meetsWithoutResult()
    .map(m => `<button class="w100 up10" data-raceresult="${m.id}">${escapeHtml(m.name)}の結果を入れる</button>`)
    .join('');
const addRace = pre => openEditor('records', null, { kind: 'race', how: '電動', ...pre });
onClick('raceresult', id => {
  const m = store.meets[id],
    d = String(parseNumber(m.dist));
  addRace({ meet: m.name, date: m.date, ...(eventList().includes(d) && { dist: d }) });
});
ACTIONS.addrace = () => addRace();
ACTIONS.addpractice = () => openEditor('records', null, { kind: 'practice' });
/* 一覧は新しい30件ずつ。種目や表示を変えたら、30件にもどす */
let recordLimit = 30,
  recordListKey = '';
ACTIONS.morerecords = () => {
  recordLimit += 100;
  render();
};
function drawRecords() {
  const practice = shownKind() === 'practice',
    menus = practice ? logMenus() : [];
  if (!menus.includes(recordMenu)) recordMenu = '';
  // 「記録」には何もなく、日誌にだけあるときは、日誌のタイムを出す
  if (menus.length && !recordMenu && !currentRecords('practice').length) recordMenu = menus[0];
  setHtml(
    byId('recmenu'),
    menus.length
      ? [['', 'タイム'], ...menus.map(x => [x, x + '（日誌）'])]
          .map(
            ([k, t]) =>
              `<button data-recordmenu="${escapeHtml(k)}" aria-pressed="${k === recordMenu}">${escapeHtml(t)}</button>`,
          )
          .join('')
      : '',
  );
  setHtml(
    byId('dist'),
    [...new Set([...eventList(), ...(practice ? logDistances() : [])])]
      .map(
        d =>
          `<button data-event="${d}" aria-pressed="${d === currentEvent}">${escapeHtml(eventName(d))}</button>`,
      )
      .join('') + EVENT_EDIT_BUTTON,
  );
  byId('rqt').placeholder = isRunEvent(currentEvent) ? '11.50' : eventUnit(currentEvent) || '数値';
  setHtml(byId('raceask'), askResultHtml());
  const kind = shownKind(),
    all = shownRecords(),
    l = filteredRecords(),
    b = bestRecord(l),
    g = shownGoal(),
    legal = l.filter(isLegalWind),
    name = escapeHtml(eventName(currentEvent));
  drawSegments(l);
  drawFilter();
  drawBestHistory(l);
  const listKey = [currentEvent, kind, recordMenu].join('/');
  if (listKey !== recordListKey) {
    recordListKey = listKey;
    recordLimit = 30;
  }
  byId('recmore').hidden = !all.length;
  setHtml(
    byId('head'),
    b
      ? `<div class="s">${practice && recordMenu ? escapeHtml(recordMenu) + '　' + name : name + 'の' + KIND_NAMES[kind]}ベスト</div><div class="big">${b.time.toFixed(2)}</div>${
          legal.length > 1 && b.id !== legal[0].id
            ? `<p class="s m0">最初の記録から ${b.time > legal[0].time ? '+' : '−'}${Math.abs(b.time - legal[0].time).toFixed(2)}${eventUnit(currentEvent)}</p>`
            : ''
        }${g ? `<p class="m0">目標 ${g.toFixed(2)}　<b>${isGoalReached(b, g) ? '達成' : 'あと ' + Math.abs(b.time - g).toFixed(2)}</b>${goalPaceText(b, g) ? `<span class="s block">${escapeHtml(goalPaceText(b, g))}</span>` : ''}</p>` : ''}`
      : '',
  );
  setHtml(
    byId('recs'),
    l.length
      ? [...l]
          .reverse()
          .slice(0, recordLimit)
          .map(r => recordRowHtml(r, b))
          .join('') +
        (l.length > recordLimit ? `<button class="w100 up12" data-act="morerecords">前の記録を見る（あと${l.length - recordLimit}件）</button>` : '')
      : `<p class="empty up12">${
          all.length
            ? 'この条件に合う記録はありません。'
            : kind === 'race'
              ? `${name}の大会の記録はまだありません。大会名、順位、風も残せます。`
              : `${name}の練習の記録はまだありません。タイムを入れて「記録」を押すと、線グラフになります。`
        }</p>`,
  );
  drawChart(l, b, g);
}
function bestByDay(l) {
  const m = new Map();
  l.forEach(r => {
    const o = m.get(r.date);
    if (!o || isBetter(r, o)) m.set(r.date, r);
  });
  return [...m.values()];
}
function drawChart(l, b, g) {
  const s = byId('chart'),
    cw = byId('cw'),
    H = 230;
  // 記録がないうちは、グラフの場所を取らない
  cw.hidden = byId('tip').hidden = !l.length;
  if (!l.length) return (s._p = null);
  if (!cw.clientWidth) return;
  const V = cw.clientWidth,
    D = bestByDay(l),
    n = D.length,
    W = Math.max(V, n * 50),
    sl = W / Math.max(n, Math.min(6, V / 60)),
    T = D.map(r => r.time).concat(g || []),
    lo = Math.min(...T),
    hi = Math.max(...T),
    up = isHigherBetter(currentEvent),
    top = 34,
    bot = H - 28,
    q = v => (hi > lo ? (up ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo)) : 0.6),
    y = v => bot - 26 - q(v) * (bot - 26 - top);
  s.style.width = W + 'px';
  s.setAttribute('viewBox', `0 0 ${W} ${H}`);
  let o = `<line x1="0" x2="${W}" y1="${bot}" y2="${bot}" stroke="var(--chalk)" opacity=".5"/>`;
  const P = [];
  D.forEach((r, i) => P.push([sl * i + sl / 2, y(r.time)]));
  const si = D.findIndex(r => r.id === selectedRecordId);
  if (si >= 0)
    o += `<line x1="${P[si][0]}" x2="${P[si][0]}" y1="${top - 10}" y2="${bot}" stroke="var(--chalk)" opacity=".6"/>`;
  o += `<path d="M${P.map(p => p.join(' ')).join('L')}" fill="none" stroke="var(--chalk)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  D.forEach((r, i) => {
    const [x, Y] = P[i],
      pb = r.id === b?.id,
      d = parseDate(r.date);
    o += `<circle cx="${x}" cy="${Y}" r="${pb || i === si ? 8 : 5.5}" fill="${pb ? 'var(--gold)' : 'var(--chalk)'}" stroke="${pb ? 'var(--chalk)' : 'var(--track)'}" stroke-width="2"/><text x="${x}" y="${Y - 14}" text-anchor="middle" fill="var(--chalk)" stroke="var(--track)" stroke-width="4" paint-order="stroke" font-size="13" font-weight="700">${r.time.toFixed(2)}</text><text x="${x}" y="${H - 8}" text-anchor="middle" fill="var(--hs)" font-size="13">${d.getMonth() + 1}/${d.getDate()}</text>`;
  });
  if (g)
    o += `<line x1="0" x2="${W}" y1="${y(g)}" y2="${y(g)}" stroke="var(--gold)" stroke-width="2" stroke-dasharray="7 5"/>`;
  setHtml(s, o);
  s._p = P;
  s._l = D;
  const key = currentEvent + shownKind() + recordMenu + n;
  if (cw._k !== key) {
    cw._k = key;
    cw.scrollLeft = W;
  }
  const r = D.find(x => x.id === selectedRecordId),
    c = r ? l.filter(x => x.date === r.date).length : 0;
  byId('tip').textContent = r
    ? `${formatDate(r.date)}　${r.time.toFixed(2)}${eventUnit(currentEvent)}${isRunEvent(currentEvent) ? `（${r.how}）` : ''}${c > 1 ? `　この日${c}本の中で一番` : ''}${r.meet ? '　' + r.meet : ''}${r.memo ? '　' + r.memo : ''}`
    : `上にいくほど${up ? '大きい' : '速い'}記録。${g ? '点線は目標。' : ''}点を押すと、その日の内容が出ます。`;
}
const pickChartPoint = e => {
  const s = byId('chart');
  if (!s._p) return;
  const X = e.clientX - s.getBoundingClientRect().left;
  let m = 0;
  s._p.forEach((p, i) => {
    if (Math.abs(p[0] - X) < Math.abs(s._p[m][0] - X)) m = i;
  });
  if (selectedRecordId !== s._l[m].id) {
    selectedRecordId = s._l[m].id;
    const l = filteredRecords();
    drawChart(l, bestRecord(l), shownGoal());
  }
};
/* 横になぞるスクロールとぶつからないように、指を離したとき（押しただけのとき）に選ぶ */
byId('chart').addEventListener('click', pickChartPoint);
byId('chart').addEventListener('pointermove', e => e.pointerType === 'mouse' && pickChartPoint(e));
const chartResizeObserver = new ResizeObserver(() => {
  const l = filteredRecords();
  drawChart(l, bestRecord(l), shownGoal());
});
onStart(() => chartResizeObserver.observe(byId('cw')));
/* 筋トレとランニングの線グラフ。上にいくほど良い記録
 * points [{ id, date, value, label }]　attribute 点を押したときの data-名前　key 変わると右端（最新）へ動かす */
function drawTrend(box, svg, { points, best, picked, attribute, lowerIsBetter, key }) {
  const V = box.clientWidth,
    H = 230;
  if (!V) return;
  const n = points.length,
    step = Math.max(58, V / Math.max(n, 5)),
    W = Math.max(V, n * step),
    values = points.map(p => p.value),
    lo = Math.min(...values),
    hi = Math.max(...values),
    x = i => step * i + step / 2,
    y = v => (hi > lo ? 175 - ((lowerIsBetter ? hi - v : v - lo) / (hi - lo)) * 130 : 110);
  svg.style.width = W + 'px';
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  setHtml(
    svg,
    `<line x1="0" x2="${W}" y1="200" y2="200" stroke="var(--line)"/><path d="M${values.map((v, i) => x(i) + ' ' + y(v)).join('L')}" fill="none" stroke="var(--act)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${points
      .map((p, i) => {
        const day = parseDate(p.date);
        return `<circle cx="${x(i)}" cy="${y(p.value)}" r="${i === best || p.id === picked ? 8 : 5}" fill="var(--act)" stroke="var(--bg)" stroke-width="2"/><text x="${x(i)}" y="${y(p.value) - 14}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--ink)">${p.label}</text><text x="${x(i)}" y="220" text-anchor="middle" font-size="13" fill="var(--sub)">${day.getMonth() + 1}/${day.getDate()}</text><rect data-${attribute}="${p.id}" x="${x(i) - step / 2}" y="0" width="${step}" height="${H}" fill="transparent"/>`;
      })
      .join('')}`,
  );
  if (box.dataset.shown !== key) {
    box.dataset.shown = key;
    box.scrollLeft = W;
  }
}
function metresPerRep(m) {
  if (m.dm > 0) return m.dm;
  const e = effectiveSets(m);
  if (isCombo(e)) return e.parts.reduce((a, b) => a + b, 0);
  const f = t => {
    t = String(t || '')
      .normalize('NFKC')
      .replace(/間隔[^ ]*/g, ' ');
    const a = [
      ...t.matchAll(/(\d+(?:\.\d+)?)(?:\s*[〜~\-–]\s*(\d+(?:\.\d+)?))?\s*m(?![a-z\/])\s*([×xX✕*])?/gi),
    ].map(x => ({ v: +(x[2] || x[1]), x: !!x[3] }));
    return (a.find(x => x.x) || a[0])?.v || 0;
  };
  return f(m.detail) || f(m.name);
}
function volumeZone(m) {
  if (m.q) return m.q;
  const n = m.name;
  if (/テンポ|流し|ジョグ|ウォーク|ウィンド/.test(n)) return 'テンポ';
  if (/スキップ|ハードル|ドリル|もも上げ|壁/.test(n)) return 'ドリル';
  if (/バウンディング|ジャンプ|ホッピング/.test(n)) return 'その他';
  const k = menuLibrary().find(l => l.name === n)?.kind;
  return k === 'ドリル' ? 'ドリル' : k === '補強' ? 'その他' : metresPerRep(m) ? '全力' : 'その他';
}
const repsDone = m => {
  const e = effectiveSets(m),
    timed = Math.floor((m.times?.length || 0) / (e.parts.length || 1));
  // 組の途中で終えた分は、走った距離の割合で足す
  const partial = isCombo(e) && m.p ? e.parts.slice(0, m.p).reduce((a, b) => a + b, 0) / metresPerRep(m) : 0;
  return Math.max((m.c || 0) + partial, timed) || (m.done ? e.n : 0);
};
function volume(from, to) {
  const o = { 全力: 0, テンポ: 0, ドリル: 0, その他: 0, n: 0, days: 0 };
  for (const d in store.sessions) {
    if (d < from || d > to) continue;
    let any = 0;
    sessionOf(d).items.forEach(m => {
      const n = repsDone(m),
        x = metresPerRep(m) * n;
      if (!x) return;
      const z = volumeZone(m);
      o[z] += x;
      any = 1;
      if (z === '全力') o.n += n;
    });
    o.days += any;
  }
  return o;
}
function drawVolume() {
  const T = todayISO(),
    mon = dayAgo((parseDate(T).getDay() + 6) % 7),
    W = Array.from({ length: 8 }, (_, i) => {
      const a = dayAgo((7 - i) * 7, mon),
        z = dayAgo(-6, a),
        D = Object.keys(store.sessions)
          .filter(d => d >= a && d <= z)
          .map(sessionOf),
        c = D.map(x => +x.cond).filter(Boolean),
        so = Math.max(0, ...D.flatMap(x => Object.values(x.body)));
      return {
        a,
        z,
        ...volume(a, z),
        cd: c.length ? average(c.map(x => (x >= 4 ? 1 : x === 3 ? 0 : -1))) : null,
        so,
        pb: 0,
        mt: listDocs('meets').filter(m => m.date >= a && m.date <= z).length,
      };
    });
  const bs = eventList()
    .map(d => bestRecord(listDocs('records').filter(r => r.dist === d)))
    .filter(Boolean);
  bs.forEach(b => {
    const w = W.find(w => b.date >= w.a && b.date <= w.z);
    if (w) w.pb++;
  });
  const cur = W[7],
    pr = W.slice(3, 7).filter(w => w.days),
    av = pr.length ? average(pr.map(w => w.全力)) : 0,
    m0 = upcomingMeets()[0],
    dd = m0 ? daysLeft(m0) : 99,
    msg = [];
  if (av > 0 && cur.全力 > av * 1.5 && cur.全力 >= 200)
    msg.push(
      `全力で走った距離が、これまでの週の平均（${Math.round(av)}m）の${(cur.全力 / av).toFixed(1)}倍です。急に増えているので、疲れが残っていないか気をつけてください。`,
    );
  if (dd <= 14)
    msg.push(
      `${m0.name}まで${dd ? `あと${dd}日です` : '、今日が当日です'}。疲れを残さない量になっているか確かめましょう。`,
    );
  const series = [
      ['全力', 'var(--act)'],
      ['テンポ', 'var(--ink)'],
      ['ドリル', 'var(--sub)'],
    ].filter(([k]) => W.some(w => w[k])),
    mx = Math.max(1, ...W.flatMap(w => series.map(([k]) => w[k]))),
    X = i => 62 + i * 36,
    Y = v => 160 - (v / mx) * 124,
    any = W.some(w => w.days || w.cd != null || w.so);
  const cd = v => (v == null ? '・' : v > 0.3 ? '良い' : v < -0.3 ? '悪い' : '普通'),
    lbl = (y, t) => `<text x="0" y="${y}" font-size="12" fill="var(--sub)">${t}</text>`;
  const b0 =
      eventList().includes(currentEvent) && isRunEvent(currentEvent) ? bestRecord(currentRecords()) : null,
    bw = b0 ? volume(dayAgo(7, b0.date), dayAgo(1, b0.date)) : null;
  setHtml(
    byId('vol'),
    !any
      ? '<p class="empty">日誌で「30m×4本」のように書いて完了にすると、走った距離がここにたまります。</p>'
      : `${msg.map(t => `<p class="warn">${escapeHtml(t)}</p>`).join('')}<div class="nums"><div>今週の全力<b>${cur.全力}</b>m（${cur.n}本）</div><div>テンポ<b>${cur.テンポ}</b>m</div><div>ドリル<b>${cur.ドリル}</b>m</div><div>先週の全力<b>${W[6].全力}</b>m</div></div>
 <div class="lg">${series.map(c => `<span><i style="background:${c[1]}"></i>${c[0]}</span>`).join('')}</div><svg viewBox="0 0 350 262" style="width:100%;display:block;margin-top:10px" role="img" aria-label="週ごとの走った距離の線グラフと、調子、張り"><line x1="44" x2="350" y1="170" y2="170" stroke="var(--line)"/>${series
   .map(
     ([k, color], n) =>
       `<path d="M${W.map((w, i) => X(i) + ' ' + Y(w[k]).toFixed(1)).join('L')}" fill="none" stroke="${color}" stroke-width="${n ? 2 : 3}" stroke-linejoin="round" stroke-linecap="round"/>${W.map((w, i) => `<circle cx="${X(i)}" cy="${Y(w[k]).toFixed(1)}" r="${n ? 3 : 4.5}" fill="${color}"/>${!n && w[k] ? `<text x="${X(i)}" y="${(Y(w[k]) - 10).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">${w[k] >= 1000 ? (w[k] / 1000).toFixed(1) + 'k' : w[k]}</text>` : ''}`).join('')}`,
   )
   .join('')}${W.map((w, i) =>
   [
     [186, parseDate(w.a).getMonth() + 1 + '/' + parseDate(w.a).getDate()],
     [208, cd(w.cd)],
     [230, w.so || '・'],
     [252, [w.pb && 'PB', w.mt && '試合'].filter(Boolean)[0] || ''],
   ]
     .map(
       ([y, x]) => `<text x="${X(i)}" y="${y}" text-anchor="middle" font-size="12" fill="var(--ink)">${x}</text>`,
     )
     .join(''),
 ).join('')}${lbl(186, '週')}${lbl(208, '調子')}${lbl(230, '張り')}${lbl(252, '出来事')}</svg><p class="s">日付は週の始まり（月曜）です。張りは、その週で一番強かった数字です。</p>
 ${bw ? `<h2>自己ベストの前の1週間</h2><p>${escapeHtml(eventName(currentEvent))} ${b0.time.toFixed(2)}（${formatDate(b0.date)}）の前の7日間は、全力${bw.全力}m（${bw.n}本）、テンポ${bw.テンポ}mでした。今週は全力${cur.全力}m（${cur.n}本）です。</p>` : ''}`,
  );
}
/* ---- 計算 ---- */
const figuresHtml = a =>
  `<div class="nums">${a.map(x => `<div>${x[0]}<b>${x[1]}</b>${x[2] || ''}</div>`).join('')}</div>`;
/* 平地（標高0m）として計算する */
const windCorrected = (t, w) => t * (1.027 - 0.027 * (1 - (w * t) / 100) ** 2);
/* ---- 大会当日の計算 ----
 * タイムと風を入れると、風がなかったら何秒か、ベストとの差、平均速度をまとめて出し、そのまま結果に残せる */
const todayMeet = () => listDocs('meets').find(m => m.date === todayISO());
const isRaceDay = () => !!todayMeet() || listDocs('races').some(x => x.date === todayISO());
const raceCalc = { d: '', t: '', w: '', n: '' };
function raceCalcHtml() {
  const l = eventList().filter(isRunEvent),
    planned = String(parseNumber(todayMeet()?.dist));
  if (!l.includes(raceCalc.d)) raceCalc.d = l.includes(planned) ? planned : l.includes('100') ? '100' : l[0] || '100';
  const next = listDocs('races')
    .filter(x => x.date === todayISO())
    .flatMap(racePlan)
    .sort((a, b) => a.at - b.at)
    .find(x => x.at > minutesNow());
  const field = (k, label, hint) =>
    `<label>${label}<input id="rc-${k}" data-racecalc="${k}" ${k === 'w' ? '' : 'inputmode="decimal"'} placeholder="${hint}" value="${escapeHtml(raceCalc[k])}" autocomplete="off"></label>`;
  return `<div class="card w" id="raceday"><div class="row sp"><b>大会当日${todayMeet() ? '　' + escapeHtml(todayMeet().name) : ''}</b><button class="txt" data-helpone="raceday" aria-label="使い方">？ 使い方</button></div>
 ${next ? `<p class="m0">次は <b>${clockTime(next.at)}　${escapeHtml(next.t)}</b></p>` : ''}
 ${tipHtml('raceday')}
 <h3 class="up12">走ったら、すぐ計算</h3>
 <div class="g"><label>種目<select id="rc-d" data-racecalc="d">${(l.length ? l : ['100']).map(d => `<option value="${d}" ${d === raceCalc.d ? 'selected' : ''}>${d}m</option>`).join('')}</select></label>${field('t', 'タイム（秒）', '11.50')}${field('w', '風（m/s）', '+1.2')}${field('n', '歩数（任意）', '50')}</div>
 <div id="rc-o" aria-live="polite"></div>
 ${markList().length ? `<h3 class="up18">足合わせ</h3>${markList().map(m => markHtml(m)).join('')}` : ''}
 <div class="row up10"><button data-open="meet/mark">${markList().length ? '足合わせを直す' : '足合わせを書く'}</button><button data-open="meet/list">持ち物</button><button data-open="meet/day">時刻の逆算</button></div></div>`;
}
function drawRaceCalc() {
  const out = byId('rc-o');
  if (!out) return void (byId('fab').hidden = currentView !== 'home');
  const t = parseNumber(raceCalc.t),
    w = parseNumber(raceCalc.w),
    n = parseNumber(raceCalc.n),
    d = +raceCalc.d;
  // 結果の下の「この記録を残す」に、右下の＋が重ならないようにする
  byId('fab').hidden = currentView !== 'home' || (t > 3 && t < 600);
  if (!(t > 3 && t < 600)) return setHtml(out, '<p class="s up8 m0">タイムを入れると、ここに結果が出ます。</p>');
  const best = bestRecord(
      listDocs('records').filter(x => x.dist === raceCalc.d && recordKind(x) === 'race'),
    ),
    hasWind = raceCalc.w.trim() && Math.abs(w) <= 10,
    diff = best && Math.round((t - best.time) * 100) / 100,
    canCorrect = d === 100 && t > 8 && t < 25 && hasWind;
  setHtml(
    out,
    figuresHtml([
      ...(canCorrect ? [['無風なら 約', windCorrected(t, w).toFixed(2), '秒']] : []),
      ...(best ? [['大会ベストとの差', (diff > 0 ? '+' : diff < 0 ? '−' : '±') + Math.abs(diff).toFixed(2), '秒']] : []),
      ['平均速度', (d / t).toFixed(2), 'm/秒'],
      ...(n > 0 ? [['歩幅', (d / n).toFixed(2), 'm'], ['ピッチ', (n / t).toFixed(2), '歩/秒']] : []),
    ]) +
      (hasWind && w > 2 ? '<p class="warn">風が+2.0m/sを超えているので、追い風参考です。公認のベストにはなりません。</p>' : '') +
      (best && diff < 0 && !(hasWind && w > 2) ? '<p class="best"><b>大会ベスト更新です。</b></p>' : '') +
      (canCorrect ? '<p class="s">「無風なら」は計算式による目安です。</p>' : d === 100 ? '<p class="s">風を入れると、無風なら何秒かも出ます。</p>' : '') +
      '<button class="go w100" data-act="raceresultnow">この記録を残す</button>',
  );
}
document.addEventListener('input', e => {
  const k = e.target.dataset?.racecalc;
  if (!k) return;
  raceCalc[k] = e.target.value;
  drawRaceCalc();
});
ACTIONS.raceresultnow = () => {
  const w = parseNumber(raceCalc.w);
  addRace({
    meet: todayMeet()?.name || '',
    dist: raceCalc.d,
    time: parseNumber(raceCalc.t),
    wind: raceCalc.w.trim() && !isNaN(w) ? w : '',
    memo: raceCalc.n.trim() ? raceCalc.n.trim() + '歩' : '',
  });
};
byId('f-st').oninput = () => {
  const d = +byId('x-d').value,
    t = parseNumber(byId('x-t').value),
    n = parseNumber(byId('x-n').value);
  setHtml(
    byId('x-o'),
    t > 0 && n > 0
      ? figuresHtml([
          ['平均ストライド', (d / n).toFixed(2), 'm'],
          ['平均ピッチ', (n / t).toFixed(2), '歩/秒'],
          ['平均速度', (d / t).toFixed(2), 'm/s'],
        ])
      : '',
  );
};
byId('f-w').oninput = () => {
  const t = parseNumber(byId('z-t').value),
    w = parseNumber(byId('z-w').value);
  if (!(t > 8 && t < 25 && Math.abs(w) <= 10)) {
    setHtml(byId('z-o'), '');
    return;
  }
  const z = windCorrected(t, w);
  let x = z;
  for (let i = 0; i < 40; i++) x += z - windCorrected(x, 2);
  setHtml(
    byId('z-o'),
    figuresHtml([
      ['無風なら 約', z.toFixed(2), '秒'],
      ['追い風2.0m なら 約', x.toFixed(2), '秒'],
    ]) + (w > 2 ? '<p class="s">追い風が2.0m/sを超えるので、公認記録ではなく追い風参考です。</p>' : ''),
  );
};
/* 手動計時を電動計時の目安に直す。足す秒数は距離の選択肢の値（100m・200mは0.24、400mは0.14） */
byId('f-h').oninput = () => {
  const t = parseNumber(byId('h-t').value),
    add = +byId('h-d').value;
  setHtml(
    byId('h-o'),
    t > 8 && t < 200
      ? figuresHtml([['電動なら 約', (t + add).toFixed(2), '秒']]) +
          `<p class="s">手動のタイムに${add}秒を足した目安です。動き出しに合わせて押した練習のタイムは、大会との差がもっと大きくなります。</p>`
      : '',
  );
};
document.querySelectorAll('#v-calc form').forEach(f => (f.onsubmit = e => e.preventDefault()));
addView('rec', {
  tabs: [
    ['me', '練習タイム', drawRecords],
    ['race', '大会', drawRecords],
  ],
});
addView('vol', { draw: drawVolume });
addView('calc', {});
onClick('event', d => {
  setCurrentEvent(d);
  render();
});
onChange('filter', (name, el) => {
  recordFilter[name] = el.value;
  selectedRecordId = null;
  drawRecords();
});
onSubmit('rqf', async () => {
  const input = byId('rqt'),
    text = input.value;
  input.blur();
  if (await addQuickRecords(text)) input.value = '';
  render();
});

fileReady('records.js', '1.7');
