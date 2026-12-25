'use strict';
/* sections.js
 * 練習の欄（アップ・ドリル・メイン・補強・ダウン）：いつもの内容、並べ替え、隠す、練習中に見る画面
 */
/* ---- いつもの内容 ---- 設定の routines に持つ。まだ変えていなければ texts.js の最初の内容 */
const routineOf = k => store.settings.main?.routines?.[k] || DEFAULT_ROUTINES[k] || [];
const saveRoutine = (k, items) =>
  saveSettings({ routines: { ...store.settings.main?.routines, [k]: items.map(({ name, detail }) => ({ name, detail })) } });
/* 種目の一覧を直す画面：名前と内容を書き、並べ替え、消す。元の細かい設定（本数やレスト）は残す */
function openItemsEditor(title, items, save, reset) {
  let l = items.map(x => ({ ...x }));
  const read = () =>
      dialogEl.querySelectorAll('[data-itemline]').forEach(x => {
        const [i, k] = x.dataset.itemline.split('/');
        l[i][k] = x.value;
      }),
    draw = focus => {
      const y = dialogEl.open ? dialogEl.scrollTop : 0;
      openDialog(
        dialogHead(title, 'やめる') +
          `<div class="up14">${l
            .map(
              (x, i) =>
                `<div class="il"><input data-itemline="${i}/name" value="${escapeHtml(x.name)}" placeholder="名前" aria-label="${i + 1}番目の名前" autocomplete="off"><input data-itemline="${i}/detail" value="${escapeHtml(x.detail || '')}" placeholder="本数・時間（任意）" aria-label="${i + 1}番目の内容" autocomplete="off"><div class="ilb"><button type="button" data-lineact="${i}/-1" aria-label="上へ" ${i ? '' : 'disabled'}>↑</button><button type="button" data-lineact="${i}/1" aria-label="下へ" ${i < l.length - 1 ? '' : 'disabled'}>↓</button><button type="button" data-lineact="${i}/x">削除</button></div></div>`,
            )
            .join('') || '<p class="empty">まだありません。</p>'}</div><p id="dlge" role="alert" style="color:var(--act);margin:0"></p><div class="row"><button type="button" data-lineact="+">＋ 追加</button><button type="button" class="go" data-lineact="ok">保存</button>${reset ? '<button type="button" class="txt" data-lineact="reset">最初の内容に戻す</button>' : ''}</div>`,
      );
      dialogEl.scrollTop = y;
      dialogEl.querySelectorAll('[data-lineact]').forEach(
        b =>
          (b.onclick = async () => {
            read();
            const a = b.dataset.lineact;
            if (a === 'ok') {
              const r = await save(l.map(x => ({ ...x, name: x.name.trim(), detail: (x.detail || '').trim() })).filter(x => x.name));
              if (r !== false) dialogEl.close();
              return;
            }
            if (a === '+') l.push({ name: '', detail: '' });
            else if (a === 'reset') l = reset.map(x => ({ ...x }));
            else {
              const [i, k] = a.split('/');
              if (k === 'x') l.splice(i, 1);
              else [l[i], l[+i + +k]] = [l[+i + +k], l[i]];
            }
            draw(a === '+');
          }),
      );
      if (focus) dialogEl.querySelector(`[data-itemline="${l.length - 1}/name"]`).focus();
    };
  draw();
}
const editRoutine = k =>
  openItemsEditor(`いつもの${SECTION_NAMES[k]}`, routineOf(k), l => saveRoutine(k, l), DEFAULT_ROUTINES[k]);
