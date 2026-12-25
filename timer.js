'use strict';
/* timer.js
 * タイマー：タイマー、ストップウォッチ、インターバル、全画面の練習
 */
/* レスト */
let timerInterval = 0,
  audioContext = null,
  timer = null;
/* 音の出し方：on 音と声　vib 振動だけ　off 出さない（画面の色で知らせる） */
const SOUND_MODES = { on: '音あり', vib: '振動だけ', off: '消音' };
const soundMode = () => (SOUND_MODES[store.settings.main?.snd] ? store.settings.main.snd : 'on');
const soundButton = () =>
  `<button class="txt" data-act="sound" aria-label="音の出し方を変える。今は${SOUND_MODES[soundMode()]}">${SOUND_MODES[soundMode()]}</button>`;
ACTIONS.sound = () => {
  const order = navigator.vibrate ? ['on', 'vib', 'off'] : ['on', 'off'];
  const next = order[(order.indexOf(soundMode()) + 1) % order.length];
  saveSettings({ snd: next }).then(ok => {
    if (!ok) return;
    if (next !== 'on') window.speechSynthesis?.cancel();
    unlockAudio();
    beep(1);
    showToast({ on: '音と声で知らせます', vib: '振動だけで知らせます', off: '音も振動も出しません' }[next]);
  });
};
const beep = n => {
  if (soundMode() === 'off') return;
  if (soundMode() === 'on') playTone(n);
  try {
    navigator.vibrate?.(n === 1 ? 200 : [300, 150, 300]);
  } catch (err) {
    logError('beep', err);
  }
};
const playTone = n => {
  try {
    [0, 0.35, 0.7].slice(0, n || 3).forEach(d => {
      const o = audioContext.createOscillator(),
        g = audioContext.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.25;
      o.connect(g).connect(audioContext.destination);
      o.start(audioContext.currentTime + d);
      o.stop(audioContext.currentTime + d + 0.2);
    });
  } catch (err) {
    logError('beep', err);
  }
};
/* T: k=rest|work|sw、end=終了時刻、left=停止中の残り、i=種目の番号 */
const formatMMSS = x => Math.floor(x / 60) + ':' + pad2(x % 60);
const timerSeconds = () =>
  timer.k === 'sw'
    ? (timer.left ?? Date.now() - timer.st) / 1e3
    : Math.max(0, (timer.left ?? timer.end - Date.now()) / 1e3);
/* レスト・動く時間のテンプレート：使った時間が自動で増え、消したものは勝手に戻らない */
const TEMPLATE_NAMES = { rests: 'レスト', gaps: '間のレスト', works: '動く時間' };
/* 間のレスト（gaps）は、レストと同じテンプレートを使う */
const templateKey = k => (k === 'gaps' ? 'rests' : k);
const timeTemplates = key => {
  const k = templateKey(key);
  return store.settings.main?.[k] || (k === 'rests' ? [60, 120, 180, 300] : [20, 30, 60]);
};
function rememberTemplate(k, x, own) {
  k = templateKey(k);
  x = Math.round(x);
  if (!(x > 0) || timeTemplates(k).includes(x) || !booted) return;
  const no = store.settings.main?.[k + 'X'] || [];
  if (!own && no.includes(x)) return;
  saveSettings({
    [k]: [...timeTemplates(k), x].sort((a, b) => a - b).slice(0, 30),
    [k + 'X']: no.filter(y => y !== x),
  });
}
const templateChips = (k, cur) =>
  timeTemplates(k)
    .map(
      x =>
        `<button data-timepreset="${k}/${x}" ${cur == null ? '' : `aria-pressed="${x === cur}"`}>${formatDuration(x)}</button>`,
    )
    .join('') +
  `<button data-timepreset="${k}/+">＋ 自由に入力</button><button data-timepreset="${k}/e">編集</button>`;
function pickTemplate(k, x) {
  if (currentView === 'clock') {
    if (activeTabs.clock === 'iv') {
      intervalSetting[k === 'works' ? 'w' : 'r'] = x;
      return drawClock();
    }
    clockSeconds = x;
    return drawClock();
  }
  if (workout?.v === 'one') {
    const i = workout.i,
      m = sessionOf(workout.d).items[i],
      e = effectiveSets(m),
      between = isCombo(e) && (m.p || 0) > 0;
    updateWorkoutItem(i, k === 'rests' ? { r: x } : k === 'gaps' ? { gaps: e.gaps.map(() => x) } : { k: x });
    if (k === 'works' ? timer?.k === 'work' : timer?.k === 'rest' && between === (k === 'gaps'))
      startTimer(timer.k, x, i);
    else {
      if (timer?.over) timer = null;
      refreshTimerUi();
    }
  } else startTimer(k === 'works' ? 'work' : 'rest', x, undefined, true);
}
function openFreeTime(k) {
  openForm(
    TEMPLATE_NAMES[k] + 'を自由に決める',
    [
      ['m', '分', 'num', '0'],
      ['s', '秒', 'num', '0'],
    ],
    {},
    v => {
      const x = Math.round((parseNumber(v.m) || 0) * 60 + (parseNumber(v.s) || 0));
      if (!(x >= 1 && x <= 5999)) return '1秒〜99分で入れてください';
      rememberTemplate(k, x, 1);
      pickTemplate(k, x);
    },
  );
}
function editTemplates(k) {
  k = templateKey(k);
  openListEditor(
    TEMPLATE_NAMES[k] + 'のテンプレート',
    timeTemplates(k).map(x => ({ t: formatDuration(x) })),
    l => {
      const v = [...new Set(l.map(x => parseDuration(x.t)))];
      if (v.some(x => !(x >= 1 && x <= 5999))) return '「3分」「90秒」「2分30秒」のように入れてください';
      const old = timeTemplates(k);
      return saveSettings({
        [k]: v.sort((a, b) => a - b),
        [k + 'X']: [...new Set([...(store.settings.main?.[k + 'X'] || []), ...old])].filter(
          x => !v.includes(x),
        ),
      });
    },
  );
}
/* ready を付けると、時間だけ用意して止めておく（「スタート」で動き出す） */
function startTimer(k, sec, i, ready) {
  unlockAudio();
  if (k === 'rest') rememberTemplate('rests', sec);
  if (k === 'work') rememberTemplate('works', sec);
  timer = { k, tot: sec, base: sec, end: Date.now() + sec * 1e3, st: Date.now(), i };
  if (ready) Object.assign(timer, { left: k === 'sw' ? 0 : sec * 1e3, ready: true });
  clearInterval(timerInterval);
  timerInterval = setInterval(timerTick, k === 'sw' ? 50 : 200);
  refreshTimerUi();
}
const startRest = x => startTimer('rest', x);
const stopTimer = () => {
  clearInterval(timerInterval);
  timer = null;
  refreshTimerUi();
};
/* 最初の時間にもどして止める。インターバルは1回目から */
function resetTimer() {
  if (!timer) return;
  const { k, base, i, iv } = timer;
  if (iv) {
    startTimer('work', iv.w, i, true);
    timer.iv = { ...iv, c: 0 };
  } else startTimer(k, base, i, true);
  refreshTimerUi();
}
/* 1本やセットを終えたとき、レストを自動で動かすか、スタートを押すまで待つか */
const isAutoRest = () => store.settings.main?.autoRest !== false;
const autoRestButton = () =>
  `<button class="txt" data-act="autorest" aria-pressed="${isAutoRest()}">${isAutoRest() ? 'レストは自動で始まる' : 'レストは押して始める'}</button>`;
