'use strict';
/* training.js
 * 練習：メニューを決める（練習の前）、日誌（練習のあと）、メニュー一覧表、意識、図鑑（文章の読み取りは parse.js、貼り付けの画面は plan.js、欄の並べ替えは sections.js）
 */
/* ---- 意識・メニュー・技術 ---- */
const addCue = (text, phase) => {
  if (listDocs('cues').some(c => c.text === text && c.state !== 'done')) return showToast('すでに意識中です');
  saveDoc('cues', newId(), { text, phase: phase || '全体', state: 'now', at: Date.now() }).then(
    k => k && showToast('意識に追加しました'),
  );
};
function drawCue() {
  const l = listDocs('cues').sort((a, b) => b.at - a.at),
    f = (q, t) =>
      q.length
        ? q
            .map(
              c =>
                `<div class="item"><h3>${escapeHtml(c.text)}</h3><div class="row sp"><span class="tag">${escapeHtml(c.phase)}</span><span><button class="txt" data-cuestate="${c.id}">${c.state === 'done' ? '意識中に戻す' : '身についた'}</button><span class="nw"><button class="txt" data-edit="cues/${c.id}">編集</button><button class="txt" data-remove="cues/${c.id}">削除</button></span></span></div></div>`,
            )
            .join('')
        : `<p class="empty">${t}</p>`;
  setHtml(
    byId('cues'),
    f(
      l.filter(c => c.state !== 'done'),
      'まだありません。上のボタンか、図鑑から追加できます。',
    ),
  );
  setHtml(
    byId('cues2'),
    f(
      l.filter(c => c.state === 'done'),
      'できるようになった意識がここに並びます。',
    ),
  );
}
const sessionOf = d => ({
  items: [],
  hard: null,
  memo: '',
  cond: '',
  sleep: null,
  sore: [],
  body: {},
  tags: [],
  why: [],
  ...store.sessions[d],
});
/* その種目がチーム練習か。src が club のものは「チーム練習」の画面から来たもの、team は自分で付けた印 */
const isTeamItem = m => m.src === 'club' || !!m.team;
/* その日のメニューが 'team'（全部チーム）・'own'（全部自主練）・'both'（両方）のどれか */
const dayKind = d => {
  const s = sessionOf(d);
  if (!s.items.length) return s.team ? 'team' : 'own';
  const n = s.items.filter(isTeamItem).length;
  return !n ? 'own' : n === s.items.length ? 'team' : 'both';
};
/* 「チーム練習」の画面から来た種目は、自主練に変えても出どころ（from）を残す。
 * 戻したときに元どおりになり、週の一覧に二重に出ない */
const asKind = (m, team) => {
  const { src, team: _, from, ...rest } = m,
    fromClub = src === 'club' || from === 'club';
  if (fromClub) return team ? { ...rest, src: 'club' } : { ...rest, from: 'club' };
  return { ...rest, ...(src && { src }), ...(team && { team: true }) };
};
/* 足す種目を、その日と同じほうにそろえる */
const sameKind = (d, items) =>
  dayKind(d) === 'team' ? items.map(m => (m.src ? m : { ...m, team: true })) : items;
const groupTag = m => (m.g ? ` <span class="tag">${escapeHtml(m.g)}</span>` : '');
const kindTag = m => `<span class="tag">${isTeamItem(m) ? 'チーム練習' : '自主練'}</span>`;
/* 種目ごとの切り替えは、両方ある日か、「種目ごとに分ける」を押したときだけ出す */
let splitKind = false;
ACTIONS.splitkind = () => {
  splitKind = !splitKind;
  render();
};
/* 「どちらの練習か」を選ぶ2つのボタン。押すと、その日の全部が変わる */
const kindButtons = d => {
  const kind = dayKind(d);
  return `<div class="row kindrow"><div class="seg">${[
    ['own', '自主練'],
    ['team', 'チーム練習'],
  ]
    .map(x => `<button data-daykind="${d}/${x[0]}" aria-pressed="${kind === x[0]}">${x[1]}</button>`)
    .join('')}</div>${currentView === 'menu' && sessionOf(d).items.length > 1 && kind !== 'both' ? `<button class="txt" data-act="splitkind">${splitKind ? '分けるのをやめる' : '種目ごとに分ける'}</button>` : ''}${kind === 'both' ? '<span class="s">両方の種目があります</span>' : ''}</div>`;
};
onClick('daykind', v => {
  const [d, kind] = v.split('/'),
    team = kind === 'team',
    items = sessionOf(d).items;
  if (dayKind(d) === kind) return;
  // 両方ある日に全部を変えるのは、分けた手間が消えるので、元に戻せるようにする
  deleteWithUndo(
    () => updateSession(d, { team, items: items.map(m => asKind(m, team)) }),
    `${team ? 'チーム練習' : '自主練'}にしました`,
  );
});
onClick('itemkind', v => {
  const [d, i] = v.split('/');
  updateSession(d, {
    items: sessionOf(d).items.map((m, k) => (k === +i ? asKind(m, !isTeamItem(m)) : m)),
  });
});
const updateSession = (d, o) => saveDoc('sessions', d, { ...sessionOf(d), ...o });
const addMenuItem = (d, name, detail) =>
  updateSession(d, { items: [...sessionOf(d).items, ...sameKind(d, [{ name, detail, done: false, sec: sectionOfKind(menuLibrary().find(l => l.name === name)?.kind) }])] }).then(
    k => k && showToast(formatDate(d) + 'に追加しました'),
  );
