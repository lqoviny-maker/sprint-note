'use strict';
/* route.js
 * ランニングのコース：線で描く、1kmごとの時間、ほかのアプリの記録（GPX）の読み込み、ポケットモード
 *
 * 記録するときは1つの文字にまとめる（runs の route）。区間を | で区切り、
 * 「r:緯度,経度,秒;差,差,差;…」の形。r は走り、w は歩き。緯度経度は10万倍した整数（約1m）。
 * 地図は使わないので通信しない。コースは端末の外へ送らない。
 */
const encodeRoute = segments =>
  segments
    .filter(s => s.p.length > 1)
    .map(s => {
      let before = [0, 0, 0];
      return (
        (s.k === 'walk' ? 'w:' : 'r:') +
        s.p
          .map(p => {
            const text = p.map((x, i) => x - before[i]).join(',');
            before = p;
            return text;
          })
          .join(';')
      );
    })
    .join('|');
function decodeRoute(text) {
  if (!text) return [];
  return String(text)
    .split('|')
    .map(part => {
      let now = [0, 0, 0];
      const p = part
        .slice(2)
        .split(';')
        .map(x => (now = x.split(',').map((d, i) => now[i] + Number(d))));
      return { k: part[0] === 'w' ? 'walk' : 'run', p };
    })
    .filter(s => s.p.length > 1 && s.p.every(p => p.length === 3 && p.every(isFinite)));
}
const pointMetres = (a, b) =>
  metresBetween({ lat: a[0] / 1e5, lon: a[1] / 1e5 }, { lat: b[0] / 1e5, lon: b[1] / 1e5 });
const routeKm = segments =>
  segments.reduce((sum, s) => sum + s.p.slice(1).reduce((a, p, i) => a + pointMetres(s.p[i], p), 0), 0) /
  1000;