ACTIONS.autorest = () =>
  saveSettings({ autoRest: !isAutoRest() }).then(
    ok =>
      ok &&
      showToast(
        isAutoRest() ? '1本終わると、レストが自動で始まります' : 'レストは「スタート」を押すと始まります',
      ),
  );
function toggleTimerPause() {
  if (!timer) return;
  if (timer.over) return startTimer(timer.k, timer.base, timer.i);
  if (timer.left != null) {
    if (timer.k === 'sw') timer.st = Date.now() - timer.left;
    else timer.end = Date.now() + timer.left;
    delete timer.left;
    delete timer.ready;
  } else timer.left = timer.k === 'sw' ? Date.now() - timer.st : timer.end - Date.now();
  refreshTimerUi();
}
function addTimerSeconds(s) {
  if (!timer || timer.k === 'sw') return;
  if (timer.over) return startTimer('rest', Math.max(5, s), timer.i);
  if (timer.left != null) timer.left = Math.max(0, timer.left + s * 1e3);
  else timer.end = Math.max(Date.now(), timer.end + s * 1e3);
  timer.tot = Math.max(timer.tot + s, 1);
  timerTick();
}
function refreshTimerUi() {
  const hid = !timer || !!workout || currentView === 'clock';
  byId('tb').hidden = hid;
  document.body.classList.toggle('timer', !hid);
  if (currentView === 'clock') drawClock();
  if (workout) drawWorkout();
  showTimerDigits();
}
/* ---- タイマー単独 ---- */
let clockSeconds = 180,
  intervalSetting = { w: 30, r: 30, n: 5 };
const formatStopwatch = x =>
  x >= 60 ? Math.floor(x / 60) + ':' + (x % 60).toFixed(2).padStart(5, '0') : x.toFixed(2);