const feelingTags = () => store.settings.main?.tags || DEFAULT_TAGS;
function previousSameMenu(m) {
  const d = Object.keys(store.sessions)
    .filter(k => k < currentDay && store.sessions[k].items?.some(i => i.name === m.name))
    .sort()
    .at(-1);
  if (!d) return '';
  const s = sessionOf(d),
    p = s.items.find(i => i.name === m.name),
    df =
      !isCombo(effectiveSets(m)) && m.times?.length && p.times?.length
        ? average(m.times) - average(p.times)
        : null;
  return `<p class="s">前回 ${formatDate(d)}：${p.times?.length ? escapeHtml(itemTimesText(p)) : 'タイムなし'}${df != null ? `　平均の差 ${df > 0 ? '+' : ''}${df.toFixed(2)}秒` : ''}${s.tags.length ? '　' + escapeHtml(s.tags.join('・')) : ''}</p>`;
}
/* 種目の一覧：最初の10種も自分の追加分も同じように編集できる */
const PRESET_LIBRARY = PRESET_MENUS.map((l, i) => ({
  id: 'p' + i,
  name: l[0],
  detail: l[1],
  kind: l[2],
  aim: l[3],
  phase: l[4],
  point: l[5],
  miss: l[6],
  g: l[7],
}));
const menuLibrary = () =>
  [
    // ハードルと跳躍の練習は、その種目を選んだ人か、自分で直した人にだけ出す
    ...PRESET_LIBRARY.filter(p => hasGroup(p.g) || store.drills[p.id]).map(p => ({ ...p, ...store.drills[p.id] })),
    ...listDocs('drills').filter(d => !/^p\d+$/.test(d.id)),
  ]
    .filter(d => !d.hide)
    .map(d => ({ ...d, kind: d.kind || 'マイメニュー' }))
    .map((d, i) => [d, placeIn('libOrder', d.id, i)])
    .sort((a, b) => a[1] - b[1])
    .map(x => x[0]);
/* 並べ替えた順番。まだ並べていないものは、元の順で後ろに置く */
const placeIn = (key, id, i) => {
  const at = store.settings.main?.[key]?.indexOf(id) ?? -1;
  return at < 0 ? 1e4 + i : at;
};
const menuKinds = () =>
  [...new Set(['アップ', 'ドリル', 'スプリント', 'ジャンプ', '補強', 'ダウン', ...menuLibrary().map(l => l.kind)])]
    .map((k, i) => [k, placeIn('kindOrder', k, i)])
    .sort((a, b) => a[1] - b[1])
    .map(x => x[0]);
/* 分類から、入れる欄を決める */
const KIND_SECTIONS = { アップ: 'up', ドリル: 'drill', 補強: 'sup', ダウン: 'down' };
const sectionOfKind = k => KIND_SECTIONS[k] || 'main';
/* この60日で3回以上入れた種目。多い順に6つまで */
const frequentMenus = () => {
  const by = new Map(),
    from = dayAgo(60);
  for (const d of Object.keys(store.sessions).sort())
    if (d >= from)
      for (const m of sessionOf(d).items) by.set(m.name, { n: (by.get(m.name)?.n || 0) + 1, m });
  return [...by.values()].filter(x => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 6);
};
let sortingLibrary = false;
ACTIONS.sortlib = () => {
  sortingLibrary = !sortingLibrary;
  render();
};
const swapped = (l, a, b) => {
  const q = [...l];
  [q[a], q[b]] = [q[b], q[a]];
  return q;
};
onClick('libmove', v => {
  const [id, step] = v.split('/'),
    all = menuLibrary(),
    kind = all.find(x => x.id === id).kind,
    same = all.filter(x => x.kind === kind).map(x => x.id),
    i = same.indexOf(id),
    j = i + +step;
  if (j < 0 || j >= same.length) return;
  const next = swapped(same, i, j);
  saveSettings({ libOrder: menuKinds().flatMap(k => (k === kind ? next : all.filter(x => x.kind === k).map(x => x.id))) });
});
onClick('kindmove', v => {
  const at = v.lastIndexOf('/'),
    used = menuKinds().filter(k => menuLibrary().some(l => l.kind === k)),
    i = used.indexOf(v.slice(0, at)),
    j = i + +v.slice(at + 1);
  if (j >= 0 && j < used.length) saveSettings({ kindOrder: swapped(used, i, j) });
});
const sortedSets = () =>
  listDocs('sets').sort(
    (a, b) => (a.wd === '' ? 9 : (+a.wd + 6) % 7) - (b.wd === '' ? 9 : (+b.wd + 6) % 7) || a.at - b.at,
  );
let sortingDay = false;
ACTIONS.sortday = () => {
  sortingDay = !sortingDay;
  render();
};
/* メニューの決め方。押した順ではなく、手間の少ない順に並べる */
const planChoicesHtml = d =>
  `${suggestedSetButtons(d)}<div class="mt">${[
    ['paste', '届いたメニューを貼り付ける', 'LINEなど。日付や組も見分けます'],
    ['menushare', '前のメニューをコピー・写真で保存', '日にちを選んで、文章か1枚の写真に'],
  ]
    .map(([k, t, s]) => `<button data-act="${k}"><span class="grow"><b class="block">${t}</b><span class="s">${s}</span></span></button>`)
    .join('')}</div>`;