onClick('routineedit', editRoutine);
/* いつもの内容のうち、まだ入っていないものを足す */
const missingRoutine = (d, k) => {
  const have = sessionOf(d).items.filter(m => sectionOf(m) === k).map(m => m.name);
  return routineOf(k).filter(x => !have.includes(x.name));
};
onClick('routine', v => {
  const [d, k] = v.split('/'),
    add = missingRoutine(d, k);
  if (!add.length) return editRoutine(k);
  updateSession(d, { items: [...sessionOf(d).items, ...sameKind(d, freshItems(add.map(x => ({ ...x, sec: k }))))] }).then(
    ok => ok && showToast(`いつもの${SECTION_NAMES[k]}を入れました`),
  );
});
/* 今日の内容を、これからの「いつもの内容」にする */
onClick('routinesave', v => {
  const [d, k] = v.split('/');
  const old = store.settings.main?.routines?.[k];
  saveRoutine(k, sessionOf(d).items.filter(m => sectionOf(m) === k && !m.hide)).then(
    ok =>
      ok &&
      showUndo(`この内容を「いつもの${SECTION_NAMES[k]}」にしました`, () => {
        const routines = { ...store.settings.main?.routines };
        if (old) routines[k] = old;
        else delete routines[k];
        saveSettings({ routines });
      }),
  );
});

/* ---- 並べ替え・隠す・その場で直す ---- */
const changeItem = (d, i, o) =>
  updateSession(d, { items: sessionOf(d).items.map((m, k) => (k === +i ? { ...m, ...o } : m)) });
/* 同じ欄の中で、1つ上か下と入れ替える */
function swapInSection(items, i, step) {
  const same = items.map((m, k) => k).filter(k => sectionOf(items[k]) === sectionOf(items[i])),
    j = same[same.indexOf(i) + step];
  if (j == null) return null;
  const l = [...items];
  [l[i], l[j]] = [l[j], l[i]];
  return l;
}
onClick('itemmove', v => {
  const [d, i, step] = v.split('/'),
    l = swapInSection(sessionOf(d).items, +i, +step);
  if (l) updateSession(d, { items: l });
});
onClick('itemhide', v => {
  const [d, i] = v.split('/'),
    hide = !sessionOf(d).items[i].hide;
  changeItem(d, i, { hide }).then(ok => ok && hide && showToast('隠しました。「隠した種目」からいつでも出せます'));
});
onClick('itemdrop', v => {
  const [d, i] = v.split('/');
  deleteWithUndo(() => updateSession(d, { items: sessionOf(d).items.filter((_, k) => k !== +i) }));
});
onChange('itemfield', (v, el) => {
  const [d, i, k] = v.split('/'),
    text = el.value.trim();
  if (k === 'name' && !text) {
    el.value = sessionOf(d).items[i].name;
    return showToast('名前は空にできません。消すときは「削除」を押してください');
  }
  changeItem(d, i, { [k]: text });
});
/* その場で直す1行。今日の画面と日誌で同じものを使う */
const editRowHtml = (d, m, i) =>
  `<div class="eit ${m.hide ? 'off' : ''}" data-id="e-${d}-${i}"><input data-itemfield="${d}/${i}/name" value="${escapeHtml(m.name)}" aria-label="名前" autocomplete="off"><textarea data-itemfield="${d}/${i}/detail" rows="${Math.min(4, Math.ceil(m.detail.length / 22) || 1)}" aria-label="内容" placeholder="本数・レストなど">${escapeHtml(m.detail)}</textarea><div class="eb"><button data-itemmove="${d}/${i}/-1" aria-label="上へ">↑</button><button data-itemmove="${d}/${i}/1" aria-label="下へ">↓</button><button data-itemhide="${d}/${i}">${m.hide ? '出す' : '隠す'}</button>${currentDay === d ? `<button data-itemedit="s/${i}">くわしく</button>` : ''}<button data-itemdrop="${d}/${i}">削除</button></div></div>`;
let editingHome = false,
  showHidden = false,
  homeAll = false;
