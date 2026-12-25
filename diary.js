'use strict';
/* diary.js
 * 日誌：読む画面と、書く画面を分ける
 * 書いた日は読む画面で開き、「編集する」で書く画面に変わる。「保存」を押すと読む画面に戻る。
 * 途中で閉じても消えないように、書く画面の中身はその場で残している。「変更をやめる」を押すと、開いたときの中身に戻す
 */
/* 今の書く画面。before は開いたときの中身（なければ null） */
let diaryState = null;
/* 練習の感想や結果を書いた日か。調子と「終わった」印は練習前や練習中に付くので、それだけでは書いたことにしない */
const isDiaryWritten = d => {
  const s = sessionOf(d);
  return !!(s.memo || s.hard || s.sleep || s.tags.length || soreTexts(s).length || s.items.some(m => m.times?.length || m.memo));
};
function diaryMode() {
  if (diaryState?.day !== currentDay)
    diaryState = {
      day: currentDay,
      edit: currentDay === todayISO() && !isDiaryWritten(currentDay),
      before: store.sessions[currentDay] ? structuredClone(store.sessions[currentDay]) : null,
    };
  return diaryState;
}
function setDiaryEdit(edit) {
  diaryState = null;
  diaryMode().edit = edit;
  render();
  scrollTo(0, 0);
}
ACTIONS.diaryedit = () => setDiaryEdit(true);
/* どの画面からでも、今日の日誌を書く画面で開く */
ACTIONS.writediary = () => {
  currentDay = todayISO();
  activeTabs.menu = 'log';
  showView('menu', 1);
  setDiaryEdit(true);
};
ACTIONS.diarysave = async () => {
  clearTimeout(memoTimer);
  const memo = byId('s-memo').value,
    sleep = byId('s-sleep');
  sleep.blur();
  // 「記録」を押し忘れたタイムも入れる
  const typed = [...byId('sess').querySelectorAll('[data-timeform]')].filter(f => f.querySelector('input').value.trim()).map(f => f.dataset.timeform);
  for (const i of typed) byId('sess').querySelector(`[data-timeform="${i}"]`)?.requestSubmit();
  document.activeElement?.blur();
  const left = [...byId('sess').querySelectorAll('[data-timeform] input')].find(x => x.value.trim());
  if (left) return left.focus();
  if ((sessionOf(currentDay).memo || '') !== memo && !(await updateSession(currentDay, { memo }))) return;
  setDiaryEdit(false);
  showToast('保存しました');
};
ACTIONS.diarycancel = () => {
  const { day, before } = diaryMode();
  clearTimeout(memoTimer);
  // 入力中のメモが、閉じるときに保存されないようにする
  byId('s-memo').value = before?.memo || '';
  document.activeElement?.blur();
  const same = JSON.stringify(store.sessions[day] ?? null) === JSON.stringify(before);
  if (!same) deleteWithUndo(() => (before ? saveDoc('sessions', day, before) : deleteDoc('sessions', day)), '変更をやめて、元に戻しました');
  setDiaryEdit(false);
};
/* 書いている途中でアプリを閉じても残るように、少し手が止まったら保存する */
let memoTimer;
byId('s-memo').addEventListener('input', e => {
  const d = currentDay,
    memo = e.target.value;
  clearTimeout(memoTimer);
  memoTimer = setTimeout(() => (sessionOf(d).memo || '') !== memo && updateSession(d, { memo }), 900);
});

/* 押した瞬間に入力欄が閉じて画面がずれると、ボタンを押しそこねる。押し終わるまで入力欄をそのままにする */
document.querySelector('.savebar').addEventListener('mousedown', e => e.preventDefault());

