'use strict';
/* jog.js
 * ランニング：距離と時間の記録、同じ距離の前回との差、推移のグラフ
 *
 * store.runs  1回1件。{ date, km 距離, sec 時間, hard 1〜10, text 内容, at }
 */
const jogList = () =>
  listDocs('runs').sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0));
const kmText = x => String(Math.round(x * 100) / 100) + 'km';
/* 0.1km単位で同じなら、同じ距離とみなす */
const distanceKey = r => (Math.round(r.km * 10) / 10).toFixed(1);
const clockText = sec => {
  const s = Math.max(0, Math.round(sec)),
    h = Math.floor(s / 3600);
  return (h ? h + ':' + pad2(Math.floor((s % 3600) / 60)) : Math.floor(s / 60)) + ':' + pad2(s % 60);
};
const spanText = sec => {
  const s = Math.round(Math.abs(sec)),
    m = Math.floor(s / 60);
  return (m ? m + '分' : '') + (s % 60 || !m ? (s % 60) + '秒' : '');
};
/* 1kmあたりの時間 */
const paceOf = r => r.sec / r.km;
const paceText = sec => clockText(sec) + '/km';
const sameDistance = r => jogList().filter(x => distanceKey(x) === distanceKey(r));
const fasterText = diff => (Math.round(diff) ? `${spanText(diff)} ${diff < 0 ? '速い' : '遅い'}` : '同じ');
/* 同じ距離の、1つ前の記録との差 */
function jogChange(r) {
  const same = sameDistance(r),
    before = same[same.findIndex(x => x.id === r.id) - 1];
  if (!before) return '';
  const diff = r.sec - before.sec;
  return `前回（${shortDate(before.date)}）${Math.round(diff) ? `より ${fasterText(diff)}` : 'と同じ'}`;
}
const isBestJog = r => {
  const same = sameDistance(r);
  return same.length > 1 && same.every(x => x.id === r.id || x.sec > r.sec);
};

/* ---- 入力と編集 ---- */
function openJogForm(id, first) {
  const o = id ? store.runs[id] : { date: todayISO(), text: '', hard: null, ...first };
  openForm(
    id ? 'ランニングを編集' : 'ランニングを記録',
    [
      ['date', '日付', 'date'],
      ['km', '距離（km）', 'num', '5'],
      ['min', '時間（分）', 'num', '28'],
      ['s', '（秒）', 'num', '30'],
      [
        'hard',
        'キツさ',
        'sel',
        [['', '選ばない'], ...HARD_WORDS.slice(1).map((w, i) => [i + 1, i + 1 + '　' + w])],
      ],
      ['text', 'メモ', 'area', '河川敷を一定のペースで。最後の1kmだけ上げた'],
    ],
    {
      date: o.date,
      km: o.km ?? '',
      min: o.sec ? Math.floor(o.sec / 60) : '',
      s: o.sec ? o.sec % 60 : '',
      hard: o.hard ?? '',
      text: o.text,
    },
    async v => {
      const km = parseNumber(v.km),
        sec = Math.round((parseNumber(v.min) || 0) * 60 + (parseNumber(v.s) || 0));
      if (!v.date) return '日付を入れてください';
      if (!(km > 0 && km <= 300)) return '距離をkmで入れてください（例 5、3.2）';
      if (!(sec > 0 && sec < 864e2)) return '時間を入れてください';
      const key = id || newId(),
        saved = await saveDoc('runs', key, {
          ...(id ? o : {}),
          date: v.date,
          km: Math.round(km * 100) / 100,
          sec,
          hard: v.hard ? +v.hard : null,
          text: v.text,
          at: o.at || Date.now(),
        });
      if (!saved) return false;
      const r = { ...store.runs[key], id: key };
      jogDistance = distanceKey(r);
      showToast(jogChange(r) || '保存しました');
      if (!id) {
        activeTabs.jog = 'list';
        showView('jog');
      }
    },
    id && (() => deleteDoc('runs', id)),
  );
}
ACTIONS.jogadd = () => openJogForm();

/* ---- 記録の一覧 ---- */
const jogSummaryHtml = r =>
  `<span class="block"><b>${kmText(r.km)}</b>　${clockText(r.sec)}　<span class="s">${paceText(paceOf(r))}</span></span>${jogChange(r) ? `<span class="s block">${jogChange(r)}</span>` : ''}${r.text ? `<span class="prewrap block">${escapeHtml(r.text)}</span>` : ''}`;
function drawJogList() {
  const l = jogList().reverse(),
    week = l.filter(r => r.date >= dayAgo(6) && r.date <= todayISO()),
    month = l.filter(r => r.date >= dayAgo(27) && r.date <= todayISO()),
    sum = a => kmText(a.reduce((x, r) => x + r.km, 0));
  setHtml(
    byId('jogL'),
    `<button class="go" data-act="jogadd">＋ ランニングを記録</button>${
      l.length
        ? `<div class="nums"><div>この7日<b>${sum(week)}</b></div><div>この4週間<b>${sum(month)}</b></div><div>回数（4週間）<b>${month.length}</b></div></div>${l.slice(0, 100).map(jogRecordHtml).join('')}`
        : '<p class="empty up14">まだランニングの記録がありません。</p>'
    }`,
  );
}
/* 1回分。押すとメモと操作が開く */
function jogRecordHtml(r) {
  const change = jogChange(r);
  return `<details class="jrec" data-id="${r.id}"><summary><span class="row sp"><b>${shortDate(r.date)}</b><span class="s">${paceText(paceOf(r))}</span></span><span class="row jhead"><span class="t">${kmText(r.km)}</span><span class="t">${clockText(r.sec)}</span>${isBestJog(r) ? '<span class="tag club">この距離で一番</span>' : ''}</span>${change ? `<span class="liftup block"><b>${change}</b></span>` : ''}</summary>
 ${r.hard ? `<p class="s m0">キツさ ${r.hard}　${HARD_WORDS[r.hard] || ''}</p>` : ''}${r.text ? `<p class="up6 m0 prewrap">${escapeHtml(r.text)}</p>` : ''}
 <div class="row"><button class="txt" data-joggraph="${distanceKey(r)}">推移</button><button class="txt" data-jogedit="${r.id}">編集</button><button class="txt" data-jogremove="${r.id}">削除</button></div></details>`;
}

