'use strict';
/* video.js
 * 動画：再生、線と角度、計測、比較、残した場面
 */
/* ---- 動画：再生・線・計測・比較 ---- */
const videoTiming = () => {
  const [f, k] = byId('slow').value.split(',').map(Number);
  return { step: 1 / f, k };
};
let videoMode = 'see',
  videoTool = 'meas',
  drawingTool = '',
  drawnShapes = [],
  shapeInProgress = null,
  contactMarks = [];
const mainVideo = () => byId('vid');
function drawMode() {
  setHtml(
    byId('mode'),
    [
      ['see', '測る'],
      ['cmp', '比べる'],
      ['vlog', '記録'],
    ]
      .map(m => `<button data-mode="${m[0]}" aria-pressed="${m[0] === videoMode}">${m[1]}</button>`)
      .join(''),
  );
  ['see', 'cmp', 'vlog'].forEach(k => (byId('p-' + k).hidden = k !== videoMode));
  setHtml(
    byId('vtool'),
    [
      ['meas', '接地を測る'],
      ['line', '線と角度'],
    ]
      .map(x => `<button data-videotool="${x[0]}" aria-pressed="${x[0] === videoTool}">${x[1]}</button>`)
      .join(''),
  );
  byId('t-meas').hidden = videoTool !== 'meas';
  byId('t-line').hidden = videoTool !== 'line';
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
    return showToast('残せるのは60枚までです。いらない場面を消してください');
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
  const id = newId();
  saveDoc('stills', id, { date: todayISO(), img: u, phase: '', memo: '', at: Date.now() }).then(
    k => k && openEditor('stills', id),
  );
};
function drawStills() {
  const l = listDocs('stills').sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
  setHtml(
    byId('stills'),
    l.length
      ? `<div class="sts">${l.map(x => `<button data-still="${x.id}"><img src="${safeImageUrl(x.img)}" alt="${escapeHtml(x.phase || '走りの場面')}"><span>${formatDate(x.date).slice(5)}　${escapeHtml(x.phase || x.memo)}</span></button>`).join('')}</div>`
      : '<p class="empty">線を引いた場面を残すと、ここで見返したり比べたりできます。</p>',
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
  const v = mainVideo(),
    r = v.videoWidth / v.videoHeight || 1.78;
  byId('stage').style.maxWidth = `calc(62vh * ${r})`;
  byId('seek').max = v.duration || 1;
  byId('see').hidden = false;
  byId('fpsR').textContent = '実際の撮り方に合わせてください。';
  v.currentTime = 0.001;
};
mainVideo().ontimeupdate = () => {
  if (document.activeElement !== byId('seek') || !mainVideo().paused)
    byId('seek').value = mainVideo().currentTime;
};
byId('seek').oninput = () => {
  mainVideo().pause();
  mainVideo().currentTime = +byId('seek').value;
};
mainVideo().onplay = () => (byId('pp').textContent = '停止');
mainVideo().onpause = () => (byId('pp').textContent = '再生');
byId('pp').onclick = () => {
  const v = mainVideo();
  if (v.paused) {
    if (v.ended || v.currentTime >= v.duration - 0.02) v.currentTime = 0;
    v.playbackRate = +byId('rate').value;
    v.play().catch(() => showToast('再生できませんでした'));
  } else v.pause();
};
byId('rate').onchange = () => (mainVideo().playbackRate = +byId('rate').value);
const stepFrame = (v, n, s) => {
  v.pause();
  v.currentTime = Math.min(Math.max(0, v.currentTime + n * s), v.duration || 0);
};
byId('bk').onclick = () => stepFrame(mainVideo(), -1, videoTiming().step);
byId('fw').onclick = () => stepFrame(mainVideo(), 1, videoTiming().step);
function measureContacts() {
  const { step, k } = videoTiming(),
    m = [...contactMarks].sort((a, b) => a.t - b.t),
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
    D = parseNumber(byId('k-m').value);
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
function drawContactResult() {
  const o = measureContacts();
  setHtml(
    byId('kres'),
    contactMarks.length
      ? `<p class="s up12">${contactMarks.map(m => (m.k === 'on' ? '着' : '離') + ' ' + (m.t / videoTiming().k).toFixed(3)).join('　')}</p>${measureHtml(o)}${looksWrong(o) ? '<p class="warn">走りとしては不自然な数字です。上の「撮影の種類」が、実際の撮り方と合っているか確かめてください。</p>' : ''}<p class="s">1コマ分の誤差は約${o.err.toFixed(3)}秒です。${o.err > 0.009 ? '接地時間は0.1秒前後と短いので、比べるなら120fps以上で撮ってください。' : ''}</p>`
      : '',
  );
  byId('k-save').hidden = !(o.ct || o.pitch);
  byId('k-un').hidden = !contactMarks.length;
}
const addContactMark = k => {
  const t = mainVideo().currentTime;
  if (contactMarks.some(m => Math.abs(m.t - t) < 1e-4)) return showToast('同じコマには1つだけ付けられます');
  mainVideo().pause();
  contactMarks.push({ k, t });
  drawContactResult();
};
byId('k-on').onclick = () => addContactMark('on');
byId('k-off').onclick = () => addContactMark('off');
byId('k-un').onclick = () => {
  contactMarks.pop();
  drawContactResult();
};
byId('k-m').oninput = drawContactResult;
byId('slow').onchange = drawContactResult;
/* 動画の実際のコマ数を調べる：1/4の速さで少しだけ再生し、コマの時刻の間隔を測る */
const COMMON_FPS = [24, 25, 30, 50, 60, 120, 240];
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
byId('fps').onclick = async () => {
  const out = byId('fpsR'),
    slow = byId('slow');
  byId('fps').disabled = true;
  out.textContent = '調べています';
  try {
    const raw = await measureFps(mainVideo()),
      fps = COMMON_FPS.reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a)),
      fileFps = +slow.value.split(',')[0],
      setting = { 30: '30,1', 60: '60,1', 120: '120,1', 240: '240,1' }[fps < 40 ? 30 : fps < 90 ? 60 : fps];
    const fits = fileFps === +setting.split(',')[0];
    if (!fits) {
      slow.value = setting;
      drawContactResult();
    }
    out.textContent =
      `約${fps}コマの動画です。` +
      (fps < 40
        ? 'スローで撮って、再生もゆっくりなら「120fps」か「240fps・ゆっくり再生される」を選んでください。ふつうの撮影なら、接地時間は大まかな目安になります。'
        : fits
          ? '今の設定で合っています。'
          : '「撮影の種類」を合わせました。');
  } catch (err) {
    if (err.message !== 'unsupported' && err.message !== 'short') logError('fps', err);
    out.textContent =
      err.message === 'short'
        ? '短すぎて調べられませんでした。1秒以上の動画で試してください。'
        : 'この端末では調べられません。撮影したときの設定を選んでください。';
  }
  byId('fps').disabled = false;
};
byId('k-save').onclick = () =>
  saveDoc('measures', newId(), { ...measureContacts(), date: todayISO(), at: Date.now() }).then(k => {
    if (k) {
      contactMarks = [];
      drawContactResult();
      showToast('計測を保存しました。「記録」に線グラフで残ります');
    }
  });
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
[0, 1].forEach(i => {
  byId('cf' + i).onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    if (compareUrls[i]) URL.revokeObjectURL(compareUrls[i]);
    compareVideos[i].src = compareUrls[i] = URL.createObjectURL(f);
    compareVideos[i].load();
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
byId('c-bk').onclick = () => compareVideos.forEach(v => v.duration && stepFrame(v, -1, 1 / 30));
byId('c-fw').onclick = () => compareVideos.forEach(v => v.duration && stepFrame(v, 1, 1 / 30));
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
  compareOffsets[i] = Math.min(Math.max(0, compareOffsets[i] + n / 30), compareVideos[i].duration);
  byId('cs' + i).value = compareOffsets[i];
  compareVideos[i].currentTime = compareOffsets[i];
};
/* ---- 動画を開く ---- */
let videoUrl = null;
byId('file').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  videoUrl = URL.createObjectURL(file);
  byId('vbox').hidden = false;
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
};
mainVideo().onerror = () => {
  if (videoUrl) showToast('この動画形式は開けません。別の動画で試してください');
};

const pauseVideos = () => [mainVideo(), ...compareVideos].forEach(v => v.pause());
addView('video', {
  draw() {
    drawMeasures();
    drawStills();
  },
  leave: pauseVideos,
});
onStart(() => {
  setCompareLayout('');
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

fileReady('video.js', '1.2');
