'use strict';
/* weight.js
 * 筋トレ（ウェイト）：種目、重さ、回数、レスト、合計時間、前回との差、推移のグラフ
 *
 * store.lifts  1日1件。日付が番号。
 *   { items: [{ name 種目, rest レストの秒, sets: [{ w 重さkg, r 回数, at 時刻 }] }], start, end 時刻, min 手で入れた分, memo }
 */
const DEFAULT_LIFTS = [
  'ベンチプレス',
  'デッドリフト',
  'スクワット',
  'ハイクリーン',
  'ヒップスラスト',
  'ブルガリアンスクワット',
  'ルーマニアンデッドリフト',
  'レッグカール',
  'カーフレイズ',
  '懸垂',
  'ショルダープレス',
];
const LIFT_STEPS = ['0.5', '1', '1.25', '2.5', '5'];
let liftDay = todayISO();
const liftNames = () => store.settings.main?.liftNames || DEFAULT_LIFTS;
const liftStep = () => +(store.settings.main?.liftStep || 2.5);
const liftOf = d => ({ items: [], start: null, end: null, min: null, memo: '', ...store.lifts[d] });
const saveLift = (d, changes) => saveDoc('lifts', d, { ...liftOf(d), ...changes });
const saveLiftItem = (d, i, changes) =>
  saveLift(d, { items: liftOf(d).items.map((x, k) => (k === i ? { ...x, ...changes } : x)) });
const hasSets = x => x.sets.length > 0;
const liftDays = () =>
  Object.keys(store.lifts)
    .filter(d => liftOf(d).items.some(hasSets))
    .sort();
const kg = x => String(Math.round(x * 100) / 100);
const weightText = w => (w > 0 ? kg(w) + 'kg' : '自重');
const topWeight = x => Math.max(...x.sets.map(s => s.w));
const itemVolume = x => x.sets.reduce((a, s) => a + s.w * s.r, 0);
/* 1回だけ持ち上げられる重さの目安（Epley式） */
const oneRepMax = s => (s.r > 1 ? s.w * (1 + s.r / 30) : s.w);
/* 「60kg×8・8・6　62.5kg×5」 */
function setsLine(sets) {
  const runs = [];
  sets.forEach(s => {
    if (runs.at(-1)?.w === s.w) runs.at(-1).r.push(s.r);
    else runs.push({ w: s.w, r: [s.r] });
  });
  return runs.map(x => weightText(x.w) + '×' + x.r.join('・')).join('　');
}
/* d より前に、その種目をした一番近い日 */
function lastLift(name, d) {
  const day = liftDays()
    .filter(k => k < d && liftOf(k).items.some(x => x.name === name && hasSets(x)))
    .at(-1);
  return day ? { day, item: liftOf(day).items.find(x => x.name === name && hasSets(x)) } : null;
}
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
const agoText = n => (n === 0 ? '今日' : n === 1 ? '昨日' : n + '日前');
/* 一番重い重さで、何回できたか */
const topReps = x => Math.max(...x.sets.filter(s => s.w === topWeight(x)).map(s => s.r));
/* 前回からの変化。重さが同じなら、その重さでできた回数で比べる */
function liftChange(now, before) {
  const diff = topWeight(now) - topWeight(before);
  if (diff) return `${diff > 0 ? '+' : '−'}${kg(Math.abs(diff))}kg`;
  const more = topReps(now) - topReps(before);
  return (
    (topWeight(now) ? '同じ重さ・' : '') + (more ? `${more > 0 ? '+' : '−'}${Math.abs(more)}回` : '同じ回数')
  );
}

