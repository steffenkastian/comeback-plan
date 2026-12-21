'use strict';
// Familie: Wochenplan, Einkaufsliste und Haushalts-Einstellungen gemeinsam – per Link und, wenn eingerichtet, live (sync.js).
// Beim Zusammenführen gewinnt für jede Mahlzeit, jeden Haken und jeden eigenen Artikel die neueste Änderung.
// Persönliches (Süßes, Gewicht, Training, gegessen-Haken, XP) reist nie mit.

const FAM_WEEKS = 4; // diese Woche und die drei folgenden, soweit geplant
const WK_RE = /^\d{4}-\d{2}-\d{2}$/, KEY_RE = /^[0-6][fvmnaes]$/, XID_RE = /^[a-z0-9]{1,16}$/, HK_RE = /^[a-z0-9]{20,40}$/;
const famDoc = () => S.docs.fam || null;
const safeKey = k => typeof k === 'string' && !(k in Object.prototype); // kein constructor, __proto__ & Co. aus fremden Links
const famMembers = () => Object.entries(famDoc()?.m || {}).filter(([id, m]) => ID_RE.test(id) && safeKey(id) && m && typeof m === 'object').map(([id, m]) => ({ id, n: String(m.n || 'Familie'), t: +m.t || 0 }));
const inFam = () => famMembers().length > 0;
const famWeeks = () => { const tw = weekKey(new Date()); return Array.from({ length: FAM_WEEKS }, (_, i) => ymd(addDays(parseYmd(tw), 7 * i))); };
const msT = t => Math.max(0, Math.round(+t || 0));

function editFam(fn) {
  if (!guard()) return;
  const f = clone(famDoc()) || {};
  delete f.u;
  f.m = { ...(f.m || {}) };
  fn(f);
  put('fam', f);
}

