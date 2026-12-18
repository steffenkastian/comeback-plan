'use strict';
// Essen: Wochenplan, Einkaufsliste, Rezepte

const curWeek = () => weekKey(addDays(new Date(), 7 * S.weekOff));
const isVeg = r => !r.tags.includes('fleisch') && !r.tags.includes('fisch');
function dietOk(r, diet) {
  if (diet === 'veggie') return isVeg(r);
  if (diet === 'ohnefisch') return !r.tags.includes('fisch');
  if (diet === 'ohnefleisch') return !r.tags.includes('fleisch');
  return true;
}

// Vorschlag einer Woche: stabil pro Woche, Favoriten werden bevorzugt
function genWeek(wk, salt = 0) {
  const c = cfg(), r = rng(hash(wk + ':' + salt));
  const ord = s => D.recipes.filter(x => x.s === s && !c.no.includes(x.id) && dietOk(x, c.diet))
    .map(x => [r() + (c.fav.includes(x.id) ? 0.45 : 0), x.id]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const F = ord('f'), H = ord('h'), N = ord('s'), m = {};
  for (let d = 0; d < 7; d++) {
    if (F.length) m[d + 'f'] = d < 5 ? F[d % 2] || F[0] : F[(d - 3) % F.length] || F[0];
    if (H.length) m[d + 'a'] = H[d % H.length];
    m[d + 'm'] = c.lunchRest && d > 0 ? 'rest' : (H.length ? H[(d + 7) % H.length] : 'x');
    if (N.length) m[d + 's'] = N[d % N.length];
  }
  return m;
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
  if (id === 'rest') return d > 0 && RX[meals[(d - 1) + 'a']] ? meals[(d - 1) + 'a'] : null;
  return RX[id] ? id : null;
}

// Einkaufsliste: Zutaten × Personen, Abendessen doppelt, wenn es am nächsten Mittag Reste gibt
function shopList(wk, meals) {
  const c = cfg(), agg = {};
  for (const [k, id] of Object.entries(meals)) {
    const d = +k[0], s = k[1], r = RX[id];
    if (!c.slots[s] || !r) continue;
    let mult = c.persons;
    if (s === 'a' && c.slots.m && d < 6 && meals[(d + 1) + 'm'] === 'rest') mult *= 2;
    for (const [n, q] of r.i) agg[n] = (agg[n] || 0) + q * mult;
  }
  return agg;
}
const PL = { Dose: 'Dosen', Scheibe: 'Scheiben', Zehe: 'Zehen', Kopf: 'Köpfe' };
const catOf = n => (D.ing[n] || ['basis'])[0];
function qtyTxt(n, q) {
  const [, u = '', pk] = D.ing[n] || [];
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
const TAGL = { suess: ['süß', 'hot'], mealprep: ['Meal-Prep', ''], schnell: ['schnell', ''], kalt: ['kalt', ''], comfort: ['Soulfood', ''], fisch: ['Fisch', ''], fleisch: ['Fleisch', ''] };
const tagsHtml = r => (isVeg(r) ? '<span class="tag leaf">vegetarisch</span>' : '') + r.tags.filter(t => TAGL[t]).map(t => `<span class="tag ${TAGL[t][1]}">${TAGL[t][0]}</span>`).join('');

const subnav = cur => `<div class="chips">${[['essen', 'Wochenplan'], ['einkauf', 'Einkaufsliste'], ['rezepte', 'Rezepte']].map(([v, l]) => `<a class="chip" href="#${v}" ${v === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;
const weekNav = wk => `<div class="weeknav"><button class="ib" data-act="wk" data-n="-1" aria-label="Vorige Woche">${ic('left')}</button><span class="num">${weekLabel(wk)}</span><button class="ib" data-act="wk" data-n="1" aria-label="Nächste Woche">${ic('right')}</button>${S.weekOff ? '<button class="chip" data-act="wk" data-n="0">Diese Woche</button>' : ''}</div>`;

function mealRow(wk, d, sl, meals, compact) {
  const id = meals[d + sl], done = S.docs['w-' + wk]?.done?.[d + sl];
  let name, sub = '', open = '';
  if (!id || id === 'x') name = 'Frei / auswärts';
  else if (id === 'rest') {
    const r = d > 0 ? RX[meals[(d - 1) + 'a']] : null;
    name = r ? `Rest: ${r.n}` : 'Rest vom Vortag';
    sub = r ? 'vom Abendessen gestern' : 'gestern nichts gekocht';
    open = r ? r.id : '';
  } else { const r = RX[id]; name = r ? r.n : 'Gericht'; sub = r ? `${r.t ? r.t + ' Min.' : 'ohne Kochen'} · ca. ${r.k} kcal · ${r.p} g Eiweiß` : ''; open = r ? id : ''; }
  const canTick = id && id !== 'x' && open;
  return `<div class="meal ${done ? 'done' : ''}"><span class="slot">${SLOTN[sl]}</span>
    <button class="mn" ${open ? `data-act="rx" data-id="${open}"` : 'disabled'}>${esc(name)}<small>${sub}</small></button>
    ${compact ? '' : `<button class="ib" data-act="swap" data-wk="${wk}" data-k="${d}${sl}" aria-label="${SLOTL[sl]} tauschen">${ic('swap')}</button>`}
    <button class="tick ${done ? 'on' : ''}" data-act="meal-done" data-wk="${wk}" data-k="${d}${sl}" aria-pressed="${!!done}" aria-label="Gegessen" ${canTick ? '' : 'style="visibility:hidden"'}>${ic('check')}</button></div>`;
}

const V = {};
V.essen = () => {
  const c = cfg(), wk = curWeek(), meals = weekMeals(wk), mon = parseYmd(wk), tk = ymd(new Date());
  const sl = SLOTS.filter(s => c.slots[s]);
  let kc = 0, pr = 0;
  for (let d = 0; d < 7; d++) for (const s of sl) { const r = RX[resolveMeal(meals, d, s)]; if (r) { kc += r.k; pr += r.p; } }
  const days = WD.map((_, d) => { const dd = addDays(mon, d); return `<div class="card day ${ymd(dd) === tk ? 'today' : ''}"><h3>${WDL[d]} <small>${dshort(dd)}</small></h3><div>${sl.map(s => mealRow(wk, d, s, meals)).join('')}</div></div>`; }).join('');
  return `<section class="band"><div class="wrap stack" style="gap:14px">${subnav('essen')}
    <h1>Wochenplan</h1>
    <div class="row">${weekNav(wk)}<span class="sp"></span><button class="btn ghost" data-act="reroll">${ic('dice')} Neu vorschlagen</button><a class="btn white" href="#einkauf">${ic('cart')} Einkaufsliste</a></div>
    <p class="mut">Für ${c.persons} ${c.persons > 1 ? 'Personen' : 'Person'} · im Schnitt ca. ${fmt(kc / 7, 0)} kcal und ${fmt(pr / 7, 0)} g Eiweiß pro Tag und Person. Gericht antippen für das Rezept, Pfeile zum Tauschen, Haken, wenn gegessen.</p>
  </div></section>
  <section class="sec"><div class="wrap days">${days}</div></section>`;
};

V.einkauf = () => {
  const c = cfg(), wk = curWeek(), w = S.docs['w-' + wk] || {}, ch = w.checked || {}, list = shopList(wk, weekMeals(wk));
  const groups = {};
  for (const [n, q] of Object.entries(list)) (groups[catOf(n)] || (groups[catOf(n)] = [])).push([n, q]);
  const extra = w.extra || [], main = D.cats.filter(([k]) => k !== 'basis' && groups[k]);
  let total = extra.length, got = extra.filter(x => ch['x:' + x.id]).length;
  for (const [k] of main) for (const [n] of groups[k]) { total++; if (ch[n]) got++; }
  const item = (key, name, q, hint) => `<label class="item ${ch[key] ? 'got' : ''}"><input type="checkbox" id="chk-${hash(key)}" data-act="shop" data-wk="${wk}" data-n="${esc(key)}" ${ch[key] ? 'checked' : ''}><span class="nm">${esc(name)}${hint ? `<small>${esc(hint)}</small>` : ''}</span><span class="q">${esc(q)}</span></label>`;
  const cats = main.map(([k, l]) => `<div class="shop-cat"><h3>${l}</h3>${groups[k].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([n, q]) => item(n, n, qtyTxt(n, q), packTxt(n, q))).join('')}</div>`).join('');
  const ex = extra.length ? `<div class="shop-cat"><h3>Eigene Artikel</h3>${extra.map(x => `<div class="row nw">${item('x:' + x.id, x.n, '', '')}<button class="ib" data-act="extra-del" data-wk="${wk}" data-id="${esc(x.id)}" aria-label="Entfernen">${ic('x')}</button></div>`).join('')}</div>` : '';
  const basis = groups.basis ? `<details class="vorrat"><summary>Vorrat prüfen (${groups.basis.length}): Öl, Gewürze und Saucen hast du meist schon</summary>${groups.basis.map(([n, q]) => item(n, n, qtyTxt(n, q), '')).join('')}</details>` : '';
  return `<section class="band"><div class="wrap stack" style="gap:14px">${subnav('einkauf')}
    <h1>Einkaufsliste</h1>
    <div class="row">${weekNav(wk)}<span class="sp"></span><button class="btn white" data-act="shop-copy" data-wk="${wk}">${S.standalone ? `${ic('send')} Liste teilen` : `${ic('copy')} Liste kopieren`}</button></div>
    <div class="row nw"><div class="bar" style="flex:1;height:14px"><i style="width:${total ? (got / total) * 100 : 0}%"></i></div><b class="num" style="font-size:26px">${got}/${total}</b></div>
    <p class="mut">Alles für deinen Wochenplan, für ${c.persons} ${c.persons > 1 ? 'Personen' : 'Person'} zusammengerechnet und aufgerundet. Komplett abgehakt gibt's 50 XP.</p>
  </div></section>
  <section class="sec"><div class="wrap">
    <form class="row nw" data-form="extra" style="max-width:640px;margin-bottom:8px"><input id="extraIn" placeholder="Eigenen Artikel hinzufügen, z. B. Spülmittel" maxlength="60" aria-label="Eigener Artikel"><button class="btn blue">${ic('plus')} Dazu</button></form>
    <div class="shop-cols">${ex}${cats}</div>
    ${basis}
  </div></section>`;
};

const RXF = [['alle', 'Alle'], ['f', 'Frühstück'], ['h', 'Hauptgerichte'], ['s', 'Snacks'], ['fav', 'Favoriten'], ['veggie', 'Vegetarisch'], ['schnell', 'Bis 15 Min.'], ['suess', 'Süß']];
V.rezepte = () => `<section class="band"><div class="wrap stack" style="gap:14px">${subnav('rezepte')}
  <h1>Rezepte</h1>
  <p class="mut">${D.recipes.length} schnelle Gerichte mit viel Eiweiß – das hält lange satt und bremst die Lust auf Süßes. Herz = öfter im Plan.</p>
  <input type="search" id="rxQ" placeholder="Suchen, z. B. Hähnchen oder Skyr" value="${esc(S.rxQ)}" aria-label="Rezepte suchen" style="max-width:520px">
  <div class="chips">${RXF.map(([k, l]) => `<button class="chip" data-act="rxf" data-f="${k}" aria-pressed="${S.rxF === k}">${l}</button>`).join('')}</div>
  </div></section>
  <section class="sec"><div class="wrap"><div class="rcards" id="rxList">${rxList()}</div></div></section>`;
function rxList() {
  const c = cfg(), q = S.rxQ.trim().toLowerCase(), f = S.rxF;
  const l = D.recipes.filter(r => (!q || r.n.toLowerCase().includes(q) || r.i.some(([n]) => n.toLowerCase().includes(q)))
    && (f === 'alle' || r.s === f || (f === 'fav' && c.fav.includes(r.id)) || (f === 'veggie' && isVeg(r)) || (f === 'schnell' && r.t <= 15) || (f === 'suess' && r.tags.includes('suess'))));
  return l.map(r => `<button class="rc" data-act="rx" data-id="${r.id}"><span class="dot ${r.s === 's' ? 's' : isVeg(r) ? 'v' : ''}">${ic(r.s === 'f' ? 'clock' : r.s === 's' ? 'candy' : 'bowl')}</span><span><b>${esc(r.n)}</b><small>${TYPEL[r.s]} · ${r.t ? r.t + ' Min.' : 'ohne Kochen'} · ca. ${r.k} kcal · ${r.p} g Eiweiß${c.fav.includes(r.id) ? ' · Favorit' : ''}${c.no.includes(r.id) ? ' · ausgeblendet' : ''}</small></span></button>`).join('') || '<p class="mut">Nichts gefunden.</p>';
}

function rxSheet(id) {
  const r = RX[id]; if (!r) return '';
  const c = cfg(), p = c.persons, fav = c.fav.includes(id), no = c.no.includes(id), wk = curWeek(), mon = parseYmd(wk);
  const today = wk === weekKey(new Date()) ? dow(new Date()) : 0;
  const slots = r.s === 'h' ? [['a', 'Abendessen'], ['m', 'Mittagessen']] : r.s === 'f' ? [['f', 'Frühstück']] : [['s', 'Snack']];
  return `<div class="sheet-head"><h2>${esc(r.n)}</h2>${closeBtn()}</div>
   <div class="tags">${tagsHtml(r)}</div>
   <div class="kv"><div><span class="num">${r.t}</span>Minuten</div><div><span class="num">${r.k}</span>kcal (ca.)</div><div><span class="num">${r.p} g</span>Eiweiß</div></div>
   <div><h3>Zutaten für ${p} ${p > 1 ? 'Personen' : 'Person'}</h3><ul class="ings">${r.i.map(([n, q]) => `<li><span>${esc(n)}</span><b>${ingTxt(n, q * p)}</b></li>`).join('')}</ul></div>
   <div class="stack"><h3>So geht's</h3><ol class="steps">${r.st.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
   ${r.tip ? `<p class="note">${esc(r.tip)}</p>` : ''}
   <div class="row"><button class="btn ${fav ? 'hot' : ''}" data-act="rx-fav" data-id="${id}" aria-pressed="${fav}">${ic('heart')} ${fav ? 'Favorit' : 'Als Favorit'}</button><button class="btn ghost" data-act="rx-no" data-id="${id}" aria-pressed="${no}">${no ? 'Wieder vorschlagen' : 'Nicht mehr vorschlagen'}</button></div>
   <div class="card"><h3>Einplanen · ${weekLabel(wk)}</h3>
    <div class="row nw"><select id="planDay" aria-label="Tag">${WD.map((_, d) => `<option value="${d}" ${d === today ? 'selected' : ''}>${WDL[d]}, ${dshort(addDays(mon, d))}</option>`).join('')}</select><select id="planSlot" aria-label="Mahlzeit">${slots.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
    <button class="btn blue" data-act="rx-plan" data-id="${id}">${ic('plus')} Einplanen</button></div>`;
}

function swapSheet(wk, k) {
  const d = +k[0], s = k[1], c = cfg(), cur = weekMeals(wk)[k], type = s === 'm' || s === 'a' ? 'h' : s;
  const list = D.recipes.filter(r => r.s === type && dietOk(r, c.diet)).sort((a, b) => (c.fav.includes(b.id) - c.fav.includes(a.id)) || a.n.localeCompare(b.n, 'de'));
  const opt = (id, name, sub) => `<button data-act="swap-set" data-wk="${wk}" data-k="${k}" data-id="${id}" data-q="${esc(name.toLowerCase())}"><span>${esc(name)}${id === cur ? ' <b>(aktuell)</b>' : ''}</span><small>${sub}</small></button>`;
  return `<div class="sheet-head"><h2>${WDL[d]} · ${SLOTL[s]}</h2>${closeBtn()}</div>
   <input type="search" id="swapQ" placeholder="Gericht suchen" aria-label="Gerichte suchen">
   <div class="pick" id="swapList">
    ${s === 'm' && d > 0 ? opt('rest', 'Rest vom Abendessen gestern', 'abends doppelt kochen') : ''}
    ${opt('x', 'Frei / auswärts', 'nichts einkaufen')}
    ${list.map(r => opt(r.id, r.n, `${r.t} Min. · ${r.k} kcal${c.fav.includes(r.id) ? ' · Favorit' : ''}`)).join('')}
   </div>`;
}

function shopCopyText(wk) {
  const w = S.docs['w-' + wk] || {}, ch = w.checked || {}, list = shopList(wk, weekMeals(wk)), lines = [`Einkaufsliste ${weekLabel(wk)}`];
  for (const [k, l] of D.cats) {
    if (k === 'basis') continue;
    const items = Object.entries(list).filter(([n]) => catOf(n) === k && !ch[n]).sort((a, b) => a[0].localeCompare(b[0], 'de'));
    if (!items.length) continue;
    lines.push('', l + ':');
    for (const [n, q] of items) lines.push(`- ${n}: ${qtyTxt(n, q)}`);
  }
  const ex = (w.extra || []).filter(x => !ch['x:' + x.id]);
  if (ex.length) { lines.push('', 'Sonstiges:'); ex.forEach(x => lines.push('- ' + x.n)); }
  return lines.join('\n');
}