/* ---- 合計時間 ---- */
const lastSetAt = L => Math.max(0, ...L.items.flatMap(x => x.sets.map(s => s.at || 0)));
/* 動いている間：今日の分で、まだ終えておらず、最後のセットから3時間たっていない */
const isLiftRunning = d => {
  const L = liftOf(d);
  return (
    !!L.start &&
    !L.end &&
    L.min == null &&
    d === todayISO() &&
    Date.now() - Math.max(L.start, lastSetAt(L)) < 3 * 36e5
  );
};
function liftMinutes(d) {
  const L = liftOf(d);
  if (L.min != null) return L.min;
  if (!L.start) return null;
  // 終えるのを押し忘れたときは、最後のセットまでの時間にする
  const end = L.end || (isLiftRunning(d) ? Date.now() : lastSetAt(L));
  return end > L.start ? Math.round((end - L.start) / 6e4) : 0;
}
const minutesText = n =>
  (n >= 60 ? Math.floor(n / 60) + '時間' : '') + (n % 60 || n < 60 ? (n % 60) + '分' : '');
let liftClock = 0;
function syncLiftClock() {
  const needed = currentView === 'weight' && activeTabs.weight === 'day' && isLiftRunning(liftDay);
  if (needed === !!liftClock) return;
  clearInterval(liftClock);
  liftClock = needed ? setInterval(() => currentView === 'weight' && render(), 2e4) : 0;
}

/* ---- 記録の画面 ---- */
let liftDraft = {}; // まだ記録していない入力 { '日付/番号': { w, r } }
function draftOf(d, i) {
  const x = liftOf(d).items[i],
    typed = liftDraft[d + '/' + i] || {},
    before = lastLift(x.name, d)?.item.sets || [],
    guess = x.sets.at(-1) || before[0] || { w: 20, r: 10 };
  return { w: typed.w ?? guess.w, r: typed.r ?? guess.r };
}
const setDraft = (d, i, changes) => (liftDraft[d + '/' + i] = { ...draftOf(d, i), ...changes });
function liftCardHtml(d, x, i) {
  const last = lastLift(x.name, d),
    draft = draftOf(d, i),
    id = d + '-' + i;
  return `<div class="fold" data-id="lift-${id}"><div class="row sp"><h3 class="m0">${escapeHtml(x.name)}</h3><span class="nw"><button class="txt" data-liftgraph="${escapeHtml(x.name)}">推移</button><button class="txt" data-liftitemremove="${i}">削除</button></span></div>
 <p class="s m0">${last ? `前回 ${agoText(daysBetween(last.day, d)).replace('今日', '同じ日')}（${shortDate(last.day)}）<br>${setsLine(last.item.sets)}` : '初めての種目です'}</p>
 ${hasSets(x) ? `<div class="up8">${x.sets.map((s, k) => `<div class="lset"><b>${k + 1}</b><button data-liftset="${i}/${k}" aria-label="${k + 1}セット目を直す">${weightText(s.w)} × ${s.r}回</button><button class="txt" data-liftsetremove="${i}/${k}" aria-label="${k + 1}セット目を消す">×</button></div>`).join('')}</div>${last ? `<p class="liftup">最高 ${weightText(topWeight(x))}　<b>前回より ${liftChange(x, last.item)}</b></p>` : ''}` : ''}
 <div class="lin up10"><button data-liftstep="${i}/w/-1" aria-label="重さを減らす">−${kg(liftStep())}</button><label class="m0"><input id="lw-${id}" data-liftinput="${i}/w" inputmode="decimal" value="${kg(draft.w)}" autocomplete="off" aria-label="重さ"><span>kg</span></label><button data-liftstep="${i}/w/1" aria-label="重さを増やす">+${kg(liftStep())}</button></div>
 <div class="lin up6"><button data-liftstep="${i}/r/-1" aria-label="回数を減らす">−1</button><label class="m0"><input id="lr-${id}" data-liftinput="${i}/r" inputmode="numeric" value="${draft.r}" autocomplete="off" aria-label="回数"><span>回</span></label><button data-liftstep="${i}/r/1" aria-label="回数を増やす">+1</button></div>
 <button class="go w100 up8" data-liftrecord="${i}">${x.sets.length + 1}セット目を記録</button>
 <button class="restb" data-liftrest="${i}">レスト ${formatDuration(x.rest)}<span>変更</span></button></div>`;
}
function drawLiftDay() {
  const d = liftDay,
    L = liftOf(d),
    before = liftDays()
      .filter(k => k < d)
      .at(-1),
    done = L.items.filter(hasSets),
    n = liftMinutes(d),
    running = isLiftRunning(d);
  byId('li-day').value = d;
  setHtml(
    byId('liftD'),
    `<div class="card soft"><b class="cltime">${before ? `前回のウェイトから ${daysBetween(before, d)}日` : 'ウェイトの記録はまだありません'}</b>${
      before
        ? `<p class="s m0">${shortDate(before)}　${liftOf(before)
            .items.filter(hasSets)
            .map(x => escapeHtml(x.name))
            .join('・')}</p>`
        : '<p class="s m0">種目を足して、1セットずつ記録します。</p>'
    }</div>
 <div class="nums"><div>合計時間<b>${n == null ? '--' : minutesText(n)}</b></div><div>セット<b>${done.reduce((a, x) => a + x.sets.length, 0)}</b></div><div>重さ×回数の合計<b>${Math.round(done.reduce((a, x) => a + itemVolume(x), 0)).toLocaleString()}kg</b></div></div>
 <div class="row">${running ? '<button class="go" data-act="liftend">終える</button>' : d === todayISO() && !L.start && L.min == null ? '<button data-act="liftstart">時間を計り始める</button>' : L.end && d === todayISO() ? '<button data-act="liftresume">続ける</button>' : ''}<button class="txt" data-act="lifttime">合計時間を直す</button></div>
 <div class="up14">${L.items.map((x, i) => liftCardHtml(d, x, i)).join('')}</div>
 <div class="row up12"><button class="${L.items.length ? '' : 'go'}" data-act="liftadd">＋ 種目</button>${L.items.length || !before ? '' : '<button data-act="liftcopy">前の日と同じ種目にする</button>'}</div>
 ${L.items.length ? `<label class="up18"><b>メモ</b><textarea id="lift-memo-${d}" data-liftmemo="${d}" placeholder="フォーム、体の感じなど">${escapeHtml(L.memo)}</textarea></label>` : ''}
 ${store.lifts[d] ? '<div class="danger"><button class="txt" data-act="liftclear">この日の筋トレを消す</button></div>' : ''}`,
  );
  syncLiftClock();
}