/* 自分で文章を書いて決める */
const freeDrafts = {};
let freeOpen = false,
  freeDay = '';
const freeItems = d => sessionOf(d).items.filter(m => !m.hide);
function drawFree() {
  const d = currentDay,
    l = freeItems(d),
    box = byId('freet');
  // 書きかけは日ごとに取っておく。日付を変えたり、ほかの画面を見たりしても消えない
  if (freeDay !== d) {
    freeDrafts[freeDay] = freeOpen || !freeItems(freeDay).length ? box.value : '';
    freeDay = d;
    box.value = freeDrafts[d] || '';
    freeOpen = l.length > 0 && !!box.value;
  }
  byId('freebox').hidden = l.length > 0 && !freeOpen;
  byId('freestop').hidden = !l.length;
  byId('freeh').textContent = l.length ? '文章で直す' : `${d === todayISO() ? '今日' : shortDate(d)}は何をしますか`;
  byId('psess').hidden = l.length > 0 && freeOpen;
}
ACTIONS.freeedit = () => {
  freeOpen = true;
  render();
  const box = byId('freet');
  box.value = freeText(freeItems(currentDay));
  box.rows = Math.min(18, box.value.split('\n').length + 2);
  scrollTo(0, 0);
};
const closeFree = () => {
  freeOpen = false;
  byId('freet').value = '';
  byId('freet').rows = 6;
  byId('freet').blur();
  render();
  scrollTo(0, 0);
};
ACTIONS.freestop = closeFree;
ACTIONS.freego = async () => {
  const d = currentDay,
    before = freeItems(d),
    typed = byId('freet').value,
    plan = before.length ? [] : parsePlan(typed);
  // 組に分かれた文章や、何日分もある文章は、確認の画面で自分の分を選ぶ
  if (plan.length > 1 || plan[0]?.groups.length) return openPastePreview(plan, typed, { date: plan.length > 1 ? undefined : plan[0].date || d });
  if (saveMenuText(d, typed)) closeFree();
};
/* 文章のとおりに、その日のメニューを入れ替える。入れられなければ false */
function saveMenuText(d, text) {
  const s = sessionOf(d),
    before = freeItems(d),
    l = readFree(text, before);
  if (!l.length) {
    showToast(before.length ? '1つ以上書いてください。1つも残さないときは、「決める」で種目を削除します' : 'やることを1行書いてください');
    return false;
  }
  // 隠してある種目は文章に出ないので、そのまま残す
  const items = [
    ...l.map(m => (before.includes(m) || m.done !== undefined ? m : sameKind(d, freshItems([m]))[0])),
    ...s.items.filter(m => m.hide),
  ];
  if (before.length) deleteWithUndo(() => updateSession(d, { items }), 'メニューを直しました');
  else {
    updateSession(d, { items });
    showToast(d === todayISO() ? '決まりました。「今日」に並んでいます' : `${shortDate(d)}のメニューが決まりました`);
  }
  return true;
}
/* 練習の前：その日のメニューを決める */
function planItemsHtml(d) {
  const s = sessionOf(d),
    rows = s.items.map((m, i) => [m, i]),
    groups = Object.fromEntries(bySection(rows.filter(([m]) => sortingDay || !m.hide)).map(([k, , l]) => [k, l])),
    hidden = rows.filter(([m]) => m.hide).length,
    coming = d >= todayISO(), // 過ぎた日には、空の欄を出さない
    row = ([m, i]) => (sortingDay ? editRowHtml(d, m, i) : planItemHtml(m, i)),
    name = d === todayISO() ? '今日' : shortDate(d),
    solo = onlyMain(s.items),
    sections = SECTIONS.map(([k, t]) => {
      const l = groups[k] || [],
        fixed = ['up', 'drill', 'down'].includes(k);
      if (!l.length) return '';
      const same = fixed && JSON.stringify(routineOf(k).map(x => [x.name, x.detail || ''])) === JSON.stringify(l.map(([m]) => [m.name, m.detail]));
      return `<section class="secb" data-id="sec-${k}">${solo ? '' : `<div class="row sp sech"><h3>${t}</h3><span class="nw">${fixed && !same ? `<button class="txt" data-routinesave="${d}/${k}">いつもの内容にする</button>` : ''}<button class="txt" data-secadd="${k}" aria-label="${t}に足す">＋ 足す</button></span></div>`}${l.map(row).join('')}</section>`;
    }).join(''),
    // 使う人だけが開く。決めるたびに目に入らないよう、たたんでおく
    empty = ['up', 'drill', 'down'].filter(k => !groups[k]?.length),
    routines =
      coming && empty.length
        ? `<details class="fold" data-id="routines"><summary>いつもの${SECTION_NAMES[empty[0]]}${empty.length > 1 ? 'など' : ''}を入れる</summary>${empty
            .map(k => {
              const missing = missingRoutine(d, k);
              return `<div class="secq up10" data-id="rt-${k}"><div class="row">${missing.length ? `<button data-routine="${d}/${k}">いつもの${SECTION_NAMES[k]}を入れる</button>` : `<b>${SECTION_NAMES[k]}</b>`}<button class="txt" data-routineedit="${k}">内容を編集</button></div>${missing.length ? `<p class="s m0 clamp">${escapeHtml(missing.map(x => x.name).join('、'))}</p>` : ''}</div>`;
            })
            .join('')}</details>`
        : '';
  if (!rows.length) return `<h2 class="up28">ほかの決め方</h2>${planChoicesHtml(d)}${routines}`;
  return `<div class="row sp up12"><h2 class="m0">${name}のメニュー</h2><button class="txt" data-act="sortday" id="logsort">${sortingDay ? '並べ替えを終える' : '並べ替え・隠す'}</button></div>
 <div class="row two2" id="logtop"><button class="go" data-run="s" id="logrun">練習を始める</button><button id="logread" data-reader="${d}">見やすく表示</button></div><button class="w100" data-act="freeedit">文章で直す・書き足す</button><button class="w100" data-act="drawer">メニュー一覧表から足す</button><button class="w100" data-menushare="d/${d}">コピー・写真で保存</button>${sections}${hidden && !sortingDay ? `<p class="s">隠した種目が${hidden}つあります。「並べ替え・隠す」で出せます。</p>` : ''}
 <div class="row nw up12"><button class="txt" data-act="saveset">このメニューを一覧表に登録</button></div>${routines}
 <details class="fold" data-id="morechoices"><summary>ほかのメニューも足す</summary>${planChoicesHtml(d)}<button data-act="pick">種目を1つ選んで足す</button></details>`;
}
const planItemHtml = (m, i) =>
  `<div class="item pitem" data-id="p-${currentDay}/${i}"><div class="row sp"><span class="grow200"><b>${escapeHtml(m.name)}</b>${groupTag(m)}${m.done ? ' <span class="tag">終わった</span>' : ''}<br>${escapeHtml(m.detail)}</span><span class="nw"><button class="txt" data-itemedit="s/${i}">編集</button><button class="txt" data-itemremove="s/${i}">削除</button></span></div>${m.note ? `<p class="s prewrap m0">${escapeHtml(m.note)}</p>` : ''}${previousSameMenu(m)}</div>`;
