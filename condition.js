'use strict';
/* condition.js
 * 調子と体：調子の警告、張りのマップ、ストレッチ
 */
const OLD_SORE_NAMES = ['もも裏', 'もも前', 'ふくらはぎ', 'すね', '股関節', 'お尻', '腰', '足首'];
const BODY_PARTS = {
  sl: '左肩',
  sr: '右肩',
  hr: '右股関節',
  hl: '左股関節',
  qr: '右もも前',
  ql: '左もも前',
  tr: '右すね',
  tl: '左すね',
  ar: '右足首',
  al: '左足首',
  bk: '腰',
  gl: '左お尻',
  gr: '右お尻',
  ml: '左もも裏',
  mr: '右もも裏',
  cl: '左ふくらはぎ',
  cr: '右ふくらはぎ',
  el: '左アキレス腱',
  er: '右アキレス腱',
};
const soreTexts = s => [...s.sore, ...Object.entries(s.body).map(([k, v]) => BODY_PARTS[k] + v)];
const conditionName = c => (!c ? '' : +c >= 4 ? '良い' : +c === 3 ? '普通' : '悪い');
const conditionHtml = (d, s) =>
  `<div class="c3">${[
    ['4', '良い'],
    ['3', '普通'],
    ['2', '悪い'],
  ]
    .map(
      x =>
        `<button type="button" data-condition="${d}/${x[0]}" aria-pressed="${conditionName(s.cond) === x[1]}">${x[1]}</button>`,
    )
    .join(
      '',
    )}</div>${conditionName(s.cond) === '悪い' ? `<p class="s" style="margin:10px 0 6px">思い当たること（押すだけ）</p><div class="seg">${[...new Set([...badReasons(), ...s.why])].map(w => `<button type="button" data-why="${d}/${w}" aria-pressed="${s.why.includes(w)}">${w}</button>`).join('')}<button type="button" class="txt" data-act="reasons">言葉を編集</button></div>` : ''}`;