/* ---- 推移 ---- */
const LIFT_METRICS = [
  ['top', '最高の重さ', topWeight, 'その日に上げた一番重い重さ（kg）です。'],
  [
    'rm',
    '1回最大の目安',
    x => Math.max(...x.sets.map(oneRepMax)),
    '重さと回数から計算した、1回だけ上げられる重さの目安（kg）です。回数が多いほど、ずれやすくなります。',
  ],
  ['vol', '重さ×回数の合計', itemVolume, 'その日の、重さ×回数を全部足した数（kg）です。'],
];
let liftName = null,
  liftMetric = 'top',
  liftPoint = null;
const doneLiftNames = () => [
  ...new Set(
    liftDays().flatMap(d =>
      liftOf(d)
        .items.filter(hasSets)
        .map(x => x.name),
    ),
  ),
];
const liftSeries = name =>
  liftDays().flatMap(d => {
    const item = liftOf(d).items.find(x => x.name === name && hasSets(x));
    return item ? [{ d, item }] : [];
  });
function drawLiftGraph() {
  const names = doneLiftNames().sort((a, b) => {
    const at = x => (liftNames().includes(x) ? liftNames().indexOf(x) : 999);
    return at(a) - at(b);
  });
  if (!names.length) {
    setHtml(
      byId('liftG'),
      '<p class="empty">セットを記録すると、種目ごとの重さの推移が線グラフになります。</p>',
    );
    return;
  }
  if (!names.includes(liftName)) liftName = names[0];
  const series = liftSeries(liftName),
    // 懸垂など自重だけの種目は、重さの代わりに回数を見る
    byReps = series.every(x => topWeight(x.item) === 0),
    unit = byReps ? '回' : 'kg',
    [, title, value, note] = byReps
      ? ['', '最高の回数', topReps, 'その日に1セットでできた一番多い回数です。']
      : LIFT_METRICS.find(x => x[0] === liftMetric),
    values = series.map(x => value(x.item)),
    last = series.at(-1),
    prev = series.at(-2),
    best = values.indexOf(Math.max(...values)),
    signed = x => (x > 0 ? '+' : x < 0 ? '−' : '±') + kg(Math.abs(x)),
    fig = (label, text) => `<div>${label}<b>${text}</b></div>`;
  setHtml(
    byId('liftG'),
    `<div class="seg">${names.map(x => `<button data-liftname="${escapeHtml(x)}" aria-pressed="${x === liftName}">${escapeHtml(x)}</button>`).join('')}</div>
 ${byReps ? '' : `<div class="seg up10">${LIFT_METRICS.map(x => `<button data-liftmetric="${x[0]}" aria-pressed="${x[0] === liftMetric}">${x[1]}</button>`).join('')}</div>`}
 <div class="nums">${fig('一番よかった日', kg(values[best]) + unit)}${prev ? fig('前回から', signed(values.at(-1) - values.at(-2)) + unit) : ''}${prev ? fig('最初から', signed(values.at(-1) - values[0]) + unit) : ''}${fig('最後にした日', agoText(daysBetween(last.d, todayISO())))}</div>
 <div id="liftW"><svg id="liftC" role="img" aria-label="${escapeHtml(liftName)}の${title}の線グラフ"></svg></div><p id="liftT" class="s" aria-live="polite"></p>
 <table class="mtab"><thead><tr><th>日付</th><th>セット</th><th>${byReps || liftMetric === 'top' ? '最高' : liftMetric === 'rm' ? '目安' : '合計'}</th><th>前回から</th></tr></thead><tbody>${series
   .map(
     (x, i) =>
       `<tr><td>${shortDate(x.d)}</td><td>${setsLine(x.item.sets)}</td><td>${kg(values[i])}${unit}</td><td>${i ? signed(values[i] - values[i - 1]) + unit : ''}</td></tr>`,
   )
   .reverse()
   .join('')}</tbody></table>`,
  );
  drawLiftChart(series, values, best);
  const at = series.find(x => x.d === liftPoint);
  byId('liftT').textContent = at
    ? `${formatDate(at.d)}　${kg(value(at.item))}${unit}　${setsLine(at.item.sets)}`
    : note + (series.length > 1 ? '点を押すと、その日のセットが出ます。大きい点が一番よかった日です。' : '');
}
function drawLiftChart(series, values, best) {
  const box = byId('liftW'),
    svg = byId('liftC'),
    V = box.clientWidth,
    H = 230;
  if (!V) return;
  const n = series.length,
    step = Math.max(58, V / Math.max(n, 5)),
    W = Math.max(V, n * step),
    lo = Math.min(...values),
    hi = Math.max(...values),
    x = i => step * i + step / 2,
    y = v => (hi > lo ? 175 - ((v - lo) / (hi - lo)) * 130 : 110);
  svg.style.width = W + 'px';
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  setHtml(
    svg,
    `<line x1="0" x2="${W}" y1="200" y2="200" stroke="var(--line)"/><path d="M${values.map((v, i) => x(i) + ' ' + y(v)).join('L')}" fill="none" stroke="var(--act)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${series
      .map(({ d }, i) => {
        const day = parseDate(d);
        return `<circle cx="${x(i)}" cy="${y(values[i])}" r="${i === best || d === liftPoint ? 8 : 5}" fill="var(--act)" stroke="var(--bg)" stroke-width="2"/><text x="${x(i)}" y="${y(values[i]) - 14}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--ink)">${kg(values[i])}</text><text x="${x(i)}" y="220" text-anchor="middle" font-size="13" fill="var(--sub)">${day.getMonth() + 1}/${day.getDate()}</text><rect data-liftpoint="${d}" x="${x(i) - step / 2}" y="0" width="${step}" height="${H}" fill="transparent"/>`;
      })
      .join('')}`,
  );
  // 種目を変えたときだけ、一番新しい日が見える位置にする
  const key = liftName + n;
  if (box.dataset.shown !== key) {
    box.dataset.shown = key;
    box.scrollLeft = W;
  }
}
document.addEventListener('click', e => {
  const d = e.target.dataset?.liftpoint;
  if (!d) return;
  liftPoint = liftPoint === d ? null : d;
  drawLiftGraph();
});