const elapsedSeconds = () => (timer.k === 'sw' ? timerSeconds() : timer.tot - timerSeconds());
function drawClock() {
  const m = activeTabs.clock,
    a = !!timer,
    ps = a && timer.left != null,
    sw = timer?.k === 'sw';
  byId('sub-clock').hidden = a;
  setHtml(byId('ckS'), a ? '' : soundButton());
  byId('v-clock').classList.toggle('over', !!timer?.over);
  byId('ckA').hidden = !a;
  byId('ckbox').hidden = !a && m === 'care';
  byId('ckH').hidden = a || m === 'care';
  ['timer', 'sw', 'iv', 'care'].forEach(x => (byId('p-clock-' + x).hidden = a || x !== m));
  byId('ckL').textContent = timer?.iv
    ? `${timer.over ? '終わり' : timer.ready ? '準備' : timer.k === 'work' ? '動く' : '休む'}　${Math.min(timer.iv.c + (timer.k === 'work' && !timer.over ? 1 : 0), timer.iv.n)} / ${timer.iv.n} 回`
    : timer?.over
      ? '時間です'
      : ps
        ? timer.ready
          ? 'スタートを押すと始まります'
          : 'ストップ中'
        : '';
  if (a) {
    const L = timer.laps || [];
    setHtml(
      byId('ckA1'),
      timer.over
        ? '<div class="g"><button class="go" data-clock="x">終わる</button><button data-clock="reset">リセット</button></div>'
        : `<button class="go" data-clock="p" style="width:100%;min-height:84px;font-size:26px">${timer.ready ? 'スタート' : ps ? '再開' : 'ストップ'}</button><div class="${timer.iv ? 'g' : 'c3'} up10"><button data-clock="x">中止</button><button data-clock="reset" ${timer.ready ? 'disabled' : ''}>リセット</button>${timer.iv ? '' : `<button data-clock="lap" ${ps ? 'disabled' : ''}>ラップタイム</button>`}</div>`,
    );
    setHtml(
      byId('ckA2'),
      (sw && ps && !timer.ready
        ? `<p style="margin:18px 0 8px;font-weight:700">この時間を記録に残す</p><div class="seg">${eventList()
            .filter(d => !isJumpEvent(d))
            .map(d => `<button data-clock="rec/${d}">${escapeHtml(eventName(d))}</button>`)
            .join('')}</div>`
        : '') +
        (L.length
          ? `<div class="up18">${L.map(
              (x, i) =>
                `<div class="item row sp"><span>ラップ${i + 1}</span><span class="t">${formatStopwatch(x - (L[i - 1] || 0))}</span><span class="s">通算 ${formatStopwatch(x)}</span><button class="txt" data-clock="lapdelete/${i}" aria-label="ラップ${i + 1}を消す">×</button></div>`,
            )
              .reverse()
              .join('')}</div>`
          : ''),
    );
  } else {
    byId('ckT').className = '';
    byId('ckT').textContent = m === 'sw' ? '0.00' : formatMMSS(m === 'iv' ? intervalSetting.w : clockSeconds);
    byId('ckB').style.width = '0';
    setHtml(byId('ck1'), templateChips('rests', clockSeconds));
    setHtml(
      byId('ck1b'),
      '<button class="go" data-clock="t" style="grid-column:1/-1;min-height:84px;font-size:26px">スタート</button>',
    );
    setHtml(
      byId('ck2b'),
      '<button class="go w" data-clock="s" style="min-height:84px;font-size:26px">スタート</button>',
    );
    setHtml(
      byId('ck3'),
      `<h3>動く</h3><div class="seg">${templateChips('works', intervalSetting.w)}</div><h3 class="up14">休む</h3><div class="seg">${templateChips('rests', intervalSetting.r)}</div><h3 class="up14">回数</h3><div class="row"><button data-clock="n-" aria-label="減らす">−</button><b class="t">${intervalSetting.n}</b><button data-clock="n+" aria-label="増やす">＋</button></div><button class="go" data-clock="iv" style="width:100%;margin-top:16px;min-height:84px;font-size:26px">スタート</button>`,
    );
  }
  showTimerDigits();
}
function clockAction(a) {
  if (['t', 's', 'iv'].includes(a)) keepAwake(true);
  if (a === 'x' && !workout) keepAwake(false);
  if (a === 't') startTimer('rest', clockSeconds);
  else if (a === 'x') stopTimer();
  else if (a === 'p') toggleTimerPause();
  else if (a === 'reset') resetTimer();
  else if (a.startsWith('lapdelete/')) {
    timer.laps.splice(+a.slice(10), 1);
    refreshTimerUi();
  } else if (a === 's') startTimer('sw', 0);
  else if (a === 'lap') {
    (timer.laps ??= []).push(elapsedSeconds());
    refreshTimerUi();
  } else if (a === 'n+' || a === 'n-') {
    intervalSetting.n = Math.min(99, Math.max(1, intervalSetting.n + (a === 'n+' ? 1 : -1)));
    drawClock();
  } else if (a === 'iv') {
    startTimer('work', intervalSetting.w);
    timer.iv = { ...intervalSetting, c: 0 };
    refreshTimerUi();
  } else if (a.startsWith('rec/')) {
    const t = timerSeconds().toFixed(2);
    const L = timer.laps || [],
      mm = L.length
        ? 'ラップ ' + [...L, timerSeconds()].map((x, i, q) => (x - (q[i - 1] || 0)).toFixed(2)).join(' / ')
        : '';
    setCurrentEvent(a.slice(4));
    addQuickRecords(t, '', mm).then(k => k && stopTimer());
  } else addTimerSeconds(+a);
}
function showTimerDigits() {
  const ck = byId('ckT');
  if (timer && currentView === 'clock') {
    const x = timerSeconds();
    ck.textContent = timer.k === 'sw' ? formatStopwatch(x) : formatMMSS(Math.ceil(x));
    ck.className = timer.k === 'sw' && x >= 60 ? 'lg' : '';
    byId('ckB').style.width = timer.k === 'sw' ? '0' : Math.min(100, (1 - x / timer.tot) * 100) + '%';
  }
  const e = byId('rT');
  if (!timer) {
    if (e && workout) e.textContent = e.dataset.idle;
    const b = byId('rB')?.firstChild;
    if (b) b.style.width = '0';
    return;
  }
  const x = timerSeconds(),
    t =
      timer.k === 'sw'
        ? x >= 60
          ? Math.floor(x / 60) + ':' + pad2(Math.floor(x % 60))
          : x.toFixed(1)
        : formatMMSS(Math.ceil(x));
  byId('tbt').textContent = t;
  byId('tbs').textContent = timer.ready
    ? 'スタート'
    : timer.over
      ? 'もう一度'
      : timer.left != null
        ? '再開'
        : 'ストップ';
  byId('tbp').hidden = timer.k === 'sw';
  byId('tbl').textContent = timer.over
    ? workout
      ? '次の1本へ'
      : '時間です'
    : timer.k === 'work'
      ? '動く'
      : timer.k === 'sw'
        ? '計測'
        : 'レスト';
  if (e) e.textContent = t;
  const b = byId('rB')?.firstChild;
  if (b) b.style.width = timer.k === 'sw' ? '0' : Math.min(100, (1 - x / timer.tot) * 100) + '%';
}
function timerTick() {
  if (!timer || timer.left != null || timer.over) return showTimerDigits();
  if (timer.k !== 'sw') {
    const r = Math.ceil(timerSeconds());
    if (r === 5 && timer.tot > 12 && !timer.s5) {
      timer.s5 = 1;
      speakText('あと5秒');
    }
    if (r <= 0) {
      const { k, i } = timer;
      beep();
      if (timer.iv) {
        const v = timer.iv;
        if (k === 'work' && ++v.c >= v.n) {
          timer.over = 1;
          clearInterval(timerInterval);
          speakText('終わりです。お疲れさまでした');
          return refreshTimerUi();
        }
        if (k === 'work' && v.r > 0) {
          speakText('休み');
          startTimer('rest', v.r);
        } else {
          speakText('はじめ');
          startTimer('work', v.w);
        }
        timer.iv = v;
        return refreshTimerUi();
      }
      if (k === 'work') {
        timer = null;
        clearInterval(timerInterval);
        completeSet(i);
        return;
      }
      const m =
        workout && workout.w === 's' && workout.v === 'one' && workout.i === i
          ? sessionOf(workout.d).items[i]
          : null;
      if (m && workout.m !== 'rest' && effectiveSets(m).k && (m.c || 0) < effectiveSets(m).n) {
        speakText('はじめ');
        return startTimer('work', effectiveSets(m).k, i);
      }
      timer.over = 1;
      clearInterval(timerInterval);
      const cur = workout?.v === 'one' ? sessionOf(workout.d).items[workout.i] : null,
        next = cur && isCombo(effectiveSets(cur)) ? effectiveSets(cur).parts[cur.p || 0] : null;
      speakText(next ? `レスト終わりです。次は${next}メートル` : workout ? 'レスト終わりです' : '時間です');
      return refreshTimerUi();
    }
  }
  showTimerDigits();
}
byId('tbs').onclick = toggleTimerPause;
byId('tbr').onclick = resetTimer;
byId('tbp').onclick = () => addTimerSeconds(30);
byId('tbx').onclick = stopTimer;
/* ---- 練習を大きく表示 ---- */
let workout = null,
  screenLock = null;
const parseDuration = t => {
  t = String(t).normalize('NFKC').replace(/\s/g, '');
  let m;
  if (!t) return NaN;
  if ((m = t.match(/^(\d+):(\d{1,2})$/))) return +m[1] * 60 + +m[2];
  if (/^\d+(\.\d+)?$/.test(t)) return +t;
  if ((m = t.match(/^(?:(\d+(?:\.\d+)?)分)?(半)?(?:(\d+)秒)?$/)))
    return Math.round((+m[1] || 0) * 60 + (m[2] ? 30 : 0) + (+m[3] || 0));
  return NaN;
};
const formatDuration = x =>
  !x ? '0秒' : (x >= 60 ? Math.floor(x / 60) + '分' : '') + (x % 60 ? (x % 60) + '秒' : '');
