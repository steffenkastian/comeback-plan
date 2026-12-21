'use strict';
// Darstellung, Aktionen, Start

const VIEWS = [['heute', 'Heute', 'home'], ['essen', 'Essen', 'bowl'], ['training', 'Training', 'dumbbell'], ['crew', 'Crew', 'users'], ['ich', 'Ich', 'user']];
const PARENT = { einkauf: 'essen', rezepte: 'essen', laufen: 'training' };
const VALID = ['heute', 'essen', 'einkauf', 'rezepte', 'training', 'laufen', 'crew', 'ich'];
const viewFromHash = () => { const h = location.hash.slice(1); return VALID.includes(h) ? h : null; };

function render() {
  const cur = PARENT[S.view] || S.view, st = stats();
  const nav = VIEWS.map(([v, l, i]) => `<a href="#${v}" ${cur === v ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span></a>`).join('');
  $('#tabsTop').innerHTML = nav; $('#tabsBottom').innerHTML = nav;
  $('#lvlChip').innerHTML = `<b>${st.level}</b><span>${esc(levelTitle(st.level))}</span>`;
  const main = $('#main');
  try { main.innerHTML = (V[S.view] || V.heute)(); }
  catch (e) { console.error(e); main.innerHTML = `<div class="wrap sec"><div class="empty"><b>Diese Ansicht konnte nicht geladen werden.</b><a class="btn" href="#heute">Zurück zu Heute</a></div></div>`; }
  main.classList.toggle('loading', !S.ready);
  if (S.sheet && !typingIn('#sheet')) renderSheet();
}
const typingIn = sel => { const a = document.activeElement; return !!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'checkbox' && a.closest(sel)); };
function go(v) { if (location.hash !== '#' + v) location.hash = v; else { S.view = v; render(); } }

function changed(remote) {
  remote = remote || S.syncing; // Änderungen aus dem Live-Abgleich wie fremde behandeln
  memo = null;
  if (S.ready) celebrate();
  syncWatch();
  acctWatch();
  if (remote && (typingIn('#main') || typingIn('#sheet'))) { S.pendingRender = true; return; }
  render();
}
function celebrate() {
  const st = stats();
  if (S.prev) {
    if (st.level > S.prev.lvl) { toast(`Level ${st.level} erreicht: ${levelTitle(st.level)}!`); confetti(); }
    for (const b of st.badges) if (!S.prev.badges.includes(b)) { const bd = D.badges.find(x => x.id === b); if (bd) { toast(`Neues Abzeichen: ${bd.n}`); confetti(); } }
  }
  S.prev = { lvl: st.level, badges: st.badges };
}

