'use strict';
/* files.js
 * 写真とPDF：メニューの写真やPDFを、チーム練習に付ける
 *
 * 中身は記録とは別に、端末の中（IndexedDB の 'F:番号'）へ1つずつ置く。記録を保存するたびに書き直さないため。
 * 記録のほうには files: [{ id, name, n 枚数, t 文字があるか }] だけを持つ。
 * PDFは、付けたときにページを写真に直す（pdf.mjs。使うときだけ読み込む）
 */
const FILE_KEY = 'F:';
const MAX_PAGES = 8;
const fileUrls = new Map(); // 番号 → { name, text, urls }。画面で使う分だけ読む
const loadingFiles = new Set();
const validFileId = id => typeof id === 'string' && /^[\w-]{4,40}$/.test(id);
const fileList = l => (Array.isArray(l) ? l.filter(f => validFileId(f?.id)) : []);
async function readStoredFile(id) {
  if (!indexedDb) return null;
  return (await indexedDbRequest('readonly', o => o.get(FILE_KEY + id))) || null;
}
/* 画面に出す写真。まだ読んでいなければ読み、終わったら描き直す */
function fileView(id) {
  const known = fileUrls.get(id);
  if (known || loadingFiles.has(id)) return known;
  loadingFiles.add(id);
  readStoredFile(id)
    .then(f => {
      fileUrls.set(id, f ? { name: f.name, text: f.text || '', urls: f.pages.map(p => URL.createObjectURL(p)) } : { gone: true, urls: [] });
      render();
    })
    .catch(err => logError('写真の読み込み', err))
    .finally(() => loadingFiles.delete(id));
}
/* 付ける先：'club/日付'、'sessions/日付'、'plans/番号' */
const filesOf = owner => {
  const [c, id] = owner.split('/');
  return fileList(store[c]?.[id]?.files);
};
function setFiles(owner, files) {
  const [c, id] = owner.split('/');
  if (c === 'club') return saveClub(id, { files });
  if (c === 'sessions') return updateSession(id, { files });
  return saveDoc(c, id, { ...store[c][id], files });
}
/* 小さな写真の並びと「追加」のボタン */
const filesHtml = (owner, label = '写真・PDFを付ける') =>
  `<div class="files">${filesOf(owner)
    .map(f => {
      const v = fileView(f.id);
      return `<button class="fthumb" data-openfile="${owner}/${f.id}" aria-label="${escapeHtml(f.name)}を開く">${v?.urls[0] ? `<img src="${v.urls[0]}" alt="">` : `<i>${v?.gone ? '見つかりません' : '…'}</i>`}<span>${f.n > 1 ? f.n + 'ページ' : escapeHtml(f.name)}</span></button>`;
    })
    .join('')}${label && `<button class="txt" data-addfile="${owner}">＋ ${label}</button>`}</div>`;
/* 大きい写真をそのまま並べる（練習中の画面で使う） */
const bigFilesHtml = files =>
  fileList(files)
    .flatMap(f => (fileView(f.id)?.urls || []).map((u, i) => `<img class="bigpage" src="${u}" alt="${escapeHtml(f.name)} ${i + 1}ページ目">`))
    .join('');

/* ---- 取り込み ---- */
const canvasToBlob = (c, q) =>
  new Promise((ok, ng) => c.toBlob(b => (b ? ok(b) : ng(Error('写真に直せません'))), 'image/jpeg', q));
async function imagePage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // 文字が読める大きさを残して小さくする
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)),
      c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return await canvasToBlob(c, 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}
/* PDFを読む部品。大きいので、使うときだけ読む */
let pdfLib = null;
const loadPdfLib = () =>
  (pdfLib ??= import(new URL('pdf.mjs', document.baseURI).href)
    .then(lib => {
      lib.GlobalWorkerOptions.workerSrc = new URL('pdfworker.mjs', document.baseURI).href;
      return lib;
    })
    .catch(err => {
      pdfLib = null;
      throw err;
    }));