/* 練習のあと：やったことを残す。欄を足すのは「決める」のほう */
function logItemsHtml(d) {
  const rows = sessionOf(d).items.map((m, i) => [m, i]),
    seen = rows.filter(([m]) => !m.hide),
    hidden = rows.length - seen.length;
  if (!rows.length) return '<p class="empty m0">この日のメニューはまだありません。</p><button data-tab="menu/day">メニューを決める</button>';
  return (
    bySection(seen)
      .map(([k, t, l]) => `<section class="secb" data-id="log-${k}">${onlyMain(sessionOf(d).items) ? '' : `<h3 class="hsec">${t}</h3>`}${l.map(([m, i]) => logItemHtml(m, i)).join('')}</section>`)
      .join('') + (hidden ? `<p class="s">隠した種目が${hidden}つあります。「決める」の「並べ替え・隠す」で出せます。</p>` : '')
  );
}
const logItemHtml = (m, i) =>
  `<div class="item mitem" data-id="${currentDay}/${i}"><div class="row sp"><label class="chk grow200"><input type="checkbox" data-menucheck="${i}" ${m.done ? 'checked' : ''}><span class="${m.done ? 'done' : ''} m0"><b>${escapeHtml(m.name)}</b>${groupTag(m)}<br>${escapeHtml(m.detail)}</span></label>${splitKind || dayKind(currentDay) === 'both' ? `<button class="kind" data-itemkind="${currentDay}/${i}" aria-label="${isTeamItem(m) ? 'チーム練習' : '自主練'}。押すと変わります">${isTeamItem(m) ? 'チーム練習' : '自主練'} ⇄</button>` : ''}<span class="nw"><button class="txt" data-itemedit="s/${i}">編集</button><button class="txt" data-itemremove="s/${i}">削除</button></span></div>${m.note ? `<p class="s prewrap">${escapeHtml(m.note)}</p>` : ''}${m.memo ? `<p class="s">${escapeHtml(m.memo)}</p>` : ''}${
                m.times?.length
                  ? `${timeGroups(m)
                      .map(
                        ([label, t]) =>
                          `<div class="times">${label ? `<small>${label}</small> ` : ''}${formatTimes(t)}</div><p class="s">最速 ${Math.min(...t).toFixed(2)}　平均 ${average(t).toFixed(2)}</p>`,
                      )
                      .join('')}`
                  : ''
              }${previousSameMenu(m)}${(sectionOf(m) === 'main' && !isEasyItem(m)) || m.times?.length ? `<form class="row up6" data-timeform="${i}"><input type="text" inputmode="decimal" placeholder="タイム 4.12" aria-label="${escapeHtml(m.name)}のタイム" autocomplete="off" style="flex:1"><button>記録</button></form>` : ''}</div>`;
