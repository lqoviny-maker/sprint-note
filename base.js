'use strict';
/* base.js
 * 共通の道具：日付、保存、元に戻す、画面の描き直し、ボタンの受付
 */
const byId = i => document.getElementById(i);
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad2 = n => String(n).padStart(2, '0');
const toISODate = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const todayISO = () => toISODate(new Date());
const parseDate = s => {
  const [a, b, c] = String(s).split('-').map(Number);
  return new Date(a, b - 1, c);
};
const dayAgo = (n, from) => {
  const d = from ? parseDate(from) : new Date();
  d.setDate(d.getDate() - n);
  return toISODate(d);
};
const formatDate = s => {
  const d = parseDate(s);
  return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
};
const parseNumber = s => parseFloat(String(s).normalize('NFKC').replace(/[−‐–—]/g, '-').replace(',', '.'));
/* 使う人だけが出す機能。設定で選ぶまでは、中身を記録してある人にだけ出す */
const OPTIONAL_FEATURES = { club: ['club', 'clubslots', 'plans'], lift: ['lifts'], jog: ['runs'] };
const isFeatureOn = k => {
  if (!OPTIONAL_FEATURES[k]) return true;
  const { feat, off } = store.settings.main || {};
  if (off?.includes(k)) return feat?.[k] ?? false;
  // 前の版の「メニュー作成」だけを使っていた人にも、チーム練習を出す
  if (k === 'club' && feat?.club == null && feat?.plan) return true;
  return feat?.[k] ?? OPTIONAL_FEATURES[k].some(c => Object.keys(store[c]).length > 0);
};
/* ---- 保存 ---- */
const store = {
  records: {},
  cues: {},
  sessions: {},
  drills: {},
  settings: {},
  measures: {},
  meets: {},
  races: {},
  gear: {},
  marks: {},
  check: {},
  sets: {},
  notes: {},
  stills: {},
  club: {},
  clubslots: {},
  lifts: {},
  runs: {},
  plans: {},
};
let booted = false,
  currentEvent = '100',
  currentDay = todayISO(),
  currentView = 'home',
  selectedRecordId = null,
  toastTimer;
/* 不具合の記録：捨てずに残し、設定から見られるようにする（直近30件、端末の中だけ） */
/* 保存名は、すべて APP_KEY から始める。
 * 同じ GitHub アカウントに別のアプリを置いても、データが混ざらないようにするため。公開後は変えない */
const APP_KEY = 'spnote-open';
const ERROR_LOG_KEY = APP_KEY + '-log';
function logError(where, e) {
  console.error('[sprint]', where, e);
  if (['wake', 'voice', 'beep'].includes(where)) return;
  try {
    const l = JSON.parse(localStorage.getItem(ERROR_LOG_KEY) || '[]');
    l.push({
      t: new Date().toISOString(),
      where,
      m: [e?.code, e?.name, e?.message || (typeof e === 'string' ? e : '')].filter(Boolean).join(' '),
    });
    localStorage.setItem(ERROR_LOG_KEY, JSON.stringify(l.slice(-30)));
  } catch (e2) {
    console.error(e2);
  }
}
addEventListener('error', e => logError('画面', e.error || e.message));
addEventListener('unhandledrejection', e => logError('処理', e.reason));
const STORAGE_KEY = APP_KEY;
let indexedDb = null;
const indexedDbRequest = (m, f) =>
  new Promise((ok, ng) => {
    const t = indexedDb.transaction('kv', m),
      q = f(t.objectStore('kv'));
    t.oncomplete = () => ok(q.result);
    t.onerror = t.onabort = () => ng(t.error);
  });
/* ---- 端末の中の保存 ----
 * 全体を1つの文字（S）で持ち、書くたびに番号（R）を1つ増やす。
 * 番号が自分の知っているものと違えば、別のタブが書いたということなので、
 * 先にそれを読み込み、自分の変更だけを重ねてから書く。上書きで消えることがない。
 *
 * 残した場面の画像は大きいので、S には入れず「I:番号」に1枚ずつ置く。記録を1つ直すたびに書き直さないため。
 * S の中では img を '@' と書いておく。画像と S は必ず同じ1回の書き込みで残すので、片方だけになることはない */
