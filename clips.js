'use strict';
/* clips.js
 * 開いた動画の一覧（選び直す・消す）と、2本を比べる画面
 *
 * 動画はどこにも保存しない。アプリを閉じるまでの間だけ、スマホの中のファイルを指しておく。
 * 1本は { id, file, url, thumb 小さな写真, len 秒, frames コマの時刻, fps, marks 接地の印, shapes 引いた線, start 比べる開始位置, view 比べるときの大きさと位置 } */
let clips = [],
  mainClip = null; // 測っている動画
const MAX_CLIPS = 12;
/* 選んだファイルを一覧に足す。もうあるものは、前のものを使う。戻り値は選んだ順の一覧 */
function addClips(files) {
  const picked = files.map(file => {
    const same = c => ['name', 'size', 'lastModified'].every(k => c.file[k] === file[k]),
      old = clips.find(same);
    if (old) return old;
    const clip = { id: newId(), file, url: URL.createObjectURL(file), thumb: '', len: 0, frames: null, fps: 0, marks: [], shapes: [], start: 0 };
    clips.push(clip);
    makeThumb(clip);
    return clip;
  });
  // 多すぎるときは、古くて使っていないものから外す
  for (const c of clips.filter(c => !picked.includes(c) && c !== mainClip && !compareClips.includes(c)))
    if (clips.length > MAX_CLIPS) dropClip(c);
  drawClips();
  return picked;
}
function dropClip(clip) {
  clips = clips.filter(c => c !== clip);
  URL.revokeObjectURL(clip.url);
}
/* 一覧に出す小さな写真。1本ずつ順番に作る。作れなくても、番号で選べる */
let thumbQueue = Promise.resolve();
function makeThumb(clip) {
  thumbQueue = thumbQueue.then(
    () =>
      new Promise(done => {
        const v = document.createElement('video'),
          end = () => {
            clearTimeout(timer);
            v.onloadeddata = v.onseeked = v.onerror = null;
            v.removeAttribute('src');
            v.load();
            drawClips();
            done();
          },
          timer = setTimeout(end, 4000);
        v.muted = v.playsInline = true;
        v.preload = 'auto';
        v.onloadeddata = () => {
          clip.len = v.duration || 0;
          v.currentTime = Math.min(clip.len / 2, 1);
        };
        v.onseeked = () => {
          try {
            const c = document.createElement('canvas'),
              z = 160 / Math.max(v.videoWidth, v.videoHeight, 1);
            c.width = Math.round(v.videoWidth * z);
            c.height = Math.round(v.videoHeight * z);
            c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
            clip.thumb = c.toDataURL('image/jpeg', 0.6);
          } catch (err) {
            logError('動画の写真', err);
          }
          end();
        };
        v.onerror = end;
        v.src = clip.url;
        v.load(); // iPhoneは、これがないと読み込みを始めない
      }),
  );
}
const clipName = clip => '動画 ' + (clips.indexOf(clip) + 1);
const clipFace = clip =>
  `${clip.thumb ? `<img src="${safeImageUrl(clip.thumb)}" alt="">` : '<i></i>'}<span>${clip.len ? clip.len.toFixed(1) + '秒' : clipName(clip)}</span>`;