const HOME_ROWS = 12;
ACTIONS.homeedit = () => {
  editingHome = !editingHome;
  render();
};
ACTIONS.homeall = () => {
  homeAll = !homeAll;
  render();
};
ACTIONS.showhidden = () => {
  showHidden = !showHidden;
  render();
};
/* 1種目を短く：「120+80m×3セット」を太く、レストは小さく続ける。同じ距離は2度書かない */
function shortItem(m) {
  if (planTitle(m) !== m.detail) return [m.name, m.detail];
  const at = m.detail.search(/[\s　(（]+(?=つなぎ|レスト|セット間|休憩|ウォークバック)/);
  return at > 0 ? [m.detail.slice(0, at), m.detail.slice(at).trim()] : [m.detail, ''];
}
/* 上から下へ、矢印で進む形。丸を押すと済みになり、次の種目に印が付く */
function flowHtml(d, order, next) {
  let last = onlyMain(sessionOf(d).items) ? 'main' : '';
  return `<div class="flow">${order
    .map(([m, i]) => {
      const k = sectionOf(m),
        head = k !== last ? `<span class="fsec">${SECTION_NAMES[k]}</span>` : '',
        [title, rest] = shortItem(m);
      last = k;
      return `${head}<label class="fl hrow ${m.done ? 'fd' : ''} ${i === next ? 'fnow' : ''} ${m.hide ? 'off' : ''}"><input type="checkbox" data-menucheck="${i}" ${m.done ? 'checked' : ''}><span class="ftx"><b>${escapeHtml(title)}</b>${rest ? `<span class="fdt">${escapeHtml(rest)}</span>` : ''}${groupTag(m)}${dayKind(d) === 'both' ? ' ' + kindTag(m) : ''}${i === next ? '<span class="fnx">次</span>' : ''}${m.times?.length ? `<span class="fti">${escapeHtml(itemTimesText(m))}</span>` : ''}${m.note ? `<span class="fno">${escapeHtml(m.note)}</span>` : ''}</span></label>`;
    })
    .join('')}</div>`;
}
/* その場の編集。「決める」と同じく、1行に1種目の文章で直す */
ACTIONS.homesave = () => {
  if (saveMenuText(todayISO(), byId('hmt').value)) {
    editingHome = false;
    render();
  }
};
/* 今日の画面の「今日のメニュー」 */
function homeMenuHtml(d) {
  const s = sessionOf(d),
    rows = s.items.map((m, i) => [m, i]),
    seen = rows.filter(([m]) => !m.hide),
    hidden = rows.length - seen.length,
    shown = showHidden ? rows : seen,
    groups = bySection(shown),
    order = groups.flatMap(g => g[2]),
    next = order.find(([m]) => !m.done && !m.hide)?.[1],
    // 長い日は、終わった所を飛ばして、次の種目の1つ前から出す
    from = Math.max(0, Math.min(order.findIndex(x => x[1] === next) - 1, order.length - HOME_ROWS)),
    long = !editingHome && order.length > HOME_ROWS + 1,
    part = long && !homeAll ? order.slice(from, from + HOME_ROWS) : order,
    rest = order.length - part.length,
    left = seen.filter(([m]) => !m.done).length;
  const buttons = left
    ? `<button class="go" data-run="s">練習を始める</button><button data-reader="${d}">見やすく表示</button>`
    : '<button data-go="video">動画で確認</button>' + (isDiaryWritten(d) ? '<button data-open="menu/log">日誌を見る</button>' : '<button data-act="writediary">日誌を書く</button>');
  if (!rows.length)
    return `<div class="card w hmc"><h2>今日のメニュー</h2><p class="s up8">まだ決まっていません。</p>${suggestedSetButtons(d)} <button data-open="menu/day">メニューを決める</button>${filesOf('sessions/' + d).length || filesOf('club/' + d).length ? ` <button data-reader="${d}">写真を見る</button>` : ''}</div>`;
  const text = editingHome ? freeText(seen.map(x => x[0])) : '';
  return `<div class="card w hmc"><div class="hmh"><h2>今日のメニュー</h2><span class="s">${seen.length - left} / ${seen.length}</span>${editingHome ? '' : '<button class="hme" data-act="homeedit">編集</button>'}</div>${
    editingHome
      ? `${kindButtons(d)}<textarea id="hmt" rows="${Math.max(5, Math.min(16, text.split('\n').length + 1))}" aria-label="今日のメニューを直す">${escapeHtml(text)}</textarea><p class="s up6">1行に1つ。行を消すと、その種目が消えます。</p><div class="row two2"><button class="go" data-act="homesave">保存</button><button data-act="homeedit">やめる</button></div><button class="txt" data-open="menu/day">並べ替え・隠す・一覧表から足す</button>`
      : `${flowHtml(d, part, next)}${rest ? `<button class="txt" data-act="homeall">全部見る（あと${rest}種目）</button>` : long ? '<button class="txt" data-act="homeall">たたむ</button>' : ''}${hidden ? `<button class="txt" data-act="showhidden">${showHidden ? '隠した種目をしまう' : `隠した種目 ${hidden}`}</button>` : ''}${left || !seen.length ? '' : '<p class="up8 m0">全部終わりました。おつかれさまでした。</p>'}<div class="row two2">${seen.length ? buttons : ''}</div>`
  }</div>`;
}

/* ---- 練習中に見る画面 ----
 * メニューだけを大きく出す。押すと済みの印が付く。チーム練習をまだ始めていない日は、書いてある文章をそのまま並べる */
let reader = null;
const READER_SIZES = [17, 21, 26, 32];
const readerSize = () => {
  const n = store.settings.main?.readSize;
  return READER_SIZES.includes(n) ? n : 21;
};
function openReader(d) {
  reader = { d, last: document.activeElement };
  byId('rd').hidden = false;
  document.body.classList.add('running');
  keepAwake(true);
  drawReader();
  byId('rd').scrollTop = 0;
  byId('rd').querySelector('button')?.focus({ preventScroll: true });
}
function closeReader() {
  if (!reader) return;
  reader = null;
  byId('rd').hidden = true;
  setHtml(byId('rd'), '');
  if (!workout) {
    document.body.classList.remove('running');
    keepAwake(false);
  }
  render();
}
/* チーム練習の文章を、見るだけの行にする */
const clubReaderRows = d => {
  const c = clubOf(d),
    text = clubRunText(c, myGroup());
  if (c.off || !text) return null;
  const blocks = parsePlan(text);
  return blocks.length
    ? { rows: blocks.flatMap(b => itemsForGroup(b.items, b.groups.includes(myGroup()) ? myGroup() : '')), note: blocks.map(b => b.note).filter(Boolean).join('\n') }
    : { rows: [], note: text };
};
function drawReader() {
  if (!reader) return;
  const { d } = reader,
    items = sessionOf(d).items.map((m, i) => [m, i]).filter(([m]) => !m.hide),
    club = isFeatureOn('club') && !items.some(([m]) => m.src === 'club' || m.from === 'club') ? clubReaderRows(d) : null,
    hideDone = !!store.settings.main?.readHide,
    todo = items.filter(([m]) => !m.done),
    next = bySection(todo)[0]?.[2][0],
    pics = [...filesOf('club/' + d), ...filesOf('sessions/' + d)],
    lines = m =>
      `<b>${escapeHtml(m.name)}</b>${m.g ? `<span class="tag">${escapeHtml(m.g)}</span>` : ''}${m.detail ? `<span class="rdd">${escapeHtml(m.detail)}</span>` : ''}${m.note ? `<span class="rdn">${escapeHtml(m.note)}</span>` : ''}`,
    group = (l, row) =>
      bySection(l)
        .map(([, t, part]) => `${onlyMain(l.map(x => x[0])) ? '' : `<h2>${t}</h2>`}${part.map(row).join('')}`)
        .join('');
  byId('rd').style.setProperty('--read', readerSize() + 'px');
  setHtml(
    byId('rd'),
    `<div class="rdtop"><button class="txt" data-act="readerclose">× 閉じる</button><b>${shortDate(d)}</b><span class="nw"><button data-readsize="-1" aria-label="文字を小さく" ${readerSize() === READER_SIZES[0] ? 'disabled' : ''}>小</button><button data-readsize="1" aria-label="文字を大きく" ${readerSize() === READER_SIZES.at(-1) ? 'disabled' : ''}>大</button></span></div>
 ${items.length ? `<div class="row sp rdbar"><span class="s">${items.length - todo.length} / ${items.length} 終わった</span><button class="txt" data-act="readhide" aria-pressed="${hideDone}">${hideDone ? '終わったものも出す' : '終わったものを隠す'}</button></div>` : ''}
 <div class="rdflow">${group(hideDone ? todo : items, ([m, i]) => `<button class="rdi ${m.done ? 'd' : ''} ${next?.[1] === i ? 'now' : ''}" data-readcheck="${i}" aria-pressed="${!!m.done}"><i>${m.done ? '✓' : ''}</i><span>${lines(m)}${m.times?.length ? `<span class="rdt">${escapeHtml(itemTimesText(m))}</span>` : ''}</span></button>`)}</div>
 ${items.length && !todo.length ? '<p class="rde">全部終わりました。おつかれさまでした。</p>' : ''}
 ${club ? `${items.length ? '<h1>チーム練習</h1>' : ''}${group(club.rows.map((m, i) => [m, i]), ([m]) => `<div class="rdi"><i class="dot"></i><span>${lines(m)}</span></div>`)}${club.note ? `<p class="rdn prewrap">${escapeHtml(club.note)}</p>` : ''}` : ''}
 ${pics.length ? `<div class="rdp">${bigFilesHtml(pics)}</div>` : ''}
 ${items.length || club || pics.length ? '' : '<p class="rde">この日のメニューはまだありません。</p>'}
 ${next ? `<div class="rdfoot"><button class="go" data-readcheck="${next[1]}">✓ ${escapeHtml(next[0].name)} 終わった</button></div>` : ''}`,
  );
}
onClick('reader', openReader);
ACTIONS.readerclose = closeReader;
ACTIONS.readhide = () => saveSettings({ readHide: !store.settings.main?.readHide });
onClick('readsize', step => {
  const i = READER_SIZES.indexOf(readerSize()) + +step;
  if (READER_SIZES[i]) saveSettings({ readSize: READER_SIZES[i] });
});
onClick('readcheck', i => {
  const m = sessionOf(reader.d).items[i];
  if (m) changeItem(reader.d, i, { done: !m.done });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && reader && !dialogEl.open) closeReader();
});

