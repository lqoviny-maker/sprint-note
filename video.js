'use strict';
/* video.js
 * 動画：再生、線と角度、計測、比較、残した場面
 */
/* ---- 動画ファイルの中身を読み、1コマずつの時刻を取り出す（mp4・mov） ----
 * 再生して数える方法は、画面が追いつかないと少なく数えてしまう（240fps が 30fps になる）。
 * ファイルに書いてあるコマの時刻をそのまま使うので、撮ったとおりの数になる。読めないときは null */
async function readFrameTimes(file) {
  const at = async (from, size) => new DataView(await file.slice(from, from + size).arrayBuffer());
  const name = (d, o) => String.fromCharCode(...[0, 1, 2, 3].map(i => d.getUint8(o + i)));
  /* 箱の一覧 [種類, 中身の始まり, 終わり] */
  const boxes = (d, from, to) => {
    const out = [];
    for (let o = from; o + 8 <= to; ) {
      let size = d.getUint32(o),
        head = 8;
      if (size === 1) {
        size = Number(d.getBigUint64(o + 8));
        head = 16;
      } else if (!size) size = to - o;
      if (size < head) break;
      out.push([name(d, o + 4), o + head, Math.min(to, o + size)]);
      o += size;
    }
    return out;
  };
  let moov = null;
  for (let o = 0; o + 8 <= file.size; ) {
    const d = await at(o, 16);
    let size = d.getUint32(0);
    if (size === 1) size = Number(d.getBigUint64(8));
    else if (!size) size = file.size - o;
    if (size < 8) return null;
    if (name(d, 4) === 'moov') {
      moov = await at(o, size);
      break;
    }
    o += size;
  }
  if (!moov) return null;
  const inside = (box, kind) => (box ? boxes(moov, box[1], box[2]).filter(b => b[0] === kind) : []),
    first = (box, ...path) => path.reduce((b, kind) => inside(b, kind)[0], box),
    root = boxes(moov, 0, moov.byteLength)[0],
    scaleOf = box => moov.getUint32(box[1] + (moov.getUint8(box[1]) === 1 ? 20 : 12)),
    track = inside(root, 'trak').find(t => {
      const h = first(t, 'mdia', 'hdlr');
      return h && name(moov, h[1] + 8) === 'vide';
    });
  const table = first(track, 'mdia', 'minf', 'stbl'),
    stts = first(table, 'stts');
  if (!stts) return null;
  const scale = scaleOf(first(track, 'mdia', 'mdhd')),
    times = [];
  let now = 0;
  for (let i = 0, n = moov.getUint32(stts[1] + 4); i < n; i++) {
    const o = stts[1] + 8 + i * 8,
      gap = moov.getUint32(o + 4);
    for (let k = moov.getUint32(o); k > 0; k--) {
      times.push(now);
      now += gap;
      if (times.length > 2e5) return null;
    }
  }
  if (times.length < 3) return null;
  // 並べ替えて保存されたコマの、表示する時刻への直し
  const ctts = first(table, 'ctts');
  if (ctts)
    for (let i = 0, at = 0, n = moov.getUint32(ctts[1] + 4); i < n; i++) {
      const o = ctts[1] + 8 + i * 8;
      for (let k = moov.getUint32(o); k > 0 && at < times.length; k--) times[at++] += moov.getInt32(o + 4);
    }
  // 動画の頭の切り取り
  let start = 0,
    delay = 0;
  const elst = first(track, 'edts', 'elst');
  if (elst) {
    const long = moov.getUint8(elst[1]) === 1;
    for (let i = 0, n = moov.getUint32(elst[1] + 4); i < n; i++) {
      const o = elst[1] + 8 + i * (long ? 20 : 12),
        length = long ? Number(moov.getBigUint64(o)) : moov.getUint32(o),
        from = long ? Number(moov.getBigInt64(o + 8)) : moov.getInt32(o + 4);
      if (from < 0) delay += length / scaleOf(first(root, 'mvhd'));
      else {
        start = from;
        break;
      }
    }
  }
  const out = times
    .sort((a, b) => a - b)
    .map(t => (t - start) / scale + delay)
    .filter(t => t > -1e-6);
  return out.length > 2 ? out : null;
}
/* 1秒のコマ数。間隔の真ん中の値から出す */
const fpsOf = times => {
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  return 1 / gaps[Math.floor(gaps.length / 2)];
};

/* ---- 動画：再生・線・計測・比較 ---- */
let mainFrames = null, // 1コマずつの時刻
  mainFps = 0,
  clipKey = '';
/* どう撮ったか。ふつう・120fpsのスロー・240fpsのスロー。前に選んだものを覚える */
const SHOTS = [
  ['240', 'スロー240'],
  ['120', 'スロー120'],
  ['1', 'ふつう'],
];
const shotOf = () => (mainFps > 90 ? '1' : store.settings.main?.videoShot || '');
/* step はファイルの中の1コマの長さ、k は何倍ゆっくり再生されるか */
function timingFor(shot) {
  const fps = mainFps || 30;
  return { step: 1 / fps, k: shot > 1 ? Math.max(1, shot / fps) : 1 };
}
const videoTiming = () => {
  const own = byId('slow').value;
  if (!own) return timingFor(shotOf());
  const [f, k] = own.split(',').map(Number);
  return { step: 1 / f, k };
};
/* その時刻に映っているコマの番号 */
function frameAt(times, t) {
  let lo = 0,
    hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t + 1e-4) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
