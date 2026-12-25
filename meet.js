'use strict';
/* meet.js
 * 試合：日程、当日の逆算、持ち物、シューズ
 */
const upcomingMeets = () =>
  listDocs('meets')
    .filter(m => m.date >= todayISO())
    .sort((a, b) => a.date.localeCompare(b.date));
const daysLeft = m => Math.round((parseDate(m.date) - parseDate(todayISO())) / 864e5);
function drawMeets() {
  const nx = upcomingMeets();
  setHtml(
    byId('meets'),
    askResultHtml() + (nx.length
      ? nx
          .map(
            m =>
              `<div class="item row sp"><span><b>${escapeHtml(m.name)}</b><br><span class="s">${formatDate(m.date)}　${escapeHtml(m.dist)}　あと${daysLeft(m)}日${m.memo ? '<br>' + escapeHtml(m.memo) : ''}</span></span><span class="nw"><button class="txt" data-edit="meets/${m.id}">編集</button><button class="txt" data-remove="meets/${m.id}">削除</button></span></div>`,
          )
          .join('')
      : '<p class="empty">試合を登録すると、残り日数が今日の画面に出ます。</p>'),
  );
}
const raceSteps = () => store.settings.main?.steps?.map(x => [x.m, x.t]) || DEFAULT_STEPS;
const clockTime = n => {
  n = ((n % 1440) + 1440) % 1440;
  return Math.floor(n / 60) + ':' + pad2(n % 60);
};
const minutesOfDay = t => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? +m[1] * 60 + +m[2] : 0;
};
let raceAlarmOn = false;
const firedAlarms = new Set();
const racePlan = r =>
  [...raceSteps(), [r.call, '招集'], [0, 'レース開始']]
    .map(([m, t]) => ({ m, t, at: minutesOfDay(r.time) - m }))
    .sort((a, b) => a.at - b.at);
/* 今日のうちにする手順。朝早いレースでは、前の日の夜から始まるものもある */
const stepsOfToday = r =>
  r.date === todayISO()
    ? racePlan(r)
    : r.date === dayAgo(-1)
      ? racePlan(r)
          .filter(x => x.at < 0)
          .map(x => ({ ...x, at: x.at + 1440 }))
      : [];
const minutesNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
function drawRace() {
  const l = listDocs('races')
      .filter(r => r.date >= todayISO())
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)),
    n = minutesNow();
  setHtml(
    byId('race'),
    l.length
      ? `<button id="al" data-act="alarm" aria-pressed="${raceAlarmOn}" class="${raceAlarmOn ? 'go' : ''}">${raceAlarmOn ? '音のお知らせ：オン' : '時刻に音で知らせる'}</button>` +
          l
            .map(r => {
              const p = racePlan(r),
                today = stepsOfToday(r),
                nx = today.find(x => x.at > n),
                same = (a, b) => a && a.t === b.t && a.m === b.m;
              return `<div style="margin-block:18px"><div class="row sp"><h2 class="m0">${escapeHtml(r.name)}　${escapeHtml(r.time)}</h2><span class="nw"><button class="txt" data-edit="races/${r.id}">編集</button><button class="txt" data-remove="races/${r.id}">削除</button></span></div><p class="s">${formatDate(r.date)}${nx ? `　次は「${escapeHtml(nx.t)}」まであと${nx.at - n >= 60 ? Math.floor((nx.at - n) / 60) + '時間' : ''}${(nx.at - n) % 60}分` : ''}</p>${p.map(x => `<div class="item row ${today.some(y => same(y, x) && y.at <= n) ? 'past' : ''}"><span class="clock">${clockTime(x.at)}</span><span class="grow">${same(nx, x) ? `<b>${escapeHtml(x.t)}</b>` : escapeHtml(x.t)}</span><span class="s">${x.at < 0 ? '前の日　' : ''}${x.m ? x.m + '分前' : ''}</span></div>`).join('')}</div>`;
            })
            .join('')
      : '<p class="empty">レースの開始時刻を入れると、アップから招集までの時刻を逆算します。</p>',
  );
  setHtml(
    byId('steps'),
    raceSteps()
      .map(
        (x, i) =>
          `<div class="item row sp"><span>${x[0]}分前　${escapeHtml(x[1])}</span><span class="nw"><button class="txt" data-stepedit="${i}">編集</button><button class="txt" data-stepremove="${i}">削除</button></span></div>`,
      )
      .join(''),
  );
}
/* 時計は必要なときだけ動かす：今日のレースの逆算を見ているとき、または音のお知らせがオンのとき */
let raceClock = 0;
const isRaceClockNeeded = () => {
  const dates = listDocs('races').map(r => r.date),
    today = todayISO();
  return raceAlarmOn
    ? dates.some(d => d >= today)
    : !document.hidden && currentView === 'meet' && activeTabs.meet === 'day' && (dates.includes(today) || dates.includes(dayAgo(-1)));
};
function syncRaceClock() {
  const needed = isRaceClockNeeded();
  if (needed === !!raceClock) return;
  clearInterval(raceClock);
  raceClock = needed ? setInterval(tickRaceClock, 1e4) : 0;
}
document.addEventListener('visibilitychange', () => {
  if (raceClock && !document.hidden) tickRaceClock();
  else if (!document.hidden && currentView === 'meet') drawRace();
  syncRaceClock();
});
const ALARM_GRACE = 10;
/* 今日のレースの手順のうち、時刻が来ていて、まだ知らせていないもの（早い順） */
const dueSteps = () =>
  listDocs('races')
    .flatMap(r =>
      stepsOfToday(r).map(x => ({ ...x, key: [r.id, r.date, x.t, x.m].join('/') })),
    )
    .filter(x => x.at <= minutesNow() && !firedAlarms.has(x.key))
    .sort((a, b) => a.at - b.at);