/* 「測る」に出す、開いた動画の一覧 */
function drawClips() {
  byId('vintro').hidden = byId('filenote').hidden = clips.length > 0;
  byId('filet').textContent = clips.length ? '＋ ほかの動画を開く' : '動画を選ぶ';
  byId('filebtn').classList.toggle('opened', clips.length > 0);
  setHtml(
    byId('tray'),
    clips
      .map(
        c =>
          `<div class="clip" data-id="c-${c.id}"><button data-clip="${c.id}" aria-pressed="${c === mainClip}" aria-label="${clipName(c)}を測る">${clipFace(c)}</button><button class="clipx" data-clipdrop="${c.id}" aria-label="${clipName(c)}を消す">×</button></div>`,
      )
      .join(''),
  );
  byId('traymore').hidden = clips.length < 2;
  drawCompareSlots();
}
const findClip = id => clips.find(c => c.id === id);
onClick('clip', id => {
  const clip = findClip(id);
  if (!clip) return;
  if (clip === mainClip && mainFps) return openMeasure();
  openClip(clip, true);
});
/* 動画を消す。すぐ後なら、印や比べる位置も元に戻せる */
function removeClips(gone, msg) {
  const before = clips,
    main = mainClip,
    slots = [...compareClips];
  keepClipState();
  clips = clips.filter(c => !gone.includes(c));
  if (gone.includes(mainClip)) closeClip();
  [0, 1].forEach(i => gone.includes(compareClips[i]) && setCompareClip(i, null));
  drawClips();
  let back = false;
  showUndo(msg, () => {
    back = true;
    clips = [...before, ...clips.filter(c => !before.includes(c))];
    if (main && !mainClip) openClip(main);
    slots.forEach((c, i) => c && !compareClips[i] && setCompareClip(i, c));
    drawClips();
  });
  // 「元に戻す」が消えてから、動画を手放す
  setTimeout(() => back || gone.forEach(c => clips.includes(c) || URL.revokeObjectURL(c.url)), 9000);
}
onClick('clipdrop', id => {
  const clip = findClip(id);
  if (clip) removeClips([clip], '一覧から消しました。写真アプリの動画は残っています');
});
ACTIONS.clipclear = () => removeClips(clips, '全部消しました。写真アプリの動画は残っています');

/* ---- 測る動画を開く・閉じる ---- */
function keepClipState() {
  if (mainClip) Object.assign(mainClip, { marks: contactMarks, shapes: drawnShapes });
}
function closeClip() {
  closeMeasure();
  keepClipState();
  mainClip = null;
  mainFrames = null;
  mainFps = 0;
  contactMarks = [];
  drawnShapes = [];
  clipKey = '';
  byId('see').hidden = true;
  mainVideo().removeAttribute('src');
  mainVideo().load();
  drawNotes();
}
async function openClip(clip, measure) {
  keepClipState();
  mainClip = clip;
  byId('see').hidden = true;
  drawnShapes = clip.shapes;
  contactMarks = clip.marks;
  mainFrames = clip.frames;
  mainFps = clip.fps;
  mainVideo().src = clip.url;
  mainVideo().load();
  drawClips();
  drawContactResult();
  redrawInk();
  drawShot();
  if (!clip.fps) {
    let times = null,
      fps = 0;
    try {
      times = await readFrameTimes(clip.file);
      fps = times ? fpsOf(times) : 0;
    } catch (err) {
      logError('コマの読み取り', err);
    }
    // 調べている間に、別の動画へ変えていたら捨てる
    if (clip !== mainClip) return;
    if (!fps) {
      if (mainVideo().readyState < 1)
        await new Promise(ok => mainVideo().addEventListener('loadeddata', ok, { once: true }));
      fps = await measureFps(mainVideo()).catch(() => 30);
      if (clip !== mainClip) return;
    }
    Object.assign(clip, { frames: times, fps });
    mainFrames = times;
    mainFps = fps;
  }
  drawShot();
  drawContactResult();
  drawFrameNo();
  if (measure && currentView === 'video' && videoMode === 'see' && (shotOf() || byId('slow').value)) openMeasure();
}
byId('file').onchange = e => {
  const files = [...e.target.files];
  e.target.value = ''; // 同じ動画をもう一度選べるようにする
  if (!files.length) return;
  const picked = addClips(files);
  // 1本だけなら、そのまま測る画面へ。何本もあるときは、一覧から選んでもらう
  openClip(picked[0], picked.length === 1);
};
mainVideo().onerror = () => {
  if (mainClip) showToast('この動画形式は開けません。別の動画で試してください');
};

