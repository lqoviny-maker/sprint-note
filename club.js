'use strict';
/* club.js
 * チーム練習：曜日と時間、組・時期ごとのメニュー、ねらい、キツさ、振り返り、反省点
 * 自主練は training.js（日誌・メニュー一覧表）。両方を並べる一覧は menulist.js
 *
 * store.clubslots  毎週の予定。{ wd 曜日, start, end, place, aims {時期: ねらい} }
 * store.club       1日1件の記録。日付が番号。
 *   { menu 全員のメニュー, menus {組: メニュー}, season 時期, aim ねらい, themes [内容], review, fix, hard 1〜10, off 休み }
 */
/* 組は使う人だけが足す（例：短距離・跳躍） */
const DEFAULT_CLUB_GROUPS = [];
const DEFAULT_CLUB_SEASONS = ['通常練習', '冬季練習', '大会前'];
const DEFAULT_CLUB_THEMES = [
  'スピード持久',
  '持久力',
  '加速',
  '最高速',
  'SD練習',
  'バトン練習',
  '調整',
  '補強',
];
const clubSetting = (key, first) => store.settings.main?.[key] || first;
const clubGroups = () => clubSetting('clubGroups', DEFAULT_CLUB_GROUPS);
const clubSeasons = () => clubSetting('clubSeasons', DEFAULT_CLUB_SEASONS);
const clubThemes = () => clubSetting('clubThemes', DEFAULT_CLUB_THEMES);
const myGroup = () =>
  clubGroups().includes(clubSetting('clubGroup', '')) ? store.settings.main.clubGroup : '';
/* 今の時期。決めていなければ、11〜2月は冬季練習にする */
const currentSeason = d => {
  const set = clubSetting('clubSeason', '');
  if (clubSeasons().includes(set)) return set;
  const month = parseDate(d).getMonth() + 1,
    auto = month >= 11 || month <= 2 ? '冬季練習' : '通常練習';
  return clubSeasons().includes(auto) ? auto : clubSeasons()[0] || '';
};
const HARD_WORDS = [
  '',
  'とても楽',
  '楽',
  '少し楽',
  'ふつう',
  '少しきつい',
  'きつめ',
  'きつい',
  'かなりきつい',
  '限界に近い',
  '限界',
];
let clubDay = todayISO();
const clubSlotsOf = d =>
  listDocs('clubslots')
    .filter(s => +s.wd === parseDate(d).getDay())
    .sort((a, b) => minutesOfDay(a.start) - minutesOfDay(b.start));
const clubTimeText = s => s.start + (s.end ? '〜' + s.end : '') + (s.place ? '　' + s.place : '');
const usualAim = (d, season) =>
  clubSlotsOf(d)
    .map(s => s.aims?.[season])
    .filter(Boolean)
    .join('・');
/* その日のチーム練習。まだ書いていない日は、時期とねらいだけ予定から出す */
const clubOf = d => {
  const saved = store.club[d],
    season = saved?.season ?? currentSeason(d);
  return {
    menu: '',
    menus: {},
    season,
    aim: usualAim(d, season),
    themes: [],
    review: '',
    fix: '',
    hard: null,
    off: false,
    ...saved,
  };
};
/* 組の分も含めたメニュー [[組, 文章], …]。組が空のものは全員 */
const clubMenus = c =>
  [['', c.menu], ...[...new Set([...clubGroups(), ...Object.keys(c.menus)])].map(g => [g, c.menus[g] || ''])]
    .map(([g, t]) => [g, t.trim()])
    .filter(x => x[1]);
const clubMenuText = c =>
  clubMenus(c)
    .map(([g, t]) => (g ? `【${g}】\n${t}` : t))
    .join('\n');
