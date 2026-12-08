// Five Word Fortune generator 4, in the browser. A line-for-line port of generator/generator4.py.
// The two must give the same Reading for the same paste, date and time (gate G-GEN-PARITY).
// Every function here has a twin there with the same name; change them together or not at all.
//
//   await ready(now)         fetches assets/data/ (manifest, the core bank, the days of now's month and tomorrow's);
//                            `now` is optional. Call it again before build() if the page may have sat open into a new month.
//   validate(text, now)      never throws
//   build(text, now)         throws unless validate() says READ or FAILED
//
// `now` is a Date; its local fields (date, hour, minute, weekday) are what the generator reads.

export const VERSION = '4.1.0';
const SITE = 'fivewordfortune.com';
const EPOCH_MS = Date.UTC(2021, 5, 19);                           // Wordle 0
const MINUTES = { 1: 10, 2: 8, 3: 2, 4: 3, 5: 5, 6: 6 };
const SQ = { '\u2b1b': 'X', '\u2b1c': 'X', '\u{1f7e8}': 'Y', '\u{1f7e6}': 'Y', '\u{1f7e9}': 'G', '\u{1f7e7}': 'G' };
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];
const SPACING = 30;
const HABIT_PARTS = ['garnish/early', 'garnish/night', 'garnish/not_hard_mode'];
const MIN_REAL = 8;
const MAX_WORDS = 75;
const CLOSER_RESERVE = 6;
const REFLECT_CAP_S = 6 * 3600;
const FAME_CHANCE = { 1: 0.06, 2: 0.09, 3: 0.14, 4: 0.20, 5: 0.34, 6: 0.55 };
const NUDGE_RATE = 0.15;
const MOTIF_RATE = 0.11;
const REGION = 'US';
const LABELS = ['Action', 'Concentration', 'Observation', 'Communication', 'Reflection'];
const TOPIC_W = { work: 17, closeness: 15, friends: 11, energy: 10, home: 10, money: 9, play: 8,
  confidence: 7, learning: 5, outings: 5, talk: 3 };
const MOVE_W = { act: 22, wait: 18, reconnect: 12, speak: 12, clear: 12, rest: 12, reframe: 12 };

// ---------------------------------------------------------------- data
let D = null;
let HAVE = null;                                                  // the months whose days are loaded; null when the data was handed in whole
let CORE = null;                                                  // the core file those days belong to
export function __init(data) { D = data; HAVE = null; CORE = null; return D; }   // tests hand the data in; the browser uses ready()

let readyPromise = null;
export function ready(now) {
  const today = now || new Date(); const tomorrow = new Date(today.getTime() + 86400000);
  const mm = (d) => String(d.getMonth() + 1).padStart(2, '0');
  const wanted = [...new Set([mm(today), mm(tomorrow)])];
  if (D && (!HAVE || wanted.every((m) => HAVE.has(m)))) return Promise.resolve();
  if (readyPromise) return readyPromise.then(() => ready(now));   // a load is under way; afterwards, see whether it covered these months
  readyPromise = (async () => {
    const base = new URL('../data/', import.meta.url);
    const get = async (name, opts) => {
      const r = await fetch(new URL(name, base), opts);
      if (!r.ok) throw new Error('Five Word Fortune data: ' + name + ' answered ' + r.status);
      return r.json();
    };
    const man = await get('manifest.json', { cache: 'no-cache' });
    const keep = !!D && CORE === man.core;                        // a page left open into a new month: same bank, add the missing days
    const [core, ...months] = await Promise.all([keep ? null : get(man.core), ...wanted.map((m) => get(man.months[m]))]);
    const data = keep ? D : { pools: core.pools, media: core.media, motifs: core.motifs, themes: {}, born: {}, picks: {} };
    for (const x of months) for (const k of ['themes', 'born', 'picks']) Object.assign(data[k], x[k]);
    HAVE = new Set(keep ? [...HAVE, ...wanted] : wanted); CORE = man.core; D = data;
  })().then(() => { readyPromise = null; }, (e) => { readyPromise = null; throw e; });
  return readyPromise;
}

// ---------------------------------------------------------------- sha256 (synchronous; SubtleCrypto is async)
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
const ENC = new TextEncoder();
function sha256(str) {
  const msg = ENC.encode(str); const len = msg.length;
  const total = ((len + 9 + 63) >> 6) << 6;                         // whole 64-byte blocks: message, 0x80, zeros, 8-byte length
  const buf = new Uint8Array(total); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor((len * 8) / 4294967296)); dv.setUint32(total - 4, (len * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(32); const odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, h[i]);
  return out;
}