/* 「30m×4本　レスト3〜5分」から本数・レスト・動く時間を読み取る（範囲は、本数は多い方、レストは短い方） */
function parseMenuDetail(d) {
  let t = String(d || '').normalize('NFKC'),
    o = {},
    m;
  const S = '[〜~\\-–]',
    R1 = new RegExp(
      '(?:レスト|休憩|休み)[^\\d]{0,3}(\\d+(?:\\.\\d+)?)(?:\\s*' +
        S +
        '\\s*\\d+(?:\\.\\d+)?)?\\s*(分半|分|秒)?(?:\\s*(\\d+)秒)?',
    );
  if ((m = t.match(R1))) {
    o.r = Math.round(m[2] === '秒' ? +m[1] : +m[1] * 60 + (m[2] === '分半' ? 30 : 0) + (+m[3] || 0));
    t = t.replace(m[0], ' ');
  }
  const q = [
    ...t.matchAll(
      new RegExp('[×xX✕*]\\s*(\\d+)(?:\\s*' + S + '\\s*(\\d+))?(?!\\d|\\s*(?:m|M|秒|分|kg|%))', 'g'),
    ),
  ].map(x => +(x[2] || x[1]));
  if (q.length) o.n = q.reduce((a, b) => a * b, 1);
  else if ((m = t.match(new RegExp('(\\d+)(?:\\s*' + S + '\\s*(\\d+))?\\s*(?:本|セット)'))))
    o.n = +(m[2] || m[1]);
  if (!(o.n >= 1 && o.n <= 99)) delete o.n;
  if ((m = t.match(/(\d+)\s*(秒|分)/))) o.k = +m[1] * (m[2] === '分' ? 60 : 1);
  return o;
}
/* 組の練習を読み取る：「80+120m×3本 レスト3分 セット間7分」「30m×3本×2セット レスト2分 セット間5分」
 * parts 1セットの中の距離　gap 間のレスト　set セット間のレスト　n セット数　walk 戻ってから休む */
const REST_TIME =
  '[^\\d]{0,6}(\\d+(?:\\.\\d+)?)(?:\\s*[〜~\\-–]\\s*\\d+(?:\\.\\d+)?)?\\s*(分半|分|秒)(?:\\s*(\\d+)秒)?';
const restSeconds = m =>
  Math.round(m[2] === '秒' ? +m[1] : +m[1] * 60 + (m[2] === '分半' ? 30 : 0) + (+m[3] || 0));
function parseCombo(text) {
  let t = String(text || '')
      .normalize('NFKC')
      .replace(/間隔\s*[\d.]+\s*m/g, ' '),
    set,
    gap;
  const walk = /ウォークバック|ウォークで戻|歩いて戻|WB/i.test(t);
  t = t.replace(new RegExp('セット間' + REST_TIME), (...m) => ((set = restSeconds(m)), ' '));
  t = t.replace(
    new RegExp('(?:レスト|休憩|休み|ウォークバック|WB|つなぎ|間)' + REST_TIME, 'i'),
    (...m) => ((gap = restSeconds(m)), ' '),
  );
  const plus = t.match(/\d+(?:\.\d+)?\s*m?\s*(?:\+\s*\d+(?:\.\d+)?\s*m?\s*)+(?:\)\s*m?)?/);
  // m を書かないときは、20以上の数字だけで、後ろに本数が続くものを距離とみなす
  const bare =
    plus &&
    plus[0].match(/\d+(?:\.\d+)?/g).every(x => +x >= 20) &&
    /^\s*(?:[×xX✕*]|\d+\s*(?:本|セット))/.test(t.slice(plus.index + plus[0].length));
  if (plus && (/m/.test(plus[0]) || bare)) {
    const n = t.slice(plus.index + plus[0].length).match(/^\s*[×xX✕*]?\s*(\d+)\s*(?:本|セット|$|\s)/);
    return {
      parts: plus[0].match(/\d+(?:\.\d+)?/g).map(Number),
      n: n ? +n[1] : undefined,
      gap,
      set,
      walk: true,
    };
  }
  const nest = t.match(/(\d+(?:\.\d+)?)\s*m\s*[×xX✕*]\s*(\d+)\s*本?\s*\)?\s*[×xX✕*]\s*(\d+)/);
  if (set != null && nest && +nest[2] >= 2 && +nest[2] <= 12)
    return { parts: Array(+nest[2]).fill(+nest[1]), n: +nest[3], gap, set, walk };
  return set != null ? { set } : {};
}
/* 1つの種目の進め方。編集で決めたものがあれば、文章から読み取ったものより優先する */
const effectiveSets = m => {
  const p = parseMenuDetail(m.detail),
    fromDetail = parseCombo(m.detail),
    q = fromDetail.parts ? fromDetail : parseCombo((m.name || '') + ' ' + (m.detail || '')),
    parts = m.parts?.length > 1 ? m.parts : m.parts ? [] : q.parts || [];
  if (parts.length < 2)
    return { n: m.n ?? p.n ?? 1, r: m.r ?? q.set ?? p.r ?? (['up', 'down'].includes(m.sec) || isEasyItem(m) ? 0 : 120), k: m.k ?? p.k ?? 0, parts: [], gaps: [] };
  return {
    n: m.n ?? q.n ?? p.n ?? 1,
    r: m.r ?? q.set ?? (q.gap == null ? undefined : p.r) ?? 420,
    k: m.k ?? 0,
    parts,
    gaps: parts.slice(1).map((_, i) => m.gaps?.[i] ?? m.gaps?.at(-1) ?? q.gap ?? 180),
    walk: m.walk ?? !!(q.walk || (m.parts && !q.parts)),
  };
};
const isCombo = e => e.parts.length > 1;
/* 「80m → 3分 → 120m」 */
const comboText = e =>
  e.parts
    .map((x, i) => x + 'm' + (i < e.gaps.length ? ' → ' + formatDuration(e.gaps[i]) + ' → ' : ''))
    .join('');
