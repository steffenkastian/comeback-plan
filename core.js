'use strict';
// Grundlagen: Helfer, Icons, Datum, Zustand, Speicher, Statistik

const D = window.APPDATA;
const RX = Object.fromEntries(D.recipes.map(r => [r.id, r]));
const EXM = Object.fromEntries(D.exercises.map(e => [e.id, e]));
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : ''; };
const fmt = (n, d = 1) => (+n || 0).toLocaleString('de-DE', { maximumFractionDigits: d });
const fmtIn = v => (v === '' || v == null ? '' : String(v).replace('.', ','));
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const rng = seed => { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const pickN = (a, n) => [...a].sort(() => Math.random() - 0.5).slice(0, n);
// Zufällige ID aus Kleinbuchstaben und Ziffern
const rid = (n = 10) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => (b % 36).toString(36)).join(''); };

const IC = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  bowl: 'M3 11h18M4 11a8 8 0 0 0 16 0M9 3c-1 1.5 1 2.5 0 4M13 3c-1 1.5 1 2.5 0 4',
  cart: 'M3 4h2l2.4 11h11L21 7H6.2M9 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM18 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  dumbbell: 'M6 7v10M3 9.5v5M18 7v10M21 9.5v5M6 12h12',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 3.5a4 4 0 0 1 0 7.5M18 15c2.5.6 4 2.6 4 6',
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 21c0-4.5 3.5-7 8-7s8 2.5 8 7',
  flame: 'M12 22c4 0 7-2.8 7-7 0-4-3-6.5-4-9.5-1 2-2 3-3.5 3.5C12 6 11 4 9 2c0 4-4 6.5-4 12.5C5 19 8 22 12 22z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7l1-8z',
  check: 'M4 12.5l5 5L20 6.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  swap: 'M4 8h13l-3-3M20 16H7l3 3',
  dice: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M10 17h4v4h-4z',
  leaf: 'M5 19c0-9 6-14 15-14 0 9-5 15-14 15M5 19l7-7',
  chart: 'M5 20V11M11 20V5M17 20v-6M3 20h18',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z',
  play: 'M7 4l13 8-13 8V4z',
  timer: 'M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 10v4M9 2h6',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  lock: 'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  scale: 'M5 4h14l2 16H3zM12 8v3M9 8.5h6',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  candy: 'M8.5 8.5a5 5 0 1 0 7 7 5 5 0 0 0-7-7zM8.5 8.5L4 7 3 3l4 1zM15.5 15.5L20 17l1 4-4-1z',
  send: 'M21 3L3 10.5l7 2.5 2.5 7zM10 13L21 3',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
  run: 'M15 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM13.6 8.6L11 14l3.2 2.6L13 21M11 14l-3 3.2H4.5M7.6 11.4l2.6-2.7 3.4-.1 2.4 3 2.8.6',
  pause: 'M8.5 5v14M15.5 5v14',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeoff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  alert: 'M12 3.5L2.5 20h19zM12 10v4.5M12 17.5h.01',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  devices: 'M3 5h13v9H3zM7 18h5M9.5 14v4M17 9h4v11h-4zM19 17.5h.01',
  cloud: 'M7 18a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5z',
  sync: 'M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6'
};
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n] || ''}"/></svg>`;
const closeBtn = (act = 'close') => `<button class="ib" data-act="${act}" aria-label="Schließen">${ic('x')}</button>`;

// Datum
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
const dow = d => (d.getDay() + 6) % 7;
const mondayOf = d => addDays(d, -dow(d));
const weekKey = d => ymd(mondayOf(d));
const isoWeek = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y0 = Date.UTC(t.getUTCFullYear(), 0, 1); return Math.ceil(((t - y0) / 864e5 + 1) / 7); };
const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const WDL = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
const MONL = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const dshort = d => `${d.getDate()}. ${MON[d.getMonth()]}`;
const mmss = s => `${Math.floor(s / 60)}:${pad(s % 60)}`;
const hms = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : mmss(s); };
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); if (m < 1) return 'gerade eben'; if (m < 60) return `vor ${m} Min.`; const h = Math.round(m / 60); if (h < 24) return `vor ${h} Std.`; if (h < 48) return 'gestern'; return dshort(new Date(t)); };
const weekLabel = wk => { const a = parseYmd(wk), b = addDays(a, 6); return `KW ${isoWeek(a)} · ${a.getMonth() === b.getMonth() ? a.getDate() + '.' : dshort(a)}–${dshort(b)}`; };