/* 部員に送る文章。書いたとおりの言葉で、日付と集合を上に付ける */
function clubSendText(d) {
  const slot = clubSlotsOf(d)[0];
  return [`【${shortDate(d)}の練習メニュー】` + (slot ? `\n集合 ${[slot.start, slot.place].filter(Boolean).join('　')}` : ''), clubMenuText(clubOf(d))].join('\n\n');
}
const clubHeadText = c => [c.season, c.aim.trim(), c.themes.join('・')].filter(Boolean).join('　');
function saveClub(d, changes) {
  const next = { ...clubOf(d), ...changes };
  if (
    store.club[d] ||
    clubMenus(next).length ||
    next.themes.length ||
    next.review ||
    next.fix ||
    next.hard ||
    next.files?.length ||
    next.off
  )
    return saveDoc('club', d, next);
  // 時期とねらいだけを変えたときも残す
  if ('season' in changes || 'aim' in changes) return saveDoc('club', d, next);
  return Promise.resolve(true);
}
/* d より後（dir=1）か前（dir=-1）で、予定か記録がある日。なければ隣の日 */
function nextClubDay(d, dir) {
  for (let i = 1; i <= 60; i++) {
    const x = dayAgo(-dir * i, d);
    if (store.club[x] || clubSlotsOf(x).length) return x;
  }
  return dayAgo(-dir, d);
}
const shortDate = d => {
  const x = parseDate(d);
  return `${x.getMonth() + 1}/${x.getDate()}（${WEEKDAYS[x.getDay()]}）`;
};
/* いま書いている欄：'' は全員、それ以外は組の名前。選ぶまでは自分の組 */
let clubPart = null;
const shownPart = () =>
  clubPart == null || (clubPart && !clubGroups().includes(clubPart)) ? myGroup() : clubPart;
const toggles = (name, list, isOn) =>
  list
    .map(x => `<button data-${name}="${escapeHtml(x)}" aria-pressed="${isOn(x)}">${escapeHtml(x)}</button>`)
    .join('');
