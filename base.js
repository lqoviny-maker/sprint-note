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
const parseNumber = s => parseFloat(String(s).normalize('NFKC').replace('−', '-').replace(',', '.'));
/* ---- 保存 ---- */
const store = {
  records: {},
  cues: {},
  sessions: {},
  analyses: {},
  drills: {},
  settings: {},
  measures: {},
  meets: {},
  plans: {},
  races: {},
  gear: {},
  check: {},
  team: {},
  tvids: {},
  sets: {},
  notes: {},
  looks: {},
  stills: {},
  club: {},
  clubslots: {},
  lifts: {},
  runs: {},
};
const storeReady = {};
let cloudDb = null,
  userId = null,
  booted = false,
  currentEvent = '60',
  isReadOnly = false,
  currentDay = todayISO(),
  currentView = 'home',
  selectedRecordId = null,
  toastTimer;
/* 不具合の記録：捨てずに残し、設定から見られるようにする（直近30件、端末の中だけ） */
const ERROR_LOG_KEY = 'sprint-log';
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
const STORAGE_KEY = 'sprint-note';
const IS_STANDALONE = !!window.SPRINT_SA;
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
 * 先にそれを読み込み、自分の変更だけを重ねてから書く。上書きで消えることがない。 */
const REVISION_KEY = 'sprint-note-rev';
let localRevision = 0;
let unsavedChanges = []; // [種類, 番号, 中身（消したときは null）]
const tabChannel = window.BroadcastChannel ? new BroadcastChannel('sprint-note') : null;
const localJson = () => JSON.stringify({ version: SCHEMA_VERSION, ...store });
async function loadLocal() {
  let raw = null;
  if (IS_STANDALONE) {
    try {
      indexedDb = await new Promise((ok, ng) => {
        const q = indexedDB.open('sprint-note', 1);
        q.onupgradeneeded = () => q.result.createObjectStore('kv');
        q.onsuccess = () => ok(q.result);
        q.onerror = () => ng(q.error);
      });
      navigator.storage?.persist?.().catch(() => {});
      raw = await indexedDbRequest('readonly', o => o.get('S'));
      localRevision = (await indexedDbRequest('readonly', o => o.get('R'))) || 0;
    } catch (err) {
      logError('load', err);
      indexedDb = null;
    }
  }
  if (!raw) {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!indexedDb) localRevision = +localStorage.getItem(REVISION_KEY) || 0;
  }
  if (!raw) return;
  const bad = adoptLocal(raw);
  if (!bad) return;
  // 使えない件を外したときは、元の文字を別に取っておく
  logError('データの形', bad + '件を読み込めませんでした。元のデータは残してあります');
  if (indexedDb) await indexedDbRequest('readwrite', o => o.put(raw, 'S-original')).catch(() => {});
}
/* 保存してある文字を読み込み、まだ保存していない自分の変更を重ねる。戻り値は使えなかった件数 */
function adoptLocal(raw) {
  const saved = JSON.parse(raw);
  const data = migrateData(saved, saved.version);
  let badCount = 0;
  for (const c in store) {
    const { good, bad } = normalizeCollection(c, data[c]);
    store[c] = good;
    badCount += bad;
  }
  for (const [c, id, doc] of unsavedChanges)
    if (doc) store[c][id] = doc;
    else delete store[c][id];
  return badCount;
}
/* 別のタブが書いていたら読み直す */
async function refreshLocal() {
  if (!booted || userId) return;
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
    applyLook(store.settings.main?.look);
    render();
  } catch (err) {
    logError('別のタブの読み込み', err);
  }
}
if (tabChannel) tabChannel.onmessage = refreshLocal;
document.addEventListener('visibilitychange', () => document.hidden || refreshLocal());

const SHARED_COLLECTIONS = new Set(['team', 'tvids']);
const usesCloud = c => cloudDb && (userId || SHARED_COLLECTIONS.has(c));
const cloudCollection = c =>
  cloudDb.collection(SHARED_COLLECTIONS.has(c) ? c : 'data/users/' + userId + '/lists/' + c);
function saveLocal(...changes) {
  unsavedChanges.push(...changes);
  const batch = [...unsavedChanges];
  const saved = merged => {
    unsavedChanges = unsavedChanges.filter(x => !batch.includes(x));
    tabChannel?.postMessage('changed');
    if (merged) render();
  };
  const failed = err => {
    localRevision = -1;
    logError('SH', err);
    showToast('保存できませんでした。端末の空き容量を確認してください');
  };
  if (!indexedDb) {
    try {
      const revision = +localStorage.getItem(REVISION_KEY) || 0,
        other = revision !== localRevision && localStorage.getItem(STORAGE_KEY);
      if (other) adoptLocal(other);
      localStorage.setItem(STORAGE_KEY, localJson());
      localStorage.setItem(REVISION_KEY, (localRevision = revision + 1));
      saved(!!other);
    } catch (err) {
      failed(err);
    }
    return;
  }
  // 読む・重ねる・書くを1つの処理の中で行うので、ほかのタブが間に入らない
  const t = indexedDb.transaction('kv', 'readwrite'),
    kv = t.objectStore('kv');
  let merged = false;
  kv.get('R').onsuccess = e => {
    const revision = e.target.result || 0;
    const write = () => {
      kv.put(localJson(), 'S');
      kv.put((localRevision = revision + 1), 'R');
    };
    if (revision === localRevision) return write();
    kv.get('S').onsuccess = e2 => {
      if (e2.target.result) adoptLocal(e2.target.result);
      merged = true;
      write();
    };
  };
  t.oncomplete = () => saved(merged);
  t.onabort = () => failed(t.error);
}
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
const writeQueue = {};
/* クラウドへは変えた項目だけを送る。別の端末が同じ日の別の項目を直していても、消さずに済む。
 * 項目を減らしたとき、前回の保存に失敗したとき、色の調整中（looks）は、全体を送る。 */