function tickRaceClock() {
  if (currentView === 'meet' && activeTabs.meet === 'day' && !document.activeElement?.matches('input'))
    drawRace();
  if (raceAlarmOn) {
    // 画面が消えていて時刻を過ぎていても、10分以内なら知らせる。いくつも過ぎていたら、一番新しいものだけ
    const late = dueSteps().filter(x => minutesNow() - x.at <= ALARM_GRACE),
      x = late.at(-1);
    dueSteps().forEach(y => firedAlarms.add(y.key));
    if (x) {
      const ago = minutesNow() - x.at;
      beep();
      speakText(x.t + (ago ? `の時間を${ago}分過ぎています` : 'の時間です'));
      showToast(clockTime(x.at) + '　' + x.t + (ago ? `（${ago}分過ぎています）` : ''));
    }
  }
  syncRaceClock();
}
const checklist = () => store.check.main?.items || DEFAULT_CHECKLIST.map(t => ({ t, d: false }));
const saveChecklist = items => saveDoc('check', 'main', { items });
function drawChecklist() {
  const l = checklist(),
    n = l.filter(x => x.d).length;
  setHtml(
    byId('chk'),
    `<p>${n} / ${l.length} 準備できました</p>` +
      l
        .map(
          (x, i) =>
            `<div class="item row sp"><label class="chk grow"><input type="checkbox" data-check="${i}" ${x.d ? 'checked' : ''}><span class="${x.d ? 'done' : ''} m0">${escapeHtml(x.t)}</span></label><span class="nw"><button class="txt" data-checkedit="${i}">編集</button><button class="txt" data-checkremove="${i}">削除</button></span></div>`,
        )
        .join(''),
  );
}
byId('h-re').onclick = () => saveChecklist(checklist().map(x => ({ ...x, d: false })));
const monthsSince = d => {
  const a = parseDate(d),
    b = new Date();
  return Math.max(
    0,
    (b.getFullYear() - a.getFullYear()) * 12 +
      b.getMonth() -
      a.getMonth() -
      (b.getDate() < a.getDate() ? 1 : 0),
  );
};
function drawGear() {
  const l = listDocs('gear').sort((a, b) => b.from.localeCompare(a.from));
  setHtml(
    byId('gears'),
    l.length
      ? l
          .map(g => {
            const m = monthsSince(g.from),
              due = g.wear === WEAR_LEVELS[2] || (g.limit && m >= g.limit);
            return `<div class="item"><div class="row sp"><h3>${escapeHtml(g.name)}</h3><span class="nw"><button class="txt" data-edit="gear/${g.id}">編集</button><button class="txt" data-remove="gear/${g.id}">削除</button></span></div><p class="s">${escapeHtml(g.kind)}　使用${m}か月${g.limit ? `（目安${g.limit}か月）` : ''}${g.memo ? '　' + escapeHtml(g.memo) : ''}</p><p>ピン ${escapeHtml(g.pin || '未記入')}${g.pin ? 'mm' : ''}　減り具合：${escapeHtml(g.wear)}</p>${due ? '<p class="warn">買い替えの時期です。</p>' : ''}</div>`;
          })
          .join('')
      : '<p class="empty">スパイクやシューズを登録すると、使用期間とピンの長さを確認できます。</p>',
  );
}