function drawClubDay() {
  const d = clubDay,
    c = clubOf(d),
    slots = clubSlotsOf(d),
    part = shownPart(),
    others = clubMenus(c).filter(x => x[0] !== part),
    area = (key, title, hint) =>
      `<label class="up14"><b>${title}</b><textarea id="club-${key}-${d}" data-clubtext="${d}/${key}" placeholder="${hint}">${escapeHtml(c[key])}</textarea></label>`;
  byId('cl-day').value = d;
  const next = slots.length ? null : nextClubDay(d, 1);
  setHtml(
    byId('clubD'),
    `<div class="card soft"><b class="cltime">${
      c.off
        ? 'この日は休み'
        : slots.length
          ? slots.map(s => escapeHtml(clubTimeText(s))).join('<br>')
          : 'この曜日の予定はありません'
    }</b>${
      next && clubSlotsOf(next).length
        ? `<p class="s m0">次は ${shortDate(next)} ${escapeHtml(clubTimeText(clubSlotsOf(next)[0]))}</p>`
        : listDocs('clubslots').length
          ? ''
          : '<button class="go up10" data-tab="club/week">曜日と時間を決める</button>'
    }${slots.length || c.off ? `<button class="txt" data-act="cluboff">${c.off ? '休みを取り消す' : 'この日は休みにする'}</button>` : ''}</div>` +
      (c.off
        ? ''
        : ` <h3 class="up18">練習メニュー<button class="txt" data-act="clubgroups">${clubGroups().length ? '組を編集' : '組に分ける'}</button></h3>${clubGroups().length ? `<div class="seg">${['', ...clubGroups()].map(g => `<button data-clubpart="${escapeHtml(g)}" aria-pressed="${g === part}">${escapeHtml(g || '全員')}${(g ? c.menus[g] : c.menu)?.trim() ? ' ✓' : ''}</button>`).join('')}</div>` : ''}
 <textarea class="up8 clubmenu" id="club-menu-${escapeHtml(part)}-${d}" data-clubtext="${d}/${part ? 'menus/' + escapeHtml(part) : 'menu'}" aria-label="${escapeHtml(part || '全員')}のメニュー" placeholder="ジョグ 10分&#10;300m×3本 レスト10分&#10;流し 80m×2">${escapeHtml(part ? c.menus[part] || '' : c.menu)}</textarea>
 ${others.map(([g, t]) => `<p class="s prewrap up8 m0"><b>${escapeHtml(g || '全員')}</b>\n${escapeHtml(t)}</p>`).join('')}
 <div class="row two2 up8"><button data-act="clubstart" ${clubRunText(c, part) ? '' : 'disabled'}>練習を始める</button><button data-reader="${d}" ${clubRunText(c, part) || filesOf('club/' + d).length ? '' : 'disabled'}>見やすく表示</button></div>${clubMenus(c).length ? `<div class="row two2 up8"><button data-act="clubsend">LINEなどで送る</button><button data-menushare="c/${d}">写真で保存</button></div>` : ''}${filesHtml('club/' + d)}<div class="row"><button class="txt" data-act="clubcopy">前のメニューを写す</button><button class="txt" data-act="clubadd">ひな形から足す</button><button class="txt" data-act="clublist">一覧で見る</button></div>
 ${c.hard ? `<p class="s up14 m0">キツさ ${c.hard}</p>` : ''}${c.aim.trim() ? `<p class="up8 m0"><span class="s">ねらい：</span>${escapeHtml(c.aim)}</p>` : ''}
 ${c.review.trim() ? area('review', '振り返り', '') : ''}
 ${c.fix.trim() ? area('fix', '反省点', '') : ''}`) +
      (store.club[d]
        ? `<div class="danger"><button class="txt" data-clubremove="${d}">この日のチーム練習の記録を消す</button></div>`
        : ''),
  );
}
/* 自分が走る分：全員のメニューと、選んでいる組のメニュー */
const clubRunText = (c, part) => [c.menu, part && c.menus[part]].filter(t => t?.trim()).join('\n');
function drawClubWeek() {
  const all = listDocs('clubslots').sort(
    (a, b) => ((+a.wd + 6) % 7) - ((+b.wd + 6) % 7) || minutesOfDay(a.start) - minutesOfDay(b.start),
  );
  setHtml(
    byId('clubW'),
    `<div class="wd7">${[1, 2, 3, 4, 5, 6, 0]
      .map(
        i =>
          `<button data-clubweekday="${i}" aria-pressed="${all.some(s => +s.wd === i)}" aria-label="${WEEKDAYS[i]}曜">${WEEKDAYS[i]}</button>`,
      )
      .join('')}</div>` +
      (all.length
        ? all
            .map(
              s =>
                `<div class="item row sp"><span class="grow200"><b>${WEEKDAYS[s.wd]}曜　${escapeHtml(clubTimeText(s))}</b>${clubSeasons()
                  .filter(x => s.aims?.[x])
                  .map(x => `<br><span class="s">${escapeHtml(x)}：${escapeHtml(s.aims[x])}</span>`)
                  .join(
                    '',
                  )}</span><span class="nw"><button class="txt" data-edit="clubslots/${s.id}">編集</button><button class="txt" data-remove="clubslots/${s.id}">削除</button></span></div>`,
            )
            .join('')
        : '<p class="empty up14">チーム練習がある曜日を押すと、時間を入れられます。</p>') +
      `<button class="up14" data-new="clubslots">＋ 朝練など、もう1つ足す</button>
 <h2>自分の組</h2>${clubGroups().length ? '' : '<p class="s">種目などでメニューが分かれるチームは、組を作ると別々に書けます。</p>'}<div class="seg">${toggles('clubmine', clubGroups(), x => x === myGroup())}<button class="txt" data-act="clubgroups">${clubGroups().length ? '組を編集' : '組を作る'}</button></div>
 <h2>今の時期</h2><div class="seg"><button data-clubnow="" aria-pressed="${!clubSeasons().includes(clubSetting('clubSeason', ''))}">自動（11〜2月は冬季）</button>${toggles('clubnow', clubSeasons(), x => x === clubSetting('clubSeason', ''))}<button class="txt" data-act="clubseasons">時期を編集</button></div>
 <p class="s up8">新しく書く日に、この時期とねらいが最初から入ります。日ごとに変えることもできます。</p>`,
  );
}
let clubPastFilter = '';
function drawClubPast() {
  const all = Object.keys(store.club)
      .filter(d => d <= todayISO() && !store.club[d].off)
      .sort()
      .reverse(),
    labels = d => {
      const c = clubOf(d);
      return [c.season, ...c.themes].filter(Boolean);
    },
    names = [...new Set([...clubSeasons(), ...clubThemes(), ...all.flatMap(labels)])].filter(x =>
      all.some(d => labels(d).includes(x)),
    );
  if (!names.includes(clubPastFilter)) clubPastFilter = '';
  const days = clubPastFilter ? all.filter(d => labels(d).includes(clubPastFilter)) : all,
    hard = days.filter(d => store.club[d].hard),
    mean = l => average(l.map(d => store.club[d].hard)).toFixed(1),
    week = hard.filter(d => d >= dayAgo(6)),
    month = hard.filter(d => d >= dayAgo(27));
  setHtml(
    byId('clubP'),
    all.length
      ? `<div class="chips"><button data-clubpast="" aria-pressed="${!clubPastFilter}">すべて</button>${toggles('clubpast', names, x => x === clubPastFilter)}</div>${month.length ? `<div class="nums"><div>この7日のキツさ<b>${week.length ? mean(week) : '--'}</b></div><div>この4週間<b>${mean(month)}</b></div><div>回数（4週間）<b>${days.filter(d => d >= dayAgo(27)).length}</b></div></div>` : ''}${hard.length > 1 ? '<h3 class="up12">キツさの変化</h3><div id="clubTW" class="trend"><svg id="clubTS" role="img" aria-label="キツさの線グラフ"></svg></div>' : ''}${days
          .slice(0, 60)
          .map(d => {
            const c = clubOf(d);
            return `<button class="ev item" data-clubopen="${d}"><span class="row sp"><b>${shortDate(d)}</b><span class="s">${c.hard ? 'キツさ ' + c.hard : ''}</span></span>${clubText(c)}</button>`;
          })
          .join('')}`
      : '<p class="empty">チーム練習の記録を書くと、ここに並びます。</p>',
  );
  if (hard.length > 1)
    drawTrend(byId('clubTW'), byId('clubTS'), {
      points: [...hard]
        .reverse()
        .map(d => ({ id: d, date: d, value: store.club[d].hard, label: store.club[d].hard })),
      attribute: 'clubpoint',
      key: clubPastFilter + hard.length,
    });
}
document.addEventListener('click', e => {
  if (e.target.dataset?.clubpoint) openClubDay(e.target.dataset.clubpoint);
});
/* 日記と過去の一覧で使う中身 */
const clubText = c =>
  [
    [c.themes.length || c.aim.trim() ? clubHeadText(c) : '', 'head'],
    [clubMenuText(c), ''],
    [c.review, '振り返り：'],
    [c.fix, '反省点：'],
  ]
    .filter(x => x[0].trim())
    .map(x =>
      x[1] === 'head'
        ? `<span class="s block">${escapeHtml(x[0])}</span>`
        : `<span class="prewrap block">${x[1] ? `<span class="s">${x[1]}</span>` : ''}${escapeHtml(x[0])}</span>`,
    )
    .join('');