// Links packen: JSON, wenn möglich mit deflate komprimiert, als base64url. "z" = komprimiert, "j" = roh
const b64u = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '==='.slice((s.length + 3) % 4)), ch => ch.charCodeAt(0)); };
async function streamBytes(bytes, ts, max) {
  const rd = new Blob([bytes]).stream().pipeThrough(ts).getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length;
    if (n > max) { try { await rd.cancel(); } catch (e) { /* egal */ } throw new Error('zu groß'); }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function packJson(o) {
  const raw = new TextEncoder().encode(JSON.stringify(o));
  if (typeof CompressionStream === 'function') { try { return 'z' + b64u(await streamBytes(raw, new CompressionStream('deflate-raw'), 1e6)); } catch (e) { /* dann unkomprimiert */ } }
  return 'j' + b64u(raw);
}
async function unpackJson(s) {
  const bytes = unb64u(s.slice(1));
  if (s[0] === 'z') return JSON.parse(new TextDecoder().decode(await streamBytes(bytes, new DecompressionStream('deflate-raw'), 4e5)));
  if (s[0] === 'j') return JSON.parse(new TextDecoder().decode(bytes));
  throw new Error('Format');
}

// Haushalts-Einstellungen kompakt
const hhOf = c => ({ p: +c.persons || 1, sl: BASE_SLOTS.filter(k => c.slots[k]).join(''), lr: c.lunchRest ? 1 : 0, d: c.diet, mm: +c.meatMax || 0, fn: +c.freshN || 0 });

// Was alle gemeinsam sehen, als Prüfsumme – damit die App weiß, ob du Änderungen hast, die die anderen noch nicht haben
function famNorm(hh, weeks, list) {
  const ws = famWeeks().filter(wk => weeks[wk]).map(wk => wk + ':' + Object.keys(weeks[wk]).sort().map(k => k + '=' + weeks[wk][k]).join(','));
  return hash(JSON.stringify([hh.p, hh.sl, hh.lr, hh.d, hh.mm, hh.fn, ws, list.l || '', list.f, list.d, [...list.c].sort(), [...list.x].sort()]));
}
function famStateLocal() {
  const s = activeShop(), weeks = {};
  for (const wk of famWeeks()) if (S.docs['w-' + wk]?.meals) weeks[wk] = S.docs['w-' + wk].meals;
  return famNorm(hhOf(cfg()), weeks, { l: s.lid, f: s.from, d: s.days, c: Object.keys(s.c || {}).filter(k => s.c[k]), x: (s.x || []).map(x => x.id) });
}
function famStateRemote(p) {
  const weeks = {};
  for (const [wk, w] of Object.entries(p.w)) weeks[wk] = w.m;
  const s = p.s && shopLive({ lid: p.s.l, from: p.s.f, days: p.s.d }) ? p.s : null;
  const hh = { ...p.c }; delete hh.t;
  return famNorm(hh, weeks, s ? { l: s.l, f: s.f, d: s.d, c: Object.keys(s.c).filter(k => s.c[k][0]), x: s.x.map(x => x[0]) } : { l: '', f: ymd(new Date()), d: shopDaysN(cfg().shopDays), c: [], x: [] });
}
const famDirty = () => !!famDoc() && famDoc().sh !== famStateLocal();

// Was im Link bzw. beim Live-Abgleich verschlüsselt auf dem Server steckt (Zeiten in Millisekunden).
// withKey: Haushalts-Schlüssel mitgeben – nur im Einladungslink, nie an den Server.
function famPayload(withKey = false) {
  const c = cfg(), s = activeShop(), w = {}, hk = famDoc()?.hk;
  for (const wk of famWeeks()) { const d = S.docs['w-' + wk]; if (d?.meals) w[wk] = { m: d.meals, t: Object.fromEntries(Object.entries(d.mt || {}).map(([k, t]) => [k, msT(t)])) }; }
  const sc = {};
  for (const k of new Set([...Object.keys(s.c || {}), ...Object.keys(s.ct || {})])) sc[k] = [s.c?.[k] ? 1 : 0, msT(s.ct?.[k])];
  return {
    v: 2, id: myCid(), n: String(c.nick || '').trim().slice(0, 24), t: Date.now(),
    ...(withKey && HK_RE.test(String(hk || '')) ? { k: hk } : {}),
    ni: ownNi(c), // eigene ausgeschlossene Zutaten – gelten für den gemeinsamen Plan
    m: famMembers().slice(0, 11).map(m => [m.id, m.n]),
    c: { t: msT(c.hhT), ...hhOf(c) }, w,
    s: s.lid ? { l: s.lid, nt: msT(s.nt), f: s.from, d: s.days, ft: msT(s.ft), c: sc, x: (s.x || []).map(x => [x.id, x.n, msT(x.t)]), xd: Object.fromEntries(Object.entries(s.xd || {}).map(([k, t]) => [k, msT(t)])) } : null
  };
}

// Links und Server-Stände kommen von anderen: alles prüfen und begrenzen. Ergebnis: Zeiten in Millisekunden
function cleanFam(o) {
  if (!o || typeof o !== 'object' || (o.v !== 1 && o.v !== 2) || !ID_RE.test(String(o.id || '')) || !safeKey(String(o.id))) return null;
  const mul = o.v === 1 ? 1000 : 1; // Version 1 rechnete in Sekunden
  const n = (v, lo, hi, d) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d; };
  const ts = v => n(Number(v) * mul, 0, 4e12, 0);
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const okMeal = id => id === 'rest' || id === 'x' || (hasRx(id) && RX[id].s !== undefined);
  const w = {};
  for (const [wk, x] of Object.entries(obj(o.w)).slice(0, 8)) {
    if (!WK_RE.test(wk) || !x || typeof x !== 'object') continue;
    const m = {}, t = {};
    for (const [k, id] of Object.entries(obj(x.m)).slice(0, 60)) if (KEY_RE.test(k) && okMeal(id) && (id !== 'rest' || k[1] === 'm') && (!hasRx(id) || RX[id].s === slotType(k[1]))) { m[k] = id; const tt = ts(obj(x.t)[k]); if (tt) t[k] = tt; }
    w[wk] = { m, t };
  }
  let s = null;
  const s0 = obj(o.s);
  if (/^[a-z0-9]{4,16}$/.test(String(s0.l || '')) && WK_RE.test(String(s0.f || ''))) {
    const sc = {};
    for (const [k, v] of Object.entries(obj(s0.c)).slice(0, 300)) if (k.length <= 80 && safeKey(k) && Array.isArray(v)) sc[k] = [v[0] ? 1 : 0, ts(v[1])];
    const x = (Array.isArray(s0.x) ? s0.x : []).slice(0, 60).filter(a => Array.isArray(a) && XID_RE.test(String(a[0])) && safeKey(String(a[0]))).map(a => [String(a[0]), T(a[1], 60), ts(a[2])]).filter(a => a[1]);
    const xd = {};
    for (const [k, v] of Object.entries(obj(s0.xd)).slice(0, 200)) if (XID_RE.test(k) && safeKey(k)) xd[k] = ts(v);
    s = { l: String(s0.l), nt: ts(s0.nt), f: String(s0.f), d: n(s0.d, 1, SHOP_MAX, 7), ft: ts(s0.ft), c: sc, x, xd };
  }
  const c = obj(o.c);
  // Ausgeschlossene Zutaten: nur bekannte Zutaten, nur a (Allergie) oder d (mag ich nicht). Fehlt das Feld (ältere App), bleibt der alte Stand
  let ni = null;
  if (o.ni && typeof o.ni === 'object' && !Array.isArray(o.ni)) { ni = {}; for (const [k, v] of Object.entries(o.ni).slice(0, 200)) if (safeKey(k) && Object.prototype.hasOwnProperty.call(D.ing, k) && (v === 'a' || v === 'd')) ni[k] = v; }
  return {
    id: String(o.id), n: T(o.n, 24) || 'Familie', t: ts(o.t), k: HK_RE.test(String(o.k || '')) ? String(o.k) : '', ni,
    m: (Array.isArray(o.m) ? o.m : []).slice(0, 12).filter(a => Array.isArray(a) && ID_RE.test(String(a[0])) && safeKey(String(a[0]))).map(a => [String(a[0]), T(a[1], 24) || 'Familie']),
    c: { t: ts(c.t), p: n(c.p, 1, 8, 1), sl: [...new Set(String(c.sl || '').split(''))].filter(k => BASE_SLOTS.includes(k)).join(''), lr: c.lr ? 1 : 0, d: DIETS.some(x => x[0] === c.d) ? c.d : 'alles', mm: n(c.mm, 0, 4, 2), fn: n(c.fn, 0, 3, 2) },
    w, s
  };
}