/* ---- 推移 ---- */
let jogDistance = null, // '' はすべての距離
  jogMetric = 'sec',
  jogPicked = null;
function drawJogGraph() {
  const all = jogList(),
    keys = [...new Set(all.map(distanceKey))].sort((a, b) => a - b);
  if (!all.length) {
    setHtml(byId('jogC'), '<p class="empty">記録すると、同じ距離のタイムの推移が線グラフになります。</p>');
    return;
  }
  if (jogDistance !== '' && !keys.includes(jogDistance)) jogDistance = distanceKey(all.at(-1));
  const every = jogDistance === '',
    // 距離がちがうと時間では比べられないので、「すべて」は1kmあたりだけにする
    pace = every || jogMetric === 'pace',
    l = every ? all : all.filter(r => distanceKey(r) === jogDistance),
    values = l.map(pace ? paceOf : r => r.sec),
    best = values.indexOf(Math.min(...values)),
    fig = (label, text) => `<div>${label}<b class="mid">${text}</b></div>`;
  setHtml(
    byId('jogC'),
    `<div class="seg"><button data-jogdistance="" aria-pressed="${every}">すべて</button>${keys.map(k => `<button data-jogdistance="${k}" aria-pressed="${k === jogDistance}">${+k}km</button>`).join('')}</div>
 ${every ? '' : `<div class="seg up10"><button data-jogmetric="sec" aria-pressed="${!pace}">時間</button><button data-jogmetric="pace" aria-pressed="${pace}">1kmあたり</button></div>`}
 <div class="nums">${fig('一番速い', clockText(values[best]))}${l.length > 1 ? fig('前回から', fasterText(values.at(-1) - values.at(-2))) + fig('最初から', fasterText(values.at(-1) - values[0])) : ''}</div>
 <div id="jogW" class="trend"><svg id="jogS" role="img" aria-label="ランニングの${pace ? '1kmあたりの時間' : '時間'}の線グラフ"></svg></div><p id="jogT" class="s" aria-live="polite"></p>`,
  );
  drawTrend(byId('jogW'), byId('jogS'), {
    points: l.map((r, i) => ({ id: r.id, date: r.date, value: values[i], label: clockText(values[i]) })),
    best,
    picked: jogPicked,
    attribute: 'jogpoint',
    lowerIsBetter: true,
    key: jogDistance + l.length + (pace ? 'pace' : 'sec'),
  });
  const r = l.find(x => x.id === jogPicked);
  byId('jogT').textContent = r
    ? `${formatDate(r.date)}　${kmText(r.km)}　${clockText(r.sec)}　${paceText(paceOf(r))}${r.text ? '　' + r.text : ''}`
    : `上にいくほど速い記録です。${l.length > 1 ? '点を押すと、その日の内容が出ます。' : '同じ距離をもう一度走ると、線でつながります。'}`;
}
document.addEventListener('click', e => {
  const id = e.target.dataset?.jogpoint;
  if (!id) return;
  jogPicked = jogPicked === id ? null : id;
  drawJogGraph();
});

/* ---- ほかの画面 ---- */
const jogDayHtml = d =>
  jogList()
    .filter(r => r.date === d)
    .map(jogSummaryHtml)
    .join('');
function jogHomeHtml() {
  const last = jogList().at(-1);
  if (!last) return '';
  const ago = daysBetween(last.date, todayISO());
  return `<button class="card w" data-jogopen="list"><span class="row sp"><b><span class="tag run">ランニング</span> ${ago > 0 ? `前回から ${ago}日` : '今日の記録'}</b><span class="s">開く</span></span><span class="s block up6">${kmText(last.km)}　${clockText(last.sec)}　${paceText(paceOf(last))}</span></button>`;
}
addView('jog', {
  tabs: [
    ['list', '一覧', drawJogList],
    ['graph', '推移', drawJogGraph],
  ],
});
onClick('jogopen', tab => {
  activeTabs.jog = tab;
  showView('jog');
});
onClick('jogedit', id => openJogForm(id));
onClick('jogremove', id => deleteWithUndo(() => deleteDoc('runs', id)));
onClick('joggraph', key => {
  jogDistance = key;
  jogPicked = null;
  activeTabs.jog = 'graph';
  render();
  scrollTo(0, 0);
});
onClick('jogdistance', key => {
  jogDistance = key;
  jogPicked = null;
  render();
});
onClick('jogmetric', k => {
  jogMetric = k;
  render();
});

fileReady('jog.js', '1.28');
