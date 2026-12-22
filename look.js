'use strict';
/* look.js
 * デザイン：見本の切り替え、自分のデザイン、設定画面
 */
const PRESET_CONFIG = Object.fromEntries(DESIGN_PRESETS.map(x => [x[0], x[4]]));
const FONT_QUERY = {
  Graduate: '',
  'Barlow Condensed': ':ital,wght@0,700;1,700',
  'Playfair Display': ':wght@700',
  'Hammersmith One': '',
  Anton: '',
  'Bebas Neue': '',
  Oswald: ':wght@700',
  'Saira Semi Condensed': ':wght@700',
  'Alfa Slab One': '',
  'Abril Fatface': '',
  Orbitron: ':wght@700',
  DotGothic16: '',
  'Dela Gothic One': '',
  'Zen Kaku Gothic New': ':wght@400;500;700;900',
  'Noto Sans JP': ':wght@400;500;700;900',
  'Shippori Mincho B1': ':wght@400;500;700;800',
  'Noto Serif JP': ':wght@400;700;900',
  'M PLUS 1p': ':wght@400;500;700;800',
  'M PLUS Rounded 1c': ':wght@400;500;700;800',
  'RocknRoll One': '',
  'Reggae One': '',
  'Yusei Magic': '',
  'Potta One': '',
  'BIZ UDPGothic': ':wght@400;700',
};
const FONT_CHOICES = {
  num: [
    ['', '端末の文字'],
    ['Graduate', 'カレッジ'],
    ['Barlow Condensed', 'スポーツ'],
    ['Anton', '極太'],
    ['Bebas Neue', 'ポスター'],
    ['Oswald', '新聞見出し'],
    ['Saira Semi Condensed', '競技場'],
    ['Playfair Display', 'クラシック'],
    ['Abril Fatface', '雑誌'],
    ['Alfa Slab One', '西部劇'],
    ['Hammersmith One', 'ロンドン'],
    ['Orbitron', '未来'],
    ['DotGothic16', '電光掲示板'],
  ],
  hd: [
    ['', '端末の文字'],
    ['Dela Gothic One', '極太ゴシック'],
    ['Zen Kaku Gothic New', 'すっきり'],
    ['Noto Sans JP', '標準ゴシック'],
    ['Shippori Mincho B1', '上品な明朝'],
    ['Noto Serif JP', '力強い明朝'],
    ['M PLUS Rounded 1c', '丸文字'],
    ['RocknRoll One', 'ポップ'],
    ['Reggae One', 'レゲエ'],
    ['Potta One', '筆の太字'],
    ['Yusei Magic', 'マジック'],
    ['DotGothic16', 'ドット'],
  ],
  body: [
    ['', '端末の文字'],
    ['Zen Kaku Gothic New', 'すっきり'],
    ['Noto Sans JP', '標準'],
    ['BIZ UDPGothic', '読みやすさ重視'],
    ['M PLUS 1p', 'モダン'],
    ['M PLUS Rounded 1c', '丸文字'],
    ['Noto Serif JP', '明朝'],
  ],
};
const googleFontUrl = (l, t) =>
  'https://fonts.googleapis.com/css2?' +
  [...new Set(l.filter(f => f in FONT_QUERY))]
    .map(f => 'family=' + f.replace(/ /g, '+') + FONT_QUERY[f])
    .join('&') +
  (t ? '&text=' + encodeURIComponent([...new Set(t)].join('')) : '') +
  '&display=swap';
let currentLook = '',
  appliedLookKey = '';
