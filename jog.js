'use strict';
/* jog.js
 * ランニング：その場で計る、あとから入れる、同じ距離の前回との差、推移のグラフ
 *
 * store.runs  1回1件。{ date, km 距離, sec 合計時間, walk 歩いた秒, rest 休んだ秒,
 *                      marks [{ m 何分の時点, t どうキツかったか }], hard 1〜10, text 内容, at }
 * 合計時間は、始めから終わりまで（歩き・休憩も入れた時間）。
 * 項目（走る・歩く・休憩など）ごとにスタート・ストップ・リセットがあり、押すまで始まらない。
 * 計測の途中は、閉じても続きから計れるように、端末（localStorage）に置く。コースは route.js が線にする。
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
/* 合計の出し方。どれを大きく出し、前回との比較やグラフに使うかは、自分で選ぶ */
const JOG_SUMS = [
  ['all', '全部', ['run', 'walk', 'rest']],
  ['move', '走り＋歩き', ['run', 'walk']],
  ['runrest', '走り＋休憩', ['run', 'rest']],
  ['run', '走りだけ', ['run']],
];
const jogSumKey = () =>
  JOG_SUMS.some(x => x[0] === store.settings.main?.jogSum) ? store.settings.main.jogSum : 'all';
const jogSumRow = key => JOG_SUMS.find(x => x[0] === key);
const jogSumName = () => jogSumRow(jogSumKey())[1];
/* o は { run, walk, rest } の秒 */
const addUp = (o, key) => jogSumRow(key)[2].reduce((a, k) => a + o[k], 0);
const jogParts = r => ({ run: runSeconds(r), walk: r.walk, rest: r.rest });
const sumOf = (r, key = jogSumKey()) => addUp(jogParts(r), key);
/* 選んだ合計。全部以外のときは、何の合計かを添える */
const sumText = r => clockText(sumOf(r)) + (jogSumKey() === 'all' ? '' : `（${jogSumName()}）`);
const jogSumButtons = () =>
  `<div class="seg">${JOG_SUMS.map(([k, t]) => `<button data-jogsum="${k}" aria-pressed="${k === jogSumKey()}">${t}</button>`).join('')}</div>`;
onClick('jogsum', k => saveSettings({ jogSum: k }));
/* 1kmあたりの時間。休憩は入れない */
const paceOf = r => (r.km > 0 ? (r.sec - r.rest) / r.km : 0);
const paceText = sec => clockText(sec) + '/km';
/* 比べられる記録：同じ距離で、選んだ時間が0でないもの */
const comparableJogs = (r, key) =>
  jogList().filter(x => distanceKey(x) === distanceKey(r) && sumOf(x, key) > 0);