// Mahlzeiten im Tagesverlauf. v, n, e = feste Obst- und Rohkost-Snacks um 10, 16 und 20 Uhr
const SLOTS = ['f', 'v', 'm', 'n', 'a', 'e', 's'];
const BASE_SLOTS = ['f', 'm', 'a', 's'];
const FRESH = ['v', 'n', 'e'];
const SLOTN = { f: 'Früh', v: '10 Uhr', m: 'Mittag', n: '16 Uhr', a: 'Abend', e: '20 Uhr', s: 'Snack' };
const SLOTL = { f: 'Frühstück', v: 'Snack um 10 Uhr', m: 'Mittagessen', n: 'Snack um 16 Uhr', a: 'Abendessen', e: 'Snack um 20 Uhr', s: 'Snack' };
const TYPEL = { f: 'Frühstück', h: 'Hauptgericht', s: 'Snack', o: 'Obst & Rohkost' };
const slotType = sl => (sl === 'm' || sl === 'a' ? 'h' : FRESH.includes(sl) ? 'o' : sl);
const freshOn = c => [[], ['n'], ['v', 'n'], ['v', 'n', 'e']][Math.max(0, Math.min(3, Math.round(+c.freshN || 0)))];
const slotsOn = c => SLOTS.filter(s => (FRESH.includes(s) ? freshOn(c).includes(s) : c.slots[s]));
const MUSCLES = ['Brust', 'Rücken', 'Beine', 'Po', 'Schultern', 'Bizeps', 'Trizeps', 'Core', 'Ganzkörper', 'Cardio'];

// Zustand
const S = {
  docs: {}, ready: false,
  view: 'heute', weekOff: 0, rxF: 'alle', rxQ: '', lb: 'wo', exQ: '', exM: '',
  active: null, run: null, rest: null, sheet: null, pick: null, pe: null,
  ob: { sweets: 4, goal: 3, persons: 1, diet: 'alles', why: '' },
  pendingRender: false, prev: null
};

const DEF = { persons: 1, diet: 'alles', meatMax: 2, freshN: 2, shopDays: 7, slots: { f: true, m: true, a: true, s: true }, lunchRest: true, goal: 3, days: [0, 2, 4], prog: 'gk3', rest: 90, sweetStart: 4, sweetTarget: 1, sweetFrom: null, why: '', startW: null, goalW: null, share: { on: true, sugar: true, weight: false }, nick: '', fav: [], no: [], noIng: {}, onboarded: false, showPast: false };
function cfg() {
  const s = S.docs.settings || {}, ni = s.noIng && typeof s.noIng === 'object' && !Array.isArray(s.noIng) ? s.noIng : {};
  return { ...DEF, ...s, slots: { ...DEF.slots, ...(s.slots || {}) }, share: { ...DEF.share, ...(s.share || {}) }, fav: [...(s.fav || [])], no: [...(s.no || [])], noIng: { ...ni }, days: [...(s.days || DEF.days)] };
}
function guard() {
  if (S.ready) return true;
  toast('Einen Moment – deine Daten laden noch.');
  return false;
}
// Diese Einstellungen gelten für den ganzen Haushalt und reisen im Familien-Link mit
const HH_KEYS = ['persons', 'slots', 'lunchRest', 'diet', 'meatMax', 'freshN'];
function setCfg(patch, opt = {}) {
  if (!guard()) return;
  const s = { ...(clone(S.docs.settings) || {}), ...patch };
  if (!opt.keepHh && Object.keys(patch).some(k => HH_KEYS.includes(k))) s.hhT = Date.now();
  delete s.u;
  put('settings', s);
}

// Speicher: alles bleibt im Browser (localStorage), Schreiben leicht verzögert gebündelt
const LS = 'comeback:v1:';
const timers = {}, latest = {};
let storeWarned = false;
function put(id, data) {
  const d = { ...data, u: Date.now() };
  S.docs[id] = d;
  queue(id, d);
  changed();
}
function del(id) { delete S.docs[id]; queue(id, null); changed(); }
function queue(id, data, delay = 400) {
  latest[id] = data;
  clearTimeout(timers[id]);
  timers[id] = setTimeout(() => { delete timers[id]; write(id); }, delay);
}
function write(id) {
  const data = latest[id];
  try {
    if (data === null) localStorage.removeItem(LS + id); else localStorage.setItem(LS + id, JSON.stringify(data));
    storeWarned = false;
  } catch (e) {
    if (!storeWarned) toast('Speichern hat nicht geklappt – der Speicher ist voll oder im privaten Modus gesperrt.');
    storeWarned = true;
  }
}
// Vor dem Schließen alles sofort sichern
function flushAll() { for (const id of Object.keys(timers)) { clearTimeout(timers[id]); delete timers[id]; write(id); } }

