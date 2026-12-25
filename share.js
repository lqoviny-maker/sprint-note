'use strict';
/* share.js
 * メニューを取り出す：前の日のメニュー、メニュー一覧表、作ったメニューを、文章でコピーするか1枚の写真で保存する
 * チーム練習は、全部の組の分を出す（部員に送るため）
 * 載せるのはメニューだけ。タイム、調子、メモ、振り返りは入れない
 */
/* key：'d/日付' その日の練習、's/番号' メニュー一覧表、'p/番号' 前の版で作ったメニュー、'c/日付' チーム練習 → { title, sub, rows, note }。なければ null */
function menuSource(key) {
  const at = key.indexOf('/'),
    kind = key.slice(0, at),
    id = key.slice(at + 1);
  if (kind === 's') {
    const t = store.sets[id];
    return t?.items.length ? { title: t.name, sub: '', rows: t.items, note: t.memo || '' } : null;
  }
  if (kind === 't') {
    const t = PRESET_TEMPLATES[id];
    return t ? { title: t.name, sub: '', rows: templateItems(t), note: '' } : null;
  }
  if (kind === 'p') {
    const p = store.plans[id] && planOf(id);
    return p?.items.length
      ? { title: `${shortDate(p.date)}のメニュー`, sub: [p.time && p.time + ' 集合', p.place, p.aim && 'ねらい：' + p.aim].filter(Boolean).join('　'), rows: p.items, note: p.note || '' }
      : null;
  }
  if (kind === 'c') {
    const c = clubOf(id),
      slot = clubSlotsOf(id)[0],
      parts = clubMenus(c).map(([g, t]) => [g, parsePlan(t), t]);
    return parts.length
      ? {
          title: `${shortDate(id)}の練習メニュー`,
          sub: slot ? [slot.start + ' 集合', slot.place].filter(Boolean).join('　') : '',
          rows: parts.flatMap(([g, l]) => l.flatMap(b => b.items.map(m => ({ ...m, g: g || m.g })))),
          note: parts.map(([, l, t]) => (l.length ? l.map(b => b.note).filter(Boolean).join('\n') : t)).filter(Boolean).join('\n'),
          text: clubSendText(id),
        }
      : null;
  }
  const rows = sessionOf(id).items.filter(m => !m.hide),
    // チーム練習に書いてあって、まだ種目に入れていない分も載せる
    club = isFeatureOn('club') && !rows.some(m => m.src === 'club' || m.from === 'club') ? clubReaderRows(id) : null,
    all = [...rows, ...(club?.rows || [])],
    note = club?.note || '';
  return all.length || note.trim() ? { title: `${shortDate(id)}のメニュー`, sub: '', rows: all, note, day: id } : null;
}
/* 文章にも写真にも同じ並びで使う。['h' 欄 | 'g' 組 | 'm' 種目, …] */
function menuLines(s) {
  const out = [],
    solo = onlyMain(s.rows);
  for (const [, t, l] of bySection(s.rows.map(m => [m]))) {
    if (!solo) out.push(['h', t]);
    // 「ドリル」とだけ書いた日は、見出しだけにする
    if (!solo && l.length === 1 && l[0][0].name === t && !l[0][0].detail && !l[0][0].note && !l[0][0].g) continue;
    // 組の順番は、書いてあった順のまま。組のあとに全員の種目があれば「共通」と書く
    let group = '';
    for (const [m] of l) {
      if ((m.g || '') !== group) {
        group = m.g || '';
        out.push(['g', group || '共通']);
      }
      out.push(['m', planTitle(m) === m.detail ? '' : m.name, m.detail, m.note || '']);
    }
  }
  return out;
}
const menuAsText = s =>
  s.text ||
  [
    [s.title, s.sub].filter(Boolean).join('\n'),
    menuLines(s)
      .map(([k, a, b, note], i) =>
        k === 'h'
          ? `${i ? '\n' : ''}■${a}`
          : k === 'g'
            ? `▼${a}`
            : `・${[a, b].filter(Boolean).join('　')}${note ? note.split('\n').filter(Boolean).map(x => '\n　※' + x).join('') : ''}`,
      )
      .join('\n'),
    s.note.trim() && s.note.trim().split('\n').map(x => '※' + x.replace(/^※/, '')).join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');

/* 1枚の写真にする。長さは中身に合わせる */
async function menuImage(s) {
  await document.fonts?.ready;
  const W = 1080,
    M = 76,
    family = getComputedStyle(document.body).fontFamily,
    accent = getComputedStyle(document.documentElement).getPropertyValue('--act').trim().match(/^#\w{6}$/)?.[0] || '#6d3fd6',
    c = document.createElement('canvas'),
    x = c.getContext('2d'),
    ops = [];
  let y = M;
  const font = (size, bold) => `${bold ? 700 : 400} ${size}px ${family}`,
    put = (text, size, { bold, color = '#15171c', left = 0, gap = 0, lead = 1.42 } = {}) => {
      if (!text) return;
      x.font = font(size, bold);
      const width = W - M * 2 - left;
      for (const part of String(text).split('\n')) {
        // できるだけ、すき間の所で折り返す
        let line = '';
        const lines = [];
        for (const word of part.split(/(?<=[\s　])/)) {
          if (line && x.measureText((line + word).trimEnd()).width > width) {
            lines.push(line);
            line = '';
          }
          for (const ch of word) {
            if (line && x.measureText(line + ch).width > width) {
              lines.push(line);
              line = '';
            }
            line += ch;
          }
        }
        lines.push(line);
        for (const t of lines) {
          ops.push([t.trim(), M + left, y, font(size, bold), color]);
          y += Math.round(size * lead);
        }
      }
      y += gap;
    };
  put(s.title, 60, { bold: true, gap: s.sub ? 4 : 0 });
  put(s.sub, 36, { color: '#5d5e65' });
  y += 22;
  ops.push(['', M, y, '', accent]);
  y += 42;
  let first = true;
  for (const [k, a, b, note] of menuLines(s)) {
    if (k === 'h') {
      if (!first) y += 26;
      put(a, 40, { bold: true, color: accent, gap: 10 });
    } else if (k === 'g') {
      y += 8;
      put(a, 42, { bold: true, gap: 6 });
    } else {
      put(a || b, 50, { bold: true });
      if (a) put(b, 46);
      put(note, 36, { color: '#5d5e65' });
      y += 28;
    }
    first = false;
  }
  if (s.note.trim()) {
    y += 14;
    put(s.note.trim(), 38, { color: '#5d5e65' });
  }
  // iPhoneで作れる大きさに収める
  const height = Math.max(y + M - 20, 540),
    scale = Math.min(1, 15000 / height, Math.sqrt(15e6 / (W * height)));
  c.width = Math.round(W * scale);
  c.height = Math.round(height * scale);
  x.scale(scale, scale);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, W, height);
  x.textBaseline = 'top';
  for (const [t, left, top, f, color] of ops) {
    x.fillStyle = color;
    if (!t) x.fillRect(left, top, W - M * 2, 5);
    else {
      x.font = f;
      x.fillText(t, left, top);
    }
  }
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  if (!blob) throw Error('写真を作れない');
  return blob;
}

/* ---- 画面 ---- */
const savedMenuDays = () =>
  [...new Set([...Object.keys(store.sessions), ...(isFeatureOn('club') ? Object.keys(store.club) : [])])]
    .filter(d => menuSource('d/' + d))
    .sort()
    .reverse();
let menuPictureUrl = '';
const freePicture = () => {
  URL.revokeObjectURL(menuPictureUrl);
  menuPictureUrl = '';
};
dialogEl.addEventListener('close', freePicture);
function openMenuShare(key) {
  const team = key.startsWith('c/'),
    day = team || key.startsWith('d/') ? key.slice(2) : '',
    s = menuSource(key),
    into = currentView === 'menu' ? currentDay : todayISO(),
    row = (k, t, sub) =>
      `<div class="item row shrow"><button class="shpick" data-menushare="${escapeHtml(k)}" ${k === key ? 'aria-current="true"' : ''}><b>${escapeHtml(t)}</b><span class="s clamp">${escapeHtml(sub)}</span></button><button data-menucopy="${escapeHtml(k)}" aria-label="${escapeHtml(t)}をコピー">コピー</button></div>`,
    brief = src => src.rows.map(m => m.name).join('、') || src.note,
    list = (title, keys, name) =>
      keys.length ? `<h3 class="up18">${title}</h3>${keys.map(k => [k, menuSource(k)]).filter(x => x[1]).map(([k, src]) => row(k, name(src), brief(src))).join('')}` : '',
    days = savedMenuDays();
  freePicture();
  openDialog(
    dialogHead('コピー・写真で保存') +
      `<label class="up12">日にちを選ぶ<input type="date" id="shday" value="${day}"></label>
 ${
   s
     ? `<div class="row two2 up12"><button class="go" id="shimg" disabled>写真を作っています</button><button data-menucopy="${escapeHtml(key)}">文章をコピー</button></div><p class="s up8 m0" id="shsay" role="status">開いた画面で「画像を保存」を選ぶと、写真アプリに入ります。開かないときは、下の写真を長押しして「写真に保存」を押してください。</p><div class="shpic"><img id="shpic" alt="${escapeHtml(menuAsText(s))}" hidden></div>${key.startsWith('p/') ? `<button class="w100 up10" data-planclub="${key.slice(2)}">その日のチーム練習に入れる</button>` : ''}${s.rows.length && !team && day !== into ? `<button class="w100 up10" id="shuse">${into === todayISO() ? '今日' : shortDate(into)}の練習に入れる</button>` : ''}`
     : `<p class="empty up12">${day ? shortDate(day) + 'のメニューはありません。' : 'メニューが見つかりません。'}</p>`
 }
 ${list('前のメニュー', days.slice(0, 30).map(d => 'd/' + d), src => src.title.replace('のメニュー', ''))}
 ${list('メニュー一覧表', sortedSets().map(t => 's/' + t.id), src => src.title)}
 ${listDocs('plans').length ? list('作ったメニュー', listDocs('plans').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30).map(p => 'p/' + p.id), src => src.title) : ''}`,
  );
  byId('shday').onchange = e => e.target.value && openMenuShare((team ? 'c/' : 'd/') + e.target.value);
  if (!s) return;
  if (byId('shuse'))
    byId('shuse').onclick = async () => {
      if (!(await updateSession(into, { items: [...sessionOf(into).items, ...sameKind(into, freshItems(s.rows))] }))) return;
      dialogEl.close();
      currentDay = into;
      activeTabs.menu = 'day';
      showView('menu', 1);
      showToast(`${shortDate(into)}に入れました`);
    };
  const button = byId('shimg'),
    picture = byId('shpic');
  // 先に作っておき、押したらすぐ保存の画面を出す（iPhoneは、押してから時間がたつと開けない）
  menuImage(s).then(
    blob => {
      if (!button.isConnected) return;
      menuPictureUrl = URL.createObjectURL(blob);
      picture.src = menuPictureUrl;
      picture.hidden = false;
      button.disabled = false;
      button.textContent = '写真を保存・送る';
      const file = new File([blob], `menu-${day || todayISO()}.png`, { type: 'image/png' });
      const say = t => button.isConnected && (byId('shsay').textContent = t);
      button.onclick = async () => {
        button.disabled = true;
        const how = await saveFile(file);
        button.disabled = false;
        if (how === 'downloaded') say('「ダウンロード」に保存しました。写真アプリに入れるときは、下の写真を長押しして「写真に保存」を押してください。');
        else if (how === 'failed') say('ここでは保存の画面を開けませんでした。下の写真を長押しして「写真に保存」を押してください。');
        else if (how) say('');
      };
    },
    err => {
      logError('menuImage', err);
      if (button.isConnected) button.textContent = '写真を作れませんでした';
    },
  );
}
onClick('menushare', openMenuShare);
onClick('menucopy', (key, button) => {
  const s = menuSource(key);
  if (!s) return showToast('メニューがまだありません');
  const text = menuAsText(s);
  navigator.clipboard?.writeText(text).then(
    () => {
      // 知らせは開いている画面の下に隠れるので、押したボタンにも出す
      const label = (button.dataset.label ??= button.textContent);
      button.textContent = '✓ コピーしました';
      setTimeout(() => (button.textContent = label), 1800);
      if (!dialogEl.open) showToast('コピーしました。LINEやメモに貼り付けられます');
    },
    () => openCopyDialog('コピー', '下の文章を長押ししてコピーしてください。', text),
  ) ?? openCopyDialog('コピー', '下の文章を長押ししてコピーしてください。', text);
});
/* 前に使ったメニューをすぐ開く。その日にメニューがなければ、一番新しい日を出す */
ACTIONS.menushare = () => {
  const d = currentView === 'menu' ? currentDay : todayISO();
  openMenuShare('d/' + (menuSource('d/' + d) ? d : savedMenuDays()[0] || d));
};

fileReady('share.js', '1.30');