/* 同じ距離の、1つ前の記録 */
function previousJog(r, key = jogSumKey()) {
  const same = comparableJogs(r, key),
    i = same.findIndex(x => x.id === r.id);
  return i > 0 ? same[i - 1] : null;
}
const fasterText = diff => (Math.round(diff) ? `${spanText(diff)} ${diff < 0 ? '速い' : '遅い'}` : '同じ');
function jogChange(r) {
  const before = previousJog(r);
  if (!before) return '';
  const diff = sumOf(r) - sumOf(before);
  return `前回（${shortDate(before.date)}）${Math.round(diff) ? `より ${fasterText(diff)}` : 'と同じ'}`;
}
const isBestJog = r => {
  const same = comparableJogs(r, jogSumKey());
  return same.length > 1 && sumOf(r) > 0 && same.every(x => x.id === r.id || sumOf(x) > sumOf(r));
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
let activeJog = null; // { at 始めた時刻, times { 項目: { sec, from 動いていれば始めた時刻 } }, marks, km, route [{ k, id, p }] }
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
  if (!jogPoint || item.k === 'rest') {
    jogPoint = now;
    jogJoined = false;
    return;
  }
  const m = metresBetween(jogPoint, now),
    sec = (now.at - jogPoint.at) / 1e3;
  // 止まっているときの細かいゆれと、ありえない速さの飛びは数えない
  if (m < Math.max(8, p.coords.accuracy * 0.5)) return;
  if (sec > 0 && m / sec > 11) {
    jogPoint = now;
    jogJoined = false;
    return;
  }
  const before = Math.floor(activeJog.km);
  activeJog.km += m / 1000;
  addRoutePoint(item, jogPoint, now);
  jogPoint = now;
  keepJog();
  if (Math.floor(activeJog.km) > before)
    speakText(`${Math.floor(activeJog.km)}キロ。${spanText(jogTotals().all)}`);
}
/* 同じ項目で続いている間は1本の線。切れたら新しい線にする */
let jogJoined = false;
function addRoutePoint(item, from, to) {
  const route = (activeJog.route ??= []),
    t = Math.round(jogTotals().all),
    point = (p, sec) => [Math.round(p.lat * 1e5), Math.round(p.lon * 1e5), sec],
    tail = route.at(-1);
  if (jogJoined && tail?.id === item.id) tail.p.push(point(to, t));
  else {
    const start = Math.max(0, t - Math.round((to.at - from.at) / 1e3));
    route.push({ k: item.k, id: item.id, p: [point(from, start), point(to, t)] });
  }
  jogJoined = true;
}
const isScreenHeld = () => !!screenLock && !screenLock.released;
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
      render();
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
/* 計測画面（画面いっぱい）を開いているか。閉じても計測は続く */
let jogScreen = false;
function syncJogClock() {
  const needed =
    jogRunning() && (jogScreen || (currentView === 'jog' && activeTabs.jog === 'go')) && !document.hidden;
  if (needed === !!jogClock) return;
  clearInterval(jogClock);
  jogClock = needed ? setInterval(drawJogDigits, 500) : 0;
}
function drawJogDigits() {
  const t = jogTotals();
  if (byId('jgT0')) byId('jgT0').textContent = clockText(t.all);
  if (!byId('jgT')) return;
  byId('jgT').textContent = clockText(jogItemSeconds(shownJogItem().id));
  if (byId('jgA')) byId('jgA').textContent = clockText(addUp(t, jogSumKey()));
  if (byId('jgK')) {
    const km = activeJog?.km || 0;
    byId('jgK').textContent = km.toFixed(2);
    byId('jgP').textContent = km > 0.05 ? clockText((t.run + t.walk) / km) : '--';
  }
}
const isJogStarted = () => jogTotals().all > 0 || jogRunning();
/* 「計る」のページ：始める前の準備と、計測画面への入口 */
function drawJogGo() {
  const last = jogList().at(-1),
    now = runningJogItem();
  setHtml(
    byId('jogG'),
    isJogStarted()
      ? `<div class="card soft"><b class="cltime">${now ? escapeHtml(now.n) + '　計測中' : 'ストップ中'}　<span id="jgT0"></span></b><p class="s m0">計測画面を閉じていても、時間は進みます。</p></div>
 <button class="go w100 bigbtn up14" data-act="jogopen">計測画面を開く</button>`
      : `<div class="card soft"><b class="cltime">${last ? (last.date === todayISO() ? '今日走りました' : `前回から ${daysBetween(last.date, todayISO())}日`) : 'まだ記録がありません'}</b>${last ? `<p class="s m0">${shortDate(last.date)}　${kmText(last.km)}　${sumText(last)}　${paceText(paceOf(last))}</p>` : '<p class="s m0">スタートを押すと、計測画面に切り替わります。</p>'}</div>
 <button class="go w100 jogstart up14" data-jogtoggle="${jogItems()[0].id}">スタート<small class="block">${escapeHtml(jogItems()[0].n)}から始める</small></button>
 ${
   jogItems().length > 1
     ? `<div class="seg up10">${jogItems()
         .slice(1)
         .map(x => `<button data-jogtoggle="${x.id}">${escapeHtml(x.n)}から始める</button>`)
         .join('')}</div>`
     : ''
 }
 ${canUseGps() ? `<label class="chk up14"><input type="checkbox" data-joggps="1" ${store.settings.main?.gps ? 'checked' : ''}><span class="m0"><b>距離とコースをGPSで計る</b><br><span class="s">画面を消すと計れないので、走る間は「ポケットモード」を使ってください。コースはこの端末の中だけに残ります。</span></span></label>` : ''}
 <button class="w100 up14" data-act="jogadd">走ったあとに入れる</button><button class="w100 up10" data-act="jogimport">ほかのアプリの記録を読み込む</button>`,
  );
  drawJogDigits();
  syncJogClock();
}
/* 計測画面：スタートを押すと画面いっぱいに開く */
function drawJogScreen() {
  const el = byId('jr');
  if (el.hidden === jogScreen) {
    el.hidden = !jogScreen;
    el.scrollTop = 0;
    document.body.classList.toggle('running', jogScreen || !!workout);
  }
  if (!jogScreen) {
    if (el.firstChild) setHtml(el, '');
    return;
  }
  const now = runningJogItem(),
    x = shownJogItem(),
    on = now?.id === x.id,
    sec = jogItemSeconds(x.id),
    started = isJogStarted(),
    marks = activeJog?.marks || [];
  el.classList.toggle('sun', !!store.settings.main?.sun);
  // 走りながら使うので、出すのは「時間・ストップ・リセット」を中心にし、ほかは「その他」にまとめる
  setHtml(
    el,
    `<div class="row sp"><button class="txt" data-act="jogclose">× 閉じる</button><button class="txt" data-act="jogmore">その他</button></div>
 <div class="seg jtabs">${jogItems()
   .map(y => `<button data-jogshow="${y.id}" aria-pressed="${y.id === x.id}">${escapeHtml(y.n)}</button>`)
   .join('')}</div>
 <div class="jmain"><div class="s">${on ? '計測中' : now ? escapeHtml(now.n) + 'を計測中' : sec ? 'ストップ中' : 'スタートを押すと始まります'}</div><div id="jgT"></div>
 <div class="jsub"><button class="txt" data-act="jogsum">${jogSumName() === '全部' ? '合計' : jogSumName()} <b id="jgA"></b> ▾</button>${usesGps() ? '<span><b id="jgK"></b> km</span><span><b id="jgP"></b> /km</span>' : ''}</div>
 ${marks.length ? `<p class="s m0">キツかった　${marks.map(m => m.m + '分').join('、')}</p>` : ''}
 ${usesGps() && (jogGpsError || (now && !isScreenHeld())) ? `<p class="s up6 m0">${jogGpsError || '画面が消えると距離を計れません。iPhoneの自動ロックを「なし」にしてください'}</p>` : ''}</div>
 <button class="main jbig" data-jogtoggle="${x.id}">${on ? 'ストップ' : sec ? '再開' : 'スタート'}</button>
 <button class="jbig" data-jogreset="${x.id}" ${sec || on ? '' : 'disabled'}>リセット</button>
 <div class="g"><button class="bigbtn" data-act="jogmark" ${started ? '' : 'disabled'}>今キツい</button><button class="bigbtn" data-act="pocket" ${now ? '' : 'disabled'}>ポケットモード</button></div>
 <div class="jend"><button class="txt" data-act="jogend" ${started ? '' : 'disabled'}>終えて保存</button></div>`,
  );
  drawJogDigits();
  syncJogClock();
}
/* 計測画面で大きく出している項目。選んだだけでは始まらない */
let jogShown = null;
const shownJogItem = () => jogItems().find(x => x.id === jogShown) || runningJogItem() || jogItems()[0];
onClick('jogshow', id => {
  jogShown = id;
  render();
});
/* 計測中の合計を、4通りとも見せて選ぶ */
ACTIONS.jogsum = () => {
  const t = jogTotals();
  openOptions(
    'どの合計を出しますか',
    JOG_SUMS.map(([k, name]) => ({
      t: (k === jogSumKey() ? '✓ ' : '') + name + '　' + clockText(addUp(t, k)),
      s: k === 'all' ? '走り＋歩き＋休憩' : k === 'run' ? '歩きと休憩を入れない' : '',
      f: () => saveSettings({ jogSum: k }),
    })),
  );
};
ACTIONS.jogmore = () => {
  const started = isJogStarted(),
    marks = activeJog?.marks || [];
  openOptions(
    'その他',
    [
      {
        t: 'キツかった時点を足す',
        s: '何分の時点か、どうキツかったか',
        f: () => openJogMark(),
        hide: !started,
      },
      ...marks.map((m, i) => ({
        t: m.m + '分' + (m.t ? '　' + m.t : ''),
        s: '直す・削除する',
        f: () => openJogMark(i),
      })),
      { h: '項目' },
      ...jogItems().map(x => ({
        t: x.n + '　' + clockText(jogItemSeconds(x.id)),
        s: '名前や時間を直す・削除する',
        f: () => openJogItem(x.id),
      })),
      { t: '＋ 項目を足す', s: '流し、ウォーミングアップなど', f: () => openJogItem() },
      { h: '画面と音' },
      {
        t: store.settings.main?.sun ? '屋外表示をやめる' : '屋外表示にする',
        s: '白地に黒だけの、日なたで見やすい色',
        f: ACTIONS.outdoor,
      },
      { t: '音を切りかえる', s: '今は「' + SOUND_MODES[soundMode()] + '」', f: ACTIONS.sound },
      { t: 'ここまでのコース', s: '走った道の形を見る', f: showLiveRoute, hide: !activeJog?.route?.length },
      { h: '計測', hide: !started },
      { t: '全部リセット', s: '全部の項目を0にもどす', f: ACTIONS.jogresetall, hide: !started },
      { t: '中止して消す', s: '保存せずに計測をやめる', f: ACTIONS.jogcancel, hide: !started },
    ].filter(x => !x.hide),
  );
};
const showLiveRoute = () =>
  openDialog(dialogHead('ここまでのコース') + routeSvg(activeJog.route, activeJog.marks, true));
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
  // 同時に2つは動かない。別の項目が動いていたら、そちらを止める（走る⇔歩くは、線も距離もつなげる）
  const joined = runningJogItem() && runningJogItem().k !== 'rest' ? jogPoint : null;
  stopJogItem();
  jogShown = id;
  activeJog ??= { at: Date.now(), times: {}, marks: [], km: 0 };
  activeJog.times[id] = { sec: activeJog.times[id]?.sec || 0, from: Date.now() };
  keepJog();
  unlockAudio();
  keepAwake(true).then(render);
  if (usesGps()) startGps();
  jogPoint = joined;
}
/* 計測の途中の操作を、直後だけ元に戻せるようにする */
function changeJog(fn, message) {
  const before = JSON.stringify(activeJog),
    wasOpen = jogScreen;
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
    jogScreen = wasOpen;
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
  if (!activeJog) return;
  delete activeJog.times[id];
  if (!activeJog.route?.some(s => s.id === id)) return;
  activeJog.route = activeJog.route.filter(s => s.id !== id);
  activeJog.km = routeKm(activeJog.route);
};
onClick('jogtoggle', id => {
  if (runningJogItem()?.id === id) stopJogItem();
  else {
    startJogItem(id);
    jogScreen = true;
  }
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
    i != null && (() => changeJog(() => activeJog.marks.splice(i, 1), '削除しました')),
  );
}
Object.assign(ACTIONS, {
  jogresetall: () =>
    changeJog(() => {
      stopJogItem();
      activeJog.times = {};
      activeJog.marks = [];
      activeJog.km = 0;
      activeJog.route = [];
    }, '全部0にもどしました'),
  jogmark: () => {
    const m = Math.round(jogTotals().all / 6) / 10;
    activeJog.marks.push({ m, t: '' });
    keepJog();
    render();
    showToast(m + '分の時点を残しました。「その他」で言葉も足せます');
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
      route: encodeRoute(activeJog.route || []),
      live: true,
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
      jogScreen = false;
    }, '計測を消しました'),
  jogopen: () => {
    jogScreen = true;
    render();
  },
  // 閉じても計測は続く。「今日」と「ランニング」から戻れる
  jogclose: () => {
    jogScreen = false;
    render();
    if (jogRunning()) showToast('計測は続いています');
  },
  jogadd: () => openJogForm(),
});
function clearJog() {
  stopGps();
  jogScreen = false;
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
          route: o.route || '',
          // 時間を書き直したら、項目ごとの内訳は合わなくなるので外す
          items: sec === o.sec && walk === o.walk && rest === o.rest ? o.items || [] : [],
          at: o.at || Date.now(),
        });
      if (!saved) return false;
      if (first?.live) clearJog();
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
  `<span class="block"><b>${kmText(r.km)}</b>　${sumText(r)}　<span class="s">${paceText(paceOf(r))}</span></span>${jogChange(r) ? `<span class="s block">${jogChange(r)}</span>` : ''}${r.text ? `<span class="prewrap block">${escapeHtml(r.text)}</span>` : ''}`;