// Ein Tag lebt in einem Monats-Dokument m-YYYY-MM
const dayE = ds => S.docs['m-' + ds.slice(0, 7)]?.d?.[ds.slice(8)];
function editDay(ds, fn) {
  if (!guard()) return;
  const id = 'm-' + ds.slice(0, 7), m = clone(S.docs[id]) || {};
  m.d = m.d || {};
  const e = { ...(m.d[ds.slice(8)] || {}) };
  fn(e);
  m.d[ds.slice(8)] = e;
  delete m.u;
  put(id, m);
}
const addTrig = (e, t) => { if (t) { e.tr = { ...(e.tr || {}) }; e.tr[t] = (e.tr[t] || 0) + 1; } };
// Uhrzeit von Heißhunger und Süßem merken, um die persönliche Heißhunger-Zeit zu finden
const addHour = e => { const h = new Date().getHours(); e.h = { ...(e.h || {}) }; e.h[h] = (e.h[h] || 0) + 1; };

// Süß-Budget: startet bei sweetStart/Tag, sinkt wöchentlich um 15 % bis sweetTarget
function budgetFor(wk) {
  const c = cfg(), from = c.sweetFrom || wk;
  const n = Math.max(0, Math.round((parseYmd(wk) - parseYmd(from)) / (7 * 864e5)));
  const per = Math.max(+c.sweetTarget || 0, (+c.sweetStart || 0) * Math.pow(0.85, n));
  return Math.round(per * 7);
}

// Übungen
const exm = e => EXM[e] || (S.docs['x-' + e] ? { inc: 2.5, eq: 'Eigene', m: 'Sonstiges', t: 'w', ...S.docs['x-' + e], id: e } : { id: e, n: 'Übung', m: 'Sonstiges', eq: '', t: 'w', inc: 2.5 });
const allEx = () => [...D.exercises, ...Object.entries(S.docs).filter(([k]) => k.startsWith('x-')).map(([k, v]) => ({ inc: 2.5, eq: 'Eigene', m: 'Sonstiges', t: 'w', ...v, id: k.slice(2) }))];
const range = rr => { const m = String(rr || '').match(/^(\d+)(?:-(\d+))?$/); return m ? [+m[1], +(m[2] || m[1])] : [null, null]; };
const rrTxt = (rr, ex) => (rr === 'max' ? 'max.' : String(rr).replace('-', '–') + (ex.t === 't' ? ' s' : ex.t === 'm' ? ' Min.' : ''));
const defaultRR = e => ({ t: '30', m: '10' }[exm(e).t] || '8-12');
const setTxt = (ex, s) => {
  const k = +s.k || 0, r = +s.r || 0;
  if (ex.t === 'w') return `${fmt(k)} kg × ${r}`;
  if (ex.t === 'b') return k ? `+${fmt(k)} kg × ${r}` : `${r} Wdh.`;
  if (ex.t === 't') return k ? `${r} s mit ${fmt(k)} kg` : `${r} s`;
  return `${r} Min.`;
};
const setsTxt = (ex, sets) => (ex.t === 'w' && sets.length && sets.every(s => +s.k === +sets[0].k) ? `${fmt(sets[0].k)} kg × ${sets.map(s => s.r).join(' · ')}` : sets.map(s => setTxt(ex, s)).join(' · '));
function score(ex, s) {
  const k = +s.k || 0, r = +s.r || 0;
  if (ex.t === 'w') return r > 0 ? k * (1 + r / 30) : 0;
  if (ex.t === 'b') return k > 0 ? 1000 + k * (1 + r / 30) : r;
  if (ex.t === 't') return k > 0 ? r * (1 + k / 100) : r;
  return r;
}
const vol1 = (ex, s) => (ex.t === 'w' || (ex.t === 'b' && +s.k > 0) ? (+s.k || 0) * (+s.r || 0) : 0);

