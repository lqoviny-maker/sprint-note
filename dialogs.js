'use strict';
/* dialogs.js
 * 追加・編集・削除の画面、書き出しと読み込み、使い方の表示
 */
/* ---- 追加・編集・削除（全部この1つの画面で行う） ---- */
const dialogEl = byId('dlg');
dialogEl.addEventListener('click', e => {
  if (e.target === dialogEl) dialogEl.close();
});
const dialogHead = (t, x) =>
  `<div class="row sp"><h2 class="m0" id="dlgt">${escapeHtml(t)}</h2><button type="button" class="txt" data-close>${x || '閉じる'}</button></div>`;
function openDialog(html, low) {
  dialogEl.className = low ? 'low' : '';
  dialogEl.innerHTML = html;
  if (!dialogEl.open) dialogEl.showModal();
  dialogEl.scrollTop = 0;
  dialogEl.querySelector('[data-close]').onclick = () => dialogEl.close();
}
/* f: [key,label,type,options]。type が fold の行から下は、折りたたみに入れる */
function openForm(title, f, v, save, rm) {
  openDialog(
    dialogHead(title, 'やめる') +
      `<form id="dlgf" class="g up14">${f
        .map(([k, l, t, o], i) => {
          if (t === 'fold')
            return `<details class="w fold" ${f.slice(i + 1).some(q => q[0] !== 'how' && v[q[0]]) ? 'open' : ''}><summary>${l}</summary><div class="g">`;
          const id = 'd-f' + i,
            x = v[k] ?? '';
          return `<label class="${/^(area|text|list)$/.test(t) ? 'w' : ''}">${l}${
            t === 'sel'
              ? `<select id="${id}">${o
                  .map(p => {
                    const [a, b] = Array.isArray(p) ? p : [p, p];
                    return `<option value="${escapeHtml(a)}" ${String(a) === String(x) ? 'selected' : ''}>${escapeHtml(b)}</option>`;
                  })
                  .join('')}</select>`
              : t === 'area'
                ? `<textarea id="${id}" placeholder="${escapeHtml(o || '')}">${escapeHtml(x)}</textarea>`
                : `<input id="${id}" ${t === 'date' || t === 'time' ? `type="${t}"` : t === 'num' ? 'inputmode="decimal"' : ''} ${t === 'list' ? `list="d-l${i}"` : `placeholder="${escapeHtml(o || '')}"`} value="${escapeHtml(x)}" autocomplete="off">${t === 'list' ? `<datalist id="d-l${i}">${o.map(p => `<option value="${escapeHtml(p)}">`).join('')}</datalist>` : ''}`
          }</label>`;
        })
        .join('')}${f.some(x => x[2] === 'fold') ? '</div></details>' : ''}
 <p class="w" id="dlge" role="alert" style="color:var(--act);margin:0"></p><div class="w row sp"><button class="go">保存</button>${rm ? '<button type="button" class="txt" id="dlgd">削除</button>' : ''}</div></form>`,
  );
  byId('dlgf').onsubmit = async e => {
    e.preventDefault();
    const o = {};
    f.forEach(([k], i) => k && (o[k] = byId('d-f' + i).value.trim()));
    byId('dlge').textContent = '';
    const r = await save(o);
    if (typeof r === 'string') byId('dlge').textContent = r;
    else if (r !== false) dialogEl.close();
  };
  if (rm)
    byId('dlgd').onclick = () => {
      dialogEl.close();
      deleteWithUndo(rm);
    };
}
function openListEditor(title, items, save, o = {}) {
  let l = items.map(x => ({ ...x }));
  const read = () =>
      dialogEl.querySelectorAll('[data-listitem]').forEach(x => {
        const r = l[x.dataset.listitem];
        if (x.type === 'checkbox') r.on = x.checked;
        else r.t = x.value;
      }),
    draw = () => {
      openDialog(
        dialogHead(title, 'やめる') +
          `<div class="up14">${l.map((x, i) => `<div class="lr">${o.fix ? `<label class="chk"><input type="checkbox" data-listitem="${i}" ${x.on ? 'checked' : ''}><span class="m0">${escapeHtml(x.t)}</span></label>` : `<input data-listitem="${i}" value="${escapeHtml(x.t)}" aria-label="${i + 1}番目" autocomplete="off">`}${o.still ? '' : `<button type="button" data-listmove="${i}/-1" aria-label="上へ">↑</button><button type="button" data-listmove="${i}/1" aria-label="下へ">↓</button>`}${o.fix ? '' : `<button type="button" data-listmove="${i}/x" aria-label="削除">×</button>`}</div>`).join('')}</div><p id="dlge" role="alert" style="color:var(--act)"></p><div class="row">${o.fix ? '' : '<button type="button" data-listmove="+">＋ 追加</button>'}<button type="button" class="go" data-listmove="ok">保存</button></div>`,
      );
      dialogEl.querySelectorAll('[data-listmove]').forEach(
        b =>
          (b.onclick = async () => {
            read();
            const m = b.dataset.listmove;
            if (m === 'ok') {
              const r = await save(l.filter(x => x.t.trim()));
              if (typeof r === 'string') byId('dlge').textContent = r;
              else if (r !== false) dialogEl.close();
              return;
            }
            if (m === '+') l.push({ t: '' });
            else {
              const [i, k] = m.split('/');
              if (k === 'x') l.splice(i, 1);
              else {
                const j = +i + +k;
                if (j < 0 || j >= l.length) return;
                [l[i], l[j]] = [l[j], l[i]];
              }
            }
            draw();
            if (m === '+') dialogEl.querySelector(`[data-listitem="${l.length - 1}"]`).focus();
          }),
      );
    };
  draw();
}
const openOptions = (title, l) => {
  openDialog(
    dialogHead(title) +
      `<div class="up10">${l.map((x, i) => (x.h ? `<h3 style="margin:18px 0 6px">${escapeHtml(x.h)}</h3>` : `<button class="opt" data-choice="${i}"><b>${escapeHtml(x.t)}</b><span>${escapeHtml(x.s)}</span></button>`)).join('')}</div>`,
    true,
  );
  dialogEl.querySelectorAll('[data-choice]').forEach(
    b =>
      (b.onclick = () => {
        dialogEl.close();
        l[b.dataset.choice].f();
      }),
  );
};
const requireField = (v, k, l) => (v[k] ? null : l + 'を入れてください');
const EDITORS = {
  records: {
    t: 'タイム',
    f: b => [
      ...(recordKind(b) === 'race'
        ? [['meet', '大会名', 'list', [...new Set([...listDocs('meets').map(m => m.name), ...listDocs('records').map(r => r.meet).filter(Boolean)])]]]
        : []),
      ['time', isJumpEvent(b.dist) ? '記録（m）' : 'タイム・数値', 'num', eventHint(b.dist)],
      ['dist', '種目', 'sel', [...new Set([...eventList(), currentEvent])].map(d => [d, eventName(d)])],
      ['date', '日付', 'date'],
      ...(eventInfo(b.dist).wind ? [['wind', '風（任意）', '', '+0.5']] : []),
      ...(recordKind(b) === 'race'
        ? [
            ['round', 'ラウンド', 'sel', [['', '選ばない'], '予選', '準決勝', '決勝', 'タイムレース決勝', '記録会']],
            ['rank', '順位（任意）', 'num', '2'],
          ]
        : []),
      ...(isJumpEvent(b.dist)
        ? [['series', '試技（任意）', 'text', eventInfo(b.dist).vert ? '1.80 ○ / 1.85 ×○ / 1.90 ×××' : '× / 6.82(+1.1) / 7.04(+1.8)']]
        : []),
      ...(eventInfo(b.dist).hs
        ? [['steps', '歩数・リズム（任意）', 'text', b.dist === '400H' ? '1〜6台目15歩、7台目から16歩' : '1台目まで8歩、後半で詰まる']]
        : []),
      ['memo', 'メモ', 'area', 'スタート、体調など'],
      ['', 'もっとくわしく（任意）', 'fold'],
      ...(isJumpEvent(b.dist) ? [] : [['how', '計測', 'sel', ['手動', '電動']]]),
      ...splitKeys(b.dist, b.sp).map((k, i) => ['s' + i, `${splitLabel(k)}${k.endsWith('H') ? 'の着地' : '通過'}（任意）`, 'num', SPLIT_EXAMPLES[k] || '']),
      [
        'gear',
        'スパイク',
        'sel',
        [
          ['', '選ばない'],
          ...new Set([
            ...listDocs('gear').map(g => g.name),
            ...listDocs('records')
              .map(r => r.gear)
              .filter(Boolean),
          ]),
        ].map(x => (Array.isArray(x) ? x : [x, x])),
      ],
      ['sky', '天気', 'sel', [['', '選ばない'], ...skyOptions()]],
      [
        'place',
        '場所',
        'list',
        [
          ...new Set(
            listDocs('records')
              .map(r => r.place)
              .filter(Boolean),
          ),
        ],
      ],
    ],
    d: () => ({ dist: currentEvent, date: todayISO(), how: '手動' }),
    name: b => KIND_NAMES[recordKind(b)] + 'の記録',
    n: (v, b) => {
      const t = parseNumber(plainValue(v.dist, v.time)),
        w = parseNumber(v.wind),
        p = splitKeys(v.dist, b.sp)
          .map((k, i) => [k, parseNumber(v['s' + i])])
          .filter(x => x[1] > 0);
      if (v.meet === '') return '大会名を入れてください';
      if (!(t > 0 && t < 1e5)) return `数字で入れてください（例 ${eventHint(v.dist)}）`;
      if (valueProblem(v.dist, t)) return valueProblem(v.dist, t);
      if (!v.date) return '日付を入れてください';
      if (p.some(([d, x], i) => (isFlatEvent(v.dist) && +d >= +v.dist) || x >= t || (i && x <= p[i - 1][1])))
        return '通過タイムは、距離の順に、ゴールより小さい数字で入れてください';
      const o = Object.fromEntries(Object.entries(v).filter(([k]) => !/^s\d$/.test(k)));
      return {
        ...o,
        time: Math.round(t * 100) / 100,
        wind: isNaN(w) ? null : w,
        sp: Object.fromEntries(p),
      };
    },
    v: r => ({
      ...r,
      time: r.time?.toFixed?.(2) ?? r.time ?? '',
      ...Object.fromEntries(splitKeys(r.dist, r.sp).map((k, i) => ['s' + i, r.sp?.[k] ?? ''])),
    }),
    // 種目で入れる欄が変わるので、書きかけの中身を持ったまま開き直す
    after: (b, id) => {
      const keys = EDITORS.records.f(b).map(x => x[0]),
        el = k => byId('d-f' + keys.indexOf(k));
      el('dist').onchange = () => {
        const now = Object.fromEntries(keys.filter(k => k && !/^s\d$/.test(k)).map(k => [k, el(k).value]));
        openEditor('records', id, null, { ...b, ...now, sp: {} });
      };
    },
    ok: (o, id, from) => {
      const b = bestRecord(
        listDocs('records').filter(
          r => r.dist === o.dist && r.id !== id && recordKind(r) === (o.meet ? 'race' : 'practice'),
        ),
      );
      setCurrentEvent(o.dist);
      activeTabs.rec = o.meet ? 'race' : 'me';
      // 大会当日の計算から残したら、次のレースのために欄を空にする
      if (from.fromCalc) clearRaceCalc();
      return b && isLegalWind(o) && isBetter(o, b)
        ? (o.meet ? '大会' : '練習') + 'ベスト更新。' + Math.abs(b.time - o.time).toFixed(2) + eventUnit(o.dist)
        : '保存しました';
    },
  },
  meets: {
    t: '試合',
    f: () => [
      ['name', '大会名', 'text'],
      ['date', '日付', 'date'],
      ['dist', '種目', 'list', [...eventList().filter(d => isRunEvent(d) || isJumpEvent(d)).map(eventName), 'リレー']],
      ['memo', 'メモ', 'area', '会場、集合時間など'],
    ],
    d: () => ({ date: '', dist: eventList().includes('100') ? '100m' : eventName(eventList()[0]) }),
    n: v => requireField(v, 'name', '大会名') || requireField(v, 'date', '日付') || v,
  },
  races: {
    t: 'レースの時刻',
    f: () => [
      ['name', 'レース名', 'text', '100m予選'],
      ['date', '日付', 'date'],
      ['time', '競技開始', 'time'],
      ['call', '招集は何分前', 'num'],
    ],
    d: () => ({ date: upcomingMeets()[0]?.date || todayISO(), call: 20 }),
    n: v => {
      const c = Math.round(parseNumber(v.call));
      return (
        requireField(v, 'name', 'レース名') ||
        requireField(v, 'date', '日付') ||
        requireField(v, 'time', '競技開始') ||
        (c >= 0 && c < 600 ? { ...v, call: c } : '招集は分で入れてください')
      );
    },
  },
  cues: {
    t: '意識',
    f: b => [
      ['text', '意識する言葉', 'text', '真下に踏む'],
      ['phase', '局面', 'sel', phaseList(b.phase)],
      [
        'state',
        '状態',
        'sel',
        [
          ['now', '意識中'],
          ['done', '身についた'],
        ],
      ],
      ['memo', 'メモ', 'area'],
    ],
    d: () => ({ phase: '全体', state: 'now' }),
    n: v => requireField(v, 'text', '言葉') || v,
  },
  gear: {
    t: 'シューズ',
    f: () => [
      ['name', '名前', 'text'],
      ['kind', '種類', 'list', ['スパイク', 'アップ用']],
      ['from', '使い始め', 'date'],
      ['pin', 'ピン（mm）', '', '7'],
      ['wear', '減り具合', 'sel', WEAR_LEVELS],
      ['limit', '買い替え目安（か月）', 'num', '任意'],
      ['memo', 'メモ', 'area'],
    ],
    d: () => ({ kind: 'スパイク', from: todayISO(), wear: WEAR_LEVELS[0] }),
    n: v => {
      const l = Math.round(parseNumber(v.limit));
      return (
        requireField(v, 'name', '名前') ||
        requireField(v, 'from', '使い始め') || { ...v, limit: l > 0 ? l : null }
      );
    },
  },
  marks: {
    t: '足合わせ',
    name: b => (MARK_KINDS[b.kind] || MARK_KINDS.block).title,
    f: b => {
      const K = MARK_KINDS[b.kind] || MARK_KINDS.block;
      return [
        ['name', '名前', 'text', K.name],
        ...K.f.map(([k, label, hint]) => [k, label, hint.length > 12 ? 'text' : '', hint]),
        ['memo', 'メモ', 'area', K.memo],
      ];
    },
    d: () => ({ kind: 'block' }),
    n: v => requireField(v, 'name', '名前') || (Object.entries(v).some(([k, x]) => k !== 'name' && x) ? v : '位置かメモを入れてください'),
  },
  drills: {
    t: 'メニュー',
    f: b => [
      ['name', '名前', 'text'],
      ['detail', '本数・距離・レスト', 'text', '60m×3本　レスト5分'],
      ['kind', '分類（自由に作れます）', 'list', menuKinds()],
      ['phase', '局面', 'sel', ['', ...phaseList(b.phase).slice(1)].map(p => [p, p || 'なし'])],
      ['aim', 'ねらい', 'area'],
      ['point', '意識するポイント', 'area'],
      ['miss', 'よくある間違い', 'area'],
    ],
    d: () => ({ kind: 'マイメニュー' }),
    n: v => requireField(v, 'name', '名前') || { ...v, hide: false },
    g: id => menuLibrary().find(l => l.id === id),
    rm: id => (/^p\d+$/.test(id) ? saveDoc('drills', id, { hide: true }) : deleteDoc('drills', id)),
  },
  sets: {
    t: 'メニュー表のセット',
    f: () => [
      ['name', '名前', 'text', '加速の日'],
      ['wd', '曜日', 'sel', [['', '決めない'], ...[1, 2, 3, 4, 5, 6, 0].map(i => [i, WEEKDAYS[i] + '曜'])]],
      ['memo', 'メモ', 'area'],
    ],
    d: () => ({ wd: '', items: [] }),
    n: v => requireField(v, 'name', '名前') || v,
  },
  notes: {
    t: 'メモ',
    f: () => [
      ['title', '題名（任意）', 'text'],
      ['date', '日付', 'date'],
      ['text', '内容', 'area', '自由に書けます'],
    ],
    d: () => ({ date: todayISO() }),
    n: v => requireField(v, 'date', '日付') || (v.title || v.text ? v : '内容を入れてください'),
  },
  measures: {
    t: '計測',
    f: () => [
      ['date', '日付', 'date'],
      ['memo', 'メモ', 'area'],
    ],
    n: v => requireField(v, 'date', '日付') || v,
  },
  stills: {
    t: '場面',
    f: () => [
      ['phase', '場面', 'list', ['スタート', '接地の瞬間', '離地の瞬間', '最大の前傾', '最高速度']],
      ['date', '日付', 'date'],
      ['memo', '気づいたこと', 'area', '前傾は45度くらい。接地が少し前'],
    ],
    n: v => requireField(v, 'date', '日付') || v,
  },
};
/* draft は、書きかけの中身。元の記録より優先する */
function openEditor(c, id, pre, draft) {
  const E = EDITORS[c],
    old = id ? (E.g ? E.g(id) : store[c][id]) : null,
    b = { ...E.d?.(), ...pre, ...old, ...draft };
  delete b.id;
  openForm(
    (E.name?.(b) || E.t) + (id ? 'を編集' : 'を追加'),
    E.f(b),
    E.v ? E.v(b) : b,
    async v => {
      const o = E.n(v, b);
      if (typeof o === 'string') return o;
      const m = E.ok?.(o, id, b) || '保存しました',
        { fromCalc, ...doc } = { ...b, ...o, at: b.at || Date.now() },
        k = await saveDoc(c, id || newId(), doc);
      if (k) showToast(m);
      return k;
    },
    id && (() => (E.rm ? E.rm(id) : deleteDoc(c, id))),
  );
  E.after?.(b, id);
}
/* 練習・セットの中の1項目 */
/* 全画面の練習の中で足したものは、その練習（チーム練習など）の続きにする */
const itemSource = () => (workout?.src && workout.src !== 'own' ? workout.src : undefined);
function openItemEditor(w, i) {
  const isS = w === 's',
    src = isS ? sessionOf(currentDay).items : store.sets[w].items,
    o = i == null ? { name: '', detail: '', ...(isS && (itemSource() ? { src: itemSource() } : dayKind(currentDay) === 'team' && { team: true })) } : src[i],
    n = src.length + (i == null ? 1 : 0),
    now = effectiveSets(o),
    d = currentDay,
    wr = l => (isS ? updateSession(d, { items: l }) : saveDoc('sets', w, { ...store.sets[w], items: l }));
  openForm(
    i == null ? 'メニューを書く' : 'メニューを編集',
    [
      ['name', '名前', 'text'],
      [
        'detail',
        '本数・距離・レスト（80+120m×3本　レスト3分　セット間7分 も可）',
        'text',
        '30m×4本　レスト4分',
      ],
      ...(isS ? [['times', 'タイム（/ で区切る）', 'text', '4.12 / 4.08']] : []),
      ['n', '本数・セット数', 'num', String(effectiveSets(o).n)],
      ['parts', '1セットの中身（m。+ でつなぐ）', '', isCombo(now) ? now.parts.join('+') : '80+120'],
      ['gaps', '間のレスト', 'list', timeTemplates('rests').map(formatDuration)],
      [
        'walk',
        '間のレストの始め方',
        'sel',
        [
          ['', '自動'],
          ['1', '歩いて戻ってから'],
          ['0', '走り終わったらすぐ'],
        ],
      ],
      ['r', 'レスト（組のときはセット間。例 7分）', 'list', timeTemplates('rests').map(formatDuration)],
      ['k', '動く時間（任意。例 30秒）', 'list', timeTemplates('works').map(formatDuration)],
      ...(isS ? [['memo', 'メモ', 'area']] : []),
      ['pos', '順番', 'sel', Array.from({ length: n }, (_, k) => [k, k + 1 + '番目'])],
      ['dm', '1本の距離（m）', 'num', String(metresPerRep(o) || 'なし')],
      [
        'q',
        '練習量の種類',
        'sel',
        [['', '自動' + (o.name ? `（${volumeZone({ ...o, q: '' })}）` : '')], ...volumeZones()],
      ],
    ],
    {
      ...o,
      dm: o.dm ?? '',
      q: o.q ?? '',
      n: o.n ?? '',
      parts: o.parts?.join('+') || '',
      gaps: now.gaps.map(formatDuration).join('/'),
      walk: o.walk == null ? '' : o.walk ? '1' : '0',
      r: o.r != null || o.name ? formatDuration(now.r) : '',
      k: o.k ? formatDuration(o.k) : '',
      times: o.times?.length ? formatTimes(o.times) : '',
      pos: i ?? n - 1,
    },
    async v => {
      if (!v.name) return '名前を入れてください';
      const x = { ...o, name: v.name, detail: v.detail };
      for (const q of ['n', 'r', 'k']) {
        delete x[q];
        if (v[q]) {
          const z = q === 'n' ? Math.round(parseNumber(v.n)) : parseDuration(v[q]);
          if (!(z >= (q === 'n' ? 1 : 0) && z <= (q === 'n' ? 99 : 5999)))
            return {
              n: '本数は1〜99の数字で入れてください',
              r: 'レストは「3分」「90秒」のように入れてください',
              k: '動く時間は「30秒」のように入れてください',
            }[q];
          x[q] = z;
          if (q !== 'n') rememberTemplate(q === 'r' ? 'rests' : 'works', z, 1);
        }
      }
      ['parts', 'gaps', 'walk'].forEach(k => delete x[k]);
      if (v.parts) {
        x.parts = v.parts
          .normalize('NFKC')
          .split(/[^0-9.]+/)
          .map(Number)
          .filter(t => t > 0);
        if (x.parts.length > 12) return '1セットの中身は12本までです';
      }
      if (v.gaps) {
        x.gaps = v.gaps.split(/[\/／、,]/).map(parseDuration);
        if (x.gaps.some(z => !(z >= 0 && z <= 5999)))
          return '間のレストは「3分」「3分/5分」のように入れてください';
        x.gaps.forEach(z => rememberTemplate('rests', z, 1));
      }
      if (v.walk) x.walk = v.walk === '1';
      // 最初から入っていた時間をそのまま保存したときは、固定しない（本数・距離の文章を直すと一緒に変わる）
      if (o.r == null && o.name && v.r === formatDuration(now.r)) delete x.r;
      if (!o.gaps && v.gaps === now.gaps.map(formatDuration).join('/')) delete x.gaps;
      // 中身が変わったら、セットの途中の位置は最初にもどす
      if (effectiveSets(x).parts.join() !== now.parts.join()) {
        delete x.p;
        delete x.tp;
      }
      delete x.dm;
      delete x.q;
      if (parseNumber(v.dm) > 0) x.dm = parseNumber(v.dm);
      if (v.q) x.q = v.q;
      if (isS) {
        x.memo = v.memo;
        x.times = v.times
          .normalize('NFKC')
          .split(/[^0-9.]+/)
          .filter(Boolean)
          .map(Number)
          .filter(t => t > 0 && t < 999);
        if (formatTimes(x.times) !== formatTimes(o.times || [])) {
          delete x.tp;
          Object.assign(x, addTimes({ ...x, times: [] }, x.times));
        }
        x.done = !!o.done;
      }
      const l = (isS ? sessionOf(d).items : store.sets[w].items).filter((_, k) => k !== i);
      l.splice(+v.pos, 0, x);
      return wr(l);
    },
    i != null && (() => wr((isS ? sessionOf(d).items : store.sets[w].items).filter((_, k) => k !== i))),
  );
  // 書いた内容を、本数やレストとしてどう読み取るか。始める前にずれに気づけるようにする
  const detail = byId('d-f1'),
    note = document.createElement('p');
  note.className = 's readnow';
  note.dataset.readnow = '';
  detail.after(note);
  const show = () =>
    (note.textContent = detail.value.trim() ? '読み取り：' + readingText({ ...o, detail: detail.value }) : '');
  detail.addEventListener('input', show);
  show();
}
/* レストだけを直す画面。間のレストは1つずつ、セット間とは別に決められる */
function openRestEditor(where, i) {
  const d = currentDay,
    items = () => (where === 's' ? sessionOf(d).items : store.sets[where].items),
    m = items()[i],
    e = effectiveSets(m),
    combo = isCombo(e),
    rows = [
      ...e.gaps.map((sec, k) => [`${e.parts[k]}m と ${e.parts[k + 1]}m の間`, sec]),
      [combo ? 'セット間' : 'レスト', e.r],
    ],
    write = changes => {
      const l = items().map((x, k) => {
        if (k !== i) return x;
        const next = { ...x, ...changes };
        for (const key in changes) if (changes[key] === undefined) delete next[key];
        return next;
      });
      return where === 's'
        ? updateSession(d, { items: l })
        : saveDoc('sets', where, { ...store.sets[where], items: l });
    };
  openDialog(
    dialogHead('レストを編集', 'やめる') +
      `<p class="up8 m0">${escapeHtml(m.name)}</p><form id="restf">${rows
        .map(
          ([label, sec], k) =>
            `<div class="rest1"><b>${label}</b><div class="row"><button type="button" data-reststep="${k}/-30">−30秒</button><input id="rm${k}" inputmode="numeric" value="${Math.floor(sec / 60)}" aria-label="${label} 分"><span>分</span><input id="rs${k}" inputmode="numeric" value="${sec % 60}" aria-label="${label} 秒"><span>秒</span><button type="button" data-reststep="${k}/30">+30秒</button></div></div>`,
        )
        .join(
          '',
        )}<p id="dlge" role="alert" style="color:var(--act)"></p><div class="row sp"><button class="go">保存</button>${m.r != null || m.gaps ? '<button type="button" class="txt" id="restx">書いた内容の時間にもどす</button>' : ''}</div></form>`,
  );
  const read = k => {
    const min = byId('rm' + k).value.trim() ? parseNumber(byId('rm' + k).value) : 0,
      sec = byId('rs' + k).value.trim() ? parseNumber(byId('rs' + k).value) : 0;
    return Math.round(min * 60 + sec);
  };
  dialogEl.querySelectorAll('[data-reststep]').forEach(
    b =>
      (b.onclick = () => {
        const [k, step] = b.dataset.reststep.split('/').map(Number),
          x = Math.min(5999, Math.max(0, (read(k) || 0) + step));
        byId('rm' + k).value = Math.floor(x / 60);
        byId('rs' + k).value = x % 60;
      }),
  );
  if (byId('restx'))
    byId('restx').onclick = () => {
      write({ r: undefined, gaps: undefined });
      dialogEl.close();
    };
  byId('restf').onsubmit = async ev => {
    ev.preventDefault();
    const v = rows.map((_, k) => read(k));
    if (v.some(x => !(x >= 0 && x <= 5999))) return (byId('dlge').textContent = '0秒〜99分で入れてください');
    // 今動いているレストを変えたときは、残り時間も同じだけ伸び縮みさせる
    const running = workout?.v === 'one' && workout.i === i && timer?.k === 'rest' && !timer.over,
      k = running ? (restSlot(m, e) ?? rows.length - 1) : -1;
    const changes = {};
    if (v.at(-1) !== e.r) changes.r = v.at(-1);
    if (combo && v.slice(0, -1).join() !== e.gaps.join()) changes.gaps = v.slice(0, -1);
    if (Object.keys(changes).length && !(await write(changes))) return;
    v.forEach((x, j) => x !== rows[j][1] && rememberTemplate('rests', x, 1));
    if (running && v[k] !== rows[k][1]) addTimerSeconds(v[k] - rows[k][1]);
    dialogEl.close();
    showToast('レストを変えました');
  };
}
onClick('restedit', v => {
  const [where, i] = v.split('/');
  openRestEditor(where, +i);
});
function openMenuPicker(w) {
  const d = currentDay,
    add = l =>
      (w === 's'
        ? updateSession(d, { items: [...sessionOf(d).items, ...sameKind(d, freshItems(l, itemSource()))] })
        : saveDoc('sets', w, { ...store.sets[w], items: [...store.sets[w].items, ...freshItems(l)] })
      ).then(k => k && showToast('追加しました')),
    L = menuLibrary();
  openOptions('メニューを追加', [
    { t: '自由に書く', s: '名前も本数も自分で入れる', f: () => openItemEditor(w) },
    ...(w === 's' && sortedSets().length
      ? [
          { h: 'メニュー表' },
          ...sortedSets()
            .filter(t => t.items.length)
            .map(t => ({ t: t.name, s: t.items.map(m => m.name).join('、'), f: () => add(t.items) })),
        ]
      : []),
    ...menuKinds().flatMap(k => {
      const q = L.filter(l => l.kind === k);
      return q.length ? [{ h: k }, ...q.map(l => ({ t: l.name, s: l.detail, f: () => add([l]) }))] : [];
    }),
  ]);
}
const skyOptions = () => store.settings.main?.skies || WEATHER_OPTIONS;
const editStringList = (title, k, cur, chk) =>
  openListEditor(
    title,
    cur.map(t => ({ t })),
    l => {
      const v = [...new Set(l.map(x => x.t.trim()))];
      return chk?.(v) || saveSettings({ [k]: v });
    },
  );