function drawJogList() {
  const l = jogList().reverse(),
    week = l.filter(r => r.date >= dayAgo(6) && r.date <= todayISO()),
    month = l.filter(r => r.date >= dayAgo(27) && r.date <= todayISO()),
    sum = a => kmText(a.reduce((x, r) => x + r.km, 0));
  setHtml(
    byId('jogL'),
    `<div class="row"><button data-act="jogadd">＋ 走ったあとに入れる</button><button data-act="jogimport">読み込む（GPX）</button></div>${
      l.length
        ? `<h3 class="up18">どの時間で見るか</h3>${jogSumButtons()}
 <div class="nums"><div>この7日<b>${sum(week)}</b></div><div>この4週間<b>${sum(month)}</b></div><div>回数（4週間）<b>${month.length}</b></div></div>
 <details class="fold jfold" data-id="jogsums"><summary>これまでの合計時間　<b>${clockText(l.reduce((a, r) => a + sumOf(r), 0))}</b></summary>${jogTotalsTable(
   [
     ['7日', week],
     ['4週間', month],
     ['これまで', l],
   ],
 )}</details>
 ${l.slice(0, 100).map(jogRecordHtml).join('')}`
        : '<p class="empty up14">まだランニングの記録がありません。</p>'
    }`,
  );
}
/* 期間ごとの、4通りの合計時間と、歩き・休憩だけの合計 */
const jogTotalsTable = spans =>
  `<table class="mtab jtab"><thead><tr><th></th>${spans.map(x => `<th>${x[0]}</th>`).join('')}</tr></thead><tbody>${[
    ...JOG_SUMS.map(([k, name]) => [name, r => sumOf(r, k)]),
    ['歩きだけ', r => r.walk],
    ['休憩だけ', r => r.rest],
  ]
    .map(
      ([name, value]) =>
        `<tr><td>${name}</td>${spans.map(x => `<td>${clockText(x[1].reduce((a, r) => a + value(r), 0))}</td>`).join('')}</tr>`,
    )
    .join(
      '',
    )}<tr><td>距離</td>${spans.map(x => `<td>${kmText(x[1].reduce((a, r) => a + r.km, 0))}</td>`).join('')}</tr></tbody></table>`;