/* コマの真ん中へ動かす（境目だと、隣のコマが映ることがある） */
function showFrame(v, times, i) {
  const n = Math.min(Math.max(0, i), times.length - 1),
    next = times[n + 1] ?? times[n] + 1 / fpsOf(times);
  v.currentTime = Math.min((times[n] + next) / 2, v.duration || Infinity);
}
let videoMode = 'see',
  videoTool = 'meas',
  drawingTool = '',
  drawnShapes = [],
  shapeInProgress = null,
  contactMarks = [];
const mainVideo = () => byId('vid');
function drawShot() {
  byId('vmopen').hidden = !mainFps || (!shotOf() && !byId('slow').value);
  const fps = Math.round(mainFps),
    shot = shotOf();
  setHtml(
    byId('shot'),
    byId('slow').value
      ? '<p class="s up14">撮り方は、下で選んだ設定を使っています。</p>'
      : !mainFps
        ? '<p class="s up14">コマ数を調べています。</p>'
        : mainFps > 90
          ? `<p class="up14"><b>${fps}fps</b>の動画です。1コマ約${(1 / mainFps).toFixed(3)}秒の細かさで測れます。</p>`
          : `<h3 class="up14">この動画はどう撮りましたか</h3><div class="seg vtool">${SHOTS.map(x => `<button data-shot="${x[0]}" aria-pressed="${x[0] === shot}">${x[1]}</button>`).join('')}</div><p class="s up6">${
              shot > 1
                ? 'ゆっくり動いて見える所で測ってください。ふつうの速さの所では、数字が合いません。'
                : `届いた動画は${fps}fpsです。スローで撮っても、選んだときに${fps}fpsへ変わることがあります。スローで撮ったなら、スローを選んでください。`
            }</p>`,
  );
}
onClick('shot', k => {
  const first = !shotOf();
  saveSettings({ videoShot: k });
  drawShot();
  if (first && byId('vm').hidden) openMeasure();
  drawContactResult();
});
function drawFrameNo() {
  const v = mainVideo(),
    t = mainTime();
  byId('frameNo').textContent = mainFrames
    ? `${frameAt(mainFrames, t) + 1} / ${mainFrames.length} コマ`
    : t.toFixed(2) + '秒';
  if (document.activeElement !== byId('seek') || wantedTime != null) byId('seek').value = t;
  setHtml(
    byId('marks'),
    contactMarks
      .map(m => `<i class="${m.k}" style="left:calc(8px + (100% - 16px) * ${(m.t / (v.duration || 1)).toFixed(4)})"></i>`)
      .join(''),
  );
}
function drawMode() {
  setHtml(
    byId('mode'),
    [
      ['see', '測る'],
      ['cmp', '比べる'],
      ['vlog', '結果'],
    ]
      .map(m => `<button data-mode="${m[0]}" aria-pressed="${m[0] === videoMode}">${m[1]}</button>`)
      .join(''),
  );
  ['see', 'cmp', 'vlog'].forEach(k => (byId('p-' + k).hidden = k !== videoMode));
  setHtml(
    byId('vtool'),
    [
      ['meas', '接地'],
      ['line', '線・角度'],
      ['note', '気づき'],
    ]
      .map(x => `<button data-videotool="${x[0]}" aria-pressed="${x[0] === videoTool}">${x[1]}</button>`)
      .join(''),
  );
  byId('t-meas').hidden = videoTool !== 'meas';
  byId('t-line').hidden = videoTool !== 'line';
  byId('t-note').hidden = videoTool !== 'note';
  if (videoMode !== 'see' || videoTool !== 'line') setTool('');
}
function setTool(t) {
  drawingTool = t;
  shapeInProgress = null;
  byId('ink').classList.toggle('on', !!t);
  if (t) mainVideo().pause();
  setHtml(
    byId('tools'),
    [
      ['', 'なし'],
      ['line', '線'],
      ['ang', '角度'],
    ]
      .map(x => `<button data-tool="${x[0]}" aria-pressed="${x[0] === t}">${x[1]}</button>`)
      .join('') + '<button id="undo">1つ消す</button><button id="wipe">全部消す</button>',
  );
  byId('undo').onclick = () => {
    drawnShapes.pop();
    shapeInProgress = null;
    redrawInk();
  };
  byId('wipe').onclick = () => {
    drawnShapes = [];
    shapeInProgress = null;
    redrawInk();
  };
  byId('toolh').textContent =
    {
      line: '動画の上をなぞると線が引け、真上からの傾きが出ます。腰から頭へ引くと前傾角の目安になります。',
      ang: '3か所を順にタップします。2つ目が角になります（例：股関節→膝→足首）。',
    }[t] || '線か角度を選ぶと、動画の上に書き込めます。';
}
function redrawInk() {
  const c = byId('ink'),
    b = c.getBoundingClientRect();
  if (!b.width) return;
  const d = devicePixelRatio || 1;
  c.width = b.width * d;
  c.height = b.height * d;
  const x = c.getContext('2d');
  x.scale(d, d);
  paintShapes(x, b.width, b.height);
}
/* w×h の座標で線と角度を描く（画面にも、残す静止画にも使う） */
function paintShapes(x, w_, h_) {
  x.lineWidth = 3;
  x.lineCap = 'round';
  x.font = 'bold 17px sans-serif';
  for (const s of shapeInProgress ? [...drawnShapes, shapeInProgress] : drawnShapes) {
    const p = s.p.map(q => [q[0] * w_, q[1] * h_]);
    x.strokeStyle = '#ffd65c';
    x.beginPath();
    p.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q)));
    x.stroke();
    p.forEach(q => {
      x.fillStyle = '#ffd65c';
      x.beginPath();
      x.arc(q[0], q[1], 5, 0, 7);
      x.fill();
    });
    let a = null,
      at;
    if (s.t === 'line' && p[1]) {
      a = Math.atan2(Math.abs(p[1][0] - p[0][0]), Math.abs(p[1][1] - p[0][1]));
      at = p[1];
    }
    if (s.t === 'ang' && p[2]) {
      const u = Math.atan2(p[0][1] - p[1][1], p[0][0] - p[1][0]),
        v = Math.atan2(p[2][1] - p[1][1], p[2][0] - p[1][0]);
      a = Math.abs(u - v);
      if (a > Math.PI) a = 2 * Math.PI - a;
      at = p[1];
    }
    if (a != null) {
      const L = Math.round((a * 180) / Math.PI) + '°',
        w = x.measureText(L).width + 12,
        X = Math.min(Math.max(at[0] + 10, 2), w_ - w - 2),
        Y = Math.min(Math.max(at[1] - 30, 2), h_ - 28);
      x.fillStyle = '#000c';
      x.fillRect(X, Y, w, 26);
      x.fillStyle = '#fff';
      x.fillText(L, X + 6, Y + 19);
    }
  }
}
const safeImageUrl = u =>
  typeof u === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(u) ? u : '';
