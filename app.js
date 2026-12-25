'use strict';
/* app.js
 * 全体のまとめ：今日の画面、日記、画面の切り替え、起動
 */
let loadedCleanly = false;
async function startApp() {
  try {
    loadedCleanly = (await loadLocal()) !== false;
  } catch (err) {
    logError('boot', err);
  }
  booted = true;
  applyLook(store.settings.main?.look);
  render();
  if (brokenText) showBroken();
  if (loadedCleanly) repairStrayRests();
  if (loadedCleanly) cleanUpFiles().catch(err => logError('写真の片付け', err));
  if (loadedCleanly) cleanUpImages().catch(err => logError('画像の片付け', err));
}
/* 最初に出すのは、よく使うものだけ。チーム練習・筋トレ・ランニングは、使い始めると出る */
const homeCards = () => {
  const usable = x => HOME_CARDS[x.k] && isFeatureOn(x.k),
    saved = (store.settings.main?.home || []).filter(usable),
    missing = ['cond', 'quick', 'video', 'pb', 'menu', 'meet', 'club', 'lift', 'jog', 'body', 'cue']
      .filter(k => !saved.some(x => x.k === k))
      .map(k => ({ k, on: k !== 'body' && k !== 'cue' }))
      .filter(usable);
  // 自分で順番を決めた人は、その順。決めていなければ、決める → 走る → 残す の順
  if (store.settings.main?.homeOwn) return [...saved, ...missing];
  const order = ['menu', 'club', 'quick', 'video', 'pb', 'meet', 'cond'],
    rank = x => order.indexOf(x.k) + 1 || 99;
  return [...saved, ...missing].sort((a, b) => rank(a) - rank(b));
};
/* 今週の7日。丸は、塗りが「やった」、線だけが「決めてある」 */
function weekStripHtml() {
  const from = mondayOf(todayISO());
  return `<div class="wkstrip">${Array.from({ length: 7 }, (_, i) => dayAgo(-i, from))
    .map(d => {
      const s = sessionOf(d),
        l = s.items.filter(m => !m.hide),
        did = l.some(m => m.done || m.times?.length) || s.memo || weekRecords.has(d) || (store.lifts[d] && liftOf(d).items.length),
        plan = l.length || (store.club[d] && !clubOf(d).off && clubMenus(clubOf(d)).length),
        x = parseDate(d);
      return `<button data-day="${d}" ${d === todayISO() ? 'aria-current="date"' : ''} aria-label="${shortDate(d)} ${did ? '練習した' : plan ? 'メニューあり' : 'メニューなし'}"><span>${WEEKDAYS[x.getDay()]}</span><b>${x.getDate()}</b><i class="${did ? 'did' : plan ? 'plan' : ''}"></i></button>`;
    })
    .join('')}</div>`;
}
let weekRecords = new Set();
let diaryFilter = 'all',
  diaryLimit = 3;