/* 1回分。ふだんは距離と時間だけ、押すとくわしい中身が開く */
function jogRecordHtml(r) {
  const change = jogChange(r);
  return `<details class="jrec" data-id="${r.id}"><summary><span class="row sp"><b>${shortDate(r.date)}</b><span class="s">${paceText(paceOf(r))}</span></span><span class="row jhead"><span class="t">${kmText(r.km)}</span><span class="t">${clockText(sumOf(r))}</span>${isBestJog(r) ? '<span class="tag club">この距離で一番</span>' : ''}</span>${change ? `<span class="liftup block"><b>${change}</b></span>` : ''}</summary>
 <table class="mtab"><thead><tr><th>合計時間</th><th></th><th>前回から</th></tr></thead><tbody>${JOG_SUMS.map(
   ([k, name]) => {
     const before = previousJog(r, k);
     return `<tr><td>${name}</td><td><b>${clockText(sumOf(r, k))}</b></td><td>${before && sumOf(r, k) ? fasterText(sumOf(r, k) - sumOf(before, k)) : ''}</td></tr>`;
   },
 ).join('')}</tbody></table>
 ${jogBar(r)}<p class="s m0">${escapeHtml(jogDetail(r))}</p><p class="s m0">1kmあたり ${clockText(paceOf(r))}（休憩を除く）</p>
 ${r.marks.length ? `<p class="up6 m0"><span class="s">キツかった時点</span>　${escapeHtml(marksText(r))}</p>` : ''}${r.text ? `<p class="up6 m0 prewrap">${escapeHtml(r.text)}</p>` : ''}${routeDetailsHtml(r)}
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
    // 距離がちがうと合計時間では比べられないので、「すべて」は1kmあたりだけにする
    pace = every || jogMetric === 'pace',
    chosen = every ? all : all.filter(r => distanceKey(r) === jogDistance),
    value = pace ? paceOf : r => sumOf(r),
    l = chosen.filter(r => value(r) > 0),
    values = l.map(value),
    best = values.indexOf(Math.min(...values)),
    change = fasterText,
    fig = (label, text) => `<div>${label}<b class="mid">${text}</b></div>`;
  setHtml(
    byId('jogC'),
    `<div class="seg"><button data-jogdistance="" aria-pressed="${every}">すべて</button>${keys.map(k => `<button data-jogdistance="${k}" aria-pressed="${k === jogDistance}">${+k}km</button>`).join('')}</div>
 ${every ? '' : `<div class="seg up10"><button data-jogmetric="sec" aria-pressed="${!pace}">合計時間</button><button data-jogmetric="pace" aria-pressed="${pace}">1kmあたり</button></div>${pace ? '' : `<div class="up10">${jogSumButtons()}</div>`}`}
 ${l.length ? '' : '<p class="empty up14">この時間の記録はまだありません。</p>'}<div class="nums" ${l.length ? '' : 'hidden'}>${fig('一番速い', clockText(values[best]))}${l.length > 1 ? fig('前回から', change(values.at(-1) - values.at(-2))) + fig('最初から', change(values.at(-1) - values[0])) : ''}</div>
 <div id="jogW" class="trend"><svg id="jogS" role="img" aria-label="ランニングの${pace ? '1kmあたりの時間' : '合計時間'}の線グラフ"></svg></div><p id="jogT" class="s" aria-live="polite"></p>`,
  );
  if (!l.length) return;
  drawTrend(byId('jogW'), byId('jogS'), {
    points: l.map((r, i) => ({ id: r.id, date: r.date, value: values[i], label: clockText(values[i]) })),
    best,
    picked: jogPicked,
    attribute: 'jogpoint',
    lowerIsBetter: true,
    key: jogDistance + l.length + (pace ? 'pace' : jogSumKey()),
  });
  const r = l.find(x => x.id === jogPicked);
  byId('jogT').textContent = r
    ? `${formatDate(r.date)}　${kmText(r.km)}　${sumText(r)}　${paceText(paceOf(r))}　${jogDetail(r)}${r.marks.length ? '　キツかった時点：' + marksText(r) : ''}`
    : `上にいくほど速い記録です。${pace ? '1kmあたりは、休憩を除いた時間です。' : `「${jogSumName()}」の時間です。`}${l.length > 1 ? '点を押すと、その日の内容が出ます。' : '同じ距離をもう一度走ると、線でつながります。'}`;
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
    return `<button class="card w" data-act="jogopen"><span class="row sp"><b><span class="tag run">ランニング</span> ${jogRunning() ? '計測中' : 'ストップ中'}</b><span class="s">開く</span></span></button>`;
  const last = jogList().at(-1);
  if (!last) return '';
  const ago = daysBetween(last.date, todayISO());
  return `<button class="card w" data-jogopen="${ago > 0 ? 'go' : 'list'}"><span class="row sp"><b><span class="tag run">ランニング</span> ${ago > 0 ? `前回から ${ago}日` : '今日の記録'}</b><span class="s">開く</span></span><span class="s block up6">${kmText(last.km)}　${sumText(last)}　${paceText(paceOf(last))}</span></button>`;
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
  jogScreen = true;
  keepAwake(true);
  if (usesGps()) startGps();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && jogScreen && !dialogEl.open && pocketEl.hidden) ACTIONS.jogclose();
});

fileReady('jog.js', '2026-12-23c');