// Sheet, Toast, Konfetti, Kopieren
function openSheet(fn) { S.sheet = fn; renderSheet(); $('#sheet').hidden = false; document.body.style.overflow = 'hidden'; $('#sheetBox').scrollTop = 0; }
function renderSheet() { if (S.sheet) $('#sheetBox').innerHTML = S.sheet(); }
function closeSheet() { S.sheet = null; S.sosEnd = null; $('#sheet').hidden = true; document.body.style.overflow = ''; if (S.pendingRender) { S.pendingRender = false; render(); } }
const tq = []; let tBusy = false, tT = null;
function toast(msg, act) { tq.push([msg, act]); if (!tBusy) nextToast(); }
function nextToast() {
  const el = $('#toast'), it = tq.shift();
  clearTimeout(tT);
  if (!it) { el.hidden = true; tBusy = false; return; }
  tBusy = true;
  el.innerHTML = `<span>${esc(it[0])}</span>${it[1] ? `<button type="button" id="toastBtn">${esc(it[1].label)}</button>` : ''}`;
  el.hidden = false;
  if (it[1]) $('#toastBtn').onclick = () => { it[1].fn(); nextToast(); };
  tT = setTimeout(nextToast, it[1] ? 5000 : 2600);
}
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'), cols = ['#e8401f', '#2340e0', '#ffd166', '#0f8f4f', '#8b9cff'];
  box.className = 'confetti';
  box.innerHTML = Array.from({ length: 40 }, (_, i) => `<i style="left:${(Math.random() * 100).toFixed(1)}%;background:${cols[i % 5]};--x:${Math.round(Math.random() * 200 - 100)}px;--r:${Math.round(Math.random() * 720 - 360)}deg;animation-delay:${(Math.random() * 0.3).toFixed(2)}s"></i>`).join('');
  document.body.append(box);
  setTimeout(() => box.remove(), 2400);
}
async function shareOrCopy(txt) {
  if (navigator.share) { try { await navigator.share({ text: txt }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  copyText(txt);
}
async function copyText(txt, msg = 'Kopiert – jetzt z. B. in WhatsApp einfügen.') {
  try { await navigator.clipboard.writeText(txt); toast(msg); }
  catch (e) { openSheet(() => `<div class="sheet-head"><h2>Zum Kopieren</h2>${closeBtn()}</div><textarea id="copyArea" readonly style="min-height:280px">${esc(txt)}</textarea><p class="mut small">Text markieren und kopieren.</p>`); }
}

// Aktionen
const ACT = {
  go: d => go(d.v),
  close: () => closeSheet(),
  sos: () => {
    const c = cfg(), alts = D.recipes.filter(r => r.s === 's' && r.tags.includes('suess') && !c.no.includes(r.id) && dietOk(r, c.diet));
    S.sosIdeas = pickN(D.sos, 3); S.sosAlt = alts.length ? pickN(alts, 1)[0].id : null; S.sosTr = null; S.sosEnd = Date.now() + 600000; openSheet(sosSheet);
  },
  'sos-tr': (d, b) => { S.sosTr = S.sosTr === d.t ? null : d.t; b.parentElement.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.t === S.sosTr))); },
  'sos-won': () => { const t = S.sosTr; closeSheet(); editDay(ymd(new Date()), e => { e.c = (e.c || 0) + 1; addTrig(e, t); addHour(e); }); toast('Stark! Heißhunger überstanden. +25 XP'); confetti(); },
  'sos-gave': () => { const t = S.sosTr; closeSheet(); editDay(ymd(new Date()), e => { e.s = (e.s || 0) + 1; e.g = (e.g || 0) + 1; addTrig(e, t); addHour(e); }); toast('Okay – genieß sie bewusst, langsam und ohne Handy. Danach geht es normal weiter.'); },
  'day-adj': d => editDay(d.d, e => { e.s = Math.max(0, (e.s || 0) + +d.n); if (+d.n > 0 && d.d === ymd(new Date())) addHour(e); }),
  'day-edit': d => openSheet(() => daySheet(d.d)),
  'day-zero': d => { editDay(d.d, e => { e.s = 0; e.k = 1; }); toast('Süßfreier Tag eingetragen. +30 XP'); },
  ci: d => { editDay(ymd(addDays(new Date(), -1)), e => { e.s = d.n === '0' ? 0 : e.s || 0; e.k = 1; }); if (d.n === '0') toast('Süßfreier Tag! +30 XP'); },
  'ob-goal': d => { S.ob.goal = +d.n; render(); },
  'ob-save': () => {
    if (!guard()) return;
    const o = S.ob, days = { 2: [1, 4], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4] }[o.goal] || [0, 2, 4];
    setCfg({ sweetStart: o.sweets, sweetTarget: Math.min(1, o.sweets), goal: o.goal, days, prog: o.goal >= 4 ? 'ou4' : 'gk3', persons: o.persons, diet: DIETS.some(x => x[0] === o.diet) ? o.diet : 'alles', why: o.why.trim().slice(0, 200), sweetFrom: weekKey(new Date()), since: ymd(new Date()), onboarded: true });
    toast("Los geht's! Dein Plan steht."); confetti();
  },
  wk: d => { S.weekOff = +d.n === 0 ? 0 : Math.max(-8, Math.min(8, S.weekOff + +d.n)); render(); },
  past: () => setCfg({ showPast: !cfg().showPast }),
  reroll: () => {
    const wk = curWeek(), id = 'w-' + wk, prev = clone(S.docs[id]);
    const from = wk === weekKey(new Date()) ? dow(new Date()) : 0, fresh = genWeek(wk, Date.now(), { meals: weekMeals(wk), from });
    if (!guard()) return;
    editWeek(wk, w => { for (const [k, id] of Object.entries(fresh)) if (+k[0] >= from) setMeal(w, k, id); });
    toast(`Neue Vorschläge ab ${from ? 'heute' : 'Montag'}.`, { label: 'Rückgängig', fn: () => { if (prev) { delete prev.u; put(id, prev); } else del(id); } });
  },
  swap: d => openSheet(() => swapSheet(d.wk, d.k)),
  'swap-set': d => { closeSheet(); editWeek(d.wk, w => { setMeal(w, d.k, d.id); }); },
  'meal-done': d => { let on = false; editWeek(d.wk, w => { w.done = { ...(w.done || {}) }; on = !w.done[d.k]; if (on) w.done[d.k] = 1; else delete w.done[d.k]; }); if (on) toast(FRESH.includes(String(d.k)[1]) ? 'Knackig! +5 XP' : 'Nach Plan gegessen. +10 XP'); },
  rx: d => openSheet(() => rxSheet(d.id)),
  // Bei Obst & Rohkost passt sich der Plan ab heute sofort an
  'rx-fav': d => { const c = cfg(), p = { fav: c.fav.includes(d.id) ? c.fav.filter(x => x !== d.id) : [...c.fav, d.id] }; if (hasRx(d.id) && RX[d.id].s === 'o') applyFresh(p); else setCfg(p); },
  'rx-no': d => { const c = cfg(), p = { no: c.no.includes(d.id) ? c.no.filter(x => x !== d.id) : [...c.no, d.id] }; if (hasRx(d.id) && RX[d.id].s === 'o') applyFresh(p); else setCfg(p); },
  fresh: () => openSheet(freshSheet),
  'fresh-fav': d => { const c = cfg(); if (!hasRx(d.id)) return; applyFresh({ fav: c.fav.includes(d.id) ? c.fav.filter(x => x !== d.id) : [...c.fav, d.id] }); },
  'fresh-n': d => { const n = Math.max(0, Math.min(3, +d.n || 0)); if (n !== freshOn(cfg()).length) applyFresh({ freshN: n }); },
  'rx-plan': d => { const day = +$('#planDay').value, sl = $('#planSlot').value; closeSheet(); editWeek(curWeek(), w => { setMeal(w, day + sl, d.id); }); toast(`Eingeplant: ${WDL[day]}, ${SLOTL[sl]}`); },
  rxf: d => { S.rxF = d.f; render(); },
  // Zutaten ausschließen (Allergie / mag ich nicht)
  ing: d => { S.ingQ = ''; S.ingMine = Object.keys(ownNi()).sort((x, y) => x.localeCompare(y, 'de')); openSheet(() => ingSheet(d.id)); },
  'ing-set': d => { setIngEx(d.n, d.v); renderSheet(); },
  // Einkaufsliste: abhaken, Zeitraum wählen, neue Liste
  shop: d => {
    let fin = false, xp = false;
    editShop(s => {
      shopToggle(s, d.n);
      if (s.done) return;
      const need = shopNeed(s);
      if (need.length && need.every(n => s.c[n])) {
        s.done = 1; fin = true;
        const wk = weekKey(parseYmd(s.from));
        if (!s.dw.includes(wk)) { s.dw = [...s.dw, wk]; xp = true; }
      }
    });
    if (fin) setTimeout(() => { toast(xp ? 'Einkauf erledigt! +50 XP' : 'Einkauf erledigt!'); confetti(); }, 50);
  },
  'shop-copy': () => shareOrCopy(shopCopyText()),
  'extra-del': d => editShop(s => { s.x = (s.x || []).filter(x => x.id !== d.id); s.xd = { ...(s.xd || {}), [d.id]: Date.now() }; if (s.c) { s.c = { ...s.c }; delete s.c['x:' + d.id]; } }),
  'shop-days': d => {
    const cur = activeShop().days, n = Math.min(SHOP_MAX, Math.max(1, d.v ? +d.v : cur + (+d.n || 0)));
    if (!n || n === cur) return;
    editShop(s => { s.days = n; s.ft = Date.now(); s.done = 0; });
    setCfg({ shopDays: n });
  },
  'shop-new': () => editShop(s => newList(s, ymd(new Date()), +cfg().shopDays || s.days)),
  'shop-for': d => {
    if (!guard()) return;
    const prev = S.docs.shop ? clone(S.docs.shop) : null;
    editShop(s => newList(s, d.from, +d.days || 7));
    go('einkauf'); scrollTo(0, 0);
    toast(`Einkaufsliste für ${weekLabel(d.from)}`, { label: 'Rückgängig', fn: () => { if (prev) { delete prev.u; put('shop', prev); } else del('shop'); } });
  },
  diet: d => {
    if (cfg().diet === d.v || !DIETS.some(x => x[0] === d.v)) return;
    applyDiet({ diet: d.v });
    toast(`${dietLabel(d.v)}: Plan ab heute angepasst.`);
  },
  fam: () => { S.confirmDel = null; openSheet(famSheet); },
  'fam-share': () => shareFam(),
  'fam-go': d => { closeSheet(); go(d.v); scrollTo(0, 0); },
  'fam-del': d => { S.confirmDel = 'fam:' + d.id; renderSheet(); },
  'fam-del-yes': d => { S.confirmDel = null; editFam(f => { delete f.m[d.id]; f.bl = [...new Set([...(f.bl || []), d.id])]; }); },
  'fam-name': () => openSheet(() => nameSheet('famname')),
  'fam-leave': () => { S.confirmDel = 'fam-leave'; renderSheet(); },
  'fam-leave-no': () => { S.confirmDel = null; renderSheet(); },
  'fam-leave-yes': () => { if (!guard()) return; S.confirmDel = null; closeSheet(); famLeave(); toast('Du planst jetzt wieder allein. Dein Plan bleibt.'); },
  'ob-diet': (d, b) => { S.ob.diet = d.v; b.parentElement.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === d.v))); },
  'wo-start': d => startWorkout(d.d === '' || d.d == null ? null : +d.d, d.p),
  'wo-finish': () => finishWorkout(),
  'wo-menu': () => { S.confirmDiscard = false; openSheet(woMenu); },
  'wo-discard': () => { S.confirmDiscard = true; renderSheet(); },
  'wo-discard-yes': () => { if (!guard()) return; S.active = null; S.rest = null; hideRest(); closeSheet(); del('active'); toast('Training verworfen.'); },
  'set-ok': d => setOk(+d.i, +d.j),
  'set-add': d => { const x = S.active?.ex[+d.i]; if (!x) return; const l = x.sets[x.sets.length - 1]; x.sets.push({ k: l ? l.k : '', r: '', ok: false }); saveActive(); render(); },
  'set-del': d => { const x = S.active?.ex[+d.i]; if (x && x.sets.length > 1) { x.sets.pop(); saveActive(); render(); } },
  'ex-add': () => openSheet(() => exPicker('add')),
  'ex-lib': () => openSheet(() => exPicker('info')),
  'ex-menu': d => openSheet(() => exMenu(+d.i)),
  'ex-swap': d => openSheet(() => exPicker('swap', +d.i)),
  'ex-move': d => { const a = S.active?.ex, i = +d.i, j = i + +d.n; if (a && j >= 0 && j < a.length) { [a[i], a[j]] = [a[j], a[i]]; saveActive(); } closeSheet(); render(); },
  'ex-del': d => { if (S.active) { S.active.ex.splice(+d.i, 1); saveActive(); } closeSheet(); render(); },
  'ex-pick': d => pickEx(d.e),
  exm: d => { S.exM = d.m; renderSheet(); },
  'ex-info': d => openSheet(() => exInfo(d.e)),
  'rest-add': d => { if (S.rest) { S.rest.end += +d.n * 1000; S.rest.dur = Math.max(S.rest.dur, Math.ceil((S.rest.end - Date.now()) / 1000)); tickRest(); } },
  'rest-stop': () => { S.rest = null; hideRest(); },
  'prog-pick': () => openSheet(progSheet),
  'prog-set': d => { setCfg({ prog: d.id }); closeSheet(); toast('Trainingsplan gewechselt.'); },
  'prog-edit': d => { const p = progs().find(x => x.id === d.id); if (!p) return; S.pe = clone(p); delete S.pe.u; if (!p.custom) Object.assign(S.pe, { id: 'u' + Date.now().toString(36), n: p.n + ' (eigen)', custom: true }); openSheet(peSheet); },
  'prog-new': () => { S.pe = { id: 'u' + Date.now().toString(36), n: 'Mein Plan', d: 'Eigener Plan', custom: true, days: [{ n: 'Tag A', ex: [] }] }; openSheet(peSheet); },
  'pe-back': () => openSheet(peSheet),
  'pe-day-add': () => { S.pe.days.push({ n: 'Tag ' + String.fromCharCode(65 + S.pe.days.length), ex: [] }); renderSheet(); },
  'pe-day-del': d => { if (S.pe.days.length > 1) { S.pe.days.splice(+d.d, 1); renderSheet(); } },
  'pe-ex-add': d => openSheet(() => exPicker('pe', +d.d)),
  'pe-ex-up': d => { const l = S.pe.days[+d.d].ex, x = +d.x; if (x > 0) { [l[x - 1], l[x]] = [l[x], l[x - 1]]; renderSheet(); } },
  'pe-ex-del': d => { S.pe.days[+d.d].ex.splice(+d.x, 1); renderSheet(); },
  'pe-save': () => {
    const p = clone(S.pe); p.days = p.days.filter(x => x.ex.length);
    if (!p.days.length) { toast('Füge mindestens eine Übung hinzu.'); return; }
    if (!guard()) return;
    p.n = String(p.n || 'Mein Plan').trim().slice(0, 40) || 'Mein Plan';
    put('p-' + p.id, p); setCfg({ prog: p.id }); closeSheet(); toast('Plan gespeichert.');
  },
  'pe-del': () => { const id = S.pe.id; if (!guard()) return; del('p-' + id); if (cfg().prog === id) setCfg({ prog: 'gk3' }); closeSheet(); toast('Plan gelöscht.'); },
  'wo-view': d => { S.confirmDel = null; openSheet(() => woSheet(d.id)); },
  'wo-del': d => { S.confirmDel = d.id; renderSheet(); },
  'wo-del-yes': d => { if (!guard()) return; const run = isRun(S.docs[d.id]); closeSheet(); del(d.id); toast(run ? 'Lauf gelöscht.' : 'Training gelöscht.'); },
  'run-start': () => startRun(),
  'run-add': () => openSheet(() => runForm()),
  'run-pause': () => runPause(),
  'run-resume': () => runResume(),
  'run-finish': () => finishRun(),
  'run-menu': () => { S.confirmDiscard = false; openSheet(runMenu); },
  'run-discard': () => { S.confirmDiscard = true; renderSheet(); },
  'run-discard-yes': () => { if (!guard()) return; runHalt(); clearRun(); closeSheet(); render(); toast('Lauf verworfen.'); },
  'run-hand-live': () => { const r = S.run; if (r) openSheet(() => runForm({ live: true, sec: runSec(r), km: r.m >= 100 ? r.m / 1000 : 0 })); },
  'run-edit': d => { if (isRun(S.docs[d.id])) openSheet(() => runForm({ id: d.id })); },
  // Gewicht
  'w-open': () => openSheet(weightSheet),
  'w-range': d => { S.wRange = d.v; renderSheet(); },
  'w-del': d => { delWeight(d.d); renderSheet(); },
  'wo-share': d => shareOrCopy(shareText(S.docs[d.id])),
  import: () => openSheet(() => `<div class="sheet-head"><h2>Daten importieren</h2>${closeBtn()}</div><p class="mut">Füge den Text ein, den du mit „Daten sichern“ kopiert hast. Einträge mit gleichem Datum werden überschrieben.</p><textarea id="impArea" style="min-height:220px" aria-label="Gesicherte Daten"></textarea><button class="btn blue" data-act="import-go">Importieren</button>`),
  'import-go': () => {
    if (!guard()) return;
    let o = null;
    try { o = JSON.parse($('#impArea').value); } catch (e) { o = null; }
    const ok = o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o).filter(([k, v]) => /^(settings$|crew$|shop$|fam$|w-|m-|wo-|p-|x-)/.test(k) && v && typeof v === 'object' && !Array.isArray(v)) : [];
    if (!ok.length) { toast('Darin habe ich keine gesicherten Daten gefunden.'); return; }
    ok.forEach(([k, v], i) => { const d = { ...v, u: Date.now() }; S.docs[k] = d; queue(k, d, 300 + i * 120); });
    closeSheet(); changed(); toast(`${ok.length} Einträge importiert.`);
  },
  lb: d => { S.lb = d.k; render(); },
  'day-toggle': d => { const c = cfg(), i = +d.d; setCfg({ days: c.days.includes(i) ? c.days.filter(x => x !== i) : [...c.days, i].sort((a, b) => a - b) }); },
  'sweet-reset': () => { setCfg({ sweetFrom: weekKey(new Date()) }); toast('Budget-Plan startet ab dieser Woche neu.'); },
  export: () => copyText(JSON.stringify(S.docs, null, 1)),
  // Crew per Link, Wochenkarte, Erinnerungen, Datenschutz
  'crew-share': () => shareCrew(),
  'crew-fire': d => { toggleFire(d.id); },
  'crew-start': () => { closeSheet(); go('heute'); scrollTo(0, 0); },
  'crew-paste': () => openSheet(pasteSheet),
  'crew-friend': d => { S.confirmDel = null; openSheet(() => friendSheet(d.id)); },
  'crew-del': d => { S.confirmDel = 'crew:' + d.id; renderSheet(); },
  'crew-del-yes': d => { const f = crewDoc().f?.[d.id]; S.confirmDel = null; closeSheet(); editCrew(cd => { delete cd.f[d.id]; delete cd.fire[d.id]; }); if (f) toast(`${f.n} ist nicht mehr in deiner Crew.`); },
  'crew-card': () => openCard(),
  'card-share': () => { const k = S.card; if (k?.file && navigator.share) navigator.share({ files: [k.file], title: 'Meine Comeback-Woche' }).catch(() => {}); },
  remind: () => openSheet(remindSheet),
  'remind-go': () => {
    const tm = id => { const v = $('#' + id)?.value || ''; return /^\d{2}:\d{2}$/.test(v) ? v : null; };
    const o = { tr: !!$('#rmTr')?.checked, sw: !!$('#rmSw')?.checked, wk: !!$('#rmWk')?.checked, trT: tm('rmTrT') || '18:00', swT: tm('rmSwT') || '20:30', days: cfg().days };
    if (!o.tr && !o.sw && !o.wk) { toast('Wähle mindestens eine Erinnerung.'); return; }
    if (!guard()) return;
    o.id = myCid();
    setCfg({ rmTr: o.trT, rmSw: o.swT });
    downloadFile('comeback-erinnerungen.ics', buildIcs(o), 'text/calendar;charset=utf-8');
    closeSheet(); toast('Kalenderdatei erstellt – öffne sie, um die Erinnerungen hinzuzufügen.');
  },
  privacy: () => { S.confirmWipe = false; openSheet(privacySheet); },
  // Konto per Code: auf mehreren Geräten
  'acct-new': () => { if (guard()) openSheet(acctNewSheet); },
  'acct-new-go': () => acctCreate(),
  'acct-login': () => { S.akIn = ''; openSheet(acctLoginSheet); },
  'acct-code': () => openSheet(acctCodeSheet),
  'acct-copy': () => { if (acctOn()) copyText(akShow(S.acct.ak), 'Code kopiert – heb ihn gut auf.'); },
  'acct-share': () => { if (acctOn()) shareOrCopy(`Mein Comeback-Plan-Code – nur für meine eigenen Geräte, nicht weitergeben:\n${acctLink(S.acct.ak)}`); },
  'acct-sync': () => { if (!acctLive()) return; setAcct('busy'); acctRun(true).then(() => { if (S.acctSt.st === 'ok') toast('Alles abgeglichen.'); }); },
  'acct-out': () => { S.confirmDel = null; openSheet(acctOutSheet); },
  'acct-out-yes': () => { acctDrop(); closeSheet(); toast('Dieses Gerät ist abgemeldet. Deine Daten bleiben hier.'); },
  'acct-del': () => { S.confirmDel = 'acct'; renderSheet(); },
  'acct-del-no': () => { S.confirmDel = null; renderSheet(); },
  'acct-del-yes': () => { S.confirmDel = null; acctDelete(); },
  wipe: () => { S.confirmWipe = true; renderSheet(); },
  'wipe-no': () => { S.confirmWipe = false; renderSheet(); },
  'wipe-yes': () => wipeLocal()
};

