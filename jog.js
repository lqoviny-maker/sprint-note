'use strict';
/* jog.js
 * ランニング：その場で計る、あとから入れる、同じ距離の前回との差、推移のグラフ
 *
 * store.runs  1回1件。{ date, km 距離, sec 合計時間, walk 歩いた秒, rest 休んだ秒,
 *                      marks [{ m 何分の時点, t どうキツかったか }], hard 1〜10, text 内容, at }
 * 合計時間は、始めから終わりまで（歩き・休憩も入れた時間）。
 * 項目（走る・歩く・休憩など）ごとにスタート・ストップ・リセットがあり、押すまで始まらない。
 * 計測の途中は、閉じても続きから計れるように、端末（localStorage）に置く。位置そのものは残さない。
 */
const JOG_KEY = 'sprint-run';
const JOG_STATES = { run: '走る', walk: '歩く', rest: '休憩' };
const jogList = () =>
  listDocs('runs').sort((a, b) => a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0));
const kmText = x => String(Math.round(x * 100) / 100) + 'km';
/* 0.1km単位で同じなら、同じ距離とみなす（GPSの小さなずれを吸収する） */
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
const runSeconds = r => Math.max(0, r.sec - r.walk - r.rest);
/* 1kmあたりの時間。休憩は入れない */
const paceOf = r => (r.km > 0 ? (r.sec - r.rest) / r.km : 0);
const paceText = sec => clockText(sec) + '/km';
/* 同じ距離の、1つ前の記録 */
function previousJog(r) {
  const same = jogList().filter(x => distanceKey(x) === distanceKey(r)),
    i = same.findIndex(x => x.id === r.id);
  return i > 0 ? same[i - 1] : null;
}
function jogChange(r) {
  const before = previousJog(r);
  if (!before) return '';
  const diff = r.sec - before.sec;
  return `前回（${shortDate(before.date)}）${Math.round(diff) ? `より ${spanText(diff)} ${diff < 0 ? '速い' : '遅い'}` : 'と同じ'}`;
}
const isBestJog = r => {
  const same = jogList().filter(x => distanceKey(x) === distanceKey(r));
  return same.length > 1 && same.every(x => x.id === r.id || x.sec > r.sec);
};
const marksText = r => r.marks.map(x => `${x.m}分${x.t ? ' ' + x.t : ''}`).join('、');

/* ---- その場で計る ---- */
/* 計る項目。名前も数も自由に変えられる。k は、走り・歩き・休憩のどれとして数えるか */
const DEFAULT_JOG_ITEMS = [
  { id: 'run', n: '走る', k: 'run' },
  { id: 'walk', n: '歩く', k: 'walk' },
  { id: 'rest', n: '休憩', k: 'rest' },
];
const jogItems = () => {
  const l = (store.settings.main?.jogItems || []).filter(x => x?.id && x.n && JOG_STATES[x.k]);
  return l.length ? l : DEFAULT_JOG_ITEMS;
};
let activeJog = null; // { at 始めた時刻, times { 項目: { sec, from 動いていれば始めた時刻 } }, marks, km }
let jogClock = 0,
  jogWatch = null,
  jogPoint = null;