// Zusammenführen. Wer noch nie geteilt oder empfangen hat, übernimmt den gemeinsamen Plan komplett.
// live: Stand kam über den Server. Dann entscheiden bei Gleichstand feste Regeln statt "der Absender gewinnt",
// damit Geräte, die gleichzeitig abgleichen, beim selben Ergebnis landen und sich nicht gegenseitig überschreiben.
function famMerge(p, opt = {}) {
  const first = !famDoc(), live = !!opt.live, res = { first, meals: 0, checks: 0, xs: 0, list: false, settings: false, oldHk: '' };
  const me = myCid(), hadMembers = inFam();
  editFam(f => {
    if (!live && f.bl?.includes(p.id)) f.bl = f.bl.filter(x => x !== p.id); // wer selbst einen Link schickt, ist wieder dabei
    const ni = p.ni || f.m[p.id]?.ni;
    f.m[p.id] = { n: p.n, t: p.t, ...(ni && Object.keys(ni).length ? { ni } : {}) };
    for (const [id, nm] of p.m) if (id !== me && id !== p.id && !f.m[id] && !(f.bl || []).includes(id)) f.m[id] = { n: nm, t: 0 };
    f.got = Date.now();
    // Live-Haushalt aus dem Link übernehmen – außer man hat schon einen eigenen mit anderen Mitgliedern
    if (p.k && p.k !== f.hk && (!f.hk || !hadMembers)) { res.oldHk = f.hk || ''; f.hk = p.k; f.since = ''; f.seen = {}; f.ps = ''; }
  });
  // Haushalt: Personen, Mahlzeiten, Ernährung, Obst & Rohkost
  const c = cfg(), rc = p.c;
  if (first || rc.t > (c.hhT || 0)) {
    const patch = { persons: rc.p, slots: Object.fromEntries(BASE_SLOTS.map(k => [k, rc.sl.includes(k)])), lunchRest: !!rc.lr, diet: rc.d, meatMax: rc.mm, freshN: rc.fn, hhT: rc.t };
    const before = hhOf(c);
    res.settings = JSON.stringify([before.p, before.sl, before.lr, before.d, before.mm, before.fn]) !== JSON.stringify([rc.p, rc.sl, rc.lr, rc.d, rc.mm, rc.fn]);
    setCfg(patch, { keepHh: true });
  }
  // Wochen
  for (const [wk, rw] of Object.entries(p.w)) {
    const had = !!S.docs['w-' + wk];
    editWeek(wk, w => {
      w.mt = { ...(w.mt || {}) };
      // Von niemandem bearbeitete Mahlzeiten: per Link gewinnt der Absender, live eine feste Regel für die ganze Woche
      const auto = Object.keys(rw.m).filter(k => !rw.t[k] && !w.mt[k]);
      const sig = m => hash(auto.map(k => k + '=' + (m[k] || '')).join(','));
      const takeAuto = !live || sig(rw.m) > sig(w.meals);
      for (const [k, id] of Object.entries(rw.m)) {
        const rt = rw.t[k] || 0, lt = w.mt[k] || 0, cur = w.meals[k] || '';
        const win = first || !had || (!rt && !lt ? takeAuto : rt > lt || (rt === lt && id > cur));
        if (!win) continue;
        if (cur !== id) { w.meals[k] = id; if (w.done?.[k]) { w.done = { ...w.done }; delete w.done[k]; } res.meals++; }
        if (rt) w.mt[k] = rt; else delete w.mt[k];
      }
    });
  }
  // Einkaufsliste
  const rs = p.s;
  if (rs && shopLive({ lid: rs.l, from: rs.f, days: rs.d })) {
    const hasLocal = shopLive(S.docs.shop);
    editShop(s => {
      const newer = rs.nt > (s.nt || 0) || (rs.nt === (s.nt || 0) && rs.l > s.lid);
      if (first || !hasLocal || (s.lid !== rs.l && newer)) {
        const changed = s.lid !== rs.l, now = Date.now();
        // Beim ersten Mal: eigene, noch offene Artikel nicht verlieren
        const own = first && hasLocal ? (s.x || []).filter(x => !s.c?.['x:' + x.id] && !rs.x.some(a => a[0] === x.id)).map(x => ({ ...x, t: now })) : [];
        Object.assign(s, { lid: rs.l, nt: rs.nt, from: rs.f, days: rs.d, ft: rs.ft, done: 0,
          c: Object.fromEntries(Object.entries(rs.c).filter(([, v]) => v[0]).map(([k]) => [k, 1])),
          ct: Object.fromEntries(Object.entries(rs.c).map(([k, v]) => [k, v[1]])),
          x: [...rs.x.map(([id, n, t]) => ({ id, n, t })), ...own], xd: { ...rs.xd } });
        res.list = changed;
      } else if (s.lid === rs.l) {
        if (rs.ft > (s.ft || 0)) { s.from = rs.f; s.days = rs.d; s.ft = rs.ft; }
        s.c = { ...(s.c || {}) }; s.ct = { ...(s.ct || {}) }; s.xd = { ...(s.xd || {}) };
        for (const [k, [v, t]] of Object.entries(rs.c)) {
          const lt = s.ct[k] || 0;
          if (t < lt || (t === lt && !(v && !s.c[k]))) continue; // Gleichstand: abgehakt gewinnt
          if (!!s.c[k] !== !!v) res.checks++;
          s.ct[k] = t;
          if (v) s.c[k] = 1; else delete s.c[k];
        }
        for (const [k, t] of Object.entries(rs.xd)) s.xd[k] = Math.max(s.xd[k] || 0, t);
        const xs = new Map((s.x || []).map(x => [x.id, x]));
        for (const [id, n, t] of rs.x) if (!xs.has(id) && !(s.xd[id] >= t)) { xs.set(id, { id, n, t }); res.xs++; }
        s.x = [...xs.values()].filter(x => !(s.xd[x.id] >= (x.t || 0)));
      }
      // Komplett abgehakt? Dann erledigt – XP gibt es aber nur für den, der selbst einkauft
      const need = shopNeed(s);
      if (need.length && need.every(k => s.c[k])) s.done = 1;
    });
  }
  // Gleicher Stand wie beim Absender? Dann gibt es nichts zurückzuschicken
  const mine = famStateLocal();
  res.behind = mine !== famStateRemote(p);
  if (!res.behind) editFam(f => { f.sh = mine; });
  return res;
}