byId('stS').onclick = () => {
  const v = mainVideo();
  if (!v.videoWidth) return showToast('先に動画を開いてください');
  if (listDocs('stills').length >= 60)
    return showToast('残せるのは60枚までです。「結果」でいらない場面を消してください');
  v.pause();
  const W = Math.min(640, v.videoWidth),
    c = document.createElement('canvas');
  c.width = W;
  c.height = Math.round((W * v.videoHeight) / v.videoWidth);
  const x = c.getContext('2d');
  x.drawImage(v, 0, 0, c.width, c.height);
  const L = byId('stage').clientWidth || W,
    z = W / L;
  x.save();
  x.scale(z, z);
  paintShapes(x, L, c.height / z);
  x.restore();
  let q = 0.72,
    u = c.toDataURL('image/jpeg', q);
  while (u.length > 12e4 && q > 0.3) u = c.toDataURL('image/jpeg', (q -= 0.12));
  const text = byId('noteT').value.trim();
  saveDoc('stills', newId(), {
    date: todayISO(),
    img: u,
    phase: '',
    memo: text,
    clip: clipKey,
    t: mainTime(),
    at: Date.now(),
  }).then(k => {
    if (!k) return;
    byId('noteT').value = '';
    drawnShapes = [];
    redrawInk();
    drawNotes();
    showToast(text ? '気づきを残しました' : '場面を残しました');
  });
};
/* 今開いている動画に残した気づき。押すと、その場面へ動く。同じ動画を開き直しても出る */
function drawNotes() {
  const l = clipKey
    ? listDocs('stills')
        .filter(x => x.clip === clipKey)
        .sort((a, b) => a.t - b.t)
    : [];
  setHtml(
    byId('notes'),
    l.length
      ? `<h2>この動画の気づき</h2>${l
          .map(
            x =>
              `<div class="item note" data-id="n-${x.id}"><button data-notego="${x.id}" aria-label="${x.t.toFixed(2)}秒の場面へ"><img src="${safeImageUrl(x.img)}" alt=""></button><div><span class="s">${x.t.toFixed(2)}秒</span><p class="m0 prewrap">${escapeHtml(x.memo || '（コメントなし）')}</p><span class="nw"><button class="txt" data-edit="stills/${x.id}">編集</button><button class="txt" data-remove="stills/${x.id}">削除</button>${x.memo ? `<button class="txt" data-notecue="${x.id}">意識に入れる</button>` : ''}</span></div></div>`,
          )
          .join('')}`
      : '',
  );
}
onClick('notego', id => {
  if (byId('vm').hidden) openMeasure();
  seekMain(store.stills[id].t);
});
onClick('notecue', id => addCue(store.stills[id].memo.split('\n')[0].slice(0, 60)));
function drawStills() {
  const l = listDocs('stills').sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
  setHtml(
    byId('stills'),
    l.length
      ? `<div class="sts">${l.map(x => `<button data-still="${x.id}"><img src="${safeImageUrl(x.img)}" alt="${escapeHtml(x.phase || '走りの場面')}"><span>${formatDate(x.date).slice(5)}　${escapeHtml(x.phase || x.memo)}</span></button>`).join('')}</div>`
      : '<p class="empty">気づきや線を残した場面を、ここで見返したり比べたりできます。</p>',
  );
}
function openStill(id, id2) {
  const a = store.stills[id],
    b = id2 && store.stills[id2],
    f = x =>
      `<figure class="m0"><img src="${safeImageUrl(x.img)}" alt="" style="width:100%;display:block"><figcaption class="s">${formatDate(x.date)}　${escapeHtml([x.phase, x.memo].filter(Boolean).join('　'))}</figcaption></figure>`;
  if (!a) return;
  openDialog(
    dialogHead('残した場面') +
      `<div style="margin-top:12px;${b ? 'display:grid;grid-template-columns:1fr 1fr;gap:8px' : ''}">${f(a)}${b ? f(b) : ''}</div><p class="gap6" id="dlge" role="status"></p><div class="row"><button id="stc">ほかの場面と比べる</button><button id="stp">写真に保存</button><button class="txt" id="ste">編集</button><button class="txt" id="std">削除</button></div>`,
  );
  byId('stc').onclick = () => {
    const l = listDocs('stills')
      .filter(x => x.id !== id)
      .sort((p, q) => q.date.localeCompare(p.date));
    l.length
      ? openOptions(
          'どの場面と比べますか',
          l.map(x => ({
            t: formatDate(x.date) + '　' + (x.phase || ''),
            s: x.memo || '',
            f: () => openStill(id, x.id),
          })),
        )
      : showToast('比べる場面がまだありません');
  };
  byId('stp').onclick = () => {
    const u = atob(safeImageUrl(a.img).split(',')[1] || ''),
      q = new Uint8Array(u.length);
    for (let i = 0; i < u.length; i++) q[i] = u.charCodeAt(i);
    saveFile(new File([q], `sprint-${a.date}.jpg`, { type: 'image/jpeg' }));
  };
  byId('ste').onclick = () => openEditor('stills', id);
  byId('std').onclick = () => {
    dialogEl.close();
    deleteWithUndo(() => deleteDoc('stills', id));
  };
}
const pointerPosition = e => {
  const b = byId('ink').getBoundingClientRect();
  return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
};
byId('ink').onpointerdown = e => {
  if (drawingTool === 'line') {
    shapeInProgress = { t: 'line', p: [pointerPosition(e)] };
    try {
      e.target.setPointerCapture(e.pointerId);
    } catch (err) {
      logError('pt', err);
    }
  } else if (drawingTool === 'ang') {
    shapeInProgress ??= { t: 'ang', p: [] };
    shapeInProgress.p.push(pointerPosition(e));
    if (shapeInProgress.p.length === 3) {
      drawnShapes.push(shapeInProgress);
      shapeInProgress = null;
    }
    redrawInk();
  }
};
byId('ink').onpointermove = e => {
  if (drawingTool === 'line' && shapeInProgress) {
    shapeInProgress.p[1] = pointerPosition(e);
    redrawInk();
  }
};
byId('ink').onpointerup = () => {
  if (drawingTool === 'line' && shapeInProgress) {
    if (shapeInProgress.p[1]) drawnShapes.push(shapeInProgress);
    shapeInProgress = null;
    redrawInk();
  }
};
const stageResizeObserver = new ResizeObserver(redrawInk);
onStart(() => stageResizeObserver.observe(byId('stage')));
mainVideo().onloadedmetadata = () => {
  const v = mainVideo();
  byId('seek').max = v.duration || 1;
  byId('see').hidden = false;
  wantedTime = null;
  Object.assign(zoomView, { s: 1, x: 0, y: 0 });
  fitStage();
  v.currentTime = 0.001;
  // 同じ動画を開き直したときに、前の気づきを出すための目印
  clipKey = [v.duration.toFixed(2), v.videoWidth, v.videoHeight].join('x');
  drawNotes();
};
mainVideo().ontimeupdate = () => {
  drawFrameNo();
  if (!mainVideo().paused) byId('seek').value = mainVideo().currentTime;
};
byId('seek').oninput = () => {
  seekMain(+byId('seek').value);
};
mainVideo().onplay = () => (byId('pp').textContent = '停止');
mainVideo().onpause = () => (byId('pp').textContent = '再生');
byId('pp').onclick = () => {
  const v = mainVideo();
  if (v.paused) {
    if (v.ended || v.currentTime >= v.duration - 0.02) v.currentTime = 0;
    wantedTime = null;
    v.playbackRate = +byId('rate').value;
    v.play().catch(() => showToast('再生できませんでした'));
  } else v.pause();
};
byId('rate').onchange = () => (mainVideo().playbackRate = +byId('rate').value);
/* ---- 大きい動画：位置の移動 ----
 * 指でなぞると、移動の命令が続けて来る。前の移動が終わるまで待ち、最後の行き先だけへ動かす */
