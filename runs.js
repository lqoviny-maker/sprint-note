'use strict';
/* runs.js
 * 練習タイム：1日に走った何本ものタイムを入れて、一番良かった1本と、ほかのタイムを並べて見せる
 * 1本ずつ別の記録として残すので、あとから1本だけ直したり消したりできる
 */
const practiceRuns = (d, event) =>
  listDocs('records')
    .filter(r => r.date === d && r.dist === event && recordKind(r) === 'practice')
    .sort((a, b) => (a.at || 0) - (b.at || 0));
const timeOf = r => r.time.toFixed(2);
/* その日の1本ずつ。押すと直せる。一番良い1本に印を付ける */
function runChipsHtml(l) {
  const best = bestRecord(l) || l[0];
  return `<div class="runl">${l
    .map(
      (r, i) =>
        `<button type="button" class="${r === best && l.length > 1 ? 'top' : ''}" data-edit="records/${r.id}" aria-label="${i + 1}本目 ${timeOf(r)}${r === best && l.length > 1 ? ' この日のベスト' : ''}。押すと直せます"><small>${i + 1}本目</small><b>${timeOf(r)}</b>${r === best && l.length > 1 ? '<i>ベスト</i>' : ''}</button>`,
    )
    .join('')}</div>`;
}
/* 書きかけの数字。画面を描き直しても消さない。h は今日の画面、r は記録の画面 */
const runDraft = { h: [], r: [] };
const runRows = { h: 3, r: 3 };
const runInputId = (p, i) => (p === 'h' ? 'hq' : 'rqt') + (i ? i + 1 : '');
function runFormHtml(p) {
  const today = practiceRuns(todayISO(), currentEvent),
    n = today.length;
  return `<div class="runs">${Array.from({ length: runRows[p] }, (_, i) => `<label>${n + i + 1}本目<input id="${runInputId(p, i)}" data-run="${p}/${i}" inputmode="decimal" placeholder="${i ? '' : escapeHtml(eventHint(currentEvent))}" autocomplete="off" value="${escapeHtml(runDraft[p][i] || '')}"></label>`).join('')}</div><div class="row runb"><button type="button" data-runadd="${p}">＋ 本数</button><button class="go grow">記録</button></div>${
    n ? `<p class="s up14">今日の${escapeHtml(eventName(currentEvent))}　${n}本</p>${runChipsHtml(today)}` : ''
  }`;
}
document.addEventListener('input', e => {
  const [p, i] = (e.target.dataset?.run || '').split('/');
  if (i) runDraft[p][i] = e.target.value;
});
onClick('runadd', p => {
  if (runRows[p] >= 12) return showToast('一度に入れられるのは12本までです。先に「記録」を押してください');
  runRows[p]++;
  render();
  byId(runInputId(p, runRows[p] - 1))?.focus();
});
async function submitRuns(p) {
  const typed = [...document.querySelectorAll(`[data-run^="${p}/"]`)].filter(x => x.value.trim()),
    wrong = typed.find(x => !/\d/.test(x.value.normalize('NFKC')));
  if (wrong) {
    wrong.focus();
    return showToast('タイムは数字で入れてください');
  }
  const text = typed.map(x => plainValue(currentEvent, x.value)).join(' ');
  document.activeElement?.blur();
  if (!(await addQuickRecords(text))) return;
  runDraft[p] = [];
  runRows[p] = 3;
  document.querySelectorAll(`[data-run^="${p}/"]`).forEach(x => (x.value = ''));
  render();
}
onSubmit('hqf', () => submitRuns('h'));
onSubmit('rqf', () => submitRuns('r'));
/* 記録の一覧の1日分 */
function runDayHtml(l, best) {
  const top = bestRecord(l) || l[0],
    places = [...new Set(l.map(r => r.place).filter(Boolean))],
    notes = l
      .map((r, i) => [i, [r.memo, windText(r), recordDetails({ ...r, place: '' })].filter(Boolean).join('　')])
      .filter(x => x[1]);
  return `<div class="item rday"><div class="row"><span class="t">${timeOf(top)}</span><span class="s">${formatDate(l[0].date)}　${l.length}本${places.length ? '　' + escapeHtml(places.join('、')) : ''}${l.some(r => r.id === best?.id) ? '　<b class="best">自己ベスト</b>' : ''}</span></div>${runChipsHtml(l)}${notes.map(([i, t]) => `<p class="s m0">${i + 1}本目：${escapeHtml(t)}</p>`).join('')}</div>`;
}
const byDay = l => {
  const days = new Map();
  l.forEach(r => (days.has(r.date) ? days.get(r.date).push(r) : days.set(r.date, [r])));
  return [...days.values()];
};
/* 日記と日誌で使う1行：良い順ではなく、走った順に並べて、一番良い1本を太くする */
const runsLineHtml = l => {
  const best = bestRecord(l) || l[0];
  return l.map(r => (r === best ? `<b class="runtop">${timeOf(r)}</b>` : `<span>${timeOf(r)}</span>`)).join('<i>/</i>');
};
onClick('runday', event => {
  setCurrentEvent(event);
  recordMenu = '';
  activeTabs.rec = 'me';
  showView('rec');
});

fileReady('runs.js', '1.30');
