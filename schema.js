'use strict';
/* schema.js
 * 保存データの形：足りない項目の補い、おかしな値の直し、古い版からの引き上げ
 *
 * データの形を変えるときは SCHEMA_VERSION を1つ上げ、MIGRATIONS に「前の版 → 次の版」を足す。
 */
const SCHEMA_VERSION = 3;
const MIGRATIONS = {
  // 1 → 2：版の番号がなかったころのデータ。通過タイムの空の項目を落とす
  1: data => {
    for (const r of Object.values(data.records || {}))
      if (isPlainObject(r) && isPlainObject(r.sp))
        r.sp = Object.fromEntries(Object.entries(r.sp).filter(([, t]) => +t > 0));
    return data;
  },
  // 2 → 3：日誌の「きつさ」4段階を、ほかと同じ10段階の「キツさ」にそろえる。走ったコース（位置情報）は持たない
  2: data => {
    const scale = { 楽: 2, ふつう: 4, きつい: 7, 限界: 10 };
    for (const s of Object.values(data.sessions || {}))
      if (isPlainObject(s)) {
        s.hard ??= scale[s.rpe] || null;
        delete s.rpe;
      }
    for (const x of Object.values(data.runs || {})) if (isPlainObject(x)) delete x.route;
    return data;
  },
};
const isPlainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isISODate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(parseDate(v));

/* 項目ごとの直し方。使えない値のときは undefined を返す */
const asText = v => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined);
const asNumber = v => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && isFinite(n) ? n : undefined;
};
const asPositive = v => (asNumber(v) > 0 ? asNumber(v) : undefined);
const asDate = v => (isISODate(v) ? v : undefined);
const asTime = v => (/^\d{1,2}:\d{2}$/.test(v) ? v : undefined);
const asObject = v => (isPlainObject(v) ? v : undefined);
const asObjectList = v => (Array.isArray(v) ? v.filter(isPlainObject) : undefined);
const asTextList = v => (Array.isArray(v) ? v.map(asText).filter(x => x != null) : undefined);
const asTextMap = v =>
  isPlainObject(v)
    ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string'))
    : undefined;
const asNumberMap = v =>
  isPlainObject(v)
    ? Object.fromEntries(
        Object.entries(v)
          .map(([k, x]) => [k, asPositive(x)])
          .filter(([, x]) => x),
      )
    : undefined;
const asNumberList = v => (Array.isArray(v) ? v.map(asPositive).filter(Boolean) : undefined);
const asCountList = v => (Array.isArray(v) ? v.map(asNumber).filter(x => x >= 0) : undefined);
const asFlag = v => (typeof v === 'boolean' ? v : undefined);
const asMenuItems = v =>
  Array.isArray(v)
    ? v
        .filter(m => isPlainObject(m) && asText(m.name))
        .map(m => ({
          ...m,
          name: asText(m.name),
          detail: asText(m.detail) ?? '',
          // チーム練習の印
          ...(m.team !== undefined && { team: m.team === true }),
          // 欄（アップなど）、説明、隠す印
          ...(m.sec !== undefined && { sec: asText(m.sec) ?? 'main' }),
          ...(m.g !== undefined && { g: asText(m.g) ?? '' }),
          ...(m.note !== undefined && { note: asText(m.note) ?? '' }),
          ...(m.hide !== undefined && { hide: m.hide === true }),
          ...(m.times !== undefined && { times: asNumberList(m.times) ?? [] }),
          // 組の練習：中身の距離、間のレスト、タイムがどの距離か
          ...(m.parts !== undefined && { parts: asNumberList(m.parts) ?? [] }),
          ...(m.gaps !== undefined && { gaps: asCountList(m.gaps) ?? [] }),
          ...(m.tp !== undefined && { tp: asCountList(m.tp) ?? [] }),
        }))
    : undefined;
const asLiftItems = v =>
  asObjectList(v)
    ?.filter(x => asText(x.name))
    .map(x => ({
      ...x,
      name: asText(x.name),
      rest: asNumber(x.rest) ?? 180,
      sets: (asObjectList(x.sets) ?? [])
        .map(s => ({ ...s, w: asNumber(s.w), r: asPositive(s.r) }))
        .filter(s => s.w >= 0 && s.r),
    }));
const asRoutines = v =>
  isPlainObject(v)
    ? Object.fromEntries(Object.entries(v).map(([k, l]) => [k, asMenuItems(l)]).filter(([k, l]) => l && /^(up|drill|main|sup|down)$/.test(k)))
    : undefined;
const asPlanItems = v => asMenuItems(v)?.map(m => ({ ...m, g: asText(m.g) ?? '', note: m.note ?? '' }));
const asFileRefs = v =>
  asObjectList(v)
    ?.filter(f => validFileId(f.id))
    .map(f => ({ id: f.id, name: asText(f.name) ?? '写真', n: asPositive(f.n) ?? 1, ...(f.t && { t: true }) }));