const REVISION_KEY = APP_KEY + '-rev';
let localRevision = 0;
let unsavedChanges = []; // [種類, 番号, 中身（消したときは null）]
const tabChannel = window.BroadcastChannel ? new BroadcastChannel(APP_KEY) : null;
const IMAGE_KEY = 'I:',
  IMAGE_ELSEWHERE = '@';
const savedImages = new Map(); // 番号 → 端末に残し終えた画像
const localJson = () => JSON.stringify({ version: SCHEMA_VERSION, ...store });
/* 画像を除いた S の中身 */
const localJsonWithoutImages = () =>
  JSON.stringify({
    version: SCHEMA_VERSION,
    ...store,
    stills: Object.fromEntries(Object.entries(store.stills).map(([id, x]) => [id, { ...x, img: IMAGE_ELSEWHERE }])),
  });
/* まだ手元にない画像を読む。読めなかったものは '@' のまま残し、記録は消さない */
let imagesLoading = null;
function loadImages() {
  const ids = Object.keys(store.stills).filter(id => store.stills[id].img === IMAGE_ELSEWHERE);
  if (!indexedDb || !ids.length) return imagesLoading || Promise.resolve();
  const run = (async () => {
    let found = 0;
    for (const id of ids) {
      const img = await indexedDbRequest('readonly', o => o.get(IMAGE_KEY + id));
      if (typeof img !== 'string' || store.stills[id]?.img !== IMAGE_ELSEWHERE) continue;
      store.stills[id] = { ...store.stills[id], img };
      savedImages.set(id, img);
      found++;
    }
    if (found) render();
  })().catch(err => logError('場面の画像', err));
  imagesLoading = run;
  return run;
}
/* 消した場面の画像を、次に開いたときに片付ける（「元に戻す」のために、すぐには消さない） */
async function cleanUpImages() {
  if (!indexedDb) return;
  for (const k of await indexedDbRequest('readonly', o => o.getAllKeys())) {
    if (typeof k !== 'string' || !k.startsWith(IMAGE_KEY)) continue;
    const id = k.slice(IMAGE_KEY.length),
      made = parseInt(id.slice(0, 8), 36); // newId の前半は作った時刻
    if (!store.stills[id] && made < Date.now() - 864e5) await indexedDbRequest('readwrite', o => o.delete(k));
  }
}
/* 計算の結果を覚えておくための番号。中身が変わるたびに増える */
let storeTick = 0;
const openIndexedDb = () =>
  new Promise((ok, ng) => {
    const q = indexedDB.open(APP_KEY, 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => ng(q.error);
  });
let brokenText = ''; // 読めなかった記録の文字
async function loadLocal() {
  let raw = null;
  try {
    indexedDb = await openIndexedDb();
    navigator.storage?.persist?.().catch(() => {});
    raw = await indexedDbRequest('readonly', o => o.get('S'));
    localRevision = (await indexedDbRequest('readonly', o => o.get('R'))) || 0;
  } catch (err) {
    logError('load', err);
    indexedDb = null;
  }
  if (!raw) {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!indexedDb) localRevision = +localStorage.getItem(REVISION_KEY) || 0;
  }
  if (!raw) return false;
  let bad;
  try {
    bad = adoptLocal(raw);
  } catch (err) {
    // 文字そのものが壊れていて読めない。このあとの保存で上書きされる前に、別の名前で取っておく
    logError('記録が読めない', err);
    brokenText = raw;
    try {
      if (indexedDb) await indexedDbRequest('readwrite', o => o.put(raw, 'S-broken'));
      else localStorage.setItem(STORAGE_KEY + '-broken', raw);
    } catch (err2) {
      logError('壊れた記録の控え', err2);
    }
    return false;
  }
  loadImages();
  // 前に読めなくなったことがある端末では、画像や写真を片付けない（取り戻すときに要る）
  if (!bad) return !(indexedDb && (await indexedDbRequest('readonly', o => o.getKey('S-broken')).catch(() => 0)));
  // 使えない件を外したときは、元の文字を別に取っておく
  logError('データの形', bad + '件を読み込めませんでした。元のデータは残してあります');
  if (indexedDb) await indexedDbRequest('readwrite', o => o.put(raw, 'S-original')).catch(() => {});
  return false; // 読めないものがあった日は、写真の片付けをしない
}
/* 保存してある文字を読み込み、まだ保存していない自分の変更を重ねる。戻り値は使えなかった件数 */
function adoptLocal(raw) {
  const saved = JSON.parse(raw);
  const data = migrateData(saved, saved.version);
  const known = store.stills; // 手元にある画像は、読み直さずに使う
  let badCount = 0;
  for (const c in store) {
    const { good, bad } = normalizeCollection(c, data[c]);
    store[c] = good;
    badCount += bad;
  }
  for (const [c, id, doc] of unsavedChanges)
    if (doc) store[c][id] = doc;
    else delete store[c][id];
  for (const [id, x] of Object.entries(store.stills))
    if (x.img === IMAGE_ELSEWHERE && known[id] && known[id].img !== IMAGE_ELSEWHERE) store.stills[id] = { ...x, img: known[id].img };
  storeTick++;
  return badCount;
}
/* 別のタブが書いていたら読み直す */
async function refreshLocal() {
  if (!booted) return;
  try {
    const revision = indexedDb
      ? (await indexedDbRequest('readonly', o => o.get('R'))) || 0
      : +localStorage.getItem(REVISION_KEY) || 0;
    if (revision === localRevision) return;
    const raw = indexedDb
      ? await indexedDbRequest('readonly', o => o.get('S'))
      : localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    localRevision = revision;
    adoptLocal(raw);
    loadImages();
    applyLook(store.settings.main?.look);
    render();
  } catch (err) {
    logError('別のタブの読み込み', err);
  }
}
if (tabChannel) tabChannel.onmessage = refreshLocal;
document.addEventListener('visibilitychange', () => document.hidden || refreshLocal());