/* ---- 足合わせ ---- */
/* 1件の中身を、競技場でそのまま見られる短い文にする */
const markText = m =>
  (MARK_KINDS[m.kind] || MARK_KINDS.block).f
    .filter(([k]) => m[k])
    .map(([k, , , before]) => (before ? before + ' ' : '') + m[k])
    .join('　');
const markOrder = m => Object.keys(MARK_KINDS).indexOf(m.kind);
const markList = () =>
  listDocs('marks').sort((a, b) => markOrder(a) - markOrder(b) || a.name.localeCompare(b.name, 'ja', { numeric: true }));
const markHtml = (m, buttons = '') =>
  `<div class="item"><div class="row sp"><h3>${escapeHtml(m.name)}</h3>${buttons}</div>${markText(m) ? `<p class="markpos">${escapeHtml(markText(m))}</p>` : ''}${m.memo ? `<p class="s m0 prewrap">${escapeHtml(m.memo)}</p>` : ''}</div>`;
function drawMarks() {
  const l = markList(),
    group = (kind, title) => {
      const q = l.filter(m => m.kind === kind);
      return q.length
        ? `<h2>${title}</h2>` +
            q
              .map(m =>
                markHtml(
                  m,
                  `<span class="nw"><button class="txt" data-edit="marks/${m.id}">編集</button><button class="txt" data-remove="marks/${m.id}">削除</button></span>`,
                ),
              )
              .join('')
        : '';
    };
  setHtml(
    byId('markadd'),
    Object.entries(MARK_KINDS)
      .filter(([, K]) => hasGroup(K.g))
      .map(([k, K], i) => `<button class="${i ? '' : 'go'}" data-newmark="${k}">＋ ${K.t}</button>`)
      .join(''),
  );
  setHtml(
    byId('marklist'),
    Object.entries(MARK_KINDS).map(([k, K]) => group(k, K.title)).join('') ||
      '<p class="empty">ブロックの足の位置や、リレーのマークを残しておくと、大会の日に「今日」の画面でも見られます。</p>',
  );
}
onClick('newmark', kind => openEditor('marks', null, { kind }));

addView('meet', {
  tabs: [
    [
      'day',
      '日程',
      () => {
        drawRace();
        drawMeets();
      },
    ],
    ['list', '持ち物', drawChecklist],
    ['mark', '足合わせ', drawMarks],
    ['gear', 'スパイク', drawGear],
  ],
});
ACTIONS.alarm = () => {
  raceAlarmOn = !raceAlarmOn;
  // もう過ぎている分は、オンにしたときに鳴らさない
  if (raceAlarmOn) dueSteps().forEach(x => firedAlarms.add(x.key));
  unlockAudio();
  if (raceAlarmOn) beep(1);
  drawRace();
  syncRaceClock();
};
onClick('stepedit', i => openStepEditor(+i));
onClick('checkedit', i => openChecklistEditor(+i));
onClick('stepremove', i =>
  deleteWithUndo(() =>
    saveSettings({
      steps: raceSteps()
        .filter((_, k) => k !== +i)
        .map(([m, t]) => ({ m, t })),
    }),
  ),
);
onClick('checkremove', i => deleteWithUndo(() => saveChecklist(checklist().filter((_, k) => k !== +i))));
onChange('check', (i, el) =>
  saveChecklist(checklist().map((x, k) => (k === +i ? { ...x, d: el.checked } : x))),
);

fileReady('meet.js', '1.34');