async function famImport(raw) {
  let p = null;
  try {
    const s = String(raw || '').trim(), m = s.match(/#h=([zj][A-Za-z0-9_-]{10,16000})/) || s.match(/^([zj][A-Za-z0-9_-]{10,16000})$/);
    p = m ? cleanFam(await unpackJson(m[1])) : null;
  } catch (e) { p = null; }
  if (!p) { toast('Mit diesem Link kann ich nichts anfangen – bitte den ganzen Link kopieren.'); return false; }
  if (!guard()) return false;
  if (p.id === cfg().cid) { toast('Das ist dein eigener Link – schick ihn deiner Familie.'); return false; }
  const r = famMerge(p);
  S.famLast = { ...r, id: p.id, n: p.n, t: p.t };
  if (r.oldHk) syncLeaveHk(r.oldHk);
  S.view = 'essen'; S.weekOff = 0;
  try { history.replaceState(null, '', '#essen'); } catch (e) { /* egal */ }
  render(); scrollTo(0, 0);
  openSheet(famWelcome);
  syncKick();
  return true;
}

async function shareFam() {
  if (!guard()) return;
  if (!String(cfg().nick || '').trim()) { openSheet(() => nameSheet('fam')); return; }
  // Diese und nächste Woche festschreiben, damit alle dasselbe sehen; Einkaufsliste anlegen
  const tw = weekKey(new Date()), nw = ymd(addDays(parseYmd(tw), 7));
  for (const wk of [tw, nw]) if (!S.docs['w-' + wk]) editWeek(wk, () => {});
  if (!shopLive(S.docs.shop)) editShop(() => {});
  // Live-Abgleich eingerichtet? Dann bekommt der Haushalt einen Schlüssel, der im Link mitreist
  if (syncReady() && !famDoc()?.hk) editFam(f => { f.hk = rid(26); });
  let link = '';
  try { link = appUrl() + '#h=' + await packJson(famPayload(true)); } catch (e) { toast('Der Link konnte nicht erstellt werden.'); return; }
  editFam(f => { f.sent = Date.now(); f.sh = famStateLocal(); });
  const c = cfg(), s = activeShop(), need = shopNeed(s), got = need.filter(k => s.c?.[k]).length;
  const what = `${gen(String(c.nick).trim())} Essensplan (${weekLabel(tw)}) und Einkaufsliste ${shopRange(s)}${got ? ` – ${got} von ${need.length} schon abgehakt` : ''}.`;
  shareOrCopy(famLive()
    ? `${what}\nÖffne den Link, dann haben wir live denselben Plan und dieselbe Liste – wer abhakt oder tauscht, sieht es sofort beim anderen:\n${link}`
    : `${what}\nÖffne den Link, dann planen und kaufen wir zusammen ein:\n${link}`);
  syncKick();
}

// Ansichten
function famBar() {
  const ms = famMembers(), f = famDoc(), live = famLive();
  if (!ms.length && !f?.sent) return `<div class="row fambar"><span class="mut">Kocht ihr zu zweit oder als Familie?</span><button class="btn ghost" data-act="fam">${ic('users')} Gemeinsam planen</button></div>`;
  const c = cfg(), dirty = famDirty(), more = `<button class="ib" data-act="fam" aria-label="Familienplan verwalten">${ic('dots')}</button>`;
  if (!ms.length) {
    const sub = live ? 'Sobald jemand den Link öffnet, seid ihr live verbunden.' : dirty ? 'Seitdem hast du etwas geändert – schick den neuen Stand hinterher.' : 'Sobald jemand den Link öffnet und zurückschickt, erscheint er hier.';
    const hot = !live && dirty;
    return `<div class="row fambar"><span class="fam-t"><b>Plan geschickt ${ago(f.sent)}</b><br><span class="mut small">${sub}</span></span>
    <span class="sp"></span><button class="btn ${hot ? 'hot' : 'ghost'}" data-act="fam-share">${ic('send')} ${hot ? 'Änderungen schicken' : 'Erneut schicken'}</button>${more}</div>`;
  }
  const names = ms.map(m => m.n), who = names.length > 2 ? `${names.slice(0, 2).join(', ')} und ${names.length - 2} weiteren` : names.join(' und ');
  const avs = `<span class="avs">${avF(c.cid || 'me', c.nick || 'Du')}${ms.slice(0, 4).map(m => avF(m.id, m.n)).join('')}</span>`;
  if (live) {
    const [cls, txt] = syncLabel();
    return `<div class="row fambar">${avs}<span class="fam-t"><b>Live mit ${esc(who)}</b><br><span class="mut small"><span class="ld ${cls}"></span>${esc(txt)}</span></span>
    <span class="sp"></span><button class="btn ghost" data-act="fam-share">${ic('send')} Einladen</button>${more}</div>`;
  }
  const up = syncReady(); // Live-Abgleich verfügbar, aber diese Familie nutzt noch Links
  const sub = up ? 'Schick den Plan einmal neu – danach gleicht ihr automatisch ab.' : dirty ? 'Du hast Änderungen, die die anderen noch nicht haben.' : f?.sent || f?.got ? `Abgeglichen ${ago(Math.max(f.sent || 0, f.got || 0))}` : '';
  return `<div class="row fambar">${avs}<span class="fam-t"><b>Gemeinsamer Plan mit ${esc(who)}</b><br><span class="mut small">${sub}</span></span>
    <span class="sp"></span><button class="btn ${up || dirty ? 'hot' : 'ghost'}" data-act="fam-share">${ic('send')} ${up ? 'Live verbinden' : dirty ? 'Änderungen schicken' : 'Stand schicken'}</button>${more}</div>`;
}

function famSheet() {
  const ms = famMembers(), c = cfg(), live = famLive(), canLive = live || syncReady();
  const row = m => `<div class="row nw">${avF(m.id, m.n)}<span style="flex:1"><b>${esc(m.n)}</b><br><span class="mut small">${m.t ? (live ? 'Zuletzt aktiv: ' : 'Stand: ') + ago(m.t) : 'Noch kein eigener Stand empfangen'}</span></span>
    ${S.confirmDel === 'fam:' + m.id ? `<button class="btn hot" data-act="fam-del-yes" data-id="${esc(m.id)}">Wirklich entfernen</button>` : `<button class="ib" data-act="fam-del" data-id="${esc(m.id)}" aria-label="${esc(m.n)} entfernen">${ic('trash')}</button>`}</div>`;
  const steps = canLive
    ? '<li>Tippe auf <b>Plan schicken</b> und teile den Link, zum Beispiel per WhatsApp.</li><li>Wer ihn öffnet, ist dabei: gleicher Wochenplan, gleiche Einkaufsliste, gleiche Personenzahl, Ernährung und Obst-Snacks.</li><li>Ab dann gleicht die App von selbst ab. Tauscht jemand ein Gericht oder hakt im Supermarkt etwas ab, sehen es alle nach wenigen Sekunden.</li>'
    : '<li>Tippe auf <b>Plan schicken</b> und teile den Link, zum Beispiel per WhatsApp.</li><li>Wer ihn öffnet, bekommt euren Wochenplan, die Einkaufsliste, Personenzahl, Ernährung und Obst-Snacks.</li><li>Ändert jemand etwas – Gericht tauschen, abhaken, Artikel ergänzen –, einfach wieder schicken. Die App führt alles zusammen, die neueste Änderung gewinnt.</li>';
  const priv = canLive
    ? 'Für den Live-Abgleich liegt euer Stand auf einem Server (Supabase) – vorher auf deinem Gerät verschlüsselt. Den Schlüssel gibt es nur in eurem Link, der Server kann nichts lesen. Darin stehen nur Wochenplan, Einkaufsliste, Personen, Ernährung, ausgeschlossene Zutaten und Vornamen – keine Süßigkeiten, kein Gewicht, kein Training. Wer den Link hat, gehört dazu.'
    : 'Es gibt keinen Server: Der Stand reist im Link. Darin stehen nur Wochenplan, Einkaufsliste, Personen, Ernährung, ausgeschlossene Zutaten und dein Name – keine Süßigkeiten, kein Gewicht, kein Training.';
  const [cls, txt] = live ? syncLabel() : ['', ''];
  return `<div class="sheet-head"><h2>Gemeinsam planen</h2>${closeBtn()}</div>
   <p class="mut">Für Paare, Familien und WGs: alle sehen denselben Wochenplan und dieselbe Einkaufsliste. Wer einkauft, hakt ab – wer kocht, sieht das Rezept.</p>
   ${live ? `<p class="small"><span class="ld ${cls}"></span>${esc(txt)}${S.sync.t ? ` · zuletzt abgeglichen ${ago(S.sync.t)}` : ''}</p>` : ''}
   ${ms.length ? `<div class="stack"><b>Dabei</b><div class="row nw">${avF(c.cid || 'me', c.nick || 'Du')}<span style="flex:1"><b>${esc(c.nick || 'Du')}</b> <span class="mut small">(du)</span></span>${c.nick ? '' : '<button class="btn ghost" data-act="fam-name">Namen eintragen</button>'}</div>${ms.map(row).join('')}</div>` : ''}
   <ol class="steps">${steps}</ol>
   <div class="row"><button class="btn hot" data-act="fam-share">${ic('send')} ${ms.length ? 'Weitere einladen' : 'Plan schicken'}</button><button class="btn ghost" data-act="crew-paste">${ic('link')} Link einfügen</button></div>
   <p class="mut small">${priv}</p>
   ${live && ms.length ? '<p class="mut small">Entfernst du jemanden, kommen die Änderungen dieser Person bei dir nicht mehr an. Mitlesen kann sie, solange sie euren Link hat – für einen echten Neustart verlass den Familienplan und lade neu ein.</p>' : ''}
   ${famDoc() ? (S.confirmDel === 'fam-leave'
     ? `<div class="note"><b>Familienplan verlassen?</b> Dein Plan und deine Liste bleiben, werden aber nicht mehr abgeglichen.<div class="row" style="margin-top:12px"><button class="btn hot" data-act="fam-leave-yes">Ja, verlassen</button><button class="btn ghost" data-act="fam-leave-no">Abbrechen</button></div></div>`
     : `<div><button class="btn ghost" data-act="fam-leave">Familienplan verlassen</button></div>`) : ''}`;
}

function famWelcome() {
  const L = S.famLast;
  if (!L) return '';
  const c = cfg(), s = activeShop(), bits = [], live = famLive();
  bits.push(L.meals ? `${L.meals} ${L.meals === 1 ? 'Mahlzeit' : 'Mahlzeiten'} im Wochenplan übernommen` : 'Wochenplan ist auf demselben Stand');
  if (L.list) bits.push(`Einkaufsliste übernommen: ${shopRange(s)}`);
  else if (L.checks) bits.push(`${L.checks} ${L.checks === 1 ? 'Eintrag' : 'Einträge'} auf der Einkaufsliste aktualisiert`);
  if (L.settings) bits.push(`Haushalt: ${c.persons} ${c.persons > 1 ? 'Personen' : 'Person'} · ${dietLabel(c.diet)}`);
  if (live) bits.push('Live verbunden – Änderungen kommen ab jetzt von selbst an');
  return `<div class="sheet-head"><h2>${L.first ? 'Ihr plant jetzt zusammen' : `Neuer Stand von ${esc(L.n)}`}</h2>${closeBtn()}</div>
   <div class="row nw" style="gap:14px">${avF(L.id, L.n)}<div><b>${esc(L.n)}</b><br><span class="mut small">${L.first ? 'Gemeinsamer Wochenplan und Einkaufsliste' : 'Stand: ' + ago(L.t)}</span></div></div>
   <ul class="ticks">${bits.map(b => `<li>${ic('check', 'sm')}<span>${esc(b)}</span></li>`).join('')}</ul>
   ${live ? (c.nick ? '' : `<p>Damit die anderen sehen, wer abhakt: <button class="btn ghost" data-act="fam-name">Deinen Namen eintragen</button></p>`)
     : L.behind ? `<p>Du hast Änderungen, die ${esc(L.n)} noch nicht hat.</p><div><button class="btn hot" data-act="fam-share">${ic('send')} Meinen Stand zurückschicken</button></div>`
     : L.first ? '<p>Ändert ihr etwas – Gericht tauschen, abhaken, Artikel ergänzen –, schickt den Stand einfach wieder hin und her. Die neueste Änderung gewinnt.</p>' : ''}
   <div class="row"><button class="btn blue" data-act="fam-go" data-v="essen">Zum Wochenplan</button><button class="btn ghost" data-act="fam-go" data-v="einkauf">${ic('cart')} Zur Einkaufsliste</button></div>
   ${!c.onboarded ? `<p class="note">Tipp: Unter „Heute“ richtest du in 30 Sekunden deinen eigenen Süß- und Trainingsplan ein. Der bleibt privat.</p>` : ''}
   ${live ? '' : '<p class="mut small">Nutzt du die App vom Home-Bildschirm? Dann kopier den Link und füge ihn dort im Wochenplan unter „Gemeinsam planen“ → „Link einfügen“ ein.</p>'}`;
}