const setsText = m => {
  const e = effectiveSets(m);
  return isCombo(e)
    ? `${comboText(e)}　×${e.n}セット　セット間${formatDuration(e.r)}`
    : `${e.n}本　レスト${formatDuration(e.r)}${e.k ? '　動く' + formatDuration(e.k) : ''}`;
};
const restText = m => {
  const e = effectiveSets(m);
  return isCombo(e)
    ? `間${[...new Set(e.gaps)].map(formatDuration).join('/')} セット間${formatDuration(e.r)}`
    : formatDuration(e.r);
};
/* 組の練習のタイムは、どの距離のものかを m.tp に並べて持つ */
const timeParts = m => (m.tp && m.tp.length === m.times?.length ? m.tp : null);
function timeGroups(m) {
  const e = effectiveSets(m),
    tp = isCombo(e) && timeParts(m);
  if (!tp) return [['', m.times]];
  const by = new Map();
  m.times.forEach((t, i) => {
    const label = e.parts[tp[i]] ? e.parts[tp[i]] + 'm' : '';
    by.set(label, [...(by.get(label) || []), t]);
  });
  return [...by];
}
const itemTimesText = m =>
  timeGroups(m)
    .map(([label, t]) => (label ? label + ' ' : '') + formatTimes(t))
    .join('　');
/* どの一覧にも出す「レスト」のボタン。押すとレストだけをすぐ直せる */
const restButton = (where, m) =>
  `<button class="restb" data-restedit="${where}">${isCombo(effectiveSets(m)) ? comboText(effectiveSets(m)) + '　セット間' : 'レスト '}${formatDuration(effectiveSets(m).r)}<span>変更</span></button>`;
/* 今動いている（動いていなければ次の）レストが、間のものかセット間のものか */
function restSlot(m, e) {
  const p = m.p || 0;
  if (!isCombo(e)) return null;
  if (p && (timer?.k === 'rest' || workout?.walk)) return p - 1;
  if (timer?.k === 'rest') return null;
  return p < e.gaps.length ? p : null;
}
const slotSeconds = (e, slot) => (slot == null ? e.r : e.gaps[slot]);
const sectionRank = m => SECTIONS.findIndex(x => x[0] === sectionOf(m));
const workoutItems = () =>
  (workout.w === 's' ? sessionOf(workout.d).items : store.sets[workout.w]?.items || [])
    .map((m, i) => [m, i])
    .filter(([m]) =>
      m.hide ? false : !workout.src ? true : workout.src === 'own' ? m.src !== 'club' : m.src === workout.src,
    )
    .sort((a, b) => sectionRank(a[0]) - sectionRank(b[0]));
const updateWorkoutItem = (i, o) =>
  updateSession(workout.d, {
    items: sessionOf(workout.d).items.map((m, k) => (k === i ? { ...m, ...o } : m)),
  });
async function keepAwake(on) {
  try {
    if (on && screenLock && !screenLock.released) return;
    if (on) screenLock = await navigator.wakeLock.request('screen');
    else {
      await screenLock?.release();
      screenLock = null;
    }
  } catch (err) {
    logError('wake', err);
  }
}
/* 屋外表示：日ざしの下でも読めるよう、白地に黒だけにする */
const viewButtons = () =>
  `<div class="row views">${autoRestButton()}${soundButton()}<button class="txt" data-act="outdoor" aria-pressed="${!!store.settings.main?.sun}">屋外表示</button></div>`;