/* ---- 読む画面 ---- */
const diaryPart = (title, html) => (html ? `<section class="dvp"><h3>${title}</h3>${html}</section>` : '');
function diaryItemHtml(m) {
  const times = m.times?.length
    ? timeGroups(m)
        .map(([label, t]) => `<div class="dvt">${label ? `<small>${label}</small> ` : ''}${formatTimes(t)}</div>${t.length > 1 ? `<p class="s m0">最速 ${Math.min(...t).toFixed(2)}　平均 ${average(t).toFixed(2)}</p>` : ''}`)
        .join('')
    : '';
  return `<div class="dvi ${m.done || times ? 'y' : ''}"><i aria-hidden="true">${m.done || times ? '✓' : ''}</i><div><b>${escapeHtml(m.name)}</b>${groupTag(m)}${m.detail ? `<span class="block">${escapeHtml(m.detail)}</span>` : ''}${times}${m.memo ? `<p class="m0 prewrap">${escapeHtml(m.memo)}</p>` : ''}</div></div>`;
}
function diaryViewHtml(d) {
  const s = sessionOf(d),
    items = s.items.filter(m => !m.hide),
    club = store.club[d] && !clubOf(d).off ? clubOf(d) : null,
    records = listDocs('records').filter(r => r.date === d),
    measures = listDocs('measures').filter(m => m.date === d),
    stills = listDocs('stills').filter(x => x.date === d),
    notes = listDocs('notes').filter(n => n.date === d),
    runs = isFeatureOn('jog') ? jogList().filter(r => r.date === d) : [],
    lift = isFeatureOn('lift') && store.lifts[d] ? liftSummaryHtml(d) : '',
    facts = [
      s.cond && ['調子', conditionName(s.cond)],
      s.hard && ['キツさ', s.hard + ' / 10'],
      s.sleep && ['睡眠', s.sleep + '時間'],
    ].filter(Boolean),
    body = [
      diaryPart(
        '練習',
        bySection(items.map(m => [m]))
          .map(([, t, l]) => `${onlyMain(items) ? '' : `<h4>${t}</h4>`}${l.map(([m]) => diaryItemHtml(m)).join('')}`)
          .join(''),
      ),
      // 種目に入れていないチーム練習の文章
      diaryPart('チーム練習', club && !items.some(m => m.src === 'club' || m.from === 'club') && clubText(club) ? `<div class="prewrap">${clubText(club)}</div>` : ''),
      diaryPart(
        '記録',
        [...new Set(records.filter(r => recordKind(r) === 'practice').map(r => r.dist))]
          .map(e => `<p class="dvr"><span>${escapeHtml(eventName(e))}　練習</span><span class="runline">${runsLineHtml(practiceRuns(d, e))}</span></p>`)
          .join('') +
        records
          .filter(r => recordKind(r) === 'race')
          .map(r => `<p class="dvr"><span>${escapeHtml(eventName(r.dist))}${r.meet ? `　${escapeHtml(r.meet)}` : ''}${raceText(r) ? `　${escapeHtml(raceText(r))}` : ''}</span><b>${r.time.toFixed(2)}</b>${r.wind != null ? `<span class="s">${windText(r)}</span>` : ''}</p>`)
          .join(''),
      ),
      diaryPart('ランニング', runs.map(jogSummaryHtml).join('')),
      diaryPart('筋トレ', lift),
      diaryPart('メモ', [s.memo, ...notes.map(n => [n.title, n.text].filter(Boolean).join('\n'))].filter(Boolean).map(t => `<p class="dvm prewrap">${escapeHtml(t)}</p>`).join('')),
      diaryPart(
        '体と気分',
        (facts.length ? `<div class="dvf">${facts.map(([k, v]) => `<span><small>${k}</small><b>${escapeHtml(v)}</b></span>`).join('')}</div>` : '') +
          ([...s.why, ...s.tags].length ? `<p class="dvg">${[...s.why, ...s.tags].map(t => `<span class="tag">${escapeHtml(t)}</span>`).join(' ')}</p>` : '') +
          (soreTexts(s).length ? `<p class="m0"><span class="s">張り・痛み　</span>${escapeHtml(soreTexts(s).join('、'))}</p>` : ''),
      ),
      diaryPart(
        '動画',
        measures.map(m => `<p class="m0">${escapeHtml(measureText(m) || '')}${m.memo ? `<span class="block prewrap">${escapeHtml(m.memo)}</span>` : ''}</p>`).join('') +
          (stills.length
            ? `<div class="sts up8">${stills.map(x => `<button data-still="${x.id}"><img src="${safeImageUrl(x.img)}" alt=""><span>${escapeHtml(x.memo || x.phase || '走りの場面')}</span></button>`).join('')}</div>`
            : ''),
      ),
    ].join('');
  const head = `<div class="row sp dvh"><h2 class="m0">${d === todayISO() ? '今日' : shortDate(d)}の日誌</h2><button data-act="diaryedit">${body && isDiaryWritten(d) ? '編集する' : '日誌を書く'}</button></div>`;
  return head + (body || `<p class="empty">この日は、まだ何も書いていません。</p>`) + (items.length ? `<button class="w100 up18" data-menushare="d/${d}">メニューをコピー・写真で保存</button>` : '');
}
function drawDiaryPage() {
  if (activeTabs.menu !== 'log') return;
  const { edit } = diaryMode();
  byId('logedit').hidden = !edit;
  byId('logview').hidden = edit;
  byId('daykind').hidden = !edit;
  setHtml(byId('logview'), edit ? '' : diaryViewHtml(currentDay));
}

fileReady('diary.js', '1.30');