/* ---- 種目 ---- */
function drawLiftNames() {
  const all = [...liftNames(), ...doneLiftNames().filter(x => !liftNames().includes(x))],
    T = todayISO();
  setHtml(
    byId('liftN'),
    `<div>${all
      .map(name => {
        const series = liftSeries(name),
          last = series.at(-1);
        return `<div class="item row sp"><span class="grow200"><b>${escapeHtml(name)}</b><br><span class="s">${last ? `${agoText(daysBetween(last.d, T))}　最高 ${weightText(Math.max(...series.map(x => topWeight(x.item))))}` : 'まだ記録がありません'}</span></span><span class="nw"><button class="txt" data-liftrename="${escapeHtml(name)}">名前を変える</button>${liftNames().includes(name) ? `<button class="txt" data-lifthide="${escapeHtml(name)}">削除</button>` : ''}</span></div>`;
      })
      .join('')}</div><button class="go up12" data-act="liftnew">＋ 種目を足す</button>
 <p class="s up8">削除しても、記録したセットは消えません。</p>
 <h3 class="up18">重さのボタンの幅</h3><div class="seg">${LIFT_STEPS.map(x => `<button data-liftwidth="${x}" aria-pressed="${+x === liftStep()}">${x}kg</button>`).join('')}</div>`,
  );
}