const applyOutdoor = () => document.documentElement.classList.toggle('sun', !!store.settings.main?.sun);
ACTIONS.outdoor = () => saveSettings({ sun: !store.settings.main?.sun });
/* w：'s' その日の全部、'club' チーム練習だけ、'own' 自主練だけ、それ以外はメニュー一覧表の番号 */
function openWorkout(w) {
  const src = w === 'club' || w === 'own' ? w : undefined;
  if (src) w = 's';
  workout = { src, w, d: w === 's' ? currentDay : todayISO(), v: 'list', i: 0 };
  currentDay = workout.d;
  byId('rn').hidden = false;
  document.body.classList.add('running');
  keepAwake(true);
  refreshTimerUi();
  byId('rn').scrollTop = 0;
  byId('rn').querySelector('button')?.focus();
}
function closeWorkout() {
  workout = null;
  byId('rn').hidden = true;
  setHtml(byId('rn'), '');
  document.body.classList.remove('running');
  keepAwake(false);
  refreshTimerUi();
  render();
}
async function startWorkout(i) {
  if (workout.w !== 's') {
    const id = workout.w;
    if (!sessionOf(workout.d).items.some(m => m.src === id)) {
      const k = await updateSession(workout.d, {
        items: [...sessionOf(workout.d).items, ...freshItems(store.sets[id].items, id)],
      });
      if (!k) return;
    }
    workout.w = 's';
    workout.src = id;
  }
  const l = workoutItems();
  if (!l.length) return;
  const t = i != null ? l[i] : l.find(([m]) => !m.done) || l[0];
  focusWorkoutItem(t[1]);
}
function focusWorkoutItem(i) {
  clearEntry();
  workout.pad = false;
  workout.walk = false;
  workout.v = 'one';
  workout.i = i;
  workout.m = null;
  workout.fin = false;
  if (timer && timer.k !== 'rest') {
    timer = null;
    clearInterval(timerInterval);
  }
  refreshTimerUi();
  byId('rn').scrollTop = 0;
}
function completeSet(i, time) {
  if (!store.sessions[workout?.d || currentDay]) return;
  const d = workout?.d || currentDay,
    m = sessionOf(d).items[i];
  if (!m) return refreshTimerUi();
  const e = effectiveSets(m),
    p = isCombo(e) ? m.p || 0 : 0,
    between = isCombo(e) && p < e.gaps.length, // まだ同じセットの途中
    c = (m.c || 0) + (between ? 0 : 1),
    o = { c: Math.min(c, 99), done: c >= e.n, ...(isCombo(e) && { p: between ? p + 1 : 0 }) };
  if (time) {
    o.times = [...(m.times || []), time];
    if (isCombo(e)) o.tp = [...(timeParts(m) || (m.times || []).map((_, k) => k % e.parts.length)), p];
  }
  if (workout) workout.walk = between && e.walk;
  updateSession(d, { items: sessionOf(d).items.map((x, k) => (k === i ? { ...x, ...o } : x)) });
  const l = workout ? workoutItems() : [],
    last = !between && c >= e.n && l.at(-1)?.[1] === i,
    rest = between ? e.gaps[p] : e.r;
  // 歩いて戻るときは、戻ったボタンを押してからレストを始める
  if (workout?.walk) {
    timer = null;
    clearInterval(timerInterval);
    refreshTimerUi();
  } else if (rest && !last) startTimer('rest', rest, i, !isAutoRest());
  else refreshTimerUi();
}
function moveWorkoutItem(q) {
  const l = workoutItems(),
    p = l.findIndex(x => x[1] === workout.i) + q;
  if (p < 0) return;
  if (q > 0 && !sessionOf(workout.d).items[workout.i].done) updateWorkoutItem(workout.i, { done: true });
  if (p >= l.length) {
    workout.v = 'list';
    workout.fin = true;
    if (timer?.k !== 'rest' || timer.over) timer = null;
    refreshTimerUi();
    byId('rn').scrollTop = 0;
    return;
  }
  focusWorkoutItem(l[p][1]);
}
/* ---- 1本のタイムの入力：前回から±で直すか、大きなテンキーで打つ ---- */
/* 前回の1本：この日の直前の1本。なければ、前に同じ練習をした日の最初の1本 */
function lastTimeOf(m) {
  // 組の練習では、同じ距離のタイムだけを見る
  const e = effectiveSets(m),
    p = isCombo(e) ? m.p || 0 : null,
    same = x => (p == null ? x.times || [] : (x.times || []).filter((_, i) => timeParts(x)?.[i] === p));
  if (same(m).length) return same(m).at(-1);
  const d = Object.keys(store.sessions)
    .filter(k => k < workout.d && sessionOf(k).items.some(i => i.name === m.name && same(i).length))
    .sort()
    .at(-1);
  return d ? same(sessionOf(d).items.find(i => i.name === m.name && same(i).length))[0] : null;
}
/* 打った数字は、下2けたを小数にする（412 → 4.12） */
const typedTime = () => (workout.digits ? +workout.digits / 100 : null);
const enteredTime = m => typedTime() ?? workout.adjusted ?? null;
const clearEntry = () => {
  workout.digits = '';
  workout.adjusted = null;
};
function timeEntryHtml(m) {
  const last = lastTimeOf(m),
    t = enteredTime(m),
    step = x =>
      `<button data-workout="adjust/${x}" ${(t ?? last) ? '' : 'disabled'} aria-label="${Math.abs(x) / 100}秒${x > 0 ? '増やす' : '減らす'}">${x > 0 ? '+' : '−'}.0${Math.abs(x)}</button>`;
  return `<div class="entry"><div class="steps">${step(-5)}${step(-1)}<button class="val ${t ? '' : 'dim'}" data-workout="pad" aria-expanded="${!!workout.pad}" aria-label="タイムを打つ">${t ? t.toFixed(2) : last ? last.toFixed(2) : '0.00'}</button>${step(1)}${step(5)}</div>
 ${t ? '' : `<p class="s">${last ? 'タイムを残すときは、数字を押すか±で直します' : 'タイムを残すときは、数字を押します'}</p>`}
 ${workout.pad ? `<div class="pad">${[7, 8, 9, 4, 5, 6, 1, 2, 3].map(n => `<button data-workout="key/${n}">${n}</button>`).join('')}<button data-workout="key/clear">消す</button><button data-workout="key/0">0</button><button data-workout="key/back" aria-label="1つ戻す">←</button></div>` : ''}</div>`;
}
function typeKey(key) {
  const d = workout.digits || '';
  workout.adjusted = null;
  if (key === 'clear') workout.digits = '';
  else if (key === 'back') workout.digits = d.slice(0, -1);
  else if (d.length < 5) workout.digits = (d + key).replace(/^0+/, '');
  drawWorkout();
}
function drawWorkout() {
  const R = byId('rn');
  if (!workout) return;
  applyOutdoor();
  if (workout.w !== 's' && !store.sets[workout.w]) return closeWorkout();
  const l = workoutItems(),
    name =
      workout.w !== 's'
        ? store.sets[workout.w].name
        : { club: 'チーム練習のメニュー', own: '自主練のメニュー' }[workout.src] ||
          store.sets[workout.src]?.name ||
          (workout.d === todayISO() ? '今日のメニュー' : formatDate(workout.d)),
    dn = l.filter(([m]) => m.done).length;
  if (workout.v === 'one' && !l.some(x => x[1] === workout.i)) {
    workout.v = 'list';
  }
  if (workout.v === 'list') {
    setHtml(
      R,
      `<div class="row sp"><button class="txt" data-workout="close">× 閉じる</button><span class="cnt" style="font-size:24px">${workout.w === 's' ? dn + ' / ' + l.length : l.length + '種目'}</span></div>${viewButtons()}<h1>${escapeHtml(name)}</h1>${helpMode() === 'on' ? '<button class="txt" data-helpone="run" style="align-self:flex-start;width:auto;margin-inline:0;padding-left:0">？ 進め方</button>' : ''}${workout.fin ? `<p class="de">おつかれさまでした。${dn === l.length ? '全部終わりました。' : dn + '種目を終えました。'}</p>` : ''}<div style="margin-block:12px 16px">${
        l
          .map(([m, i], p) => {
            const head = l.some(x => sectionOf(x[0]) !== 'main') && (!p || sectionOf(l[p - 1][0]) !== sectionOf(m));
            return `${head ? `<h2 class="rlh">${SECTION_NAMES[sectionOf(m)]}</h2>` : ''}<div class="rl ${m.done ? 'd' : ''}"><b>${m.done ? '✓' : p + 1}</b><button class="go1" data-workout="go/${p}"><strong>${escapeHtml(m.name)}${groupTag(m)}</strong>${escapeHtml(m.detail)}${m.note ? `<span class="s block prewrap">${escapeHtml(m.note)}</span>` : ''}<span class="s block">${effectiveSets(m).n}${isCombo(effectiveSets(m)) ? 'セット' : '本'}${effectiveSets(m).k ? '　動く' + formatDuration(effectiveSets(m).k) : ''}${m.times?.length ? '　' + itemTimesText(m) : ''}</span></button>${effectiveSets(m).r ? restButton(workout.w + '/' + i, m) : ''}<span class="nw"><button class="txt" data-itemedit="${workout.w}/${i}">編集</button><button class="txt" data-itemremove="${workout.w}/${i}">削除</button></span></div>`;
          })
          .join('') || '<p class="de">まだメニューがありません。</p>'
      }<button data-pick="${workout.w}">＋ メニュー</button></div>
  <div class="foot">${timer ? `<div class="mini"><span id="rT"></span><span class="row" style="flex-wrap:nowrap;gap:5px"><button data-workout="sub">−30秒</button><button data-workout="add">+30秒</button><button data-workout="stop">終了</button></span></div>` : ''}${workout.fin ? '<button class="main" data-workout="log">日誌でふり返る</button>' : l.length ? `<button class="main" data-workout="start">${dn && workout.w === 's' ? '続きから' : '始める'}</button>` : ''}</div>`,
    );
    return showTimerDigits();
  }
  const m = sessionOf(workout.d).items[workout.i],
    e = effectiveSets(m),
    c = m.c || 0,
    p = l.findIndex(x => x[1] === workout.i),
    nx = l[p + 1]?.[0],
    combo = isCombo(e),
    part = combo ? m.p || 0 : 0,
    slot = restSlot(m, e),
    full = c >= e.n && !part,
    md = workout.m || (e.k ? 'work' : 'rest'),
    on = !!timer && !timer.over,
    idle = md === 'sw' ? '0.0' : formatMMSS(md === 'work' ? e.k || 30 : slotSeconds(e, slot));
  // 走った直後に見るのは「種目・本数・時間・次に押すもの」だけ。ほかは「くわしく」に入れる
  const entered = enteredTime(m),
    done = `${entered ? entered.toFixed(2) + ' を記録して' : ''}${combo ? e.parts[part] + 'm ' : '1本'}終わった`;
  setHtml(
    R,
    `<div class="row sp"><button class="txt" data-workout="list">≡ 一覧</button><span class="cnt" style="font-size:24px">${p + 1} / ${l.length}</span><button class="txt" data-workout="more" aria-expanded="${!!workout.more}">${workout.more ? '閉じる' : 'くわしく'}</button></div>
 <h1>${escapeHtml(m.name)}</h1><div class="de">${escapeHtml(m.detail)}</div>${m.note ? `<p class="s prewrap">${escapeHtml(m.note)}</p>` : ''}
 <div class="row sp" style="flex-wrap:nowrap"><span class="cnt" style="font-size:30px;white-space:nowrap">${c} / ${e.n} ${combo ? 'セット' : '本'}</span><button class="txt" data-workout="undo" ${c || part ? '' : 'disabled'}>1本もどす</button></div>${combo ? `<div class="legs up6" aria-label="1セットの中身">${e.parts.map((x, i) => `<span class="${full || i < part ? 'y' : i === part ? 'now' : ''}">${x}m</span>`).join('')}</div>` : e.n <= 20 ? `<div class="dots up6">${Array.from({ length: Math.max(e.n, Math.min(c, 20)) }, (_, k) => `<i class="${k < c ? 'y' : ''}"></i>`).join('')}</div>` : ''}
 <div class="more" ${workout.more ? '' : 'hidden'}>${viewButtons()}
 <div class="row"><button data-workout="n-">本数 −</button><button data-workout="n+">本数 ＋</button><button data-itemedit="s/${workout.i}">メニューを編集</button><button data-restedit="s/${workout.i}">レストを編集</button></div>
 <div class="seg up10">${[
   ['rest', 'レスト'],
   ['work', '動く＋レスト'],
   ['sw', '計測'],
 ]
   .map(x => `<button data-workout="m/${x[0]}" aria-pressed="${md === x[0]}">${x[1]}</button>`)
   .join('')}</div>
 ${md === 'sw' ? '' : md === 'work' ? (on ? '' : `<div class="chips up8"><span>動く</span>${templateChips('works', e.k)}</div><div class="chips"><span>レスト</span>${templateChips('rests', e.r)}</div>`) : `${combo ? '' : `<div class="chips up8">${templateChips('rests', e.r)}</div>`}${combo ? `<button class="txt" data-workout="walk" aria-pressed="${e.walk}">${e.walk ? '✓ ' : ''}歩いて戻ってからレスト</button>` : ''}`}
 ${m.memo ? `<p class="s">${escapeHtml(m.memo)}</p>` : ''}${m.times?.length ? `<div class="cnt" style="font-size:26px;line-height:1.3;margin-bottom:8px">${m.times.map((t, i) => `<button class="did" data-workout="deltime/${i}" aria-label="${t.toFixed(2)}を消す">${combo && timeParts(m) ? `<small>${e.parts[m.tp[i]]}m </small>` : ''}${t.toFixed(2)}<small>×</small></button>`).join('')}</div>` : ''}${previousSameMenu(m)}</div>
 <div class="tbox ${timer?.over ? 'over' : ''}"><div id="rT" data-idle="${idle}">${idle}</div><div class="s">${timer ? (timer.over ? (combo ? `次は${e.parts[part]}m` : '次の1本へ') : timer.ready ? 'スタートを押すと始まります' : timer.left != null ? 'ストップ中' : timer.k === 'work' ? '動く' : timer.k === 'sw' ? '計測中' : combo ? (part ? `間のレスト。次は${e.parts[part]}m` : 'セット間のレスト') : 'レスト中') : workout.walk ? '歩いて戻る。戻ったら下のボタン' : md === 'work' ? `動く${formatDuration(e.k || 30)} → レスト${formatDuration(e.r)}` : md === 'sw' ? '止めるとタイムに残せます' : combo ? (slot == null ? 'セット間のレスト' : e.walk ? '戻ってから始まる、間のレスト' : isAutoRest() ? '間のレスト。自動で始まります' : '間のレスト') : isAutoRest() ? '1本終わると自動で始まります' : '1本終わったら、スタートを押します'}</div><div id="rB"><i></i></div>
 ${md === 'sw' ? `<div class="three" style="grid-template-columns:1fr 1fr">${timer?.k === 'sw' ? `<button data-workout="swtoggle">${timer.ready ? 'スタート' : timer.left != null ? '再開' : 'ストップ'}</button><button data-workout="reset">リセット</button><button data-workout="stop">中止</button><button class="main" style="min-height:52px;margin:0" data-workout="swrec" ${timer.ready ? 'disabled' : ''}>記録する</button>` : '<button class="main" style="min-height:52px;margin:0;grid-column:1/-1" data-workout="sw">スタート</button>'}</div>` : `<div class="three"><button data-workout="sub">−${md === 'work' && !on ? 5 : 30}秒</button><button data-workout="tgl">${on ? (timer.ready ? 'スタート' : timer.left != null ? '再開' : 'ストップ') : md === 'work' ? '動くを開始' : 'レスト開始'}</button><button data-workout="add">+${md === 'work' && !on ? 5 : 30}秒</button></div>${timer ? '<button class="txt" data-workout="reset">リセット</button><button class="txt" data-workout="stop">中止</button>' : ''}`}</div>
 ${m.times?.length && !workout.more ? `<p class="s">${escapeHtml(itemTimesText(m))}</p>` : ''}
 ${timeEntryHtml(m)}
 <div class="foot">${full && !entered ? `<button class="main" data-workout="next">${nx ? '次へ：' + escapeHtml(nx.name) : '練習を終える'}</button>` : workout.walk ? `<button class="main" data-workout="returned">戻った（レスト${formatDuration(e.gaps[part - 1])}）</button>` : `<button class="main" data-workout="one">${done}</button>`}<div class="row sp"><button class="txt" data-workout="prev" ${p ? '' : 'disabled'}>‹ 前へ</button>${workout.walk ? `<button class="txt" data-workout="nowalk">休まず${e.parts[part]}mへ</button>` : full ? `<button class="txt" data-workout="one">もう1${combo ? 'セット' : '本'}</button>` : `<button class="txt" data-workout="next">${nx ? '次のメニューへ ›' : '終える ›'}</button>`}</div></div>`,
  );
  showTimerDigits();
}
function workoutAction(a) {
  const [k, v] = a.split('/'),
    m = workout.v === 'one' ? sessionOf(workout.d).items[workout.i] : null,
    e = m && effectiveSets(m),
    md = m && (workout.m || (e.k ? 'work' : 'rest'));
  if (k === 'pad') {
    workout.pad = !workout.pad;
    // 前回の数字を、そのまま残せるように入れておく
    if (workout.pad && enteredTime(m) == null) workout.adjusted = lastTimeOf(m) || null;
    drawWorkout();
    if (workout.pad) byId('rn').querySelector('.pad').scrollIntoView({ block: 'end' });
  } else if (k === 'key') typeKey(v);
  else if (k === 'adjust') {
    const base = enteredTime(m) ?? lastTimeOf(m);
    if (!base) return;
    workout.digits = '';
    workout.adjusted = Math.max(0.01, Math.round(base * 100 + +v) / 100);
    drawWorkout();
  } else if (k === 'deltime')
    deleteWithUndo(() =>
      updateWorkoutItem(workout.i, {
        times: m.times.filter((_, i) => i !== +v),
        ...(timeParts(m) && { tp: m.tp.filter((_, i) => i !== +v) }),
      }),
    );
  else if (k === 'returned') {
    workout.walk = false;
    const rest = e.gaps[(m.p || 1) - 1];
    if (rest) startTimer('rest', rest, workout.i);
    else refreshTimerUi();
  } else if (k === 'nowalk') {
    workout.walk = false;
    refreshTimerUi();
  } else if (k === 'walk') updateWorkoutItem(workout.i, { walk: !e.walk });
  else if (k === 'close') closeWorkout();
  else if (k === 'start') startWorkout();
  else if (k === 'go') startWorkout(+v);
  else if (k === 'list') {
    workout.v = 'list';
    workout.fin = false;
    refreshTimerUi();
    byId('rn').scrollTop = 0;
  } else if (k === 'log') {
    activeTabs.menu = 'log';
    currentView = 'menu';
    const d = workout.d;
    closeWorkout();
    currentDay = d;
    showView('menu', 1);
    setDiaryEdit(true);
  } else if (k === 'next') moveWorkoutItem(1);
  else if (k === 'prev') moveWorkoutItem(-1);
  else if (k === 'more') {
    workout.more = !workout.more;
    drawWorkout();
  } else if (k === 'one') {
    const t = enteredTime(m);
    clearEntry();
    workout.pad = false;
    completeSet(workout.i, t || undefined);
  }
  else if (k === 'undo') {
    workout.walk = false;
    updateWorkoutItem(
      workout.i,
      !isCombo(e)
        ? { c: Math.max(0, (m.c || 0) - 1), done: false }
        : m.p
          ? { p: m.p - 1, done: false }
          : { c: Math.max(0, (m.c || 0) - 1), p: e.gaps.length, done: false },
    );
  } else if (k === 'n+') updateWorkoutItem(workout.i, { n: Math.min(99, e.n + 1), done: false });
  else if (k === 'n-')
    updateWorkoutItem(workout.i, { n: Math.max(1, e.n - 1), done: (m.c || 0) >= Math.max(1, e.n - 1) });
  else if (k === 'm') {
    workout.m = v;
    if (timer && timer.k !== 'rest') {
      timer = null;
      clearInterval(timerInterval);
    }
    refreshTimerUi();
  } else if (k === 'stop') stopTimer();
  else if (k === 'reset') resetTimer();
  else if (k === 'swtoggle') toggleTimerPause();
  else if (k === 'sw') startTimer('sw', 0, workout.i);
  else if (k === 'swrec') {
    const t = Math.round(timerSeconds() * 100) / 100;
    timer = null;
    clearInterval(timerInterval);
    if (t >= 0.1) completeSet(workout.i, t);
    else refreshTimerUi();
  } else if (k === 'tgl') {
    if (timer && !timer.over) toggleTimerPause();
    else if (md === 'work') startTimer('work', e.k || 30, workout.i);
    else {
      const rest = slotSeconds(e, restSlot(m, e));
      workout.walk = false;
      startTimer('rest', rest || 120, workout.i);
    }
  } else if (k === 'add' || k === 'sub') {
    const q = k === 'add' ? 30 : -30;
    if (timer && !timer.over) addTimerSeconds(q);
    else if (m) {
      if (md === 'work') updateWorkoutItem(workout.i, { k: Math.max(5, (e.k || 30) + (q > 0 ? 5 : -5)) });
      else {
        timer = null;
        const slot = restSlot(m, e),
          sec = Math.max(0, slotSeconds(e, slot) + q);
        updateWorkoutItem(
          workout.i,
          slot == null ? { r: sec } : { gaps: e.gaps.map((g, i) => (i === slot ? sec : g)) },
        );
      }
    }
  }
}
byId('rn').addEventListener('click', e => {
  const b = e.target.closest('[data-workout]');
  if (!b || !workout) return;
  // 描き直すと同じ場所が別のボタンに変わるので、1回の押下が次のボタンにも届かないようにここで止める
  e.stopPropagation();
  workoutAction(b.dataset.workout);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && workout && !dialogEl.open) closeWorkout();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    if (workout) keepAwake(true);
    timerTick();
  }
});

addView('clock', {
  tabs: [
    ['timer', 'タイマー'],
    ['sw', 'ストップウォッチ'],
    ['iv', 'インターバル'],
    ['care', 'ストレッチ', drawCare],
  ],
  draw: drawClock,
});
onClick('clock', clockAction);
onClick('run', openWorkout);
onClick('timepreset', v => {
  const [kind, x] = v.split('/');
  if (x === '+') openFreeTime(kind);
  else if (x === 'e') editTemplates(kind);
  else pickTemplate(kind, +x);
});

fileReady('timer.js', '1.27');