const badReasons = () => store.settings.main?.reasons || BAD_REASONS;
/* 調子が悪い日が続いたときの見直しメッセージ */
function conditionAlertHtml() {
  const T = todayISO(),
    from = dayAgo(14),
    D = Object.keys(store.sessions)
      .filter(d => d <= T && d >= from && store.sessions[d].cond)
      .sort()
      .reverse(),
    bad = d => conditionName(store.sessions[d].cond) === '悪い';
  let n = 0;
  while (n < D.length && bad(D[n])) n++;
  if (n < 2 || store.settings.main?.alX === T + n) return '';
  const B = D.slice(0, n).map(sessionOf),
    why = new Set(B.flatMap(s => s.why)),
    so = [...new Set(B.flatMap(s => Object.keys(s.body)))],
    mx = Math.max(0, ...B.flatMap(s => Object.values(s.body))),
    cu = listDocs('cues').filter(c => c.state !== 'done'),
    W = dayAgo(6),
    // 日誌・部活・筋トレを合わせて、練習した日を数える
    wk = [
      ...new Set([...Object.keys(store.sessions), ...Object.keys(store.club), ...liftDays(), ...jogDays()]),
    ].filter(
      d =>
        d >= W &&
        d <= T &&
        (sessionOf(d).items.length ||
          (store.club[d] && !store.club[d].off) ||
          liftDays().includes(d) ||
          jogDays().includes(d)),
    ),
    hard = wk.filter(
      d =>
        ['きつい', '限界'].includes(sessionOf(d).rpe) ||
        store.club[d]?.hard >= 7 ||
        jogList().some(r => r.date === d && r.hard >= 7),
    ).length,
    sl = a => a.map(s => s.sleep).filter(x => x > 0),
    sb = sl(B),
    sg = sl(
      Object.keys(store.sessions)
        .filter(d => conditionName(store.sessions[d].cond) === '良い')
        .map(sessionOf),
    ),
    hi = n >= 3;
  const body = so.length
    ? `「${so
        .slice(0, 3)
        .map(k => BODY_PARTS[k])
        .join(
          '」「',
        )}」に張りの記録があります。今日は全力走を避け、軽いジョグとストレッチで動きを確かめましょう。`
    : 'まず力みを抜くこと。流しを7割くらいで走り、姿勢と接地だけを確かめましょう。';
  const cue =
    cu.length > 2
      ? `意識が${cu.length}個あります。調子が戻るまで1つに絞りましょう。`
      : cu.length
        ? `「${cu[0].text}」だけに集中しましょう。できたかどうかより、感覚の違いに気づければ十分です。`
        : '「肩の力を抜く」のような、簡単な意識を1つだけ決めましょう。';
  const hb =
    [
      why.has('寝不足') && '寝る時間を今日だけでも早めてみましょう。',
      why.has('食事が少なめ') && '練習の前後に食べる時間を先に決めておきましょう。',
      why.has('疲れ・忙しい') && '予定が詰まっている日は、休むのも練習のうちです。',
      why.has('気持ちが乗らない') && '短く終わる練習にして、できたことを1つ書き残しましょう。',
      sb.length &&
        sg.length &&
        average(sb) < average(sg) - 0.4 &&
        `調子が良い日の睡眠は平均${average(sg).toFixed(1)}時間、最近は${average(sb).toFixed(1)}時間です。`,
    ]
      .filter(Boolean)
      .join('') || '睡眠、食事、水分、休む日を、調子が良かった日と比べてみましょう。';
  const mn = wk.length
    ? `この7日で練習が${wk.length}回${hard ? `、そのうち${hard}回が「きつい」以上` : ''}です。${hard >= 2 || wk.length >= 5 ? '休む日を1日入れるか、本数を減らしましょう。' : 'きつい日が続いていないか、メニューの順番を見直しましょう。'}`
    : '再開は、普段の半分くらいの量から始めましょう。';
  const td = sessionOf(T).items.some(m => !m.done);
  return `<div class="al ${hi ? 'hi' : ''}" role="status"><h2>${hi ? '警告' : '注意'}：調子が悪い日が${n}回続いています</h2><dl class="m0"><dt>体の使い方</dt><dd>${escapeHtml(body)}</dd><dt>意識</dt><dd>${escapeHtml(cue)}</dd><dt>行動習慣</dt><dd>${escapeHtml(hb)}</dd><dt>練習メニュー</dt><dd>${escapeHtml(mn)}</dd></dl>${n >= 5 || mx >= 4 ? '<p style="margin:10px 0 0;font-weight:700">長く続くときや痛みがあるときは、無理をせず指導者や医療機関に相談してください。</p>' : ''}<div class="row up14">${td ? '<button data-act="light">今日のメニューを軽くする</button>' : ''}<button data-open="menu/table">メニュー表を見直す</button><button data-open="menu/cue">意識を見直す</button><button data-alertclose="${T + n}">今日は閉じる</button></div></div>`;
}
const careParts = () => store.settings.main?.care || DEFAULT_CARE_PARTS;
/* 体のマップ */
let selectedPart = null;
function drawBody() {
  const b = sessionOf(currentDay).body,
    E = (k, x, y, rx, ry) =>
      `<ellipse data-part="${k}" role="button" tabindex="0" aria-label="${BODY_PARTS[k]} ${b[k] || 0}" aria-pressed="${selectedPart === k}" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="color-mix(in srgb,var(--act) ${(b[k] || 0) * 20}%,var(--bg))"/>${b[k] ? `<text x="${x}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="700" fill="${b[k] > 2 ? 'var(--onact)' : 'var(--ink)'}" pointer-events="none">${b[k]}</text>` : ''}`;
  const sil = x =>
    `<g transform="translate(${x} 0)" fill="var(--soft)" stroke="var(--line)" stroke-width="2"><circle cx="0" cy="30" r="17"/><path d="M-14 50Q-38 52-42 72L-58 152Q-60 164-50 162L-32 100L-32 160L-38 250L-34 345Q-34 352-24 352L-10 352Q-6 352-7 344L-3 190L3 190L7 344Q6 352 10 352L24 352Q34 352 34 345L38 250L32 160L32 100L50 162Q60 164 58 152L42 72Q38 52 14 50Z"/></g>`;
  setHtml(
    byId('bwrap'),
    `<svg id="bmap" viewBox="0 0 360 384" role="group" aria-label="体のマップ">${sil(90)}${sil(270)}
 <g font-size="14" fill="var(--sub)" text-anchor="middle"><text x="90" y="374">前</text><text x="270" y="374">後ろ</text><text x="24" y="200">右</text><text x="156" y="200">左</text><text x="204" y="200">左</text><text x="336" y="200">右</text></g>
 ${E('sr', 56, 72, 15, 14)}${E('sl', 124, 72, 15, 14)}${E('hr', 73, 168, 15, 14)}${E('hl', 107, 168, 15, 14)}${E('qr', 70, 218, 15, 31)}${E('ql', 110, 218, 15, 31)}${E('tr', 69, 292, 13, 30)}${E('tl', 111, 292, 13, 30)}${E('ar', 69, 341, 14, 12)}${E('al', 111, 341, 14, 12)}
 ${E('bk', 270, 132, 26, 17)}${E('gl', 253, 171, 16, 17)}${E('gr', 287, 171, 16, 17)}${E('ml', 250, 222, 15, 31)}${E('mr', 290, 222, 15, 31)}${E('cl', 249, 286, 14, 27)}${E('cr', 291, 286, 14, 27)}${E('el', 250, 333, 12, 15)}${E('er', 290, 333, 12, 15)}</svg>`,
  );
  setHtml(
    byId('blv'),
    selectedPart
      ? `<b>${BODY_PARTS[selectedPart]}</b><div class="seg up6">${[0, 1, 2, 3, 4, 5].map(n => `<button data-sorelevel="${n}" aria-pressed="${(b[selectedPart] || 0) === n}">${n || 'なし'}</button>`).join('')}</div>`
      : `<p class="s">${soreTexts(sessionOf(currentDay)).join('、') || 'この日の記録はまだありません。'}</p>`,
  );
}
byId('bwrap').onclick = e => {
  const p = e.target.dataset.part;
  if (p) {
    selectedPart = selectedPart === p ? null : p;
    drawBody();
  }
};
byId('bwrap').onkeydown = e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.part) {
    e.preventDefault();
    selectedPart = e.target.dataset.part;
    drawBody();
  }
};
let careOff = new Set(),
  careQueue = [],
  careIndex = 0,
  careEndAt = 0,
  careInterval = 0,
  carePreparing = false,
  careLastCue = 0,
  careLeft = null; // ストップ中の残り（ミリ秒）