function drawMenu() {
  const s = sessionOf(currentDay),
    A = document.activeElement;
  byId('d-day').value = currentDay;

  setHtml(byId('daykind'), kindButtons(currentDay));
  setHtml(byId('sess'), logItemsHtml(currentDay));
  setHtml(byId('psess'), planItemsHtml(currentDay));
  drawFree();
  byId('sortlib').textContent = sortingLibrary ? '並べ替えを終える' : '並べ替え';
  // 写真を付けるボタンは出さない。前に付けたものは、見られて消せるように残す
  setHtml(byId('logfiles'), filesOf('sessions/' + currentDay).length ? filesHtml('sessions/' + currentDay, '') : '');
  [
    ['s-hard', s.hard || ''],
    ['s-memo', s.memo || ''],
    ['s-sleep', s.sleep ?? ''],
  ].forEach(([i, v]) => {
    if (A !== byId(i)) byId(i).value = v;
  });
  showMemoCue();
  // 「記録」に入れたこの日のタイムも、ここで見えるようにする
  const today = listDocs('records').filter(r => r.date === currentDay);
  setHtml(
    byId('dayrecs'),
    today.length
      ? `<p class="up12 m0"><span class="s">この日の記録</span>　${today.map(r => `${escapeHtml(eventName(r.dist))} <b>${r.time.toFixed(2)}</b>${r.meet ? `（${escapeHtml(r.meet)}）` : ''}`).join('　')}</p>`
      : '',
  );
  setHtml(byId('condL'), conditionHtml(currentDay, s));
  byId('bsum').textContent = soreTexts(s).join('、') || 'なし';
  setHtml(
    byId('tagsd'),
    [...new Set([...feelingTags(), ...s.tags])]
      .map(
        x =>
          `<button data-daytag="${escapeHtml(x)}" aria-pressed="${s.tags.includes(x)}">${escapeHtml(x)}</button>`,
      )
      .join(''),
  );
  drawInsights();
  const T = sortedSets();
  setHtml(
    byId('sets'),
    T.length
      ? T.map(
          t =>
            `<div class="fold"><button class="setb" data-run="${t.id}">${t.wd !== '' ? `<span class="tag">${WEEKDAYS[t.wd]}曜</span> ` : ''}<strong>${escapeHtml(t.name)}</strong>${t.memo ? `<br><span class="s">${escapeHtml(t.memo)}</span>` : ''}${t.items.map((m, i) => `<span style="display:block;padding:7px 0;border-top:1px solid var(--line);margin-top:${i ? 0 : 10}px"><b>${escapeHtml(m.name)}</b>　<span class="s">${escapeHtml(m.detail)}</span></span>`).join('') || '<br><span class="s">まだ中身がありません</span>'}</button><div class="row up12"><button class="go" data-run="${t.id}">練習を始める</button><button data-pick="${t.id}">＋ メニュー</button>${t.items.length ? `<button data-setitems="${t.id}">中身を編集</button><button data-menushare="s/${t.id}">コピー・写真</button>` : ''}<span class="nw"><button class="txt" data-edit="sets/${t.id}">名前・曜日</button><button class="txt" data-remove="sets/${t.id}">削除</button></span></div></div>`,
        ).join('')
      : '<p class="empty">「月曜 加速の日」のように、よくやる組み合わせをまとめておけます。</p>',
  );
  const L = menuLibrary(),
    often = sortingLibrary ? [] : frequentMenus(),
    kinds = menuKinds()
      .map(k => [k, L.filter(l => l.kind === k)])
      .filter(x => x[1].length),
    arrows = (name, id, i, n, t) =>
      `<span class="nw"><button class="txt" data-${name}="${escapeHtml(id)}/-1" aria-label="${escapeHtml(t)}を上へ" ${i ? '' : 'disabled'}>↑</button><button class="txt" data-${name}="${escapeHtml(id)}/1" aria-label="${escapeHtml(t)}を下へ" ${i < n - 1 ? '' : 'disabled'}>↓</button></span>`;
  setHtml(
    byId('lib'),
    (often.length
      ? `<details class="fold" data-id="k-often" open><summary>よく使う（${often.length}）</summary>${often
          .map(({ m, n }) => `<div class="item row sp"><span class="grow200"><b>${escapeHtml(m.name)}</b>　<span class="s">${n}回</span><br>${escapeHtml(m.detail)}</span><button data-addagain="${escapeHtml(JSON.stringify(menuCore(m)))}">今日に入れる</button></div>`)
          .join('')}</details>`
      : '') +
      kinds
        .map(
          ([k, q], ki) =>
            `${sortingLibrary ? `<div class="row sp kindline"><span class="s">「${escapeHtml(k)}」の順番</span>${arrows('kindmove', k, ki, kinds.length, k)}</div>` : ''}<details class="fold" data-id="k-${escapeHtml(k)}"><summary>${escapeHtml(k)}（${q.length}）</summary>` +
            q
              .map(
                (l, i) =>
                  `<div class="item row sp" data-id="lib-${l.id}"><span class="grow200"><b>${escapeHtml(l.name)}</b><br>${escapeHtml(l.detail)}</span>${sortingLibrary ? arrows('libmove', l.id, i, q.length, l.name) : `<span class="nw"><button class="txt" data-edit="drills/${l.id}">編集</button><button class="txt" data-remove="drills/${l.id}">削除</button></span>`}</div>`,
              )
              .join('') +
            '</details>',
        )
        .join(''),
  );
  byId('rst').hidden = !listDocs('drills').some(d => d.hide);
}
const suggestedSetButtons = d =>
  sortedSets()
    .filter(t => t.wd !== '' && +t.wd === parseDate(d).getDay() && t.items.length)
    .map(
      t =>
        `<button class="go up10" data-useset="${t.id}">${WEEKDAYS[t.wd]}曜の「${escapeHtml(t.name)}」を入れる</button>`,
    )
    .join('');