/* ---- 2本を比べる ---- */
const compareVideos = [byId('cv0'), byId('cv1')];
const compareClips = [null, null];
const compareOffsets = [0, 0];
const compareFrames = [null, null];
let pickingSlot = 0,
  compareTouched = false; // 自分で外したあとは、勝手に入れない
/* i 番目に動画を入れる。null なら空にする */
function setCompareClip(i, clip) {
  const v = compareVideos[i];
  v.pause();
  if (compareClips[i]) Object.assign(compareClips[i], { start: compareOffsets[i], view: compareViews[i] });
  compareClips[i] = clip;
  compareFrames[i] = clip?.frames || null;
  compareOffsets[i] = clip?.start || 0;
  compareViews[i] = { ...(clip?.view || VIEW_START) };
  if (clip) {
    v.src = clip.url;
    if (!clip.frames)
      readFrameTimes(clip.file)
        .then(t => {
          // fps も入れておくと、測るときに調べ直さずに済む
          if (t) Object.assign(clip, { frames: t, fps: fpsOf(t) });
          compareClips.forEach((c, n) => c === clip && (compareFrames[n] = t));
        })
        .catch(err => logError('コマの読み取り', err));
  } else v.removeAttribute('src');
  v.load();
  drawCompareSlots();
}
function drawCompareSlots() {
  setHtml(
    byId('cslots'),
    compareClips
      .map((c, i) =>
        c
          ? `<div class="clip cslot"><button data-cpick="${i}" aria-label="動画${i + 1}を変える">${c.thumb ? `<img src="${safeImageUrl(c.thumb)}" alt="">` : '<i></i>'}<span><b>動画${i + 1}</b><br>変える</span></button><button class="clipx" data-cdrop="${i}" aria-label="動画${i + 1}を消す">×</button></div>`
          : `<button class="cempty" data-cpick="${i}">＋ 動画${i + 1}</button>`,
      )
      .join(''),
  );
  const n = compareClips.filter(Boolean).length;
  byId('cbox').hidden = !n;
  if (!n) setFull(false);
  else followTurn();
  for (const id of ['two', 'cadjs']) byId(id).classList.toggle('one', n === 1);
  document.querySelectorAll('.cadj').forEach((el, i) => (el.hidden = !compareClips[i]));
  compareVideos.forEach((v, i) => (v.parentElement.hidden = !compareClips[i]));
  byId('cmore').hidden = n < 2;
  byId('c-pp').textContent = compareVideos.some(v => !v.paused) ? '停止' : n === 2 ? '同時に再生' : '再生';
  drawViews();
}
/* 開いた動画があればその中から、なければスマホの中から選ぶ */
onClick('cpick', i => {
  pickingSlot = +i;
  if (!clips.length) return byId('cfile').click();
  openDialog(
    dialogHead(`動画${pickingSlot + 1}を選ぶ`) +
      `<button class="go w100" data-act="cfile">スマホから選ぶ</button><h3 class="up18">開いた動画</h3><div class="tray wrap">${clips
        .map(
          c =>
            `<div class="clip"><button data-cuse="${c.id}" aria-pressed="${c === compareClips[pickingSlot]}" aria-label="${clipName(c)}">${clipFace(c)}</button></div>`,
        )
        .join('')}</div>`,
  );
});
onClick('cuse', id => {
  dialogEl.close();
  const clip = findClip(id);
  if (clip && clip !== compareClips[pickingSlot]) setCompareClip(pickingSlot, clip);
});
ACTIONS.cfile = () => byId('cfile').click();
byId('cfile').onchange = e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  if (dialogEl.open) dialogEl.close();
  const [a, b] = addClips(files),
    other = 1 - pickingSlot;
  setCompareClip(pickingSlot, a);
  // 2本まとめて選んだら、もう片方が空いていればそこへ
  if (b && !compareClips[other]) setCompareClip(other, b);
};
/* 比べる画面から外す。動画は「測る」の一覧に残るので、また選べる */
function clearCompare(list, msg) {
  const before = [...compareClips];
  compareTouched = true;
  list.forEach(i => setCompareClip(i, null));
  showUndo(msg, () => before.forEach((c, i) => c && !compareClips[i] && clips.includes(c) && setCompareClip(i, c)));
}
onClick('cdrop', i => clearCompare([+i], `動画${+i + 1}を消しました`));
ACTIONS.cclear = () => clearCompare([0, 1], '2本とも消しました');
ACTIONS.cswap = () => {
  const [a, b] = compareClips;
  setCompareClip(0, null);
  setCompareClip(1, null);
  setCompareClip(0, b);
  setCompareClip(1, a);
};
/* 「比べる」を開いたとき、まだ空なら、最後に開いた2本を入れておく */
function fillCompare() {
  if (compareTouched || compareClips.some(Boolean) || clips.length < 2) return;
  clips.slice(-2).forEach((c, i) => setCompareClip(i, c));
}
[0, 1].forEach(i => {
  compareVideos[i].onloadedmetadata = () => {
    const v = compareVideos[i];
    byId('cs' + i).max = v.duration || 1;
    byId('cs' + i).value = compareOffsets[i];
    v.currentTime = Math.max(0.001, compareOffsets[i]);
    drawViews();
  };
  compareVideos[i].onerror = () => {
    if (compareClips[i]) showToast('動画' + (i + 1) + 'は開けない形式です');
  };
  byId('cs' + i).oninput = e => {
    compareVideos.forEach(v => v.pause());
    compareOffsets[i] = +e.target.value;
    compareVideos[i].currentTime = compareOffsets[i];
  };
  compareVideos[i].onplay = compareVideos[i].onpause = drawCompareSlots;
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
let compareLayout = '',
  overlayTarget = 1; // 「重ねる」で動かすほう
/* ---- それぞれの大きさと位置 ----
 * s 倍率、x と y は動画の幅と高さに対するずれ（%）。2本指で大きさ、1本指で位置を変える。
 * auto は、まだ指で変えていない印。枠に合わせた大きさで映す */
const VIEW_START = { s: 1, x: 0, y: 0, auto: true };
const compareViews = [{ ...VIEW_START }, { ...VIEW_START }];
const compareBoxes = compareVideos.map(v => v.parentElement);
const isMoved = v => !v.auto;
const isFull = () => document.body.classList.contains('cmpfull');
const isOverlay = () => compareLayout === 'ov' && compareClips.every(Boolean);
/* 左右に並べると幅が半分になるので、横長の動画は枠に合わせて大きくする。切れすぎないように2.5倍まで */
function autoScale(i) {
  const v = compareVideos[i],
    { offsetWidth: w, offsetHeight: h } = compareBoxes[i];
  if (compareLayout || !v.videoWidth || !w || !h || compareClips.filter(Boolean).length < 2) return 1;
  const shown = Math.min(w / v.videoWidth, h / v.videoHeight),
    fill = Math.max(w / v.videoWidth, h / v.videoHeight);
  return Math.min(2.5, fill / shown);
}
/* 今映っている大きさと位置 */
const viewNow = i => (compareViews[i].auto ? { s: autoScale(i), x: 0, y: 0 } : compareViews[i]);
function drawViews() {
  const over = isOverlay();
  compareVideos.forEach((v, i) => {
    const { s, x, y } = viewNow(i);
    v.style.transform = s !== 1 || x || y ? `translate(${x}%,${y}%) scale(${s})` : '';
    v.style.opacity = over && i === 1 ? byId('ovA').value : '';
    // 指で変えるまでは、動画の上でも画面を上下に動かせる
    compareBoxes[i].style.touchAction = over || isFull() || isMoved(compareViews[i]) ? 'none' : 'pan-y';
  });
  // 重ねるときは、上の動画の枠を下の動画の枠にそろえる
  compareBoxes[1].style.height = over ? compareBoxes[0].offsetHeight + 'px' : '';
  const moved = compareViews.some((v, i) => compareClips[i] && isMoved(v));
  byId('viewreset').hidden = !moved;
  byId('viewwhole').hidden = moved || compareClips.every((c, i) => !c || autoScale(i) === 1);
  byId('viewhint').hidden = moved;
  byId('ovc').hidden = !over;
  if (!over) return;
  setHtml(
    byId('ovt'),
    [0, 1].map(i => `<button data-ovtarget="${i}" aria-pressed="${i === overlayTarget}">動画${i + 1}</button>`).join(''),
  );
  const t = viewNow(overlayTarget);
  byId('ovS').value = t.s;
  byId('ovX').value = t.x;
  byId('ovY').value = t.y;
}
/* 動画 i を動かす。見失わないように、枠から完全には出ないようにする */
function setCompareView(i, s, x, y) {
  s = Math.min(6, Math.max(0.4, s));
  const edge = 50 * s,
    keep = n => Math.min(edge, Math.max(-edge, n));
  compareViews[i] = { s, x: keep(x), y: keep(y) };
  drawViews();
}
/* 画面の点（cx, cy）を指の下に保ったまま、倍率を s に変える */
function zoomCompare(i, s, cx, cy) {
  const box = compareBoxes[i].getBoundingClientRect(),
    v = compareVideos[i],
    w = v.offsetWidth || 1,
    h = v.offsetHeight || 1,
    old = viewNow(i),
    k = Math.min(6, Math.max(0.4, s)) / old.s,
    px = cx - (box.left + box.width / 2),
    py = cy - (box.top + box.height / 2);
  setCompareView(
    i,
    old.s * k,
    ((px - k * (px - (old.x * w) / 100)) / w) * 100,
    ((py - k * (py - (old.y * h) / 100)) / h) * 100,
  );
}
const moveCompare = (i, dx, dy) => {
  const o = viewNow(i),
    v = compareVideos[i];
  setCompareView(i, o.s, o.x + (dx / (v.offsetWidth || 1)) * 100, o.y + (dy / (v.offsetHeight || 1)) * 100);
};
compareBoxes.forEach((box, n) => {
  const touches = new Map(),
    target = () => (isOverlay() ? overlayTarget : n);
  let lastTap = null,
    travelled = 0,
    down = null;
  const middle = () => {
    const [a, b = a] = [...touches.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  box.addEventListener('pointerdown', e => {
    if (touches.size >= 2) return;
    if (!touches.size) {
      travelled = 0;
      down = { x: e.clientX, y: e.clientY };
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) travelled = 99; // 2本指は、軽く2回たたいたことにしない
    try {
      box.setPointerCapture(e.pointerId);
    } catch {
      // 指がもう離れていたとき
    }
  });
  box.addEventListener('pointermove', e => {
    const p = touches.get(e.pointerId);
    if (!p) return;
    const before = middle(),
      i = target();
    if (touches.size === 1 && travelled < 10) {
      // 動かし始めるまで：軽くたたいただけと、画面を上下に動かすときは、動画を動かさない
      const dx = Math.abs(e.clientX - down.x),
        dy = Math.abs(e.clientY - down.y),
        free = isOverlay() || isFull() || isMoved(compareViews[i]);
      if (free ? Math.hypot(dx, dy) < 5 : dx < 8 || dx < dy) return;
      travelled = 10.1;
    }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = middle();
    moveCompare(i, now.x - before.x, now.y - before.y);
    if (touches.size === 2 && before.d > 10) zoomCompare(i, (viewNow(i).s * now.d) / before.d, now.x, now.y);
  });
  const end = e => {
    if (!touches.delete(e.pointerId) || touches.size || e.type !== 'pointerup' || travelled > 10) return;
    // 軽く2回たたくと2倍、もう一度で元の大きさ
    const double = lastTap && e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
    lastTap = double ? null : { t: e.timeStamp, x: e.clientX, y: e.clientY };
    if (!double) return;
    const i = target();
    if (isMoved(compareViews[i])) resetView(i);
    else zoomCompare(i, viewNow(i).s * 2, e.clientX, e.clientY);
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  // パソコン：トラックパッドのつまむ動きと、Ctrl＋ホイール
  box.addEventListener(
    'wheel',
    e => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const i = target();
      zoomCompare(i, viewNow(i).s * Math.exp(-e.deltaY / 150), e.clientX, e.clientY);
    },
    { passive: false },
  );
});
function resetView(i) {
  compareViews[i] = { ...VIEW_START };
  drawViews();
}
ACTIONS.viewreset = () => [0, 1].forEach(resetView);
/* 横長の動画の、切れている左右まで全部映す */
ACTIONS.viewwhole = () => [0, 1].forEach(i => setCompareView(i, 1, 0, 0));
/* ---- 大きく見る ---- 画面いっぱいに動画と再生ボタンだけを出す。スマホを横にすると、さらに大きくなる */
let fullByTurn = false; // スマホを横にしたので、自動で大きくした
function setFull(on) {
  if (on === isFull()) return;
  fullByTurn = false;
  document.body.classList.remove('cmpadj');
  byId('cadjust').setAttribute('aria-pressed', false);
  document.body.classList.toggle('cmpfull', on);
  byId('cfull').textContent = on ? '× 閉じる' : '大きく見る';
  drawViews();
  if (!on) byId('two').scrollIntoView({ block: 'center' });
}
/* 大きく見たまま、2本の開始位置を合わせる */
ACTIONS.cadjust = () => byId('cadjust').setAttribute('aria-pressed', document.body.classList.toggle('cmpadj'));
/* 比べているときにスマホを横にすると、自動で画面いっぱいにする。縦に戻すと元に戻る。
 * 横のまま「閉じる」を押したときは、次に向きを変えるまで閉じたまま */
const sideways = matchMedia('(orientation: landscape) and (max-height: 520px)');
let closedSideways = false;
function followTurn() {
  if (!sideways.matches) {
    closedSideways = false;
    if (fullByTurn) setFull(false);
    return;
  }
  if (isFull() || closedSideways || currentView !== 'video' || videoMode !== 'cmp' || !compareClips.some(Boolean)) return;
  setFull(true);
  fullByTurn = true;
}
sideways.addEventListener('change', () => {
  drawTurnHint();
  followTurn();
});
ACTIONS.cfull = () => {
  closedSideways = sideways.matches && isFull();
  setFull(!isFull());
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !dialogEl.open) setFull(false);
});
onClick('ovtarget', i => {
  overlayTarget = +i;
  drawViews();
});
const boxResize = new ResizeObserver(drawViews);
onStart(() => compareBoxes.forEach(b => boxResize.observe(b)));
function setCompareLayout(k) {
  compareLayout = k;
  byId('two').className = 'two ' + k + (compareClips.filter(Boolean).length === 1 ? ' one' : '');
  setHtml(
    byId('clay'),
    COMPARE_LAYOUTS.map(
      x => `<button data-layout="${x[0]}" aria-pressed="${x[0] === k}">${x[1]}</button>`,
    ).join(''),
  );
  drawViews();
}
byId('ovA').oninput = drawViews;
['ovS', 'ovX', 'ovY'].forEach(
  id => (byId(id).oninput = () => setCompareView(overlayTarget, +byId('ovS').value, +byId('ovX').value, +byId('ovY').value)),
);
const nudgeCompare = (i, n) => {
  compareVideos.forEach(v => v.pause());
  if (!compareVideos[i].duration) return;
  compareOffsets[i] = Math.min(Math.max(0, compareOffsets[i] + n / (compareFrames[i] ? fpsOf(compareFrames[i]) : 30)), compareVideos[i].duration);
  byId('cs' + i).value = compareOffsets[i];
  compareVideos[i].currentTime = compareOffsets[i];
};
onClick('layout', setCompareLayout);
onClick('nudge', v => nudgeCompare(...v.split('/').map(Number)));

fileReady('clips.js', '1.30');
