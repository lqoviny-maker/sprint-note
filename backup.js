'use strict';
/* backup.js
 * バックアップ：控えを取る、控えから戻す、機種変更の手順、控えを取るお知らせ
 *
 * 控えは1つの JSON ファイル。{ app, version, date, data } の形で、data は store の中身そのまま。
 * 形を変えるときは base.js の SCHEMA_VERSION を上げ、前の控えも戻せるようにする
 */
/* 保存の画面を出す。保存できたら 'shared' か 'downloaded'、途中でやめたら空を返す */
async function saveFile(f) {
  try {
    if (navigator.canShare?.({ files: [f] })) {
      await navigator.share({ files: [f] });
      return 'shared';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return '';
    logError('saveFile', e);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
  return 'downloaded';
}
/* 記録・日誌・計測・気づきの件数 */
const countRecords = (from = store) =>
  ['records', 'sessions', 'measures', 'stills', 'club', 'lifts', 'runs', 'notes'].reduce(
    (n, c) => n + Object.keys(from[c] || {}).length,
    0,
  );
/* 控えの文字。withImages が偽なら、残した場面の画像を省く */
function backupText(withImages = true, files) {
  const o = {};
  for (const c in store) if (Object.keys(store[c]).length && (withImages || c !== 'stills')) o[c] = store[c];
  return JSON.stringify({ app: 'sprint-note', version: SCHEMA_VERSION, date: todayISO(), data: o, ...(files && Object.keys(files).length && { files }) });
}
const markBackedUp = () => saveSettings({ bk: todayISO(), bkN: countRecords() });
/* 控えに入っているものを「記録12・日誌30日」のように言う */
const backupSummary = data =>
  [
    ['records', '記録', '件'],
    ['sessions', '日誌', '日'],
    ['measures', '動画の計測', '件'],
    ['stills', '残した場面', '枚'],
    ['club', 'チーム練習', '日'],
    ['plans', '作ったメニュー', '件'],
    ['lifts', '筋トレ', '日'],
    ['runs', 'ランニング', '件'],
    ['marks', '足合わせ', '件'],
  ]
    .map(([c, t, u]) => [t, Object.keys(data[c] || {}).length, u])
    .filter(x => x[1])
    .map(x => x.join(''))
    .join('・');

/* 押してすぐ保存の画面を出せるよう、メニューの写真は画面を開いたときに用意しておく */
let readyFiles = null;
const prepareFiles = () =>
  usedFileIds().size &&
  filesForBackup()
    .then(f => (readyFiles = f))
    .catch(err => logError('控えの写真', err));
ACTIONS.exp = async () => {
  await loadImages();
  let files = readyFiles;
  try {
    files ??= await filesForBackup();
  } catch (err) {
    logError('控えの写真', err);
    showToast('メニューの写真を読めませんでした。写真を除いて控えを取ります');
  }
  const lost = Object.values(store.stills).filter(x => x.img === IMAGE_ELSEWHERE).length;
  const how = await saveFile(
    new File([backupText(true, files)], `sprint-note-${todayISO()}.json`, { type: 'application/json' }),
  );
  if (!how) return showToast('保存をやめました。控えはまだ取れていません');
  await markBackedUp();
  showToast(
    (how === 'shared' ? '控えを取りました' : '控えを保存しました。「ダウンロード」の中にあります') +
      (lost ? `。残した場面の画像${lost}枚は読めなかったので、入っていません` : ''),
  );
};
ACTIONS.exptext = () => {
  const n = Object.keys(store.stills).length;
  openCopyDialog(
    '文字でコピーする',
    '自分あてのメールやメモに貼って残せます。戻すときは「文字を貼って戻す」に貼り付けます。' +
      (n || usedFileIds().size ? `残した場面の画像${n}枚と、メニューの写真${usedFileIds().size}件は入りません。画像も残すなら、ファイルで保存してください。` : ''),
    backupText(false),
    null,
    markBackedUp,
  );
};

/* ---- 控えから戻す ---- */
/* 控えの文字を調べる。使えなければ { problem }、使えれば { list, date, skipped, data } */
function readBackup(text) {
  let o;
  try {
    o = JSON.parse(text);
    if (o.app !== 'sprint-note' || !isPlainObject(o.data)) throw Error('形が違う');
  } catch (err) {
    logError('readBackup', err);
    return { problem: 'スプリントノートの控えではないようです。「sprint-note-日付」という名前のファイルか、コピーした文字の全部かを確かめてください。' };
  }
  if (o.version > SCHEMA_VERSION)
    return { problem: '新しい版のアプリで取った控えです。「設定 → 更新を確かめる」で、このアプリを新しくしてから戻してください。' };
  const list = [],
    data = {},
    from = migrateData(o.data, o.version);
  let skipped = 0;
  for (const c in store) {
    const { good, bad } = normalizeCollection(c, from[c]);
    skipped += bad;
    data[c] = {};
    for (const [id, v] of Object.entries(good))
      if (/^[\w.~:@+-]{1,100}$/.test(id) && !/^\.+$/.test(id)) {
        // 画像が入っていない控えなら、この端末にある画像を消さない
        if (c === 'stills' && v.img === IMAGE_ELSEWHERE && store.stills[id]) v.img = store.stills[id].img;
        list.push([c, id, v]);
        data[c][id] = v;
      } else skipped++;
  }
  if (!list.length) return { problem: 'この控えには、戻せる記録がありません。' };
  return { list, data, skipped, files: o.files, date: /^\d{4}-\d\d-\d\d$/.test(o.date) ? o.date : '' };
}
/* 中身を見せて、確かめてから戻す。今の記録とぶつかるものがあれば、どちらを残すか選べる */
async function confirmRestore(text) {
  await loadImages();
  const r = readBackup(text);
  if (r.problem)
    return openDialog(dialogHead('戻せませんでした') + `<p>${r.problem}</p>`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b),
    clash = r.list.filter(([c, id, v]) => c !== 'settings' && store[c][id] && !same(store[c][id], v)).length,
    now = backupSummary(store);
  openDialog(
    dialogHead('この控えを戻しますか') +
      `<p><b>${r.date ? formatDate(r.date) + 'の控え' : '控え'}</b><br>${backupSummary(r.data) || '設定だけ'}</p>
<p class="s">${now ? `今この端末にある記録（${now}）は、消えずに残ります。` : 'この端末には、まだ記録がありません。'}</p>
${clash ? `<p class="s">同じ日や同じ記録で、中身が違うものが${clash}件あります。どちらを残すか選んでください。</p>` : ''}
<div class="stackbtn">${clash ? '<button class="go" id="rsB">今の内容を残して、足りない分だけ足す</button><button id="rsA">控えの内容にそろえる</button>' : '<button class="go" id="rsA">戻す</button>'}</div>`,
  );
  const run = list => {
    if (!booted) return showToast('読み込み中です。少し待ってからもう一度押してください');
    // 間違えたときに戻せるように、変わる分だけ前の中身を取っておく
    const before = list.map(([c, id]) => [c, id, store[c][id]]);
    const put = l => {
      for (const [c, id, v] of l)
        if (v === undefined) delete store[c][id];
        else store[c][id] = v;
      saveLocal(...l.map(([c, id, v]) => [c, id, v === undefined ? null : v]));
      applyLook(store.settings.main?.look);
      render();
    };
    dialogEl.close();
    put(list);
    restoreFiles(r.files, usedFileIds())
      .then(render)
      .catch(err => {
        logError('写真を戻す', err);
        showToast('記録は戻しましたが、メニューの写真を戻せませんでした。端末の空き容量を確認してください');
      });
    showView('home');
    showUndo(`${list.length}件を戻しました` + (r.skipped ? `。形が合わない${r.skipped}件は除きました` : ''), () =>
      put(before),
    );
  };
  byId('rsA').onclick = () => run(r.list);
  if (clash) byId('rsB').onclick = () => run(r.list.filter(([c, id]) => !store[c][id]));
}
byId('bkfile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = ''; // 同じファイルをもう一度選べるように
  if (f) confirmRestore(await f.text());
};
ACTIONS.imp = () => byId('bkfile').click();
ACTIONS.imptext = () => {
  openDialog(
    dialogHead('文字を貼って戻す') +
      '<label>控えの文字<textarea id="ip" style="min-height:180px"></textarea></label><button class="go" id="ipg">中身を確かめる</button>',
  );
  byId('ipg').onclick = () => confirmRestore(byId('ip').value);
};

/* 端末の記録が壊れていて読めなかったとき。元の文字は S-broken に取ってある */
function showBroken() {
  openDialog(
    dialogHead('記録を読み込めませんでした') +
      `<p>端末に残っていた記録が壊れていて、読めませんでした。控えがあれば、そこから戻せます。</p>
<p class="s">壊れた記録も、消さずに取ってあります。ファイルに保存しておくと、あとで直せることがあります。</p>
<div class="stackbtn"><button class="go" data-act="imp">控えから戻す</button><button id="bkbroken">壊れた記録をファイルに保存</button></div>`,
  );
  byId('bkbroken').onclick = () => saveFile(new File([brokenText], `sprint-note-broken-${todayISO()}.txt`, { type: 'text/plain' }));
}

/* ---- 画面とお知らせ ---- */
addView('backup', {
  leave: () => (readyFiles = null),
  draw: () => {
    if (!readyFiles) prepareFiles();
    loadImages();
    const m = store.settings.main || {},
      fresh = Math.max(0, countRecords() - (m.bkN || 0)),
      now = backupSummary(store);
    setHtml(
      byId('bkstate'),
      `<b>${m.bk ? `最後の控え：${formatDate(m.bk)}` : now ? 'まだ控えがありません' : 'まだ記録がありません'}</b><br><span class="s">${now ? `今の記録：${now}${m.bk && fresh ? `<br>そのあと${fresh}件増えています` : ''}` : '記録が増えたら、ここで控えを取れます。'}</span>`,
    );
  },
});
/* しばらく控えを取っていないときに、控えめに知らせる */
function drawBackupReminder() {
  const m = store.settings.main || {},
    T = todayISO(),
    D = [...listDocs('records').map(r => r.date), ...Object.keys(store.sessions)].filter(d => d <= T).sort(),
    limit = m.bk ? dayAgo(30) : dayAgo(14),
    fresh = countRecords() - (m.bkN || 0), // 前の控えから増えた件数
    due = D.length && ((m.bk || D[0]) <= limit || fresh >= 20) && (!m.bkS || m.bkS <= T);
  setHtml(
    byId('bkup'),
    due
      ? `<div class="card soft up12"><b>記録の控えを取りませんか</b><p class="s" style="margin:4px 0 10px">${m.bk ? `最後の控えは${formatDate(m.bk)}です。` : 'まだ控えがありません。'}記録はこの端末の中だけにあります。</p><div class="row"><button class="go" data-act="exp">控えを取る</button><button class="txt" data-act="bklater">1週間後にまた知らせる</button></div></div>`
      : '',
  );
}
ACTIONS.bklater = () => saveSettings({ bkS: dayAgo(-7) });

fileReady('backup.js', '1.34');