/* 文章をどう読み取ったか。思っていたのと違うときに気づけるようにする */
const readingText = m => {
  const e = effectiveSets(m);
  if (isCombo(e))
    return `${e.parts.map((x, i) => x + 'm' + (i < e.gaps.length ? ` →（${formatDuration(e.gaps[i])}）→ ` : '')).join('')} を${e.n}セット、セット間${formatDuration(e.r)}`;
  const q = parseMenuDetail(m.detail);
  return [`${e.n}本`, (m.r ?? q.r) && 'レスト' + formatDuration(e.r)].filter(Boolean).join('、');
};
const menuCore = m => {
  const o = { name: m.name, detail: m.detail || '' };
  ['n', 'r', 'k', 'dm', 'q', 'parts', 'gaps', 'walk', 'sec'].forEach(x => {
    if (m[x] != null) o[x] = m[x];
  });
  if (m.note) o.note = m.note;
  if (m.g) o.g = m.g;
  return o;
};
const freshItems = (l, src) => l.map(m => ({ ...menuCore(m), done: false, ...(src && { src }) }));
const moveDay = n => {
  const d = parseDate(currentDay);
  d.setDate(d.getDate() + n);
  changeDay(toISODate(d));
};
const changeDay = d => {
  document.activeElement?.blur();
  currentDay = d || todayISO();
  selectedPart = null;
  render();
};
byId('d-prev').onclick = () => moveDay(-1);
byId('d-next').onclick = () => moveDay(1);
byId('d-day').onchange = e => changeDay(e.target.value);
byId('s-sleep').onchange = e => {
  const n = parseNumber(e.target.value);
  updateSession(currentDay, { sleep: n >= 0 && n <= 24 ? n : null });
};
/* 組の練習では、入れた順に 80m・120m・80m… と割り当てる */
function addTimes(m, ts) {
  const e = effectiveSets(m),
    old = m.times || [],
    times = [...old, ...ts];
  if (!isCombo(e)) return { times };
  const tp = timeParts(m) || old.map((_, i) => i % e.parts.length),
    from = tp.length ? tp.at(-1) + 1 : 0;
  return { times, tp: [...tp, ...ts.map((_, i) => (from + i) % e.parts.length)] };
}
byId('sess').addEventListener('submit', e => {
  e.preventDefault();
  const i = +e.target.dataset.timeform,
    inp = e.target.querySelector('input'),
    ts = inp.value
      .normalize('NFKC')
      .split(/[^0-9.]+/)
      .filter(Boolean)
      .map(Number)
      .filter(t => t > 0 && t < 999);
  if (!ts.length) return showToast('タイムを数字で入れてください（例 4.12）');
  inp.blur();
  inp.value = '';
  updateSession(currentDay, {
    items: sessionOf(currentDay).items.map((m, k) =>
      k === i ? { ...m, ...addTimes(m, ts), done: true } : m,
    ),
  });
  document.querySelector(`[data-timeform="${i}"] input`)?.focus();
});
onStart(() =>
  setHtml(
    byId('s-hard'),
    '<option value="">未記入</option>' +
      HARD_WORDS.slice(1)
        .map((w, i) => `<option value="${i + 1}">${i + 1}　${w}</option>`)
        .join(''),
  ),
);
byId('s-hard').onchange = e => updateSession(currentDay, { hard: +e.target.value || null });
/* メモを1文ずつに分ける。1文ならそのまま、いくつかあれば選んで「意識」に入れる */
const memoLines = () =>
  byId('s-memo')
    .value.split(/[\n。]+/)
    .map(x => x.trim())
    .filter(Boolean);
const showMemoCue = () => (byId('memocue').hidden = !memoLines().length);
byId('s-memo').addEventListener('input', showMemoCue);
ACTIONS.memocue = () => {
  const l = memoLines(),
    add = x => addCue(x.slice(0, 60));
  if (l.length < 2) return l[0] && add(l[0]);
  openOptions('どれを意識しますか', l.map(x => ({ t: x, f: () => add(x) })));
};
byId('s-memo').onchange = e =>
  updateSession(currentDay, { memo: e.target.value });
