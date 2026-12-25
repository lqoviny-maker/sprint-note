'use strict';
/* sheet.js
 * 一覧・印刷：週ごとの一覧（menulist.js）と、紙面（画面用、写真、PDF）
 */
/* ---- 一覧・印刷：同じ中身を画面用とA4用に描く ---- */
let sheetKind = 'all';
let sheetPeriod = '90';
const SHEET_KINDS = [
  ['all', '全部'],
  ['rec', '記録'],
  ['menu', 'メニュー一覧表'],
  ['log', '練習日誌'],
  ['club', 'チーム練習'],
  ['lift', '筋トレ'],
  ['jog', 'ランニング'],
];
const SHEET_PERIODS = [
  ['7', '1週間'],
  ['30', '1か月'],
  ['90', '3か月'],
  ['365', '1年'],
  ['0', '全期間'],
];
function sheetBlocks() {
  const T = todayISO(),
    fr = sheetPeriod === '0' ? '0000' : dayAgo(sheetPeriod - 1),
    ok = d => d >= fr && d <= T,
    B = [],
    has = k => isFeatureOn(k) && (sheetKind === 'all' || sheetKind === k),
    md = d => {
      const x = parseDate(d);
      return `${x.getMonth() + 1}/${x.getDate()}（${WEEKDAYS[x.getDay()]}）`;
    };
  const allRecords = has('rec') ? listDocs('records') : [];
  if (has('rec'))
    for (const [d, kind] of [...new Set([...eventList(), ...allRecords.map(r => r.dist)])].flatMap(d => [
      [d, 'race'],
      [d, 'practice'],
    ])) {
      const A = allRecords
          .filter(r => r.dist === d && recordKind(r) === kind)
          .sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at),
        l = A.filter(r => ok(r.date));
      if (!l.length) continue;
      const b = bestRecord(A),
        sb = kind === 'race' && seasonBests(A)[thisSeason()],
        p = bestRecord(l),
        D = bestByDay(l).slice(-16),
        V = D.map(r => r.time),
        lo = Math.min(...V),
        hi = Math.max(...V),
        u = eventUnit(d),
        g = store.settings.main?.goals?.[d];
      B.push(
        { t: 'h', x: `${eventName(d)}　${KIND_NAMES[kind]}` },
        {
          t: 'k',
          v: [
            ['自己ベスト', b ? b.time.toFixed(2) + u : '--'],
            ...(sb ? [['今季ベスト', sb.time.toFixed(2) + u]] : []),
            ['この期間の一番', p ? p.time.toFixed(2) + u : '--'],
            ['記録した数', l.length + '回'],
            ...(g ? [['目標', g.toFixed(2) + u]] : []),
          ],
        },
        {
          t: 'b',
          v: D.map(r => ({
            y: hi > lo ? (isHigherBetter(d) ? r.time - lo : hi - r.time) / (hi - lo) : 0.6,
            l: r.time.toFixed(2),
            d: parseDate(r.date).getMonth() + 1 + '/' + parseDate(r.date).getDate(),
            p: r.id === b?.id,
          })),
        },
        {
          t: 't',
          c: ['日付', '記録', 'メモ'],
          w: [2.6, 1.7, 4.6],
          r: [...l]
            .reverse()
            .slice(0, 60)
            .map(r => [
              md(r.date),
              r.time.toFixed(2) + (r.id === b?.id ? ' ★' : ''),
              [
                isRunEvent(d) && r.how,
                r.wind != null && '風' + (r.wind > 0 ? '+' : '') + r.wind,
                r.meet,
                raceText(r),
                r.memo,
                recordDetails(r),
              ]
                .filter(Boolean)
                .join('　'),
            ]),
        },
      );
    }
  if (has('menu')) {
    const L = sortedSets().filter(x => x.items.length);
    if (L.length || sheetKind === 'menu') B.push({ t: 'h', x: 'メニュー一覧表' });
    L.forEach(x =>
      B.push(
        { t: 's', x: (x.wd !== '' ? WEEKDAYS[x.wd] + '曜　' : '') + x.name },
        {
          t: 't',
          c: ['種目', '内容', '本数', 'レスト'],
          w: [3.4, 4, 1.1, 1.5],
          r: x.items.map(m => {
            const e = effectiveSets(m),
              q = parseMenuDetail(m.detail);
            return [
              m.name,
              m.detail,
              (m.n ?? q.n) ? String(e.n) : '',
              isCombo(e) || (m.r ?? q.r) ? restText(m) : '',
            ];
          }),
        },
      ),
    );
    if (!L.length && sheetKind === 'menu') B.push({ t: 'p', x: 'まだメニュー一覧表がありません。' });
  }
  if (has('log')) {
    const D = Object.keys(store.sessions)
      .filter(ok)
      .sort()
      .reverse()
      .slice(0, 120)
      .map(d => [d, sessionOf(d)])
      .filter(([, x]) => x.items.length || x.cond || x.memo || x.tags.length);
    if (D.length || sheetKind === 'log') {
      const c = k => D.filter(([, x]) => conditionName(x.cond) === k).length;
      B.push({ t: 'h', x: '練習日誌' });
      D.length
        ? B.push(
            {
              t: 'k',
              v: [
                ['記録した日', D.length + '日'],
                ['良い', c('良い') + '日'],
                ['普通', c('普通') + '日'],
                ['悪い', c('悪い') + '日'],
              ],
            },
            {
              t: 't',
              c: ['日付・調子', '練習', 'ふり返り'],
              w: [2.2, 4, 3],
              r: D.map(([d, x]) => [
                md(d) + (x.cond ? '\n' + conditionName(x.cond) : ''),
                x.items
                  .map(m => m.name + '　' + (m.times?.length ? itemTimesText(m) : m.detail))
                  .join('\n') || '休み・記録のみ',
                [x.tags.join('・'), x.memo, soreTexts(x).length && '張り：' + soreTexts(x).join('・')]
                  .filter(Boolean)
                  .join('\n'),
              ]),
            },
          )
        : B.push({ t: 'p', x: 'この期間の日誌はまだありません。' });
    }
  }
  if (has('jog')) {
    const l = jogList()
      .filter(r => ok(r.date))
      .reverse()
      .slice(0, 120);
    if (l.length || sheetKind === 'jog') B.push({ t: 'h', x: 'ランニング' });
    if (l.length)
      B.push({
        t: 't',
        c: ['日付', '距離・時間', '内容'],
        w: [1.8, 3, 4.4],
        r: l.map(r => [
          md(r.date),
          `${kmText(r.km)}　${clockText(r.sec)}\n${paceText(paceOf(r))}\n${jogChange(r)}`.trim(),
          [r.hard && `キツさ ${r.hard}`, r.text]
            .filter(Boolean)
            .join('\n'),
        ]),
      });
    else if (sheetKind === 'jog') B.push({ t: 'p', x: 'この期間のランニングの記録はまだありません。' });
  }
  if (has('lift')) {
    const D = liftDays().filter(ok).reverse().slice(0, 120);
    if (D.length || sheetKind === 'lift') B.push({ t: 'h', x: '筋トレ' });
    if (D.length)
      B.push({
        t: 't',
        c: ['日付・時間', '種目とセット', '前回との差'],
        w: [2.2, 5, 2.2],
        r: D.flatMap(d =>
          liftOf(d)
            .items.filter(hasSets)
            .map((x, i) => {
              const last = lastLift(x.name, d);
              return [
                i ? '' : md(d) + (liftHeadText(d) ? '\n' + liftHeadText(d) : ''),
                x.name + '\n' + setsLine(x.sets),
                last ? liftChange(x, last.item) : '',
              ];
            }),
        ),
      });
    else if (sheetKind === 'lift') B.push({ t: 'p', x: 'この期間の筋トレの記録はまだありません。' });
  }
  if (has('club')) {
    const D = Object.keys(store.club)
      .filter(d => ok(d) && !store.club[d].off)
      .sort()
      .reverse()
      .slice(0, 120);
    if (D.length || sheetKind === 'club') B.push({ t: 'h', x: 'チーム練習' });
    if (D.length)
      B.push({
        t: 't',
        c: ['日付・キツさ', 'メニュー', '振り返り・反省点'],
        w: [2.2, 3.6, 3.6],
        r: D.map(d => {
          const c = clubOf(d);
          return [
            md(d) + (c.hard ? `\nキツさ ${c.hard}` : ''),
            [clubHeadText(c), clubMenuText(c)].filter(Boolean).join('\n'),
            [c.review.trim(), c.fix.trim() && '反省点：' + c.fix.trim()].filter(Boolean).join('\n'),
          ];
        }),
      });
    else if (sheetKind === 'club') B.push({ t: 'p', x: 'この期間のチーム練習の記録はまだありません。' });
  }
  if (!B.length) B.push({ t: 'p', x: 'この期間の記録はまだありません。' });
  return B;
}
const sheetTitle = () =>
  SHEET_KINDS.find(x => x[0] === sheetKind)[1] + '　' + SHEET_PERIODS.find(x => x[0] === sheetPeriod)[1];