/* 1kmを通過した所と、そのときの秒 */
function routeKilometres(segments) {
  const out = [];
  let metres = 0;
  for (const s of segments)
    s.p.slice(1).forEach((b, i) => {
      const a = s.p[i],
        d = pointMetres(a, b);
      while (d && metres + d >= (out.length + 1) * 1000) {
        const r = ((out.length + 1) * 1000 - metres) / d;
        out.push(a.map((x, k) => x + (b[k] - x) * r));
        if (out.length > 300) return;
      }
      metres += d;
    });
  return out;
}
/* その秒にいた場所 */
function routeAt(segments, sec) {
  let near = null;
  for (const s of segments)
    for (const p of s.p) if (!near || Math.abs(p[2] - sec) < Math.abs(near[2] - sec)) near = p;
  return near;
}
/* コースの形を線で描く。北が上 */
function routeSvg(segments, marks = [], live) {
  const all = segments.flatMap(s => s.p);
  if (all.length < 2) return '';
  const W = 340,
    P = 26,
    lat = all.map(p => p[0]),
    lon = all.map(p => p[1]),
    squeeze = Math.cos((((Math.min(...lat) + Math.max(...lat)) / 2e5) * Math.PI) / 180),
    w = (Math.max(...lon) - Math.min(...lon)) * squeeze,
    h = Math.max(...lat) - Math.min(...lat),
    scale = Math.min((W - P * 2) / Math.max(w, 30), 270 / Math.max(h, 30)),
    H = Math.max(110, h * scale + P * 2 + 14),
    left = (W - w * scale) / 2,
    top = (H - 14 - h * scale) / 2,
    xy = p => [left + (p[1] - Math.min(...lon)) * squeeze * scale, top + (Math.max(...lat) - p[0]) * scale],
    line = p =>
      'M' +
      p
        .map(x =>
          xy(x)
            .map(v => v.toFixed(1))
            .join(' '),
        )
        .join('L'),
    metre = scale / 1.1132, // 1mあたりの長さ
    ruler = [5000, 2000, 1000, 500, 200, 100, 50, 20].find(m => m * metre < W * 0.4) || 10,
    label = (x, y, text) =>
      `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)" stroke="var(--bg)" stroke-width="3" paint-order="stroke">${text}</text>`,
    [x0, y0] = xy(all[0]),
    [x1, y1] = xy(all.at(-1));
  return `<svg class="route" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="走ったコースの形">
 ${segments.map(s => `<path d="${line(s.p)}" fill="none" stroke="var(--act)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"${s.k === 'walk' ? ' stroke-dasharray="1 8"' : ''}/>`).join('')}
 ${routeKilometres(segments)
   .map((p, i) => {
     const [x, y] = xy(p);
     return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="var(--bg)" stroke="var(--act)" stroke-width="2"/>${label(x, y - 8, i + 1 + 'km')}`;
   })
   .join('')}
 ${marks
   .map(m => {
     const p = routeAt(segments, m.m * 60);
     if (!p) return '';
     const [x, y] = xy(p);
     return `<path d="M${x.toFixed(1)} ${(y - 7).toFixed(1)}l7 12h-14z" fill="var(--ink)" stroke="var(--bg)" stroke-width="1.5"/>${label(x, y + 18, m.m + '分')}`;
   })
   .join('')}
 <circle cx="${x0.toFixed(1)}" cy="${y0.toFixed(1)}" r="6.5" fill="var(--bg)" stroke="var(--ink)" stroke-width="3"/><circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="${live ? 8 : 6.5}" fill="${live ? 'var(--act)' : 'var(--ink)'}" stroke="var(--bg)" stroke-width="2"/>
 <path d="M8 ${H.toFixed(0) - 6}h${(ruler * metre).toFixed(1)}" stroke="var(--sub)" stroke-width="2"/><text x="8" y="${H.toFixed(0) - 11}" font-size="12" fill="var(--sub)">${ruler >= 1000 ? ruler / 1000 + 'km' : ruler + 'm'}</text></svg>`;
}
/* 記録の一覧の中で開く「コース」 */
function routeDetailsHtml(r) {
  const segments = decodeRoute(r.route);
  if (!segments.length) return '';
  const laps = routeKilometres(segments).map((p, i, l) => p[2] - (l[i - 1]?.[2] || segments[0].p[0][2]));
  return `<details class="fold" data-id="route-${r.id}"><summary>コースを見る</summary>${routeSvg(segments, r.marks)}<p class="s">白い丸が始め、黒い丸が終わり${segments.some(s => s.k === 'walk') ? '、点線は歩き' : ''}${r.marks.length ? '、三角はキツかった時点' : ''}。北が上です。</p>${
    laps.length
      ? `<table class="mtab"><thead><tr><th>区間</th><th>時間</th></tr></thead><tbody>${laps.map((s, i) => `<tr><td>${i}〜${i + 1}km</td><td>${clockText(s)}</td></tr>`).join('')}</tbody></table>`
      : ''
  }<button class="txt" data-routeremove="${r.id}">コースだけ消す</button></details>`;
}
onClick('routeremove', id =>
  deleteWithUndo(() => saveDoc('runs', id, { ...store.runs[id], route: '' }), 'コースを消しました'),
);

/* ---- ほかのアプリの記録（GPXファイル）を読む ---- */
/* 30秒ごとの速さから、走り・歩き・休憩を見積もる（m/秒） */
const kindBySpeed = v => (v < 0.4 ? 'rest' : v < 1.9 ? 'walk' : 'run');
function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) return null;
  const parts = [...doc.getElementsByTagNameNS('*', 'trkseg')].map(seg =>
    [...seg.getElementsByTagNameNS('*', 'trkpt')]
      .map(p => ({
        lat: +p.getAttribute('lat'),
        lon: +p.getAttribute('lon'),
        at: Date.parse(p.getElementsByTagNameNS('*', 'time')[0]?.textContent),
      }))
      .filter(p => p.lat && p.lon && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180),
  );
  const points = parts.flat();
  if (points.length < 2) return null;
  const timed = points.every(p => p.at > 0),
    start = timed ? points[0].at : 0,
    total = { run: 0, walk: 0, rest: 0 },
    route = [];
  for (const [n, part] of parts.entries()) {
    if (!part.length) continue;
    // 区切りの間（一時停止）は休憩
    const before = parts.slice(0, n).flat().at(-1);
    if (timed && before) total.rest += Math.max(0, part[0].at - before.at) / 1e3;
    const windows = [];
    if (timed)
      for (let i = 0; i < part.length - 1; ) {
        let j = i,
          m = 0;
        while (j < part.length - 1 && part[j].at - part[i].at < 3e4) m += metresBetween(part[j], part[++j]);
        const sec = (part[j].at - part[i].at) / 1e3,
          // ゆれで距離が伸びるので、止まっているかは端から端で見る
          straight = metresBetween(part[i], part[j]),
          k = sec ? (straight / sec < 0.3 && m / sec < 1 ? 'rest' : kindBySpeed(m / sec)) : 'run';
        total[k] += sec;
        windows.push([i, j, k]);
        i = j;
      }
    else windows.push([0, part.length - 1, 'run']);
    for (const [i, j, k] of windows) {
      if (k === 'rest') continue;
      const p = [];
      let last = null;
      for (let q = i; q <= j; q++) {
        if (last && q < j && metresBetween(last, part[q]) < 6) continue;
        last = part[q];
        p.push([
          Math.round(last.lat * 1e5),
          Math.round(last.lon * 1e5),
          timed ? Math.round((last.at - start) / 1e3) : 0,
        ]);
      }
      const tail = route.at(-1);
      if (tail && tail.k === k && tail.p.at(-1).join() === p[0].join()) tail.p.push(...p.slice(1));
      else route.push({ k, p });
    }
  }
  const sum = Object.values(total).reduce((a, b) => a + b, 0);
  return {
    date: timed ? toISODate(new Date(start)) : todayISO(),
    km: Math.round(routeKm(route) * 100) / 100,
    sec: Math.round(sum) || null,
    walk: Math.round(total.walk),
    rest: Math.round(total.rest),
    marks: [],
    route: encodeRoute(route),
  };
}
ACTIONS.jogimport = () => {
  openDialog(
    dialogHead('ほかのアプリの記録を読み込む') +
      `<p class="gap10">画面を消したまま走りたいときの方法です。GPXファイルを書き出せるアプリで計って、そのファイルを選びます。距離、時間、コースが入ります。</p><label>GPXファイル<input type="file" id="gpx"></label><p id="dlge" role="alert" style="color:var(--act)"></p>
 <h3>無料のアプリの例</h3><p class="s">「Open GPX Tracker」（App Store、広告なし、英語）。画面を消しても計れます。走り終わったら保存し、共有から「"ファイル"に保存」を選んでください。</p>`,
  );
  byId('gpx').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    let first = null;
    try {
      if (file.size < 4e7) first = parseGpx(await file.text());
    } catch (err) {
      logError('gpx', err);
    }
    if (!first || !first.km)
      return (byId('dlge').textContent = 'コースを読み取れませんでした。GPXファイルか確認してください');
    openJogForm(null, first);
  };
};

/* ---- ポケットモード ----
 * Webアプリは画面が消えると位置を受け取れない。画面をつけたまま真っ黒にし、
 * 触っても反応しないようにして、ポケットに入れたまま計れるようにする。 */
let pocketClock = 0,
  pocketHold = 0;
const pocketEl = document.createElement('div');
pocketEl.id = 'pocket';
pocketEl.hidden = true;
pocketEl.innerHTML =
  '<div id="pkI"><b id="pkT"></b><span id="pkK"></span><small id="pkN">長く押すと戻ります</small></div>';
document.body.append(pocketEl);
function drawPocket() {
  if (!jogRunning()) return closePocket();
  byId('pkT').textContent = clockText(jogTotals().all);
  byId('pkK').textContent = usesGps() ? (activeJog.km || 0).toFixed(2) + 'km' : '';
  // 同じ所が光り続けないように、少しずつ動かす
  const step = Math.floor(Date.now() / 2e4) % 8;
  byId('pkI').style.transform = `translateY(${(step - 4) * 26}px)`;
}
function closePocket() {
  clearInterval(pocketClock);
  clearTimeout(pocketHold);
  pocketEl.hidden = true;
  document.body.classList.toggle('running', jogScreen || !!workout);
  render();
}
ACTIONS.pocket = () => {
  if (!jogRunning()) return showToast('先に「スタート」を押してください');
  keepAwake(true);
  pocketEl.hidden = false;
  document.body.classList.add('running');
  clearInterval(pocketClock);
  pocketClock = setInterval(drawPocket, 1000);
  drawPocket();
};
const stopHold = () => {
  clearTimeout(pocketHold);
  byId('pkN').textContent = '長く押すと戻ります';
};
pocketEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  stopHold();
  // 指を1本で2秒押し続けたときだけ戻る。ポケットの中のこすれでは戻らない
  if (!e.isPrimary) return;
  byId('pkN').textContent = 'そのまま押し続けてください';
  pocketHold = setTimeout(closePocket, 2000);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach(name => pocketEl.addEventListener(name, stopHold));
['touchmove', 'contextmenu'].forEach(name =>
  pocketEl.addEventListener(name, e => e.preventDefault(), { passive: false }),
);

fileReady('route.js', '2026-12-23a');
