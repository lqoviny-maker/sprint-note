'use strict';
/* parse.js
 * 文章の読み取り：LINEやメモのメニューを、日付・欄（アップなど）・組・種目・説明に分ける
 *
 * parsePlan(文章) → [{ name, wd, date, time, place, aim, note, groups, items: [{ sec, g, name, detail, note }] }]
 *   sec 欄（SECTIONS）　g 組（全員なら ''）　note 種目の説明や連絡
 */
/* 練習の欄。印のない種目はメインに入れる */
const SECTIONS = [
  ['up', 'アップ'],
  ['drill', 'ドリル'],
  ['main', 'メイン'],
  ['sup', '補強'],
  ['down', 'ダウン'],
];
const SECTION_NAMES = Object.fromEntries(SECTIONS);
const sectionOf = m => (SECTION_NAMES[m.sec] ? m.sec : 'main');
/* 欄の順に並べる。[[欄, 名前, [[種目, 番号], …]], …]（空の欄は出さない） */
const bySection = rows =>
  SECTIONS.map(([k, t]) => [k, t, rows.filter(([m]) => sectionOf(m) === k)]).filter(x => x[2].length);

/* 欄の見出しに使われる言葉 */
const SECTION_WORDS = [
  ['up', /^(?:ウォー(?:ム|ミング)\s*アップ|w[-‐ ]?up|WU|アップ)$/i],
  ['drill', /^(?:ドリル|スプリントドリル|動き(?:作|づく)り|基本(?:動作|ドリル))$/],
  ['main', /^(?:本練(?:習)?|メイン(?:練習|メニュー|走)?|主練(?:習)?|走練(?:習)?|スプリント)$/],
  ['sup', /^(?:補強(?:運動)?|体幹(?:補強)?|ウ[エェ]イト(?:トレーニング)?|筋トレ|フィジカル)$/],
  ['down', /^(?:クール?(?:リング)?\s*ダウン|c[-‐ ]?down|ダウン|整理体操)$/i],
];
const sectionWord = t => SECTION_WORDS.find(([, re]) => re.test(t))?.[0];
/* 組の名前。チームで作った組（clubGroups）も加えて見分ける */
const GROUP_WORDS =
  /^(?:短短|短長|長短|長長|短距離|中距離|長距離|中長距離?|跳躍|投擲|投てき|混成|マイル|四継|リレー|ショート|ミドル|ロング|男子|女子|初心者|[A-Za-z一二三四1-4](?:組|班|チーム|グループ|年生?))(?:組|班|チーム|グループ|ブロック|の人)?$/;
const groupNames = t => {
  const l = t.split(/[・･\/／&＆と、,]/).map(x => x.trim()).filter(Boolean);
  return l.length && l.length <= 4 && l.every(x => GROUP_WORDS.test(x) || clubGroups().includes(x)) ? l : null;
};