/* 日本語の古いPDF（文字を埋め込んでいないもの）と、コピー機で読み取ったPDFのための部品 */
let pdfData = null;
class PdfParts {
  async fetch({ filename }) {
    pdfData ??= fetch(new URL('pdfdata.json', document.baseURI)).then(res => res.json());
    const text = (await pdfData)[filename];
    if (!text) throw Error('PDFの部品がありません：' + filename);
    return Uint8Array.from(atob(text), c => c.charCodeAt(0));
  }
}
const PDF_FONT_OPTIONS = { BinaryDataFactory: PdfParts, useWorkerFetch: false, cMapUrl: './', wasmUrl: './', cMapPacked: true };
async function readPdf(file) {
  const lib = await loadPdfLib(),
    task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), ...PDF_FONT_OPTIONS }),
    doc = await task.promise,
    pages = [],
    lines = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n),
        base = page.getViewport({ scale: 1 }),
        view = page.getViewport({ scale: Math.min(3, 1400 / base.width) }),
        c = document.createElement('canvas');
      c.width = Math.round(view.width);
      c.height = Math.round(view.height);
      const x = c.getContext('2d');
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: x, canvas: c, viewport: view }).promise;
      pages.push(await canvasToBlob(c, 0.8));
      lines.push(...pdfLines((await page.getTextContent()).items));
    }
    return { pages, text: lines.join('\n').trim(), more: doc.numPages - pages.length };
  } finally {
    task.destroy();
  }
}
/* 同じ高さにある文字を1行にまとめる。離れているところは空白を入れる */
function pdfLines(items) {
  const rows = [];
  for (const t of items) {
    if (!t.str?.trim()) continue;
    const y = t.transform[5],
      x = t.transform[4],
      h = Math.abs(t.transform[3]) || t.height || 10,
      row = rows.find(r => Math.abs(r.y - y) < h * 0.5);
    (row || rows[rows.push({ y, l: [] }) - 1]).l.push({ x, end: x + t.width, h, s: t.str });
  }
  return rows
    .sort((a, b) => b.y - a.y)
    .map(r => {
      r.l.sort((a, b) => a.x - b.x);
      return r.l.reduce((s, t, i) => s + (i && t.x - r.l[i - 1].end > t.h * 0.6 ? '　' : '') + t.s, '').trim();
    });
}
async function importFile(file) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name),
    data = isPdf ? await readPdf(file) : { pages: [await imagePage(file)], text: '' },
    id = newId(),
    name = file.name.slice(0, 60) || (isPdf ? 'PDF' : '写真');
  await indexedDbRequest('readwrite', o => o.put({ name, text: data.text, pages: data.pages }, FILE_KEY + id));
  return { ref: { id, name, n: data.pages.length, ...(data.text && { t: true }) }, text: data.text, more: data.more || 0 };
}
/* 選んだファイルを付ける。戻り値は、読み取れた文字 */
async function addFiles(owner, files) {
  if (!indexedDb) return showToast('この開き方では、写真を残せません');
  const done = [],
    texts = [];
  let failed = '',
    more = 0;
  showToast('読み込んでいます…');
  for (const f of files) {
    try {
      const x = await importFile(f);
      done.push(x.ref);
      more += x.more;
      if (x.text) texts.push(x.text);
    } catch (err) {
      logError('写真・PDFの取り込み', err);
      failed = /\.pdf$/i.test(f.name) || f.type === 'application/pdf'
        ? navigator.onLine
          ? 'このPDFは読めませんでした。画面を写真に撮って付けてください'
          : 'PDFの取り込みには、最初だけ電波が必要です'
        : err?.name === 'QuotaExceededError'
          ? '端末の空き容量が足りません'
          : '読めないファイルがありました。写真かPDFを選んでください';
    }
  }
  if (done.length && !(await setFiles(owner, [...filesOf(owner), ...done]))) return;
  showToast(failed || (more ? `付けました。PDFは最初の${MAX_PAGES}ページだけです` : `${done.length}件付けました`));
  const text = texts.join('\n');
  if (text && parsePlan(text).length) offerFileText(owner, text);
}
let fileOwner = '';
onClick('addfile', owner => {
  fileOwner = owner;
  byId('anyfile').click();
});
byId('anyfile').onchange = e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (files.length) addFiles(fileOwner, files);
};
/* PDFの文字を、そのままメニューにできることを知らせる */
function offerFileText(owner, text) {
  const n = parsePlan(text).reduce((a, b) => a + b.items.length, 0);
  openDialog(
    dialogHead('文字を読み取りました') +
      `<p class="gap10">このPDFから、${n}種目を見つけました。メニューとして入れますか。次の画面で直せます。</p><div class="stackbtn"><button class="go" id="ftuse">確認してから入れる</button><button id="ftno">写真として付けるだけ</button></div>`,
  );
  byId('ftuse').onclick = () => useFileText(owner, text);
  byId('ftno').onclick = () => dialogEl.close();
}
function useFileText(owner, text) {
  const [c, id] = owner.split('/');
  const l = parsePlan(text);
  if (!l.length) return showToast('メニューを見つけられませんでした');
  openPastePreview(l, text, { date: id, team: c === 'club' });
}
onClick('openfile', v => {
  const [c, id, fid] = v.split('/'),
    owner = c + '/' + id,
    f = filesOf(owner).find(x => x.id === fid),
    view = fileView(fid);
  if (!f) return;
  if (!view) return showToast('読み込んでいます。もう一度押してください');
  openDialog(
    dialogHead(f.name) +
      `<div class="up10">${view.urls.map((u, i) => `<img class="bigpage" src="${u}" alt="${i + 1}ページ目">`).join('') || '<p>この写真は、この端末にはありません。</p>'}</div><div class="row up12">${view.urls.length ? '<button id="fshare">送る・保存する</button>' : ''}${view.text ? '<button id="ftext">文字をメニューに使う</button>' : ''}<button class="txt" id="fdel">外す</button></div>${view.text || !view.urls.length ? '' : '<p class="s up8">写真の文字は、このアプリでは読み取れません。iPhoneは「写真」アプリで文字を長押しするとコピーできるので、「文章を貼り付けて作る」に貼ってください。</p>'}`,
  );
  byId('fdel').onclick = () => {
    dialogEl.close();
    deleteWithUndo(() => setFiles(owner, filesOf(owner).filter(x => x.id !== fid)), '外しました');
  };
  if (byId('ftext')) byId('ftext').onclick = () => useFileText(owner, view.text);
  if (byId('fshare')) byId('fshare').onclick = () => shareFiles([f]);
});
async function shareFiles(refs, text) {
  const list = [];
  for (const f of refs) {
    const saved = await readStoredFile(f.id);
    saved?.pages.forEach((p, i) => list.push(new File([p], `menu-${f.id.slice(-4)}-${i + 1}.jpg`, { type: 'image/jpeg' })));
  }
  if (!list.length) return;
  try {
    if (navigator.canShare?.({ files: list })) return await navigator.share({ files: list, ...(text && { text }) });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    logError('写真を送る', err);
  }
  for (const f of list) await saveFile(f);
}