// Laufen: liegt wie ein Training unter wo-…, aber mit k: 'run', Strecke km und Zeit sec (ohne Pausen)
const isRun = w => !!w && w.k === 'run';
const paceTxt = (sec, km) => { const p = km >= 0.05 ? sec / km : 0; return p > 0 && p < 3600 ? `${mmss(Math.round(p))} /km` : '–:–'; };
const kmhTxt = (sec, km) => (sec > 0 ? fmt(km / (sec / 3600), 1) : '–');
const runLine = w => `${fmt(w.km, 2)} km · ${hms((+w.sec || 0) * 1000)} · ${paceTxt(+w.sec || 0, +w.km || 0)}`;
const woLine = w => (isRun(w) ? runLine(w) : `${w.n || 0} Sätze · ${fmt(w.vol || 0, 0)} kg`);
const runXp = (km, prs) => 100 + Math.min(300, Math.round((+km || 0) * 10)) + 50 * prs;

// Programme
const progs = () => [...D.programs, ...Object.entries(S.docs).filter(([k, v]) => k.startsWith('p-') && v && Array.isArray(v.days)).map(([, v]) => v)];
const curProg = () => progs().find(p => p.id === cfg().prog) || D.programs[0];
function nextDayIdx(p) {
  const wos = stats().wos;
  for (let i = wos.length - 1; i >= 0; i--) if (wos[i].prog === p.id && wos[i].day != null) return (wos[i].day + 1) % p.days.length;
  return 0;
}

// Level
const xpFor = n => 125 * n * (n - 1);
const levelOf = xp => { let n = 1; while (xpFor(n + 1) <= xp) n++; return n; };
const levelTitle = n => D.levels[Math.min(n - 1, D.levels.length - 1)];

