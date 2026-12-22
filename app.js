'use strict';
/* app.js
 * 全体のまとめ：今日の画面、日記、画面の切り替え、起動
 */
async function startApp() {
  let u = null;
  try {
    if (window.claude?.use) {
      [cloudDb, u] = await Promise.all([claude.use('db'), claude.use('user')]);
      userId = u ? await u.id() : null;
      if (u && (await u.can('data.write')) === false) {
        isReadOnly = true;
        byId('t-ro').hidden = false;
      }
    }
  } catch (err) {
    logError('boot', err);
  }
  if (!userId) {
    try {
      await loadLocal();
    } catch (err) {
      logError('boot', err);
    }
    byId('note').textContent =
      'この画面ではアカウントに保存できません。記録はこの端末のブラウザにだけ残ります。';
    byId('note').hidden = IS_STANDALONE;
    booted = true;
    applyLook(store.settings.main?.look);
    render();
    if (!cloudDb) return;
  }
  booted = true;
  const cs = Object.keys(store).filter(usesCloud),
    left = new Set(cs),
    slow = setTimeout(() => {
      byId('note').textContent = '保存データにまだつながりません。通信を確認してください。';
      byId('note').hidden = false;
    }, 10000);
  for (const c of cs)
    cloudCollection(c).onSnapshot(
      q => {
        const { good, bad } = normalizeCollection(c, Object.fromEntries(q.docs.map(d => [d.id, d.data()])));
        store[c] = good;
        if (bad) logError('データの形', c + '：' + bad + '件を表示できません');
        if (c === 'settings' || (c === 'looks' && store.settings.main)) applyLook(store.settings.main?.look);
        if (!q.metadata.fromCache) {
          storeReady[c] = true;
          left.delete(c);
          if (!left.size) {
            clearTimeout(slow);
            if (userId) byId('note').hidden = true;
          }
        }
        render();
      },
      () => {
        byId('note').textContent = '保存データとの接続が切れました。ページを開き直してください。';
        byId('note').hidden = false;
      },
    );
}
const homeCards = () => {
  const c = (store.settings.main?.home || []).filter(x => HOME_CARDS[x.k]);
  const M = ['cond', 'quick', 'club', 'pb', 'meet', 'menu', 'lift', 'jog', 'body', 'cue']
      .filter(k => !c.some(x => x.k === k))
      .map(k => ({ k, on: true })),
    q = k => k.k === 'cond' || k.k === 'quick';
  return [...M.filter(q), ...c, ...M.filter(k => !q(k))];
};
let quickInputValue = '',
  diaryFilter = 'all',
  diaryLimit = 20;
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
    l = currentRecords(),
    b = bestRecord(l),
    g = currentGoal(),
    m = upcomingMeets()[0],
    q = listDocs('cues')
      .filter(c => c.state !== 'done')
      .sort((a, b) => b.at - a.at),
    so = soreTexts(s),
    own = s.items.map((x, i) => [x, i]).filter(([x]) => x.src !== 'club');
  byId('h-date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS[d.getDay()]}曜日`;
  const H = {
    cond: () =>
      `<div class="card w"><b style="display:block;margin-bottom:8px">今日の調子</b>${conditionHtml(t, s)}</div>`,
    quick: () =>
      `<form class="card w" id="hqf"><div class="chips">${eventList()
        .map(
          d =>
            `<button type="button" data-event="${d}" aria-pressed="${d === currentEvent}">${escapeHtml(eventName(d))}</button>`,
        )
        .join(
          '',
        )}${EVENT_EDIT_BUTTON}</div><div class="qk"><input id="hq" inputmode="decimal" placeholder="${isRunEvent(currentEvent) ? '7.50' : escapeHtml(eventUnit(currentEvent) || '数値')}" aria-label="${escapeHtml(eventName(currentEvent))}の記録" autocomplete="off" value="${escapeHtml(quickInputValue)}"><button class="go">記録</button></div></form>`,
    pb: () =>
      `<button class="card red w" data-open="rec/me"><span class="row sp"><span><span class="s">${escapeHtml(eventName(currentEvent))} 自己ベスト</span><span class="n" style="font-size:64px">${b ? b.time.toFixed(2) : '--'}</span><span class="s">${!b ? 'まだ記録がありません' : g ? (isGoalReached(b, g) ? '目標達成' : '目標まで あと' + Math.abs(b.time - g).toFixed(2) + eventUnit(currentEvent)) : 'グラフを見る'}</span>${b && g && goalPaceText(b, g) ? `<span class="s block">${escapeHtml(goalPaceText(b, g))}</span>` : ''}</span>${spark(l.slice(-12), b)}</span></button>`,
    meet: () =>
      `<button class="card" data-open="meet/day"><span class="s">${m ? escapeHtml(m.name) : '次の試合'}</span><span class="n">${m ? (daysLeft(m) ? daysLeft(m) + '<span style="font-size:18px"> 日</span>' : '今日') : '--'}</span></button>`,
    club: clubCardHtml,
    lift: liftHomeHtml,
    jog: jogHomeHtml,
    body: () =>
      `<button class="card" data-open="menu/care"><span class="s">体の張り</span><b style="display:block;font-size:18px;margin-top:6px">${so.join('、') || '記録なし'}</b></button>`,
    menu: () =>
      `<div class="card w"><div class="row sp"><b><span class="tag own">自主練</span> 今日のメニュー</b><button class="txt" data-open="menu/log">${own.length ? own.filter(([x]) => x.done).length + ' / ' + own.length + '　開く' : '開く'}</button></div>${own.length ? '<button class="go" data-run="own" style="width:100%;margin-block:8px">練習を始める</button>' : ''}${own.map(([x, i]) => `<label class="chk" style="padding:8px 0"><input type="checkbox" data-menucheck="${i}" ${x.done ? 'checked' : ''}><span class="${x.done ? 'done' : ''} m0"><b>${escapeHtml(x.name)}</b><br>${escapeHtml(x.times?.length ? itemTimesText(x) : x.detail)}</span></label>`).join('') || `<p class="s">まだ決まっていません。</p>${suggestedSetButtons(t)} <button class="up10" data-act="pick">＋ メニュー</button>`}</div>`,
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
  {
    const L = homeCards().filter(c => c.on),
      p = Math.max(
        L.findIndex(c => c.k === 'cond'),
        L.findIndex(c => c.k === 'quick'),
      );
    setHtml(
      byId('cards'),
      L.map((c, i) => H[c.k]() + (i === p ? '<div class="w" data-alertbox></div>' : '')).join('') +
        (p < 0 ? '<div class="w" data-alertbox></div>' : ''),
    );
  }
  drawBackupReminder();
  drawDiary();
}
function drawDiary() {
  const D = {},
    add = (d, k, x) => {
      if (d && (diaryFilter === 'all' || diaryFilter === k)) (D[d] ??= []).push(x);
    },
    T = todayISO();
  for (const d in store.sessions) {
    const s = sessionOf(d),
      so = soreTexts(s),
      c = [
        s.cond && '調子 ' + conditionName(s.cond),
        s.why.length && s.why.join('・'),
        s.sleep && '睡眠' + s.sleep + '時間',
        s.rpe,
        so.length && '張り：' + so.join('・'),
      ].filter(Boolean);
    const own = ownItems(d);
    if (!(own.length || c.length || s.tags.length || s.memo)) continue;
    add(
      d,
      'menu',
      `<button class="ev" data-day="${escapeHtml(d)}">${own.length ? '<span class="tag own">自主練</span><br>' : ''}${own.map(m => `<b>${escapeHtml(m.name)}</b>　<span class="s">${escapeHtml(m.detail)}</span>${m.times?.length ? `<span class="n">${itemTimesText(m)}</span>` : '<br>'}`).join('')}${s.tags.map(t => `<span class="tag">${escapeHtml(t)}</span> `).join('')}${s.memo ? `<span class="block">${escapeHtml(s.memo)}</span>` : ''}${c.length ? `<span class="s">${escapeHtml(c.join('　'))}</span>` : ''}${s.ai ? `<span class="s block">AI：${escapeHtml(s.ai)}</span>` : ''}</button>`,
    );
  }
  jogList().forEach(r =>
    add(
      r.date,
      'menu',
      `<button class="ev" data-jogedit="${r.id}"><span class="tag run">ランニング</span>${jogSummaryHtml(r)}</button>`,
    ),
  );
  for (const d of liftDays())
    add(
      d,
      'menu',
      `<button class="ev" data-liftopen="${d}"><span class="tag lift">筋トレ</span>　<span class="s">${liftHeadText(d)}</span>${liftSummaryHtml(d)}${liftOf(d).memo ? `<span class="prewrap block">${escapeHtml(liftOf(d).memo)}</span>` : ''}</button>`,
    );
  for (const d in store.club) {
    const c = clubOf(d);
    if (c.off || !(clubText(c) || c.hard)) continue;
    add(
      d,
      'menu',
      `<button class="ev" data-clubopen="${escapeHtml(d)}"><span class="tag club">部活</span>${c.hard ? `　<span class="s">キツさ ${c.hard}</span>` : ''}${clubText(c)}${sessionOf(
        d,
      )
        .items.filter(m => m.src === 'club' && m.times?.length)
        .map(
          m => `<span class="block">${escapeHtml(m.name)}</span><span class="n">${itemTimesText(m)}</span>`,
        )
        .join('')}</button>`,
    );
  }
  const B = {};
  listDocs('records').forEach(r => {
    const b = B[r.dist];
    if (isLegalWind(r) && (!b || isBetter(r, b))) B[r.dist] = r;
  });
  listDocs('records').forEach(r => {
    const p = B[r.dist]?.id === r.id;
    add(
      r.date,
      'rec',
      `<button class="ev ${p ? 'pb' : ''}" data-edit="records/${r.id}"><span class="s">${escapeHtml(eventName(r.dist))}${p ? '　自己ベスト' : ''}　${escapeHtml(r.how)}${isLegalWind(r) ? '' : '　追い風参考'}${r.meet ? '　' + escapeHtml(r.meet) : ''}</span><span class="n">${r.time.toFixed(2)}${isRunEvent(r.dist) ? '' : escapeHtml(eventUnit(r.dist))}</span>${escapeHtml(r.memo)}</button>`,
    );
  });
  listDocs('analyses').forEach(a =>
    add(
      a.date,
      'ai',
      `<button class="ev" data-analysis="${a.id}"><b>走りの分析</b>　<span class="s">${escapeHtml(a.phase)}</span><br>${escapeHtml(a.r.summary)}${a.r.issues[0] ? `<span class="s block">次の意識：${escapeHtml(a.r.issues[0].cue)}</span>` : ''}</button>`,
    ),
  );
  listDocs('measures').forEach(m =>
    add(
      m.date,
      'ai',
      `<button class="ev" data-edit="measures/${m.id}"><b>動画の計測</b><span class="n">${[m.ct && '接地 ' + m.ct.toFixed(3), m.pitch && 'ピッチ ' + m.pitch.toFixed(2), m.stride && m.stride.toFixed(2) + 'm'].filter(Boolean).join('　')}</span>${escapeHtml(m.memo)}</button>`,
    ),
  );
  listDocs('stills').forEach(x =>
    add(
      x.date,
      'ai',
      `<button class="ev" data-still="${x.id}"><b>${escapeHtml(x.phase || '走りの場面')}</b>${x.memo ? `<br>${escapeHtml(x.memo)}` : ''}<img src="${safeImageUrl(x.img)}" alt=""></button>`,
    ),
  );
  listDocs('notes').forEach(n =>
    add(
      n.date,
      'note',
      `<button class="ev" data-edit="notes/${n.id}">${n.title ? `<b>${escapeHtml(n.title)}</b><br>` : ''}<span class="prewrap">${escapeHtml(n.text)}</span></button>`,
    ),
  );
  listDocs('meets')
    .filter(m => m.date <= T)
    .forEach(m =>
      add(
        m.date,
        'rec',
        `<button class="ev" data-edit="meets/${m.id}"><b>${escapeHtml(m.name)}</b>　<span class="s">${escapeHtml(m.dist)}</span></button>`,
      ),
    );
  setHtml(
    byId('tlf'),
    [
      ['all', 'すべて'],
      ['menu', '練習'],
      ['rec', '記録'],
      ['ai', '動画'],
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
          `<div class="day"><div class="dt"><b>${x.getDate()}</b><span class="s">${WEEKDAYS[x.getDay()]}</span></div><div class="evs">${D[d].join('')}</div></div>`
        );
      })
      .join('') + (K.length > diaryLimit ? '<button data-act="more">もっと前を見る</button>' : '') ||
      '<p class="empty">右下の＋から記録すると、日付ごとにここへ流れていきます。</p>',
  );
}
ACTIONS.more = () => {
  diaryLimit += 20;
  drawDiary();
};
let previousView = 'more';
ACTIONS.back = () => showView(previousView);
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
  ['rec', '記録', 'M5 20v-6M10 20V9M15 20v-8M20 20V5'],
  ['menu', '練習', 'M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2'],
  ['clock', 'タイマー', 'M12 21a8 8 0 100-16 8 8 0 000 16M12 9v4l3 2M9 2h6'],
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
    if (!['set', 'view', 'menus'].includes(currentView)) previousView = currentView;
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
    drawTabs(currentView);
    drawHelp();
    view.draw?.();
    view.tabs?.find(([k]) => k === activeTabs[currentView])[2]?.();
    drawConditionAlert();
    if (workout) drawWorkout();
    drawJogScreen();
    syncRaceClock();
  } catch (err) {
    logError('表示（' + currentView + '）', err);
    showToast('うまく表示できない所があります。設定の「不具合の記録」を送ってください');
  }
}
addView('home', { draw: drawHome });
addView('more', {});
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
  activeTabs.menu = 'log';
  currentDay = d;
  showView('menu', 1);
});
onClick('diaryfilter', f => {
  diaryFilter = f;
  diaryLimit = 20;
  drawDiary();
});
document.addEventListener('input', e => {
  if (e.target.id === 'hq') quickInputValue = e.target.value;
});
onSubmit('hqf', async () => {
  const input = byId('hq'),
    text = input.value;
  input.blur();
  quickInputValue = '';
  if (await addQuickRecords(text)) input.value = '';
  else quickInputValue = text;
  render();
});

