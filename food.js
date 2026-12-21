'use strict';
// Essen: Wochenplan, Obst & Rohkost, Einkaufsliste, Rezepte

const curWeek = () => weekKey(addDays(new Date(), 7 * S.weekOff));
const isVeg = r => !r.tags.includes('fleisch') && !r.tags.includes('fisch');
const kindOf = r => (r.s === 'o' ? (r.tags.includes('rohkost') ? 'Rohkost' : 'Obst') : r.tags.includes('fleisch') ? 'Fleisch' : r.tags.includes('fisch') ? 'Fisch' : 'vegetarisch');
const hasRx = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(RX, id);
// Ernährung: "weniger" erlaubt alles, begrenzt Fleischgerichte aber pro Woche (meatMax)
const DIETS = [['alles', 'Alles'], ['weniger', 'Weniger Fleisch'], ['ohnefleisch', 'Fisch statt Fleisch'], ['veggie', 'Vegetarisch'], ['ohnefisch', 'Ohne Fisch']];
const dietLabel = k => (DIETS.find(x => x[0] === k) || DIETS[0])[1];
function dietOk(r, diet) {
  if (diet === 'veggie') return isVeg(r);
  if (diet === 'ohnefisch') return !r.tags.includes('fisch');
  if (diet === 'ohnefleisch') return !r.tags.includes('fleisch');
  return true;
}

// Zutaten ausschließen: a = Allergie, d = mag ich nicht. Gerichte damit werden nicht mehr vorgeschlagen.
// Wer zusammen plant, bekommt auch die Ausschlüsse der anderen aus der Familie (Allergie geht vor "mag ich nicht").
const ING_ALL = Object.keys(D.ing).sort((a, b) => a.localeCompare(b, 'de'));
const ING_USE = (() => { const n = {}; for (const r of D.recipes) for (const [i] of r.i) n[i] = (n[i] || 0) + 1; return n; })();
const ownNi = (c = cfg()) => Object.fromEntries(Object.entries(c.noIng || {}).filter(([n, v]) => Object.prototype.hasOwnProperty.call(D.ing, n) && (v === 'a' || v === 'd')));
function exIng(c = cfg()) {
  const out = {};
  const add = (o, who) => { for (const [n, v] of Object.entries(o || {})) if (Object.prototype.hasOwnProperty.call(D.ing, n) && (v === 'a' || v === 'd') && (!out[n] || (v === 'a' && out[n].v !== 'a'))) out[n] = { v, who }; };
  add(c.noIng, '');
  const f = typeof famDoc === 'function' ? famDoc() : null;
  if (f) for (const m of famMembers()) if (!(f.bl || []).includes(m.id)) add(f.m[m.id]?.ni, m.n);
  return out;
}
// Erste ausgeschlossene Zutat eines Gerichts (Allergie zuerst) oder null
function rxEx(r, ex) {
  let hit = null;
  for (const [n] of r.i) { const e = ex[n]; if (e && (!hit || (e.v === 'a' && hit.v !== 'a'))) hit = { n, ...e }; }
  return hit;
}
const exWord = v => (v === 'a' ? 'Allergie' : 'mag ich nicht');
const exWho = e => (e.who ? ` (${e.who})` : '');

// Obst & Rohkost: Lieblinge (Favoriten) oder ein Grundsortiment, fest um 10, 16 und 20 Uhr
const FRESH_RX = D.recipes.filter(r => r.s === 'o');
const inSeason = (r, d = new Date()) => !Array.isArray(r.sea) || r.sea.includes(d.getMonth() + 1);
function freshPicks(c = cfg()) {
  const ex = exIng(c), ok = id => hasRx(id) && RX[id].s === 'o' && !c.no.includes(id) && !rxEx(RX[id], ex);
  const fav = c.fav.filter(ok);
  return fav.length ? fav : D.freshDef.filter(ok);
}
// Nächster geplanter Snack heute – für Heißhunger-Hilfe und Hinweise
function nextSnack(now = new Date()) {
  const c = cfg(), meals = weekMeals(weekKey(now)), d = dow(now), h = now.getHours(), at = { v: 10, n: 16, e: 20 };
  for (const sl of freshOn(c)) if (h <= at[sl]) { const id = resolveMeal(meals, d, sl); if (id) return RX[id]; }
  const s = c.slots.s ? resolveMeal(meals, d, 's') : null;
  return s ? RX[s] : null;
}