/* 点が多いときは、自己ベストと両端だけに数字を付ける。両端がベストの隣なら、ベストを優先する */
const showsLabel = (v, i) =>
  v.length < 9 || v[i].p || ((i === 0 || i === v.length - 1) && !v[i - 1]?.p && !v[i + 1]?.p);
function sheetLineChart(v) {
  const W = 340,
    x = i => (v.length < 2 ? W / 2 : 22 + (i / (v.length - 1)) * (W - 44)),
    y = q => 120 - q * 88;
  return `<svg viewBox="0 0 ${W} 150" style="width:100%;display:block;margin:10px 0 4px" role="img" aria-label="記録の線グラフ"><line x1="0" x2="${W}" y1="130" y2="130" stroke="#bbb"/><path d="M${v.map((p, i) => x(i) + ' ' + y(p.y)).join('L')}" fill="none" stroke="#5b6575" stroke-width="2.5" stroke-linejoin="round"/>${v.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="${p.p ? 6 : 4}" fill="${p.p ? '#c8202f' : '#5b6575'}"/>${showsLabel(v, i) ? `<text x="${x(i)}" y="${y(p.y) - 10}" text-anchor="middle" font-size="12" font-weight="700" fill="#17191d" stroke="#fff" stroke-width="3" paint-order="stroke">${p.l}</text><text x="${x(i)}" y="146" text-anchor="middle" font-size="12" fill="#555">${p.d}</text>` : ''}`).join('')}</svg><p style="font-size:12px;color:#666;margin:0 0 8px">上にいくほど良い記録。赤い点は自己ベスト。</p>`;
}
function drawView() {
  if (!isFeatureOn(sheetKind)) sheetKind = 'all';
  setHtml(
    byId('vw1'),
    SHEET_KINDS.filter(x => isFeatureOn(x[0])).map(
      x => `<button data-sheetkind="${x[0]}" aria-pressed="${sheetKind === x[0]}">${x[1]}</button>`,
    ).join(''),
  );
  setHtml(
    byId('vw2'),
    SHEET_PERIODS.map(
      x => `<button data-sheetperiod="${x[0]}" aria-pressed="${sheetPeriod === x[0]}">${x[1]}</button>`,
    ).join(''),
  );
  const nl = x => escapeHtml(x).replace(/\n/g, '<br>');
  setHtml(
    byId('sheet'),
    sheetBlocks()
      .map(b =>
        b.t === 'h'
          ? `<h2>${escapeHtml(b.x)}</h2>`
          : b.t === 's'
            ? `<h3 style="margin:16px 0 4px">${escapeHtml(b.x)}</h3>`
            : b.t === 'p'
              ? `<p>${escapeHtml(b.x)}</p>`
              : b.t === 'k'
                ? `<div class="k">${b.v.map(x => `<span>${escapeHtml(x[0])}<b>${escapeHtml(x[1])}</b></span>`).join('')}</div>`
                : b.t === 'b'
                  ? sheetLineChart(b.v)
                  : `<table><thead><tr>${b.c.map((c, i) => `<th style="width:${((b.w[i] / b.w.reduce((p, q) => p + q)) * 100).toFixed(1)}%">${escapeHtml(c)}</th>`).join('')}</tr></thead><tbody>${b.r.map(r => `<tr>${r.map(c => `<td>${nl(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
      )
      .join(''),
  );
}
function renderPaper(pdfMode) {
  const W = 1240,
    H = 1754,
    M = 76,
    cs = getComputedStyle(document.body).fontFamily,
    tr =
      getComputedStyle(document.documentElement)
        .getPropertyValue('--track')
        .match(/#\w{6}/)?.[0] || '#14284f',
    P = [];
  let c,
    x,
    y,
    no = 0;
  const F = (z, b) => (x.font = `${b ? 700 : 400} ${z}px ${cs}`),
    pageNumber = (paper, n) => {
      paper.save();
      paper.textBaseline = 'alphabetic';
      paper.font = `400 20px ${cs}`;
      paper.fillStyle = '#777';
      paper.textAlign = 'right';
      paper.fillText(String(n), W - M, H - 46);
      paper.restore();
    },
    fin = () => {
      if (!c) return;
      if (pdfMode) {
        pageNumber(x, no);
        const u = atob(c.toDataURL('image/jpeg', 0.88).split(',')[1]),
          q = new Uint8Array(u.length);
        for (let i = 0; i < u.length; i++) q[i] = u.charCodeAt(i);
        P.push({ width: W, height: H, j: q });
      } else P.push(c);
    },
    np = () => {
      fin();
      no++;
      if (!pdfMode || !c) {
        c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        x = c.getContext('2d');
      }
      x.fillStyle = '#fff';
      x.fillRect(0, 0, W, H);
      x.textBaseline = 'top';
      y = M;
      if (no === 1) {
        x.fillStyle = tr;
        x.fillRect(0, 0, W, 150);
        x.fillStyle = readableOn(tr);
        F(46, 1);
        x.fillText('スプリントノート', M, 36);
        F(25);
        x.fillText(sheetTitle() + '　作成 ' + formatDate(todayISO()), M, 98);
        y = 190;
      }
    },
    need = q => {
      if (y + q > H - M) np();
    },
    wrap = (t, w) => {
      const o = [];
      String(t)
        .split('\n')
        .forEach(p => {
          let l = '';
          for (const ch of p) {
            if (x.measureText(l + ch).width > w && l) {
              o.push(l);
              l = ch;
            } else l += ch;
          }
          o.push(l);
        });
      return o;
    };
  np();
  for (const b of sheetBlocks()) {
    if (b.t === 'h') {
      need(200);
      y += no === 1 && y < 200 ? 0 : 26;
      x.fillStyle = '#17191d';
      F(38, 1);
      x.fillText(b.x, M, y);
      y += 50;
      x.fillStyle = tr;
      x.fillRect(M, y, W - 2 * M, 5);
      y += 22;
    } else if (b.t === 's') {
      need(150);
      y += 10;
      x.fillStyle = '#17191d';
      F(28, 1);
      x.fillText(b.x, M, y);
      y += 42;
    } else if (b.t === 'p') {
      need(50);
      x.fillStyle = '#555';
      F(26);
      x.fillText(b.x, M, y);
      y += 46;
    } else if (b.t === 'k') {
      need(100);
      const w = (W - 2 * M) / Math.max(4, b.v.length);
      b.v.forEach((k, i) => {
        x.fillStyle = '#555';
        F(21);
        x.fillText(k[0], M + i * w, y, w - 12);
        x.fillStyle = '#17191d';
        F(40, 1);
        x.fillText(k[1], M + i * w, y + 30, w - 12);
      });
      y += 100;
    } else if (b.t === 'b') {
      need(320);
      const w = (W - 2 * M) / Math.max(b.v.length, 6),
        pt_ = i => [M + w * i + w / 2, y + 200 - b.v[i].y * 150],
        bt = y + 240;
      x.textAlign = 'center';
      x.strokeStyle = '#5b6575';
      x.lineWidth = 5;
      x.lineJoin = 'round';
      x.beginPath();
      b.v.forEach((v, i) => (i ? x.lineTo(...pt_(i)) : x.moveTo(...pt_(i))));
      x.stroke();
      b.v.forEach((v, i) => {
        const [X, Y] = pt_(i),
          q = bt - Y + 14;
        x.fillStyle = v.p ? tr : '#5b6575';
        x.beginPath();
        x.arc(X, Y, v.p ? 13 : 9, 0, 7);
        x.fill();
        if (!showsLabel(b.v, i)) return;
        x.fillStyle = '#17191d';
        F(21, 1);
        x.fillText(v.l, X, bt - q - 28);
        x.fillStyle = '#555';
        F(20);
        x.fillText(v.d, X, bt + 8);
      });
      x.textAlign = 'left';
      x.fillStyle = '#17191d';
      x.fillRect(M, bt, W - 2 * M, 2);
      x.fillStyle = '#777';
      F(17);
      x.fillText('上にいくほど良い記録。色つきの大きい点は自己ベスト。', M, bt + 36);
      y = bt + 74;
    } else {
      const S_ = b.w.reduce((p, q) => p + q),
        w = b.w.map(v => (v / S_) * (W - 2 * M)),
        hd = () => {
          F(21, 1);
          x.fillStyle = '#555';
          let X = M;
          b.c.forEach((t, i) => {
            x.fillText(t, X, y);
            X += w[i];
          });
          y += 32;
          x.fillStyle = '#17191d';
          x.fillRect(M, y, W - 2 * M, 2);
          y += 10;
        };
      need(110);
      hd();
      for (const r of b.r) {
        F(24);
        const L = r.map((t, i) => wrap(t, w[i] - 18)),
          q = Math.min(Math.max(...L.map(l => l.length)) * 33 + 16, H - 2 * M - 60);
        if (y + q > H - M) {
          np();
          hd();
          F(24);
        }
        x.fillStyle = '#17191d';
        let X = M;
        L.forEach((l, i) => {
          l.slice(0, Math.floor((q - 16) / 33)).forEach((t, k) => x.fillText(t, X, y + k * 33));
          X += w[i];
        });
        y += q - 4;
        x.fillStyle = '#ddd';
        x.fillRect(M, y, W - 2 * M, 1);
        y += 10;
      }
      y += 14;
    }
  }
  fin();
  // 画像は1枚だけなら短く切るので、ページ番号は2枚以上のときだけ付ける
  if (!pdfMode && P.length > 1) P.forEach((p, i) => pageNumber(p.getContext('2d'), i + 1));
  if (pdfMode) c.width = c.height = 0;
  P.end = y;
  return P;
}
async function buildPdf(P) {
  const E = new TextEncoder(),
    out = [],
    off = [];
  let n = 0;
  const w = x => {
      const a = typeof x === 'string' ? E.encode(x) : x;
      out.push(a);
      n += a.length;
    },
    ob = (i, f) => {
      off[i] = n;
      w(i + ' 0 obj\n');
      f();
      w('\nendobj\n');
    };
  w('%PDF-1.4\n');
  ob(1, () => w('<</Type/Catalog/Pages 2 0 R>>'));
  ob(2, () => w(`<</Type/Pages/Count ${P.length}/Kids[${P.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}]>>`));
  for (let i = 0; i < P.length; i++) {
    const a = 3 + i * 3,
      j = P[i].j,
      q = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
    ob(a, () =>
      w(
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${a + 2} 0 R>>>>/Contents ${a + 1} 0 R>>`,
      ),
    );
    ob(a + 1, () => w(`<</Length ${q.length}>>stream\n${q}\nendstream`));
    ob(a + 2, () => {
      w(
        `<</Type/XObject/Subtype/Image/Width ${P[i].width}/Height ${P[i].height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${j.length}>>stream\n`,
      );
      w(j);
      w('\nendstream');
    });
  }
  const x = n,
    N = off.length;
  w(
    `xref\n0 ${N}\n0000000000 65535 f \n${off
      .slice(1)
      .map(o => String(o).padStart(10, '0') + ' 00000 n \n')
      .join('')}trailer<</Size ${N}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`,
  );
  return new Blob(out, { type: 'application/pdf' });
}
async function exportSheet(k) {
  byId('vws').textContent = '作っています…';
  const used = []; // 描くのに使った紙。終わったら片付ける（iPhoneは大きな絵が残ると、次が描けなくなる）
  try {
    await document.fonts?.ready;
    const P = renderPaper(k === 'pdf'),
      nm = 'sprint-note-' + todayISO();
    used.push(...P);
    if (k === 'pdf') await saveFile(new File([await buildPdf(P)], nm + '.pdf', { type: 'application/pdf' }));
    else {
      if (P.length > 6)
        return showToast(`${P.length}ページあるので、期間を短くするか、PDFで保存してください`);
      const H = 1754,
        c = document.createElement('canvas');
      used.push(c);
      c.width = 1240;
      c.height = H * (P.length - 1) + (P.length > 1 ? H : Math.min(H, Math.max(P.end + 40, 500)));
      const x = c.getContext('2d');
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      P.forEach((p, i) => x.drawImage(p, 0, i * H));
      const b = await new Promise(r => c.toBlob(r, 'image/png'));
      if (!b) throw Error('画像にできませんでした');
      await saveFile(new File([b], nm + '.png', { type: 'image/png' }));
    }
  } catch (err) {
    logError('out', err);
    showToast('作れませんでした。もう一度試してください');
  } finally {
    used.forEach(c => c instanceof HTMLCanvasElement && (c.width = c.height = 0));
    byId('vws').textContent = '';
  }
}
ACTIONS.toimg = () => exportSheet('img');
ACTIONS.topdf = () => exportSheet('pdf');
/* 文字のまま印刷する。ホーム画面から開いたiPhoneでは印刷の画面が出ないので、ボタンを隠す */
ACTIONS.printpage = () => window.print();
byId('prn').hidden = !!navigator.standalone;

addView('view', {
  tabs: [
    ['week', '週ごと', drawMenuList],
    ['sheet', '記録をまとめて印刷', drawView],
  ],
});
onClick('sheetkind', k => {
  sheetKind = k;
  drawView();
});
onClick('sheetperiod', p => {
  sheetPeriod = p;
  drawView();
});

fileReady('sheet.js', '1.34');
