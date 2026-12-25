'use strict';
/* menulist.js
 * 週ごとの一覧：チーム練習と自主練を、週ごと・月ごとに並べて見る
 */
let listKind = 'all';
let listWeeks = 1;
let listFrom = null; // 見ている週の月曜日
const mondayOf = d => dayAgo((parseDate(d).getDay() + 6) % 7, d);
const ownItems = d => sessionOf(d).items.filter(m => m.src !== 'club' && !m.hide);
const clubBlock = d => {
  const c = clubOf(d);
  // 過ぎた日は、書いたものがあるときだけ出す
  if (!store.club[d] && (d < todayISO() || !clubSlotsOf(d).length)) return '';
  if (c.off) return '<div class="mb"><span class="tag club">チーム練習</span> 休み</div>';
  const menus = clubMenus(c),
    common = menus.find(x => !x[0]),
    groups = menus.filter(x => x[0]);
  return `<button class="mb" data-clubopen="${d}"><span class="tag club">チーム練習</span> <span class="s">${c.themes.length ? escapeHtml(clubHeadText(c)) : ''}${c.hard ? `　キツさ ${c.hard}` : ''}</span>${common ? `<span class="prewrap block">${escapeHtml(common[1])}</span>` : ''}${groups.length ? `<span class="cols">${groups.map(([g, t]) => `<span><b class="block">${escapeHtml(g)}</b><span class="prewrap">${escapeHtml(t)}</span></span>`).join('')}</span>` : ''}${menus.length ? '' : '<span class="s block">メニュー未定</span>'}</button>`;
};
const liftBlock = d =>
  liftOf(d).items.length
    ? `<button class="mb" data-liftopen="${d}"><span class="tag lift">筋トレ</span> <span class="s">${liftHeadText(d)}</span>${
        liftSummaryHtml(d) ||
        liftOf(d)
          .items.map(x => `<span class="block">${escapeHtml(x.name)}</span>`)
          .join('')
      }</button>`
    : '';
const jogBlock = d =>
  jogDayHtml(d)
    ? `<button class="mb" data-jogopen="list"><span class="tag run">ランニング</span>${jogDayHtml(d)}</button>`
    : '';
const ownBlock = d => {
  // 自主練だけ・チーム練習だけを見ているときは、そちらの種目だけにする
  const items = ownItems(d).filter(
      m => listKind === 'all' || (listKind === 'club') === isTeamItem(m),
    ),
    lines = l =>
      l.map(m => `<span class="block"><b>${escapeHtml(m.name)}</b>　${escapeHtml(m.detail)}</span>`).join('');
  if (items.length)
    return `<button class="mb" data-day="${d}">${[false, true]
      .map(team => items.filter(m => isTeamItem(m) === team))
      .filter(l => l.length)
      .map(l => kindTag(l[0]) + lines(l))
      .join('')}</button>`;
  if (listKind === 'club') return '';
  // これからの日は、曜日を決めたメニュー一覧表を予定として出す
  const plan =
    d >= todayISO()
      ? sortedSets().filter(t => t.wd !== '' && +t.wd === parseDate(d).getDay() && t.items.length)
      : [];
  return plan
    .map(
      t =>
        `<button class="mb plan" data-day="${d}"><span class="tag own">自主練</span> <span class="s">予定　${escapeHtml(t.name)}</span>${lines(t.items)}</button>`,
    )
    .join('');
};
function drawMenuList() {
  listFrom ??= mondayOf(todayISO());
  if (!isFeatureOn(listKind)) listKind = 'all';
  const last = dayAgo(-(listWeeks * 7 - 1), listFrom),
    days = Array.from({ length: listWeeks * 7 }, (_, i) => dayAgo(-i, listFrom)),
    rows = days
      .map(d => [
        d,
        [
          ['club', clubBlock],
          ['own', ownBlock],
          ['lift', liftBlock],
          ['jog', jogBlock],
        ]
          .filter(([k]) => isFeatureOn(k) && (listKind === 'all' || listKind === k || (k === 'own' && listKind === 'club')))
          .map(([, draw]) => draw(d))
          .join(''),
      ])
      .filter(([, html]) => html || listWeeks === 1),
    pick = (name, list, now) =>
      list
        .map(([k, t]) => `<button data-${name}="${k}" aria-pressed="${k === String(now)}">${t}</button>`)
        .join('');
  setHtml(
    byId('ml-kind'),
    pick(
      'listkind',
      [
        ['all', 'すべて'],
        ['club', 'チーム練習'],
        ['own', '自主練'],
        ['lift', '筋トレ'],
        ['jog', 'ランニング'],
      ].filter(([k]) => isFeatureOn(k)),
      listKind,
    ),
  );
  setHtml(
    byId('ml-span'),
    pick(
      'listweeks',
      [
        ['1', '1週'],
        ['4', '4週'],
      ],
      listWeeks,
    ),
  );
  byId('ml-range').textContent = [listFrom, last].map(d => shortDate(d).split('（')[0]).join('〜');
  setHtml(
    byId('ml'),
    rows
      .map(([d, html]) => {
        const x = parseDate(d);
        return `<div class="mr ${d === todayISO() ? 'now' : ''}"><div class="md"><b>${WEEKDAYS[x.getDay()]}</b><span class="s">${x.getMonth() + 1}/${x.getDate()}</span></div><div>${html || '<span class="s">なし</span>'}</div></div>`;
      })
      .join('') || '<p class="empty">この期間のメニューはまだありません。</p>',
  );
  const sets = ['club', 'lift', 'jog'].includes(listKind) ? [] : sortedSets().filter(t => t.items.length);
  setHtml(
    byId('ml-sets'),
    sets.length
      ? `<h2>自主練のメニュー一覧表</h2>${sets
          .map(
            t =>
              `<h3 class="up18">${t.wd !== '' ? WEEKDAYS[t.wd] + '曜　' : ''}${escapeHtml(t.name)}</h3><table class="mtab"><thead><tr><th>種目</th><th>内容</th><th>本数</th><th>レスト</th></tr></thead><tbody>${t.items
                .map(m => {
                  const e = effectiveSets(m),
                    q = parseMenuDetail(m.detail);
                  return `<tr><td>${escapeHtml(m.name)}</td><td>${escapeHtml(m.detail)}</td><td>${(m.n ?? q.n) ? e.n : ''}</td><td>${isCombo(e) || (m.r ?? q.r) ? restText(m) : ''}</td></tr>`;
                })
                .join('')}</tbody></table>`,
          )
          .join('')}`
      : '',
  );
}
function openMenuList(kind) {
  listKind = kind;
  listFrom = mondayOf(kind === 'club' ? clubDay : todayISO());
  activeTabs.view = 'week';
  showView('view');
}
onClick('menulist', openMenuList);
onClick('listkind', k => {
  listKind = k;
  render();
});
onClick('listweeks', n => {
  listWeeks = +n;
  render();
});
onClick('listmove', n => {
  listFrom = +n ? dayAgo(-n * 7 * listWeeks, listFrom) : mondayOf(todayISO());
  render();
});
ACTIONS.listprint = () => {
  sheetKind = ['club', 'lift', 'jog'].includes(listKind) ? listKind : listKind === 'own' ? 'menu' : 'all';
  activeTabs.view = 'sheet';
  showView('view');
};

fileReady('menulist.js', '1.30');