const speakText = t => {
  if (soundMode() !== 'on') return;
  try {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'ja-JP';
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch (err) {
    logError('voice', err);
  }
};
const unlockAudio = () => {
  try {
    audioContext ??= new AudioContext();
    audioContext.resume();
  } catch (err) {
    logError('voice', err);
  }
};
const drawCare = () =>
  setHtml(
    byId('careL'),
    careParts()
      .map(
        x =>
          `<button data-care="${escapeHtml(x)}" aria-pressed="${!careOff.has(x)}">${escapeHtml(x)}</button>`,
      )
      .join(''),
  );
function cStep() {
  if (careIndex >= careQueue.length) {
    cStop();
    speakText('終わりです。お疲れさまでした');
    showToast('ストレッチが終わりました');
    return;
  }
  carePreparing = true;
  careEndAt = Date.now() + 5e3;
  byId('careT').textContent = careQueue[careIndex];
  byId('careX').textContent = `準備　${careIndex + 1} / ${careQueue.length}`;
  speakText('次は、' + careQueue[careIndex]);
}
function cTick() {
  if (careLeft != null) return;
  const r = Math.ceil((careEndAt - Date.now()) / 1000);
  if (r <= 0) {
    if (carePreparing) {
      carePreparing = false;
      careEndAt = Date.now() + byId('careS').value * 1e3;
      byId('careX').textContent = `伸ばす　${careIndex + 1} / ${careQueue.length}`;
      speakText('はじめ');
    } else {
      careIndex++;
      beep(1);
      cStep();
    }
    return;
  }
  byId('careN').textContent = r;
  if (!carePreparing && r === 5 && careLastCue !== careIndex + 1) {
    careLastCue = careIndex + 1;
    speakText('あと5秒');
  }
}
function cStop() {
  clearInterval(careInterval);
  byId('careR').hidden = true;
  byId('care').hidden = false;
}
/* ready：最初の部位にして止めておく */
function startCare(ready) {
  careQueue = careParts()
    .filter(x => !careOff.has(x))
    .flatMap(x => ['左の' + x, '右の' + x]);
  if (!careQueue.length) return showToast('部位を1つ以上選んでください');
  unlockAudio();
  careIndex = 0;
  careLastCue = 0;
  careLeft = null;
  byId('care').hidden = true;
  byId('careR').hidden = false;
  clearInterval(careInterval);
  if (ready) {
    carePreparing = true;
    careLeft = 5e3;
    byId('careT').textContent = careQueue[0];
    byId('careX').textContent = `準備　1 / ${careQueue.length}`;
    byId('careN').textContent = 5;
    window.speechSynthesis?.cancel();
  } else cStep();
  careInterval = setInterval(cTick, 200);
  cTick();
  labelCare(ready);
}
const labelCare = ready =>
  (byId('carePs').textContent = careLeft == null ? 'ストップ' : ready ? 'スタート' : '再開');
byId('careGo').onclick = () => startCare(false);
byId('careRs').onclick = () => startCare(true);
byId('carePs').onclick = () => {
  if (careLeft == null) careLeft = Math.max(0, careEndAt - Date.now());
  else {
    careEndAt = Date.now() + careLeft;
    careLeft = null;
  }
  labelCare();
};
byId('careSk').onclick = () => {
  careLeft = null;
  labelCare();
  careIndex++;
  cStep();
};
byId('careEnd').onclick = () => {
  cStop();
  try {
    speechSynthesis.cancel();
  } catch (err) {
    logError('cStop', err);
  }
};
function drawInsights() {
  const l = Object.keys(store.sessions)
      .filter(d => d <= todayISO())
      .sort()
      .slice(-5)
      .map(sessionOf),
    o = [];
  Object.entries(BODY_PARTS).forEach(([k, x]) => {
    const n = l.filter(s => s.body[k]).length;
    if (n >= 3)
      o.push(
        `注意：直近${l.length}回の記録のうち${n}回で「${x}」に張りがあります。全力走を減らすか休む日を入れてください。`,
      );
  });
  Object.entries(sessionOf(currentDay).body).forEach(([k, v]) => {
    if (v >= 4)
      o.push(
        `「${BODY_PARTS[k]}」が強さ${v}です。この日の全力走は避け、続くようなら医療機関やトレーナーに相談してください。`,
      );
  });
  const r = currentRecords(),
    g = [[], []];
  r.forEach(x => {
    const c = +sessionOf(x.date).cond;
    if (c) g[c >= 4 ? 0 : 1].push(x.time);
  });
  if (g[0].length > 1 && g[1].length > 1)
    o.push(
      `調子が良い日の${escapeHtml(eventName(currentEvent))}は平均${average(g[0]).toFixed(2)}秒（${g[0].length}回）、それ以外の日は${average(g[1]).toFixed(2)}秒（${g[1].length}回）です。`,
    );
  setHtml(byId('insight'), o.map(t => `<p class="warn">${t}</p>`).join(''));
}
ACTIONS.light = () =>
  deleteWithUndo(
    () =>
      updateSession(todayISO(), {
        items: sessionOf(todayISO()).items.map(m => {
          if (m.done) return m;
          const e = effectiveSets(m);
          return { ...m, n: Math.max(1, Math.ceil(e.n * 0.6)), r: e.r + 60 };
        }),
      }),
    '本数を減らし、レストを1分延ばしました',
  );
function drawConditionAlert() {
  const html = conditionAlertHtml();
  document.querySelectorAll('[data-alertbox]').forEach(e => setHtml(e, html));
}
onClick('condition', v => {
  const [d, c] = v.split('/');
  updateSession(d, { cond: sessionOf(d).cond === c ? '' : c });
});
onClick('why', v => {
  const [d, w] = v.split('/'),
    why = sessionOf(d).why;
  updateSession(d, { why: why.includes(w) ? why.filter(x => x !== w) : [...why, w] });
});
onClick('alertclose', v => saveSettings({ alX: v }));
onClick('sorelevel', n => {
  const body = { ...sessionOf(currentDay).body };
  if (+n) body[selectedPart] = +n;
  else delete body[selectedPart];
  updateSession(currentDay, { body });
});
onClick('care', name => {
  careOff.has(name) ? careOff.delete(name) : careOff.add(name);
  drawCare();
});

fileReady('condition.js', '2026-12-22j');
