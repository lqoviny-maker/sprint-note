// sw.js  オフラインで開くための係
// ・保存した分をすぐ出し、電波があれば裏で新しいファイルを確認する
// ・1つでも読めないファイルがあるときは入れ替えない（古い版と新しい版が混ざらない）
// ・ファイルを足したときだけ、下の FILES に名前を足す。中身の更新では、ここは変えなくてよい
const APP = 'sprint-note-app-v2';
const FONTS = 'sprint-note-fonts-v1';
const FILES = [
  './',
  'index.html',
  'style.css',
  'base.js',
  'schema.js',
  'texts.js',
  'dialogs.js',
  'records.js',
  'training.js',
  'condition.js',
  'timer.js',
  'video.js',
  'meet.js',
  'club.js',
  'menulist.js',
  'weight.js',
  'jog.js',
  'route.js',
  'look.js',
  'sheet.js',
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

self.addEventListener('install', e => {
  e.waitUntil(
    fetchAll('reload')
      .then(async list => {
        const cache = await caches.open(APP);
        await Promise.all(list.map(([name, res]) => cache.put(name, res)));
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', e => {
  // 同じGitHubアカウントの別アプリ（マイカレなど）の保存分には触らない
  e.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(
          keys.filter(k => k.startsWith('sprint-note-') && k !== APP && k !== FONTS).map(k => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// 全部そろって読めたときだけ、まとめて入れ替える
async function update() {
  const list = await fetchAll('no-cache');
  const cache = await caches.open(APP);
  let changed = false;
  for (const [name, res] of list) {
    const old = await cache.match(name);
    if (!old || (await old.text()) !== (await res.clone().text())) changed = true;
  }
  if (!changed) return;
  await Promise.all(list.map(([name, res]) => cache.put(name, res)));
  for (const page of await self.clients.matchAll({ type: 'window' })) page.postMessage('updated');
}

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
      return hit ? fresh(hit) : fetch(req);
    }),
  );
  if (opening) e.waitUntil(update().catch(() => {}));
});
