'use strict';
/* schema.js
 * 保存データの形：足りない項目の補い、おかしな値の直し、古い版からの引き上げ
 *
 * データの形を変えるときは SCHEMA_VERSION を1つ上げ、MIGRATIONS に「前の版 → 次の版」を足す。
 */
const SCHEMA_VERSION = 2;
const MIGRATIONS = {
  // 1 → 2：版の番号がなかったころのデータ。通過タイムの空の項目を落とす
  1: data => {
    for (const r of Object.values(data.records || {}))
      if (isPlainObject(r) && isPlainObject(r.sp))
        r.sp = Object.fromEntries(Object.entries(r.sp).filter(([, t]) => +t > 0));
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
const asMenuItems = v =>
  Array.isArray(v)
    ? v
        .filter(m => isPlainObject(m) && asText(m.name))
        .map(m => ({
          ...m,
          name: asText(m.name),
          detail: asText(m.detail) ?? '',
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
const asRunMarks = v =>
  asObjectList(v)
    ?.map(x => ({ m: asNumber(x.m), t: asText(x.t) ?? '' }))
    .filter(x => x.m >= 0);
const asRunItems = v =>
  asObjectList(v)
    ?.map(x => ({ n: asText(x.n) ?? '', sec: asNumber(x.sec) ?? 0 }))
    .filter(x => x.n && x.sec > 0);
const asAnalysisResult = v =>
  isPlainObject(v)
    ? {
        ...v,
        summary: asText(v.summary) ?? '',
        good: asTextList(v.good) ?? [],
        issues: asObjectList(v.issues) ?? [],
        menu: asObjectList(v.menu) ?? [],
      }
    : undefined;

/* need：これがないと使えない項目　rest：[直し方, 使えないときの値]（書いていない項目はそのまま残す） */
const SCHEMA = {
  records: {
    need: { time: asPositive, dist: asText, date: asDate },
    rest: {
      how: [asText, '手動'],
      wind: [asNumber, null],
      meet: [asText, ''],
      memo: [asText, ''],
      sp: [asNumberMap, {}],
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
      rpe: [asText, ''],
      sleep: [asNumber, null],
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
    },
  },
  runs: {
    need: { date: asDate, km: asPositive, sec: asPositive },
    rest: {
      walk: [asNumber, 0],
      rest: [asNumber, 0],
      marks: [asRunMarks, []],
      items: [asRunItems, []],
      route: [asText, ''],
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
  analyses: { need: { date: asDate, r: asAnalysisResult }, rest: { phase: [asText, ''], at: [asNumber, 0] } },
  measures: { need: { date: asDate }, rest: { memo: [asText, ''] } },
  stills: {
    need: { date: asDate, img: asText },
    rest: { phase: [asText, ''], memo: [asText, ''], at: [asNumber, 0] },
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
  sets: { need: { name: asText }, rest: { items: [asMenuItems, []], wd: [asText, ''], memo: [asText, ''] } },
  notes: { need: { date: asDate }, rest: { title: [asText, ''], text: [asText, ''] } },
  plans: {
    need: { days: v => asObjectList(v)?.map(d => ({ ...d, items: asMenuItems(d.items) ?? [] })) },
    rest: { note: [asText, ''] },
  },
  check: { need: { items: asObjectList }, rest: {} },
  team: {
    need: {
      menu: asText,
      date: asDate,
      rows: v => asObjectList(v)?.map(r => ({ ...r, t: asNumberList(r.t) ?? [] })),
    },
    rest: {},
  },
  tvids: { need: { name: asText, date: asDate, url: asText }, rest: {} },
  settings: {
    rest: {
      dists: [asTextList],
      tags: [asTextList],
      care: [asTextList],
      helpX: [asTextList],
      skX: [asTextList],
      clubGroups: [asTextList],
      liftNames: [asTextList],
      reasons: [asTextList],
      skies: [asTextList],
      jogItems: [asObjectList],
      clubSeasons: [asTextList],
      clubThemes: [asTextList],
      rests: [asNumberList],
      works: [asNumberList],
      restsX: [asNumberList],
      worksX: [asNumberList],
      goals: [asNumberMap],
      goalBy: [asObject],
      evs: [asObject],
      steps: [asObjectList],
      home: [asObjectList],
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

fileReady('schema.js', '2026-12-22k');