try {
  activeJog = JSON.parse(localStorage.getItem(JOG_KEY));
  // 前の版で計っている途中だったものは、止めた状態で引き継ぐ
  if (activeJog?.parts) {
    const times = {};
    activeJog.parts.forEach((x, i, l) => {
      const until = l[i + 1]?.at ?? activeJog.end ?? Date.now();
      times[x.k] = { sec: (times[x.k]?.sec || 0) + Math.max(0, until - x.at) / 1e3, from: null };
    });
    activeJog = { at: activeJog.parts[0].at, times, marks: activeJog.marks || [], km: activeJog.km || 0 };
  }
  if (!activeJog?.times) activeJog = null;
} catch (err) {
  logError('jog', err);
}
function keepJog() {
  try {
    if (activeJog) localStorage.setItem(JOG_KEY, JSON.stringify(activeJog));
    else localStorage.removeItem(JOG_KEY);
  } catch (err) {
    logError('jog', err);
  }
}
/* 時刻の差で数えるので、画面が消えていてもずれない */
const jogItemSeconds = id => {
  const x = activeJog?.times[id];
  return x ? x.sec + (x.from ? Math.max(0, Date.now() - x.from) / 1e3 : 0) : 0;
};
const runningJogItem = () => jogItems().find(x => activeJog?.times[x.id]?.from);
function jogTotals() {
  const o = { run: 0, walk: 0, rest: 0 };
  jogItems().forEach(x => (o[x.k] += jogItemSeconds(x.id)));
  return { ...o, all: o.run + o.walk + o.rest };
}
const canUseGps = () => IS_STANDALONE && !!navigator.geolocation;
const metresBetween = (a, b) => {
  const r = x => (x * Math.PI) / 180,
    h =
      Math.sin(r(b.lat - a.lat) / 2) ** 2 +
      Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 12742e3 * Math.asin(Math.sqrt(h));
};
function onJogPosition(p) {
  const item = runningJogItem();
  if (!item) return;
  jogGpsError = '';
  const now = { lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() };
  // 誤差が大きい位置は使わない
  if (p.coords.accuracy > 35) return;
  if (!jogPoint || item.k === 'rest') return void (jogPoint = now);
  const m = metresBetween(jogPoint, now),
    sec = (now.at - jogPoint.at) / 1e3;
  // 止まっているときの細かいゆれと、ありえない速さの飛びは数えない
  if (m < Math.max(8, p.coords.accuracy * 0.5)) return;
  if (sec > 0 && m / sec > 11) return void (jogPoint = now);
  const before = Math.floor(activeJog.km);
  activeJog.km += m / 1000;
  jogPoint = now;
  keepJog();
  if (Math.floor(activeJog.km) > before)
    speakText(`${Math.floor(activeJog.km)}キロ。${spanText(jogTotals().all)}`);
}
let jogGpsError = '';
const usesGps = () => canUseGps() && !!store.settings.main?.gps;
function startGps() {
  if (jogWatch != null || !canUseGps()) return;
  jogPoint = null;
  jogWatch = navigator.geolocation.watchPosition(
    onJogPosition,
    err => {
      if (!activeJog) return;
      jogGpsError =
        err.code === 1
          ? '位置情報が許可されていません。距離は終わったあとに入れてください'
          : '位置を読み取れません。空が見える所で続けてください';
      if (currentView === 'jog') render();
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
  );
}
function stopGps() {
  if (jogWatch != null) navigator.geolocation.clearWatch(jogWatch);
  jogWatch = null;
  jogPoint = null;
}
const jogRunning = () => !!runningJogItem();
function syncJogClock() {
  const needed = jogRunning() && currentView === 'jog' && activeTabs.jog === 'go' && !document.hidden;
  if (needed === !!jogClock) return;
  clearInterval(jogClock);
  jogClock = needed ? setInterval(drawJogDigits, 500) : 0;
}
function drawJogDigits() {
  if (!byId('jgT')) return;
  const t = jogTotals();
  byId('jgT').textContent = clockText(t.all);
  jogItems().forEach(
    x => byId('jg-' + x.id) && (byId('jg-' + x.id).textContent = clockText(jogItemSeconds(x.id))),
  );
  if (byId('jgK')) {
    const km = activeJog?.km || 0;
    byId('jgK').textContent = km.toFixed(2);
    byId('jgP').textContent = km > 0.05 ? clockText((t.run + t.walk) / km) : '--';
  }
}
function drawJogGo() {
  const last = jogList().at(-1),
    now = runningJogItem(),
    started = jogTotals().all > 0 || !!now,
    marks = activeJog?.marks || [];
  setHtml(
    byId('jogG'),
    `${
      started
        ? ''
        : `<div class="card soft"><b class="cltime">${last ? (last.date === todayISO() ? '今日走りました' : `前回から ${daysBetween(last.date, todayISO())}日`) : 'まだ記録がありません'}</b>${last ? `<p class="s m0">${shortDate(last.date)}　${kmText(last.km)}　${clockText(last.sec)}　${paceText(paceOf(last))}</p>` : '<p class="s m0">項目の「スタート」を押すと計り始めます。</p>'}</div>`
    }
 <div class="ck"><div class="s">${now ? escapeHtml(now.n) + '　計測中' : started ? 'ストップ中' : '合計時間'}</div><div id="jgT"></div></div>
 ${usesGps() ? `<div class="nums"><div>距離（km）<b id="jgK"></b></div><div>1kmあたり<b id="jgP"></b></div></div>${jogGpsError ? `<p class="warn">${jogGpsError}</p>` : ''}` : ''}
 <div>${jogItems()
   .map(x => {
     const on = now?.id === x.id,
       sec = jogItemSeconds(x.id);
     return `<div class="jrow ${on ? 'on' : ''}" data-id="jrow-${x.id}"><button class="txt" data-jogitem="${x.id}" aria-label="${escapeHtml(x.n)}を編集">${escapeHtml(x.n)}<small>編集</small></button><b id="jg-${x.id}"></b><button class="${on ? '' : 'go'}" data-jogtoggle="${x.id}">${on ? 'ストップ' : sec ? '再開' : 'スタート'}</button><button data-jogreset="${x.id}" ${sec || on ? '' : 'disabled'}>リセット</button></div>`;
   })
   .join('')}</div>
 <div class="row sp"><button class="txt" data-act="jogitemadd">＋ 項目を足す</button>${started ? '<button class="txt" data-act="jogresetall">全部リセット</button>' : ''}</div>
 ${
   started
     ? `<div class="row up6"><button class="bigbtn" style="flex:1" data-act="jogmark">今キツい</button><button class="txt" data-act="jogmarkadd">＋ 時点を足す</button></div>
 ${marks.map((x, i) => `<div class="item row sp" data-id="jmark-${i}"><span class="grow200"><b>${x.m}分</b>　${escapeHtml(x.t)}</span><span class="nw"><button class="txt" data-jogmarkedit="${i}">編集</button><button class="txt" data-jogmarkremove="${i}">削除</button></span></div>`).join('')}
 <button class="go w100 bigbtn up14" data-act="jogend">終えて保存する</button>
 <button class="txt up6" data-act="jogcancel">中止して消す</button>`
     : `${canUseGps() ? `<label class="chk up14"><input type="checkbox" data-joggps="1" ${store.settings.main?.gps ? 'checked' : ''}><span class="m0"><b>距離をGPSで計る</b><br><span class="s">画面をつけたままにすると、距離も数えます。画面を消している間は計れません。</span></span></label>` : ''}<button class="w100 up14" data-act="jogadd">走ったあとに入れる</button>`
 }`,
  );
  drawJogDigits();
  syncJogClock();
}
/* 動いている項目を止めて、そこまでの時間をためる */
function stopJogItem() {
  const x = runningJogItem();
  if (!x) return;
  activeJog.times[x.id] = { sec: jogItemSeconds(x.id), from: null };
  stopGps();
  keepJog();
  keepAwake(false);
}
function startJogItem(id) {
  // 同時に2つは動かない。別の項目が動いていたら、そちらを止める
  stopJogItem();
  activeJog ??= { at: Date.now(), times: {}, marks: [], km: 0 };
  activeJog.times[id] = { sec: activeJog.times[id]?.sec || 0, from: Date.now() };
  keepJog();
  unlockAudio();
  keepAwake(true);
  if (usesGps()) startGps();
}
/* 計測の途中の操作を、直後だけ元に戻せるようにする */
function changeJog(fn, message) {
  const before = JSON.stringify(activeJog);
  fn();
  if (activeJog && !activeJog.marks.length && !Object.values(activeJog.times).some(x => x.sec || x.from))
    activeJog = null;
  keepJog();
  render();
  showToast(message);
  clearTimeout(toastTimer);
  const b = document.createElement('button');
  b.textContent = '元に戻す';
  b.onclick = () => {
    stopJogItem();
    activeJog = JSON.parse(before);
    if (jogRunning()) {
      keepAwake(true);
      if (usesGps()) startGps();
    }
    keepJog();
    render();
    showToast('元に戻しました');
  };
  byId('toast').append(b);
  toastTimer = setTimeout(() => (byId('toast').hidden = true), 7000);
}
const forgetJogItem = id => {
  if (runningJogItem()?.id === id) stopJogItem();
  if (activeJog) delete activeJog.times[id];
};
onClick('jogtoggle', id => {
  if (runningJogItem()?.id === id) stopJogItem();
  else startJogItem(id);
  render();
});
onClick('jogreset', id =>
  changeJog(() => forgetJogItem(id), jogItems().find(x => x.id === id).n + 'を0にもどしました'),
);
function openJogItem(id) {
  const x = jogItems().find(y => y.id === id),
    sec = id ? Math.round(jogItemSeconds(id)) : 0;
  openForm(
    id ? '項目を編集' : '項目を足す',
    [
      ['n', '名前', 'text', 'ウォーミングアップ'],
      [
        'k',
        'どの時間に数えるか',
        'sel',
        [
          ['run', '走り'],
          ['walk', '歩き'],
          ['rest', '休憩'],
        ],
      ],
      ['m', '今の時間（分）', 'num', '0'],
      ['s', '（秒）', 'num', '0'],
    ],
    { n: x?.n, k: x?.k || 'run', m: Math.floor(sec / 60), s: sec % 60 },
    async v => {
      const time = Math.round((parseNumber(v.m) || 0) * 60 + (parseNumber(v.s) || 0));
      if (!v.n) return '名前を入れてください';
      if (!(time >= 0 && time < 864e2)) return '時間を数字で入れてください';
      const key = id || newId(),
        next = { id: key, n: v.n.slice(0, 20), k: v.k },
        list = jogItems();
      if (!(await saveSettings({ jogItems: id ? list.map(y => (y.id === id ? next : y)) : [...list, next] })))
        return false;
      if (time !== sec) {
        const running = runningJogItem()?.id === key;
        activeJog ??= { at: Date.now() - time * 1e3, times: {}, marks: [], km: 0 };
        activeJog.times[key] = { sec: time, from: running ? Date.now() : null };
        keepJog();
      }
      render();
    },
    id &&
      jogItems().length > 1 &&
      (() => {
        forgetJogItem(id);
        keepJog();
        saveSettings({ jogItems: jogItems().filter(y => y.id !== id) });
      }),
  );
}
onClick('jogitem', id => openJogItem(id));
function openJogMark(i) {
  const x = i == null ? { m: Math.round(jogTotals().all / 6) / 10, t: '' } : activeJog.marks[i];
  openForm(
    'キツかった時点',
    [
      ['m', '何分の時点', 'num', '12'],
      ['t', 'どうキツかったか', 'text', '息が上がった'],
    ],
    x,
    v => {
      const m = parseNumber(v.m);
      if (!(m >= 0 && m < 1440)) return '何分かを数字で入れてください';
      const mark = { m: Math.round(m * 10) / 10, t: v.t.slice(0, 100) };
      activeJog.marks = [...activeJog.marks.filter((_, k) => k !== i), mark].sort((a, b) => a.m - b.m);
      keepJog();
      render();
    },
  );
}
onClick('jogmarkedit', i => openJogMark(+i));
onClick('jogmarkremove', i => changeJog(() => activeJog.marks.splice(+i, 1), '削除しました'));
Object.assign(ACTIONS, {
  jogitemadd: () => openJogItem(),
  jogmarkadd: () => openJogMark(),
  jogresetall: () =>
    changeJog(() => {
      stopJogItem();
      activeJog.times = {};
      activeJog.marks = [];
      activeJog.km = 0;
    }, '全部0にもどしました'),
  jogmark: () => {
    const m = Math.round(jogTotals().all / 6) / 10;
    activeJog.marks.push({ m, t: '' });
    keepJog();
    render();
    showToast(m + '分の時点を残しました。「編集」で言葉も足せます');
  },
  jogend: () => {
    stopJogItem();
    render();
    const t = jogTotals();
    openJogForm(null, {
      date: toISODate(new Date(activeJog.at)),
      km: activeJog.km > 0.05 ? Math.round(activeJog.km * 100) / 100 : null,
      sec: Math.round(t.all),
      walk: Math.round(t.walk),
      rest: Math.round(t.rest),
      marks: activeJog.marks,
      // 自分で足した項目があるときだけ、項目ごとの時間も残す
      items: jogItems().some((x, i) => x.n !== DEFAULT_JOG_ITEMS[i]?.n)
        ? jogItems()
            .map(x => ({ n: x.n, sec: Math.round(jogItemSeconds(x.id)) }))
            .filter(x => x.sec)
        : [],
    });
  },
  jogcancel: () =>
    changeJog(() => {
      stopJogItem();
      activeJog = null;
    }, '計測を消しました'),
  jogadd: () => openJogForm(),
});
function clearJog() {
  stopGps();
  activeJog = null;
  keepJog();
  if (!workout) keepAwake(false);
  render();
}
onChange('joggps', (_, el) => saveSettings({ gps: el.checked }));

/* ---- 入力と編集 ---- */
/* 「12分 横腹が痛い」を1行ずつ読む */
function parseMarks(text) {
  const out = [];
  for (const line of String(text).normalize('NFKC').split('\n')) {
    if (!line.trim()) continue;
    const x = line.trim().match(/^(\d+(?:\.\d+)?)\s*分?(?:の時点|くらい|ごろ|頃|すぎ|過ぎ)?[\s、,:]*(.*)$/);
    if (!x) return line.trim();
    out.push({ m: +x[1], t: x[2].slice(0, 100) });
  }
  return out.sort((a, b) => a.m - b.m);
}
function openJogForm(id, first) {
  const o = id ? store.runs[id] : { date: todayISO(), marks: [], text: '', hard: null, ...first },
    minute = s => (s ? String(Math.round((s / 60) * 10) / 10) : '');
  openForm(
    id ? 'ランニングを編集' : 'ランニングを記録',
    [
      ['date', '日付', 'date'],
      ['km', '距離（km）', 'num', '5'],
      ['min', '合計時間（分）', 'num', '28'],
      ['s', '（秒）', 'num', '30'],
      ['walk', 'そのうち歩き（分）', 'num', '0'],
      ['rest', 'そのうち休憩（分）', 'num', '0'],
      ['marks', 'キツかった時点（1行に1つ）', 'area', '12分 息が上がった\n20分 横腹が痛い'],
      [
        'hard',
        '全体のキツさ',
        'sel',
        [['', '選ばない'], ...HARD_WORDS.slice(1).map((w, i) => [i + 1, i + 1 + '　' + w])],
      ],
      ['text', 'どんなランニングだったか', 'area', '河川敷を一定のペースで。最後の1kmだけ上げた'],
    ],
    {
      date: o.date,
      km: o.km ?? '',
      min: o.sec ? Math.floor(o.sec / 60) : '',
      s: o.sec ? o.sec % 60 : '',
      walk: minute(o.walk),
      rest: minute(o.rest),
      marks: o.marks.map(x => `${x.m}分${x.t ? ' ' + x.t : ''}`).join('\n'),
      hard: o.hard ?? '',
      text: o.text,
    },
    async v => {
      const km = parseNumber(v.km),
        sec = Math.round((parseNumber(v.min) || 0) * 60 + (parseNumber(v.s) || 0)),
        // 触っていない欄は、計った秒をそのまま使う
        part = k => (v[k] === minute(o[k]) ? o[k] || 0 : Math.round((parseNumber(v[k]) || 0) * 60)),
        walk = part('walk'),
        rest = part('rest'),
        marks = parseMarks(v.marks);
      if (!v.date) return '日付を入れてください';
      if (!(km > 0 && km <= 300)) return '距離をkmで入れてください（例 5、3.2）';
      if (!(sec > 0 && sec < 864e2)) return '合計時間を入れてください';
      if (!(walk >= 0 && rest >= 0 && walk + rest <= sec))
        return '歩きと休憩の合計が、合計時間より長くなっています';
      if (typeof marks === 'string')
        return `「${marks}」は、分の数字から書いてください（例 12分 息が上がった）`;
      if (marks.some(x => x.m * 60 > sec + 60)) return 'キツかった時点が、合計時間より後になっています';
      const key = id || newId(),
        saved = await saveDoc('runs', key, {
          ...(id ? o : {}),
          date: v.date,
          km: Math.round(km * 100) / 100,
          sec,
          walk,
          rest,
          marks,
          hard: v.hard ? +v.hard : null,
          text: v.text,
          // 時間を書き直したら、項目ごとの内訳は合わなくなるので外す
          items: sec === o.sec && walk === o.walk && rest === o.rest ? o.items || [] : [],
          at: o.at || Date.now(),
        });
      if (!saved) return false;
      if (first) clearJog();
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

/* ---- 記録の一覧 ---- */
/* 合計時間を1本の帯で見せ、キツかった時点に印を付ける */
const jogBar = r =>
  `<span class="jbar" aria-hidden="true"><i class="jr" style="flex:${runSeconds(r) || 0.001}"></i><i class="jw" style="flex:${r.walk}"></i><i class="jx" style="flex:${r.rest}"></i></span>${r.marks.length ? `<span class="jmark" aria-hidden="true">${r.marks.map(x => `<i style="left:${Math.min(100, ((x.m * 60) / r.sec) * 100)}%"></i>`).join('')}</span>` : ''}`;
const jogDetail = r =>
  [
    `走り ${spanText(runSeconds(r))}`,
    r.walk && `歩き ${spanText(r.walk)}`,
    r.rest && `休憩 ${spanText(r.rest)}`,
    r.hard && `キツさ ${r.hard}`,
  ]
    .filter(Boolean)
    .join('　') + (r.items?.length ? `（${r.items.map(x => x.n + ' ' + spanText(x.sec)).join('、')}）` : '');
const jogSummaryHtml = r =>
  `<span class="block"><b>${kmText(r.km)}</b>　${clockText(r.sec)}　<span class="s">${paceText(paceOf(r))}</span></span>${jogChange(r) ? `<span class="s block">${jogChange(r)}</span>` : ''}${r.text ? `<span class="prewrap block">${escapeHtml(r.text)}</span>` : ''}`;
function drawJogList() {
  const l = jogList().reverse(),
    week = l.filter(r => r.date >= dayAgo(6) && r.date <= todayISO()),
    month = l.filter(r => r.date >= dayAgo(27) && r.date <= todayISO()),
    sum = a => kmText(a.reduce((x, r) => x + r.km, 0));
  setHtml(
    byId('jogL'),
    `<button data-act="jogadd">＋ 走ったあとに入れる</button>${
      l.length
        ? `<div class="nums"><div>この7日<b>${sum(week)}</b></div><div>この4週間<b>${sum(month)}</b></div><div>回数（4週間）<b>${month.length}</b></div></div>${l
            .slice(0, 100)
            .map(
              r =>
                `<div class="item" data-id="${r.id}"><div class="row sp"><b>${shortDate(r.date)}</b><span class="nw"><button class="txt" data-joggraph="${distanceKey(r)}">推移</button><button class="txt" data-jogedit="${r.id}">編集</button><button class="txt" data-jogremove="${r.id}">削除</button></span></div>
 <div class="row jhead"><span class="t">${kmText(r.km)}</span><span class="t">${clockText(r.sec)}</span><span class="s">${paceText(paceOf(r))}</span>${isBestJog(r) ? '<span class="tag club">この距離で一番</span>' : ''}</div>
 ${jogChange(r) ? `<p class="liftup"><b>${jogChange(r)}</b></p>` : ''}${jogBar(r)}<p class="s m0">${escapeHtml(jogDetail(r))}</p>
 ${r.marks.length ? `<p class="up6 m0"><span class="s">キツかった時点</span>　${escapeHtml(marksText(r))}</p>` : ''}${r.text ? `<p class="up6 m0 prewrap">${escapeHtml(r.text)}</p>` : ''}</div>`,
            )
            .join('')}`
        : '<p class="empty up14">まだランニングの記録がありません。</p>'
    }`,
  );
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
    // 距離がちがうと合計時間では比べられないので、「すべて」は1kmあたりだけにする
    pace = every || jogMetric === 'pace',
    l = every ? all : all.filter(r => distanceKey(r) === jogDistance),
    value = pace ? paceOf : r => r.sec,
    values = l.map(value),
    best = values.indexOf(Math.min(...values)),
    last = l.at(-1),
    change = x => (Math.round(x) ? `${spanText(x)} ${x < 0 ? '速い' : '遅い'}` : '同じ'),
    fig = (label, text) => `<div>${label}<b class="mid">${text}</b></div>`;
  setHtml(
    byId('jogC'),
    `<div class="seg"><button data-jogdistance="" aria-pressed="${every}">すべて</button>${keys.map(k => `<button data-jogdistance="${k}" aria-pressed="${k === jogDistance}">${+k}km</button>`).join('')}</div>
 ${every ? '' : `<div class="seg up10"><button data-jogmetric="sec" aria-pressed="${!pace}">合計時間</button><button data-jogmetric="pace" aria-pressed="${pace}">1kmあたり</button></div>`}
 <div class="nums">${fig('一番速い', clockText(values[best]))}${l.length > 1 ? fig('前回から', change(values.at(-1) - values.at(-2))) + fig('最初から', change(values.at(-1) - values[0])) : ''}</div>
 <div id="jogW" class="trend"><svg id="jogS" role="img" aria-label="ランニングの${pace ? '1kmあたりの時間' : '合計時間'}の線グラフ"></svg></div><p id="jogT" class="s" aria-live="polite"></p>`,
  );
  drawTrend(byId('jogW'), byId('jogS'), {
    points: l.map((r, i) => ({ id: r.id, date: r.date, value: values[i], label: clockText(values[i]) })),
    best,
    picked: jogPicked,
    attribute: 'jogpoint',
    lowerIsBetter: true,
    key: jogDistance + l.length,
  });
  const r = l.find(x => x.id === jogPicked);
  byId('jogT').textContent = r
    ? `${formatDate(r.date)}　${kmText(r.km)}　${clockText(r.sec)}（${paceText(paceOf(r))}）　${jogDetail(r)}${r.marks.length ? '　キツかった時点：' + marksText(r) : ''}`
    : `上にいくほど速い記録です。${pace ? '1kmあたりは、休憩を除いた時間です。' : '歩きと休憩も入れた時間です。'}${l.length > 1 ? '点を押すと、その日の内容が出ます。' : '同じ距離をもう一度走ると、線でつながります。'}`;
}
document.addEventListener('click', e => {
  const id = e.target.dataset?.jogpoint;
  if (!id) return;
  jogPicked = jogPicked === id ? null : id;
  drawJogGraph();
});

/* ---- ほかの画面 ---- */
const jogDays = () => [...new Set(listDocs('runs').map(r => r.date))];
const jogDayHtml = d =>
  jogList()
    .filter(r => r.date === d)
    .map(jogSummaryHtml)
    .join('');
function jogHomeHtml() {
  if (jogTotals().all > 0)
    return `<button class="card w" data-jogopen="go"><span class="row sp"><b><span class="tag run">ランニング</span> ${jogRunning() ? '計測中' : 'ストップ中'}</b><span class="s">開く</span></span></button>`;
  const last = jogList().at(-1);
  if (!last) return '';
  const ago = daysBetween(last.date, todayISO());
  return `<button class="card w" data-jogopen="${ago > 0 ? 'go' : 'list'}"><span class="row sp"><b><span class="tag run">ランニング</span> ${ago > 0 ? `前回から ${ago}日` : '今日の記録'}</b><span class="s">開く</span></span><span class="s block up6">${kmText(last.km)}　${clockText(last.sec)}　${paceText(paceOf(last))}</span></button>`;
}
addView('jog', {
  tabs: [
    ['go', '計る', drawJogGo],
    ['list', '記録', drawJogList],
    ['graph', '推移', drawJogGraph],
  ],
  draw: syncJogClock,
  leave() {
    clearInterval(jogClock);
    jogClock = 0;
  },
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
document.addEventListener('visibilitychange', () => {
  syncJogClock();
  if (document.hidden || !jogRunning()) return;
  keepAwake(true);
  drawJogDigits();
});
/* 計測の途中で閉じていたときは、続きから計る */
onStart(() => {
  if (!jogRunning()) return;
  keepAwake(true);
  if (usesGps()) startGps();
});

fileReady('jog.js', '2026-12-22j');