/* ---- ほかの画面に出すもの ---- */
const liftSummaryHtml = d =>
  liftOf(d)
    .items.filter(hasSets)
    .map(x => {
      const last = lastLift(x.name, d);
      return `<span class="block"><b>${escapeHtml(x.name)}</b>　${setsLine(x.sets)}${last ? `<span class="s">　前回より ${liftChange(x, last.item)}</span>` : ''}</span>`;
    })
    .join('');
const liftHeadText = d => {
  const n = liftMinutes(d);
  return n ? '合計 ' + minutesText(n) : '';
};
/* 今日の画面。1回も記録していない間は出さない */
function liftHomeHtml() {
  const days = liftDays(),
    t = todayISO();
  if (!days.length) return '';
  const last = days.at(-1),
    ago = daysBetween(last, t);
  return `<button class="card w" data-liftopen="${t}"><span class="row sp"><b><span class="tag lift">筋トレ</span> ${ago > 0 ? `前回から ${ago}日` : '今日の記録'}</b><span class="s">${ago > 0 ? '開く' : liftHeadText(t)}</span></span><span class="s block up6">${liftOf(
    last,
  )
    .items.filter(hasSets)
    .map(x => escapeHtml(x.name) + ' ' + weightText(topWeight(x)))
    .join('　')}</span></button>`;
}

/* ---- 操作 ---- */
addView('weight', {
  tabs: [
    ['day', '記録', drawLiftDay],
    ['graph', '推移', drawLiftGraph],
    ['names', '種目', drawLiftNames],
  ],
  draw() {
    byId('liftbar').hidden = activeTabs.weight !== 'day';
    syncLiftClock();
  },
  leave() {
    clearInterval(liftClock);
    liftClock = 0;
  },
});
function openLiftDay(d) {
  liftDay = d;
  activeTabs.weight = 'day';
  showView('weight');
}
onClick('liftopen', d => openLiftDay(d === 'today' ? todayISO() : d));
const moveLiftDay = d => {
  liftDay = d;
  render();
};
byId('li-prev').onclick = () => moveLiftDay(dayAgo(1, liftDay));
byId('li-next').onclick = () => moveLiftDay(dayAgo(-1, liftDay));
byId('li-day').onchange = e => moveLiftDay(e.target.value || todayISO());
const lastRest = name => lastLift(name, '9999-12-31')?.item.rest || 180;
const addLiftItem = name =>
  saveLift(liftDay, { items: [...liftOf(liftDay).items, { name, rest: lastRest(name), sets: [] }] });
const askLiftName = (title, value, save) =>
  openForm(title, [['n', '種目の名前', 'text', 'ベンチプレス']], { n: value }, v =>
    v.n ? save(v.n) : '名前を入れてください',
  );