const presetConfig = k => ({ bgc: '#ffffff', ital: false, ...(PRESET_CONFIG[k] || PRESET_CONFIG.tartan) });
/* 色の計算：どんな色を選んでも文字が読める明るさに合わせる */
const hexToRgb = x => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
const rgbToHex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const mixColor = (a, b, t) => {
  const p = hexToRgb(a),
    q = hexToRgb(b);
  return rgbToHex(p.map((v, i) => v + (q[i] - v) * t));
};
const luminance = x => {
  const [r, g, b] = hexToRgb(x).map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const readableOn = c => (contrast('#ffffff', c) >= contrast('#111111', c) ? '#ffffff' : '#111111');
const fitContrast = (c, bg, m) => {
  const t = readableOn(bg);
  let x = c;
  for (let i = 1; i <= 20 && contrast(x, bg) < m; i++) x = mixColor(c, t, i / 20);
  return x;
};
const validColor = (x, d) => (/^#[0-9a-f]{6}$/i.test(x) ? x : d);
const STRIPE_NAMES = {
  none: 'なし',
  one: '1本線',
  three: '3本線',
  thin: '細い2本線',
  diag: '斜めライン',
  block: '3色ブロック',
};
const RADIUS_CHOICES = [
  [0, 0, '四角'],
  [4, 4, '少し丸い'],
  [14, 8, '丸い'],
  [20, 999, 'とても丸い'],
];
/* 色の淡さ：選んだ色を白（暗い背景では背景の色）に寄せる */
const PALE_CHOICES = [
  [0, 'そのまま'],
  [1, '淡く'],
  [2, 'もっと淡く'],
];
/* 透明感：カード・帯・下のバーの透け具合と、背景ににじむ色の強さ */
const GLASS_CHOICES = [
  [0, 'なし'],
  [1, '少し'],
  [2, '透ける'],
  [3, 'とても透ける'],
];
const GLASS_LEVELS = [
  { pane: 1, band: 1, mist: 0 },
  { pane: 0.72, band: 0.82, mist: 0.4 },
  { pane: 0.52, band: 0.62, mist: 0.6 },
  { pane: 0.34, band: 0.42, mist: 0.8 },
];
/* 淡い色の候補。色を1つずつ作らなくても、押すだけで選べる */
const PALE_SWATCHES = {
  track: [
    '#f9d3df',
    '#fbd8c6',
    '#fbeab8',
    '#dff0c4',
    '#c6ecdd',
    '#c5e9f0',
    '#c9dff8',
    '#d4d6f8',
    '#e2d3f6',
    '#f3d0ee',
    '#e6e0d8',
    '#dbe2ea',
  ],
  act: [
    '#ec9ab5',
    '#f2a98a',
    '#e8c765',
    '#a9cd7c',
    '#7fcbb0',
    '#7ac4d3',
    '#8bb8ea',
    '#a0a5ea',
    '#b89ae6',
    '#d995d0',
    '#b9a994',
    '#96a9bf',
  ],
  mist: [
    '#fde3ea',
    '#ffe5d6',
    '#fff3cd',
    '#e9f6d6',
    '#d8f4ea',
    '#d8f2f7',
    '#dcebfc',
    '#e3e4fc',
    '#ede2fb',
    '#f9e0f5',
    '#f3eee7',
    '#e9eef4',
  ],
};
const rgba = (c, a) => `rgba(${hexToRgb(c).join(',')},${a})`;
/* ボタンの色が中間の明るさで、白い字も黒い字も読みにくいときは、少しだけ明るさをずらす */
const clearFill = (c, on) => {
  const text = readableOn(c),
    away = text === '#ffffff' ? '#000000' : '#ffffff';
  let x = c;
  for (let i = 1; on && i <= 10 && contrast(text, x) < 4.6; i++) x = mixColor(c, away, i / 20);
  return x;
};
/* iPhoneの時計や電池は白い字で出るので、その後ろだけは白が読める濃さにする */
const capColor = (c, toward) => {
  let x = c;
  for (let i = 1; i <= 20 && contrast('#ffffff', x) < 3.4; i++) x = mixColor(c, toward, i / 20);
  return x;
};
const level = (list, x) => list[+x] || list[0];
function lookVariables(c) {
  const glass = level(GLASS_LEVELS, c.glass),
    isGlass = glass.pane < 1,
    paleness = [0, 0.35, 0.62][+c.pale] || 0,
    L = validColor(c.line, '#c8202f'),
    set = bg => {
      const dark = readableOn(bg) === '#ffffff',
        pale = x => mixColor(x, dark ? bg : '#ffffff', paleness),
        track = pale(validColor(c.track, '#14284f')),
        soften = isGlass || paleness > 0,
        fill = clearFill(pale(validColor(c.act, '#bd1e2d')), soften),
        mist = validColor(c.mist, fill),
        inkBase = dark ? '#f3f4f6' : soften ? '#2a2f3d' : '#15171c',
        // 背景ににじませる色。濃い色を選んだときは、文字が読める薄さまで弱める
        tint = (color, strength) => {
          let x = bg;
          for (let t = strength; t > 0; t -= 0.05) {
            x = mixColor(bg, color, t);
            if (contrast(inkBase, x) >= 8) return x;
          }
          return bg;
        },
        // にじませる3色。透明感がなければ、ただの1色
        page = [tint(track, glass.mist * (dark ? 0.55 : 1)), bg, tint(mist, glass.mist * (dark ? 0.4 : 1))],
        // 透けた面の上でも読めるように、背景の中で一番読みにくい色に合わせる
        // 暗い背景では、透けたカードの上（白が重なって少し明るい）も候補に入れる
        surfaces = dark ? page.flatMap(x => [x, mixColor(x, '#ffffff', 0.17)]) : page,
        worst = [...surfaces].sort((x, y) => contrast(inkBase, x) - contrast(inkBase, y))[0],
        ink = fitContrast(inkBase, worst, 8),
        act = fitContrast(fill, worst, 4.6),
        sub = fitContrast(mixColor(ink, bg, 0.38), worst, 4.6);
      // 帯：透かした色の上で文字が読めなければ、読めるまで濃くする
      let alpha = glass.band,
        chalk,
        under;
      do {
        under = page.map(x => mixColor(x, track, alpha));
        const light = Math.min(...under.map(x => contrast('#ffffff', x))),
          deep = Math.min(...under.map(x => contrast(isGlass ? '#1d2130' : '#111111', x)));
        chalk = light >= deep ? '#ffffff' : isGlass ? '#1d2130' : '#111111';
        if (Math.max(light, deep) >= 4.6) break;
        alpha += 0.05;
      } while (alpha < 1);
      alpha = Math.min(1, alpha);
      const solid = isGlass ? mixColor(page[0], track, alpha) : track;
      return {
        bg,
        ink,
        sub,
        line: isGlass ? rgba(mixColor(ink, fill, 0.35), 0.18) : mixColor(ink, bg, 0.82),
        soft: isGlass
          ? rgba(dark ? '#ffffff' : mixColor('#ffffff', track, 0.12), dark ? 0.09 : glass.pane * 0.9)
          : dark
            ? mixColor(bg, '#ffffff', 0.07)
            : mixColor(bg, track, 0.06),
        act,
        onact: readableOn(act),
        fill,
        onfill: readableOn(fill),
        g1: page[0],
        g2: page[1],
        g3: page[2],
        pane: isGlass ? rgba(dark ? '#ffffff' : '#ffffff', dark ? 0.07 : glass.pane) : bg,
        float: isGlass ? rgba(mixColor(bg, dark ? '#ffffff' : page[2], 0.12), 0.8) : bg,
        band: isGlass ? rgba(track, Math.round(alpha * 100) / 100) : track,
        on: soften ? fill : ink,
        onon: soften ? readableOn(fill) : bg,
        track: solid,
        chalk,
        cap: capColor(solid, dark ? '#1a1626' : act),
        hs: fitContrast(mixColor(chalk, solid, 0.16), solid, 4.6),
        gold: fitContrast(validColor(c.gold, '#ffc93c'), solid, 2.4),
      };
    },
    B = {
      auto: ['#ffffff', '#12151b'],
      white: ['#ffffff'],
      cream: ['#fbf6e9'],
      gray: ['#eceff3'],
      black: ['#101114'],
      free: [validColor(c.bgc, '#ffffff')],
    }[c.bg] || ['#ffffff'],
    P = B.map(set),
    o = {},
    R = RADIUS_CHOICES[c.r] || RADIUS_CHOICES[1],
    fam = (f, x) => (f in FONT_QUERY ? `"${f}",` : '') + x;
  for (const k in P[0]) o['--' + k] = P[1] ? `light-dark(${P[0][k]},${P[1][k]})` : P[0][k];
  Object.assign(o, {
    '--page': isGlass ? 'linear-gradient(165deg,var(--g1),var(--g2) 48%,var(--g3))' : 'none',
    '--blur': isGlass ? 'blur(18px) saturate(1.4)' : 'none',
    '--num': fam(c.num, '"Hiragino Sans",sans-serif'),
    '--hd': fam(c.hd, '"Hiragino Sans","Noto Sans JP",sans-serif'),
    '--body': fam(c.body, '"Hiragino Sans","Noto Sans JP",sans-serif'),
    '--hw': isGlass ? '700' : '800',
    '--r': R[0] + 'px',
    '--br': R[1] + 'px',
    '--ns': c.ital ? 'italic' : 'normal',
    '--sh': { none: '0px', one: '6px', thin: '8px' }[c.st] || '14px',
    '--stripe':
      {
        one: `linear-gradient(${L},${L})`,
        three: `linear-gradient(${L} 0 5px,#ffffff 5px 9px,${L} 9px)`,
        thin: `linear-gradient(${L} 0 2px,transparent 2px 6px,${L} 6px)`,
        diag: `repeating-linear-gradient(-60deg,${L} 0 14px,${P[0].track} 14px 22px)`,
        block: `linear-gradient(90deg,${L} 0 34%,${P[0].chalk} 34% 67%,${validColor(c.act, L)} 67%)`,
      }[c.st] || 'none',
    'color-scheme': P[1] ? '' : readableOn(B[0]) === '#ffffff' ? 'dark' : 'light',
  });
  return o;
}
const LOOK_VARIABLE_NAMES = Object.keys(lookVariables(presetConfig('tartan')));
function applyLook(k) {
  const E = document.documentElement,
    cu = /^c:/.test(k || '');
  let c = null;
  if (cu) {
    c = store.looks[k.slice(2)];
    if (!c)
      try {
        const x = JSON.parse(localStorage.getItem('sprint-lookc'));
        if (x?.k === k) c = x.c;
      } catch (err) {
        logError('skin', err);
      }
  }
  if (!c) {
    if (!PRESET_CONFIG[k]) k = 'tartan';
    c = presetConfig(k);
  }
  const j = k + JSON.stringify(c);
  if (j === appliedLookKey) return;
  appliedLookKey = j;
  currentLook = k;
  LOOK_VARIABLE_NAMES.forEach(v => E.style.removeProperty(v));
  E.dataset.skin = 'custom';
  const v = lookVariables(c);
  LOOK_VARIABLE_NAMES.forEach(x => v[x] && E.style.setProperty(x, v[x]));
  const u = googleFontUrl([c.num, c.hd, c.body]);
  if (/family=/.test(u) && byId('font').href !== u) byId('font').href = u;
  try {
    localStorage.setItem('sprint-look', k);
    if (cu) localStorage.setItem('sprint-lookc', JSON.stringify({ k, c }));
  } catch (err) {
    logError('skin', err);
  }
  const m = document.querySelector('meta[name=theme-color]');
  if (m)
    m.content =
      getComputedStyle(E)
        .getPropertyValue('--track')
        .match(/#\w{6}/)?.[0] || '#14284f';
}
/* 見本用のフォントは、見本に出る文字だけを読み込んで通信を抑える */
const loadedFontPreviews = new Set();
const loadFontPreview = u => {
  if (loadedFontPreviews.has(u)) return;
  loadedFontPreviews.add(u);
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.crossOrigin = 'anonymous';
  l.href = u;
  document.head.insertBefore(l, document.head.contains(byId('font')) ? byId('font') : null);
};
let editingLookId = null,
  lookSaveTimer = 0;
function drawDesigner() {
  const e = byId('dsg'),
    c = editingLookId && store.looks[editingLookId];
  if (!c) {
    setHtml(e, '');
    editingLookId = null;
    return;
  }
  loadFontPreview(
    googleFontUrl(
      Object.keys(FONT_QUERY),
      '0123456789.今日の記録' +
        Object.values(FONT_CHOICES)
          .flat()
          .map(x => x[1])
          .join(''),
    ),
  );
  const col = (k, t) =>
      `<label class="sw"><input type="color" data-lookcolor="${k}" value="${validColor(c[k], '#ffffff')}">${t}</label>`,
    swatches = k =>
      `<div class="chips sws">${PALE_SWATCHES[k].map(x => `<button data-lookset="${k}/${x}" aria-pressed="${c[k] === x}" aria-label="${x}" style="background:${x}"></button>`).join('')}</div>`,
    seg = (k, l) =>
      `<div class="seg">${l.map(([v, t, st]) => `<button data-lookset="${k}/${v}" aria-pressed="${String(c[k] ?? (k === 'pale' || k === 'glass' ? 0 : '')) === String(v)}"${st ? ` style="${st}"` : ''}>${t}</button>`).join('')}</div>`,
    ff = (k, pre) =>
      seg(
        k,
        FONT_CHOICES[k].map(([f, t]) => [
          f,
          pre + t,
          f ? `font-family:'${f}',sans-serif;font-weight:700` : '',
        ]),
      );
  setHtml(
    e,
    `<div class="fold"><label>名前<input data-lookname value="${escapeHtml(c.name)}" autocomplete="off"></label><h3 style="margin:16px 0 8px">色</h3><div class="g">${col('track', '帯・メイン')}${col('act', 'ボタン')}${col('gold', '目印')}${col('line', 'ライン')}</div>
 <h3 class="sec18">淡い色から選ぶ</h3><p class="s m0">帯・メイン</p>${swatches('track')}<p class="s m0">ボタン</p>${swatches('act')}
 <h3 class="sec18">色の淡さ</h3>${seg('pale', PALE_CHOICES)}
 <h3 class="sec18">透明感</h3>${seg('glass', GLASS_CHOICES)}${+c.glass ? `<p class="s up8 m0">背景ににじむ色</p>${swatches('mist')}<div>${col('mist', '自由に決める')}</div>` : ''}
 <h3 class="sec18">背景</h3>${seg('bg', [
   ['auto', '端末に合わせる'],
   ['white', '白'],
   ['cream', 'クリーム'],
   ['gray', 'グレー'],
   ['black', '黒'],
   ['free', '自由な色'],
 ])}${c.bg === 'free' ? `<div class="up8">${col('bgc', '背景の色')}</div>` : ''}
 <h3 class="sec18">数字の書体</h3>${ff('num', '7.66 ')}<div class="seg up8"><button data-lookset="ital/${c.ital ? '' : '1'}" aria-pressed="${!!c.ital}">数字を斜めにする</button></div>
 <h3 class="sec18">見出しの書体</h3>${ff('hd', '')}<h3 class="sec18">本文の書体</h3>${ff('body', '')}
 <h3 class="sec18">角の形</h3>${seg(
   'r',
   RADIUS_CHOICES.map((x, i) => [i, x[2]]),
 )}<h3 class="sec18">ライン</h3>${seg('st', Object.entries(STRIPE_NAMES))}
 <div class="row sp up18"><button class="go" data-act="donelook">できた</button><button class="txt" data-lookremove="${editingLookId}">このデザインを削除</button></div></div>`,
  );
}
const updateLook = (o, redraw) => {
  const c = { ...store.looks[editingLookId], ...o };
  saveDoc('looks', editingLookId, c);
  applyLook('c:' + editingLookId);
  if (redraw) drawDesigner();
};
document.addEventListener('input', e => {
  const k = e.target.dataset?.lookcolor;
  if (k && editingLookId) {
    store.looks[editingLookId] = { ...store.looks[editingLookId], [k]: e.target.value };
    applyLook('c:' + editingLookId);
    clearTimeout(lookSaveTimer);
    lookSaveTimer = setTimeout(() => editingLookId && updateLook({}), 500);
  }
});
document.addEventListener('change', e => {
  if (e.target.dataset?.lookname != null && editingLookId)
    updateLook({ name: e.target.value.trim() || '自分のデザイン' });
});
function drawSettings() {
  const my = listDocs('looks').sort((a, b) => b.at - a.at),
    J = JSON.stringify(store).length;
  byId('dsize').textContent =
    `記録の大きさ：約${J < 1024 ? 1 : Math.round(J / 1024)}KB（動画は含みません）${store.settings.main?.bk ? '　最後の書き出し：' + formatDate(store.settings.main.bk) : ''}`;
  if (!byId('dsg').firstChild && editingLookId) drawDesigner();
  loadFontPreview(
    googleFontUrl(
      DESIGN_PRESETS.flatMap(x => [x[4].num, x[4].hd]),
      '7.66' + DESIGN_PRESETS.map(x => x[1]).join(''),
    ),
  );
  const card = (k, n, c, ds, bt) =>
      `<div><button class="skin" data-skin="custom" data-lookuse="${k}" aria-pressed="${currentLook === k}" style="${escapeHtml(
        Object.entries(lookVariables(c))
          .filter(x => x[1])
          .map(x => x.join(':'))
          .join(';'),
      )}"><span class="a"><b style="font-style:var(--ns)">7.66</b><svg viewBox="0 0 120 52" aria-hidden="true"><path d="M6 44L40 28L74 32L110 10" fill="none" stroke="var(--chalk)" stroke-width="3"/><circle cx="110" cy="10" r="6" fill="var(--gold)"/></svg></span><span class="st"></span><span class="b"><span class="nm">${escapeHtml(n)}</span>　<i>${currentLook === k ? '使用中' : '使う'}</i>${ds ? `<br>${ds}` : ''}</span></button><div class="row" style="margin:-8px 0 14px">${bt}</div></div>`,
    hx = store.settings.main?.skX || [];
  let g = '';
  setHtml(
    byId('skins'),
    (my.length
      ? '<h3 style="margin:22px 0 10px">自分のデザイン</h3>' +
        my
          .map(c =>
            card(
              'c:' + c.id,
              c.name,
              c,
              '',
              `<button class="txt" data-lookedit="${c.id}">編集</button><button class="txt" data-lookcopy="c:${c.id}">複製</button><button class="txt" data-lookremove="${c.id}">削除</button>`,
            ),
          )
          .join('')
      : '') +
      DESIGN_PRESETS.filter(x => !hx.includes(x[0]))
        .map(x => {
          const t = x[3] !== g ? `<h3 style="margin:22px 0 10px">${(g = x[3])}</h3>` : '';
          return (
            t +
            card(
              x[0],
              x[1],
              presetConfig(x[0]),
              x[2],
              `<button class="txt" data-lookcopy="${x[0]}">これを元に作る</button><button class="txt" data-presethide="${x[0]}">削除</button>`,
            )
          );
        })
        .join('') +
      (hx.length ? '<button class="txt" data-act="skback">消した見本を戻す</button>' : ''),
  );
  const m = helpMode();
  setHtml(
    byId('hset'),
    [
      ['on', '表示する'],
      ['mini', '「？」だけ残す'],
      ['off', '出さない'],
    ]
      .map(x => `<button data-helpmode="${x[0]}" aria-pressed="${m === x[0]}">${x[1]}</button>`)
      .join(''),
  );
}
function newLook(k) {
  const id = newId(),
    cu = /^c:/.test(k),
    b = cu ? store.looks[k.slice(2)] : presetConfig(k),
    n = listDocs('looks').length + 1;
  saveDoc('looks', id, {
    ...b,
    name: cu ? b.name + ' 2' : '自分のデザイン' + (n > 1 ? n : ''),
    at: Date.now(),
  }).then(r => {
    if (!r) return;
    editingLookId = id;
    saveSettings({ look: 'c:' + id });
    applyLook('c:' + id);
    drawDesigner();
    byId('dsg').scrollIntoView();
  });
}
ACTIONS.newlook = () => newLook(currentLook);
ACTIONS.donelook = () => {
  editingLookId = null;
  drawDesigner();
  showToast('デザインを保存しました');
};

addView('set', { draw: drawSettings });
onClick('lookset', v => {
  const i = v.indexOf('/'),
    k = v.slice(0, i),
    x = v.slice(i + 1);
  updateLook({ [k]: ['r', 'pale', 'glass'].includes(k) ? +x : k === 'ital' ? !!x : x }, 1);
});
onClick('lookcopy', newLook);
onClick('lookedit', id => {
  editingLookId = id;
  saveSettings({ look: 'c:' + id });
  applyLook('c:' + id);
  drawDesigner();
  byId('dsg').scrollIntoView();
});
onClick('lookremove', id =>
  deleteWithUndo(() => {
    clearTimeout(lookSaveTimer);
    if (editingLookId === id) editingLookId = null;
    if (currentLook === 'c:' + id) {
      saveSettings({ look: 'tartan' });
      applyLook('tartan');
    }
    deleteDoc('looks', id);
    drawDesigner();
  }),
);
onClick('presethide', k =>
  deleteWithUndo(() => saveSettings({ skX: [...(store.settings.main?.skX || []), k] })),
);
onClick('lookuse', k => {
  applyLook(k);
  saveSettings({ look: k });
  editingLookId = null;
  drawDesigner();
  drawSettings();
});

fileReady('look.js', '2026-12-22i');
