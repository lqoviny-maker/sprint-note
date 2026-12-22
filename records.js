'use strict';
/* records.js
 * 記録：すぐ記録、線グラフ、区間、しぼりこみ、練習量、計算、チーム
 */
/* ---- 記録 ---- */
const ensureValidEvent = () => {
  if (!eventList().includes(currentEvent) && !listDocs('records').some(r => r.dist === currentEvent))
    currentEvent = eventList()[0];
};
const recordFilter = { gear: '', sky: '', how: '', official: '', wind: '' };
const filteredRecords = () =>
  currentRecords().filter(
    r =>
      (!recordFilter.gear || r.gear === recordFilter.gear) &&
      (!recordFilter.sky || r.sky === recordFilter.sky) &&
      (!recordFilter.how || r.how === recordFilter.how) &&
      (!recordFilter.official || r.meet) &&
      (!recordFilter.wind || isLegalWind(r)),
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
    r.rt && '反応 ' + r.rt.toFixed(3),
    r.gear,
    r.place,
    r.sky,
    r.temp != null && r.temp + '℃',
  ]
    .filter(Boolean)
    .join('　');
function drawSegments(l) {
  const G = {};
  l.forEach(r => splitSegments(r).forEach(g => (G[g.k] ??= []).push({ d: r.date, t: g.t, v: g.v })));
  const K = Object.keys(G).sort((a, b) => parseFloat(a) - parseFloat(b));
  setHtml(
    byId('segs'),
    K.length
      ? `<h2>区間の変化</h2>${K.map(k => {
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
/* グラフの上の、1回押すだけの絞り込み。当てはまる記録がある条件だけを出す */
const QUICK_FILTERS = [
  ['official', '公式のみ', '公式のみ', r => r.meet],
  ['how', '電動', '電動のみ', r => r.how === '電動'],
  ['how', '手動', '手動のみ', r => r.how === '手動'],
  ['wind', '風+2.0以内', '風+2.0以内', r => r.wind != null],
];
function drawQuickFilter() {
  const all = currentRecords(),
    shown = QUICK_FILTERS.filter(
      ([key, value, , fits]) =>
        recordFilter[key] === value ||
        (all.some(fits) && (key !== 'how' || new Set(all.map(r => r.how)).size > 1)),
    );
  byId('fltq').hidden = !shown.length;
  setHtml(
    byId('fltq'),
    `<button data-quickfilter="" aria-pressed="${!Object.values(recordFilter).some(Boolean)}">すべて</button>` +
      shown
        .map(
          ([key, value, label]) =>
            `<button data-quickfilter="${key}/${value}" aria-pressed="${recordFilter[key] === value}">${label}</button>`,
        )
        .join(''),
  );
}
function drawFilter() {
  const A = currentRecords(),
    u = k => [...new Set(A.map(r => r[k]).filter(Boolean))],
    n = Object.values(recordFilter).filter(Boolean).length;
  byId('fltD').hidden = !n && !['gear', 'sky'].some(k => u(k).length) && u('how').length < 2;
  byId('fltD').querySelector('summary').textContent = n
    ? `条件でしぼる（${Object.values(recordFilter).filter(Boolean).join('・')}）`
    : '条件でしぼる';
  setHtml(
    byId('flt'),
    [
      ['gear', 'スパイク'],
      ['sky', '天気'],
      ['how', '計測'],
    ]
      .map(
        ([k, t]) =>
          `<label>${t}${k === 'sky' ? '<button type="button" class="txt" data-act="skies">編集</button>' : ''}<select data-filter="${k}"><option value="">すべて</option>${[...new Set([...u(k), ...(recordFilter[k] ? [recordFilter[k]] : [])])].map(x => `<option ${recordFilter[k] === x ? 'selected' : ''}>${escapeHtml(x)}</option>`).join('')}</select></label>`,
      )
      .join(''),
  );
}
const currentRecords = () =>
  listDocs('records')
    .filter(r => r.dist === currentEvent)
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
const eventList = () => {
  const m = store.settings.main,
    l = m?.dists;
  if (!l) return ['30', '60', '80', '100'];
  if (m.d80 || l.includes('80')) return l;
  const i = l.findIndex(d => +d > 80),
    q = [...l];
  q.splice(i < 0 ? q.length : i, 0, '80');
  return q;
};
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
    localStorage.setItem('sprint-dist', d);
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
  if (!v.length) return (showToast('数字を入れてください（例 7.50）'), false);
  if (isRunEvent(currentEvent) && v.some(t => t < 1 || t >= 6000))
    return (showToast('タイムは秒で入れてください（例 7.50）'), false);
  const l = currentRecords(),
    b = bestRecord(l),
    how = l.at(-1)?.how || '手動';
  let k = true,
    q = null;
  for (const [i, t] of v.entries()) {
    const o = {
      dist: currentEvent,
      date: date || todayISO(),
      time: Math.round(t * 100) / 100,
      how,
      wind: null,
      meet: '',
      memo: memo || '',
      at: Date.now() + i,
    };
    k = (await saveDoc('records', newId(), o)) && k;
    if (!q || isBetter(o, q)) q = o;
  }
  if (k)
    showToast(
      b && isBetter(q, b)
        ? `自己ベスト更新。${Math.abs(b.time - q.time).toFixed(2)}${eventUnit(currentEvent)}`
        : `${eventName(currentEvent)} ${v.map(t => t.toFixed(2)).join(' / ')} を記録しました`,
    );
  return k;
}
function drawRecords() {
  setHtml(
    byId('dist'),
    eventList()
      .map(
        d =>
          `<button data-event="${d}" aria-pressed="${d === currentEvent}">${escapeHtml(eventName(d))}</button>`,
      )
      .join('') + EVENT_EDIT_BUTTON,
  );
  byId('rqt').placeholder = isRunEvent(currentEvent) ? '7.50' : eventUnit(currentEvent) || '数値';
  if (!byId('rqd').value) byId('rqd').value = todayISO();
  const l = filteredRecords(),
    b = bestRecord(l),
    g = currentGoal(),
    ch = l.filter(isLegalWind);
  drawSegments(l);
  drawFilter();
  drawQuickFilter();
  drawBestHistory(l);
  const nx = upcomingMeets(),
    mt =
      nx[0] && goalDue()?.name !== nx[0].name
        ? `<div class="fig">${escapeHtml(nx[0].name)}<b>${daysLeft(nx[0]) ? 'あと ' + daysLeft(nx[0]) + ' 日' : '今日'}</b></div>`
        : '';
  setHtml(
    byId('head'),
    b
      ? `<div class="pb"><div><div class="s">${escapeHtml(eventName(currentEvent))} 自己ベスト${isRunEvent(currentEvent) ? `（${escapeHtml(b.how)}）` : escapeHtml(eventUnit(currentEvent) ? '（' + eventUnit(currentEvent) + '）' : '')}</div><div class="big">${b.time.toFixed(2)}</div></div>
 ${isRunEvent(currentEvent) ? `<div class="fig">平均速度<b>${(currentEvent / b.time).toFixed(2)} m/s</b></div>` : ''}${ch.length > 1 ? `<div class="fig">最初の記録から<b>${b.time > ch[0].time ? '+' : ''}${(b.time - ch[0].time).toFixed(2)}</b></div>` : ''}${g ? `<div class="fig">目標 ${g.toFixed(2)} まで<b>${isGoalReached(b, g) ? '達成' : 'あと ' + Math.abs(b.time - g).toFixed(2)}</b>${goalPaceText(b, g) ? `<span>${escapeHtml(goalPaceText(b, g))}</span>` : ''}</div>` : ''}${mt}</div>`
      : currentRecords().length
        ? '<p style="font-size:19px;margin-top:14px">この条件に合う記録はありません。「すべて」を押すと戻ります。</p>'
        : `<p style="font-size:19px;margin-top:14px">${escapeHtml(eventName(currentEvent))}の数字を入れて「記録」を押すと、線グラフになります。</p>${mt}`,
  );
  setHtml(
    byId('recs'),
    l.length
      ? [...l]
          .reverse()
          .map(
            r => `<div class="item"><div class="row sp"><span class="t">${r.time.toFixed(2)}</span><span class="s">${formatDate(r.date)}　${escapeHtml(r.how)}${r.wind != null ? '　風 ' + (r.wind > 0 ? '+' : '') + r.wind.toFixed(1) : ''}</span></div>
 <div class="row sp"><span>${r === b || r.id === b?.id ? '<span class="tag">自己ベスト</span> ' : ''}${isLegalWind(r) ? '' : '<span class="tag">追い風参考</span> '}${r.meet ? `<span class="tag">公式</span> ${escapeHtml(r.meet)}　` : ''}${escapeHtml(r.memo)}${recordDetails(r) ? `<span class="s block">${escapeHtml(recordDetails(r))}</span>` : ''}</span><span><span class="nw"><button class="txt" data-edit="records/${r.id}">編集</button><button class="txt" data-remove="records/${r.id}">削除</button></span></span></div></div>`,
          )
          .join('')
      : `<p class="empty">${currentRecords().length ? 'この条件に合う記録はありません。' : `まだ${escapeHtml(eventName(currentEvent))}の記録がありません。`}</p>`,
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
    V = cw.clientWidth,
    H = 250;
  if (!V) return;
  if (!l.length) {
    s.style.width = V + 'px';
    s.setAttribute('viewBox', `0 0 ${V} ${H}`);
    setHtml(
      s,
      [-2, -1, 0, 1, 2, 3]
        .map(
          i =>
            `<path d="M${V / 2 + (i - 0.5) * 26} 10L${V / 2 + (i - 0.5) * V * 0.34} ${H}" stroke="var(--chalk)" stroke-width="3" opacity=".85"/>`,
        )
        .join(''),
    );
    byId('tip').textContent = '';
    s._p = null;
    return;
  }
  const D = bestByDay(l),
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
  const key = currentEvent + n;
  if (cw._k !== key) {
    cw._k = key;
    cw.scrollLeft = W;
  }
  const r = D.find(x => x.id === selectedRecordId),
    c = r ? l.filter(x => x.date === r.date).length : 0;
  byId('tip').textContent = r
    ? `${formatDate(r.date)}　${r.time.toFixed(2)}${eventUnit(currentEvent)}${isRunEvent(currentEvent) ? `（${r.how}）` : ''}${c > 1 ? `　この日${c}本の中で一番` : ''}${r.memo ? '　' + r.memo : ''}`
    : `上にいくほど${up ? '大きい' : '速い'}記録です。${g ? '点線は目標。' : ''}色つきは自己ベスト。`;
}
const pickChartPoint = e => {
  const s = byId('chart');
  if (!s._p || !currentRecords().length) return;
  const X = e.clientX - s.getBoundingClientRect().left;
  let m = 0;
  s._p.forEach((p, i) => {
    if (Math.abs(p[0] - X) < Math.abs(s._p[m][0] - X)) m = i;
  });
  if (selectedRecordId !== s._l[m].id) {
    selectedRecordId = s._l[m].id;
    const l = filteredRecords();
    drawChart(l, bestRecord(l), currentGoal());
  }
};
byId('chart').addEventListener('pointerdown', pickChartPoint);
byId('chart').addEventListener('pointermove', e => e.pointerType === 'mouse' && pickChartPoint(e));
const chartResizeObserver = new ResizeObserver(() => {
  const l = filteredRecords();
  drawChart(l, bestRecord(l), currentGoal());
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
      `全力で走った距離が、これまでの週の平均（${Math.round(av)}m）の${(cur.全力 / av).toFixed(1)}倍です。急に増えると体に負担がかかります。次の練習は本数を減らすか、休む日を入れましょう。`,
    );
  if (dd <= 14)
    msg.push(
      `${m0.name}まであと${dd}日です。${dd <= 3 ? '新しいことはせず、短い距離を少ない本数だけにして疲れを残さないようにしましょう。' : '本数を少しずつ減らし、1本ごとの速さは落とさないようにしましょう。'}`,
    );
  const mx = Math.max(1, ...W.map(w => w.全力 + w.テンポ + w.ドリル)),
    C = [
      ['全力', 'var(--fill)'],
      ['テンポ', 'var(--sub)'],
      ['ドリル', 'var(--line)'],
    ],
    X = i => 62 + i * 36,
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
 <div class="lg">${C.map(c => `<span><i style="background:${c[1]}"></i>${c[0]}</span>`).join('')}</div><svg viewBox="0 0 350 262" style="width:100%;display:block;margin-top:10px" role="img" aria-label="週ごとの走った距離と調子、張り"><line x1="44" x2="350" y1="170" y2="170" stroke="var(--line)"/>${W.map(
   (w, i) => {
     let y = 170;
     const t = w.全力 + w.テンポ + w.ドリル;
     return (
       C.map(([k, c]) => {
         const H = (w[k] / mx) * 138;
         y -= H;
         return H
           ? `<rect x="${X(i) - 12}" y="${y}" width="24" height="${Math.max(1, H - 1.5)}" rx="2" fill="${c}"/>`
           : '';
       }).join('') +
       (t
         ? `<text x="${X(i)}" y="${y - 5}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${t}</text>`
         : '') +
       [
         [186, parseDate(w.a).getMonth() + 1 + '/' + parseDate(w.a).getDate()],
         [208, cd(w.cd)],
         [230, w.so || '・'],
         [252, [w.pb && 'PB', w.mt && '試合'].filter(Boolean)[0] || ''],
       ]
         .map(
           ([y2, x]) =>
             `<text x="${X(i)}" y="${y2}" text-anchor="middle" font-size="12" fill="var(--ink)">${x}</text>`,
         )
         .join('')
     );
   },
 ).join(
   '',
 )}${lbl(186, '週')}${lbl(208, '調子')}${lbl(230, '張り')}${lbl(252, '出来事')}</svg><p class="s">日付は週の始まり（月曜）です。張りは、その週で一番強かった数字です。</p>
 ${bw ? `<h2>自己ベストの前の1週間</h2><p>${escapeHtml(eventName(currentEvent))} ${b0.time.toFixed(2)}（${formatDate(b0.date)}）の前の7日間は、全力${bw.全力}m（${bw.n}本）、テンポ${bw.テンポ}mでした。今週は全力${cur.全力}m（${cur.n}本）です。</p>` : ''}`,
  );
}
/* ---- 計算 ---- */
const figuresHtml = a =>
  `<div class="nums">${a.map(x => `<div>${x[0]}<b>${x[1]}</b>${x[2] || ''}</div>`).join('')}</div>`;
const windCorrected = (t, w, H) => t * (1.027 - 0.027 * Math.exp(-0.000125 * H) * (1 - (w * t) / 100) ** 2);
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
byId('f-sp').oninput = () => {
  const a = parseNumber(byId('y-a').value),
    b = parseNumber(byId('y-b').value),
    c = parseNumber(byId('y-c').value);
  if (!(a > 0 && b > a && c > b)) {
    setHtml(byId('y-o'), '');
    byId('y-s').hidden = true;
    return;
  }
  byId('y-s').hidden = false;
  const v = [30 / a, 30 / (b - a), 40 / (c - b)],
    q = [
      [0.37, a / c, '加速タイプ', '前半で稼げています。30m以降の接地とリラックスが次の伸びしろです。'],
      [0.265, (b - a) / c, '最高速タイプ', '中盤の速さが武器です。最初の30mの押しを磨くと生きます。'],
      [
        0.365,
        (c - b) / c,
        '後半維持タイプ',
        '後半の落ち込みが小さい走りです。加速と最高速度の底上げが次の課題です。',
      ],
    ]
      .map(x => [(x[0] - x[1]) / x[0], x[2], x[3]])
      .sort((x, y) => y[0] - x[0])[0];
  setHtml(
    byId('y-o'),
    figuresHtml([
      ['0〜30m', v[0].toFixed(2), 'm/s'],
      ['30〜60m', v[1].toFixed(2), 'm/s'],
      ['60〜100m', v[2].toFixed(2), 'm/s'],
      ['後半の維持率', ((v[2] / v[1]) * 100).toFixed(0), '%'],
    ]) +
      `<h3>${q[0] < 0.012 ? 'バランス型' : q[1]}</h3><p>${q[0] < 0.012 ? '区間ごとの偏りが小さい走りです。' : q[2]}</p><p class="s">区間の時間配分（37%・26.5%・36.5%）と比べた、このアプリ独自の簡易な目安です。</p>`,
  );
};
byId('f-w').oninput = () => {
  const t = parseNumber(byId('z-t').value),
    w = parseNumber(byId('z-w').value),
    H = parseNumber(byId('z-h').value) || 0;
  if (!(t > 8 && t < 25 && Math.abs(w) <= 10)) {
    setHtml(byId('z-o'), '');
    return;
  }
  const z = windCorrected(t, w, H);
  let x = z;
  for (let i = 0; i < 40; i++) x += z - windCorrected(x, 2, 0);
  setHtml(
    byId('z-o'),
    figuresHtml([
      ['無風・平地なら 約', z.toFixed(2), '秒'],
      ['追い風2.0m なら 約', x.toFixed(2), '秒'],
    ]) + (w > 2 ? '<p class="s">追い風が2.0m/sを超えるので、公認記録ではなく追い風参考です。</p>' : ''),
  );
};
document.querySelectorAll('#p-rec-calc form').forEach(f => (f.onsubmit = e => e.preventDefault()));
/* ---- チーム ---- */
function drawTeam() {
  document.querySelector('.tw').hidden = isReadOnly;
  const l = listDocs('team')
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)
    .slice(0, 60);
  setHtml(
    byId('team'),
    l.length
      ? l
          .map(
            t =>
              `<details class="item"><summary>${formatDate(t.date)}　${escapeHtml(t.menu)}（${t.rows.length}人）</summary>${[
                ...t.rows,
              ]
                .sort((a, b) => Math.min(...a.t) - Math.min(...b.t))
                .map(
                  r =>
                    `<div class="item row sp"><b>${escapeHtml(r.n)}</b><span class="times">${r.t.map(x => (+x).toFixed(2)).join(' / ')}</span></div>`,
                )
                .join(
                  '',
                )}${isReadOnly ? '' : `<span class="nw"><button class="txt" data-edit="team/${t.id}">編集</button><button class="txt" data-remove="team/${t.id}">削除</button></span>`}</details>`,
          )
          .join('')
      : '<p class="empty">まだありません。</p>',
  );
  const v = listDocs('tvids').sort((a, b) => b.date.localeCompare(a.date));
  setHtml(
    byId('tvs'),
    v.length
      ? v
          .map(
            x =>
              `<div class="item row sp"><span>${/^https:\/\//.test(x.url) ? `<a href="${escapeHtml(x.url)}">${escapeHtml(x.name)}</a>` : escapeHtml(x.name)}<br><span class="s">${formatDate(x.date)}</span></span>${isReadOnly ? '' : `<span class="nw"><button class="txt" data-edit="tvids/${x.id}">編集</button><button class="txt" data-remove="tvids/${x.id}">削除</button></span>`}</div>`,
          )
          .join('')
      : '<p class="empty">YouTubeの限定公開などのリンクをまとめられます。</p>',
  );
}
const parseTeamRows = v => {
  const bad = [],
    rows = v
      .normalize('NFKC')
      .split('\n')
      .map(x => x.trim())
      .filter(Boolean)
      .flatMap(x => {
        const m = x.match(/^(.+?)[\s,:、]+((?:\d+(?:\.\d+)?[\s,/、]*)+)$/);
        if (!m) {
          bad.push(x);
          return [];
        }
        return [
          {
            n: m[1],
            t: m[2]
              .split(/[^\d.]+/)
              .filter(Boolean)
              .map(Number),
          },
        ];
      });
  return { bad, rows };
};
ACTIONS.spsave = () =>
  openEditor('records', null, {
    dist: '100',
    time: parseNumber(byId('y-c').value),
    sp: { 30: parseNumber(byId('y-a').value), 60: parseNumber(byId('y-b').value) },
  });

addView('rec', {
  tabs: [
    ['me', '記録', drawRecords],
    ['vol', '練習量', drawVolume],
    ['calc', '計算'],
    ['team', 'チーム', drawTeam],
  ],
  draw() {
    byId('hero-me').hidden = activeTabs.rec !== 'me';
  },
});
onClick('event', d => {
  setCurrentEvent(d);
  render();
});
/* 天気の言葉は、絞り込みの下で直せる */
onClick('quickfilter', v => {
  const [key, value] = v.split('/');
  if (!key) Object.keys(recordFilter).forEach(k => (recordFilter[k] = ''));
  else recordFilter[key] = recordFilter[key] === value ? '' : value;
  selectedRecordId = null;
  drawRecords();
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
  if (await addQuickRecords(text, byId('rqd').value)) input.value = '';
  render();
});

fileReady('records.js', '2026-12-22j');