let wantedTime = null,
  askedTime = null;
const mainTime = () => wantedTime ?? mainVideo().currentTime;
function seekMain(t) {
  const v = mainVideo();
  v.pause();
  wantedTime = Math.min(Math.max(0, t), v.duration || 0);
  if (!v.seeking) v.currentTime = askedTime = wantedTime;
  drawFrameNo();
}
mainVideo().onseeked = () => {
  if (wantedTime != null && wantedTime !== askedTime) mainVideo().currentTime = askedTime = wantedTime;
  else wantedTime = null;
  drawFrameNo();
};
/* コマの番号へ動かす。コマの時刻が分からない動画では、1コマの長さで動かす */
const frameNow = () => (mainFrames ? frameAt(mainFrames, mainTime()) : mainTime() / videoTiming().step);
const frameTime = i => {
  if (!mainFrames) return i * videoTiming().step;
  const n = Math.min(Math.max(0, i), mainFrames.length - 1);
  return (mainFrames[n] + (mainFrames[n + 1] ?? mainFrames[n] + 1 / mainFps)) / 2;
};
const goFrame = i => seekMain(frameTime(i));
/* 押し続けると、続けて動く */
document.querySelectorAll('[data-frames]').forEach(b => {
  const n = +b.dataset.frames;
  let wait = 0,
    repeat = 0;
  const stop = () => {
    clearTimeout(wait);
    clearInterval(repeat);
  };
  b.addEventListener('pointerdown', () => {
    stop();
    goFrame(frameNow() + n);
    wait = setTimeout(() => (repeat = setInterval(() => goFrame(frameNow() + n), 90)), 400);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => b.addEventListener(k, stop));
  b.addEventListener('click', e => e.detail === 0 && goFrame(frameNow() + n)); // キーボードで押したとき
  b.addEventListener('contextmenu', e => e.preventDefault());
});

/* ---- 測る全画面 ---- */
const zoomView = { s: 1, x: 0, y: 0 };
/* 動画の形のまま、空いている場所いっぱいに出す */
function fitStage() {
  const box = byId('vmstage'),
    v = mainVideo(),
    W = box.clientWidth,
    H = box.clientHeight;
  if (!W || !v.videoWidth) return;
  const k = Math.min(W / v.videoWidth, H / v.videoHeight),
    st = byId('stage').style;
  st.width = v.videoWidth * k + 'px';
  st.height = v.videoHeight * k + 'px';
  applyZoom();
}
function applyZoom() {
  const st = byId('stage'),
    box = byId('vmstage'),
    w = st.offsetWidth,
    h = st.offsetHeight,
    left = st.offsetLeft,
    top = st.offsetTop,
    // 動画の外の黒い所が、広く出ないように止める
    keep = (x, size, start, room) =>
      size * zoomView.s <= room
        ? (room - size * zoomView.s) / 2 - start
        : Math.min(-start, Math.max(room - size * zoomView.s - start, x));
  if (zoomView.s <= 1.02) Object.assign(zoomView, { s: 1, x: 0, y: 0 });
  else {
    zoomView.x = keep(zoomView.x, w, left, box.clientWidth);
    zoomView.y = keep(zoomView.y, h, top, box.clientHeight);
  }
  st.style.transform = `translate(${zoomView.x}px,${zoomView.y}px) scale(${zoomView.s})`;
  byId('zoom').textContent = zoomView.s > 1 ? 'もとの大きさ' : '足もとを拡大';
  redrawInk();
}
/* 指2本の真ん中など、画面の1点を動かさずに大きさを変える */
function zoomAt(s, cx, cy) {
  const st = byId('stage'),
    b = byId('vmstage').getBoundingClientRect(),
    px = cx - b.left - st.offsetLeft,
    py = cy - b.top - st.offsetTop,
    next = Math.min(5, Math.max(1, s));
  zoomView.x = px - ((px - zoomView.x) / zoomView.s) * next;
  zoomView.y = py - ((py - zoomView.y) / zoomView.s) * next;
  zoomView.s = next;
  applyZoom();
}
byId('zoom').onclick = () => {
  const b = byId('stage').getBoundingClientRect();
  zoomAt(zoomView.s > 1 ? 1 : 2.2, b.left + b.width / 2, b.top + b.height * 0.9);
};
/* 1本指で左右になぞるとコマ送り、2本指で拡大と移動 */
const fingers = new Map();
let scrub = null,
  pinch = null;
const SCRUB_PX = 7; // これだけ動かすと1コマ
const twoFingers = () => {
  const [a, b] = [...fingers.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};
byId('vmstage').addEventListener('pointerdown', e => {
  if (e.target.id === 'zoom' || (drawingTool && videoTool === 'line')) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try {
    byId('vmstage').setPointerCapture(e.pointerId);
  } catch (err) {
    logError('pt', err);
  }
  scrub = fingers.size === 1 ? { x: e.clientX, from: frameNow() } : null;
  pinch = fingers.size === 2 ? { ...twoFingers(), s: zoomView.s } : null;
});
byId('vmstage').addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && fingers.size === 2) {
    const now = twoFingers();
    zoomView.x += now.x - pinch.x;
    zoomView.y += now.y - pinch.y;
    Object.assign(pinch, { x: now.x, y: now.y });
    zoomAt((pinch.s * now.d) / pinch.d, now.x, now.y);
  } else if (scrub) {
    const n = Math.trunc((e.clientX - scrub.x) / SCRUB_PX);
    if (n !== scrub.n) goFrame(Math.round(scrub.from) + (scrub.n = n));
  }
});
['pointerup', 'pointercancel'].forEach(k =>
  byId('vmstage').addEventListener(k, e => {
    fingers.delete(e.pointerId);
    scrub = pinch = null;
  }),
);
new ResizeObserver(fitStage).observe(byId('vmstage'));
function openMeasure() {
  byId('vm').hidden = false;
  document.body.classList.add('running');
  drawMode();
  fitStage();
  drawContactResult();
  drawFrameNo();
}
function closeMeasure() {
  if (byId('vm').hidden) return;
  mainVideo().pause();
  byId('vm').hidden = true;
  if (!workout) document.body.classList.remove('running');
  drawNotes();
}
byId('vmopen').onclick = openMeasure;
byId('vmclose').onclick = closeMeasure;
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !dialogEl.open) closeMeasure();
});