Object.assign(ACTIONS, {
  add: () => {
    const d = currentView === 'menu' ? currentDay : todayISO();
    openOptions('何を残しますか', [
      { t: '動画で走りを測る', s: '接地時間、ピッチ、歩幅、角度', f: () => showView('video') },
      { t: '練習のタイム', s: '練習で計ったタイム', f: () => openEditor('records', null, { kind: 'practice', date: d }) },
      { t: '大会の記録', s: '大会・記録会の公式記録', f: () => addRace({ date: d }) },
      {
        t: '自主練',
        s: '1人の練習のメニューと、1本ごとのタイム',
        f: () => {
          currentDay = d;
          activeTabs.menu = 'log';
          showView('menu', 1);
          openMenuPicker('s');
        },
      },
      { h: 'ほかに残すもの' },
      ...(isFeatureOn('club')
        ? [{ t: 'チーム練習', s: 'メニュー、キツさ、振り返り、反省点', f: () => openClubDay(todayISO()) }]
        : []),
      ...(isFeatureOn('jog')
        ? [{ t: 'ランニング', s: '距離と時間', f: () => openJogForm(null, { date: d }) }]
        : []),
      ...(isFeatureOn('lift')
        ? [{ t: '筋トレ', s: '種目、重さ、回数', f: () => openLiftDay(todayISO()) }]
        : []),
      { t: 'メモ', s: '気づいたことを自由に書く', f: () => openEditor('notes', null, { date: d }) },
      {
        t: '体の調子',
        s: '張り・痛みのマップ',
        f: () => {
          currentDay = d;
          activeTabs.menu = 'body';
          showView('menu', 1);
        },
      },
      { t: '意識', s: '次の練習で気をつけること', f: () => openEditor('cues') },
      { t: '試合', s: '日程を登録して残り日数を出す', f: () => openEditor('meets') },
    ]);
  },
  pick: () => openMenuPicker('s'),
  copy: () => {
    const l = Object.keys(store.sessions)
      .filter(d => d !== currentDay && store.sessions[d].items?.length)
      .sort()
      .reverse()
      .slice(0, 20);
    openOptions(
      'どの日をコピーしますか',
      l.length
        ? l.map(d => ({
            t: formatDate(d),
            s: sessionOf(d)
              .items.map(m => m.name)
              .join('、'),
            f: () =>
              updateSession(currentDay, {
                items: [...sessionOf(currentDay).items, ...sameKind(currentDay, freshItems(sessionOf(d).items))],
              }),
          }))
        : [{ h: 'コピーできる日がまだありません' }],
    );
  },
  saveset: () => {
    const l = freshItems(sessionOf(currentDay).items);
    if (!l.length) return showToast('先にメニューを入れてください');
    openEditor('sets', null, { items: l.map(menuCore) });
  },
  tags: () => editStringList('ふり返りの言葉', 'tags', feelingTags()),
  reasons: () => editStringList('調子が悪いときの理由', 'reasons', badReasons()),
  skies: () => editStringList('天気の選択肢', 'skies', skyOptions()),
  care: () => editStringList('ストレッチの部位', 'care', careParts()),
  dists: () => {
    openDialog(
      dialogHead('距離と種目') +
        `<form id="dq" class="qk" style="margin:14px 0 4px"><input id="dqi" inputmode="decimal" placeholder="80" aria-label="追加する距離（m）" autocomplete="off"><button class="go">m を追加</button></form><p id="dlge" role="alert" style="color:var(--act);margin:0 0 6px"></p><div id="dql">${eventList()
          .map(
            (d, i, L) =>
              `<div class="item row sp"><b style="font-size:19px">${escapeHtml(eventName(d))}</b><span class="nw"><button class="txt" data-eventedit="${d}">編集</button><button class="txt" data-eventremove="${d}" ${L.length < 2 ? 'disabled' : ''}>削除</button></span></div>`,
          )
          .join(
            '',
          )}</div>${addEventHtml()}<button class="up12" type="button" id="dqo">＋ 立ち幅跳びや体重など</button><p class="s" style="margin:12px 0 0">削除しても、その距離で残した記録は消えません。もう一度追加すると、また見られます。</p>`,
    );
    byId('dq').onsubmit = e => {
      e.preventDefault();
      const x = parseNumber(byId('dqi').value),
        k = String(x),
        L = eventList();
      if (!(x > 0 && x <= 1e4)) return (byId('dlge').textContent = '距離を数字で入れてください（例 80）');
      if (L.includes(k)) return (byId('dlge').textContent = k + 'mはもうあります');
      const i = L.findIndex(d => isFlatEvent(d) && +d > x),
        q = [...L],
        r = L.filter(isFlatEvent).length;
      q.splice(i < 0 ? r : i, 0, k);
      saveSettings({ dists: q });
      ACTIONS.dists();
    };
    byId('dqo').onclick = () => openEventEditor(null, 0);
    dialogEl
      .querySelectorAll('[data-eventedit]')
      .forEach(b => (b.onclick = () => openEventEditor(b.dataset.eventedit)));
    dialogEl.querySelectorAll('[data-eventremove]').forEach(
      b =>
        (b.onclick = () => {
          const d = b.dataset.eventremove,
            q = eventList().filter(x => x !== d);
          if (currentEvent === d) setCurrentEvent(q[0]);
          saveSettings({ dists: q });
          ACTIONS.dists();
        }),
    );
  },
  goal: () => {
    const by = store.settings.main?.goalBy?.[currentEvent] || {},
      meets = upcomingMeets();
    openForm(
      eventName(currentEvent) + 'の目標',
      [
        [
          'g',
          '目標（' + (eventUnit(currentEvent) || '数値') + '）',
          'num',
          isRunEvent(currentEvent) ? '11.20' : '',
        ],
        ['date', 'いつまでに（任意）', 'date'],
        ...(meets.length
          ? [
              [
                'meet',
                'または、この試合までに',
                'sel',
                [['', '選ばない'], ...meets.map(m => [m.id, formatDate(m.date) + '　' + m.name])],
              ],
            ]
          : []),
      ],
      { g: currentGoal()?.toFixed(2), date: by.date, meet: by.meet },
      v => {
        const g = parseNumber(v.g),
          goals = { ...store.settings.main?.goals },
          goalBy = { ...store.settings.main?.goalBy };
        delete goalBy[currentEvent];
        if (!v.g) delete goals[currentEvent];
        else if (!(g > 0 && g < 1e5)) return '数字で入れてください';
        else {
          goals[currentEvent] = Math.round(g * 100) / 100;
          if (v.meet) goalBy[currentEvent] = { meet: v.meet };
          else if (v.date) goalBy[currentEvent] = { date: v.date };
        }
        return saveSettings({ goals, goalBy });
      },
    );
  },
  cards: () =>
    openListEditor(
      '今日の画面に出すもの',
      homeCards().map(c => ({ ...c, t: HOME_CARDS[c.k] })),
      l => saveSettings({ home: l.map(x => ({ k: x.k, on: !!x.on })) }),
      { fix: true },
    ),
  step: () => openStepEditor(),
  chk: () => openChecklistEditor(),
  restore: () =>
    listDocs('drills')
      .filter(d => d.hide)
      .forEach(d => deleteDoc('drills', d.id)),
  /* 1回で多くのものが消えるので、ここだけは確かめてから消す */
  clearday: () => {
    const d = currentDay,
      s = sessionOf(d),
      n = s.items.reduce((a, m) => a + (m.times?.length || 0), 0),
      what = [
        s.items.length && `メニュー${s.items.length}件`,
        n && `タイム${n}本`,
        s.cond && '調子',
        Object.keys(s.body).length && '体の張り',
        s.tags.length && 'ふり返りの言葉',
        s.memo && 'メモ',
      ].filter(Boolean);
    openDialog(
      dialogHead(formatDate(d) + 'の日誌を全部消しますか', 'やめる') +
        `<p style="margin:14px 0 18px">${what.length ? what.join('、') + 'が消えます。' : 'この日の日誌が消えます。'}「記録」の画面のタイムは消えません。</p><button class="go w100" id="dayclear">全部消す</button>`,
    );
    byId('dayclear').onclick = () => {
      dialogEl.close();
      deleteWithUndo(() => deleteDoc('sessions', d));
    };
  },
});
/* まだ選んでいないハードルと跳躍を、押すだけで足せるように並べる */
const addEventHtml = () => {
  const left = g => Object.keys(PRESET_EVENTS).filter(d => PRESET_EVENTS[d].g === g && !eventList().includes(d));
  return [['hurdle', 'ハードルを足す'], ['jump', '跳躍を足す']]
    .filter(([g]) => left(g).length)
    .map(([g, t]) => `<h3 class="up18">${t}</h3><div class="seg">${left(g).map(d => `<button type="button" data-addevent="${d}">＋ ${eventName(d)}</button>`).join('')}</div>`)
    .join('');
};
onClick('addevent', async d => {
  setCurrentEvent(d);
  await saveSettings({ dists: [...eventList(), d] });
  ACTIONS.dists();
});
function openEventEditor(d, run_) {
  const isR = d ? isFlatEvent(d) : !!run_,
    fixed = PRESET_EVENTS[d], // ハードルと跳躍は、順番だけ変えられる
    L = eventList(),
    n = L.length + (d ? 0 : 1),
    e = d && !isR ? customEvents()[d] || {} : {};
  openForm(
    d ? eventName(d) + 'を編集' : isR ? '走る距離を追加' : '計測を追加',
    [
      ...(fixed ? [] : isR
        ? [['m', '距離（m）', 'num', '150']]
        : [
            ['n', '名前', 'text', '立ち幅跳び'],
            ['u', '単位', '', 'm、kg、回など'],
            [
              'hi',
              '良いのは',
              'sel',
              [
                ['1', '数字が大きいほう'],
                ['', '数字が小さいほう'],
              ],
            ],
          ]),
      ['pos', '順番', 'sel', Array.from({ length: n }, (_, k) => [k, k + 1 + '番目'])],
    ],
    { m: d, n: e.n, u: e.u, hi: d ? (e.hi ? '1' : '') : '1', pos: d ? L.indexOf(d) : n - 1 },
    v => {
      let k = d;
      const evs = { ...customEvents() };
      if (fixed) k = d;
      else if (isR) {
        const x = parseNumber(v.m);
        if (!(x > 0 && x <= 1e4)) return '距離は数字で入れてください';
        k = String(x);
        if (k !== d && L.includes(k)) return 'その距離はもうあります';
        if (d && k !== d && listDocs('records').some(r => r.dist === d))
          return '記録がある距離は変えられません。新しく追加してください';
      } else {
        if (!v.n) return '名前を入れてください';
        k = d || 'e' + newId();
        evs[k] = { n: v.n, u: v.u, hi: !!v.hi };
      }
      const q = L.filter(x => x !== d);
      q.splice(+v.pos, 0, k);
      setCurrentEvent(k);
      return saveSettings({ dists: q, evs });
    },
    d &&
      L.length > 1 &&
      (() => {
        const q = L.filter(x => x !== d);
        if (currentEvent === d) setCurrentEvent(q[0]);
        saveSettings({ dists: q });
      }),
  );
}
const openStepEditor = i => {
  const l = raceSteps(),
    x = i == null ? ['', ''] : l[i],
    wr = q => saveSettings({ steps: q.sort((a, b) => b[0] - a[0]).map(([m, t]) => ({ m, t })) });
  openForm(
    '逆算の手順',
    [
      ['m', 'レースの何分前', 'num'],
      ['t', 'すること', 'text'],
    ],
    { m: x[0], t: x[1] },
    v => {
      const m = Math.round(parseNumber(v.m));
      return !(m >= 0 && m < 600)
        ? '何分前かを数字で入れてください'
        : !v.t
          ? 'することを入れてください'
          : wr([...raceSteps().filter((_, k) => k !== i), [m, v.t]]);
    },
    i != null && (() => wr(raceSteps().filter((_, k) => k !== i))),
  );
};
const openChecklistEditor = i => {
  const l = checklist(),
    n = l.length + (i == null ? 1 : 0),
    x = i == null ? { t: '', d: false } : l[i];
  openForm(
    '持ち物',
    [
      ['t', '持ち物', 'text'],
      ['pos', '順番', 'sel', Array.from({ length: n }, (_, k) => [k, k + 1 + '番目'])],
    ],
    { t: x.t, pos: i ?? n - 1 },
    v => {
      if (!v.t) return '持ち物を入れてください';
      const q = checklist().filter((_, k) => k !== i);
      q.splice(+v.pos, 0, { ...x, t: v.t });
      return saveChecklist(q);
    },
    i != null && (() => saveChecklist(checklist().filter((_, k) => k !== i))),
  );
};
/* ---- コピー・書き出し・読み込み ---- */
async function copyText(t, el) {
  try {
    await navigator.clipboard.writeText(t);
  } catch (err) {
    logError('copyT', err);
    el.focus();
    el.select();
    try {
      if (!document.execCommand('copy')) throw 0;
    } catch (err) {
      logError('copyT', err);
      return showToast('コピーできませんでした。文章を長押しして選んでください');
    }
  }
  showToast('コピーしました');
}
async function saveFile(f) {
  try {
    if (navigator.canShare?.({ files: [f] })) {
      await navigator.share({ files: [f] });
      return;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
function openCopyDialog(t, d, x, b, done) {
  openDialog(
    dialogHead(t) +
      `<p class="s gap10">${escapeHtml(d)}</p><textarea id="cpt" readonly style="min-height:180px">${escapeHtml(x)}</textarea><p class="gap6" id="dlge" role="status"></p><div class="row">${b ? `<button id="cpx">${b.t}</button>` : ''}<button class="go" id="cpy">コピー</button></div>`,
  );
  byId('cpy').onclick = () => {
    copyText(x, byId('cpt'));
    done?.();
  };
  if (b)
    byId('cpx').onclick = () => {
      b.f();
      done?.();
    };
}
ACTIONS.exp = () => {
  const o = {};
  for (const c in store) if (Object.keys(store[c]).length) o[c] = store[c];
  const mk = q => JSON.stringify({ app: 'sprint-note', version: SCHEMA_VERSION, date: todayISO(), data: q }),
    { stills, ...lite } = o,
    n = stills ? Object.keys(stills).length : 0;
  openCopyDialog(
    '記録を書き出す',
    'コピーして、移す先の「設定」→「読み込む」に貼り付けてください。メモアプリに貼っておけば控えにもなります。' +
      (n ? `残した場面の画像${n}枚は、「ファイルに保存」のほうだけに入ります。` : ''),
    mk(lite),
    {
      t: 'ファイルに保存',
      f: () => saveFile(new File([mk(o)], `sprint-note-${todayISO()}.json`, { type: 'application/json' })),
    },
    () => saveSettings({ bk: todayISO(), bkN: countRecords() }),
  );
};
ACTIONS.errs = () => {
  let l = [];
  try {
    l = JSON.parse(localStorage.getItem(ERROR_LOG_KEY) || '[]');
  } catch (err) {
    logError('errs', err);
  }
  openCopyDialog(
    '不具合の記録',
    l.length
      ? '動きがおかしいと問い合わせるときに、コピーして添えると原因を探しやすくなります。記録の中身は入っていません。'
      : '不具合は記録されていません。',
    l.map(x => `${x.t} [${x.where}] ${x.m}`).join('\n') || 'なし',
  );
};
/* 記録・日誌・計測・気づきの件数 */
const countRecords = () =>
  ['records', 'sessions', 'measures', 'stills', 'club', 'lifts', 'runs', 'notes'].reduce(
    (n, c) => n + Object.keys(store[c]).length,
    0,
  );
/* しばらく書き出していないときに控えめに知らせる */
function drawBackupReminder() {
  const m = store.settings.main || {},
    T = todayISO(),
    D = [...listDocs('records').map(r => r.date), ...Object.keys(store.sessions)].filter(d => d <= T).sort(),
    lim_ = m.bk ? dayAgo(30) : dayAgo(14),
    fresh = countRecords() - (m.bkN || 0), // 前の書き出しから増えた件数
    due = D.length && ((m.bk || D[0]) <= lim_ || fresh >= 20) && (!m.bkS || m.bkS <= T);
  setHtml(
    byId('bkup'),
    due
      ? `<div class="card soft up12"><b>記録の控えを取りませんか</b><p class="s" style="margin:4px 0 10px">${m.bk ? `最後に書き出したのは${formatDate(m.bk)}です。` : 'まだ一度も書き出していません。'}記録はこの端末の中だけにあります。</p><div class="row"><button class="go" data-act="exp">書き出す</button><button class="txt" data-act="bklater">1週間後にまた知らせる</button></div></div>`
      : '',
  );
}
ACTIONS.bklater = () => saveSettings({ bkS: dayAgo(-7) });
ACTIONS.imp = () => {
  openDialog(
    dialogHead('記録を読み込む') +
      `<p class="s gap10">書き出した文字を貼り付けるか、ファイルを選びます。同じ記録は上書きし、ほかの記録は残ります。</p><textarea id="ip" style="min-height:150px"></textarea><label class="up10">ファイル<input type="file" id="ipf" accept=".json,application/json,text/plain"></label><p id="dlge" role="alert" style="color:var(--act);margin:6px 0"></p><button class="go" id="ipg">読み込む</button>`,
  );
  byId('ipf').onchange = async e => {
    const f = e.target.files[0];
    if (f) byId('ip').value = await f.text();
  };
  byId('ipg').onclick = async e => {
    let o;
    try {
      o = JSON.parse(byId('ip').value);
      if (o.app !== 'sprint-note' || !isPlainObject(o.data)) throw Error('形が違う');
    } catch (err) {
      logError('copyDlg', err);
      return (byId('dlge').textContent =
        '書き出したデータではないようです。全部コピーできているか確認してください');
    }
    if (o.version > SCHEMA_VERSION)
      return (byId('dlge').textContent =
        '新しい版のアプリで書き出したデータです。このアプリを新しくしてから読み込んでください');
    const l = [],
      data = migrateData(o.data, o.version);
    let skipped = 0;
    for (const c in store) {
      const { good, bad: broken } = normalizeCollection(c, data[c]);
      skipped += broken;
      for (const [id, v] of Object.entries(good))
        if (/^[\w.~:@+-]{1,100}$/.test(id) && !/^\.+$/.test(id)) l.push([c, id, v]);
        else skipped++;
    }
    if (!l.length) return (byId('dlge').textContent = '読み込める記録がありません');
    if (!booted)
      return (byId('dlge').textContent = '読み込み中です。少し待ってからもう一度押してください');
    e.target.disabled = true;
    for (const [c, id, v] of l) store[c][id] = v;
    saveLocal(...l);
    applyLook(store.settings.main?.look);
    dialogEl.close();
    render();
    showToast(
      `${l.length}件を読み込みました` +
        (skipped ? `。形が合わない${skipped}件は除きました` : ''),
    );
  };
};
const helpMode = () => (store.settings.main?.help === 'off' ? 'off' : 'on');
/* 初めての画面で1回だけ出す、短い使い方。「わかった」で消え、あとは「？」で見られる。
 * start は、まだ何も記録していない人だけに出す */
const isNewcomer = () => !['records', 'sessions', 'measures'].some(c => Object.keys(store[c]).length);
const tipHtml = k => {
  if (!booted || helpMode() === 'off' || store.settings.main?.tips?.includes(k)) return '';
  if (k === 'start' && !isNewcomer()) return '';
  const { title, more } = TIPS[k],
    steps = [...TIPS[k].steps, ...Object.keys(more || {}).filter(hasGroup).map(g => more[g])];
  return `<div class="tip w"><b>${title}</b><ol>${steps.map(x => (Array.isArray(x) ? `<li><button class="txt" ${x[1]}>${x[0]}</button><span>${x[2]}</span></li>` : `<li>${x}</li>`)).join('')}</ol><button data-tipdone="${k}">わかった</button></div>`;
};
onClick('tipdone', k => saveSettings({ tips: [...(store.settings.main?.tips || []), k] }));
ACTIONS.tipsagain = () => {
  saveSettings({ tips: [], help: 'on' });
  showToast('次に画面を開いたとき、使い方がもう一度出ます');
};
/* 今見えている画面の説明だけを集める（index.html の data-help が目印） */
const visibleHelp = () =>
  [...byId('v-' + currentView).querySelectorAll('[data-help]')]
    .filter(e => !e.closest('[hidden]'))
    .map(e => e.dataset.help);
const openHelp = keys =>
  openDialog(
    dialogHead('使い方') +
      keys.map(k => `<h3 class="up18">${HELP[k][0]}</h3><p class="m0">${HELP[k][1]}</p>`).join(''),
  );
function drawHelp() {
  document.documentElement.classList.toggle('nohelp', helpMode() === 'off');
  document.querySelectorAll('[data-tip]').forEach(e => setHtml(e, tipHtml(e.dataset.tip)));
  document.querySelectorAll('.qm').forEach(b => (b.hidden = !visibleHelp().length));
}
ACTIONS.help = () => openHelp(visibleHelp());
onClick('helpone', k => openHelp([k]));
onClick('helpmode', help => saveSettings({ help }));
onClick('new', c => openEditor(c));
onClick('edit', v => openEditor(...v.split('/')));
onClick('itemedit', v => {
  const [where, i] = v.split('/');
  openItemEditor(where, +i);
});
onClick('pick', openMenuPicker);
/* 行の「削除」 */
onClick('remove', v => {
  const [c, id] = v.split('/');
  deleteWithUndo(() => (EDITORS[c].rm ? EDITORS[c].rm(id) : deleteDoc(c, id)));
});
onClick('itemremove', v => {
  const [where, i] = v.split('/');
  deleteWithUndo(() =>
    where === 's'
      ? updateSession(currentDay, { items: sessionOf(currentDay).items.filter((_, k) => k != i) })
      : saveDoc('sets', where, {
          ...store.sets[where],
          items: store.sets[where].items.filter((_, k) => k != i),
        }),
  );
});

fileReady('dialogs.js', '1.12');