// Vorschlag einer Woche: stabil pro Woche, Favoriten bevorzugt, kein Hauptgericht doppelt.
// keep = { meals, from }: Tage vor "from" bleiben, ihre Gerichte zählen für Dopplungen und das Fleisch-Limit mit
function genWeek(wk, salt = 0, keep = null) {
  const c = cfg(), r = rng(hash(wk + ':' + salt)), ex = exIng(c);
  const ord = s => D.recipes.filter(x => x.s === s && !c.no.includes(x.id) && dietOk(x, c.diet) && !rxEx(x, ex))
    .map(x => [r() + (c.fav.includes(x.id) ? 0.45 : 0), x.id]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const F = ord('f'), H = ord('h'), N = ord('s'), m = {};
  const O = freshPicks(c).map(id => [r(), id]).sort((a, b) => a[0] - b[0]).map(x => x[1]), on = freshOn(c);
  const cap = c.diet === 'weniger' ? Math.max(0, Math.round(+c.meatMax || 0)) : Infinity, used = new Set();
  let hi = 0, meat = 0, oi = 0;
  const from = keep ? keep.from : 0;
  if (keep) for (const [k, id] of Object.entries(keep.meals || {})) if (+k[0] < from && (k[1] === 'a' || k[1] === 'm') && hasRx(id)) { used.add(id); if (RX[id].tags.includes('fleisch')) meat++; }
  const main = () => {
    for (let pass = 0; pass < 2; pass++) for (let t = 0; t < H.length; t++) {
      const id = H[(hi + t) % H.length], meaty = RX[id].tags.includes('fleisch');
      if ((pass === 0 && used.has(id)) || (meaty && meat >= cap)) continue;
      hi = (hi + t + 1) % H.length; used.add(id); if (meaty) meat++;
      return id;
    }
    return 'x';
  };
  for (let d = from; d < 7; d++) {
    if (F.length) m[d + 'f'] = d < 5 ? F[d % 2] || F[0] : F[(d - 3) % F.length] || F[0];
    m[d + 'a'] = H.length ? main() : 'x';
    m[d + 'm'] = c.lunchRest && d > 0 ? 'rest' : (H.length ? main() : 'x');
    if (N.length) m[d + 's'] = N[d % N.length];
    if (O.length) for (const sl of on) m[d + sl] = O[oi++ % O.length];
  }
  return m;
}
// Eine Mahlzeit setzen: mit Zeitstempel, damit beim Teilen in der Familie die neueste Änderung gewinnt
function setMeal(w, k, id, t = Date.now()) {
  if (w.meals[k] === id) return false;
  w.meals[k] = id;
  w.mt = { ...(w.mt || {}), [k]: t };
  if (w.done && w.done[k]) { w.done = { ...w.done }; delete w.done[k]; }
  return true;
}
// Plan neu ab heute: diese Woche ab heute, schon geplante spätere Wochen ganz. only = nur diese Mahlzeiten (z. B. Obst & Rohkost)
function replan(patch, only = null) {
  if (!guard()) return;
  const tw = weekKey(new Date());
  const weeks = [[tw, dow(new Date())], ...Object.keys(S.docs).filter(k => k.startsWith('w-') && k.slice(2) > tw).sort().map(k => [k.slice(2), 0])];
  const prev = Object.fromEntries(weeks.map(([wk]) => [wk, clone(weekMeals(wk))]));
  if (patch) setCfg(patch);
  const salt = Date.now();
  for (const [wk, from] of weeks) {
    const fresh = genWeek(wk, salt, { meals: prev[wk], from });
    editWeek(wk, w => { w.meals = { ...prev[wk] }; for (const [k, id] of Object.entries(fresh)) if (!only || only.includes(k[1])) setMeal(w, k, id); });
  }
}
const applyDiet = patch => replan(patch);
const applyFresh = patch => replan(patch, FRESH);
// Nach einem neuen Zutaten-Ausschluss nur die betroffenen Gerichte ab heute ersetzen – alles andere bleibt, wie es ist
function replanBlocked() {
  if (!guard()) return 0;
  const c = cfg(), ex = exIng(c), tw = weekKey(new Date()), salt = Date.now();
  const weeks = [[tw, dow(new Date())], ...Object.keys(S.docs).filter(k => k.startsWith('w-') && k.slice(2) > tw).sort().map(k => [k.slice(2), 0])];
  const ok = id => hasRx(id) && !rxEx(RX[id], ex);
  const pool = (type, r) => D.recipes.filter(x => x.s === type && !c.no.includes(x.id) && dietOk(x, c.diet) && !rxEx(x, ex))
    .map(x => [r() + (c.fav.includes(x.id) ? 0.45 : 0), x.id]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const cap = c.diet === 'weniger' ? Math.max(0, Math.round(+c.meatMax || 0)) : Infinity;
  let n = 0;
  for (const [wk, from] of weeks) {
    if (!S.docs['w-' + wk]) continue; // ungeplante Wochen entstehen ohnehin schon ohne diese Zutaten
    const cur = weekMeals(wk), bad = Object.keys(cur).filter(k => +k[0] >= from && hasRx(cur[k]) && rxEx(RX[cur[k]], ex));
    if (!bad.length) continue;
    const fresh = genWeek(wk, salt, { meals: cur, from }), r = rng(hash(wk + ':ex:' + salt));
    // Hauptgerichte: nichts doppelt, was in der Woche schon steht, und das Fleisch-Limit einhalten
    const isMain = k => k[1] === 'a' || k[1] === 'm';
    const taken = new Set(Object.entries(cur).filter(([k, id]) => isMain(k) && hasRx(id) && !bad.includes(k)).map(([, id]) => id));
    let meat = [...taken].filter(id => RX[id].tags.includes('fleisch')).length;
    const H = pool('h', r);
    editWeek(wk, w => {
      for (const k of bad) {
        let id = 'x';
        if (isMain(k)) {
          const fit = x => ok(x) && RX[x].s === 'h' && !taken.has(x) && !(RX[x].tags.includes('fleisch') && meat >= cap);
          id = [fresh[k], ...H].find(x => x && fit(x)) || H.find(x => !(RX[x].tags.includes('fleisch') && meat >= cap)) || 'x';
          if (hasRx(id)) { taken.add(id); if (RX[id].tags.includes('fleisch')) meat++; }
        } else {
          const type = slotType(k[1]);
          id = fresh[k] && ok(fresh[k]) && RX[fresh[k]].s === type ? fresh[k] : pool(type, r)[0] || 'x';
        }
        if (setMeal(w, k, id)) n++;
      }
    });
  }
  return n;
}
function setIngEx(name, v) {
  if (!guard() || !Object.prototype.hasOwnProperty.call(D.ing, name) || !['a', 'd'].includes(v)) return;
  const ni = ownNi(), was = ni[name];
  if (was === v) delete ni[name]; else ni[name] = v;
  setCfg({ noIng: ni });
  const n = ni[name] ? replanBlocked() : 0;
  if (ni[name]) toast(`${name}: ${exWord(v)}. ${n ? `${n} ${n === 1 ? 'Gericht' : 'Gerichte'} ab heute ersetzt.` : 'Kommt nicht mehr in den Plan.'}`);
  else toast(`${name} kann wieder vorgeschlagen werden.`);
}
// Wie viele Fleisch-, Fisch- und vegetarische Gerichte wirklich gekocht werden
function mixOf(meals) {
  const n = { Fleisch: 0, Fisch: 0, vegetarisch: 0 };
  for (const [k, id] of Object.entries(meals)) if ((k[1] === 'a' || k[1] === 'm') && hasRx(id)) n[kindOf(RX[id])]++;
  return n;
}
const weekMeals = wk => S.docs['w-' + wk]?.meals || genWeek(wk);
function editWeek(wk, fn) {
  if (!guard()) return;
  const id = 'w-' + wk, w = clone(S.docs[id]) || {};
  if (!w.meals) w.meals = genWeek(wk);
  fn(w);
  delete w.u;
  put(id, w);
}
function resolveMeal(meals, d, s) {
  const id = meals[d + s];
  if (!id || id === 'x') return null;
  if (id === 'rest') return d > 0 && hasRx(meals[(d - 1) + 'a']) ? meals[(d - 1) + 'a'] : null;
  return hasRx(id) ? id : null;
}

// Einkaufsliste für frei wählbare Tage (über Wochengrenzen hinweg).
// Dokument "shop": lid (Listen-ID), nt (neu seit), from, days, ft (Zeitraum geändert), c (abgehakt), ct (wann abgehakt),
// x (eigene Artikel mit t), xd (gelöschte eigene Artikel), done, dw (Wochen mit XP)
const SHOP_MAX = 14;
const shopDaysN = n => Math.min(SHOP_MAX, Math.max(1, Math.round(+n || 7)));
const shopLive = s => !!(s && s.lid && /^\d{4}-\d{2}-\d{2}$/.test(String(s.from)) && ymd(addDays(parseYmd(s.from), shopDaysN(s.days))) > ymd(new Date()));
function activeShop() {
  const c = cfg(), s = S.docs.shop;
  if (shopLive(s)) return { c: {}, ct: {}, x: [], xd: {}, dw: [], ...s, days: shopDaysN(s.days) };
  return { lid: '', nt: 0, ft: 0, from: ymd(new Date()), days: shopDaysN(c.shopDays), c: {}, ct: {}, x: [], xd: {}, done: 0, dw: s?.dw || [] };
}
function editShop(fn) {
  if (!guard()) return;
  const s = clone(activeShop());
  delete s.u;
  fn(s);
  if (!s.lid) { s.lid = rid(); s.nt = Date.now(); }
  s.days = shopDaysN(s.days);
  s.dw = (s.dw || []).slice(-80);
  put('shop', s);
}
// Neue Liste: abgehakte eigene Artikel fallen weg, offene bleiben
function newList(s, from, days) {
  const ch = s.c || {}, now = Date.now();
  s.x = (s.x || []).filter(x => !ch['x:' + x.id]).map(x => ({ ...x, t: now }));
  Object.assign(s, { lid: rid(), nt: now, ft: now, from, days, c: {}, ct: {}, xd: {}, done: 0 });
}
function shopToggle(s, key) {
  s.c = { ...(s.c || {}) }; s.ct = { ...(s.ct || {}) };
  if (s.c[key]) delete s.c[key]; else s.c[key] = 1;
  s.ct[key] = Date.now();
}
const shopNeed = s => Object.keys(shopList(s)).filter(n => catOf(n) !== 'basis').concat((s.x || []).map(x => 'x:' + x.id));
const shopDates = s => Array.from({ length: s.days }, (_, i) => addDays(parseYmd(s.from), i));
const shopRange = s => { const a = parseYmd(s.from), b = addDays(a, s.days - 1); return s.days === 1 ? `${WD[dow(a)]}, ${dshort(a)}` : `${WD[dow(a)]}, ${dshort(a)} – ${WD[dow(b)]}, ${dshort(b)}`; };
// Gerichte im Zeitraum: Abendessen doppelt, wenn es am nächsten Mittag Reste gibt
function shopMeals(s = activeShop()) {
  const c = cfg(), on = slotsOn(c), cache = {}, wm = wk => cache[wk] || (cache[wk] = weekMeals(wk)), out = [];
  for (const date of shopDates(s)) {
    const meals = wm(weekKey(date)), d = dow(date);
    for (const sl of on) {
      const id = meals[d + sl];
      if (!hasRx(id)) continue;
      const nx = addDays(date, 1), twice = sl === 'a' && c.slots.m && dow(nx) > 0 && wm(weekKey(nx))[dow(nx) + 'm'] === 'rest';
      out.push({ date, sl, r: RX[id], mult: c.persons * (twice ? 2 : 1), twice });
    }
  }
  return out;
}
function shopList(s = activeShop()) {
  const agg = {};
  for (const { r, mult } of shopMeals(s)) for (const [n, q] of r.i) agg[n] = (agg[n] || 0) + q * mult;
  return agg;
}
const PL = { Dose: 'Dosen', Scheibe: 'Scheiben', Zehe: 'Zehen', Kopf: 'Köpfe', Stange: 'Stangen' };
const catOf = n => (D.ing[n] || ['basis'])[0];
function qtyTxt(n, q) {
  const [, u = ''] = D.ing[n] || [];
  if (u === 'g' || u === 'ml') return q >= 1000 ? `${fmt(Math.ceil(q / 100) / 10, 1)} ${u === 'g' ? 'kg' : 'l'}` : `${Math.ceil(q / 10) * 10} ${u}`;
  if (u === 'EL' || u === 'TL') return `${fmt(Math.ceil(q * 2) / 2, 1)} ${u}`;
  const k = Math.max(1, Math.ceil(q - 0.05));
  return `${k} ${k > 1 ? PL[u] || u : u}`;
}
function packTxt(n, q) {
  const [, , pk, pn] = D.ing[n] || [];
  if (!pk || !pn) return '';
  return pk === 1 ? pn : `≈ ${Math.max(1, Math.ceil(q / pk - 0.05))} × ${pn}`;
}
function fracTxt(q) {
  const w = Math.floor(q + 1e-6), f = q - w;
  const fs = [[0, ''], [0.25, '¼'], [0.333, '⅓'], [0.5, '½'], [0.666, '⅔'], [0.75, '¾'], [1, '+']].reduce((a, b) => (Math.abs(b[0] - f) < Math.abs(a[0] - f) ? b : a))[1];
  if (fs === '+') return String(w + 1);
  if (!w) return fs || 'etwas';
  return fs ? `${w} ${fs}` : String(w);
}
function ingTxt(n, q) {
  const [, u = ''] = D.ing[n] || [];
  if (u === 'g' || u === 'ml') return `${fmt(Math.round(q), 0)} ${u}`;
  return `${fracTxt(q)} ${q > 1 ? PL[u] || u : u}`;
}
const TAGL = { suess: ['süß', 'hot'], mealprep: ['Meal-Prep', ''], schnell: ['schnell', ''], kalt: ['kalt', ''], comfort: ['Soulfood', ''], fisch: ['Fisch', ''], fleisch: ['Fleisch', ''], obst: ['Obst', 'leaf'], rohkost: ['Rohkost', 'leaf'] };
const tagsHtml = r => (isVeg(r) && r.s !== 'o' ? '<span class="tag leaf">vegetarisch</span>' : '') + r.tags.filter(t => TAGL[t]).map(t => `<span class="tag ${TAGL[t][1]}">${TAGL[t][0]}</span>`).join('') + (r.s === 'o' && Array.isArray(r.sea) && r.sea.length < 12 && inSeason(r) ? '<span class="tag leaf">gerade Saison</span>' : '');

const subnav = cur => `<div class="chips">${[['essen', 'Wochenplan'], ['einkauf', 'Einkaufsliste'], ['rezepte', 'Rezepte']].map(([v, l]) => `<a class="chip" href="#${v}" ${v === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
const weekNav = wk => `<div class="weeknav"><button class="ib" data-act="wk" data-n="-1" aria-label="Vorige Woche">${ic('left')}</button><span class="num">${weekLabel(wk)}</span><button class="ib" data-act="wk" data-n="1" aria-label="Nächste Woche">${ic('right')}</button>${S.weekOff ? '<button class="chip" data-act="wk" data-n="0">Diese Woche</button>' : ''}</div>`;

function mealRow(wk, d, sl, meals, compact) {
  const id = meals[d + sl], done = S.docs['w-' + wk]?.done?.[d + sl];
  let name, sub = '', open = '';
  if (!id || id === 'x') name = 'Frei / auswärts';
  else if (id === 'rest') {
    const r = d > 0 && hasRx(meals[(d - 1) + 'a']) ? RX[meals[(d - 1) + 'a']] : null;
    name = r ? `Rest: ${r.n}` : 'Rest vom Vortag';
    sub = r ? 'vom Abendessen gestern' : 'gestern nichts gekocht';
    open = r ? r.id : '';
  } else {
    const r = hasRx(id) ? RX[id] : null;
    name = r ? r.n : 'Gericht';
    sub = !r ? '' : r.s === 'o' ? `${kindOf(r)} · ${r.por} · ca. ${r.k} kcal` : `${r.t ? r.t + ' Min.' : 'ohne Kochen'} · ca. ${r.k} kcal · ${r.p} g Eiweiß`;
    open = r ? id : '';
  }
  // Steht (noch) etwas im Plan, das eine ausgeschlossene Zutat enthält, z. B. von früher oder von Hand eingeplant
  const hit = open ? rxEx(RX[open], exIng()) : null;
  if (hit) sub = `<span class="exw">${ic('alert')} enthält ${esc(hit.n)}${hit.v === 'a' ? ' (Allergie)' : ''}</span>`;
  const canTick = id && id !== 'x' && open;
  return `<div class="meal${done ? ' done' : ''}${FRESH.includes(sl) ? ' fr' : ''}"><span class="slot">${SLOTN[sl]}</span>
    <button class="mn" ${open ? `data-act="rx" data-id="${open}"` : 'disabled'}>${esc(name)}<small>${sub}</small></button>
    ${compact ? '' : `<button class="ib" data-act="swap" data-wk="${wk}" data-k="${d}${sl}" aria-label="${SLOTL[sl]} tauschen">${ic('swap')}</button>`}
    <button class="tick ${done ? 'on' : ''}" data-act="meal-done" data-wk="${wk}" data-k="${d}${sl}" aria-pressed="${!!done}" aria-label="Gegessen" ${canTick ? '' : 'style="visibility:hidden"'}>${ic('check')}</button></div>`;
}

// Was wirklich im Plan steht (in der Familie können das auch die Lieblinge der anderen sein), sonst die eigene Auswahl
const freshSummary = (c, meals = {}) => {
  const n = {};
  for (const [k, id] of Object.entries(meals)) if (FRESH.includes(k[1]) && freshOn(c).includes(k[1]) && hasRx(id) && RX[id].s === 'o') n[id] = (n[id] || 0) + 1;
  const ids = Object.keys(n).length ? Object.keys(n).sort((a, b) => n[b] - n[a] || RX[a].n.localeCompare(RX[b].n, 'de')) : freshPicks(c);
  const p = ids.map(id => RX[id].n);
  return p.length > 4 ? p.slice(0, 4).join(', ') + ` und ${p.length - 4} weitere` : p.join(', '); };

const V = {};
V.essen = () => {
  const c = cfg(), wk = curWeek(), meals = weekMeals(wk), mon = parseYmd(wk), tk = ymd(new Date());
  const sl = slotsOn(c);
  let kc = 0, pr = 0;
  for (let d = 0; d < 7; d++) for (const s of sl) { const id = resolveMeal(meals, d, s); if (id) { kc += RX[id].k; pr += RX[id].p; } }
  // Vergangene Tage nur in der laufenden Woche ein-/ausblendbar; alte Wochen zeigen immer alles
  const pastN = S.weekOff === 0 ? dow(new Date()) : 0, hidePast = pastN > 0 && !c.showPast;
  const pastTxt = pastN === 1 ? `${WDL[0]} ist` : pastN === 2 ? `${WDL[0]} und ${WDL[1]} sind` : `${WDL[0]} bis ${WDL[pastN - 1]} sind`;
  const pastBar = pastN ? `<div class="pastbar">${ic(hidePast ? 'eyeoff' : 'eye')}<span>${pastTxt} vorbei${hidePast ? ' und ausgeblendet' : ''}.</span><button class="btn ghost" data-act="past">${hidePast ? 'Vergangene Tage zeigen' : 'Ausblenden'}</button></div>` : '';
  const days = pastBar + WD.map((_, d) => { if (hidePast && d < pastN) return ''; const dd = addDays(mon, d); return `<div class="card day${ymd(dd) === tk ? ' today' : ''}${d < pastN ? ' past' : ''}"><h3>${WDL[d]} <small>${dshort(dd)}</small></h3><div>${sl.map(s => mealRow(wk, d, s, meals)).join('')}</div></div>`; }).join('');
  const mix = mixOf(meals), chips = DIETS.filter(([k], i) => i < 4 || c.diet === k), fo = freshOn(c);
  const shopBtn = S.weekOff > 0 ? `<button class="btn white" data-act="shop-for" data-from="${wk}" data-days="7">${ic('cart')} Für diese Woche einkaufen</button>` : `<a class="btn white" href="#einkauf">${ic('cart')} Einkaufsliste</a>`;
  return `<section class="band"><div class="wrap stack" style="gap:14px">${subnav('essen')}
    <h1>Wochenplan</h1>
    <div class="row">${weekNav(wk)}<span class="sp"></span><button class="btn ghost" data-act="reroll">${ic('dice')} Neu vorschlagen</button>${shopBtn}</div>
    <div class="row diet"><span class="lab">Ernährung</span><div class="chips">${chips.map(([k, l]) => `<button class="chip" data-act="diet" data-v="${k}" aria-pressed="${c.diet === k}">${l}</button>`).join('')}</div>
      ${c.diet === 'weniger' ? `<label class="row nw meatmax">Fleisch höchstens<select id="meatMax" aria-label="Fleischgerichte pro Woche">${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${+c.meatMax === n ? 'selected' : ''}>${n}×</option>`).join('')}</select>pro Woche</label>` : ''}</div>
    <div class="row diet"><span class="lab">Obst & Rohkost</span><span class="freshsum">${fo.length ? `<b>${fo.length}× täglich</b> (${fo.map(s => SLOTN[s]).join(', ')}) · ${esc(freshSummary(c, meals))}` : 'Keine festen Obst-Snacks'}</span><button class="btn ghost" data-act="fresh">${ic('leaf')} ${c.fav.some(id => hasRx(id) && RX[id].s === 'o') ? 'Ändern' : 'Lieblinge wählen'}</button></div>
    <div class="row diet"><span class="lab">Zutaten</span><span class="freshsum">${ingSummary()}</span><button class="btn ghost" data-act="ing">${ic('ban')} ${Object.keys(exIng(c)).length ? 'Ändern' : 'Ausschließen'}</button></div>
    ${famBar()}
    <p class="mut">Für ${c.persons} ${c.persons > 1 ? 'Personen' : 'Person'} · gekocht wird ${mix.Fleisch}× Fleisch, ${mix.Fisch}× Fisch, ${mix.vegetarisch}× vegetarisch · im Schnitt ca. ${fmt(kc / 7, 0)} kcal und ${fmt(pr / 7, 0)} g Eiweiß pro Tag und Person. Gericht antippen für das Rezept, Pfeile zum Tauschen, Haken, wenn gegessen.</p>
  </div></section>
  <section class="sec"><div class="wrap days">${days}</div></section>`;
};

V.einkauf = () => {
  const c = cfg(), s = activeShop(), ch = s.c || {}, list = shopList(s), meals = shopMeals(s), tk = ymd(new Date());
  const groups = {};
  for (const [n, q] of Object.entries(list)) (groups[catOf(n)] || (groups[catOf(n)] = [])).push([n, q]);
  const extra = s.x || [], main = D.cats.filter(([k]) => k !== 'basis' && groups[k]);
  let total = extra.length, got = extra.filter(x => ch['x:' + x.id]).length;
  for (const [k] of main) for (const [n] of groups[k]) { total++; if (ch[n]) got++; }
  const item = (key, name, q, hint) => `<label class="item ${ch[key] ? 'got' : ''}"><input type="checkbox" id="chk-${hash(key)}" data-act="shop" data-n="${esc(key)}" ${ch[key] ? 'checked' : ''}><span class="nm">${esc(name)}${hint ? `<small>${esc(hint)}</small>` : ''}</span><span class="q">${esc(q)}</span></label>`;
  const cats = main.map(([k, l]) => `<div class="shop-cat"><h3>${l}</h3>${groups[k].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([n, q]) => item(n, n, qtyTxt(n, q), packTxt(n, q))).join('')}</div>`).join('');
  const ex = extra.length ? `<div class="shop-cat"><h3>Eigene Artikel</h3>${extra.map(x => `<div class="row nw">${item('x:' + x.id, x.n, '', '')}<button class="ib" data-act="extra-del" data-id="${esc(x.id)}" aria-label="Entfernen">${ic('x')}</button></div>`).join('')}</div>` : '';
  const basis = groups.basis ? `<details class="vorrat"><summary>Vorrat prüfen (${groups.basis.length}): Öl, Gewürze und Saucen hast du meist schon</summary>${groups.basis.map(([n, q]) => item(n, n, qtyTxt(n, q), '')).join('')}</details>` : '';
  const starts = Array.from({ length: 8 }, (_, i) => ymd(addDays(new Date(), i)));
  if (!starts.includes(s.from)) { starts.push(s.from); starts.sort(); }
  const startLbl = ds => { const i = Math.round((parseYmd(ds) - parseYmd(tk)) / 864e5), d = parseYmd(ds); return i < 0 ? `seit ${WDL[dow(d)]}, ${dshort(d)}` : `${i === 0 ? 'heute' : i === 1 ? 'morgen' : WDL[dow(d)]}, ${dshort(d)}`; };
  const fresh = s.from === tk && !Object.keys(ch).length && !extra.length;
  const dishes = meals.filter(m => m.sl !== 's' && !FRESH.includes(m.sl)), snacks = meals.length - dishes.length;
  return `<section class="band"><div class="wrap stack" style="gap:14px">${subnav('einkauf')}
    <h1>Einkaufsliste</h1>
    <div class="shopctl">
      <label class="f">Einkaufen ab<select id="shopFrom" aria-label="Erster Tag">${starts.map(ds => `<option value="${ds}" ${ds === s.from ? 'selected' : ''}>${startLbl(ds)}</option>`).join('')}</select></label>
      <div class="f">Für wie viele Tage?<div class="row nw"><div class="counter"><button class="ib" data-act="shop-days" data-n="-1" aria-label="Ein Tag weniger" ${s.days <= 1 ? 'disabled' : ''}>${ic('minus')}</button><span class="num">${s.days}</span><button class="ib" data-act="shop-days" data-n="1" aria-label="Ein Tag mehr" ${s.days >= SHOP_MAX ? 'disabled' : ''}>${ic('plus')}</button></div><span>${s.days === 1 ? 'Tag' : 'Tage'}</span></div></div>
      <div class="chips">${[3, 4, 5, 7, 10, 14].map(n => `<button class="chip" data-act="shop-days" data-v="${n}" aria-pressed="${s.days === n}">${n} Tage</button>`).join('')}</div>
    </div>
    <div class="row"><span class="num" style="font-size:22px">${shopRange(s)}</span><span class="sp"></span>${fresh ? '' : `<button class="btn ghost" data-act="shop-new">${ic('dice')} Neue Liste ab heute</button>`}<button class="btn white" data-act="shop-copy">${ic('send')} Liste teilen</button></div>
    <div class="row nw"><div class="bar" style="flex:1;height:14px"><i style="width:${total ? (got / total) * 100 : 0}%"></i></div><b class="num" style="font-size:26px">${got}/${total}</b></div>
    ${famBar()}
    <p class="mut">${dishes.length} ${dishes.length === 1 ? 'Gericht' : 'Gerichte'}${snacks ? ` und ${snacks} Snacks` : ''} aus deinem Plan, für ${c.persons} ${c.persons > 1 ? 'Personen' : 'Person'} zusammengerechnet und aufgerundet. Komplett abgehakt gibt's 50 XP (einmal pro Woche).</p>
  </div></section>
  <section class="sec"><div class="wrap">
    <form class="row nw" data-form="extra" style="max-width:640px;margin-bottom:8px"><input id="extraIn" placeholder="Eigenen Artikel hinzufügen, z. B. Spülmittel" maxlength="60" aria-label="Eigener Artikel"><button class="btn blue">${ic('plus')} Dazu</button></form>
    <div class="shop-cols">${ex}${cats || '<p class="mut">Für diese Tage ist nichts geplant. Trag im Wochenplan Gerichte ein.</p>'}</div>
    ${basis}
    <details class="vorrat"><summary>Diese Gerichte stecken drin (${meals.length})</summary><ul class="ings">${meals.map(m => `<li><span>${WD[dow(m.date)]} ${m.date.getDate()}.${m.date.getMonth() + 1}. · ${SLOTN[m.sl]}</span><b>${esc(m.r.n)}${m.twice ? ' (doppelt für morgen)' : ''}</b></li>`).join('')}</ul></details>
  </div></section>`;
};

const RXF = [['alle', 'Alle'], ['f', 'Frühstück'], ['h', 'Hauptgerichte'], ['s', 'Snacks'], ['o', 'Obst & Rohkost'], ['fav', 'Favoriten'], ['veggie', 'Vegetarisch'], ['fisch', 'Fisch'], ['fleisch', 'Fleisch'], ['schnell', 'Bis 15 Min.'], ['mealprep', 'Meal-Prep'], ['comfort', 'Soulfood'], ['suess', 'Süß']];
V.rezepte = () => `<section class="band"><div class="wrap stack" style="gap:14px">${subnav('rezepte')}
  <h1>Rezepte</h1>
  <p class="mut">${D.recipes.length - FRESH_RX.length} schnelle Gerichte mit viel Eiweiß – das hält lange satt und bremst die Lust auf Süßes. Dazu ${FRESH_RX.length}× Obst & Rohkost für zwischendurch. Herz = öfter im Plan.</p>
  <input type="search" id="rxQ" placeholder="Suchen, z. B. Hähnchen oder Skyr" value="${esc(S.rxQ)}" aria-label="Rezepte suchen" style="max-width:520px">
  <div class="chips">${RXF.map(([k, l]) => `<button class="chip" data-act="rxf" data-f="${k}" aria-pressed="${S.rxF === k}">${l}</button>`).join('')}</div>
  </div></section>
  <section class="sec"><div class="wrap"><div class="rcards" id="rxList">${rxList()}</div></div></section>`;
function rxList() {
  const c = cfg(), q = S.rxQ.trim().toLowerCase(), f = S.rxF, ex = exIng(c);
  const l = D.recipes.filter(r => (!q || r.n.toLowerCase().includes(q) || r.i.some(([n]) => n.toLowerCase().includes(q)))
    && (f === 'alle' ? r.s !== 'o' || !!q : r.s === f || (f === 'fav' && c.fav.includes(r.id)) || (f === 'veggie' && isVeg(r) && r.s !== 'o') || (f === 'schnell' && r.t <= 15 && r.s !== 'o')
      || (['suess', 'fisch', 'fleisch', 'mealprep', 'comfort'].includes(f) && r.tags.includes(f))));
  return l.map(r => `<button class="rc" data-act="rx" data-id="${r.id}"><span class="dot ${r.s === 's' ? 's' : isVeg(r) ? 'v' : ''}">${ic(r.s === 'f' ? 'clock' : r.s === 's' ? 'candy' : r.s === 'o' ? 'leaf' : 'bowl')}</span><span><b>${esc(r.n)}</b><small>${r.s === 'o' ? `${kindOf(r)} · ${r.por} · ca. ${r.k} kcal${inSeason(r) && r.sea?.length < 12 ? ' · gerade Saison' : ''}` : `${TYPEL[r.s]} · ${r.t ? r.t + ' Min.' : 'ohne Kochen'} · ca. ${r.k} kcal · ${r.p} g Eiweiß`}${c.fav.includes(r.id) ? ' · Favorit' : ''}${c.no.includes(r.id) ? ' · ausgeblendet' : ''}${(h => (h ? ` · <span class="exw">${ic('alert')} ${esc(h.n)}</span>` : ''))(rxEx(r, ex))}</small></span></button>`).join('') || '<p class="mut">Nichts gefunden.</p>';
}

function rxSheet(id) {
  if (!hasRx(id)) return '';
  const r = RX[id], c = cfg(), p = c.persons, fav = c.fav.includes(id), no = c.no.includes(id), wk = curWeek(), mon = parseYmd(wk);
  const today = wk === weekKey(new Date()) ? dow(new Date()) : 0;
  const slots = r.s === 'h' ? [['a', 'Abendessen'], ['m', 'Mittagessen']] : r.s === 'f' ? [['f', 'Frühstück']] : r.s === 'o' ? FRESH.map(s => [s, SLOTL[s]]) : [['s', 'Snack']];
  const ex = exIng(c), hits = r.i.filter(([n]) => ex[n]).map(([n]) => `${esc(n)} (${exWord(ex[n].v)}${esc(exWho(ex[n]))})`);
  return `<div class="sheet-head"><h2>${esc(r.n)}</h2>${closeBtn()}</div>
   <div class="tags">${tagsHtml(r)}</div>
   ${hits.length ? `<p class="note exnote">${ic('alert')} <span>Enthält ${hits.join(', ')} – wird dir nicht mehr vorgeschlagen.</span></p>` : ''}
   <div class="kv">${r.s === 'o' ? `<div><span class="num">${esc(r.por)}</span>Portion</div>` : `<div><span class="num">${r.t}</span>Minuten</div>`}<div><span class="num">${r.k}</span>kcal (ca.)</div><div><span class="num">${r.p} g</span>Eiweiß</div></div>
   <div><h3>${r.s === 'o' ? 'Einkaufen' : 'Zutaten'} für ${p} ${p > 1 ? 'Personen' : 'Person'}</h3><ul class="ings">${r.i.map(([n, q]) => `<li${ex[n] ? ' class="exl"' : ''}><span>${esc(n)}${ex[n] ? ` <small>${exWord(ex[n].v)}</small>` : ''}</span><b>${ingTxt(n, q * p)}</b></li>`).join('')}</ul>
   <button class="linkbtn inglink" data-act="ing" data-id="${id}">${ic('ban', 'sm')} Zutat ausschließen (Allergie oder mag ich nicht)</button></div>
   <div class="stack"><h3>So geht's</h3><ol class="steps">${r.st.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
   ${r.tip ? `<p class="note">${esc(r.tip)}</p>` : ''}
   <div class="row"><button class="btn ${fav ? 'hot' : ''}" data-act="rx-fav" data-id="${id}" aria-pressed="${fav}">${ic('heart')} ${fav ? (r.s === 'o' ? 'Liebling' : 'Favorit') : r.s === 'o' ? 'Als Liebling' : 'Als Favorit'}</button><button class="btn ghost" data-act="rx-no" data-id="${id}" aria-pressed="${no}">${no ? 'Wieder vorschlagen' : 'Nicht mehr vorschlagen'}</button></div>
   ${r.s === 'o' ? '<p class="mut small">Lieblinge kommen fest als Snacks in deinen Plan.</p>' : ''}
   <div class="card"><h3>Einplanen · ${weekLabel(wk)}</h3>
    <div class="row nw"><select id="planDay" aria-label="Tag">${WD.map((_, d) => `<option value="${d}" ${d === today ? 'selected' : ''}>${WDL[d]}, ${dshort(addDays(mon, d))}</option>`).join('')}</select><select id="planSlot" aria-label="Mahlzeit">${slots.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
    <button class="btn blue" data-act="rx-plan" data-id="${id}">${ic('plus')} Einplanen</button></div>`;
}

function swapSheet(wk, k) {
  const d = +k[0], s = k[1], c = cfg(), cur = weekMeals(wk)[k], type = slotType(s), ex = exIng(c);
  const all = D.recipes.filter(r => r.s === type && dietOk(r, c.diet)), list = all.filter(r => !rxEx(r, ex)).sort((a, b) => (c.fav.includes(b.id) - c.fav.includes(a.id)) || a.n.localeCompare(b.n, 'de'));
  const hidden = all.length - list.length;
  const opt = (id, name, sub) => `<button data-act="swap-set" data-wk="${wk}" data-k="${k}" data-id="${id}" data-q="${esc(name.toLowerCase())}"><span>${esc(name)}${id === cur ? ' <b>(aktuell)</b>' : ''}</span><small>${sub}</small></button>`;
  const subOf = r => (type === 'o' ? `${kindOf(r)} · ${r.por} · ${r.k} kcal` : `${type === 'h' ? kindOf(r) + ' · ' : ''}${r.t} Min. · ${r.k} kcal`) + (c.fav.includes(r.id) ? ' · Favorit' : '');
  return `<div class="sheet-head"><h2>${WDL[d]} · ${SLOTL[s]}</h2>${closeBtn()}</div>
   <input type="search" id="swapQ" placeholder="${type === 'o' ? 'Obst oder Gemüse suchen' : 'Gericht suchen'}" aria-label="Suchen">
   <div class="pick" id="swapList">
    ${s === 'm' && d > 0 ? opt('rest', 'Rest vom Abendessen gestern', 'abends doppelt kochen') : ''}
    ${opt('x', type === 'o' ? 'Diesmal nichts' : 'Frei / auswärts', 'nichts einkaufen')}
    ${list.map(r => opt(r.id, r.n, subOf(r))).join('')}
   </div>
   ${hidden ? `<p class="mut small">${hidden} ${hidden === 1 ? 'Gericht' : 'Gerichte'} mit ausgeschlossenen Zutaten ausgeblendet. <button class="linkbtn" data-act="ing">Zutaten ändern</button></p>` : ''}`;
}

// Zutaten ausschließen: Allergie oder mag ich nicht – je Zutat, gruppiert wie im Supermarkt
const ingSummary = (c = cfg()) => {
  const ex = Object.entries(exIng(c));
  if (!ex.length) return 'Nichts ausgeschlossen';
  const a = ex.filter(([, e]) => e.v === 'a').map(([n]) => n), d = ex.filter(([, e]) => e.v === 'd').map(([n]) => n);
  const l = (arr, w) => (arr.length ? `<b>${w}:</b> ${esc(arr.length > 4 ? arr.slice(0, 4).join(', ') + ` und ${arr.length - 4} weitere` : arr.join(', '))}` : '');
  return [l(a, 'Allergie'), l(d, 'Mag ich nicht')].filter(Boolean).join(' · ');
};
function ingRow(n, ni, ex, hide) {
  const own = ni[n], fam = !own && ex[n] && ex[n].who ? ex[n] : null, u = ING_USE[n] || 0;
  const b = (v, l) => `<button class="seg-b ${v}" data-act="ing-set" data-n="${esc(n)}" data-v="${v}" aria-pressed="${own === v}">${l}</button>`;
  return `<div class="ingrow${own ? ' on' : ''}" data-q="${esc(n.toLowerCase())}"${hide ? ' hidden' : ''}><span><b>${esc(n)}</b><small>in ${u} ${u === 1 ? 'Gericht' : 'Gerichten'}${fam ? ` · ${esc(fam.who)}: ${exWord(fam.v)}` : ''}</small></span><div class="seg" role="group" aria-label="${esc(n)}">${b('d', 'Mag ich nicht')}${b('a', 'Allergie')}</div></div>`;
}
// S.ingMine: eigene Auswahl beim Öffnen – bleibt oben stehen, auch wenn man sie abwählt (kein Springen beim Tippen)
function ingSheet(rid) {
  const c = cfg(), ni = ownNi(c), ex = exIng(c), r = hasRx(rid) ? RX[rid] : null, q = (S.ingQ || '').trim().toLowerCase();
  const mine = (S.ingMine || []).filter(n => Object.prototype.hasOwnProperty.call(D.ing, n) && !(r && r.i.some(([i]) => i === n)));
  const famEx = Object.entries(ex).filter(([n, e]) => e.who && !ni[n]);
  const blocked = D.recipes.filter(x => x.s !== 'o' && rxEx(x, ex)).length, blockedO = D.recipes.filter(x => x.s === 'o' && rxEx(x, ex)).length;
  const groups = D.cats.map(([k, l]) => [l, ING_ALL.filter(n => D.ing[n][0] === k)]).filter(([, l]) => l.length);
  const hit = n => !q || n.toLowerCase().includes(q);
  return `<div class="sheet-head"><h2>Zutaten ausschließen</h2>${closeBtn()}</div>
   <p class="mut">Markiere, was du nicht verträgst oder nicht magst. Gerichte damit schlage ich nicht mehr vor – betroffene Gerichte ab heute ersetze ich sofort.</p>
   ${r ? `<div class="stack"><h3>In ${esc(r.n)}</h3><div class="inglist">${r.i.map(([n]) => ingRow(n, ni, ex)).join('')}</div></div>` : ''}
   ${mine.length ? `<div class="stack"><h3>Deine Auswahl (${mine.length})</h3><div class="inglist">${mine.map(n => ingRow(n, ni, ex)).join('')}</div></div>` : ''}
   ${famEx.length ? `<div class="stack"><h3>Aus deiner Familie</h3><p class="mut small">Gilt für den gemeinsamen Plan: ${famEx.map(([n, e]) => `${esc(n)} (${esc(e.who)}, ${exWord(e.v)})`).join(', ')}. Ändern kann das nur, wer es eingetragen hat.</p></div>` : ''}
   <p class="mut small">${blocked || blockedO ? `Ausgeblendet: ${blocked} ${blocked === 1 ? 'Gericht' : 'Gerichte'}${blockedO ? ` und ${blockedO}× Obst & Rohkost` : ''}.` : 'Noch ist nichts ausgeschlossen.'}</p>
   <p class="note">${ic('alert')} Bei einer Allergie zusätzlich immer die Zutatenliste auf der Packung prüfen. Die App kennt nur die Zutaten der Rezepte – Fertigprodukte wie Brot, Pesto, Würstchen oder Müsli können versteckte Zutaten oder Spuren enthalten.</p>
   <input type="search" id="ingQ" placeholder="Zutat suchen, z. B. Paprika oder Walnüsse" value="${esc(S.ingQ || '')}" aria-label="Zutat suchen">
   <div id="ingAll">${groups.map(([l, list]) => `<div class="stack ingcat"${list.some(hit) ? '' : ' hidden'}><h3>${l}</h3><div class="inglist">${list.map(n => ingRow(n, ni, ex, !hit(n))).join('')}</div></div>`).join('')}</div>
   <div><button class="btn hot" data-act="close">Fertig</button></div>`;
}
// Suche im Zutaten-Fenster ohne Neuaufbau (der Cursor bleibt im Suchfeld)
function ingFilter() {
  const q = (S.ingQ || '').trim().toLowerCase();
  document.querySelectorAll('#ingAll .ingcat').forEach(g => {
    let any = false;
    g.querySelectorAll('.ingrow').forEach(x => { const hit = !q || x.dataset.q.includes(q); x.hidden = !hit; any = any || hit; });
    g.hidden = !any;
  });
}

// Auswahl Obst & Rohkost
function freshSheet() {
  const c = cfg(), on = freshOn(c), favs = new Set(c.fav), picks = freshPicks(c), ex = exIng(c), ok = r => !rxEx(r, ex), chosen = FRESH_RX.filter(r => favs.has(r.id) && ok(r)).length;
  const chip = r => `<button class="chip ${inSeason(r) && r.sea?.length < 12 ? 'season' : ''}" data-act="fresh-fav" data-id="${r.id}" aria-pressed="${favs.has(r.id)}">${esc(r.n)}</button>`;
  const grp = t => FRESH_RX.filter(r => r.tags.includes(t) && !c.no.includes(r.id) && ok(r)).sort((a, b) => (inSeason(b) - inSeason(a)) || a.n.localeCompare(b.n, 'de'));
  return `<div class="sheet-head"><h2>Obst & Rohkost</h2>${closeBtn()}</div>
   <p class="mut">Wähle deine Lieblinge – sie kommen fest als Snacks in deinen Plan und auf die Einkaufsliste. Knackig statt süß, und satt bis zur nächsten Mahlzeit.</p>
   <div class="f">Wie oft am Tag?<div class="chips">${[[0, 'Aus'], [1, '1× (16 Uhr)'], [2, '2× (10 + 16 Uhr)'], [3, '3× (10, 16 + 20 Uhr)']].map(([n, l]) => `<button class="chip" data-act="fresh-n" data-n="${n}" aria-pressed="${on.length === n}">${l}</button>`).join('')}</div></div>
   <div class="stack"><h3>Obst</h3><div class="chips">${grp('obst').map(chip).join('')}</div></div>
   <div class="stack"><h3>Rohkost</h3><div class="chips">${grp('rohkost').map(chip).join('')}</div></div>
   <p class="mut small">${chosen ? `${chosen} ausgewählt – sie wechseln sich ab.` : `Noch nichts ausgewählt. Bis dahin plane ich ${picks.map(id => RX[id].n).join(', ')} ein.`} Grün umrandet = gerade Saison, meist günstiger und aromatischer. Änderungen gelten ab heute.</p>
   <div><button class="btn hot" data-act="close">Fertig</button></div>`;
}

function shopCopyText(s = activeShop()) {
  const ch = s.c || {}, list = shopList(s), lines = [`Einkaufsliste ${shopRange(s)} (${s.days} ${s.days === 1 ? 'Tag' : 'Tage'})`];
  for (const [k, l] of D.cats) {
    if (k === 'basis') continue;
    const items = Object.entries(list).filter(([n]) => catOf(n) === k && !ch[n]).sort((a, b) => a[0].localeCompare(b[0], 'de'));
    if (!items.length) continue;
    lines.push('', l + ':');
    for (const [n, q] of items) lines.push(`- ${n}: ${qtyTxt(n, q)}`);
  }
  const ex = (s.x || []).filter(x => !ch['x:' + x.id]);
  if (ex.length) { lines.push('', 'Sonstiges:'); ex.forEach(x => lines.push('- ' + x.n)); }
  return lines.join('\n');
}