/* n コマ動かす。コマの時刻が分かっていれば、1コマも飛ばさない */
const stepFrame = (v, n, times, step) => {
  v.pause();
  if (times) showFrame(v, times, frameAt(times, v.currentTime) + n);
  else v.currentTime = Math.min(Math.max(0, v.currentTime + n * step), v.duration || 0);
};
function measureContacts({ step, k } = videoTiming(), metres = 0) {
  const m = [...contactMarks].sort((a, b) => a.t - b.t),
    on = m.filter(x => x.k === 'on'),
    ct = [],
    fl = [];
  m.forEach((x, i) => {
    const n = m[i + 1];
    if (!n) return;
    const d = (n.t - x.t) / k;
    if (x.k === 'on' && n.k === 'off') ct.push(d);
    if (x.k === 'off' && n.k === 'on') fl.push(d);
  });
  const o = { err: step / k, n: on.length },
    T = on.length > 1 ? (on.at(-1).t - on[0].t) / k : 0,
    D = metres;
  if (ct.length) o.ct = average(ct);
  if (fl.length) o.fl = average(fl);
  if (T > 0) {
    o.pitch = (on.length - 1) / T;
    if (D > 0) {
      o.stride = D / (on.length - 1);
      o.speed = D / T;
    }
  }
  return o;
}
const measureHtml = o =>
  `<div class="nums">${[
    ['接地時間', o.ct, 3, '秒'],
    ['滞空時間', o.fl, 3, '秒'],
    ['ピッチ', o.pitch, 2, '歩/秒'],
    ['ストライド', o.stride, 2, 'm'],
    ['速度', o.speed, 2, 'm/s'],
  ]
    .filter(x => x[1])
    .map(x => `<div>${x[0]}<b>${x[1].toFixed(x[2])}</b>${x[3]}</div>`)
    .join('')}</div>`;