function pickEx(e) {
  const { mode, i } = S.pick || {};
  if (mode === 'info') { openSheet(() => exInfo(e)); return; }
  if (mode === 'pe') { S.pe.days[i].ex.push([e, 3, defaultRR(e), cfg().rest]); openSheet(peSheet); return; }
  if (!S.active) { closeSheet(); return; }
  if (mode === 'swap' && S.active.ex[i]) { const old = S.active.ex[i]; S.active.ex[i] = mkEx(e, old.sets.length, old.rr, old.rest); }
  else S.active.ex.push(mkEx(e, 3, defaultRR(e), cfg().rest));
  saveActive(); closeSheet(); render();
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) { if (e.target.id === 'sheet') closeSheet(); return; }
  const f = ACT[b.dataset.act];
  if (f) f(b.dataset, b, e);
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.f && S.active) { const s = S.active.ex[+d.i]?.sets[+d.j]; if (s) { s[d.f] = t.value === '' ? '' : num(t.value); saveActive(); } return; }
  if (d.pe && S.pe) {
    if (d.pe === 'name') S.pe.n = t.value;
    else if (d.pe === 'day') S.pe.days[+d.d].n = t.value;
    else if (d.pe === 'sets') S.pe.days[+d.d].ex[+d.x][1] = Math.max(1, Math.min(10, parseInt(t.value, 10) || 1));
    else if (d.pe === 'rr') S.pe.days[+d.d].ex[+d.x][2] = t.value.trim() || '8-12';
    return;
  }
  if (/^run(KmIn|H|M|S)$/.test(t.id)) { const v = runFormRead(), el = $('#runCalc'); if (el) el.textContent = runCalcTxt(v.km, v.sec); }
  else if (t.id === 'rxQ') { S.rxQ = t.value; $('#rxList').innerHTML = rxList(); }
  else if (t.id === 'exQ') { S.exQ = t.value; $('#exList').innerHTML = exList(); }
  else if (t.id === 'ingQ') { S.ingQ = t.value; ingFilter(); }
  else if (t.id === 'swapQ') { const q = t.value.trim().toLowerCase(); document.querySelectorAll('#swapList button').forEach(x => { x.hidden = !!q && !x.dataset.q.includes(q); }); }
  else if (t.id === 'obSweets') { S.ob.sweets = +t.value; $('#obSv').textContent = t.value; }
  else if (t.id === 'obWhy') S.ob.why = t.value;
});
const NUMK = ['persons', 'goal', 'rest', 'sweetStart', 'sweetTarget', 'startW', 'goalW', 'meatMax', 'shopDays', 'freshN'];
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.set) {
    let v = t.type === 'checkbox' ? t.checked : t.value; if (NUMK.includes(d.set)) v = v === '' ? null : num(v);
    if ((d.set === 'startW' || d.set === 'goalW') && v !== null && (v === '' || v < 30 || v > 300)) { toast('Bitte ein Gewicht zwischen 30 und 300 kg eintragen.'); t.value = cfg()[d.set] ? fmtIn(cfg()[d.set]) : ''; return; }
    if (d.set === 'startW' || d.set === 'goalW') v = v === null ? null : Math.round(v * 10) / 10; if (d.set === 'nick' || d.set === 'why') v = String(v).trim().slice(0, d.set === 'nick' ? 24 : 200);
    if (d.set === 'diet' || d.set === 'meatMax') { applyDiet({ [d.set]: v }); toast('Plan ab heute angepasst.'); } else if (d.set === 'freshN') applyFresh({ freshN: v }); else setCfg({ [d.set]: v });
  }
  else if (t.id === 'meatMax') { applyDiet({ meatMax: +t.value }); toast(`Höchstens ${t.value}× Fleisch pro Woche – Plan ab heute angepasst.`); }
  else if (t.id === 'shopFrom' && /^\d{4}-\d{2}-\d{2}$/.test(t.value)) editShop(s => { s.from = t.value; s.ft = Date.now(); s.done = 0; });
  else if (d.slot) setCfg({ slots: { ...cfg().slots, [d.slot]: t.checked } });
  else if (d.share) setCfg({ share: { ...cfg().share, [d.share]: t.checked } });
  else if (t.id === 'obPersons') S.ob.persons = +t.value;
  else if (t.id === 'exRest' && S.active?.ex[+d.i]) { S.active.ex[+d.i].rest = +t.value; saveActive(); render(); }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === 'extra') {
    const v = $('#extraIn').value.trim(); if (!v) return;
    editShop(s => { s.x = [...(s.x || []), { id: Date.now().toString(36), n: v.slice(0, 60), t: Date.now() }].slice(-60); s.done = 0; });
    $('#extraIn')?.focus();
  } else if (f === 'weight') {
    saveWeight(e.target);
    if (S.sheet) renderSheet(); // nach Enter bleibt der Cursor im Feld – das Fenster trotzdem auffrischen
  } else if (f === 'crew-name') {
    const v = $('#crewName').value.trim().slice(0, 24);
    if (!v) { toast('Gib einen Namen ein, damit deine Freunde dich erkennen.'); return; }
    setCfg({ nick: v }); closeSheet();
    const nx = e.target.dataset.next;
    if (nx === 'famname') toast('Gespeichert – die anderen sehen jetzt deinen Namen.'); else if (nx === 'fam') shareFam(); else shareCrew();
  } else if (f === 'run') {
    submitRun(e.target);
  } else if (f === 'acct-login') {
    acctJoin($('#akIn').value);
  } else if (f === 'crew-paste') {
    const raw = $('#crewIn').value; closeSheet(); importLink(raw);
  } else if (f === 'custom-ex') {
    const n = $('#cxName').value.trim(); if (!n || !guard()) return;
    const id = 'c' + Date.now().toString(36);
    put('x-' + id, { id, n: n.slice(0, 40), m: $('#cxM').value, t: $('#cxT').value, eq: 'Eigene', inc: 2.5 });
    pickEx(id);
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.sheet) closeSheet(); });
document.addEventListener('focusout', () => setTimeout(() => { if (S.pendingRender && !typingIn('#main') && !typingIn('#sheet')) { S.pendingRender = false; render(); } }, 60));
const isLink = h => h.startsWith('#c=') || h.startsWith('#h=') || h.startsWith('#k=');
addEventListener('hashchange', () => {
  if (isLink(location.hash)) { if (S.ready) importLink(location.hash); else S.incoming = location.hash; return; }
  const v = viewFromHash(); if (v && v !== S.view) { S.view = v; closeSheet(); render(); scrollTo(0, 0); } });