Object.assign(ACTIONS, {
  liftadd: () => {
    const used = liftOf(liftDay).items.map(x => x.name),
      rest = [...new Set([...liftNames(), ...doneLiftNames()])].filter(x => !used.includes(x));
    openOptions('種目を選ぶ', [
      { t: '新しい種目を書く', s: '選択肢にも残ります', f: () => ACTIONS.liftnew(addLiftItem) },
      ...rest.map(name => {
        const last = lastLift(name, dayAgo(-1, liftDay));
        return {
          t: name,
          s: last
            ? `${agoText(daysBetween(last.day, liftDay))}　${setsLine(last.item.sets)}`
            : 'まだ記録がありません',
          f: () => addLiftItem(name),
        };
      }),
    ]);
  },
  liftnew: then =>
    askLiftName('種目を足す', '', async name => {
      if (liftNames().includes(name) && typeof then !== 'function') return 'その種目はもうあります';
      const ok = liftNames().includes(name) || (await saveSettings({ liftNames: [...liftNames(), name] }));
      return ok && typeof then === 'function' ? then(name) : ok;
    }),
  liftcopy: () => {
    const before = liftDays()
      .filter(k => k < liftDay)
      .at(-1);
    saveLift(liftDay, {
      items: liftOf(before)
        .items.filter(hasSets)
        .map(x => ({ name: x.name, rest: x.rest, sets: [] })),
    });
  },
  liftstart: () => saveLift(liftDay, { start: Date.now(), end: null }),
  liftend: () => {
    if (timer) stopTimer();
    saveLift(liftDay, { end: Date.now() }).then(
      ok => ok && showToast('おつかれさまでした。合計 ' + minutesText(liftMinutes(liftDay))),
    );
  },
  liftresume: () => saveLift(liftDay, { end: null }),
  lifttime: () =>
    openForm(
      '合計時間',
      [['m', '分（空にすると自動にもどる）', 'num', '60']],
      { m: liftMinutes(liftDay) ?? '' },
      v => {
        const n = Math.round(parseNumber(v.m));
        if (v.m && !(n >= 0 && n < 1440)) return '分を数字で入れてください';
        return saveLift(liftDay, { min: v.m ? n : null });
      },
    ),
  liftclear: () => {
    const d = liftDay,
      n = liftOf(d).items.reduce((a, x) => a + x.sets.length, 0);
    openDialog(
      dialogHead(shortDate(d) + 'の筋トレを消しますか', 'やめる') +
        `<p style="margin:14px 0 18px">${liftOf(d).items.length}種目、${n}セットが消えます。</p><button class="go w100" id="liftx">消す</button>`,
    );
    byId('liftx').onclick = () => {
      dialogEl.close();
      deleteWithUndo(() => deleteDoc('lifts', d));
    };
  },
});
onClick('liftstep', v => {
  const [i, key, dir] = v.split('/'),
    now = draftOf(liftDay, +i);
  setDraft(
    liftDay,
    +i,
    key === 'w'
      ? { w: Math.max(0, Math.round((now.w + dir * liftStep()) * 100) / 100) }
      : { r: Math.max(1, now.r + +dir) },
  );
  render();
});
document.addEventListener('input', e => {
  const v = e.target.dataset?.liftinput;
  if (!v) return;
  const [i, key] = v.split('/'),
    x = parseNumber(e.target.value);
  if (x >= 0) setDraft(liftDay, +i, { [key]: key === 'r' ? Math.round(x) : x });
});
const isGoodSet = (w, r) => w >= 0 && w <= 1000 && r >= 1 && r <= 999;
onClick('liftrecord', async v => {
  const i = +v,
    d = liftDay,
    L = liftOf(d),
    x = L.items[i],
    id = d + '-' + i,
    w = parseNumber(byId('lw-' + id).value),
    r = Math.round(parseNumber(byId('lr-' + id).value));
  if (!isGoodSet(w, r)) return showToast('重さと回数を数字で入れてください（自重は 0kg）');
  document.activeElement?.blur?.();
  const at = Date.now(),
    today = d === todayISO(),
    before = lastLift(x.name, d)?.item,
    // 次のセットの最初の数字：前回の同じ番目のセット。今日の重さを変えていたら、今日の数字を続ける
    next = before?.sets[x.sets.length + 1],
    same = before?.sets[x.sets.length];
  liftDraft[d + '/' + i] = next && same && same.w === w ? { w: next.w, r: next.r } : { w, r };
  const ok = await saveLift(d, {
    items: L.items.map((y, k) => (k === i ? { ...y, sets: [...y.sets, { w, r, at }] } : y)),
    ...(today && !L.start && L.min == null && { start: at }),
    ...(today && L.end && { end: null }),
  });
  if (ok && today && x.rest) startTimer('rest', x.rest);
});
onClick('liftset', v => {
  const [i, k] = v.split('/').map(Number),
    s = liftOf(liftDay).items[i].sets[k];
  openForm(
    k + 1 + 'セット目',
    [
      ['w', '重さ（kg。自重は0）', 'num', '60'],
      ['r', '回数', 'num', '8'],
    ],
    { w: kg(s.w), r: s.r },
    f => {
      const w = parseNumber(f.w),
        r = Math.round(parseNumber(f.r));
      if (!isGoodSet(w, r)) return '重さと回数を数字で入れてください';
      return saveLiftItem(liftDay, i, {
        sets: liftOf(liftDay).items[i].sets.map((x, j) => (j === k ? { ...x, w, r } : x)),
      });
    },
  );
});
onClick('liftsetremove', v => {
  const [i, k] = v.split('/').map(Number);
  deleteWithUndo(() =>
    saveLiftItem(liftDay, i, { sets: liftOf(liftDay).items[i].sets.filter((_, j) => j !== k) }),
  );
});
onClick('liftitemremove', v => {
  const d = liftDay;
  // 番号がずれるので、この日の入力途中の数字は捨てる
  Object.keys(liftDraft).forEach(k => k.startsWith(d) && delete liftDraft[k]);
  deleteWithUndo(() => saveLift(d, { items: liftOf(d).items.filter((_, k) => k !== +v) }));
});
onClick('liftrest', v => {
  const i = +v,
    x = liftOf(liftDay).items[i];
  openForm(
    x.name + 'のレスト',
    [
      ['m', '分', 'num', '3'],
      ['s', '秒', 'num', '0'],
    ],
    { m: Math.floor(x.rest / 60), s: x.rest % 60 },
    f => {
      const sec = Math.round((parseNumber(f.m) || 0) * 60 + (parseNumber(f.s) || 0));
      if (!(sec >= 0 && sec <= 5999)) return '0秒〜99分で入れてください';
      return saveLiftItem(liftDay, i, { rest: sec });
    },
  );
});
onChange('liftmemo', (d, el) => el.value !== liftOf(d).memo && saveLift(d, { memo: el.value }));
onClick('liftgraph', name => {
  if (doneLiftNames().includes(name)) liftName = name;
  liftPoint = null;
  activeTabs.weight = 'graph';
  render();
  scrollTo(0, 0);
});
onClick('liftname', name => {
  liftName = name;
  liftPoint = null;
  render();
});
onClick('liftmetric', k => {
  liftMetric = k;
  render();
});
onClick('liftwidth', x => saveSettings({ liftStep: x }));
onClick('lifthide', name =>
  deleteWithUndo(() => saveSettings({ liftNames: liftNames().filter(x => x !== name) })),
);
/* 名前を変えると、これまでの記録の名前も一緒に変わる */
onClick('liftrename', old =>
  askLiftName('種目の名前', old, async name => {
    if (name === old) return true;
    if (liftNames().includes(name) || doneLiftNames().includes(name)) return 'その種目はもうあります';
    if (!(await saveSettings({ liftNames: liftNames().map(x => (x === old ? name : x)) }))) return false;
    for (const d of Object.keys(store.lifts))
      if (liftOf(d).items.some(x => x.name === old))
        await saveLift(d, { items: liftOf(d).items.map(x => (x.name === old ? { ...x, name } : x)) });
    if (liftName === old) liftName = name;
  }),
);

fileReady('weight.js', '2026-12-22g');
