'use strict';
/* plan.js
 * 文章の貼り付け（確認と修正）、よく使われるメニュー
 *
 * store.plans  作ったメニュー。{ date, time, place, aim, note, items: [{ sec, g, name, detail, note }], files, at }
 *   g は組の名前（全員なら ''）。前の版で作ったもので、新しくは作らない
 */
/* ---- 文章を貼り付けて作る ----
 * to：入れる先。{ date, team } その日の日誌。なければ画面で選ぶ */
ACTIONS.paste = () => openPasteDialog('');
function openPasteDialog(text, to) {
  openDialog(
    dialogHead('文章を貼り付けて作る') +
      `<p class="s gap10">LINEやメモなど、どんな書き方でもかまいません。次の画面で確認してから入れます。</p><textarea id="ps" style="min-height:220px" placeholder="12月25日&#10;アップ&#10;ジョグ10分&#10;本練&#10;60×3 レスト5分&#10;ダウン">${escapeHtml(text)}</textarea><p id="dlge" role="alert" style="color:var(--act);margin:6px 0"></p><div class="row"><button class="go" id="psg">読み取る</button></div>`,
  );
  byId('psg').onclick = () => {
    const t = byId('ps').value,
      l = parsePlan(t);
    if (l.length) openPastePreview(l, t, to);
    else byId('dlge').textContent = 'メニューを見つけられませんでした。1行に1つずつ書いてみてください';
  };
}
function openPastePreview(blocks, src, to = {}) {
  let l = blocks,
    pick = '', // 自分の組。'' は全部
    editing = '';
  const groups = [...new Set(l.flatMap(b => b.groups))],
    single = l.length === 1;
  if (groups.includes(myGroup())) pick = myGroup();
  let day = to.date || (single && l[0].date) || (currentView === 'menu' ? currentDay : todayISO());
  const seen = (m, b) => !pick || !m.g || !b.groups.includes(pick) || m.g.split('・').includes(pick),
    chosen = b => b.items.filter(m => m.name.trim() && seen(m, b)).map(({ g, ...m }) => ({ ...m, ...(g && !pick && { g }), name: m.name.trim(), detail: m.detail.trim() })),
    dup = () => l.some(x => listDocs('sets').some(t => t.name === x.name.trim())),
    row = (b, bi, m, k) => {
      const id = `${bi}/${k}`;
      if (editing === id)
        return `<div class="pvi open"><label>名前<input data-pf="${id}/name" value="${escapeHtml(m.name)}" autocomplete="off"></label><label>本数・距離・レスト<textarea data-pf="${id}/detail" rows="2">${escapeHtml(m.detail)}</textarea></label><p class="s m0" data-pread>読み取り：${escapeHtml(readingText(m))}</p><label>説明・連絡<textarea data-pf="${id}/note" rows="2">${escapeHtml(m.note)}</textarea></label><div class="g"><label>欄<select data-pf="${id}/sec">${SECTIONS.map(([s, t]) => `<option value="${s}" ${s === sectionOf(m) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${b.groups.length ? `<label>組<select data-pf="${id}/g">${[...new Set(['', m.g, ...b.groups])].map(g => `<option value="${escapeHtml(g)}" ${g === m.g ? 'selected' : ''}>${escapeHtml(g || '全員')}</option>`).join('')}</select></label>` : ''}</div><button class="go" data-pa="close">できた</button></div>`;
      return `<div class="pvi"><div><b>${escapeHtml(m.name || '（名前なし）')}</b>${m.g ? ` <span class="tag">${escapeHtml(m.g)}</span>` : ''}${m.detail ? `<span class="block">${escapeHtml(m.detail)}</span>` : ''}${m.note ? `<span class="s block prewrap">${escapeHtml(m.note)}</span>` : ''}</div><div class="nw"><button class="txt" data-pa="edit/${id}">直す</button>${k ? `<button class="txt" data-pa="join/${id}">上の説明にする</button>` : ''}<button class="txt" data-pa="del/${id}" aria-label="${escapeHtml(m.name)}を外す">×</button></div></div>`;
    },
    draw = () => {
      const y = dialogEl.open ? dialogEl.scrollTop : 0,
        n = l.reduce((a, b) => a + chosen(b).length, 0);
      openDialog(
        dialogHead('確認と修正') +
          `${groups.length ? `<div class="pvg"><b>どの組の練習ですか</b><div class="seg">${['', ...groups].map(g => `<button data-pa="pick/${escapeHtml(g)}" aria-pressed="${g === pick}">${escapeHtml(g || '全部')}</button>`).join('')}</div></div>` : ''}${l
            .map(
              (b, bi) =>
                `<div class="pv"><div class="pvh ${single ? 'one' : ''}"><input data-pf="${bi}//name" value="${escapeHtml(b.name)}" aria-label="メニューの名前">${single ? '' : `<select data-pf="${bi}//wd" aria-label="曜日"><option value="">曜日なし</option>${[1, 2, 3, 4, 5, 6, 0].map(d => `<option value="${d}" ${b.wd === d ? 'selected' : ''}>${WEEKDAYS[d]}曜</option>`).join('')}</select><button data-pa="del/${bi}" aria-label="このメニューを外す">×</button>`}</div>${[b.time && '集合 ' + b.time, b.place, b.aim && 'ねらい：' + b.aim].filter(Boolean).length ? `<p class="s m0">${escapeHtml([b.time && '集合 ' + b.time, b.place, b.aim && 'ねらい：' + b.aim].filter(Boolean).join('　'))}</p>` : ''}${bySection(b.items.map((m, k) => [m, k]).filter(([m]) => seen(m, b)))
                  .map(([, t, part]) => `<h3 class="hsec">${t}</h3>${part.map(([m, k]) => row(b, bi, m, k)).join('')}`)
                  .join('')}<button class="txt" data-pa="add/${bi}">＋ 種目を足す</button>${b.note ? `<label class="up8">全体の連絡<textarea data-pf="${bi}//note" rows="2">${escapeHtml(b.note)}</textarea></label>` : ''}</div>`,
            )
            .join('')}<p id="dlge" role="alert" style="color:var(--act);margin:8px 0"></p>${
            `${single ? `<label>日付<input type="date" id="pday" value="${day}"></label>` : ''}<div class="stackbtn up10">${single ? `<button class="go" id="ptoday">${day === todayISO() ? '今日' : shortDate(day)}の練習に入れる</button>` : ''}<button class="${single ? '' : 'go'}" id="pok">${single ? 'メニュー一覧表に登録（くり返し使う）' : `${l.length}つをメニュー一覧表に登録`}</button></div><label class="chk" ${dup() ? '' : 'hidden'}><input type="checkbox" id="rp" checked><span class="m0">メニュー一覧表に同じ名前があれば入れ替える</span></label>`
          }<button class="txt" id="pbk">文章にもどる</button>`,
      );
      dialogEl.scrollTop = y;
      dialogEl.querySelectorAll('[data-pf]').forEach(
        e =>
          (e.oninput = () => {
            const [bi, k, f] = e.dataset.pf.split('/');
            if (k === '') l[bi][f] = f === 'wd' ? (e.value === '' ? '' : +e.value) : e.value;
            else {
              l[bi].items[k][f] = e.value;
              dialogEl.querySelector('[data-pread]').textContent = '読み取り：' + readingText(l[bi].items[k]);
            }
          }),
      );
      dialogEl.querySelectorAll('[data-pa]').forEach(b => (b.onclick = () => act(b.dataset.pa.split('/'))));
      if (byId('pday'))
        byId('pday').onchange = e => {
          day = e.target.value || todayISO();
          draw();
        };
      byId('pbk').onclick = () => openPasteDialog(src, to);
      byId('pok').onclick = toTable;
      if (single) byId('ptoday').onclick = toDay;
    },
    act = ([a, ...v]) => {
      if (a === 'pick') pick = v.join('/');
      else if (a === 'close') editing = '';
      else if (a === 'edit') editing = v.join('/');
      else if (a === 'add') {
        l[v[0]].items.push({ sec: l[v[0]].items.at(-1)?.sec || 'main', g: pick, name: '', detail: '', note: '' });
        editing = v[0] + '/' + (l[v[0]].items.length - 1);
      } else if (a === 'join') {
        // 種目ではなかった行を、見えている1つ上の種目の説明にする
        const items = l[v[0]].items,
          m = items[v[1]],
          order = bySection(items.map((x, k) => [x, k]).filter(([x]) => seen(x, l[v[0]]))).flatMap(g => g[2]),
          up = order[order.findIndex(x => x[1] === +v[1]) - 1]?.[0];
        if (!up) return;
        up.note = [up.note, [m.name, m.detail, m.note].filter(Boolean).join('　')].filter(Boolean).join('\n');
        items.splice(v[1], 1);
        editing = '';
      } else if (a === 'del') {
        v.length > 1 ? l[v[0]].items.splice(v[1], 1) : l.splice(v[0], 1);
        editing = '';
        l = l.filter(b => b.items.length);
        if (!l.length) return openPasteDialog(src, to);
      }
      draw();
    },
    none = () => (byId('dlge').textContent = '種目を1つ以上入れてください'),
    noted = (b, items) =>
      // 全体の連絡は、最初の種目の説明に入れて残す
      b.note.trim() ? items.map((m, i) => (i ? m : { ...m, note: [b.note.trim(), m.note].filter(Boolean).join('\n') })) : items,
    toDay = async () => {
      const items = noted(l[0], chosen(l[0]));
      if (!items.length) return none();
      const s = sessionOf(day),
        team = to.team ?? (s.items.length ? dayKind(day) === 'team' : clubSlotsOf(day).length > 0 && isFeatureOn('club'));
      const ok = await updateSession(day, {
        items: [...s.items, ...freshItems(items).map(m => (team ? { ...m, team: true } : m))],
        ...(!s.items.length && { team }),
      });
      if (!ok) return;
      dialogEl.close();
      currentDay = day;
      activeTabs.menu = 'day';
      showView('menu', 1);
      showToast(`${shortDate(day)}に${items.length}種目を入れました`);
    },
    toTable = async () => {
      const rp = byId('rp').checked,
        q = l.map(b => ({ name: b.name.trim() || 'メニュー', wd: b.wd, items: noted(b, chosen(b)).map(menuCore) })).filter(x => x.items.length);
      if (!q.length) return none();
      for (const [i, x] of q.entries()) {
        const o = rp && listDocs('sets').find(t => t.name === x.name);
        if (!(await saveDoc('sets', o ? o.id : newId(), { ...o, memo: o?.memo || '', ...x, at: o?.at || Date.now() + i }))) return;
      }
      dialogEl.close();
      showToast(q.length + 'つのメニューを登録しました');
    };
  draw();
}

/* 前の版の「メニュー作成」で作ったもの。画面はなくしたが、「コピー・写真で保存」から使え、チーム練習に移せる */
const planOf = id => ({ date: todayISO(), time: '', place: '', aim: '', note: '', items: [], files: [], ...store.plans[id] });
/* 1種目を1行の文章に。レストが別に決めてあれば足す */
/* 「60m走　60m×3本」のように同じ距離が2回出るときは、内容だけを書く（読み取ると元の名前に戻る） */
const planTitle = m => (m.detail && m.detail.startsWith(m.name.replace(/走$/, '')) && /^[\d+.]+m走?$/.test(m.name) ? m.detail : m.name + (m.detail ? '　' + m.detail : ''));
const planLine = m => `・${planTitle(m)}${m.note ? '\n' + m.note.split('\n').filter(Boolean).map(x => '　※' + x).join('\n') : ''}`;
/* 欄ごと、組ごとの文章。g を渡すと、その組の分だけ（組の見出しは付けない） */
function planBody(items, only) {
  return SECTIONS.map(([k, t]) => {
    const l = items.filter(m => sectionOf(m) === k && (only == null || (m.g || '') === only));
    if (!l.length) return '';
    const names = [...new Set(l.map(m => m.g || ''))].sort((a, b) => !!a - !!b);
    return `■${t}\n${names.map(g => (g && only == null ? `▼${g}\n` : '') + l.filter(m => (m.g || '') === g).map(planLine).join('\n')).join('\n')}`;
  })
    .filter(Boolean)
    .join('\n\n');
}
onClick('planclub', id => {
  const p = planOf(id),
    groups = [...new Set(p.items.map(m => m.g).filter(Boolean))],
    had = clubMenus(clubOf(p.date)).length,
    names = groups.filter(g => !clubGroups().includes(g)),
    menu = [planBody(p.items, ''), p.note.trim() && p.note.trim().split('\n').map(x => '※' + x.replace(/^※/, '')).join('\n')].filter(Boolean).join('\n\n');
  dialogEl.close();
  if (names.length) saveSettings({ clubGroups: [...clubGroups(), ...names] });
  deleteWithUndo(
    () =>
      saveClub(p.date, {
        menu,
        menus: Object.fromEntries(groups.map(g => [g, planBody(p.items, g)])),
        aim: p.aim || clubOf(p.date).aim,
        off: false,
        files: [...filesOf('club/' + p.date).filter(f => !p.files.some(x => x.id === f.id)), ...p.files],
      }),
    `${shortDate(p.date)}のチーム練習に入れました${had ? '（前の内容と入れ替え）' : ''}`,
  );
  openClubDay(p.date);
});

/* ---- よく使われるメニュー（ひな形） ---- */
ACTIONS.templates = () =>
  openOptions(
    'よく使われるメニュー',
    PRESET_TEMPLATES.map(t => ({ t: t.name, s: t.aim + '　' + t.items.map(x => x[1] + (x[2] ? ' ' + x[2] : '')).join(' / '), f: () => openTemplate(t) })),
  );
function openTemplate(t) {
  const items = t.items.map(([sec, name, detail]) => ({ sec, name, detail: detail || '' })),
    day = currentView === 'menu' ? currentDay : todayISO();
  openDialog(
    dialogHead(t.name) +
      `<p class="up8">${escapeHtml(t.aim)}</p>${items.map(m => `<div class="item"><b>${escapeHtml(m.name)}</b><br>${escapeHtml(m.detail)}</div>`).join('')}<p class="s up10">本数は目安です。入れたあとに、自分の体力に合わせて直せます。アップとダウンは、「いつものアップを入れる」で足せます。</p><div class="stackbtn"><button class="go" id="tpday">${day === todayISO() ? '今日' : shortDate(day)}の練習に入れる</button><button id="tpset">メニュー一覧表に登録（くり返し使う）</button></div>`,
  );
  byId('tpday').onclick = async () => {
    if (!(await updateSession(day, { items: [...sessionOf(day).items, ...sameKind(day, freshItems(items))] }))) return;
    dialogEl.close();
    currentDay = day;
    activeTabs.menu = 'day';
    showView('menu', 1);
    showToast(shortDate(day) + 'に入れました');
  };
  byId('tpset').onclick = async () => {
    if (!(await saveDoc('sets', newId(), { name: t.name, wd: '', memo: t.aim, items, at: Date.now() }))) return;
    dialogEl.close();
    showToast('メニュー一覧表に登録しました');
  };
}

fileReady('plan.js', '1.31');
