// sw.js  オフラインで開くための係
// ・保存した分をすぐ出し、電波があれば裏で新しいファイルを確認する
// ・1つでも読めないファイルがあるときは入れ替えない（古い版と新しい版が混ざらない）
// ・アプリを開いたときと、ほかのアプリから戻ったときに確かめる。確認は15分に1回まで（会場などで開くたびに通信しないように）。設定の「更新を確かめる」ならすぐ確認する
// ・ファイルを足したときだけ、下の FILES に名前を足す。中身の更新では、ここは変えなくてよい
const APP = 'spnote-open-app-v1';
const FONTS = 'spnote-open-fonts-v1';
const CHECKED = 'last-check'; // 最後に更新を確かめた時刻
const FILES = [
  './',
  'index.html',
  'style.css',
  'base.js',
  'schema.js',
  'texts.js',
  'theory.js',
  'parse.js',
  'dialogs.js',
  'files.js',
  'backup.js',
  'records.js',
  'runs.js',
  'season.js',
  'training.js',
  'sections.js',
  'condition.js',
  'timer.js',
  'video.js',
  'clips.js',
  'meet.js',
  'club.js',
  'drawer.js',
  'diary.js',
  'plan.js',
  'menulist.js',
  'weight.js',
  'jog.js',
  'look.js',
  'sheet.js',
  'share.js',
  'app.js',
  'manifest.json',
  'icon.png',
  'icon-round.png',
];

const fetchAll = mode =>
  Promise.all(
    FILES.map(async name => {
      const res = await fetch(new Request(name, { cache: mode }));
      if (!res.ok) throw Error(name + ' を読めません（' + res.status + '）');
      return [name, res];
    }),
  );

let replaced = false; // 前の版の上から入れ替えたか
self.addEventListener('install', e => {
  e.waitUntil(
    fetchAll('reload')
      .then(async list => {
        const cache = await caches.open(APP);
        replaced = !!(await cache.match('index.html'));
        await Promise.all(list.map(([name, res]) => cache.put(name, res)));
        await cache.put(CHECKED, new Response(String(Date.now())));
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', e => {
  // 同じGitHubアカウントに置いた別アプリの保存分には触らない
  e.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys.filter(k => k.startsWith('spnote-open-') && k !== APP && k !== FONTS).map(k => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim())
      .then(async () => {
        // 開いている画面は前の版のままなので、反映を勧める
        if (replaced) for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage('updated');
      }),
  );
});

function sameBytes(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a),
    y = new Uint8Array(b);
  return x.every((v, i) => v === y[i]);
}

// 全部そろって読めたときだけ、まとめて入れ替える
const INTERVAL = 9e5;
async function update(now) {
  const cache = await caches.open(APP);
  const last = Number(await (await cache.match(CHECKED))?.text()) || 0;
  if (!now && Date.now() - last < INTERVAL) return;
  const list = await fetchAll('no-cache');
  await cache.put(CHECKED, new Response(String(Date.now())));
  let changed = false;
  for (const [name, res] of list) {
    const old = await cache.match(name);
    if (!old || !sameBytes(await old.arrayBuffer(), await res.clone().arrayBuffer())) changed = true;
  }
  if (!changed) return false;
  await Promise.all(list.map(([name, res]) => cache.put(name, res)));
  for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage('updated');
  return true;
}
self.addEventListener('message', e => {
  if (e.data === 'quiet') return e.waitUntil(update().catch(() => {}));
  if (e.data !== 'check') return;
  e.waitUntil(
    update(true)
      .then(changed => changed || e.source.postMessage('latest'))
      .catch(() => e.source.postMessage('offline')),
  );
});

// ブラウザが中身を覚えたままにしないようにする（更新の直後に、古いファイルと新しいファイルが混ざるのを防ぐ）
function fresh(res) {
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // フォント：一度読んだら次から通信しない
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.open(FONTS).then(async cache => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  const opening = req.mode === 'navigate';
  e.respondWith(
    caches.open(APP).then(async cache => {
      const hit = await cache.match(opening ? 'index.html' : req, { ignoreSearch: true });
      if (hit) return fresh(hit);
      const res = await fetch(req);
      // PDFを読む部品は大きいので、最初は読まない。1度使ったら、次から電波がなくても使える
      if (res.ok && /\/pdf(?:worker)?\.mjs$|\/pdfdata\.json$/.test(url.pathname)) cache.put(req, res.clone());
      return res;
    }),
  );
  if (opening) e.waitUntil(update().catch(() => {}));
});