/* 裏で新しい版が届いたとき、記録の途中でなければ反映を勧める */
window.offerReload = () => {
  if (workout || timer || jogRunning() || jogScreen) return;
  showToast('新しい版が届きました');
  clearTimeout(toastTimer);
  const b = document.createElement('button');
  b.textContent = '反映する';
  b.onclick = () => location.reload();
  byId('toast').append(b);
  toastTimer = setTimeout(() => (byId('toast').hidden = true), 12000);
};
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
  applyLook(localStorage.getItem('sprint-look'));
} catch (err) {
  logError('render', err);
  applyLook();
}
if (IS_STANDALONE) byId('t-sh').textContent = '入力した内容は、この端末の中だけに保存されます。';
try {
  const d = localStorage.getItem('sprint-dist');
  if (d) currentEvent = d;
} catch (err) {
  logError('render', err);
}
started = true;
startTasks.forEach(fn => fn());
showView('home');
startApp();
(async () => {
  try {
    askClaude = window.claude?.use ? await claude.use('sample') : null;
    claudeLimits = askClaude ? await askClaude.limits() : null;
    claudeDownloads = window.claude?.use ? await claude.use('downloads') : null;
  } catch (err) {
    logError('render', err);
  }
  if (currentView === 'ai') drawAnalyses();
  if (currentView === 'menu') render();
})();

fileReady('app.js', '2026-12-23a');