function spark(l, b) {
  const D = bestByDay(l).slice(-8);
  if (D.length < 2) return '';
  const T = D.map(r => r.time),
    lo = Math.min(...T),
    hi = Math.max(...T),
    P = D.map((r, i) => [
      9 + (i / (D.length - 1)) * 122,
      66 - (hi > lo ? (isHigherBetter(r.dist) ? r.time - lo : hi - r.time) / (hi - lo) : 0.5) * 56,
    ]),
    k = D.findIndex(r => r.id === b?.id);
  return `<svg viewBox="0 0 140 76" width="140" height="76" aria-hidden="true"><path d="M${P.map(p => p.join(' ')).join('L')}" fill="none" stroke="var(--chalk)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${k >= 0 ? `<circle cx="${P[k][0]}" cy="${P[k][1]}" r="6.5" fill="var(--gold)" stroke="var(--chalk)" stroke-width="2"/>` : ''}</svg>`;
}
function drawHome() {
  const d = new Date(),
    t = todayISO(),
    s = sessionOf(t),
    races = currentRecords('race'),
    practices = currentRecords('practice'),
    raceBest = bestRecord(races),
    practiceBest = bestRecord(practices),
    // 大会の記録があれば、そちらを主役にする
    b = raceBest || practiceBest,
    l = raceBest ? races : practices,
    measured = listDocs('measures').sort((x, y) => (y.at || 0) - (x.at || 0))[0],
    g = currentGoal(),
    m = upcomingMeets()[0],
    q = listDocs('cues')
      .filter(c => c.state !== 'done')
      .sort((a, b) => b.at - a.at),
    so = soreTexts(s);
  byId('h-date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS[d.getDay()]}曜日`;
  const H = {
    cond: () =>
      `<div class="card w condrow"><b>今日の調子</b>${conditionHtml(t, s)}</div>`,
    quick: () =>
      `<form class="card w" id="hqf"><div class="row sp qhead"><b>練習タイム</b><button type="button" class="txt" data-act="addrace">大会の記録を入れる</button></div><div class="chips">${eventList()
        .map(
          d =>
            `<button type="button" data-event="${d}" aria-pressed="${d === currentEvent}">${escapeHtml(eventName(d))}</button>`,
        )
        .join(
          '',
        )}${EVENT_EDIT_BUTTON}</div>${runFormHtml('h')}${placeButton()}</form>`,
    video: () =>
      `<button class="card w vid" data-go="video"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5"/></svg><span><b>動画で走りを測る</b><span class="s block">${measured ? '前回　' + (measureText(measured) || formatDate(measured.date)) : '接地時間・ピッチ・歩幅・前傾の角度'}</span></span></button>`,
    pb: () => {
      if (!b) return '';
      const sb = raceBest && seasonBests(races)[thisSeason()];
      return `<button class="card red w" data-open="rec/${raceBest ? 'race' : 'me'}"><span class="row sp"><span><span class="s">${escapeHtml(eventName(currentEvent))} ${raceBest ? '大会' : '練習'}ベスト</span><span class="n" style="font-size:64px">${b.time.toFixed(2)}</span><span class="s">${g ? (isGoalReached(b, g) ? '目標達成' : '目標まで あと' + Math.abs(b.time - g).toFixed(2) + eventUnit(currentEvent)) : 'グラフを見る'}</span>${sb && sb.id !== b.id ? `<span class="s block">今季ベスト <b>${sb.time.toFixed(2)}</b></span>` : ''}${raceBest && practiceBest ? `<span class="s block">練習ベスト ${practiceBest.time.toFixed(2)}</span>` : ''}${g && goalPaceText(b, g) ? `<span class="s block">${escapeHtml(goalPaceText(b, g))}</span>` : ''}</span>${spark(l.slice(-12), b)}</span></button>`;
    },
    meet: () =>
      askResultHtml() +
      (!m ? '<button class="card w" data-new="meets"><span class="s">＋ 次の試合を登録する</span></button>' : `<button class="card w" data-open="meet/day"><span class="s">${m ? escapeHtml(m.name) : '次の試合'}</span><span class="n">${m ? (daysLeft(m) ? daysLeft(m) + '<span style="font-size:18px"> 日</span>' : '今日') : '--'}</span></button>`),
    club: clubCardHtml,
    lift: liftHomeHtml,
    jog: jogHomeHtml,
    body: () =>
      `<button class="card w" data-open="menu/body"><span class="s">体の張り</span><b style="display:block;font-size:18px;margin-top:6px">${so.join('、') || '記録なし'}</b></button>`,
    menu: () => homeMenuHtml(t),
    cue: () =>
      `<button class="card soft w" data-open="menu/cue"><span class="s">いまの意識</span><b style="display:block;font-size:20px">${
        q.length
          ? q
              .slice(0, 2)
              .map(c => escapeHtml(c.text))
              .join('<br>')
          : '押して決める'
      }</b></button>`,
  };
  weekRecords = new Set(Object.values(store.records).map(r => r.date));
  {
    const L = homeCards().filter(c => c.on),
      p = Math.max(
        L.findIndex(c => c.k === 'cond'),
        L.findIndex(c => c.k === 'quick'),
      );
    setHtml(
      byId('cards'),
      weekStripHtml() +
        tipHtml('start') +
        (isRaceDay() ? raceCalcHtml() : '') +
        L.map((c, i) => (H[c.k]() || '') + (i === p ? '<div class="w" data-alertbox></div>' : '')).join('') +
        (p < 0 ? '<div class="w" data-alertbox></div>' : ''),
    );
  }
  drawRaceCalc();
  drawBackupReminder();
  setHtml(
    byId('upd'),
    updateReady
      ? '<div class="row sp card"><b>新しい版があります</b><button class="go" data-act="reload">反映する</button></div>'
      : '',
  );
  drawDiary();
}
/* 記録が何年分あっても重くならないように、先に日付だけを集め、画面に出す日の中身だけを作る */
function drawDiary() {
  const D = {},
    add = (d, k, x) => {
      if (d && (diaryFilter === 'all' || diaryFilter === k)) (D[d] ??= []).push(x);
    },
    T = todayISO();
  for (const d in store.sessions) {
    if (d > todayISO()) continue; // 先に決めたメニューは、その日が来てから日記に出す
    const s = sessionOf(d),
      so = soreTexts(s),
      c = [
        s.cond && '調子 ' + conditionName(s.cond),
        s.why.length && s.why.join('・'),
        s.sleep && '睡眠' + s.sleep + '時間',
        s.hard && 'キツさ ' + s.hard,
        so.length && '張り：' + so.join('・'),
      ].filter(Boolean);
    const own = ownItems(d);
    if (!(own.length || c.length || s.tags.length || s.memo)) continue;
    add(
      d,
      'menu',
      () =>
        `<button class="ev" data-day="${escapeHtml(d)}">${own.map((m, i) => `${!i || isTeamItem(m) !== isTeamItem(own[i - 1]) ? kindTag(m) + '<br>' : ''}<b>${escapeHtml(m.name)}</b>　<span class="s">${escapeHtml(m.detail)}</span>${m.times?.length ? `<span class="n">${itemTimesText(m)}</span>` : '<br>'}`).join('')}${s.tags.map(t => `<span class="tag">${escapeHtml(t)}</span> `).join('')}${s.memo ? `<span class="block">${escapeHtml(s.memo)}</span>` : ''}${c.length ? `<span class="s">${escapeHtml(c.join('　'))}</span>` : ''}</button>`,
    );
  }
  jogList().forEach(r =>
    add(
      r.date,
      'menu',
      () =>
        `<button class="ev" data-jogedit="${r.id}"><span class="tag run">ランニング</span>${jogSummaryHtml(r)}</button>`,
    ),
  );
  for (const d of liftDays())
    add(
      d,
      'menu',
      () =>
        `<button class="ev" data-liftopen="${d}"><span class="tag lift">筋トレ</span>　<span class="s">${liftHeadText(d)}</span>${liftSummaryHtml(d)}${liftOf(d).memo ? `<span class="prewrap block">${escapeHtml(liftOf(d).memo)}</span>` : ''}</button>`,
    );
  for (const d in store.club) {
    const c = clubOf(d);
    if (c.off || !(clubText(c) || c.hard)) continue;
    add(
      d,
      'menu',
      () =>
        `<button class="ev" data-clubopen="${escapeHtml(d)}"><span class="tag club">チーム練習</span>${c.hard ? `　<span class="s">キツさ ${c.hard}</span>` : ''}${clubText(c)}${sessionOf(
        d,
      )
        .items.filter(m => m.src === 'club' && m.times?.length)
        .map(
          m => `<span class="block">${escapeHtml(m.name)}</span><span class="n">${itemTimesText(m)}</span>`,
        )
        .join('')}</button>`,
    );
  }
  const B = {}, // 種目ごとのベスト
    records = listDocs('records');
  records.forEach(r => {
    const k = r.dist + recordKind(r),
      b = B[k];
    if (isLegalWind(r) && (!b || isBetter(r, b))) B[k] = r;
  });
  // 練習で同じ日に何本か走ったものは、1つにまとめて全部のタイムを出す
  const sets = new Map();
  records.forEach(r => {
    if (recordKind(r) !== 'practice') return;
    const k = r.date + '/' + r.dist;
    sets.has(k) ? sets.get(k).push(r) : sets.set(k, [r]);
  });
  for (const l of sets.values()) {
    if (l.length < 2) continue;
    l.sort((a, b) => (a.at || 0) - (b.at || 0));
    const p = l.some(r => B[r.dist + 'practice']?.id === r.id),
      places = [...new Set(l.map(r => r.place).filter(Boolean))].join('、');
    add(
      l[0].date,
      'rec',
      () =>
        `<button class="ev ${p ? 'pb' : ''}" data-runday="${escapeHtml(l[0].dist)}"><span class="tag">練習</span> <span class="s">${escapeHtml(eventName(l[0].dist))}　${l.length}本${p ? '　練習ベスト' : ''}${places ? '　' + escapeHtml(places) : ''}</span><span class="runline">${runsLineHtml(l)}</span>${l.map(r => r.memo).filter(Boolean).map(t => `<span class="block">${escapeHtml(t)}</span>`).join('')}</button>`,
    );
  }
  records.forEach(r => {
    if (sets.get(r.date + '/' + r.dist)?.length > 1 && recordKind(r) === 'practice') return;
    const p = B[r.dist + recordKind(r)]?.id === r.id;
    add(
      r.date,
      'rec',
      () =>
        `<button class="ev ${p ? 'pb' : ''}" data-edit="records/${r.id}"><span class="tag">${KIND_NAMES[recordKind(r)]}</span> <span class="s">${escapeHtml(eventName(r.dist))}${p ? `　${KIND_NAMES[recordKind(r)]}ベスト` : ''}${isLegalWind(r) ? '' : '　追い風参考'}${r.meet ? '　' + escapeHtml([r.meet, raceText(r)].filter(Boolean).join('　')) : ''}${r.place ? '　' + escapeHtml(r.place) : ''}</span><span class="n">${r.time.toFixed(2)}${isRunEvent(r.dist) ? '' : escapeHtml(eventUnit(r.dist))}</span>${escapeHtml(r.memo)}</button>`,
    );
  });
  listDocs('measures').forEach(m =>
    add(
      m.date,
      'video',
      () =>
        `<button class="ev" data-edit="measures/${m.id}"><b>動画の計測</b><span class="n">${[m.ct && '接地 ' + m.ct.toFixed(3), m.pitch && 'ピッチ ' + m.pitch.toFixed(2), m.stride && m.stride.toFixed(2) + 'm'].filter(Boolean).join('　')}</span>${escapeHtml(m.memo)}</button>`,
    ),
  );
  listDocs('stills').forEach(x =>
    add(
      x.date,
      'video',
      () =>
        `<button class="ev" data-still="${x.id}"><b>${escapeHtml(x.phase || '走りの場面')}</b>${x.memo ? `<br>${escapeHtml(x.memo)}` : ''}<img src="${safeImageUrl(x.img)}" alt=""></button>`,
    ),
  );
  listDocs('notes').forEach(n =>
    add(
      n.date,
      'note',
      () =>
        `<button class="ev" data-edit="notes/${n.id}">${n.title ? `<b>${escapeHtml(n.title)}</b><br>` : ''}<span class="prewrap">${escapeHtml(n.text)}</span></button>`,
    ),
  );
  listDocs('meets')
    .filter(m => m.date <= T)
    .forEach(m =>
      add(
        m.date,
        'rec',
        () =>
        `<button class="ev" data-edit="meets/${m.id}"><b>${escapeHtml(m.name)}</b>　<span class="s">${escapeHtml(m.dist)}</span></button>`,
      ),
    );
  setHtml(
    byId('tlf'),
    [
      ['all', 'すべて'],
      ['menu', '練習'],
      ['rec', '記録'],
      ['video', '動画'],
      ['note', 'メモ'],
    ]
      .map(x => `<button data-diaryfilter="${x[0]}" aria-pressed="${diaryFilter === x[0]}">${x[1]}</button>`)
      .join(''),
  );
  const K = Object.keys(D).sort().reverse();
  let ym = '';
  setHtml(
    byId('tl'),
    K.slice(0, diaryLimit)
      .map(d => {
        const x = parseDate(d),
          y = x.getFullYear() + '年' + (x.getMonth() + 1) + '月',
          o = y !== ym ? `<h3 style="margin:18px 0 6px">${y}</h3>` : '';
        ym = y;
        return (
          o +
          `<div class="day"><div class="dt"><b>${x.getDate()}</b><span class="s">${WEEKDAYS[x.getDay()]}</span></div><div class="evs">${D[d].map(draw => draw()).join('')}</div></div>`
        );
      })
      .join('') + (K.length > diaryLimit ? '<button data-act="more">前の日記を見る</button>' : '') ||
      '<p class="empty">右下の＋から記録すると、日付ごとにここへ流れていきます。</p>',
  );
}
ACTIONS.more = () => {
  diaryLimit += 20;
  drawDiary();
};
let previousView = 'more';
ACTIONS.back = () => showView(previousView);
/* はじめての案内から、同じ画面の入力欄へ動く */
onClick('tipgo', id => {
  byId(id)?.scrollIntoView({ block: 'center' });
  byId(id)?.focus({ preventScroll: true });
});
/* ---- 画面 ---- */
function drawTabs(v) {
  const { tabs } = VIEWS[v];
  if (!tabs) return;
  setHtml(
    byId('sub-' + v),
    tabs
      .map(([k, t]) => `<button data-tab="${v}/${k}" aria-pressed="${activeTabs[v] === k}">${t}</button>`)
      .join(''),
  );
  tabs.forEach(([k]) => (byId('p-' + v + '-' + k).hidden = k !== activeTabs[v]));
}
const NAV_ITEMS = [
  ['home', '今日', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'],
  ['rec', '記録', 'M4 20h16M4 15l5-5 4 3 7-8'],
  ['video', '動画', 'M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5'],
  ['menu', '練習', 'M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2'],
  ['more', 'もっと', 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z'],
];
setHtml(
  byId('nav'),
  NAV_ITEMS.map(
    n =>
      `<button data-go="${n[0]}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${n[2]}"/></svg>${n[1]}</button>`,
  ).join(''),
);
function showView(v, keepDay) {
  if (v !== currentView) {
    VIEWS[currentView].leave?.();
    if (!['set', 'view'].includes(currentView)) previousView = currentView;
  }
  currentView = v;
  if (!keepDay) currentDay = todayISO();
  Object.keys(VIEWS).forEach(n => (byId('v-' + n).hidden = n !== v));
  const tab = NAV_ITEMS.some(x => x[0] === v) ? v : 'more';
  byId('nav')
    .querySelectorAll('button')
    .forEach(b =>
      b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'),
    );
  byId('fab').hidden = v !== 'home';
  refreshTimerUi();
  render();
  scrollTo(0, 0);
}
/* 今の画面を、今のデータどおりに描き直す。データを変えたあとは saveDoc が自動で呼ぶ */
function render() {
  if (!started) return;
  // 1か所の不具合で保存や操作まで止まらないようにする
  try {
    if (booted) ensureValidEvent();
    const view = VIEWS[currentView];
    applyOutdoor();
    drawTabs(currentView);
    view.draw?.();
    view.tabs?.find(([k]) => k === activeTabs[currentView])[2]?.();
    drawHelp();
    drawConditionAlert();
    if (workout) drawWorkout();
    if (reader) drawReader();
    syncRaceClock();
  } catch (err) {
    logError('表示（' + currentView + '）', err);
    showToast('うまく表示できない所があります。設定の「不具合の記録」に残しました');
  }
}
addView('home', { draw: drawHome });
addView('more', {
  draw() {
    document.querySelectorAll('[data-needs]').forEach(b => (b.hidden = !isFeatureOn(b.dataset.needs)));
    byId('morefeat').hidden = Object.keys(OPTIONAL_FEATURES).every(isFeatureOn);
  },
});
onClick('go', v => showView(v));
onClick('open', v => {
  const [view, tab] = v.split('/');
  activeTabs[view] = tab;
  showView(view);
});
onClick('tab', v => {
  const [view, tab] = v.split('/');
  activeTabs[view] = tab;
  render();
  scrollTo(0, 0);
});
onClick('day', d => {
  // これからの日は決める画面、過ぎた日は日誌を開く。今日は、何か残していれば日誌
  const s = sessionOf(d),
    begun = s.memo || s.items.some(m => m.done || m.times?.length);
  activeTabs.menu = d > todayISO() || (d === todayISO() && !begun) ? 'day' : 'log';
  currentDay = d;
  showView('menu', 1);
});
onClick('diaryfilter', f => {
  diaryFilter = f;
  diaryLimit = f === 'all' ? 3 : 20;
  drawDiary();
});
/* 裏で新しい版が届いたとき、記録の途中でなければ反映を勧める */
let updateReady = false;
window.offerReload = () => {
  updateReady = true;
  if (currentView === 'home') render();
  if (workout || timer || !byId('vm').hidden) return;
  showToast('新しい版が届きました');
  clearTimeout(toastTimer);
  const b = document.createElement('button');
  b.textContent = '反映する';
  b.onclick = () => location.reload();
  byId('toast').append(b);
  toastTimer = setTimeout(() => (byId('toast').hidden = true), 12000);
};
ACTIONS.reload = () => location.reload();
/* 設定の「更新を確かめる」。結果は sw.js から返ってくる */
ACTIONS.checkupdate = async () => {
  const worker = (await navigator.serviceWorker?.getRegistration())?.active;
  if (!worker) return showToast('この開き方では確かめられません');
  showToast('確かめています');
  worker.postMessage('check');
};
window.onUpdateChecked = async result => {
  if (result !== 'latest') return showToast('確かめられませんでした。電波のある所で試してください');
  // 新しい版は届いているのに、画面だけ前の版のままのことがある
  const ready = await fetch('app.js')
    .then(res => res.text())
    .then(t => t.match(/fileReady\('app\.js', '([\d.]+)'\)/)?.[1])
    .catch(() => null);
  if (ready && ready !== SPRINT_FILES['app.js']) offerReload();
  else showToast('最新の版です（' + SPRINT_FILES['app.js'] + '）');
};
/* ホーム画面のアプリは、閉じたつもりでも裏で動き続ける。戻ってきたときにも、新しい版がないか静かに確かめる */
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) navigator.serviceWorker?.controller?.postMessage('quiet');
});
ACTIONS.files = () =>
  openCopyDialog(
    'ファイルの版',
    '差し替えたファイルの日付が新しくなっていれば、反映されています。',
    Object.entries(window.SPRINT_FILES)
      .map(([name, version]) => version + '  ' + name)
      .join('\n'),
  );

/* ---- 起動 ---- */
let started = false;
try {
  applyLook(localStorage.getItem(APP_KEY + '-look'));
} catch (err) {
  logError('render', err);
  applyLook();
}
try {
  const d = localStorage.getItem(APP_KEY + '-dist');
  if (d) currentEvent = d;
} catch (err) {
  logError('render', err);
}
started = true;
startTasks.forEach(fn => fn());
showView('home');
startApp();
fileReady('app.js', '1.34');