// Statistik aus allen Dokumenten (zwischengespeichert bis zur nächsten Änderung)
let memo = null;
function stats() {
  if (memo) return memo;
  const c = cfg(), now = new Date(), tk = ymd(now), wkNow = weekKey(now);
  const st = { xp: 0, wo: 0, prs: 0, maxVol: 0, early: false, late: false, sfDays: 0, sfRun: 0, sfRunNow: 0, budgetWeeks: 0, craveWon: 0, shopDone: 0, mealsDone: 0, freshDone: 0, weighed: false, lost: 0, kudosGiven: 0, goalWeeks: 0, bestStreak: 0, streak: 0, km: 0, runMax: 0, runFast: 0, runs: [], weeks: {}, recent: [], wos: [], weights: [], best: {}, hist: {}, woDays: {}, trig: {}, hours: {}, days: {} };
  const W = k => st.weeks[k] || (st.weeks[k] = { wo: 0, vol: 0, xp: 0, km: 0, runs: 0, sf: 0, sw: 0, logged: 0, crave: 0, sets: {} });

  for (const [id, d] of Object.entries(S.docs)) if (id.startsWith('wo-') && d && d.d && Array.isArray(d.ex)) st.wos.push(d);
  st.wos.sort((a, b) => a.t0 - b.t0);
  for (const w of st.wos) {
    const x = W(weekKey(parseYmd(w.d)));
    st.wo++; x.wo++; x.vol += w.vol || 0; x.xp += w.xp || 0; st.xp += w.xp || 0;
    st.prs += (w.prs || []).length; st.maxVol = Math.max(st.maxVol, w.vol || 0);
    const h = new Date(w.t0).getHours(); if (h >= 4 && h < 8) st.early = true; if (h >= 21) st.late = true;
    st.woDays[w.d] = (st.woDays[w.d] || 0) + 1;
    if (isRun(w)) {
      const km = Math.max(0, +w.km || 0), sec = Math.max(0, +w.sec || 0);
      st.runs.push(w); st.km += km; x.km += km; x.runs++; st.runMax = Math.max(st.runMax, km);
      if (km >= 1 && sec > 0) st.runFast = st.runFast ? Math.min(st.runFast, sec / km) : sec / km;
      st.recent.push({ i: w.id, t: w.t1 || w.t0, k: 'run', a: 'Laufen', b: runLine(w), pr: (w.prs || []).slice(0, 3) });
      continue;
    }
    for (const e of w.ex) {
      const ex = exm(e.e); x.sets[ex.m] = (x.sets[ex.m] || 0) + e.sets.length;
      (st.hist[e.e] || (st.hist[e.e] = [])).push({ d: w.d, t0: w.t0, sets: e.sets, id: w.id });
      for (const s of e.sets) { const sc = score(ex, s); if (!st.best[e.e] || sc > st.best[e.e].sc) st.best[e.e] = { sc, s, d: w.d }; }
    }
    const min = Math.max(1, Math.round(((w.t1 || w.t0) - w.t0) / 6e4));
    st.recent.push({ i: w.id, t: w.t1 || w.t0, k: 'wo', a: w.name, b: `${w.n || 0} Sätze · ${fmt(w.vol || 0, 0)} kg · ${min} Min.`, pr: (w.prs || []).slice(0, 3) });
  }

  const days = [];
  for (const [id, m] of Object.entries(S.docs)) if (id.startsWith('m-') && m && m.d) for (const [dd, e] of Object.entries(m.d)) if (e) days.push([`${id.slice(2)}-${dd}`, e]);
  days.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  let run = 0, prev = null;
  for (const [ds, e] of days) {
    st.days[ds] = e;
    const x = W(weekKey(parseYmd(ds)));
    if (e.s != null) { x.sw += e.s; x.logged++; }
    const cw = e.c || 0; st.craveWon += cw; x.crave += cw; st.xp += 25 * cw; x.xp += 25 * cw;
    for (const [t, n] of Object.entries(e.tr || {})) st.trig[t] = (st.trig[t] || 0) + n;
    for (const [h, n] of Object.entries(e.h || {})) if (+h >= 0 && +h < 24) st.hours[+h] = (st.hours[+h] || 0) + (+n || 0);
    if (e.w) { st.weights.push([ds, e.w]); st.weighed = true; }
    if (ds >= tk) continue;
    if (e.s === 0) {
      run = prev && ymd(addDays(parseYmd(prev), 1)) === ds ? run + 1 : 1; prev = ds;
      st.sfDays++; x.sf++; st.xp += 30; x.xp += 30; st.sfRun = Math.max(st.sfRun, run);
      if ([3, 7, 14, 21, 30, 60, 100].includes(run)) st.recent.push({ i: 'sf-' + ds, t: parseYmd(ds).getTime() + 20 * 36e5, k: 'sf', a: `${run} Tage süßfrei am Stück` });
    } else if (e.s != null) { run = 0; prev = null; }
  }
  st.sfRunNow = prev === ymd(addDays(now, -1)) ? run : 0;

  // Mahlzeiten nach Plan: 10 XP, Obst & Rohkost 5 XP
  for (const [id, w] of Object.entries(S.docs)) if (id.startsWith('w-') && w) {
    const x = W(id.slice(2));
    for (const [k, v] of Object.entries(w.done || {})) {
      if (!v) continue;
      const fr = FRESH.includes(k[1]), xp = fr ? 5 : 10;
      if (fr) st.freshDone++; else st.mealsDone++;
      st.xp += xp; x.xp += xp;
    }
  }
  // Einkauf: höchstens einmal 50 XP pro Woche
  for (const k of new Set((Array.isArray(S.docs.shop?.dw) ? S.docs.shop.dw : []).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)))) { st.shopDone++; st.xp += 50; W(k).xp += 50; }
  for (const [k, x] of Object.entries(st.weeks)) if (k < wkNow && x.logged >= 5 && x.sw <= budgetFor(k)) { st.budgetWeeks++; st.xp += 100; x.xp += 100; }

  if (st.wos.length) {
    let k = weekKey(parseYmd(st.wos[0].d)), r = 0;
    for (let g = 0; k <= wkNow && g < 800; g++) {
      const x = st.weeks[k];
      if (x && x.wo >= c.goal) { st.goalWeeks++; r++; st.bestStreak = Math.max(st.bestStreak, r); st.xp += 50; x.xp += 50; }
      else if (k < wkNow) r = 0;
      k = ymd(addDays(parseYmd(k), 7));
    }
    st.streak = r;
  }
  if (st.weights.length) {
    st.startW = +c.startW || st.weights[0][1];
    st.curW = st.weights[st.weights.length - 1][1];
    st.lost = st.startW - st.curW;
  }
  st.kudosGiven = Object.keys(S.docs.crew?.fl || {}).length;
  st.level = levelOf(st.xp);
  st.badges = D.badges.filter(b => { try { return !!b.test(st); } catch (e) { return false; } }).map(b => b.id);
  st.recent.sort((a, b) => b.t - a.t);
  return (memo = st);
}
