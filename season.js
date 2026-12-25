'use strict';
/* season.js
 * 今季ベスト（SB）：大会の記録を年ごとに分けて、その年の一番と、年ごとの変化を見る
 * 追い風参考（+2.0より強い風）は、自己ベストと同じく数えない
 */
/* 年の区切り：1月から（公式のSBと同じ）か、4月から（学年と同じ） */
const seasonStart = () => (store.settings.main?.seasonFrom === 4 ? 4 : 1);
const seasonOf = d => +d.slice(0, 4) - (+d.slice(5, 7) < seasonStart() ? 1 : 0);
const seasonLabel = y => y + (seasonStart() === 4 ? '年度' : '年');
const thisSeason = () => seasonOf(todayISO());
/* { 年: その年の一番の記録 } */
function seasonBests(l) {
  const out = {};
  for (const r of l) {
    if (!isLegalWind(r)) continue;
    const y = seasonOf(r.date);
    if (!out[y] || isBetter(r, out[y])) out[y] = r;
  }
  return out;
}
/* 'all' 全部、'years' 年ごとのベスト、'2026' その年だけ */
let seasonView = 'all';
const seasonRecords = l => (/^\d+$/.test(seasonView) ? l.filter(r => seasonOf(r.date) === +seasonView) : l);
/* 「自己ベストまで +0.12」 */
function gapText(r, best) {
  if (r.id === best.id || r.time === best.time) return '自己ベストと同じ';
  return `自己ベストと ${Math.abs(r.time - best.time).toFixed(2)}${eventUnit(r.dist)}差`;
}
function seasonHeadHtml(l, best) {
  const now = thisSeason(),
    sb = seasonBests(l)[now],
    last = seasonBests(l)[now - 1];
  const before = seasonStart() === 4 ? '昨年度' : '去年';
  const change = (a, b) => (a.time === b.time ? before + 'と同じ' : `${before}より ${Math.abs(a.time - b.time).toFixed(2)}${eventUnit(a.dist)}${isRunEvent(a.dist) ? (a.time < b.time ? ' 速い' : ' 遅い') : isBetter(a, b) ? ' 上' : ' 下'}`);
  return `<div class="sbrow"><span class="s">今季ベスト（${seasonLabel(now)}）</span>${
    sb
      ? `<b class="sbt">${sb.time.toFixed(2)}</b><span class="s">${gapText(sb, best)}${last ? '　' + change(sb, last) : ''}</span>`
      : '<span>今季の大会の記録は、まだありません。</span>'
  }</div>`;
}
function drawSeasons(all) {
  const box = byId('season'),
    race = shownKind() === 'race' && all.length > 0,
    bests = race ? seasonBests(all) : {},
    // 追い風参考しかない年も、その年の記録は見られるようにする
    years = race ? [...new Set(all.map(r => seasonOf(r.date)))].sort((a, b) => b - a) : [];
  if (/^\d+$/.test(seasonView) && !years.includes(+seasonView)) seasonView = 'all';
  if (!race) seasonView = 'all';
  box.hidden = !race;
  byId('sbyears').hidden = !race || seasonView !== 'years';
  setHtml(
    box,
    race
      ? [['all', '全部'], ['years', '年ごとのベスト'], ...years.map(y => [String(y), seasonLabel(y)])]
          .map(([k, t]) => `<button data-seasonview="${k}" aria-pressed="${seasonView === k}">${t}</button>`)
          .join('')
      : '',
  );
  if (!race || seasonView !== 'years') return;
  const best = bestRecord(all),
    up = Object.keys(bests).map(Number).sort((a, b) => a - b),
    points = up.map(y => ({ id: String(y), date: bests[y].date, value: bests[y].time, label: bests[y].time.toFixed(2), under: String(y) }));
  setHtml(
    byId('sbL'),
    `${[...up]
      .reverse()
      .map(y => {
        const r = bests[y],
          i = up.indexOf(y),
          before = i && bests[up[i - 1]],
          n = new Set(all.filter(x => seasonOf(x.date) === y).map(x => x.date + x.meet)).size;
        return `<button class="item sbitem" data-seasonview="${y}"><span><b>${seasonLabel(y)}</b>${r.id === best?.id ? '　<b class="best">自己ベスト</b>' : ''}<span class="s block">${formatDate(r.date)}　${escapeHtml(r.meet || '')}</span><span class="s block">${n}大会${before ? `　${seasonLabel(up[i - 1])}と比べて ${r.time > before.time ? '+' : r.time < before.time ? '−' : '±'}${Math.abs(r.time - before.time).toFixed(2)}` : ''}</span></span><span class="t">${r.time.toFixed(2)}</span></button>`;
      })
      .join('') || '<p class="empty">ベストに数える記録がまだありません。追い風参考（+2.0mより強い風）は数えません。</p>'}<div class="row up14"><span class="s">年の区切り</span><div class="seg"><button data-seasonfrom="1" aria-pressed="${seasonStart() === 1}">1月から</button><button data-seasonfrom="4" aria-pressed="${seasonStart() === 4}">4月から</button></div></div>`,
  );
  byId('sbW').hidden = byId('sbH').hidden = !points.length;
  if (points.length)
    drawTrend(byId('sbW'), byId('sbS'), {
      points,
      best: points.findIndex(p => bests[p.id].id === best?.id),
      attribute: 'seasonview',
      lowerIsBetter: !isHigherBetter(currentEvent),
      key: currentEvent + seasonStart() + points.length,
    });
}
onClick('seasonview', v => {
  seasonView = v;
  selectedRecordId = null;
  render();
});
onClick('seasonfrom', v => saveSettings({ seasonFrom: +v }));

fileReady('season.js', '1.34');