/* 今日の画面のカード。チーム練習がない日は出さない */
function clubCardHtml() {
  const t = todayISO(),
    slots = clubSlotsOf(t),
    c = clubOf(t);
  if (c.off || (!slots.length && !store.club[t])) return '';
  return `<button class="card w" data-clubopen="${t}"><span class="row sp"><b><span class="tag club">チーム練習</span> ${slots.map(s => escapeHtml(clubTimeText(s))).join(' / ')}</b><span class="s">開く</span></span>${clubRunText(c, myGroup()) ? `<span class="prewrap block">${escapeHtml(clubRunText(c, myGroup()).split('\n').slice(0, 5).join('\n'))}</span>` : clubMenus(c).length || c.files?.length ? (c.files?.length ? '<span class="block">写真・PDFのメニューがあります</span>' : '') : '<span class="block">メニューはまだ入っていません</span>'}</button>`;
}

EDITORS.clubslots = {
  t: 'チーム練習の予定',
  f: () => [
    ['wd', '曜日', 'sel', [1, 2, 3, 4, 5, 6, 0].map(i => [i, WEEKDAYS[i] + '曜'])],
    ['place', '場所（任意）', '', 'グラウンド'],
    ['start', '始まり', 'time'],
    ['end', '終わり（任意）', 'time'],
    ...clubSeasons().map((x, i) => [
      'aim' + i,
      escapeHtml(x) + 'のねらい（任意）',
      'text',
      '加速の強化',
    ]),
  ],
  // 2つ目からは、最後に入れた時間と場所を写しておく
  d: () => {
    const last = listDocs('clubslots')
      .sort((a, b) => a.at - b.at)
      .at(-1);
    return { wd: 1, start: last?.start || '16:00', end: last?.end || '', place: last?.place || '' };
  },
  v: s => ({ ...s, ...Object.fromEntries(clubSeasons().map((x, i) => ['aim' + i, s.aims?.[x] || ''])) }),
  n: v => {
    if (v.end && minutesOfDay(v.end) <= minutesOfDay(v.start || '0:00'))
      return '終わりは、始まりより後にしてください';
    const { wd, place, start, end } = v,
      aims = Object.fromEntries(clubSeasons().map((x, i) => [x, v['aim' + i]]));
    return requireField(v, 'start', '始まりの時間') || { wd, place, start, end, aims };
  },
};
addView('club', {
  tabs: [
    ['day', 'この日', drawClubDay],
    ['week', '曜日と時間', drawClubWeek],
    ['past', '過去', drawClubPast],
  ],
  draw() {
    byId('clubbar').hidden = activeTabs.club !== 'day';
  },
});
function openClubDay(d) {
  clubDay = d;
  activeTabs.club = 'day';
  showView('club');
}
onClick('clubopen', d => openClubDay(d === 'today' ? todayISO() : d));
onClick('clubweekday', i => {
  const slot = listDocs('clubslots').find(s => s.wd === i);
  slot
    ? openEditor('clubslots', slot.id)
    : openEditor('clubslots', null, { wd: i });
});
onClick('hardness', n => saveClub(clubDay, { hard: clubOf(clubDay).hard === +n ? null : +n }));
onClick('clubremove', d => deleteWithUndo(() => deleteDoc('club', d)));
onClick('clubpart', g => {
  clubPart = g;
  render();
});
/* 時期を変えたら、ねらいも合わせて変える。自分で書き直したねらいはそのまま */
onClick('clubseason', season => {
  const c = clubOf(clubDay),
    untouched = !c.aim.trim() || c.aim === usualAim(clubDay, c.season);
  saveClub(clubDay, { season, ...(untouched && { aim: usualAim(clubDay, season) }) });
});
onClick('clubtheme', x => {
  const { themes } = clubOf(clubDay);
  saveClub(clubDay, { themes: themes.includes(x) ? themes.filter(t => t !== x) : [...themes, x] });
});
onClick('clubmine', g => {
  clubPart = null;
  saveSettings({ clubGroup: g === myGroup() ? '' : g });
});
onClick('clubnow', x => saveSettings({ clubSeason: x }));
onClick('clubpast', x => {
  clubPastFilter = x;
  render();
});
/* 文章は、書くのを止めると自動で残る */
let clubTimer = 0;
function saveClubText(el) {
  clearTimeout(clubTimer);
  const [d, key, ...rest] = el.dataset.clubtext.split('/'),
    group = rest.join('/'),
    c = clubOf(d);
  if (group) {
    if ((c.menus[group] || '') !== el.value) saveClub(d, { menus: { ...c.menus, [group]: el.value } });
  } else if (c[key] !== el.value) saveClub(d, { [key]: el.value });
}
onChange('clubtext', (_, el) => saveClubText(el));
document.addEventListener('input', e => {
  if (!e.target.dataset?.clubtext) return;
  clearTimeout(clubTimer);
  clubTimer = setTimeout(saveClubText, 800, e.target);
});
const moveClubDay = d => {
  clubDay = d;
  render();
};
byId('cl-prev').onclick = () => moveClubDay(nextClubDay(clubDay, -1));
byId('cl-next').onclick = () => moveClubDay(nextClubDay(clubDay, 1));
byId('cl-day').onchange = e => moveClubDay(e.target.value || todayISO());
Object.assign(ACTIONS, {
  cluboff: () => saveClub(clubDay, { off: !clubOf(clubDay).off }),
  clubcue: () => addCue(clubOf(clubDay).fix.trim().split('\n')[0]),
  /* 同じ内容・同じ時期の日を先に出す */
  clubcopy: () => {
    const d = clubDay,
      now = clubOf(d),
      near = k => {
        const c = clubOf(k);
        return c.themes.filter(t => now.themes.includes(t)).length * 2 + (c.season === now.season ? 1 : 0);
      },
      l = Object.keys(store.club)
        .filter(k => k !== d && clubMenus(clubOf(k)).length)
        .sort((a, b) => near(b) - near(a) || b.localeCompare(a))
        .slice(0, 30);
    openOptions(
      'どの日のメニューを写しますか',
      l.length
        ? l.map(k => {
            const c = clubOf(k);
            return {
              t: shortDate(k) + '　' + clubHeadText(c),
              s: clubMenuText(c),
              f: () => saveClub(d, { menu: c.menu, menus: c.menus, themes: c.themes }),
            };
          })
        : [{ h: '写せる日がまだありません' }],
    );
  },
  clublist: () => openMenuList('club'),
  /* 全部の組の分を、そのままLINEなどへ */
  clubsend: async () => {
    const text = clubSendText(clubDay);
    try {
      if (navigator.share) return await navigator.share({ text });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      logError('メニューを送る', err);
    }
    // 共有の画面がない端末では、LINEの送る画面を開く
    open('https://line.me/R/share?text=' + encodeURIComponent(text), '_blank', 'noopener');
  },
  /* いま書いている組のメニューの下に足す */
  clubadd: () => {
    const d = clubDay,
      part = shownPart(),
      put = items => {
        const c = clubOf(d),
          now = (part ? c.menus[part] || '' : c.menu).trimEnd(),
          t = [now, planBody(items)].filter(Boolean).join('\n\n');
        deleteWithUndo(() => saveClub(d, part ? { menus: { ...c.menus, [part]: t } } : { menu: t }), 'メニューに足しました');
      };
    openOptions('どのメニューを足しますか', [
      ...sortedSets()
        .filter(t => t.items.length)
        .map(t => ({ t: t.name, s: t.items.map(m => m.name).join('、'), f: () => put(t.items) })),
      { h: 'よく使われるメニュー' },
      ...PRESET_TEMPLATES.map(t => ({
        t: t.name,
        s: t.aim + '　' + t.items.map(x => x[1]).join('、'),
        f: () => put(t.items.map(([sec, name, detail]) => ({ sec, name, detail: detail || '', note: '' }))),
      })),
    ]);
  },
  clubgroups: () => editStringList('組', 'clubGroups', clubGroups()),
  clubseasons: () => editStringList('時期', 'clubSeasons', clubSeasons()),
  clubthemes: () => editStringList('内容の言葉', 'clubThemes', clubThemes()),
  /* メニューの文章を日誌の種目に直し、全画面の練習で開く（startClub） */
  clubstart: () => startClub(),
});
async function startClub(group) {
  const d = clubDay,
    blocks = parsePlan(clubRunText(clubOf(d), shownPart())),
    groups = [...new Set(blocks.flatMap(b => b.groups))];
  // 文章の中で組が分かれていて、自分の組が決まっていないときは選んでもらう
  if (groups.length && !groups.includes(shownPart()) && group == null)
    return openOptions('どの組で始めますか', [...groups.map(g => ({ t: g, s: '', f: () => startClub(g) })), { t: '全部', s: '', f: () => startClub('') }]);
  const items = blocks.flatMap(b => itemsForGroup(b.items, group ?? shownPart()));
  if (!items.length) return showToast('メニューを1行に1つずつ書いてください');
  // 自主練に変えてあった種目も、ここから始めたらチーム練習に戻す
  const saved = sessionOf(d).items,
    now = saved.map(m => (m.from === 'club' ? asKind(m, true) : m)),
    mine = now.filter(m => m.src === 'club');
  // まだ始めていなければ、書き直した内容に入れ替える
  // 同じ種目は、直したレストなどをそのまま引き継ぐ
  const same = x => mine.find(m => m.name === x.name && m.detail === (x.detail || ''));
  if (!items.every(same) && !mine.some(m => m.done || m.c || m.p || m.times?.length)) {
    const ok = await updateSession(d, {
      items: [
        ...now.filter(m => m.src !== 'club'),
        ...items.map(x => same(x) || freshItems([x], 'club')[0]),
      ],
    });
    if (!ok) return;
  } else if (saved.some(m => m.from === 'club') && !(await updateSession(d, { items: now }))) return;
  currentDay = d;
  openWorkout('club');
}

fileReady('club.js', '1.27');