const sendWhole = new Set();
function changedFields(before, after) {
  if (!before) return null;
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  const lostKey = (a, b) =>
    isPlainObject(a) &&
    (!isPlainObject(b) || Object.keys(a).some(k => b[k] === undefined || lostKey(a[k], b[k])));
  const patch = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (same(before[k], after[k])) continue;
    if (after[k] === undefined || lostKey(before[k], after[k])) return null;
    patch[k] = after[k];
  }
  return Object.keys(patch).length ? patch : null;
}
async function sendDoc(c, id, whole, patch) {
  const doc = cloudCollection(c).doc(id);
  if (!patch) return doc.set(whole);
  try {
    await doc.update(patch);
  } catch (e) {
    // 別の端末が消していたときなど。全体を書き直す
    if (e?.code !== 'invalid_argument') throw e;
    await doc.set(whole);
  }
}
function saveDoc(c, id, o) {
  if (!booted || (usesCloud(c) && !storeReady[c])) {
    showToast('保存データを読み込み中です。少し待ってからもう一度押してください');
    return Promise.resolve(false);
  }
  const before = store[c][id];
  store[c][id] = o;
  render();
  if (!usesCloud(c)) {
    saveLocal([c, id, o]);
    return Promise.resolve(true);
  }
  const k = c + id,
    patch = c === 'looks' ? null : changedFields(before, o);
  return (writeQueue[k] = (writeQueue[k] || Promise.resolve())
    .then(() => sendDoc(c, id, o, sendWhole.has(k) ? null : patch))
    .then(
      () => {
        sendWhole.delete(k);
        return true;
      },
      e => {
        if (e?.code === 'invalid_argument' && !SHARED_COLLECTIONS.has(c)) {
          userId = null;
          saveLocal([c, id, o]);
          byId('note').textContent =
            'このアカウントではアプリに保存できないため、記録はこの端末のブラウザにだけ残ります。';
          byId('note').hidden = false;
          return true;
        }
        sendWhole.add(k);
        logError('保存', e);
        showToast('保存できませんでした。通信を確認してもう一度試してください');
        return false;
      },
    ));
}
function deleteDoc(c, id) {
  delete store[c][id];
  render();
  if (usesCloud(c)) {
    const k = c + id;
    writeQueue[k] = (writeQueue[k] || Promise.resolve())
      .then(() => cloudCollection(c).doc(id).delete())
      .catch(() => showToast('削除できませんでした'));
  } else saveLocal([c, id, null]);
}
/* 消す操作はすぐ実行し、直後だけ元に戻せる */
function deleteWithUndo(f, msg) {
  if (!booted || Object.keys(store).some(c => usesCloud(c) && !storeReady[c]))
    return showToast('読み込み中です。少し待ってからもう一度押してください');
  const B = {};
  for (const c in store) B[c] = { ...store[c] };
  f();
  const L = [];
  for (const c in store)
    for (const id of new Set([...Object.keys(B[c]), ...Object.keys(store[c])]))
      if (B[c][id] !== store[c][id]) L.push([c, id, B[c][id]]);
  if (!L.length) return;
  showToast(msg || '削除しました');
  clearTimeout(toastTimer);
  const b = document.createElement('button');
  b.textContent = '元に戻す';
  b.onclick = () => {
    L.forEach(([c, id, o]) => (o ? saveDoc(c, id, o) : deleteDoc(c, id)));
    applyLook(store.settings.main?.look);
    if (currentView === 'rec') render();
    showToast('元に戻しました');
  };
  byId('toast').append(b);
  toastTimer = setTimeout(() => (byId('toast').hidden = true), 7000);
}
const average = a => a.reduce((x, y) => x + y, 0) / a.length;
let askClaude = null;
let claudeLimits = null;
const formatTimes = t => t.map(x => (+x).toFixed(2)).join(' / ');
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const saveSettings = o =>
  saveDoc('settings', 'main', { ...store.settings.main, ...o, ...(o.dists && { d80: 1 }) });
let claudeDownloads = null;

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
  if (!b) return;
  const name = Object.keys(b.dataset).find(k => clickHandlers[k]);
  if (name) clickHandlers[name](b.dataset[name], b);
  else if (Object.keys(b.dataset).length && b.isConnected && !b.closest('dialog, #rn'))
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
onClick('act', (name, b) => ACTIONS[name](b));

fileReady('base.js', '2026-12-22i');