/* 書き方のゆれをそろえる */
function tidyLine(raw) {
  return raw
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248))
    .replace(/[．]/g, '.')
    .replace(/＝/g, '=')
    .replace(/[％]/g, '%')
    .replace(/[～]/g, '〜')
    .replace(/(\d)\uFE0F?\u20E3/g, '$1. ')
    .replace(/[✖✕╳❌⨯✗✘]\uFE0F?/gu, '×')
    .replace(/^\s*[✓✔☑▶►▷]\uFE0F?/u, '・')
    .replace(/^\s*(?:[⬆↑⤴☝👆]\uFE0F?[\u{1F3FB}-\u{1F3FF}]?)+/u, '↑')
    .replace(/[⬅👈]\uFE0F?/gu, '←')
    .replace(/[➡👉]\uFE0F?/gu, '→')
    .replace(/[⬇👇]\uFE0F?/gu, '')
    .replace(/\p{Extended_Pictographic}(?:[\uFE0F\u200D\u2640\u2642\u{1F3FB}-\u{1F3FF}]|\p{Extended_Pictographic})*/gu, m => (/^[©®™↔]/u.test(m) ? m : ''))
    .replace(/[\uFE0F\u200D\u200B\u{1F3FB}-\u{1F3FF}]/gu, '')
    .replace(/(\d\s*(?:m|本|回|秒|kg)?\s*[)）]?)\s*[xX*＊]\s*(?=[(（]?\d)/g, '$1×')
    .replace(/\*\*|__|`/g, '')
    .replace(/[\t ]+$/, '')
    .trim();
}
/* 時間の短い書き方（5'、5min、30"、R=5分）を、アプリが読める形にする */
/* r は1本ごと、R はセットの間。両方書いてあるときだけ分ける（片方だけなら、これまでどおり1本ごと）。
 * before：前の行までに読んだ内容。r と R を別の行に書いたときに使う */
const SMALL_R = /(^|[\s　、,(（])r\s*[:：=]?\s*(?=\d)/,
  LARGE_R = /(^|[\s　、,(（])R\s*[:：=]?\s*(?=\d)/g;
function tidyDetail(t, combo, before = '') {
  const between = combo ? 'つなぎ' : 'レスト';
  if (SMALL_R.test(t) || new RegExp(between + '\\s*\\d').test(before)) t = t.replace(LARGE_R, '$1セット間');
  const out = tidyRest(t, between);
  // 「つなぎ90秒　レスト10分」のように並んでいれば、あとのほうはセットの間
  return combo && /つなぎ\s*\d/.test(before + out) ? out.replace(/レスト(?=\s*\d)/g, 'セット間') : out;
}
/* 11"5（11秒5）や 1'05"3 のような設定タイムは、休む時間ではないので、書いてあるまま残す */
const GOAL_TIME = /((?:\d{1,2}\s?['’′]\s?)?\d{1,2}(?:["”″]|''|’’)\d{1,2}(?![\d'’′"”″]|\s*(?:m|本|回|秒|分|セット|[×x])))/;
const tidyRest = (t, between) =>
  t
    .split(GOAL_TIME)
    .map((x, i) => (i % 2 ? x : tidyTimes(x, between)))
    .join('')
    .replace(/\s{2,}|　{2,}/g, '　')
    .trim();
function tidyTimes(t, between) {
  return t
    .replace(/(^|[\s　、,(（])r\s*[:：=]\s*(?:wb|w\.b\.?|ウォークバック|walk\s*back)/gi, '$1ウォークバック')
    .replace(/(\d+)\s*['’′]\s*(\d{1,2})\s*(?:["”″]|''|’’)/g, '$1分$2秒')
    .replace(/(\d+)\s*(?:min(?:utes?)?|ｍｉｎ)\b\.?/gi, '$1分')
    .replace(/(\d+)\s*sec(?:onds?)?\b\.?/gi, '$1秒')
    .replace(/(\d+)\s*(?:["”″]|''|’’)/g, '$1秒')
    .replace(/(\d+)\s*['’′]/g, '$1分')
    .replace(/(?:set|セット)\s*(?:間|rest)(?=[\s:：=]*\d)/gi, 'セット間')
    .replace(/(\d+)\s*sets?\b/gi, '$1セット')
    .replace(/(^|[\s　、,(（])(?:rest|rec(?:overy)?|r)\s*[:：=＝]?\s*(?=\d)/gi, `$1${between}`)
    .replace(/(?:レペ(?:ティション)?間|本数?間|インターバル)\s*[:：=＝]?\s*(?=\d)/g, between);
}
const REST_LINE =
  /^[（(※・*]*\s*(?:レスト|休憩|休み時間|ウォークバック|WB|つなぎ|リカバリー|rest|r\s*[=:：]?\s*(?=\d)|r\s*[=:：]\s*(?=wb|w\.b|ウォーク|walk)|(?:セット|set|レペ|本数?)\s*間|インターバル\s*[:：=]?\s*\d|強度|設定|ペース|助走\s*\d)/i;
const NOTE_LINE = /^[（(]*\s*(?:※|＊|\*(?!\d)|注[:：意]|意識|ポイント|目的|目標|補足|備考|→|⇒|↑)/;
const POLITE = /(?:お願い|よろしく|ください|下さい|しましょう|ましょう|です|ます|ません|でした|ました|ように|こと|禁止|厳守|自由)[。!！〜~ー…]*$/;
const CLOCK = String.raw`\d{1,2}\s*(?:[:：]\s*\d{2}|時(?:\s*\d{1,2}\s*分|半)?)`;
const hasReps = t => /[×]\s*[(（]?\d|\d\s*(?:本|セット)/.test(t);
/* 種目ではなく、説明や連絡の文か */
const isSentence = t =>
  /。./.test(t) || (/。$/.test(t) && !hasReps(t)) || (POLITE.test(t) && !hasReps(t)) || (t.length >= 30 && !hasReps(t) && !/\d+\s*(?:m|分|秒|回)/.test(t));

/* 距離だけで書いてある種目（60×3、80m+120m×3、(120m+80m)×3セット） */
const RUN_LINE =
  /^[（(]?\s*(\d+(?:\.\d+)?)\s*(m|M|メートル)?((?:\s*(?:[+＋→]|m-|-)\s*\d+(?:\.\d+)?\s*(?:m|M)?)*)\s*[)）]?\s*(?:m\b)?\s*(?=[×]|$|[\s　(（@:：,、]|\d+\s*本)/;
function readRun(t) {
  const m = t.match(RUN_LINE);
  if (!m) return null;
  const parts = (m[1] + m[3]).match(/\d+(?:\.\d+)?/g).map(Number),
    unit = /m|M|メートル/.test(m[0]),
    rest = t.slice(m[0].length).trim();
  // 単位がないときは、20以上の数字に本数が続くものだけを距離とみなす
  if (!unit && !(parts.every(x => x >= 20 && x <= 5000) && /^(?:×|\d+\s*本)/.test(rest))) return null;
  if (!unit && /^×\s*\d+\s*(?:kg|回|秒|分)/.test(rest)) return null;
  const dist = parts.length > 1 ? `${parts.join('+')}m` : `${parts[0]}m`,
    reps = rest.replace(/^×\s*(\d+)(?=$|[\s　(（、,])/, parts.length > 1 ? '×$1セット' : '×$1本').replace(/^(\d+\s*本)/, '×$1');
  return { parts, name: parts.length > 1 ? dist : dist + '走', detail: (dist + (/^[×(（]/.test(reps) || !reps ? '' : '　') + reps).trim() };
}
/* 1つの種目を、名前・内容・説明に分ける */
function readItem(text) {
  const notes = [];
  let t = text.replace(/[\s　]+/g, ' ').trim();
  // 「←」の後ろは連絡
  const back = t.split(/\s*←\s*/);
  if (back.length > 1) {
    t = back.shift();
    notes.push(back.join(' '));
  }
  // 時刻は「動く時間」と間違えないように、説明へ移す
  t = t
    .replace(new RegExp(`[（(]\\s*(${CLOCK}[^)）]*)[)）]`, 'g'), (_, x) => (notes.push(x.trim()), ' '))
    .replace(new RegExp(`^(${CLOCK}\\s*(?:[〜~\\-–]\\s*(?:${CLOCK})?)?)\\s*(?=\\S)`), (_, x) => (notes.push(x.trim()), ''))
    .replace(/\s+/g, ' ')
    .trim();
  const foot = t.match(/^(.*?\S)\s*(?:※|＊)\s*(.+)$/);
  if (foot) {
    t = foot[1];
    notes.push(foot[2]);
  }
  const done = (name, detail) => ({
    name: name.replace(/[:：、,]$/, '').trim().slice(0, 60),
    detail: tidyDetail(detail.replace(/[、,]\s*(?=レスト|セット間|つなぎ|\d)/g, '　').trim(), /\+/.test(name + detail)).slice(0, 160),
    note: notes.join('\n').slice(0, 600),
  });
  const run = readRun(t);
  if (run) return { ...done(run.name, run.detail), run: run.parts };
  let m;
  // 「10分ジョグ」「5分間 体操」
  if ((m = t.match(/^(\d+(?:\s*[〜~\-–]\s*\d+)?\s*(?:分|秒|km|キロ))(?:間)?\s*(?:の)?\s*([^\d\s×:：].*)$/)) && !hasReps(m[2]))
    return done(m[2], m[1]);
  if ((m = t.match(/^([^:：]{1,30}?)\s*[:：]\s*(.+)$/)) && (!/\d$/.test(m[1]) || !/^\d/.test(m[2]))) return done(m[1], m[2]);
  if ((m = t.match(/^(\D+?)\s*[（(](.+)[)）]$/))) return done(m[1], m[2]);
  if ((m = t.match(/^(.*?[^\d\s×〜~\-.(（].*?)\s+((?:[（(]\s*)?(?:各|左右|片足|片脚|約|計|間隔)?\s*[\d×].*)$/))) return done(m[1], m[2]);
  if (!/^[\d(（]/.test(t) && (m = t.match(/^(\D*?[^\d\s各左右約計(（])((?:各|左右|約|計)?[（(]?\d.*)$/))) return done(m[1], m[2]);
  if ((m = t.match(/^(.+?)\s*(×\s*\d.*)$/))) return done(m[1], m[2]);
  if ((m = t.match(/^(\S+)\s(.+)$/)) && (REST_LINE.test(m[2]) || /\d/.test(m[2]))) return done(m[1], m[2]);
  return done(t, '');
}
/* 「、」や「→」で並べて書いた種目を分ける。かっこの中と、レストなどの続きは分けない */
function readItems(text) {
  const parts = [];
  const arrows = text.split(/\s*→\s*/),
    list = arrows.length > 1 && arrows.every(x => x && !/^\d/.test(x)) ? arrows : [text];
  for (const chunk of list)
    chunk
      .split(/[、，,／](?![^（(]*[）)])|\s\/\s/)
      .map(x => x.trim())
      .filter(Boolean)
      .forEach(x => (parts.length && (REST_LINE.test(x) || /^\d+\s*(?:%|本|セット|分|秒)/.test(x)) ? (parts[parts.length - 1] += '　' + x) : parts.push(x)));
  return parts.map(readItem).filter(x => x.name);
}
/* 年が書いていない日付は、今日に一番近い年にする */
const LOOK_BACK = 120; // これより前の日付は、来年の予定とみなす（12月に「7/1」と書いたら、次の7月）
function nearestDate(y, mo, d, wd) {
  const now = parseDate(todayISO()),
    days = (y ? [+y] : [-1, 0, 1].map(k => now.getFullYear() + k)).map(Y => new Date(Y, mo - 1, d)).filter(x => x.getDate() === +d),
    // 曜日も書いてあれば、曜日の合う年を選ぶ
    sameDay = wd && !y ? days.filter(x => WEEKDAYS[x.getDay()] === wd) : [],
    ago = x => (now - x) / 864e5,
    cost = x => (ago(x) > LOOK_BACK ? 1000 : 0) + Math.abs(ago(x)),
    pick = (sameDay.length ? sameDay : days).sort((a, b) => cost(a) - cost(b))[0];
  return pick ? toISODate(pick) : '';
}
const DATE_HEAD =
  /^[【\[(（〈《<■●◆◇▼□#\s]*(?:(20\d\d)\s*[年\/.\-]\s*)?(\d{1,2})\s*(月|\/)\s*(\d{1,2})\s*(日)?\s*(?:[(（]?\s*([月火水木金土日])(?:曜日?)?\s*(?:[・･\/]?\s*祝)?\s*[)）]?(?=$|[^一-龠]|の|練|メ))?\s*(.*)$/;
const WEEK_HEAD =
  /^[（(【\[■●◆]*\s*([月火水木金土日])(?:曜日?)?\s*(?=$|[\s:：)）】\]・\/、,-])[)）】\]]*\s*[:：・\/、,-]?\s*(.*)$/;
const WEEK_HEAD2 = /^[（(【\[■●◆]*\s*([月火水木金土日])曜日?[)）】\]]*\s*[:：・\/、,-]?\s*(.*)$/;
const DAY_OFF = /^(?:完全)?(?:休み|休養|オフ|off|レスト|rest)(?!\s*\d)/i;
const META = [
  ['time', /^(?:集合(?:時間|時刻)?|時間|開始|start)\s*[:：]?\s*/i],
  ['place', /^(?:場所|会場|集合場所)\s*[:：]?\s*/],
  ['aim', /^(?:ねらい|狙い|目的|テーマ|目標)\s*[:：]\s*/],
];

const guessSection = m =>
  /スキップ|もも上げ|腿上げ|ラダー|ドリル|ミニハードル|動き作り/.test(m.name)
    ? 'drill'
    : /^(?:アップ|ウォーム)/.test(m.name)
      ? 'up'
      : /ダウン$/.test(m.name)
        ? 'down'
        : /スクワット|プランク|腹筋|背筋|体幹|補強|ベンチ|デッドリフト|クリーン|ヒップスラスト|腕立て|懸垂|ノルディック/.test(m.name)
          ? 'sup'
          : 'main';
function parsePlan(text) {
  const out = [];
  let cur = null,
    week = '',
    sec = 'main',
    group = '',
    head = null, // まだ種目が続いていない見出し（「ドリル」とだけ書いた行）
    gap = false,
    columns = [],
    mainNote = '', // 「本練←計測お願いします」の連絡。組ごとの最初の種目に付ける
    noted = [];
  const start = (name, wd, date = '') => {
    flush();
    dropMainNote();
    cur = { name, wd, date, time: '', place: '', aim: '', note: '', groups: [], items: [] };
    out.push(cur);
    sec = 'main';
    group = '';
  };
  const need = () => cur || start('', week);
  const last = () => cur?.items.at(-1);
  /* どの種目にも付けられなかった「本練」への連絡は、全体の連絡に入れる */
  const dropMainNote = () => {
    if (mainNote && !noted.length) addNote(mainNote, true);
    mainNote = '';
    noted = [];
  };
  const put = item => {
    need();
    if (mainNote && sec === 'main' && !noted.includes(group)) {
      item = { ...item, note: [mainNote, item.note].filter(Boolean).join('\n') };
      noted.push(group);
    }
    cur.items.push({ sec, g: group, name: item.name, detail: item.detail || '', note: item.note || '', run: item.run });
  };
  const addNote = (t, toBlock) => {
    t = t.replace(/^[（(]*\s*(?:※|＊|\*|↑)\s*/, '').replace(/^\s*[:：]\s*/, '').trim();
    if (/^[^（(]*[)）]$/.test(t)) t = t.replace(/[)）]$/, '');
    if (!t) return;
    need();
    const x = !toBlock && last();
    if (x) x.note = (x.note ? x.note + '\n' : '') + t;
    else cur.note = (cur.note ? cur.note + '\n' : '') + t;
  };
  /* 見出しだけで終わった「ドリル」「ダウン」は、それ自体を種目にする */
  function flush() {
    if (!head) return;
    const h = head;
    head = null;
    if (h.sec === 'main') {
      if (h.note) mainNote = h.note;
      return;
    }
    cur.items.push({ sec: h.sec, g: h.g, name: h.word, detail: '', note: h.note || '' });
  }
  const openSection = (k, word, note) => {
    need();
    flush();
    dropMainNote();
    if (k !== 'main' || !group) group = '';
    sec = k;
    head = { sec: k, word, note, g: group };
  };
  const openGroup = names => {
    need();
    flush();
    if (sec === 'up' || sec === 'drill') sec = 'main';
    group = names.join('・');
    names.forEach(g => cur.groups.includes(g) || cur.groups.push(g));
  };
  const add = t => {
    const items = readItems(t);
    if (!items.length) return;
    // 「ドリル」のすぐ後に「60×3」と来たら、ドリルは1つの種目で、走る練習はメイン
    // 「アップ」とだけ書いて、すぐ走る練習が続くときも同じ
    const { run, name, detail } = items[0];
    if (
      (sec === 'up' || sec === 'drill') &&
      ((run && Math.max(...run) >= 50) || (sec === 'up' && head && /\d\s*m\s*×/.test(detail) && !/流し|ジョグ|スキップ|もも|ドリル|ウィンド|WS/i.test(name)))
    ) {
      flush();
      sec = 'main';
    }
    if (head) {
      if (head.sec === 'main') mainNote = head.note || '';
      else if (head.note) items[0].note = [head.note, items[0].note].filter(Boolean).join('\n');
      head = null;
    }
    items.forEach(put);
  };

  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const l = tidyLine(raw);
    if (!l || /^[-=_*・\s|:―—─━〜~ー]+$/.test(l)) {
      gap = !l;
      continue;
    }
    const wasGap = gap;
    gap = false;
    /* 表（| や タブで区切ったもの） */
    if (/^\|.*\|$/.test(l) || l.includes('\t')) {
      const c = l.replace(/^\||\|$/g, '').split(/\||\t/).map(x => x.trim());
      if (/曜日|メニュー|種目|内容|レスト/.test(c.join('')) && !/\d/.test(c.join(''))) {
        columns = c;
        continue;
      }
      // 「レスト」の列は、時間だけが書いてあっても分かるように言葉を足す
      c.forEach((x, i) => /レスト|休憩/.test(columns[i] || '') && /^\d/.test(x) && (c[i] = 'レスト' + x));
      const w = c[0].match(/^([月火水木金土日])(曜日?)?$/);
      if (w || !c[0]) c.shift();
      if (w) {
        const d = WEEKDAYS.indexOf(w[1]);
        if (!cur || cur.wd !== d) start('', d);
      }
      const f = c.filter(Boolean);
      if (!f.length || /^(休み|オフ|off|rest)$/i.test(f[0])) continue;
      need();
      if (f.length === 1) add(f[0]);
      else put({ name: f[0].slice(0, 60), detail: tidyDetail(f.slice(1).join('　')).slice(0, 160) });
      continue;
    }
    /* 日付の見出し */
    const D = l.match(DATE_HEAD);
    if (
      D &&
      +D[2] >= 1 && +D[2] <= 12 && +D[4] >= 1 && +D[4] <= 31 &&
      !/^(?:本|回|m|セット|×|%|kg)/.test(D[7]) &&
      (D[3] === '月' || D[6] || D[1] || !D[7] || /^(?:の|練習|メニュー|[】\])）])/.test(D[7]))
    ) {
      const date = nearestDate(D[1], D[2], D[4], D[6]),
        title = D[7].replace(/^[】\])）\s:：]+|[】\])）〉》>\s:：]+$/g, '').trim();
      if (date) {
        // 先に題名だけが書いてあったら、それに日付を足す
        if (cur && !cur.items.length && !head && !cur.date && cur.wd === '') cur.date = date;
        else start('', '', date);
        const place = title && !/^(?:の)?(?:部活|練習|メニュー|チーム)/.test(title) ? title : '';
        if (place && (hasReps(place) || /[、,]/.test(place))) add(place);
        if (place && !hasReps(place) && !/[、,]/.test(place)) cur.title = place;
        continue;
      }
    }
    const hash = /^#+\s*/.test(l),
      line = l.replace(/^#+\s*/, ''),
      bullet = /^(?:[・･\-–•●○◯▷◆◇■□▪*＊]|\d{1,2}\s*[.．)）](?!\d)|[①-⑳]|[(（]\d{1,2}[)）](?!\s*×))\s*/,
      body = line.replace(bullet, '').trim();
    if (!body) continue;
    /* 曜日の見出し */
    const w = body.match(WEEK_HEAD) || body.match(WEEK_HEAD2);
    if (w) {
      const d = WEEKDAYS.indexOf(w[1]);
      let t = w[2].replace(/[】\])）]+$/, '').trim();
      week = d;
      if (DAY_OFF.test(t)) {
        start('休み', d);
        continue;
      }
      if (t && (/\d/.test(t) || /[、，,]/.test(t))) {
        const m = t.match(/^([^\d、，,:：]{1,16}(?:の日|デー|day))\s*[:：]?\s*(.*)$/i);
        start(m ? m[1] : '', d);
        add(m ? m[2] : t);
      } else start(t, d);
      continue;
    }
    const br = body.match(/^[【\[〈《<](.+?)[】\]〉》>]\s*(.*)$/),
      mark = /^[■◆▼▽●★☆]/.test(line),
      nm = (br && !br[2] ? br[1] : body).replace(/^[▼▽★☆]\s*/, '').replace(/[:：]$/, '').trim();
    /* 欄の見出し：「アップ」「本練←連絡」「アップ：ジョグ10分、体操」 */
    const sm = nm.match(/^([^:：←→\s　（(]+(?:\s(?:アップ|ダウン|up|down))?)\s*(?:([:：←→]|\s|　|(?=[（(]))\s*(.*))?$/i),
      sk = sm && sectionWord(sm[1].trim());
    if (sk && !(sm[3] && /^[\d×]/.test(sm[3])) && !(sm[3] && REST_LINE.test(sm[3]))) {
      const rest = (sm[3] || '').trim();
      openSection(sk, sm[1].trim(), rest && (sm[2] === '←' || isSentence(rest) || /^[（(]/.test(rest)) ? rest.replace(/^[（(]|[)）]$/g, '') : '');
      if (rest && !head.note) add(rest);
      continue;
    }
    if (sk && sm[3]) {
      openSection(sk, sm[1].trim(), '');
      head = null;
      // 「メイン 200×5」の「メイン」は見出しなので、種目の名前にしない
      if (sk === 'main') {
        add(sm[3]);
        continue;
      }
      put(readItem(nm));
      continue;
    }
    /* 組の見出し：「短短」「▼短長」「短短：60×3」 */
    const gm = nm.match(/^([^:：←\s　]+)\s*(?:([:：←]|\s|　)\s*(.*))?$/),
      gs = (gm && groupNames(gm[1])) || (/^[▼▽]/.test(line) && !/\d/.test(nm) && nm.length <= 12 ? [nm] : null);
    // 「共通」「全員」と書いてあれば、そこから先は全員の種目
    if (group && /^(?:共通|全員|全体|両方)(?:メニュー|練習)?$/.test(nm)) {
      flush();
      group = '';
      noted.push('');
      continue;
    }
    if (gs) {
      openGroup(gs);
      const rest = gs[0] === nm ? '' : (gm?.[3] || '').trim();
      if (rest) (gm[2] === '←' || isSentence(rest) ? addNote(rest, true) : add(rest));
      continue;
    }
    /* 集合・場所・ねらい。種目より前に書いてあるものだけ */
    if (cur || br || !hasReps(body)) {
      const meta = META.find(([, re]) => re.test(nm) && nm.replace(re, '').trim() && !hasReps(nm));
      if (meta && !(cur?.items.length && meta[0] === 'aim')) {
        need();
        const rest = nm.replace(meta[1], '').trim();
        if (meta[0] === 'time') {
          const c = rest.match(new RegExp(`^(${CLOCK}(?:\\s*[〜~\\-–]\\s*(?:${CLOCK})?)?)[\\s　、,]*(.*)$`));
          if (c) {
            cur.time = c[1].replace(/\s/g, '');
            if (c[2]) cur.place ||= c[2].replace(META[1][1], '');
          } else cur.place ||= rest;
        } else cur[meta[0]] = rest;
        continue;
      }
    }
    if (/^持ち物\s*[:：]/.test(nm)) {
      addNote(nm, true);
      continue;
    }
    /* 題名：【○月の練習】「加速の日」「1日目」 */
    const isHead =
      hash || (br && !br[2]) || /[:：]$/.test(body) || /^(?:(?:第)?\s*\d+\s*(?:日目|回目)|day\s*\d+)/i.test(nm) || /の日$/.test(nm) || (/^[■◆]/.test(line) && !/\d/.test(nm));
    if (isHead && !REST_LINE.test(nm) && !NOTE_LINE.test(nm)) {
      if (cur && !cur.items.length && !cur.name && !head) cur.name = nm.slice(0, 40);
      else {
        start(nm.slice(0, 40), '');
        week = '';
      }
      continue;
    }
    if (!cur && !hasReps(nm) && /(?:練習メニュー|メニュー|練習内容)$/.test(nm) && nm.length <= 24) {
      start(nm, '');
      continue;
    }
    const prev = head ? null : last();
    /* 前の種目の続き：レスト、つなぎ、強さ */
    if (REST_LINE.test(body) && prev) {
      // 「※」や長い説明は分けて、時間だけを内容に入れる
      const r = body.replace(/^[（(※・*]+\s*/, '').replace(/[)）]$/, (c, i, all) => (/[（(]/.test(all) ? c : ''));
      prev.detail = ((prev.detail ? prev.detail + '　' : '') + tidyDetail(r, prev.run?.length > 1, prev.detail)).slice(0, 160);
      continue;
    }
    /* 組の練習の、距離ごとの強さ：「120m 90〜95%」 */
    const each = body.match(/^(\d+(?:\.\d+)?)\s*m?\s*(?:目|は|[:：@])?\s*(.*)$/);
    if (prev?.run?.length > 1 && each && prev.run.includes(+each[1]) && !hasReps(body) && !/^(?:回|秒|分|本)/.test(each[2])) {
      prev.detail = (prev.detail + `　${each[1]}m ${each[2]}`.trimEnd()).slice(0, 160);
      continue;
    }
    if (NOTE_LINE.test(body) || /^[（(]?↑/.test(l) || isSentence(body)) {
      if (head && !prev) head.note = [head.note, body.replace(/^(?:※|＊|\*|↑)\s*/, '')].filter(Boolean).join('\n');
      else addNote(body, !prev && !last());
      continue;
    }
    if (/^[（(][^)）]*[)）]$/.test(body) && prev && !hasReps(body) && !/^[（(]\s*\d/.test(body)) {
      addNote(body.replace(/^[（(]|[)）]$/g, ''));
      continue;
    }
    // 行をあけたあとの字下げのない短い説明（強さだけの行など）
    if (prev && !wasGap && /^(?:\d+\s*(?:[〜~\-–]\s*\d+)?\s*%|全力|流し?程度|MAX)[^×]{0,12}$/i.test(body)) {
      prev.detail = ((prev.detail ? prev.detail + '　' : '') + body).slice(0, 160);
      continue;
    }
    add(body);
  }
  flush();
  dropMainNote();
  // 欄の見出しがない文章では、名前から欄を決める
  for (const b of out) if (b.items.every(m => m.sec === 'main')) b.items.forEach(m => (m.sec = guessSection(m)));
  return out
    .filter(x => x.items.length)
    .map(({ title, ...x }) => ({
      ...x,
      note: [title, x.note].filter(Boolean).join('\n'),
      name:
        x.name ||
        (x.date ? `${+x.date.slice(5, 7)}/${+x.date.slice(8)}の練習` : x.wd !== '' ? WEEKDAYS[x.wd] + '曜の練習' : '貼り付けたメニュー'),
      items: x.items.map(({ run, ...m }) => m),
    }));
}
/* 自分で書いたメニュー：1行を1つの種目にして、書いた順のまま並べる。
 * 「アップ」とだけ書いた行も、そのまま種目になる。欄に分けたいときは「■アップ」と書く。
 * before：書き直す前の種目。変えていない行は、済みの印やタイムごとそのまま残す */
const FREE_HEAD = /^[■【●◆]\s*(.+?)\s*[】:：]?$/;
const freeLine = m => planTitle(m).replace(/\s+/g, ' ').trim();
function readFree(text, before = []) {
  const out = [],
    left = [...before],
    take = test => {
      const i = left.findIndex(test);
      return i < 0 ? null : left.splice(i, 1)[0];
    },
    lines = text.split(/\r?\n/).map(raw => {
      const l = raw.replace(/^[\s　]*[・\-‐•]\s*(?=\S)/, '').replace(/\s+/g, ' ').trim();
      return { raw, l, same: l && !FREE_HEAD.test(l) && !(REST_LINE.test(tidyLine(l)) && !hasReps(l)) ? take(m => freeLine(m) === l) : null };
    });
  let sec = 'main';
  for (const { raw, l, same } of lines) {
    if (!l) continue;
    const head = l.match(FREE_HEAD),
      prev = out.at(-1);
    if (head && sectionWord(head[1])) {
      sec = sectionWord(head[1]);
      continue;
    }
    if (same) {
      out.push({ ...same, sec, note: '' });
      continue;
    }
    const body = tidyLine(l).replace(/^(?:\d{1,2}[.)）]\s+|→\s*)/, '').replace(/\s*→$/, '');
    if (!body) continue;
    if (/^[※＊]/.test(body) && prev) {
      prev.note = [prev.note, body.slice(1).trim()].filter(Boolean).join('\n').slice(0, 600);
      continue;
    }
    if (REST_LINE.test(body) && prev && !hasReps(body)) {
      const next = { ...prev, detail: [prev.detail, tidyDetail(body, /\+/.test(prev.detail), prev.detail)].filter(Boolean).join('　').slice(0, 160) },
        kept = keptFields(prev, next);
      // 前に手で決めたレストなどが、書き足した文章より優先されないようにする
      for (const k of HAND_SET) if (!(k in kept)) delete next[k];
      out[out.length - 1] = next;
      continue;
    }
    // ふつうの文は区切らずに残す。長いときは、全文を説明に入れる
    if (isSentence(body) || body.length > 60 && !hasReps(body)) {
      out.push({ sec, name: body.length > 60 ? body.slice(0, 40) + '…' : body, detail: '', note: body.length > 60 ? body.slice(0, 600) : '' });
      continue;
    }
    for (const { run, ...m } of readItems(body)) {
      // 本数などを変えただけの種目は、済みの印とタイムを引き継ぐ
      const old = take(x => x.name === m.name);
      out.push({ ...(old && keptFields(old, m)), ...m, sec });
    }
  }
  return out;
}
/* 書き直した種目に引き継ぐもの。
 * やった記録（済み、タイム、終えた本数、メモ）と負荷の種類は、いつも残す。
 * 手で決めた本数やレストは、文章のほうを書き換えていなければ残す。書き換えたら、新しい文章に合わせる */
const HAND_SET = ['n', 'r', 'k', 'dm', 'parts', 'tp', 'p', 'walk', 'gaps'];
function keptFields(old, now) {
  const pick = keys => Object.fromEntries(keys.filter(k => old[k] !== undefined).map(k => [k, old[k]])),
    plain = m => ({ ...effectiveSets({ name: m.name, detail: m.detail, sec: old.sec }), m: metresPerRep({ name: m.name, detail: m.detail }) }),
    a = plain(old),
    b = plain(now),
    same = k => JSON.stringify(a[k]) === JSON.stringify(b[k]);
  return {
    ...pick(['g', 'src', 'from', 'team', 'done', 'times', 'memo', 'c', 'q']),
    ...(same('n') && pick(['n'])),
    ...(same('r') && pick(['r'])),
    ...(same('k') && pick(['k'])),
    ...(same('m') && pick(['dm'])),
    ...(same('parts') && pick(['parts', 'tp', 'p', 'walk'])),
    ...(same('parts') && same('gaps') && pick(['gaps'])),
  };
}
/* 決めた種目を、書き直せる文章に戻す */
function freeText(items) {
  const groups = bySection(items.map(m => [m]));
  return groups
    .map(([k, t, l]) => (onlyMain(items) ? '' : `■${t}\n`) + l.map(([m]) => freeLine(m) + (m.note ? m.note.split('\n').filter(Boolean).map(x => '\n※' + x).join('') : '')).join('\n'))
    .join('\n\n');
}
/* 欄に分けていない日。見出しを出さず、書いた順に並べる */
const onlyMain = items => items.every(m => sectionOf(m) === 'main');
/* 欄に分けずに書いた、ジョグや体操など。タイムの欄やレストは出さない */
const isEasyItem = m => /ジョグ|ジョギング|体操|ストレッチ|ウォーク$|^散歩|^アップ|^ウォー(?:ム|ミング)|ダウン$/.test(m.name) && !hasReps(m.detail || '');
/* 組を選んで、自分の分だけにする。'' を選ぶと全員分 */
const itemsForGroup = (items, g) => items.filter(m => !g || !m.g || m.g.split('・').includes(g));

fileReady('parse.js', '1.34');