// ---------------------------------------------------------------- small helpers (each has a twin)
function pystr(x) { return x === null || x === undefined ? 'None' : String(x); }
function H(...parts) { return sha256(parts.map(pystr).join('|')); }
function be(b, n) { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[i]; return v; }
function u(...parts) { return be(H(...parts), 4) / 4294967296; }
function rnd(x) { return Math.floor(x + 0.5); }
function weighted(weights, ...seed) {
  let tot = 0;
  for (const k of Object.keys(weights)) tot += weights[k];
  let x = u(...seed) * tot; let last = null;
  for (const k of Object.keys(weights)) {
    last = k; x -= weights[k];
    if (x < 0) return k;
  }
  return last;
}
function words(t) { return (t || '').match(/[^ \t\n\r\f\v]+/g) || []; }
function first_word(t) { const m = /^[^A-Za-z0-9_]*([A-Za-z']+)/.exec(t || ''); return m ? m[1].toLowerCase() : ''; }
const STOP = new Set('about after again also always another around because before being between could every first from have into just keeps keep little maybe might more most much need only other over perhaps really should since some something still such than that their them then there these they thing things this those through today what when where which while with would your yours youre youve'.split(' '));
function stems(t) {
  const s = (t || '').toLowerCase().replace(/\u2019/g, "'").replace(/'/g, '');
  const out = new Set();
  for (const w of s.match(/[a-z]+/g) || []) if (w.length > 3 && !STOP.has(w)) out.add(w.slice(0, 5));
  return out;
}
function wkey(h) {
  let k = (h || '').toLowerCase().replace(/[^a-z]/g, '');
  for (const suf of ['ing', 'ed', 's']) {
    if (k.endsWith(suf) && k.length - suf.length >= 3) { k = k.slice(0, k.length - suf.length); break; }
  }
  return k.slice(0, 5);
}
function txt(e, late = false) {
  if (!e) return '';
  if ('ahead' in e) return late ? e.back : e.ahead;
  return e.text || '';
}
function themes_of(e) { return new Set(e.themes || []); }
function meets(a, b) { for (const x of a) if (b.has(x)) return true; return false; }       // Python: bool(a & b)
function commas(n) {
  let s = String(n); let out = '';
  while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
  return s + out;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function pad4(n) { return String(n).padStart(4, '0'); }
function clock(h, m) { return `${h % 12 || 12}:${pad2(m)} ${h < 12 ? 'am' : 'pm'}`; }
function date_of(num) {
  const d = new Date(EPOCH_MS + num * 86400000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: (d.getUTCDay() + 6) % 7 };
}
function today_num(now) { return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - EPOCH_MS) / 86400000); }
function py_weekday(now) { return (now.getDay() + 6) % 7; }
function gcd(a, b) { while (b) { const t = a % b; a = b; b = t; } return a; }
function by_id(a, b) { const x = a.id || '', y = b.id || ''; return x < y ? -1 : x > y ? 1 : 0; }

// ---------------------------------------------------------------- picking
function coprime_step(n, h) {
  let s = 1 + (h % Math.max(1, n - 1));
  while (gcd(s, n) !== 1) s += 1;
  return s;
}
function rotate(cands, num, seed, skip = 0) {
  if (!cands || !cands.length) return null;
  cands = cands.slice().sort(by_id);
  const n = cands.length; const e = cands[0];
  const week = 'weekday' in (e.when || {});
  const t = week ? Math.floor(num / 7) : num;
  if (HABIT_PARTS.includes(`${pystr(e.kind)}/${pystr(e.part)}`)) {
    const window = Math.ceil((SPACING + 1) / (week ? 7 : 1));
    const L = Math.floor(n / window);
    if (L >= 2) {
      const lane = be(H(...seed), 2) % L;
      if (skip < L) return cands[(t * L + ((lane + skip) % L)) % n];
    }
  }
  const h = be(H('pick', num, ...seed), 6);
  return cands[(h + skip * coprime_step(n, Math.floor(h / 1048576))) % n];
}
const NONE = new Set();
function rotate_avoid(cands, num, seed, { avoid = NONE, wordset = NONE, firsts = NONE, late = false } = {}) {
  for (let s = 0; s < Math.min(cands.length, 20); s++) {
    const c = rotate(cands, num, seed, s);
    if (c && !meets(themes_of(c), avoid) && !meets(stems(txt(c, late)), wordset) && !firsts.has(first_word(txt(c, late)))) return c;
  }
  return rotate(cands, num, seed);
}
function matches(e, cond) {
  const w = e.when || {};
  for (const k of Object.keys(w)) {
    const v = w[k];
    if (v === 'any' || v === null || v === undefined || !(k in cond)) continue;
    if (cond[k] !== v) return false;
  }
  return true;
}
function pool(key, cond, extra = null) {
  return (D.pools[key] || []).filter((e) => matches(e, cond) && (extra === null || extra(e)));
}

// ---------------------------------------------------------------- the clock and the grid claims
// A phrase that points at another day ("tomorrow morning", "last night's dinner") contradicts nothing and is removed first.
const FUTURE = /\b((tomorrow|tomorrow's|last|next|weekend|one|a free)[ \t]+(morning|breakfast|brunch|lunch|afternoon|evening|night|night's|dinner)|(until|in the)[ \t]+(morning|breakfast))\b/gi;
// The same list as generator4.py's TIME_SOURCES, in the same order.
const TIME_SOURCES = [
  ["mornings?|morning's|breakfast|sunrise|dawn", 'morning'],
  ['brunch', 'brunch'],
  ['lunch|lunches|lunchtime|noon|midday', 'lunch'],
  ['afternoons?', 'afternoon'],
  ['dinners?|supper|sunset', 'dinner'],
  ["tonight|tonight's|this evening|evenings?", 'tonight'],
  ['this weekend', 'weekend'],
  ['commute|workday|workdays|after work|before work|at work|to work|from work|lunch break|break room|meetings?|office|coworkers?|colleagues?|boss', 'work'],
  ['stretch of the workday|start of the workday|the workday', 'workday'],
  ['before work', 'beforework'],
  ['all day|long day|whole day|all afternoon|all morning|day trip', 'allday'],
  ['mow[a-z]*|lawn|trail|trails|hike|hiking|bike|biking|pedal|ramble|jog|jogging|garden|gardening|picnic|sunshine|sunlight|playground|streetlights', 'daylight'],
  ['flip-flops|public pool|swimming pool|sunscreen|beach|popsicle|popsicles|sprinkler|sunburn', 'summer'],
  ['snow[a-z]*|sled|sledding|mittens|icy|frost|frosty', 'winter']];
const TIME_RULES = TIME_SOURCES.map(([src, name]) => [new RegExp('\\b(' + src + ')\\b', 'i'), name]);
const WEEKDAY_KEY = { mon: 'mon', tues: 'tue', wednes: 'wed', thurs: 'thu', fri: 'fri', satur: 'sat', sun: 'sun' };
const TIME_ANY = new RegExp('\\b(' + TIME_SOURCES.map((x) => x[0]).join('|') + ')\\b|\\b(mon|tues|wednes|thurs|fri|satur|sun)day', 'i');
function rule_ok(name, h, wk, wd, month) {
  if (name === 'morning') return h < 11;
  if (name === 'brunch') return h >= 5 && h < 13;
  if (name === 'lunch') return h >= 5 && h < 14;
  if (name === 'afternoon') return h >= 5 && h < 16;
  if (name === 'dinner') return h >= 5 && h < 21;
  if (name === 'tonight') return h >= 5;
  if (name === 'weekend') return !(wd === 'sun' && h >= 17);
  if (name === 'work') return wk === 'work';
  if (name === 'workday') return h < 17;
  if (name === 'beforework') return h < 9;
  if (name === 'allday') return h >= 5 && h < 14;
  if (name === 'daylight') return h >= 5 && h < 20;
  if (name === 'summer') return month >= 5 && month <= 9;
  if (name === 'winter') return month >= 11 || month <= 3;
  return true;
}
function time_ok(text, hour, week, weekday, month) {
  if (!TIME_ANY.test(text || '')) return true;                    // most pieces name none: one search, not fifteen
  for (const m of text.matchAll(/\b(mon|tues|wednes|thurs|fri|satur|sun)day/gi)) {   // a named weekday must be today
    if (WEEKDAY_KEY[m[1].toLowerCase()] !== weekday) return false;
  }
  const t = (text || '').replace(FUTURE, ' ');
  for (const [rx, name] of TIME_RULES) if (rx.test(t) && !rule_ok(name, hour, week, weekday, month)) return false;
  return true;
}
const CLAIM_LAST = /\b(last row|final row|sixth (row|guess|try))\b/i;
const CLAIM_SLOW = /\b(took (its|their) time|rewarded patience|final letter|slow (finish|solve))\b/i;
function grid_ok(text, solve) {
  const t = text || '';
  if (CLAIM_LAST.test(t) && solve !== 6) return false;
  if (CLAIM_SLOW.test(t) && solve < 5) return false;
  return true;
}

// ---------------------------------------------------------------- validation
const HEADER = /Wordle[ \t\u00a0\u202f]+(\d{1,3}(?:[,.\u00a0\u202f ]\d{3})+|\d+)[ \t\u00a0\u202f]+([1-6Xx])\/6(\*?)/g;
const BLANK = /^[ \t\r\n\f\v\u00a0\u200b\ufeff]*$/;

export function validate(text, now) {
  const res = (outcome, reason = '', puzzle = null, score = null, hard = false, rows = null) =>
    ({ outcome, reason, puzzle, score, hard, rows: rows || [] });
  if (typeof text !== 'string' || BLANK.test(text)) return res('EMPTY');
  const heads = [...text.matchAll(HEADER)];
  if (!heads.length) return res('NOT_A_GRID', 'no-header');
  if (heads.length > 1) return res('NOT_A_GRID', 'two-headers');
  const num = parseInt(heads[0][1].replace(/[^0-9]/g, ''), 10); const score = heads[0][2].toUpperCase(); const hard = heads[0][3] === '*';
  const rows = []; let bad = false;
  for (const line of text.split(/\r\n|\r|\n/)) {
    let r = '';
    for (const c of line) if (c in SQ) r += SQ[c];
    if (r.length === 5) rows.push(r); else if (r.length > 0) bad = true;
  }
  if (bad) return res('NOT_A_GRID', 'bad-row', num, score, hard, rows);
  if (!rows.length) return res('NOT_A_GRID', 'no-rows', num, score, hard, rows);
  if (rows.length > 6) return res('NOT_A_GRID', 'too-many-rows', num, score, hard, rows);
  const early = rows.slice(0, -1).some((r) => r === 'GGGGG');
  if (score === 'X') {
    if (rows.length !== 6 || early || rows[rows.length - 1] === 'GGGGG') return res('NOT_A_GRID', 'failed-shape', num, score, hard, rows);
  } else {
    if (rows.length !== parseInt(score, 10)) return res('NOT_A_GRID', 'score-mismatch', num, score, hard, rows);
    if (rows[rows.length - 1] !== 'GGGGG') return res('NOT_A_GRID', 'not-solved-last-row', num, score, hard, rows);
    if (early) return res('NOT_A_GRID', 'solved-early', num, score, hard, rows);
  }
  const today = today_num(now);
  if (num > today) return res('NOT_A_GRID', 'future', num, score, hard, rows);
  if (num < today) return res('OLD', '', num, score, hard, rows);
  return res(score === 'X' ? 'FAILED' : 'READ', '', num, score, hard, rows);
}

// ---------------------------------------------------------------- features
function count(s, ch) { let n = 0; for (const c of s) if (c === ch) n++; return n; }
function sum(a) { let t = 0; for (const x of a) t += x; return t; }
function features(rows, num, now) {
  const L = rows.length - 1;
  const gr = rows.map((r) => count(r, 'G')); const ye = rows.map((r) => count(r, 'Y')); const k = rows.map((r, j) => gr[j] + ye[j]);
  let stalls = 0;
  for (let j = 0; j < Math.max(0, L - 1); j++) if (gr[j + 1] === gr[j]) stalls++;
  const ag = sum(gr.slice(0, L)); const ay = sum(ye.slice(0, L)); const share = ag + ay ? ag / (ag + ay) : null;
  const balance = share === null ? 'none' : (share > 0.6 ? 'green' : (share < 0.4 ? 'yellow' : 'balanced'));
  const first = [];
  for (let c = 0; c < 5; c++) {
    let fj = L;
    for (let j = 0; j < L; j++) if (rows[j][c] === 'G') { fj = j; break; }
    first.push(fj);
  }
  const fm = (first[0] + first[1]) / 2; const bm = (first[3] + first[4]) / 2;
  const direction = fm < bm ? 'front' : (fm > bm ? 'back' : 'even');
  const jump = L >= 1 ? 5 - gr[L - 1] : 5;
  let first_green = L + 1;
  for (let j = 0; j < L; j++) if (gr[j] > 0) { first_green = j + 1; break; }
  const range = (n) => Array.from({ length: Math.max(0, n) }, (_, i) => i);
  let voice;
  if (L === 0) voice = 'row1';
  else if (L === 5) voice = 'row6';
  else if (range(L).some((j) => k[j] === 0 && gr[j + 1] >= 3)) voice = 'comeback';
  else if (ay === 0) voice = 'clean_sweep';
  else if (L >= 3 && gr[L - 1] >= 3 && gr[L - 1] === gr[L - 2]) voice = 'almost_there';
  else if (gr[L - 1] <= 1 && ye.slice(0, L).filter((y) => y >= 1).length >= 3) voice = 'chase';
  else if (first_green >= 3) voice = 'slow_burn';
  else if (stalls === 0) voice = 'steady_climb';
  else voice = 'two_steps';
  let yb;
  if (ay === 0) yb = 'none';
  else if (range(L - 1).some((j) => gr[j + 1] === gr[j] && ye[j] === 0 && ye[j + 1] === 0)) yb = 'complacent';
  else if (range(L - 1).some((j) => ye[j] >= 1 && gr[j + 1] === gr[j])) yb = 'stalling';
  else yb = 'converts';
  const date = date_of(num);
  const h = now.getHours() + now.getMinutes() / 60;
  return { L, solve: L + 1, stalls, balance, direction, jump, voice, yb, first_green,
    greens: sum(gr), yellows: sum(ye), grays: 5 * rows.length - sum(gr) - sum(ye),
    weekday: DAYS[date.weekday], week: py_weekday(now) >= 5 ? 'weekend' : 'work',
    window: h < 5 ? 'night' : (h < 9 ? 'early' : (h >= 17 ? 'evening' : 'day')),
    late: h >= 21, month: date.month, day: date.day, year: date.year };
}

function axes(f, norm, num) {
  const band = f.solve <= 3 ? 'quick' : (f.solve === 4 ? 'middle' : 'long');
  let pace = { work: { quick: 'leisurely', middle: 'moderate', long: 'quick' },
    weekend: { quick: 'quick', middle: 'moderate', long: 'leisurely' } }[f.week][band];
  if (f.window === 'night') pace = 'quick';
  let company;
  if (f.window === 'night') company = 'alone';
  else if (f.stalls >= 2) company = 'others';
  else if (f.stalls === 0) company = 'alone';
  else company = u(norm, num, 'co') < 0.5 ? 'others' : 'alone';
  let novelty;
  if (f.balance === 'green') novelty = 'familiar';
  else if (f.balance === 'yellow') novelty = 'new';
  else novelty = u(norm, num, 'nov') < 0.5 ? 'familiar' : 'new';
  const bigv = f.jump >= 3 || f.voice === 'row1' || f.voice === 'comeback';
  let energy;
  if (f.window === 'night' || f.window === 'early') energy = 'calm';
  else if (bigv) energy = 'big';
  else if (f.week === 'weekend') energy = u(norm, num, 'en') < 0.66 ? 'big' : 'calm';
  else energy = 'calm';
  const media = f.window === 'night' ? 'off' : (energy === 'big' && f.week === 'weekend' ? 'out' : 'home');
  const soft = new Set();
  if (f.window !== 'night' && f.stalls === 1) soft.add('company');
  if (f.balance !== 'green' && f.balance !== 'yellow') soft.add('novelty');
  if (f.window !== 'night' && f.window !== 'early' && !bigv && f.week === 'weekend') soft.add('energy');
  return { pace, company, novelty, energy, media_energy: media, soft };
}

function risk_of(f) {
  if (f.voice === 'row6') return 'running_on_stress';
  if (f.voice === 'clean_sweep') return 'perfectionism';
  if (f.yb === 'complacent') return 'complacency';
  if (f.yb === 'stalling' && f.stalls >= 2) return 'stalling';
  if (f.direction === 'front') return 'follow_through';
  if (f.direction === 'back') return 'details';
  if (f.balance === 'green') return 'rigidity';
  if (f.balance === 'yellow') return 'indecision';
  return f.solve <= 3 ? 'rushing' : 'distraction';
}

// ---------------------------------------------------------------- day themes
const ELECTION_LINES = [
  "Today is a good day to forgive a wrong call, yours or someone else's.",
  'Every choice is a guess with your name on it, so go easy on the ones that missed.',
  'Good people make bad calls all the time, so forgive one today, starting with your own.',
  "Give one person, maybe yourself, a pass for a decision that didn't work out.",
  'A wrong decision is a lesson with a bill attached, so pay it, forgive it and move on.',
  'Nobody chooses right every time, and that includes you and everyone you know.',
  'Let one old wrong turn go today, whether you took it or someone else did.'];
const SMALL_BIZ_LINES = [
  "It's Small Business Saturday, so shop somewhere with a handful of reviews and leave a kind one.",
  "It's Small Business Saturday, and one fair review means more to a corner shop than you might think.",
  "It's Small Business Saturday, so if the parking was hard, that's on the parking, not the bakery."];
const NEIGHBOR_LINES = [
  "It's Good Neighbor Day, and the neighbor you disagree with might own the only shop vac on the street.",
  "It's Good Neighbor Day, so learn one name next door, whoever they cheer for.",
  "It's Good Neighbor Day, and a friendly wave costs nothing, even across a disagreement."];

function nov1_weekday(year) { return (new Date(Date.UTC(year, 10, 1)).getUTCDay() + 6) % 7; }
function pymod(a, n) { return ((a % n) + n) % n; }
function small_business_saturday(f) {
  if (f.month !== 11) return false;
  const first_thu = 1 + pymod(3 - nov1_weekday(f.year), 7);
  return f.day === first_thu + 21 + 2;
}
function election_day(f) {
  if (f.month !== 11) return false;
  const first_monday = 1 + pymod(0 - nov1_weekday(f.year), 7);
  return f.day === first_monday + 1;
}
function iso(f) { return `${pad4(f.year)}-${pad2(f.month)}-${pad2(f.day)}`; }
function day_items(f) {
  const key = `${pad2(f.month)}-${pad2(f.day)}`; const full = iso(f); const out = [];
  for (const k of Object.keys(D.themes)) {
    if (k === key || k === full) for (const it of D.themes[k]) if ((it.region || REGION) === REGION) out.push(it);
  }
  return out;
}
function day_theme(f, num) {
  if (f.month === 9 && f.day === 28) {
    return { label: 'Good Neighbor Day (neighbor theme)', holiday: true, theme_topic: 'home', move: 'reconnect',
      line: NEIGHBOR_LINES[f.year % NEIGHBOR_LINES.length] };
  }
  if (small_business_saturday(f)) {
    return { label: 'Small Business Saturday (review theme)', holiday: true, theme_topic: 'money', move: 'speak',
      line: SMALL_BIZ_LINES[f.year % SMALL_BIZ_LINES.length] };
  }
  if (election_day(f)) {
    return { label: 'US Election Day (forgiveness theme)', holiday: true, theme_topic: 'confidence', move: 'clear',
      line: ELECTION_LINES[f.year % ELECTION_LINES.length] };
  }
  const items = day_items(f);
  for (const it of items) if (it.holiday) return it;
  const byFame = items.slice().sort((a, b) => (b.fame || 1) - (a.fame || 1));
  for (const it of byFame) {
    const fame = it.fame || 1;
    const chance = fame in FAME_CHANCE ? FAME_CHANCE[fame] : 0.06;
    if (u('theme', num, it.label) < chance) return it;
  }
  if (D.motifs.length && u('motif-day', num) < MOTIF_RATE) {
    return Object.assign({}, D.motifs[(num * 7) % D.motifs.length], { motif: true });
  }
  return null;
}

const ANGLES = ['community', 'practical', 'understanding', 'act', 'react', 'humor', 'other_side'];
const ANGLE_BY_VOICE = { row1: 'act', comeback: 'act', row6: 'react', clean_sweep: 'practical', steady_climb: 'practical',
  chase: 'understanding', slow_burn: 'understanding', two_steps: 'community', almost_there: 'community' };
const HANDLE_RX = /^[A-Z][A-Za-z'\-]*$/;
function is_obj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
function good_line(s) { return typeof s === 'string' && words(s).length >= 4; }
function good_item(it) {
  return !!(is_obj(it) && it.slot === 'focus' && typeof it.handle === 'string' && HANDLE_RX.test(it.handle) && good_line(it.text));
}
function angle_of(theme, f, norm, num) {
  const src = theme.angles || {};
  const angles = {};
  for (const k of Object.keys(src).sort()) {
    const a = src[k];
    if (ANGLES.includes(k) && is_obj(a) && good_line(a.line)) angles[k] = a;
  }
  const names = Object.keys(angles);                              // already sorted
  if (!names.length) {
    const out = {};
    for (const k of Object.keys(theme)) if (k !== 'angles') out[k] = theme[k];
    return out;
  }
  let want = ANGLE_BY_VOICE[f.voice] || 'community';
  if ('humor' in angles && !['row6', 'comeback', 'almost_there'].includes(f.voice) && u(norm, num, 'humor') < 0.25) want = 'humor';
  else if ('other_side' in angles && u(norm, num, 'other') < 0.2) want = 'other_side';
  if (!(want in angles)) want = names[Math.floor(u(norm, num, 'angle') * names.length)];
  const a = angles[want];
  const move = a.move in MOVE_W ? a.move : (theme.move in MOVE_W ? theme.move : null);
  let item = null; const others = names.filter((k) => k !== want); const ls = stems(a.line);
  if (others.length) {
    const start = Math.floor(u(norm, num, 'item-angle') * others.length);
    for (let i = 0; i < others.length; i++) {
      const it = angles[others[(start + i) % others.length]].item;
      if (good_item(it)) {
        let shared = 0;
        for (const x of stems(it.text + ' ' + it.handle)) if (ls.has(x)) shared++;
        if (shared < 2) { item = it; break; }
      }
    }
  }
  const out = { label: theme.label === undefined ? null : theme.label, angle: want,
    theme_topic: theme.theme_topic === undefined ? null : theme.theme_topic, move, line: a.line, item };
  if (theme.holiday) out.holiday = true;
  return out;
}

function topic_of(f, norm, num, theme) {
  if (theme && theme.theme_topic in TOPIC_W) return theme.theme_topic;
  if (f.window === 'night') return f.week === 'work' ? 'energy' : 'play';
  const w = Object.assign({}, TOPIC_W);
  if (f.balance === 'green') for (const t of ['work', 'money', 'home']) w[t] *= 1.5;
  if (f.balance === 'yellow') for (const t of ['learning', 'play', 'friends']) w[t] *= 1.5;
  if (f.week === 'weekend') {
    for (const t of ['play', 'friends', 'outings', 'closeness']) w[t] *= 1.4;
    w.work *= 0.4;
  }
  if (f.window === 'early') w.closeness = 0;
  return weighted(w, norm, num, 'topic');
}
function move_of(f, norm, num) {
  const w = Object.assign({}, MOVE_W);
  if (f.stalls >= 2) { w.speak *= 1.8; w.reconnect *= 1.4; }
  if (f.direction === 'front') w.act *= 1.5;
  if (f.balance === 'yellow') { w.act *= 1.4; w.clear *= 1.3; }
  if (f.balance === 'green') w.reframe *= 1.6;
  if (f.voice === 'row6') { w.rest *= 2; w.wait *= 1.5; }
  if (f.voice === 'row1') w.act *= 2;
  return weighted(w, norm, num, 'move');
}

// ---------------------------------------------------------------- action, real picks
function sparse(c, num) {
  const seen = {};
  for (const m of c) seen[m.line] = m;
  const uniq = Object.keys(seen).sort().map((k) => seen[k]);
  const slot = num % (SPACING + 1);
  return slot < uniq.length ? uniq[slot] : null;
}
const DO_AXES = ['pace', 'company', 'novelty', 'energy'];
function action_pool(cands, cond, soft, act_topic) {
  const fits = (e, k) => {
    const w = (e.when || {})[k]; const c = cond[k];
    if (w === c) return true;
    if (k === 'energy' && act_topic === 'media' && (w === 'off' || c === 'off')) return false;
    return soft.has(k);
  };
  return cands.filter((e) => DO_AXES.every((k) => fits(e, k)));
}

// ---------------------------------------------------------------- lucky numbers, reflection, calendar
// Dec 7 ruling 4 (B-52): the rule comes from the weekday of the PUZZLE's date, Monday first.
//   pb: five of 1-69 and a bonus of 1-26 (Mon, Wed, Sat)   mm: five of 1-70 and a bonus of 1-24 (Tue, Fri)
//   std: five of 1-35 and no bonus (Sun, Thu), byte for byte what lucky() returned before 4.1.0
const LUCKY_RULES = { pb: [69, 26], mm: [70, 24], std: [35, 0] };   // rule: [largest of the five, largest bonus; 0 = none]
const LUCKY_DAY_RULE = ['pb', 'mm', 'pb', 'std', 'mm', 'pb', 'std'];
function lucky_rule(num) { return LUCKY_DAY_RULE[date_of(num).weekday]; }
// [the five, sorted; the bonus or null; the rule]. The five use hash bytes 0-9, the bonus bytes 10-11, so the bonus is
// independent of the five and may equal one of them.
function lucky(norm, num) {
  const rule = lucky_rule(num); const [top, btop] = LUCKY_RULES[rule];
  const d = H(`${norm}|${num}`); const p = []; const out = [];
  for (let i = 1; i <= top; i++) p.push(i);
  let kk = 0;
  for (let i = top - 1; i > top - 6; i--) {
    const j = ((d[2 * kk] << 8) | d[2 * kk + 1]) % (i + 1);
    const t = p[i]; p[i] = p[j]; p[j] = t; out.push(p[i]); kk += 1;
  }
  const bonus = btop ? ((d[10] << 8) | d[11]) % btop + 1 : null;
  return [out.sort((a, b) => a - b), bonus, rule];
}
function reflect_time(norm, now) {
  const r = 0.10 + 0.80 * (be(H(norm).slice(10, 14), 4) / 4294967296);
  const mins = now.getHours() * 60 + now.getMinutes();
  let at;
  if (now.getHours() < 5) {
    const lo = 6 * 60; const hi = Math.min(mins + Math.floor(REFLECT_CAP_S / 60), lo + 180);
    at = lo + rnd(((r - 0.10) / 0.80) * (hi - lo));
  } else {
    const left = (23 * 60 + 59 - mins) * 60;
    const span = Math.min(REFLECT_CAP_S, left);
    at = mins + rnd((r * span) / 60);
  }
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate(), hour: Math.floor(at / 60), minute: at % 60 };
}
function plus_minutes(t, m) {                                     // a late reflection can end after midnight; the date rolls over
  const d = new Date(Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute + m));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}
function stamp(t) { return `${pad4(t.year)}${pad2(t.month)}${pad2(t.day)}T${pad2(t.hour)}${pad2(t.minute)}00`; }
function utc_stamp(now) {                                         // RFC 5545: DTSTAMP is in UTC
  return `${pad4(now.getUTCFullYear())}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T` +
    `${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
}
function fold(line) {                                             // RFC 5545 3.1: at most 75 octets a line; a character is never split
  const out = []; let cur = ''; let size = 0;
  for (const ch of line) {
    const o = ch.codePointAt(0); const n = o < 0x80 ? 1 : o < 0x800 ? 2 : o < 0x10000 ? 3 : 4;
    if (size + n > 75) { out.push(cur); cur = ' '; size = 1; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join('\r\n');
}
function ics(start, minutes, prompt, now) {
  const end = plus_minutes(start, minutes);
  const p = Array.from(prompt).slice(0, 120).join('').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Five Word Fortune//EN', 'BEGIN:VEVENT',
    `UID:${stamp(start)}-fwf@${SITE}`, `DTSTAMP:${utc_stamp(now)}`, `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`, `SUMMARY:Reflect: ${p}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${p}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
function eyebrow(num, score, hard, f) {
  return `WORDLE ${commas(num)} \u00b7 ${score}/6${hard ? '*' : ''} \u00b7 ` +
    `${DAY_NAMES[DAYS.indexOf(f.weekday)].slice(0, 3).toUpperCase()} ${MONTH_NAMES[f.month - 1].slice(0, 3).toUpperCase()} ${f.day}`;
}

// ---------------------------------------------------------------- the readout
const VOICE_WORDS = { row1: 'first try', row6: 'see it through', comeback: 'the comeback', clean_sweep: 'clean sweep',
  almost_there: 'almost there', chase: 'the chase', slow_burn: 'slow burn', steady_climb: 'steady climb',
  two_steps: 'two steps forward' };
const BALANCE_WORDS = { green: 'decisive', yellow: 'searching', balanced: 'even-handed', none: 'clean slate' };
const YB_LINES = { converts: 'Near misses turned into hits ... quick study', stalling: 'Near misses kept circling ... patience over speed',
  complacent: 'Two quiet rows in a row ... steady hands', none: 'No near misses at all ... straight lines' };
const ANGLE_WORDS = { react: 'how you handle it afterward', act: 'what you do first', practical: 'the practical side',
  understanding: 'what it means', community: 'who is in it with you', humor: 'the funny side',
  other_side: 'the other side of it' };
const WHO_WORDS = { close: 'someone close', lost_touch: 'someone you lost touch with', closeness: 'someone dear' };
const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

function pasted_line(f, now) {
  let tail;
  if (f.window === 'night') tail = 'small hours, a short list';
  else if (f.window === 'early') tail = 'early, the day ahead';
  else if (f.window === 'evening') tail = 'evening, winding down';
  else tail = now.getHours() >= 12 ? 'afternoon, plans for later' : 'morning, plans for later';
  return `Pasted ${clock(now.getHours(), now.getMinutes())} on a ${f.week === 'work' ? 'workday' : 'weekend'} ... ${tail}`;
}
function analysis_head(num, hard, f) {
  return [`Reading puzzle ${commas(num)} ... ${DAY_NAMES[DAYS.indexOf(f.weekday)]}, ${MONTH_NAMES[f.month - 1]} ${f.day}`,
    `Hard mode: ${hard ? 'on' : 'off'}`];
}
function balance_line(f) {
  return `Balance: ${f.greens} placed, ${f.yellows} near misses, ${f.grays} misses ... ${BALANCE_WORDS[f.balance]}`;
}
function analysis(num, hard, f, now, r) {
  const out = analysis_head(num, hard, f);
  out.push(`Solved on row ${f.solve} of 6 ... voice: ${VOICE_WORDS[f.voice]}`);
  if (f.L >= 1) {
    out.push(f.first_green <= f.L ? `First letter locked in on row ${f.first_green}` : 'No letter locked in until the last row');
    out.push(f.stalls >= 1 ? `${COUNT_WORDS[f.stalls]} row${f.stalls === 1 ? '' : 's'} without a new letter locked ... stamina`
      : 'A new letter locked on every row ... momentum');
    out.push(f.jump >= 2 ? `Last row placed ${f.jump} letters at once ... the click` : 'Last row placed the final letter ... the finish');
  }
  out.push(balance_line(f));
  out.push(YB_LINES[f.yb]);
  out.push(pasted_line(f, now));
  if (r.theme_label) out.push(`Today's theme: ${r.theme_label}`);
  if (r.angle) out.push(`Your angle: ${ANGLE_WORDS[r.angle]}`);
  out.push(`Topic: ${r.topic} ... move: ${r.move}`);
  out.push(`Action: ${r.act_topic}, ${r.company === 'alone' ? 'alone' : 'with someone'}, ${r.pace}, ${r.novelty}, ${r.energy}`);
  out.push(`Watch for: ${r.risk.replace(/_/g, ' ')} ... tone: ${r.tone}`);
  out.push(`Reach out to: ${WHO_WORDS[r.who]}`);
  out.push(`Reflection: ${r.reflect_display} for ${r.minutes} minutes`);
  out.push(`Lucky numbers: ${r.lucky.join(', ')}` + (r.lucky_bonus !== null ? ` ... bonus ${r.lucky_bonus}` : ''));
  out.push(`Five words: ${r.handles.join(' \u00b7 ')}`);
  return out;
}

// ---------------------------------------------------------------- build
const BORN_RX = /^(.+) born \(\d{4}\)$/;
const LIVE = /\b(call|calls|ring|voicemail|knock|drop by|stop by|swing by|visit|video|facetime|phone them|sit on|sit with|walk with|meet|in person|invite)\b/i;   // needs the other person awake and present
const MEDIA_FORMATS = { music: ['song', 'band', 'artist', 'band or artist', 'podcast', 'podcast_episode'],
  media: ['show', 'movie', 'book', 'podcast', 'podcast_episode'], kindness: ['kindness'] };
const REAL_VERB = { kindness: 'Give', show: 'Watch', movie: 'Watch', book: 'Read' };
const ACTS = ['food', 'music', 'walk', 'media', 'outside', 'cooking', 'kindness', 'tidying'];

export function build(text, now) {
  if (!D) throw new Error('Five Word Fortune: build() before ready()');
  const v = validate(text, now);
  if (v.outcome !== 'READ' && v.outcome !== 'FAILED') throw new Error(`cannot build a reading: ${v.outcome} ${v.reason}`.trim());
  const rows = v.rows; const num = v.puzzle; const norm = rows.join('/'); const hard = v.hard;
  const f = features(rows, num, now);
  const hour = now.getHours(); const pwd = DAYS[py_weekday(now)];
  const tok_text = (t) => time_ok(t, hour, f.week, pwd, f.month) && grid_ok(t, f.solve);
  const tok = (e) => tok_text(txt(e, f.late)) && time_ok(e.handle || '', hour, f.week, pwd, f.month);
  const dark = f.window === 'night' || hour >= 20;
  const quiet_hours = f.window === 'night' || hour >= 21;
  const notes = [];
  const timed = (cands, what) => {
    const keep = cands.filter(tok);
    if (cands.length && !keep.length) notes.push(`clock filter stepped aside: ${what}`);
    return keep.length ? keep : cands;
  };
  const base = { puzzle: num, score: v.score, hard, rows, dateISO: iso(f), eyebrow: eyebrow(num, v.score, hard, f) };
  if (v.outcome === 'FAILED') {
    const fam = weighted({ push: 1, slow_down: 1, unclear: 1 }, norm, num, 'fam');
    const m = rotate(timed(pool('failed/message', { family: fam, weekday: f.weekday }), 'failed message'), num, [norm, 'fail']);
    const un = rotate(timed(pool('failed/unlock', {}), 'failed unlock'), num, [norm, 'unl']);
    return Object.assign({ kind: 'failed' }, base, {
      text: (txt(m) + ' ' + txt(un)).trim(),
      analysis: analysis_head(num, hard, f).concat(['Not solved in six rows ... the long game', balance_line(f), pasted_line(f, now),
        'Five words: waiting on a solve']),
      notes });
  }

  const a = axes(f, norm, num);
  let theme = day_theme(f, num);
  if (theme && (theme.motif || theme.angles)) theme = angle_of(theme, f, norm, num);
  if (theme && !(good_line(theme.line) && tok_text(theme.line))) { notes.push('day theme skipped: wrong time of day'); theme = null; }
  const topic = topic_of(f, norm, num, theme);
  const move = (theme && theme.move) || move_of(f, norm, num);
  const vc = { voice: f.voice };

  // ---- paragraph
  const steps = [['para/opener', 'opener', vc, null], ['garnish/weekday', 'weekday', { weekday: f.weekday }, null],
    ['para/cause', 'cause', vc, null], ['para/pair', 'pair', vc, null],
    ['para/advice', 'advice', { topic }, (e) => e.move === move], ['para/closer', 'closer', vc, null]];
  const para = []; let prev = new Set(); const used_themes = new Set(); let wry = 0; let opener_id = null; let prev_first = ''; let nwords = 0;
  const add_all = (target, src) => { for (const x of src) target.add(x); };
  for (const [key, part, cond, extra] of steps) {
    if (part === 'weekday' && theme) {
      const s = theme.line; para.push(s); nwords += words(s).length; prev = stems(s); prev_first = first_word(s); continue;
    }
    let cands = pool(key, cond, extra);
    if (!cands.length) cands = pool(key, cond);
    cands = timed(cands, part);
    if (part === 'closer' && opener_id) {
      const cb = cands.filter((c) => c.callback === opener_id);
      if (cb.length && u(norm, num, 'cb') < 0.5) cands = cb;
    }
    let pick = null;
    for (const level of [2, 1, 0]) {
      for (let s = 0; s < Math.min(cands.length, 30); s++) {
        const c = rotate(cands, num, [norm, part], s);
        if (!c) break;
        const t = txt(c, f.late);
        if (meets(stems(t), prev) || meets(themes_of(c), used_themes)) continue;
        if (level >= 1 && part !== 'opener' && first_word(t) === prev_first) continue;
        if (level >= 2 && (part === 'advice' || part === 'closer') && nwords + words(t).length + (part === 'advice' ? CLOSER_RESERVE : 0) > MAX_WORDS) continue;
        if (c.tone === 'wry' && wry >= 1) continue;
        pick = c; break;
      }
      if (pick) break;
    }
    pick = pick || rotate(cands, num, [norm, part]);
    if (pick) {
      const s = txt(pick, f.late); para.push(s); nwords += words(s).length; prev = stems(s); add_all(used_themes, themes_of(pick)); prev_first = first_word(s);
      if (pick.tone === 'wry') wry += 1;
      if (part === 'opener') opener_id = pick.id === undefined ? null : pick.id;
    }
  }
  const paragraph = para.join(' ');
  const pstems = stems(paragraph);

  // ---- Action
  const acts = ACTS.filter((t) => !(dark && (t === 'walk' || t === 'outside')));
  const act_topic = acts[Math.floor(u(norm, num, 'act') * acts.length)];
  const cond = { topic: act_topic, company: a.company, pace: a.pace, novelty: a.novelty,
    energy: act_topic === 'media' ? a.media_energy : a.energy };
  let cands = (D.pools['list/do'] || []).filter((e) => (e.when || {}).topic === act_topic);
  if ([12, 1, 2].includes(f.month)) cands = cands.filter((e) => e.season !== 'warm');
  if ([6, 7, 8].includes(f.month)) cands = cands.filter((e) => e.season !== 'cold');
  const steamy_ok = f.window === 'evening' || f.window === 'night' || f.week === 'weekend';
  if (!steamy_ok) cands = cands.filter((e) => e.tone !== 'steamy');
  let do_pool = action_pool(cands, cond, a.soft, act_topic);
  if (!do_pool.length) {
    const sc = (e) => DO_AXES.filter((k) => (e.when || {})[k] === cond[k]).length;
    let best = 0;
    for (const e of cands) best = Math.max(best, sc(e));
    do_pool = cands.filter((e) => sc(e) === best); notes.push('Action widened: best-score');
  }
  const do_ok = (e) => tok(e) && !(quiet_hours && LIVE.test(txt(e)));
  let fitting = do_pool.filter(do_ok);
  if (!fitting.length) {
    fitting = cands.filter(do_ok);
    if (fitting.length) notes.push('Action widened: the clock'); else notes.push('clock filter stepped aside: Action');
  }
  if (fitting.length) do_pool = fitting;
  const doe = rotate_avoid(do_pool, num, [norm, 'do'], { avoid: used_themes, wordset: pstems });
  let action = [doe ? (doe.handle || 'Do') : 'Do', txt(doe)];
  let real = null;
  if (D.media.length && act_topic in MEDIA_FORMATS && u(norm, num, 'real') < 0.5) {
    const fmts = MEDIA_FORMATS[act_topic];
    const c = [];
    for (const m of D.media) {
      if ((m.voices || []).includes(f.voice) && fmts.includes(m.format) && tok_text(m.line || '')) {
        for (let i = 0; i < (m.weight || 1); i++) c.push(m);
      }
    }
    if (c.length) real = new Set(c.map((m) => m.line)).size < MIN_REAL ? sparse(c, num) : rotate(c, num, [norm, 'real']);
    if (real) action = [REAL_VERB[real.format] || 'Listen', real.line];
  }
  if (!real && doe) {
    const fit = (D.pools['tip/None'] || []).filter((t) => (t.pairs || []).includes(doe.id) && do_ok(t));
    if (fit.length && u(norm, num, 'tip') < 0.6) {
      const tip = rotate(fit, num, [norm, 'tip']); action[1] = `${action[1]} (Tip! ${tip.text})`;
    }
  }

  // ---- the other four
  const lf = (...xs) => new Set(xs.filter((x) => x).map((x) => first_word(txt(x))));
  const act_e = { text: action[1] };
  const focus = rotate_avoid(timed(pool('list/focus', { topic }), 'Concentration'), num, [norm, 'focus'], { avoid: used_themes, wordset: pstems, firsts: lf(act_e) });
  if (focus) add_all(used_themes, themes_of(focus));
  const risk = risk_of(f);
  const tone = f.voice === 'row6' || u(norm, num, 'blunt') >= 0.75 ? 'gentle' : 'blunt';
  let wpool = pool('list/watch', { risk }, (e) => e.tone === tone);
  if (!wpool.length) wpool = pool('list/watch', { risk });
  const watch = rotate_avoid(timed(wpool, 'Observation'), num, [norm, 'watch'], { avoid: used_themes, firsts: lf(act_e, focus) });
  let who;
  if (topic === 'closeness' || (f.window !== 'early' && u(norm, num, 'who') < 0.17)) who = 'closeness';
  else who = a.novelty === 'new' ? 'lost_touch' : 'close';
  const reach_ok = (e) => {
    if (!steamy_ok && e.tone === 'steamy') return false;
    return !(quiet_hours && LIVE.test(txt(e)));
  };
  const reach = rotate_avoid(timed(pool('list/reach', { who }, reach_ok), 'Communication'), num, [norm, 'reach'], { firsts: lf(act_e, focus, watch) });
  const refl = rotate_avoid(timed(pool('list/reflect', vc), 'Reflection'), num, [norm, 'reflect'], { firsts: lf(act_e, focus, watch, reach) });
  const item = (e) => [e ? (e.handle || '') : '', txt(e)];
  const items = [action, item(focus), item(watch), item(reach), item(refl)];
  const locked = new Set();

  if (theme && theme.item && !tok_text(theme.item.text)) {
    notes.push('theme item skipped: wrong time of day'); theme = Object.assign({}, theme, { item: null });
  }
  if (theme && theme.item) { items[1] = [theme.item.handle, theme.item.text]; locked.add(1); }
  const gpick = (cs, slot, idx) => {                              // a habit line that fits the clock and brings a new word
    const others = new Set();
    for (let j = 0; j < 5; j++) if (j !== idx) others.add(wkey(items[j][0]));
    for (const strict of [true, false]) {
      for (let s = 0; s < Math.min(cs.length, 12); s++) {
        const e = rotate(cs, num, [norm, slot], s);
        if (e && tok(e) && !(strict && others.has(wkey(e.handle)))) return e;
      }
    }
    if (cs.length) notes.push(`clock filter stepped aside: ${slot}`);
    return rotate(cs, num, [norm, slot]);
  };
  if (f.window === 'early' && !locked.has(1)) {
    const e = gpick(pool('garnish/early', { window: 'early', week: f.week }), 'early', 1);
    if (e) { items[1] = [e.handle || '', txt(e)]; notes.push('early window took Concentration'); locked.add(1); }
  }
  if (f.window === 'night' && !locked.has(1)) {
    const e = gpick(pool('garnish/night', { window: 'night', week: f.week }), 'night', 1);
    if (e) { items[1] = [e.handle || '', txt(e)]; notes.push('night window took Concentration'); locked.add(1); }
  }
  if (!hard && !locked.has(1) && u(norm, num, 'nudge') < NUDGE_RATE) {
    const e = gpick(pool('garnish/not_hard_mode', {}), 'nhm', 1);
    if (e) { items[1] = [e.handle || '', txt(e)]; notes.push('hard-mode nudge took Concentration'); locked.add(1); }
  }

  // ---- five different words
  const fixes = [[0, do_pool, 'do'], [1, timed(pool('list/focus', { topic }), 'Concentration'), 'focus'],
    [2, timed(pool('list/watch', { risk }), 'Observation'), 'watch'],
    [3, timed(pool('list/reach', { who }, reach_ok), 'Communication'), 'reach'],
    [4, timed(pool('list/reflect', vc), 'Reflection'), 'reflect']];
  for (let pass = 0; pass < 2; pass++) {
    for (const [idx, cs, seed] of fixes) {
      const others = new Set();
      for (let j = 0; j < 5; j++) if (j !== idx) others.add(wkey(items[j][0]));
      if (locked.has(idx) || (items[idx][0] && !others.has(wkey(items[idx][0])))) continue;
      for (let s2 = 1; s2 < Math.min(cs.length, 30); s2++) {
        const c = rotate(cs, num, [norm, seed], s2);
        if (c && c.handle && !others.has(wkey(c.handle))) { items[idx] = [c.handle, txt(c)]; break; }
      }
    }
  }
  const handles = items.map((it) => it[0]);
  if (new Set(handles.map(wkey)).size < 5 || !handles.every((h) => h)) notes.push('five words not distinct');

  // ---- extras
  const when = reflect_time(norm, now); const mins = MINUTES[f.solve];
  let born = null;
  const ppl = (D.born[iso(f)] || []).filter((p) => pystr(p.rating_note || 'none').toLowerCase().startsWith('none') && tok_text(p.line || ''));
  const bonus = ppl.filter((p) => (p.double_bonus || {}).connection === 'theme');
  if (bonus.length || ppl.length) {
    const p = rotate((bonus.length ? bonus : ppl).map((x) => Object.assign({}, x, { id: x.name })), num, [norm, 'bday']);
    born = { name: p.name, line: p.line };
  } else {
    const cand = [];
    for (const it of day_items(f)) {
      const m = BORN_RX.exec(it.label || '');
      if (it.kind === 'birth' && m && good_line(it.line) && tok_text(it.line) && it.label !== (theme ? theme.label : undefined)) cand.push({ id: it.label, name: m[1], line: it.line });
    }
    if (cand.length) { const p = rotate(cand, num, [norm, 'bday']); born = { name: p.name, line: p.line }; }
  }
  let pick = null;
  const pk = (D.picks[iso(f)] || []).filter((p) => tok_text(p.line || ''));
  if (pk.length) {
    const p = rotate(pk.map((x) => Object.assign({}, x, { id: x.title })), num, [norm, 'kw']);
    pick = { title: p.title, creator: p.creator || '', line: p.line || '' };
  }
  const [lk, lk_bonus, lk_rule] = lucky(norm, num);
  const display = clock(when.hour, when.minute);
  const wordsOut = handles.map((h) => h.toLowerCase());
  return Object.assign({ kind: 'reading' }, base, {
    words: wordsOut,
    share: wordsOut.join(' \u00b7 ') + '\n' + SITE,
    paragraph,
    items: items.map((it, i) => ({ label: LABELS[i], handle: it[0], text: it[1] })),
    reflection: { display, minutes: mins,
      startISO: `${pad4(when.year)}-${pad2(when.month)}-${pad2(when.day)}T${pad2(when.hour)}:${pad2(when.minute)}:00`,
      ics: ics(when, mins, items[4][1], now) },
    lucky: lk,
    lucky_bonus: lk_bonus,
    lucky_rule: lk_rule,
    born,
    pick,
    analysis: analysis(num, hard, f, now, { theme_label: theme ? theme.label : null, angle: theme ? (theme.angle || null) : null,
      topic, move, act_topic, company: a.company, pace: a.pace, novelty: a.novelty, energy: cond.energy, risk, tone, who,
      reflect_display: display, minutes: mins, lucky: lk, lucky_bonus: lk_bonus, handles }),
    notes,
    theme: theme ? (theme.label === undefined ? null : theme.label) : null });
}