/* ---- バックアップと後片付け ---- */
const usedFileIds = (from = store) =>
  new Set(['sessions', 'club', 'plans'].flatMap(c => Object.values(from[c] || {}).flatMap(d => fileList(d?.files).map(f => f.id))));
const blobToDataUrl = b =>
  new Promise((ok, ng) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => ng(r.error);
    r.readAsDataURL(b);
  });
async function filesForBackup() {
  const out = {};
  if (!indexedDb) return out;
  for (const id of usedFileIds()) {
    const f = await readStoredFile(id);
    if (f) out[id] = { name: f.name, text: f.text || '', pages: await Promise.all(f.pages.map(blobToDataUrl)) };
  }
  return out;
}
/* 控えの写真を端末に戻す。形が違うものは入れない */
async function restoreFiles(files, ids) {
  if (!indexedDb || !isPlainObject(files)) return;
  for (const [id, f] of Object.entries(files)) {
    if (!validFileId(id) || !ids.has(id) || !Array.isArray(f?.pages)) continue;
    const pages = [];
    for (const u of f.pages.slice(0, 20)) {
      const m = typeof u === 'string' && u.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) continue;
      const bin = atob(m[2]);
      pages.push(new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: 'image/' + m[1] }));
    }
    if (!pages.length) continue;
    await indexedDbRequest('readwrite', o =>
      o.put({ name: asText(f.name)?.slice(0, 60) || '写真', text: asText(f.text) || '', pages }, FILE_KEY + id),
    );
    fileUrls.delete(id);
  }
}
/* どこからも使われていない写真を、次に開いたときに片付ける（「元に戻す」のために、すぐには消さない） */
async function cleanUpFiles() {
  if (!indexedDb) return;
  const used = usedFileIds(),
    keys = await indexedDbRequest('readonly', o => o.getAllKeys());
  for (const k of keys) {
    if (typeof k !== 'string' || !k.startsWith(FILE_KEY)) continue;
    const id = k.slice(FILE_KEY.length),
      made = parseInt(id.slice(0, 8), 36); // newId の前半は作った時刻
    if (!used.has(id) && made < Date.now() - 864e5) await indexedDbRequest('readwrite', o => o.delete(k));
  }
}

fileReady('files.js', '1.31');