/* 人の走りでは出ない数字のときは、撮影の種類がちがうことが多い */
const looksWrong = o => o.ct > 0.35 || o.ct < 0.06 || o.pitch > 6.5 || o.pitch < 1.5;
/* 数字が不自然なとき、撮り方を変えると自然になるなら、その場で直せるようにする */
const shotFixes = () =>
  mainFps > 90 || byId('slow').value
    ? []
    : SHOTS.filter(([k]) => k !== shotOf() && !looksWrong(measureContacts(timingFor(k))));
function drawContactResult() {
  const o = measureContacts(),
    last = contactMarks.at(-1)?.k,
    steps = Math.max(0, o.n - 1),
    n = (x, d) => x.toFixed(d);
  // 次に押すほうを塗る。逆を押してもかまわない
  byId('k-on').className = last === 'on' ? '' : 'next';
  byId('k-off').className = last === 'on' ? 'next' : '';
  byId('k-un').disabled = !contactMarks.length;
  byId('k-save').disabled = !(o.ct || o.pitch);
  byId('k-save').className = steps >= 3 ? 'go' : '';
  setHtml(
    byId('kres'),
    !contactMarks.length
      ? '動画を左右になぞって、足が<b style="font-size:inherit">着いたコマ</b>で「着いた」を押します。'
      : o.ct || o.pitch
        ? `${o.ct ? `接地 <b>${n(o.ct, 3)}</b>秒　` : ''}${o.pitch ? `ピッチ <b>${n(o.pitch, 2)}</b>　` : ''}${steps ? steps + '歩分' : ''}${
            looksWrong(o)
              ? `<br>走りとしては不自然な数字です。${shotFixes()
                  .map(x => `<button data-shot="${x[0]}">「${x[1]}」で計算し直す</button> `)
                  .join('') || '押したコマを確かめてください。'}`
              : steps < 3
                ? '<br>あと数歩測ると、平均が確かになります。'
                : `<br>誤差は1コマ分、約${n(o.err, 3)}秒です。${o.err > 0.01 ? '比べるなら、スローで撮ってください。' : o.ct ? 'トップ選手の接地は、最高速度で0.09〜0.11秒、1歩目は約0.21秒です。' : ''}`
          }`
        : '離れるコマまで進めて「離れた」を押します。',
  );
  drawFrameNo();
}
/* 押したあと、次に押す少し手前まで進める。測った分の平均が分かれば、それに合わせる */
function jumpAhead(k, t) {
  const o = measureContacts(),
    real = (k === 'on' ? o.ct || 0.085 : o.fl || 0.1) * 0.75,
    to = t + real * videoTiming().k;
  if (contactMarks.some(m => m.t > t) || to >= (mainVideo().duration || 0) || looksWrong(o)) return;
  seekMain(mainFrames ? frameTime(frameAt(mainFrames, to)) : to);
}
const addContactMark = k => {
  const v = mainVideo(),
    t = mainFrames ? mainFrames[frameAt(mainFrames, mainTime())] : mainTime();
  if (contactMarks.some(m => Math.abs(m.t - t) < 1e-4)) return showToast('同じコマには1つだけ付けられます');
  v.pause();
  contactMarks.push({ k, t });
  drawContactResult();
  jumpAhead(k, t);
};
byId('k-on').onclick = () => addContactMark('on');
byId('k-off').onclick = () => addContactMark('off');
byId('k-un').onclick = () => {
  const gone = contactMarks.pop();
  drawContactResult();
  // 押した所へもどって、押し直せるようにする
  if (gone) seekMain(mainFrames ? frameTime(frameAt(mainFrames, gone.t)) : gone.t);
};
byId('slow').onchange = () => {
  drawShot();
  drawContactResult();
};
/* ファイルの中身を読めなかったときだけ使う：1/4の速さで少しだけ再生し、コマの時刻の間隔を測る */
function measureFps(v) {
  return new Promise((ok, ng) => {
    if (!v.requestVideoFrameCallback) return ng(Error('unsupported'));
    const times = [],
      from = v.currentTime,
      rate = v.playbackRate;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      v.pause();
      v.playbackRate = rate;
      v.currentTime = from;
      const gaps = times
        .slice(1)
        .map((t, i) => t - times[i])
        .filter(g => g > 0.001)
        .sort((a, b) => a - b);
      // 画面が追いつかず飛んだコマは間隔が長くなるので、短いほうの値を使う
      if (gaps.length < 3) return ng(Error('short'));
      ok(1 / gaps[Math.floor(gaps.length / 4)]);
    };
    const seen = (_, info) => {
      times.push(info.mediaTime);
      if (times.length > 40) finish();
      else if (!done) v.requestVideoFrameCallback(seen);
    };
    v.requestVideoFrameCallback(seen);
    if (v.duration - from < 0.5) v.currentTime = 0;
    v.playbackRate = 0.25;
    v.play().catch(ng);
    setTimeout(finish, 2500);
  });
}
byId('k-save').onclick = () => {
  const many = contactMarks.filter(m => m.k === 'on').length > 1;
  openForm(
    '計測を保存',
    [
      ...(many
        ? [['dist', '最初の接地から最後の接地までの距離（m・任意）。入れると、歩幅と速度も出ます', 'text', '6.0']]
        : []),
      ['memo', 'メモ（任意）', 'area', '向かい風。3本目'],
    ],
    {},
    async v => {
      const metres = v.dist ? parseNumber(v.dist) : 0;
      if (v.dist && !(metres > 0 && metres < 200)) return '距離を数字で入れてください（例 6.0）';
      const ok = await saveDoc('measures', newId(), {
        ...measureContacts(videoTiming(), metres),
        memo: v.memo,
        date: todayISO(),
        at: Date.now(),
      });
      if (!ok) return false;
      contactMarks = [];
      drawContactResult();
      closeMeasure();
      // 変化がすぐ見えるように、結果を開く
      videoMode = 'vlog';
      drawMode();
      render();
      scrollTo(0, 0);
      showToast('計測を保存しました');
    },
  );
};
/* 「接地 0.104秒　ピッチ 4.50」 */
const measureText = m =>
  [m.ct && `接地 ${m.ct.toFixed(3)}秒`, m.pitch && `ピッチ ${m.pitch.toFixed(2)}`, m.stride && `歩幅 ${m.stride.toFixed(2)}m`]
    .filter(Boolean)
    .join('　');