/* need：これがないと使えない項目　rest：[直し方, 使えないときの値]（書いていない項目はそのまま残す） */
const SCHEMA = {
  records: {
    need: { time: asPositive, dist: asText, date: asDate },
    rest: {
      how: [asText, '手動'],
      wind: [asNumber, null],
      meet: [asText, ''],
      kind: [asText, ''],
      round: [asText, ''],
      rank: [asText, ''],
      memo: [asText, ''],
      sp: [asNumberMap, {}],
      // ハードルの歩数・リズム、跳躍の試技の並び
      steps: [asText],
      series: [asText],
    },
  },
  sessions: {
    idIsDate: true,
    rest: {
      items: [asMenuItems, []],
      body: [asNumberMap, {}],
      tags: [asTextList, []],
      why: [asTextList, []],
      sore: [asTextList, []],
      memo: [asText, ''],
      cond: [asText, ''],
      hard: [asPositive, null],
      sleep: [asNumber, null],
      team: [asFlag, false],
      files: [asFileRefs],
    },
  },
  club: {
    idIsDate: true,
    rest: {
      menu: [asText, ''],
      menus: [asTextMap, {}],
      season: [asText, ''],
      aim: [asText, ''],
      themes: [asTextList, []],
      review: [asText, ''],
      fix: [asText, ''],
      hard: [asPositive, null],
      files: [asFileRefs],
    },
  },
  // 作ったメニュー（部活のメニューを作る人のフォーム）
  plans: {
    need: { date: asDate },
    rest: {
      time: [asText, ''],
      place: [asText, ''],
      aim: [asText, ''],
      note: [asText, ''],
      items: [asPlanItems, []],
      files: [asFileRefs, []],
      at: [asNumber, 0],
    },
  },
  runs: {
    need: { date: asDate, km: asPositive, sec: asPositive },
    rest: {
      hard: [asPositive, null],
      text: [asText, ''],
      at: [asNumber, 0],
    },
  },
  lifts: {
    idIsDate: true,
    rest: {
      items: [asLiftItems, []],
      start: [asPositive, null],
      end: [asPositive, null],
      min: [asNumber, null],
      memo: [asText, ''],
    },
  },
  clubslots: {
    need: { wd: asText, start: asTime },
    rest: { end: [asText, ''], place: [asText, ''], aims: [asTextMap, {}], at: [asNumber, 0] },
  },
  cues: {
    need: { text: asText },
    rest: { phase: [asText, '全体'], state: [asText, 'now'], at: [asNumber, 0] },
  },
  measures: { need: { date: asDate }, rest: { memo: [asText, ''] } },
  stills: {
    need: { date: asDate, img: asText },
    rest: { phase: [asText, ''], memo: [asText, ''], clip: [asText, ''], t: [asNumber, 0], at: [asNumber, 0] },
  },
  meets: { need: { name: asText, date: asDate }, rest: { dist: [asText, ''], memo: [asText, ''] } },
  races: { need: { name: asText, date: asDate, time: asTime }, rest: { call: [asNumber, 20] } },
  gear: {
    need: { name: asText, from: asDate },
    rest: {
      kind: [asText, ''],
      wear: [asText, ''],
      pin: [asText, ''],
      memo: [asText, ''],
      limit: [asPositive, null],
    },
  },
  // 足合わせ：スタートブロック（front, back, angle）と、リレーのマーク（feet, who）、助走と歩数（feet, steps, check, pole）
  marks: {
    need: { name: asText },
    rest: {
      kind: [asText, 'block'],
      front: [asText, ''],
      back: [asText, ''],
      angle: [asText, ''],
      feet: [asText, ''],
      steps: [asText, ''],
      check: [asText, ''],
      pole: [asText, ''],
      who: [asText, ''],
      memo: [asText, ''],
    },
  },
  sets: { need: { name: asText }, rest: { items: [asMenuItems, []], wd: [asText, ''], memo: [asText, ''] } },
  notes: { need: { date: asDate }, rest: { title: [asText, ''], text: [asText, ''] } },
  check: { need: { items: asObjectList }, rest: {} },
  settings: {
    rest: {
      dists: [asTextList],
      tags: [asTextList],
      care: [asTextList],
      off: [asTextList],
      feat: [asObject],
      tips: [asTextList],
      clubGroups: [asTextList],
      liftNames: [asTextList],
      reasons: [asTextList],
      skies: [asTextList],
      clubSeasons: [asTextList],
      clubThemes: [asTextList],
      rests: [asNumberList],
      works: [asNumberList],
      restsX: [asNumberList],
      worksX: [asNumberList],
      goals: [asNumberMap],
      goalBy: [asObject],
      evs: [asObject],
      tries: [asObject],
      steps: [asObjectList],
      home: [asObjectList],
      routines: [asRoutines],
      libOrder: [asTextList],
      kindOrder: [asTextList],
      place: [asText],
    },
  },
};
/* 1件を使える形にして返す。使えないときは null */
function normalizeDoc(collection, id, doc) {
  if (!isPlainObject(doc)) return null;
  const { need = {}, rest = {}, idIsDate } = SCHEMA[collection] || {};
  if (idIsDate && !isISODate(id)) return null;
  const fixed = { ...doc };
  for (const k in need) {
    fixed[k] = need[k](doc[k]);
    if (fixed[k] === undefined || fixed[k] === '') return null;
  }
  for (const k in rest) {
    if (doc[k] === undefined) continue;
    const [fix, fallback] = rest[k];
    fixed[k] = doc[k] === null && fallback === null ? null : (fix(doc[k]) ?? fallback);
    if (fixed[k] === undefined) delete fixed[k];
  }
  // 項目そのものがないときも補う（日誌は sessionOf が補うので、そのままにする）
  if (!idIsDate) for (const k in rest) if (rest[k][1] != null) fixed[k] ??= rest[k][1];
  return fixed;
}
/* 1つの種類をまとめて直す。bad は使えなかった件数 */
function normalizeCollection(collection, docs) {
  const good = {};
  let bad = 0;
  for (const [id, doc] of Object.entries(isPlainObject(docs) ? docs : {})) {
    const fixed = normalizeDoc(collection, id, doc);
    if (fixed) good[id] = fixed;
    else bad++;
  }
  return { good, bad };
}
/* 版の番号を見て、今の版まで順に引き上げる */
function migrateData(data, version) {
  for (let v = version || 1; v < SCHEMA_VERSION; v++) data = MIGRATIONS[v](data);
  return data;
}

fileReady('schema.js', '1.28');
