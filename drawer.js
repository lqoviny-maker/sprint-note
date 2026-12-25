'use strict';
/* drawer.js
 * 決める画面の左から出る一覧：メニュー一覧表、ひな形、前の練習、種目
 * 押すと、書く欄に1行ずつ入る。続けていくつも入れられるように、閉じるまで出したままにする
 */
const DRAWER_TABS = [
  ['sets', '一覧表'],
  ['preset', 'ひな形'],
  ['past', '前の練習'],
  ['lib', '種目'],
];
let drawerOpen = false,
  drawerTab = '',
  drawerAdded = 0,
  drawerPast = [], // 入れる前の文章。新しいものが後ろ（30回まで戻せる）
  drawerRows = {}; // 行の番号 → 入れる種目
const templateItems = t => t.items.map(([sec, name, detail]) => ({ sec, name, detail: detail || '', note: '' }));
/* 書く欄に入れる文章。欄の見出しは付けず、アップからダウンの順に並べる */
const itemsAsLines = items =>
  bySection(items.map(m => [m]))
    .flatMap(x => x[2])
    .map(([m]) => freeLine(m) + (m.note ? m.note.split('\n').filter(Boolean).map(x => '\n※' + x).join('') : ''))
    .join('\n');
function drawerBlocks() {
  if (drawerTab === 'sets')
    return sortedSets()
      .filter(t => t.items.length)
      .map(t => ({ key: 's/' + t.id, title: (t.wd !== '' ? WEEKDAYS[t.wd] + '曜　' : '') + t.name, sub: t.memo || '', items: t.items }));
  if (drawerTab === 'preset') return PRESET_TEMPLATES.map((t, i) => ({ key: 't/' + i, title: t.name, sub: t.aim, items: templateItems(t) }));
  if (drawerTab === 'past')
    return savedMenuDays()
      .filter(d => d !== currentDay)
      .slice(0, 30)
      .map(d => ({ key: 'd/' + d, title: shortDate(d), sub: '', items: menuSource('d/' + d).rows }))
      .filter(b => b.items.length);
  const L = menuLibrary().filter(x => !x.hide);
  return menuKinds()
    .map(k => ({ key: '', title: k, sub: '', items: L.filter(x => x.kind === k).map(x => ({ sec: sectionOfKind(k), name: x.name, detail: x.detail || '', note: '' })) }))
    .filter(b => b.items.length);
}
const DRAWER_EMPTY = {
  sets: 'まだ登録したメニューがありません。「ひな形」から選ぶか、決めたメニューを「一覧表に登録」すると、ここに並びます。',
  past: '前の練習はまだありません。',
};
function drawDrawer() {
  if (!drawerOpen) return;
  drawerRows = {};
  let n = 0;
  const line = m => {
      drawerRows[++n] = [m];
      return `<button class="dwl" data-dwadd="${n}"><span><b>${escapeHtml(m.name)}</b>${m.detail ? `<small>${escapeHtml(m.detail)}</small>` : ''}</span><i aria-hidden="true">＋</i></button>`;
    },
    blocks = drawerBlocks();
  setHtml(
    byId('dwbody'),
    `<div class="tabs">${DRAWER_TABS.map(([k, t]) => `<button data-dwtab="${k}" aria-pressed="${drawerTab === k}">${t}</button>`).join('')}</div>${
      blocks.length
        ? blocks
            .map(b => {
              const all = ++n;
              drawerRows[all] = b.items;
              return `<section class="dwb" data-id="${escapeHtml(drawerTab + b.key + b.title)}"><h3>${escapeHtml(b.title)}</h3>${b.sub ? `<p class="s m0">${escapeHtml(b.sub)}</p>` : ''}${b.key ? `<div class="row dwa"><button class="go" data-dwadd="${all}">全部入れる</button><button data-menucopy="${escapeHtml(b.key)}">コピー</button></div>` : ''}${bySection(b.items.map(m => [m])).flatMap(x => x[2]).map(([m]) => line(m)).join('')}</section>`;
            })
            .join('')
        : `<p class="empty">${DRAWER_EMPTY[drawerTab] || ''}</p>`
    }${drawerTab === 'sets' ? '<button class="txt" data-go="table">一覧表を直す・足す</button>' : ''}`,
  );
  drawDrawerFoot();
}
function drawDrawerFoot() {
  byId('dwsay').textContent = drawerAdded ? `${drawerAdded}行 入れました` : '押すと、書く欄に入ります';
  byId('dwundo').hidden = !drawerPast.length;
}
function openDrawer() {
  if (freeItems(currentDay).length && !freeOpen) ACTIONS.freeedit();
  drawerTab ||= sortedSets().some(t => t.items.length) ? 'sets' : 'preset';
  drawerOpen = true;
  drawerAdded = 0;
  drawerPast = [];
  byId('freet').blur();
  drawDrawer();
  byId('dw').hidden = false;
  document.body.classList.add('dwon');
  byId('dwbody').scrollTop = 0;
  byId('dwclose').focus({ preventScroll: true });
}
function closeDrawer() {
  if (!drawerOpen) return;
  drawerOpen = false;
  byId('dw').hidden = true;
  document.body.classList.remove('dwon');
  document.querySelector('[data-act="drawer"]')?.focus({ preventScroll: true });
}
ACTIONS.drawer = openDrawer;
ACTIONS.drawerclose = closeDrawer;
/* 書く欄の文章を変え、中身に合わせて高さを広げる */
function setFreeText(t) {
  const box = byId('freet');
  box.value = t;
  box.rows = Math.max(6, Math.min(18, t.split('\n').length + 1));
}
ACTIONS.drawerundo = () => {
  const last = drawerPast.pop();
  if (!last) return;
  setFreeText(last.text);
  drawerAdded = last.added;
  drawDrawerFoot();
};
onClick('dwtab', k => {
  drawerTab = k;
  drawDrawer();
  byId('dwbody').scrollTop = 0;
});
onClick('dwadd', (i, button) => {
  const items = drawerRows[i],
    now = byId('freet').value;
  if (!items) return;
  drawerPast = [...drawerPast.slice(-29), { text: now, added: drawerAdded }];
  // 「■アップ」のように欄を分けて書いてあるときは、それぞれの欄に入れる
  setFreeText(
    now.split('\n').some(l => sectionWord(l.trim().match(FREE_HEAD)?.[1] || ''))
      ? freeText([...readFree(now, freeItems(currentDay)), ...items])
      : [now.trimEnd(), itemsAsLines(items)].filter(Boolean).join('\n'),
  );
  drawerAdded += items.length;
  drawDrawerFoot();
  // 押したものが分かるように、少しの間だけ印を付ける
  button.classList.add('added');
  setTimeout(() => button.classList.remove('added'), 900);
});
/* 指で右へ払うと出て、左へ払うと閉じる。画面の端は、iPhoneの「もどる」に使われるので外す */
{
  let from = null;
  document.addEventListener(
    'touchstart',
    e => {
      const t = e.touches[0];
      from = e.touches.length === 1 && !e.target.closest('input, textarea, select, dialog, .scroll, .chips') ? { x: t.clientX, y: t.clientY } : null;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    e => {
      if (!from) return;
      const t = e.changedTouches[0],
        x = t.clientX - from.x,
        y = Math.abs(t.clientY - from.y),
        start = from.x;
      from = null;
      // 縦に動かしたつもりの、ななめの動きでは開かない
      if (y > 45 || Math.abs(x) < 70 || Math.abs(x) < y * 2) return;
      if (drawerOpen) x < 0 && closeDrawer();
      else if (x > 0 && start > 24 && start < innerWidth * 0.6 && currentView === 'menu' && activeTabs.menu === 'day' && !dialogEl.open && !workout && byId('rd').hidden) openDrawer();
    },
    { passive: true },
  );
}
document.addEventListener('keydown', e => e.key === 'Escape' && !dialogEl.open && closeDrawer());

fileReady('drawer.js', '1.34');