/* 変えたものを端末に残す。続けて何件も変えたときは、1回の書き込みにまとめる */
let writeQueued = false;
function saveLocal(...changes) {
  storeTick++;
  unsavedChanges.push(...changes);
  if (writeQueued) return;
  writeQueued = true;
  queueMicrotask(() => {
    writeQueued = false;
    writeLocal();
  });
}
/* 書き込みに失敗したら、残せるまで知らせを出したままにして、くり返し試す。中身は画面に残っている */
let retryTimer = 0;
function showUnsaved() {
  let box = byId('unsaved');
  if (!box) {
    box = document.createElement('div');
    box.id = 'unsaved';
    box.setAttribute('role', 'alert');
    document.body.append(box);
  }
  setHtml(
    box,
    `<b>まだ端末に保存できていません</b><span>このまま閉じると、直前の${new Set(unsavedChanges.map(x => x[0] + '/' + x[1])).size}件が消えます。空き容量を確かめてください。</span><span class="row"><button data-act="retrysave">もう一度保存</button><button data-act="exp">控えを取る</button></span>`,
  );
  clearTimeout(retryTimer);
  retryTimer = setTimeout(writeLocal, 15000);
}
function writeFailed(err) {
  localRevision = -1;
  logError('SH', err);
  // 「記録しました」と並ばないようにする。「元に戻す」が付いたものは残す
  if (!byId('toast').querySelector('button')) byId('toast').hidden = true;
  showUnsaved();
}
function writeDone(batch, merged) {
  unsavedChanges = unsavedChanges.filter(x => !batch.includes(x));
  tabChannel?.postMessage('changed');
  if (!unsavedChanges.length && byId('unsaved')) {
    clearTimeout(retryTimer);
    byId('unsaved').remove();
    showToast('保存できました');
  }
  if (unsavedChanges.length) writeLocal();
  if (merged) {
    loadImages();
    render();
  }
}
/* 書き込みは1つずつ。書いている間に変えたものは、終わってからまとめて書く */
let writing = null, // 書いている途中の処理
  stalled = 0; // 続けて返事がなかった回数