// Laufende Uhren: Trainingsdauer, Lauf und Heißhunger-Countdown
setInterval(() => {
  if (S.active) { const el = $('#woTime'); if (el) el.textContent = hms(Date.now() - S.active.t0); }
  if (S.run) runPaint();
  if (S.sosEnd) {
    const el = $('#sosT'), arc = $('#sosArc'); if (!el) return;
    const left = Math.max(0, S.sosEnd - Date.now());
    el.textContent = mmss(Math.ceil(left / 1000));
    if (arc) arc.style.strokeDashoffset = String((2 * Math.PI * 52 * (1 - left / 600000)).toFixed(1));
    if (!left) { S.sosEnd = null; el.textContent = 'Geschafft?'; el.style.fontSize = '30px'; }
  }
}, 1000);

// Laden: alle Daten kommen aus dem Speicher dieses Browsers
function banner(t) { const b = $('#banner'); b.textContent = t; b.hidden = !t; }
function localMode() {
  let ok = true;
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LS)) S.docs[k.slice(LS.length)] = JSON.parse(localStorage.getItem(k)); } } catch (e) { ok = false; }
  acctLoad(); // Konto-Code liegt getrennt von den Daten
  // Früher landeten importierte Daten und das laufende Training versehentlich unter "p:…": einmalig umziehen.
  // Das alte "p:active" wurde nie gelesen und nach dem Training nicht gelöscht – es wird verworfen.
  for (const k of Object.keys(S.docs)) if (k.startsWith('p:')) {
    const id = k.slice(2), v = S.docs[k];
    delete S.docs[k];
    try { localStorage.removeItem(LS + k); } catch (e) { /* egal */ }
    if (id !== 'active' && /^(settings$|crew$|shop$|fam$|w-|m-|wo-|p-|x-)/.test(id) && v && typeof v === 'object' && (!S.docs[id] || (+S.docs[id].u || 0) < (+v.u || 0))) { S.docs[id] = v; queue(id, v, 50); }
  }
  if (S.docs.active) S.active = clone(S.docs.active);
  runRestore();
  S.ready = true;
  banner(ok ? '' : 'Dieser Browser erlaubt gerade keinen Speicher (z. B. im privaten Modus). Einträge gehen beim Schließen verloren.');
  memo = null; // Statistik aus der Zeit vor dem Laden verwerfen, sonst gelten alte Abzeichen als neu
  celebrate();
  changed();
}
function boot() {
  if (isLink(location.hash)) S.incoming = location.hash;
  S.view = S.incoming ? (S.incoming.startsWith('#h=') ? 'essen' : S.incoming.startsWith('#k=') ? 'ich' : 'crew') : viewFromHash() || 'heute';
  render();
  localMode();
  syncKick();
  acctKick();
  if (S.incoming) { const inc = S.incoming; S.incoming = null; importLink(inc); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
// Beim Schließen oder Wechseln der App alles sofort sichern
addEventListener('pagehide', () => { flushAll(); syncHide(); acctHide(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { runHidden(); flushAll(); syncHide(); acctHide(); } else { runVisible(); syncKick(); acctKick(); } });
addEventListener('online', () => { syncKick(); acctKick(); });
boot();