setHtml(
  byId('phase'),
  `<svg viewBox="0 0 360 178" role="img" aria-label="加速は前傾、最大疾走は直立、維持はリラックスした姿勢">
<rect y="128" width="360" height="50" rx="6" fill="var(--track)"/><path d="M108 128v50M252 128v50" stroke="var(--chalk)" stroke-width="3"/>
<g font-size="13" fill="var(--chalk)" text-anchor="middle"><text x="54" y="150">加速</text><text x="54" y="168">0〜30m</text><text x="180" y="150">最大疾走</text><text x="180" y="168">30〜70m</text><text x="306" y="150">維持</text><text x="306" y="168">70〜100m</text></g>
<g fill="none" stroke="var(--ink)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
<path d="M46 82L74 47M46 82L30 103L12 124M46 82L70 88L60 108M71 51L58 68L70 78M71 51L88 62L98 50"/>
<path d="M178 80L184 36M178 80L182 102L178 124M178 80L204 84L198 106M183 42L166 56L156 44M183 42L196 58L210 48"/>
<path d="M304 80L308 36M304 80L306 102L300 124M304 80L328 88L318 108M308 42L292 57L282 47M308 42L320 58L333 50"/></g>
<g fill="var(--ink)"><circle cx="84" cy="34" r="10"/><circle cx="187" cy="20" r="10"/><circle cx="311" cy="20" r="10"/></g></svg>`,
);
/* ---- 図鑑 ----
 * 4つに分けて出す。言葉で探したときは、全部の中から出す */
const TECH_SECTIONS = [
  ['body', '体の使い方'],
  ['myth', 'よくある誤解'],
  ['menu', '練習'],
  ['src', '資料'],
];
let techSection = 'body',
  techTag = 'すべて';
/* 文中では「Haugenほか 2019」だけを出す。著者がないものは題名のまま */
const shortSource = t => t.match(/（([^（）]*\d{4})）$/)?.[1] || t;
/* 探している言葉 */
const techQuery = () => byId('q').value.trim();
/* 資料の印。だれでも全文を読める所と、日本語の所を、リンク先で見分ける */
const sourceMarks = url => [
  ...(/jaaf\.or|shimane|jstage|nsca-japan|tsukuba/.test(url) ? ['日本語'] : []),
  ...(/pmc\.ncbi|jaaf\.or|shimane|nsca-japan|tsukuba|sportperfsci|ljmu/.test(url) ? ['全文無料'] : []),
];
const sourceLinks = keys =>
  keys?.length
    ? `<p class="s">資料：${keys.map(k => `<a href="${SOURCES[k][1]}">${shortSource(SOURCES[k][0])}</a>`).join('、')}</p>`
    : '';
const cueRows = (phase, list) =>
  list
    .map(
      x =>
        `<div class="item row sp"><span class="grow200">${x}</span><button data-techcue="${phase}|${x}">意識に追加</button></div>`,
    )
    .join('');
