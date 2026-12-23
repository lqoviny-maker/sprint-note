'use strict';
/* look.js
 * デザイン：見本の切り替え、色の計算、設定画面
 */
const PRESET_CONFIG = Object.fromEntries(DESIGN_PRESETS.map(x => [x[0], x[4]]));
/* 見本で使う書体。見本を足して新しい書体を使うときは、ここにも足す */
const FONT_QUERY = {
  'Barlow Condensed': ':ital,wght@0,700;1,700',
  'Saira Semi Condensed': ':wght@700',
  Orbitron: ':wght@700',
  'Zen Kaku Gothic New': ':wght@400;500;700;900',
  'M PLUS 1p': ':wght@400;500;700;800',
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
const presetConfig = k => ({ bgc: '#ffffff', ital: false, ...(PRESET_CONFIG[k] || PRESET_CONFIG.simple) });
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
/* 角の丸み：カード、ボタン */
const RADIUS_CHOICES = [
  [0, 0],
  [4, 4],
  [14, 8],
  [20, 999],
];
/* 透明感：カード・帯・下のバーの透け具合と、背景ににじむ色の強さ */
const GLASS_LEVELS = [
  { pane: 1, band: 1, mist: 0 },
  { pane: 0.72, band: 0.82, mist: 0.4 },
  { pane: 0.52, band: 0.62, mist: 0.6 },
  { pane: 0.34, band: 0.42, mist: 0.8 },
];
const rgba = (c, a) => `rgba(${hexToRgb(c).join(',')},${a})`;
/* ボタンの色が中間の明るさで、白い字も黒い字も読みにくいときは、少しだけ明るさをずらす */
const clearFill = (c, on) => {
  const text = readableOn(c),
    away = text === '#ffffff' ? '#000000' : '#ffffff';
  let x = c;
  for (let i = 1; on && i <= 10 && contrast(text, x) < 4.6; i++) x = mixColor(c, away, i / 20);
  return x;
};
const level = (list, x) => list[+x] || list[0];
const darkScheme = matchMedia('(prefers-color-scheme: dark)');
function lookVariables(c) {
  const glass = level(GLASS_LEVELS, c.glass),
    isGlass = glass.pane < 1,
    set = bg => {
      const dark = readableOn(bg) === '#ffffff',
        track = validColor(c.track, '#14284f'),
        fill = clearFill(validColor(c.act, '#bd1e2d'), isGlass),
        mist = validColor(c.mist, fill),
        inkBase = dark ? '#f3f4f6' : isGlass ? '#2a2f3d' : '#15171c',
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
        // 入力欄の枠：背景との差を3倍以上にして、屋外でも見つけられるようにする
        edge: fitContrast(mixColor(ink, bg, 0.5), worst, 3.2),
        line: isGlass ? rgba(mixColor(ink, fill, 0.35), 0.18) : mixColor(ink, bg, 0.82),
        soft: isGlass
          ? rgba(dark ? '#ffffff' : mixColor('#ffffff', track, 0.12), dark ? 0.09 : glass.pane * 0.9)
          : dark
            ? mixColor(bg, '#ffffff', 0.12)
            : mixColor(bg, ink, 0.1),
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
        track: solid,
        chalk,
        cap: page[0],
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
  // 明るい・暗いの2組があるときは、端末の設定に合うほうを使う
  const use = P[1] && darkScheme.matches ? P[1] : P[0];
  for (const k in use) o['--' + k] = use[k];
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
    'color-scheme': readableOn(use.bg) === '#ffffff' ? 'dark' : 'light',
  });
  return o;
}
const LOOK_VARIABLE_NAMES = Object.keys(lookVariables(presetConfig('simple')));
function applyLook(k) {
  const E = document.documentElement;
  if (!PRESET_CONFIG[k]) k = 'simple';
  if (k === appliedLookKey) return;
  appliedLookKey = currentLook = k;
  E.dataset.skin = 'custom';
  const c = presetConfig(k),
    v = lookVariables(c);
  LOOK_VARIABLE_NAMES.forEach(x =>
    v[x] ? E.style.setProperty(x, v[x]) : E.style.removeProperty(x),
  );
  const u = googleFontUrl([c.num, c.hd, c.body]);
  if (/family=/.test(u) && byId('font').href !== u) byId('font').href = u;
  try {
    localStorage.setItem(APP_KEY + '-look', k);
  } catch (err) {
    logError('skin', err);
  }
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = getComputedStyle(document.body).backgroundColor;
}
/* 見本の丸に出す、背景とボタンの色 */
const lookColors = c => ({
  bg: { white: '#ffffff', black: '#101114', free: c.bgc }[c.bg] || '#ffffff',
  fill: c.act,
});
darkScheme.addEventListener('change', () => {
  appliedLookKey = '';
  applyLook(currentLook);
});
function drawSettings() {
  const J = JSON.stringify(store).length;
  byId('dsize').textContent =
    `記録の大きさ：約${J < 1024 ? 1 : Math.round(J / 1024)}KB（動画は含みません）${store.settings.main?.bk ? '　最後の書き出し：' + formatDate(store.settings.main.bk) : ''}`;
  setHtml(
    byId('feat'),
    FEATURES.map(
      ([k, name, about]) =>
        `<div class="item"><label class="chk"><input type="checkbox" data-feature="${k}" ${isFeatureOn(k) ? 'checked' : ''}><span class="m0"><b>${name}</b><br><span class="s">${about}</span></span></label></div>`,
    ).join(''),
  );
  setHtml(
    byId('skins'),
    DESIGN_PRESETS.map(([k, name, about, , c]) => {
      const { bg, fill } = lookColors(c);
      return `<button class="skin" data-lookuse="${k}" aria-pressed="${currentLook === k}"><i style="background:linear-gradient(135deg,${bg} 50%,${fill} 50%)"></i><span><b>${name}</b><br><span class="s">${about}</span></span></button>`;
    }).join(''),
  );
  setHtml(
    byId('sunset'),
    [
      ['', 'ふつう'],
      ['1', '屋外表示'],
    ]
      .map(x => `<button data-sun="${x[0]}" aria-pressed="${!!store.settings.main?.sun === !!x[0]}">${x[1]}</button>`)
      .join(''),
  );
  setHtml(
    byId('hset'),
    [
      ['on', '表示する'],
      ['off', '出さない'],
    ]
      .map(x => `<button data-helpmode="${x[0]}" aria-pressed="${helpMode() === x[0]}">${x[1]}</button>`)
      .join(''),
  );
}
addView('set', { draw: drawSettings });
onClick('lookuse', k => {
  applyLook(k);
  saveSettings({ look: k });
});
onClick('sun', x => saveSettings({ sun: !!x }));
/* 隠しても、記録した中身は消えない */
onChange('feature', (k, el) => {
  saveSettings({ feat: { ...store.settings.main?.feat, [k]: el.checked } });
});

fileReady('look.js', '1.12');