const WRITE_LIMIT = 10000;
const withLimit = p => Promise.race([p, new Promise((ok, ng) => setTimeout(() => ng(Error('返事がありません')), WRITE_LIMIT))]);
async function writeLocal() {
  if (writing || !unsavedChanges.length) return;
  if (!indexedDb) return writeToLocalStorage();
  try {
    writeToIndexedDb();
  } catch (err) {
    // 裏に回っている間に、iPhoneが保存先とのつながりを切ることがある。つなぎ直してもう一度書く
    logError('つなぎ直し', err);
    try {
      indexedDb = await withLimit(openIndexedDb());
      writeToIndexedDb();
    } catch (err2) {
      writeFailed(err2);
    }
  }
}
function writeToLocalStorage() {
  const batch = [...unsavedChanges];
  try {
    const revision = +localStorage.getItem(REVISION_KEY) || 0,
      other = revision !== localRevision && localStorage.getItem(STORAGE_KEY);
    if (other) adoptLocal(other);
    localStorage.setItem(STORAGE_KEY, localJson());
    localStorage.setItem(REVISION_KEY, (localRevision = revision + 1));
    writeDone(batch, !!other);
  } catch (err) {
    writeFailed(err);
  }
}
function writeToIndexedDb() {
  if (writing) return;
  const batch = [...unsavedChanges];
  // 読む・重ねる・書くを1つの処理の中で行うので、ほかのタブが間に入らない
  const t = indexedDb.transaction('kv', 'readwrite'),
    kv = t.objectStore('kv'),
    images = [];
  let merged = false,
    next = 0;
  writing = t;
  // iPhoneで裏に回ったときなど、返事が来ないまま止まることがある。待ち続けず、つなぎ直して書く
  const limit = setTimeout(() => {
    if (writing !== t) return;
    writing = null;
    try {
      t.abort();
    } catch (err) {
      logError('止まった書き込み', err);
    }
    if (++stalled > 2) return writeFailed(Error('返事がありません'));
    withLimit(openIndexedDb())
      .then(db => (indexedDb = db))
      .then(writeLocal, writeFailed);
  }, WRITE_LIMIT);
  const finished = () => {
    clearTimeout(limit);
    if (writing !== t) return false;
    writing = null;
    return true;
  };
  kv.get('R').onsuccess = e => {
    const revision = e.target.result || 0;
    const write = () => {
      for (const [id, x] of Object.entries(store.stills))
        if (x.img !== IMAGE_ELSEWHERE && savedImages.get(id) !== x.img) {
          kv.put(x.img, IMAGE_KEY + id);
          images.push([id, x.img]);
        }
      kv.put(localJsonWithoutImages(), 'S');
      kv.put((next = revision + 1), 'R');
    };
    if (revision === localRevision) return write();
    kv.get('S').onsuccess = e2 => {
      try {
        if (e2.target.result) adoptLocal(e2.target.result);
        merged = true;
      } catch (err) {
        logError('ほかのタブの記録が読めない', err);
        kv.put(e2.target.result, 'S-broken');
      }
      write();
    };
  };
  t.oncomplete = () => {
    if (!finished()) return;
    stalled = 0;
    localRevision = next; // 残し終えてから、番号を進める
    images.forEach(([id, img]) => savedImages.set(id, img));
    writeDone(batch, merged);
  };
  t.onabort = () => finished() && writeFailed(t.error);
}
document.addEventListener('visibilitychange', () => unsavedChanges.length && !writeQueued && byId('unsaved') && writeLocal());
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const showToast = m => {
  const de = byId('dlge');
  if (byId('dlg').open && de) de.textContent = m;
  byId('toast').textContent = m;
  byId('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (byId('toast').hidden = true), 3200);
};
const listDocs = c => Object.entries(store[c]).map(([id, v]) => ({ ...v, id }));
/* 何件もまとめて変える。画面の描き直しも保存も、最後に1回だけ */
let batchDepth = 0,
  batchDirty = false;
function changeMany(f) {
  batchDepth++;
  try {
    return f();
  } finally {
    batchDepth--;
    if (!batchDepth && batchDirty) {
      batchDirty = false;
      render();
    }
  }
}
const renderAfterChange = () => {
  storeTick++;
  if (batchDepth) batchDirty = true;
  else render();
};
/* 画面の中身はすぐ変わる。端末への書き込みは裏で行い、失敗したら showUnsaved が知らせて、くり返し試す */
function saveDoc(c, id, o) {
  if (!booted) {
    showToast('保存データを読み込み中です。少し待ってからもう一度押してください');
    return Promise.resolve(false);
  }
  store[c][id] = o;
  renderAfterChange();
  saveLocal([c, id, o]);
  return Promise.resolve(true);
}
function deleteDoc(c, id) {
  delete store[c][id];
  // 元に戻したときに、画像も確実に書き直す
  if (c === 'stills') savedImages.delete(id);
  renderAfterChange();
  saveLocal([c, id, null]);
}
/* 消す操作はすぐ実行し、直後だけ元に戻せる */
function deleteWithUndo(f, msg) {
  if (!booted)
    return showToast('読み込み中です。少し待ってからもう一度押してください');
  const B = {};
  for (const c in store) B[c] = { ...store[c] };
  changeMany(f);
  const L = [];
  for (const c in store)
    for (const id of new Set([...Object.keys(B[c]), ...Object.keys(store[c])]))
      if (B[c][id] !== store[c][id]) L.push([c, id, B[c][id]]);
  if (!L.length) return;
  showUndo(msg || '削除しました', () => {
    changeMany(() => L.forEach(([c, id, o]) => (o ? saveDoc(c, id, o) : deleteDoc(c, id))));
    applyLook(store.settings.main?.look);
    if (currentView === 'rec') render();
  });
}
/* 知らせの横に「元に戻す」を7秒だけ出す */
function showUndo(msg, undo) {
  showToast(msg);
  clearTimeout(toastTimer);
  const b = document.createElement('button');
  b.textContent = '元に戻す';
  b.onclick = () => {
    undo();
    showToast('元に戻しました');
  };
  byId('toast').append(b);
  toastTimer = setTimeout(() => (byId('toast').hidden = true), 7000);
}
const average = a => a.reduce((x, y) => x + y, 0) / a.length;
const formatTimes = t => t.map(x => (+x).toFixed(2)).join(' / ');
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const saveSettings = o => saveDoc('settings', 'main', { ...store.settings.main, ...o });

/* ---- 画面の描き直し：前と違う所だけを直す ----
 * setHtml(要素, HTML) は中身を丸ごと捨てず、今の部品と見比べて差だけを反映する。
 * 入力中の文字、カーソル、スクロール位置、開いている折りたたみは、そのまま残る。
 * 並びが変わる一覧では、id か data-id を付けた部品を同じものとして扱う。 */
function setHtml(el, html) {
  const next = el.cloneNode(false);
  next.innerHTML = html;
  patchChildren(el, next);
}
const nodeKey = n => (n.nodeType === 1 ? n.id || n.dataset?.id || '' : '');
function patchChildren(from, to) {
  let old = from.firstChild;
  for (const want of [...to.childNodes]) {
    const key = nodeKey(want);
    let match = null;
    if (key) {
      for (let n = old; n; n = n.nextSibling)
        if (nodeKey(n) === key && n.nodeName === want.nodeName) {
          match = n;
          break;
        }
    } else if (old && old.nodeName === want.nodeName && !nodeKey(old)) match = old;
    if (!match) {
      from.insertBefore(want, old);
      continue;
    }
    if (match !== old) from.insertBefore(match, old);
    else old = old.nextSibling;
    patchNode(match, want);
  }
  while (old) {
    const gone = old;
    old = old.nextSibling;
    gone.remove();
  }
}
function patchNode(el, want) {
  if (el.nodeType !== 1) {
    if (el.nodeValue !== want.nodeValue) el.nodeValue = want.nodeValue;
    return;
  }
  const typing = document.activeElement === el;
  const oldValue = el.getAttribute('value');
  for (const a of [...el.attributes])
    if (!want.hasAttribute(a.name) && !(a.name === 'open' && el.nodeName === 'DETAILS'))
      el.removeAttribute(a.name);
  for (const a of want.attributes) if (el.getAttribute(a.name) !== a.value) el.setAttribute(a.name, a.value);
  if (el.nodeName === 'TEXTAREA') {
    if (!typing && el.defaultValue !== want.defaultValue) el.value = el.defaultValue = want.defaultValue;
    return;
  }
  patchChildren(el, want);
  if (el.nodeName === 'INPUT') {
    if (el.type === 'checkbox') el.checked = want.hasAttribute('checked');
    else if (!typing && oldValue !== want.getAttribute('value')) el.value = want.getAttribute('value') ?? '';
  } else if (el.nodeName === 'SELECT' && !typing) el.value = want.value;
}

/* ---- 操作の受付 ----
 * ボタンに data-名前="値" を付け、機能のファイルで onClick('名前', (値, ボタン) => …) と書く。
 * 選択欄とチェックは onChange、フォームは onSubmit。同じ名前を2回登録すると、起動時にエラーになる。 */
const clickHandlers = {};
const changeHandlers = {};
const submitHandlers = {};
function register(table, kind, name, fn) {
  if (table[name]) throw Error(kind + 'が二重に登録されています：' + name);
  table[name] = fn;
}
const onClick = (name, fn) => register(clickHandlers, 'ボタン', name, fn);
const onChange = (name, fn) => register(changeHandlers, '選択欄', name, fn);
const onSubmit = (id, fn) => register(submitHandlers, 'フォーム', id, fn);
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) {
    // グラフの点は <rect data-名前="値">。受け手があるものだけ動かす
    const point = e.target.closest('svg rect'),
      k = point && Object.keys(point.dataset).find(x => clickHandlers[x]);
    if (k) clickHandlers[k](point.dataset[k], point);
    return;
  }
  const name = Object.keys(b.dataset).find(k => clickHandlers[k]);
  if (name) clickHandlers[name](b.dataset[name], b);
  else if (Object.keys(b.dataset).length && b.isConnected && !b.closest('dialog, #rn, #vm'))
    logError('ボタン', Error('受け手がないボタン：' + Object.keys(b.dataset).join(',')));
});
document.addEventListener('change', e => {
  const name = Object.keys(e.target.dataset || {}).find(k => changeHandlers[k]);
  if (name) changeHandlers[name](e.target.dataset[name], e.target);
});
document.addEventListener('submit', e => {
  const fn = submitHandlers[e.target.id];
  if (!fn) return;
  e.preventDefault();
  fn(e.target);
});

/* ---- 画面の登録 ----
 * addView('名前', { tabs: [[名前, 表示, 描く関数], …], draw: 毎回描く関数, leave: 離れるとき }) */
const VIEWS = {};
const activeTabs = {};
function addView(name, view) {
  VIEWS[name] = view;
  if (view.tabs) activeTabs[name] = view.tabs[0][0];
}
/* 全部のファイルを読み終えてから動かすもの */
const startTasks = [];
const onStart = fn => startTasks.push(fn);
/* data-act="名前" のボタンで動くもの。各ファイルが足していく */
const ACTIONS = {};
onClick('act', (name, b) => (ACTIONS[name] ? ACTIONS[name](b) : logError('ボタン', Error('受け手がありません：' + name))));
ACTIONS.retrysave = () => writeLocal();

fileReady('base.js', '1.34');