/* ---- 場所 ---- すぐ記録に付ける、今いる場所 */
const knownPlaces = () => [
  ...new Set([
    ...listDocs('records').sort((a, b) => b.at - a.at).map(r => r.place),
    ...listDocs('clubslots').map(s => s.place),
    ...listDocs('plans').map(p => p.place),
  ].filter(Boolean)),
];
const placeButton = () => {
  const p = store.settings.main?.place;
  return `<button type="button" class="txt placeb" data-act="place">場所：${p ? escapeHtml(p) : '付けない'}　変える</button>`;
};
ACTIONS.place = () => {
  const empty = listDocs('records').filter(r => recordKind(r) === 'practice' && !r.place);
  openForm(
    '練習の場所',
    [
      ['place', '場所（空にすると付けません）', 'list', knownPlaces()],
      ...(empty.length ? [['fill', '今までの練習の記録', 'sel', [['', 'そのまま'], ['1', `場所が空の${empty.length}件にも入れる`]]]] : []),
    ],
    { place: store.settings.main?.place || '' },
    v => {
      if (v.fill && !v.place) return '入れる場所を書いてください';
      const apply = () => {
        saveSettings({ place: v.place });
        if (v.fill) empty.forEach(({ id, ...r }) => saveDoc('records', id, { ...r, place: v.place }));
      };
      if (v.fill) deleteWithUndo(apply, `${empty.length}件に「${v.place}」を入れました`);
      else apply();
      return true;
    },
  );
};

const isStrayRest = m => /^r\s*[=＝:：]$/i.test(m.name) && !m.times?.length;
function joinStrayRests(items) {
  const out = [];
  for (const m of items) {
    const prev = out.at(-1);
    if (prev && isStrayRest(m)) {
      const add = tidyDetail(tidyLine(m.name + m.detail), /\+/.test(prev.detail), prev.detail);
      out[out.length - 1] = { ...prev, detail: [prev.detail, add].filter(Boolean).join('　').slice(0, 160) };
    } else out.push(m);
  }
  return out;
}
function repairStrayRests() {
  for (const c of ['sessions', 'sets'])
    for (const [id, o] of Object.entries(store[c]))
      if (o.items?.slice(1).some(isStrayRest)) saveDoc(c, id, { ...o, items: joinStrayRests(o.items) });
}

fileReady('sections.js', '1.34');