const techHtml = {
  body: hit =>
    TECH_POINTS.filter(t => hasGroup(t.g))
      .filter(t => hit(t.phase, t.title, t.why, ...t.cues, ...t.form))
      .map(
        t =>
          `<details class="fold" data-id="${techTag}${techQuery()}-${t.title}" ${techTag === 'すべて' && !techQuery() ? '' : 'open'}><summary>${t.title}</summary><p>${t.why}</p>${t.cues.length ? `<h3>意識する言葉の例</h3>${cueRows(t.phase, t.cues)}` : ''}${t.form.length ? `<h3 class="up18">体の形</h3>${cueRows(t.phase, t.form)}` : ''}${sourceLinks(t.src)}</details>`,
      )
      .join(''),
  myth: hit =>
    MYTHS.filter(m => hit('', m[0], m[1]))
      .map(m => `<div class="item"><p class="s m0">よく言われること</p><h3><b>「${m[0]}」</b></h3><p>${m[1]}</p>${sourceLinks(m[2])}</div>`)
      .join(''),
  menu: hit => {
    const guide = TRAINING_GUIDE.filter(x => techTag === 'すべて' && hit('', ...x)),
      l = menuLibrary().filter(l => hit(l.kind, l.phase || '', l.name, l.detail, l.aim || '', l.point || '', l.miss || ''));
    return (
      (guide.length
        ? `<details class="fold"><summary>走る練習の種類と目安</summary><p class="s">強さは、自分の最高速度に対する割合です。トップ選手の目安なので、合計は少なめから始めてください。</p>${guide
            .map(
              x =>
                `<div class="item"><b>${x[0]}</b>　<span class="s">${x[1]}</span><p class="m0">${x[2]}　${x[3]}<br>レスト${x[4]}　合計${x[5]}<br>次の全力まで${x[6]}</p></div>`,
            )
            .join('')}${sourceLinks(['haugen'])}</details>`
        : '') +
      l
        .map(
          l =>
            `<details class="item"><summary>${escapeHtml(l.name)}</summary><p><span class="tag">${escapeHtml(l.kind)}</span> ${l.phase ? `<span class="tag">${escapeHtml(l.phase)}</span>` : ''}　${escapeHtml(l.detail)}</p><p>${escapeHtml(l.aim)}</p>${l.point ? `<h3>意識するポイント</h3><p>${escapeHtml(l.point)}</p>` : ''}${l.miss ? `<h3>よくある間違い</h3><p>${escapeHtml(l.miss)}</p>` : ''}<div class="row"><button data-add="${escapeHtml(JSON.stringify([l.name, l.detail]))}">${formatDate(currentDay)}の練習に追加</button><span class="nw"><button class="txt" data-edit="drills/${l.id}">編集</button><button class="txt" data-remove="drills/${l.id}">削除</button></span></div></details>`,
        )
        .join('')
    );
  },
  src: hit => {
    // 日本語で読めるものを先に出す
    const rows = Object.values(SOURCES)
      .filter(x => hasGroup(x[4]) && hit(x[3], x[0], x[2], ...sourceMarks(x[1])))
      .sort((a, b) => sourceMarks(b[1]).includes('日本語') - sourceMarks(a[1]).includes('日本語'))
      .map(
        x =>
          `<div class="item"><a href="${x[1]}">${x[0]}</a> ${sourceMarks(x[1])
            .map(t => `<span class="tag">${t}</span>`)
            .join(' ')}<p>${x[2]}</p></div>`,
      )
      .join('');
    return rows && '<p class="s">「日本語」の印がないものは英語です。「全文無料」の印がないものは、要約だけのことがあります。</p>' + rows;
  },
};
function drawTech() {
  const q = byId('q').value.normalize('NFKC').trim(),
    tags = q || techSection === 'myth' ? [] : ['すべて', ...(techSection === 'menu' ? menuKinds() : phaseList().slice(1))],
    button = (attr, k, t, on) => `<button data-${attr}="${escapeHtml(k)}" aria-pressed="${on}">${escapeHtml(t)}</button>`;
  if (!tags.includes(techTag)) techTag = 'すべて';
  const hit = (tag, ...t) => (techTag === 'すべて' || tag === techTag) && (!q || (tag + ' ' + t.join(' ')).includes(q));
  byId('tsec').hidden = !!q;
  byId('phase').hidden = !!q || techSection !== 'body';
  byId('techadd').hidden = !!q || techSection !== 'menu';
  byId('techlinks').hidden = !!q || techSection !== 'src';
  byId('tags').hidden = !tags.length;
  setHtml(byId('tsec'), TECH_SECTIONS.map(([k, t]) => button('techsec', k, t, k === techSection)).join(''));
  setHtml(byId('tags'), tags.map(t => button('tag', t, t, t === techTag)).join(''));
  setHtml(
    byId('tech'),
    (q
      ? TECH_SECTIONS.map(([k, t]) => [t, techHtml[k](hit)])
          .filter(x => x[1])
          .map(([t, html]) => `<h2>${t}</h2>${html}`)
          .join('')
      : techHtml[techSection](hit)) || '<p class="empty">見つかりませんでした。別の言葉で探してください。</p>',
  );
}
/* 練習量の画面から、図鑑の「練習の種類と目安」を開いた形で出す */
ACTIONS.guide = () => {
  techSection = 'menu';
  techTag = 'すべて';
  byId('q').value = '';
  showView('tech');
  byId('tech').querySelector('details').open = true;
};
onClick('techsec', k => {
  techSection = k;
  techTag = 'すべて';
  drawTech();
});
byId('q').oninput = drawTech;
const linkItems = a => a.map(l => `<li><a href="${l[1]}">${l[0]}</a></li>`).join('');
setHtml(byId('links'), linkItems(LINKS));
addView('menu', {
  tabs: [
    ['day', '決める'],
    ['log', '日誌'],
    ['cue', '意識', drawCue],
    ['body', '体の張り', () => drawBody()],
  ],
  draw() {
    byId('daybar').hidden = activeTabs.menu === 'cue';
    byId('daykind').hidden = !['day', 'log'].includes(activeTabs.menu);
    drawMenu();
    drawDiaryPage();
    drawDrawer();
  },
  // 次に開いたときは、書いた日なら読む画面から始める
  leave: () => {
    diaryState = null;
    closeDrawer();
  },
});
/* メニュー一覧表：登録したメニューと種目を、直したり並べ替えたりする */
addView('table', { draw: drawMenu });
addView('tech', { draw: drawTech });
const addedToast = ok => ok && showToast(formatDate(currentDay) + 'に入れました');
onClick('useset', id =>
  updateSession(currentDay, {
    items: [...sessionOf(currentDay).items, ...sameKind(currentDay, freshItems(store.sets[id].items))],
  }).then(addedToast),
);
/* メニュー一覧表の中身を、並べ替えたり直したりする */
onClick('setitems', id =>
  openItemsEditor(store.sets[id].name, store.sets[id].items, items => saveDoc('sets', id, { ...store.sets[id], items })),
);
onClick('secadd', k => openMenuPicker('s', k));
onClick('addagain', v => updateSession(todayISO(), { items: [...sessionOf(todayISO()).items, ...sameKind(todayISO(), freshItems([JSON.parse(v)]))] }).then(ok => ok && showToast('今日の練習に入れました')));
onClick('daytag', t => {
  const tags = sessionOf(currentDay).tags;
  updateSession(currentDay, { tags: tags.includes(t) ? tags.filter(x => x !== t) : [...tags, t] });
});
onClick('cuestate', id => {
  const c = store.cues[id];
  saveDoc('cues', id, { ...c, state: c.state === 'done' ? 'now' : 'done' });
});
onClick('techcue', v => {
  const [phase, text] = v.split('|');
  addCue(text, phase);
});
onClick('add', v => addMenuItem(currentDay, ...JSON.parse(v)));
onClick('tag', t => {
  techTag = t;
  drawTech();
});
onChange('menucheck', (i, el) =>
  updateSession(currentDay, {
    items: sessionOf(currentDay).items.map((m, k) => (k == i ? { ...m, done: el.checked } : m)),
  }),
);

fileReady('training.js', '1.31');
