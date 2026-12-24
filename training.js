'use strict';
/* training.js
 * 練習：日誌、メニュー表、文章の貼り付け、意識、図鑑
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
  updateSession(d, { items: [...sessionOf(d).items, ...sameKind(d, [{ name, detail, done: false }])] }).then(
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
/* メニュー一覧：最初の10種も自分の追加分も同じように編集できる */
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
    .map(d => ({ ...d, kind: d.kind || 'マイメニュー' }));
const menuKinds = () => [...new Set(['スプリント', 'ドリル', 'ジャンプ', '補強', ...menuLibrary().map(l => l.kind)])];
const sortedSets = () =>
  listDocs('sets').sort(
    (a, b) => (a.wd === '' ? 9 : (+a.wd + 6) % 7) - (b.wd === '' ? 9 : (+b.wd + 6) % 7) || a.at - b.at,
  );
function drawMenu() {
  const s = sessionOf(currentDay),
    A = document.activeElement;
  byId('d-day').value = currentDay;

  setHtml(byId('daykind'), kindButtons(currentDay));
  setHtml(
    byId('sess'),
    s.items.length
      ? s.items
          .map(
            (m, i) =>
              `<div class="item mitem" data-id="${currentDay}/${i}"><div class="row sp"><label class="chk grow200"><input type="checkbox" data-menucheck="${i}" ${m.done ? 'checked' : ''}><span class="${m.done ? 'done' : ''} m0"><b>${escapeHtml(m.name)}</b><br>${escapeHtml(m.detail)}</span></label>${splitKind || dayKind(currentDay) === 'both' ? `<button class="kind" data-itemkind="${currentDay}/${i}" aria-label="${isTeamItem(m) ? 'チーム練習' : '自主練'}。押すと変わります">${isTeamItem(m) ? 'チーム練習' : '自主練'} ⇄</button>` : ''}<span class="nw"><button class="txt" data-itemedit="s/${i}">編集</button><button class="txt" data-itemremove="s/${i}">削除</button></span></div>${m.memo ? `<p class="s">${escapeHtml(m.memo)}</p>` : ''}${
                m.times?.length
                  ? `${timeGroups(m)
                      .map(
                        ([label, t]) =>
                          `<div class="times">${label ? `<small>${label}</small> ` : ''}${formatTimes(t)}</div><p class="s">最速 ${Math.min(...t).toFixed(2)}　平均 ${average(t).toFixed(2)}</p>`,
                      )
                      .join('')}`
                  : ''
              }${previousSameMenu(m)}<form class="row up6" data-timeform="${i}"><input type="text" inputmode="decimal" placeholder="タイム 4.12" aria-label="${escapeHtml(m.name)}のタイム" autocomplete="off" style="flex:1"><button>記録</button></form></div>`,
          )
          .join('')
      : `<p class="empty">この日のメニューはまだありません。</p>${suggestedSetButtons(currentDay)}`,
  );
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
  byId('clr').hidden = !store.sessions[currentDay];
  byId('logrun').hidden = !s.items.length;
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
            `<div class="fold"><button class="setb" data-run="${t.id}">${t.wd !== '' ? `<span class="tag">${WEEKDAYS[t.wd]}曜</span> ` : ''}<strong>${escapeHtml(t.name)}</strong>${t.memo ? `<br><span class="s">${escapeHtml(t.memo)}</span>` : ''}${t.items.map((m, i) => `<span style="display:block;padding:7px 0;border-top:1px solid var(--line);margin-top:${i ? 0 : 10}px"><b>${escapeHtml(m.name)}</b>　<span class="s">${escapeHtml(m.detail)}</span></span>`).join('') || '<br><span class="s">まだ中身がありません</span>'}</button><div class="row up12"><button class="go" data-run="${t.id}">練習を始める</button><button data-pick="${t.id}">＋ メニュー</button><span class="nw"><button class="txt" data-edit="sets/${t.id}">名前・曜日</button><button class="txt" data-remove="sets/${t.id}">削除</button></span></div></div>`,
        ).join('')
      : '<p class="empty">「月曜 加速の日」のように、よくやる組み合わせをまとめておけます。</p>',
  );
  const L = menuLibrary();
  setHtml(
    byId('lib'),
    menuKinds()
      .map(k => [k, L.filter(l => l.kind === k)])
      .filter(x => x[1].length)
      .map(
        ([k, q]) =>
          `<details class="fold" data-id="k-${escapeHtml(k)}"><summary>${escapeHtml(k)}（${q.length}）</summary>` +
          q
            .map(
              l =>
                `<div class="item row sp"><span class="grow200"><b>${escapeHtml(l.name)}</b><br>${escapeHtml(l.detail)}</span><span class="nw"><button class="txt" data-edit="drills/${l.id}">編集</button><button class="txt" data-remove="drills/${l.id}">削除</button></span></div>`,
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
  ['n', 'r', 'k', 'dm', 'q', 'parts', 'gaps', 'walk'].forEach(x => {
    if (m[x] != null) o[x] = m[x];
  });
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
  updateSession(currentDay, { memo: e.target.value }).then(k => k && showToast('振り返りを保存しました'));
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
/* ---- 文章からメニュー表を作る ---- */
function parseMenu(txt) {
  const out = [];
  let cur = null,
    wk = '';
  const Z = String.raw`[\s　]`,
    WR =
      /^[（(【\[■●◆]*\s*([月火水木金土日])(?:曜日?)?\s*(?=$|[\s:：)）】\]・\/、,-])[)）】\]]*\s*[:：・\/、,-]?\s*(.*)$/,
    WR2 = /^[（(【\[■●◆]*\s*([月火水木金土日])曜日?[)）】\]]*\s*[:：・\/、,-]?\s*(.*)$/;
  const QT = /^(?:各|左右|片足|片脚|約|計|間隔)?\s*\d/,
    REST =
      /^[（(※*]*\s*(?:レスト|休憩|休み時間|ウォークバック|つなぎ|rest|r\s*[=:：]|セット間|強度|意識|ポイント|※)/i;
  const start = (name, wd) => {
    cur = { name: name || (wd !== '' ? WEEKDAYS[wd] + '曜の練習' : '貼り付けたメニュー'), wd, items: [] };
    out.push(cur);
  };
  const split = t => {
    t = t.replace(/[\s　]+/g, ' ').trim();
    let m;
    if ((m = t.match(/^([^:：]{1,30}?)\s*[:：]\s*(.+)$/)))
      if (!/\d$/.test(m[1]) || !/^\d/.test(m[2])) return [m[1].trim(), m[2].trim()];
    if ((m = t.match(/^(\D+?)[\s]*[（(](.+)[)）]$/))) return [m[1].trim(), m[2].trim()];
    if ((m = t.match(/^(.*?[^\d\s×xX✕*〜~\-.].*?)\s+((?:各|左右|片足|片脚|約|計|間隔)?\s*[\d×✕].*)$/)))
      return [m[1].trim(), m[2].trim()];
    if (!/^\d/.test(t) && (m = t.match(/^(\D*?[^\d\s各左右約計])((?:各|左右|約|計)?\d.*)$/)))
      return [m[1].trim(), m[2].trim()];
    if ((m = t.match(/^(.+?)\s*([×xX✕*]\s*\d.*)$/))) return [m[1].trim(), m[2].trim()];
    if ((m = t.match(/^(\S+)\s(.+)$/))) if (REST.test(m[2]) || /\d/.test(m[2])) return [m[1], m[2]];
    return [t, ''];
  };
  const add = t => {
    t = t.trim();
    if (!t) return;
    if (!cur) start('', wk);
    if (REST.test(t) && cur.items.length) {
      const x = cur.items.at(-1),
        r = t.replace(/^[（(]|[)）]$/g, '');
      x.detail = (x.detail ? x.detail + '　' : '') + r;
      return;
    }
    const [n, d] = split(t);
    if (n) cur.items.push({ name: n.slice(0, 60), detail: d.slice(0, 120) });
  };
  const many = t => {
    const a = [];
    t.split(/[、，,／](?![^（(]*[）)])|\s\/\s/)
      .map(x => x.trim())
      .filter(Boolean)
      .forEach(x => (REST.test(x) && a.length ? (a[a.length - 1] += ' ' + x) : a.push(x)));
    a.forEach(add);
  };
  for (let raw of String(txt).replace(/\r/g, '').split('\n')) {
    let l = raw
      .replace(/\*\*|__|`/g, '')
      .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248))
      .trim();
    if (!l || /^[-=_*・\s|:]+$/.test(l)) continue;
    if (/^\|.*\|$/.test(l) || l.includes('\t')) {
      const c = l
        .replace(/^\||\|$/g, '')
        .split(/\||\t/)
        .map(x => x.trim());
      if (/曜日|メニュー|種目|内容|レスト/.test(c.join('')) && !/\d/.test(c.join(''))) continue;
      const w = c[0].match(/^([月火水木金土日])(曜日?)?$/);
      if (w || !c[0]) c.shift();
      if (w) {
        const d = WEEKDAYS.indexOf(w[1]);
        if (!cur || cur.wd !== d) start('', d);
      }
      const f = c.filter(Boolean);
      if (!f.length || /^(休み|オフ|off|rest)$/i.test(f[0])) continue;
      if (!cur) start('', '');
      f.length === 1
        ? many(f[0])
        : cur.items.push({ name: f[0].slice(0, 60), detail: f.slice(1).join('　').slice(0, 120) });
      continue;
    }
    const hash = /^#+\s*/.test(l);
    l = l.replace(/^#+\s*/, '');
    const bul = /^(?:[・･\-–•●○◯▶▷◆◇■□✓✔☑*＊]|\d{1,2}\s*[.．)）](?!\d)|[①-⑳]|[(（]\d{1,2}[)）])\s*/,
      isB = bul.test(l),
      body = l.replace(bul, '').trim();
    if (!body) continue;
    const w = body.match(WR) || body.match(WR2);
    if (w) {
      const d = WEEKDAYS.indexOf(w[1]);
      let t = w[2].replace(/[】\])）]+$/, '').trim();
      wk = d;
      if (/^(?:完全)?(休み|休養|オフ|off|レスト|rest)/i.test(t)) {
        start('休み', d);
        continue;
      }
      if (t && (/\d/.test(t) || /[、，,]/.test(t))) {
        const m = t.match(/^([^\d、，,:：]{1,16}(?:の日|デー|day))\s*[:：]?\s*(.*)$/i);
        start(m ? m[1] : '', d);
        many(m ? m[2] : t);
      } else start(t, d);
      continue;
    }
    const br = body.match(/^[【\[〈《<](.+?)[】\]〉》>]$/),
      nm = (br ? br[1] : body).replace(/[:：]$/, '').trim(),
      head =
        hash ||
        br ||
        /[:：]$/.test(body) ||
        /^(?:(?:第)?\s*\d+\s*(?:日目|回目)|day\s*\d+)/i.test(nm) ||
        /の日$/.test(nm) ||
        (/^[■◆▼]/.test(l) && !/\d/.test(nm));
    if (head && !REST.test(nm)) {
      if (
        cur &&
        /ウォーム|アップ|ドリル|メイン|補強|ダウン|スプリント|ウエイト|ウェイト|技術/.test(nm) &&
        !/の日/.test(nm)
      )
        continue;
      start(nm.slice(0, 40), '');
      wk = '';
      continue;
    }
    add(body);
  }
  return out.filter(x => x.items.length);
}
ACTIONS.paste = () => openPasteDialog('');
function openPasteDialog(v) {
  openDialog(
    dialogHead('文章を貼り付けて作る') +
      `<p class="s gap10">LINEやメモなど、どんな書き方でもかまいません。次の画面で確認してから登録します。</p><textarea id="ps" style="min-height:220px" placeholder="月曜 加速の日&#10;・Aスキップ 30m×3本&#10;・加速走 30m×4本 レスト4分&#10;&#10;水曜 補強&#10;・スクワット 5回×3セット レスト3分">${escapeHtml(v)}</textarea><p id="dlge" role="alert" style="color:var(--act);margin:6px 0"></p><div class="row"><button class="go" id="psg">表にする</button></div>`,
  );
  byId('psg').onclick = () => {
    const t = byId('ps').value,
      l = parseMenu(t);
    l.length
      ? openPastePreview(l, t)
      : (byId('dlge').textContent = 'メニューを見つけられませんでした。1行に1つずつ書いてみてください');
  };
}
function openPastePreview(l, src) {
  const dup = () => l.some(x => listDocs('sets').some(t => t.name === x.name.trim())),
    draw = () => {
      const y = dialogEl.scrollTop;
      openDialog(
        dialogHead('確認と修正') +
          `<p class="s gap10">違うところはここで直せます。登録したあとも編集できます。</p>${l.map((x, i) => `<div class="pv"><div class="pr"><input data-parsedfield="${i}/name" value="${escapeHtml(x.name)}" aria-label="セットの名前"><select data-parsedfield="${i}/wd" aria-label="曜日"><option value="">曜日なし</option>${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}" ${x.wd === d ? 'selected' : ''}>${WEEKDAYS[d]}曜</option>`).join('')}</select><button data-parsedremove="${i}" aria-label="このセットを外す">×</button></div>${x.items.map((m, k) => `<div class="pr"><input data-parsedfield="${i}/${k}/name" value="${escapeHtml(m.name)}" aria-label="種目"><input data-parsedfield="${i}/${k}/detail" value="${escapeHtml(m.detail)}" aria-label="内容"><button data-parsedremove="${i}/${k}" aria-label="外す">×</button></div><p class="s" data-reading="${i}/${k}">読み取り：${escapeHtml(readingText(m))}</p>`).join('')}<button data-parsedadd="${i}">＋ 行</button></div>`).join('')}<label class="chk" id="rpw" ${dup() ? '' : 'hidden'}><input type="checkbox" id="rp" checked><span class="m0">同じ名前のセットは入れ替える</span></label><p id="dlge" role="alert" style="color:var(--act);margin:8px 0"></p><div class="row"><button class="go" id="pok">${l.length}つのセットを登録</button><button id="pbk">文章にもどる</button></div>`,
      );
      dialogEl.scrollTop = y;
      dialogEl.querySelectorAll('[data-parsedfield]').forEach(
        e =>
          (e.oninput = () => {
            const [i, k, f] = e.dataset.parsedfield.split('/');
            if (f) {
              l[i].items[k][f] = e.value;
              dialogEl.querySelector(`[data-reading="${i}/${k}"]`).textContent =
                '読み取り：' + readingText(l[i].items[k]);
            }
            else l[i][k] = k === 'wd' ? (e.value === '' ? '' : +e.value) : e.value;
            byId('rpw').hidden = !dup();
          }),
      );
      dialogEl.querySelectorAll('[data-parsedremove]').forEach(
        b =>
          (b.onclick = () => {
            const [i, k] = b.dataset.parsedremove.split('/');
            k == null ? l.splice(i, 1) : l[i].items.splice(k, 1);
            l.length ? draw() : openPasteDialog(src);
          }),
      );
      dialogEl.querySelectorAll('[data-parsedadd]').forEach(
        b =>
          (b.onclick = () => {
            l[b.dataset.parsedadd].items.push({ name: '', detail: '' });
            draw();
          }),
      );
      byId('pbk').onclick = () => openPasteDialog(src);
      byId('pok').onclick = async () => {
        const rp = byId('rp').checked,
          q = l
            .map(x => ({
              ...x,
              name: x.name.trim() || 'メニュー',
              items: x.items.map(m => ({ name: m.name.trim(), detail: m.detail.trim() })).filter(m => m.name),
            }))
            .filter(x => x.items.length);
        if (!q.length) return (byId('dlge').textContent = '種目を1つ以上入れてください');
        for (const [i, x] of q.entries()) {
          const o = rp && listDocs('sets').find(t => t.name === x.name);
          if (
            !(await saveDoc('sets', o ? o.id : newId(), {
              ...o,
              memo: o?.memo || '',
              ...x,
              at: o?.at || Date.now() + i,
            }))
          )
            return;
        }
        dialogEl.close();
        showToast(q.length + 'つのセットを登録しました');
      };
    };
  draw();
}

addView('menu', {
  tabs: [
    ['log', '日誌'],
    ['table', 'メニュー表'],
    ['cue', '意識', drawCue],
    ['body', '体の張り', () => drawBody()],
  ],
  draw() {
    byId('daybar').hidden = ['cue', 'table'].includes(activeTabs.menu);
    drawMenu();
  },
});
addView('tech', { draw: drawTech });
const addedToast = ok => ok && showToast(formatDate(currentDay) + 'に入れました');
onClick('useset', id =>
  updateSession(currentDay, {
    items: [...sessionOf(currentDay).items, ...sameKind(currentDay, freshItems(store.sets[id].items))],
  }).then(addedToast),
);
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

fileReady('training.js', '1.17');