const MEASURE_LINES = [
  ['ct', '接地時間', 3, '秒。上にいくほど短い接地です。'],
  ['pitch', 'ピッチ', 2, '歩/秒。上にいくほど速い回転です。'],
  ['stride', '歩幅', 2, 'm。上にいくほど大きい歩幅です。'],
  ['speed', '速度', 2, 'm/秒。上にいくほど速い走りです。'],
];
let measureLine = 'ct',
  measurePicked = null;
function drawMeasures() {
  const all = listDocs('measures').sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at),
    lines = MEASURE_LINES.filter(([k]) => all.some(m => m[k] > 0));
  if (!lines.length) {
    setHtml(
      byId('meas'),
      '<p class="empty">「測る」で計測を保存すると、接地時間やピッチの変化が線グラフになります。</p>',
    );
    return;
  }
  const [key, , digits, note] = lines.find(x => x[0] === measureLine) || lines[0],
    l = all.filter(m => m[key] > 0),
    values = l.map(m => m[key]),
    lower = key === 'ct',
    best = values.indexOf(lower ? Math.min(...values) : Math.max(...values));
  setHtml(
    byId('meas'),
    `<div class="seg">${lines.map(x => `<button data-measureline="${x[0]}" aria-pressed="${x[0] === key}">${x[1]}</button>`).join('')}</div>
 <div id="measW" class="trend"><svg id="measS" role="img" aria-label="計測の線グラフ"></svg></div><p class="s">単位は${note}</p>
 ${[...all]
   .reverse()
   .map(
     m =>
       `<div class="item" data-id="m-${m.id}"><div class="row sp"><b>${formatDate(m.date)}</b><span class="nw"><button class="txt" data-edit="measures/${m.id}">編集</button><button class="txt" data-remove="measures/${m.id}">削除</button></span></div>${m.memo ? `<p>${escapeHtml(m.memo)}</p>` : ''}${measureHtml(m)}<p class="s m0">誤差 約${(m.err || 0).toFixed(3)}秒</p></div>`,
   )
   .join('')}`,
  );
  drawTrend(byId('measW'), byId('measS'), {
    points: l.map((m, i) => ({ id: m.id, date: m.date, value: values[i], label: values[i].toFixed(digits) })),
    best,
    picked: measurePicked,
    attribute: 'measurepoint',
    lowerIsBetter: lower,
    key: key + l.length,
  });
}
onClick('measureline', k => {
  measureLine = k;
  drawMeasures();
});
document.addEventListener('click', e => {
  const id = e.target.dataset?.measurepoint;
  if (!id) return;
  measurePicked = id;
  drawMeasures();
  document.querySelector(`[data-id="m-${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
});
const compareVideos = [byId('cv0'), byId('cv1')];
const compareOffsets = [0, 0];
const compareUrls = [];
const compareFrames = [null, null];
[0, 1].forEach(i => {
  byId('cf' + i).onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    if (compareUrls[i]) URL.revokeObjectURL(compareUrls[i]);
    compareVideos[i].src = compareUrls[i] = URL.createObjectURL(f);
    compareVideos[i].load();
    compareFrames[i] = null;
    readFrameTimes(f)
      .then(t => (compareFrames[i] = t))
      .catch(err => logError('コマの読み取り', err));
    byId('cbox').hidden = false;
    byId('ct' + i).textContent = `動画${i + 1}を変える`;
    byId('ct' + i).parentElement.classList.add('opened');
  };
  compareVideos[i].onloadedmetadata = () => {
    byId('cs' + i).max = compareVideos[i].duration || 1;
    compareOffsets[i] = 0;
    byId('cs' + i).value = 0;
    compareVideos[i].currentTime = 0.001;
  };
  compareVideos[i].onerror = () => {
    if (compareUrls[i]) showToast('動画' + (i + 1) + 'は開けない形式です');
  };
  byId('cs' + i).oninput = e => {
    compareVideos.forEach(v => v.pause());
    compareOffsets[i] = +e.target.value;
    compareVideos[i].currentTime = compareOffsets[i];
  };
  compareVideos[i].onplay = compareVideos[i].onpause = () =>
    (byId('c-pp').textContent = compareVideos.some(v => !v.paused) ? '停止' : '同時に再生');
});
const rewindCompare = () =>
  compareVideos.forEach((v, i) => {
    v.pause();
    if (v.duration) v.currentTime = compareOffsets[i];
  });
byId('c-pp').onclick = () => {
  if (compareVideos.some(v => !v.paused)) return compareVideos.forEach(v => v.pause());
  if (compareVideos.some(v => v.duration && v.currentTime >= v.duration - 0.02)) rewindCompare();
  compareVideos.forEach(v => {
    if (v.duration) {
      v.playbackRate = +byId('c-rate').value;
      v.play().catch(() => {});
    }
  });
};
byId('c-rate').onchange = e => compareVideos.forEach(v => (v.playbackRate = +e.target.value));
byId('c-re').onclick = rewindCompare;
const stepCompare = n =>
  compareVideos.forEach((v, i) => v.duration && stepFrame(v, n, compareFrames[i], 1 / 30));
byId('c-bk').onclick = () => stepCompare(-1);
byId('c-fw').onclick = () => stepCompare(1);
const COMPARE_LAYOUTS = [
  ['', '左右'],
  ['v', '上下'],
  ['ov', '重ねる'],
];
let compareLayout = '';
const applyOverlay = () => {
  const o = compareLayout === 'ov';
  compareVideos[1].style.opacity = o ? byId('ovA').value : '';
  compareVideos[1].style.transform = o
    ? `translate(${byId('ovX').value}%,${byId('ovY').value}%) scale(${byId('ovS').value})`
    : '';
};
function setCompareLayout(k) {
  compareLayout = k;
  byId('two').className = 'two ' + k;
  byId('ovc').hidden = k !== 'ov';
  setHtml(
    byId('clay'),
    COMPARE_LAYOUTS.map(
      x => `<button data-layout="${x[0]}" aria-pressed="${x[0] === k}">${x[1]}</button>`,
    ).join(''),
  );
  applyOverlay();
}
['ovA', 'ovS', 'ovX', 'ovY'].forEach(i => (byId(i).oninput = applyOverlay));
const nudgeCompare = (i, n) => {
  compareVideos.forEach(v => v.pause());
  if (!compareVideos[i].duration) return;
  compareOffsets[i] = Math.min(Math.max(0, compareOffsets[i] + n / (compareFrames[i] ? fpsOf(compareFrames[i]) : 30)), compareVideos[i].duration);
  byId('cs' + i).value = compareOffsets[i];
  compareVideos[i].currentTime = compareOffsets[i];
};
/* ---- 動画を開く ---- */
let videoUrl = null;
byId('file').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = ''; // 同じ動画をもう一度選べるようにする
  if (!file) return;
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = URL.createObjectURL(file);
  byId('vintro').hidden = byId('filenote').hidden = true;
  byId('filet').textContent = '別の動画を選ぶ';
  byId('filebtn').classList.add('opened');
  byId('see').hidden = true;
  drawnShapes = [];
  contactMarks = [];
  drawContactResult();
  redrawInk();
  mainVideo().src = videoUrl;
  mainVideo().load();
  mainFrames = null;
  mainFps = 0;
  drawShot();
  const url = videoUrl;
  let times = null,
    fps = 0;
  try {
    times = await readFrameTimes(file);
    fps = times ? fpsOf(times) : 0;
  } catch (err) {
    logError('コマの読み取り', err);
  }
  if (!fps) {
    if (mainVideo().readyState < 1)
      await new Promise(ok => mainVideo().addEventListener('loadeddata', ok, { once: true }));
    fps = await measureFps(mainVideo()).catch(() => 30);
  }
  // 調べている間に、別の動画へ変えていたら捨てる
  if (url !== videoUrl) return;
  mainFrames = times;
  mainFps = fps;
  drawShot();
  drawContactResult();
  drawFrameNo();
  if (shotOf() || byId('slow').value) openMeasure();
};
mainVideo().onerror = () => {
  if (videoUrl) showToast('この動画形式は開けません。別の動画で試してください');
};

const pauseVideos = () => [mainVideo(), ...compareVideos].forEach(v => v.pause());
addView('video', {
  draw() {
    drawMeasures();
    drawStills();
    drawNotes();
    byId('vsample').hidden = listDocs('measures').length > 0;
  },
  leave() {
    pauseVideos();
    closeMeasure();
  },
});
onStart(() => {
  setCompareLayout('');
  drawShot();
  drawMode();
  setTool('');
});
onClick('mode', m => {
  pauseVideos();
  videoMode = m;
  drawMode();
  render();
});
onClick('videotool', t => {
  videoTool = t;
  drawMode();
  if (t === 'line') setTool('line');
  render();
});
onClick('tool', setTool);
onClick('still', id => openStill(id));
onClick('layout', setCompareLayout);
onClick('nudge', v => nudgeCompare(...v.split('/').map(Number)));

fileReady('video.js', '1.13');
