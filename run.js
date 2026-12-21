'use strict';
// Laufen: Strecke per GPS aufzeichnen (solange die App offen ist) oder Kilometer und Zeit von Hand eintragen.
// Ein Lauf wird wie ein Training unter wo-… gespeichert (k: 'run') und zählt fürs Wochenziel.
// Die GPS-Punkte bleiben auf dem Gerät – in Crew-Links stehen nur Kilometer und Zeit.

const RUN_MAX_ACC = 40; // ungenauere GPS-Punkte (in Metern) werden nicht gezählt
const RUN_MAX_SPEED = 9; // m/s, gut 32 km/h: schneller ist ein GPS-Sprung
const GPS = { a: 0, t: 0, err: '' };
let geoId = null, wakeLock = null, runHidAt = 0;

const distM = (a, b) => {
  const rad = Math.PI / 180, dLa = (b.la - a.la) * rad, dLo = (b.lo - a.lo) * rad;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.la * rad) * Math.cos(b.la * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
};
// Laufzeit ohne Pausen in Sekunden
const runSec = r => Math.max(0, Math.floor(((+r.acc || 0) + (r.seg ? Date.now() - r.seg : 0)) / 1000));

function saveRun() {
  if (!S.run) return;
  S.run.u = Date.now();
  const d = clone(S.run);
  S.docs.run = d;
  queue('run', d, 1500);
}
function clearRun() { S.run = null; delete S.docs.run; queue('run', null, 0); }

// GPS
function geoStart() {
  if (geoId != null || !navigator.geolocation) return;
  GPS.err = '';
  try { geoId = navigator.geolocation.watchPosition(onPos, onGeoErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }); }
  catch (e) { geoId = null; GPS.err = 'na'; }
}
function geoStop() {
  if (geoId != null) { try { navigator.geolocation.clearWatch(geoId); } catch (e) { /* egal */ } }
  geoId = null;
}
function onGeoErr(e) {
  if (e && e.code === 1) {
    GPS.err = 'denied'; geoStop();
    toast('Kein Zugriff auf deinen Standort. Erlaube ihn in den Browser-Einstellungen – oder trag den Lauf danach von Hand ein.');
  } else GPS.err = 'weak';
  runPaint();
}
function onPos(p) {
  const r = S.run; if (!r || !p || !p.coords) return;
  const c = p.coords, a = +c.accuracy || 999, t = +p.timestamp || Date.now();
  GPS.a = a; GPS.t = Date.now(); GPS.err = '';
  if (r.st === 'run' && a <= RUN_MAX_ACC && Number.isFinite(c.latitude) && Number.isFinite(c.longitude)) {
    const pt = { la: c.latitude, lo: c.longitude, t, a }, l = r.last;
    if (!l) { r.last = pt; addPt(r, pt, true); saveRun(); }
    else {
      const d = distM(l, pt), dt = Math.max(0.001, (t - l.t) / 1000);
      // Im Stand wandert das GPS ein paar Meter hin und her: erst zählen, wenn du dich wirklich bewegt hast
      if (d >= Math.max(5, Math.min(a, l.a) * 0.6) && d / dt <= RUN_MAX_SPEED) {
        if (dt > 30) r.gaps = (r.gaps || 0) + 1; // Lücke (z. B. Bildschirm aus): als Luftlinie gezählt
        r.m += d; r.last = pt; addPt(r, pt); saveRun();
      }
    }
  }
  runPaint();
}
// Punkte für die Streckenskizze: höchstens alle 15 m einer, null = Pause
function addPt(r, pt, force) {
  const q = r.pts[r.pts.length - 1];
  if (force || !q || distM({ la: q[0], lo: q[1] }, pt) >= 15) r.pts.push([+pt.la.toFixed(5), +pt.lo.toFixed(5)]);
  if (r.pts.length > 1500) r.pts = r.pts.filter((x, i, a) => !x || i % 2 === 0 || i === a.length - 1 || !a[i + 1] || !a[i - 1]);
}
function thinPts(pts) {
  let p = (Array.isArray(pts) ? pts : []).filter((x, i, a) => x || (i > 0 && a[i - 1]));
  while (p.length && !p[0]) p.shift();
  while (p.length && !p[p.length - 1]) p.pop();
  if (p.length > 600) { const n = Math.ceil(p.length / 600); p = p.filter((x, i, a) => !x || i % n === 0 || !a[i + 1] || !a[i - 1]); }
  return p.filter(Boolean).length >= 2 ? p : null;
}

// Bildschirm anlassen, solange aufgezeichnet wird (wo der Browser es kann)
async function wakeOn() {
  if (wakeLock || !navigator.wakeLock || document.visibilityState === 'hidden') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener?.('release', () => { wakeLock = null; runPaint(); });
  } catch (e) { wakeLock = null; }
  runPaint();
}
function wakeOff() { try { wakeLock?.release(); } catch (e) { /* egal */ } wakeLock = null; }
function runHalt() { geoStop(); wakeOff(); }

function gpsState() {
  if (!navigator.geolocation || GPS.err === 'na') return ['off', 'Kein GPS in diesem Browser'];
  if (GPS.err === 'denied') return ['off', 'Kein Standortzugriff'];
  if (S.run && S.run.st === 'pause') return ['busy', 'Pausiert'];
  if (!GPS.t || Date.now() - GPS.t > 15000) return ['busy', 'GPS sucht …'];
  const a = Math.round(GPS.a);
  return a <= 20 ? ['on', `GPS gut · ± ${a} m`] : a <= RUN_MAX_ACC ? ['on', `GPS okay · ± ${a} m`] : ['off', `GPS ungenau · ± ${a} m`];
}
const wakeTxt = () => 'Lass die App offen: Bei gesperrtem Bildschirm oder im Hintergrund dürfen Browser kein GPS aufzeichnen.' + (wakeLock ? ' Der Bildschirm bleibt dafür an.' : '');
const mapEmpty = '<p class="mut">Sobald GPS dich gefunden hat, erscheint hier deine Strecke.</p>';

// Laufende Anzeige ohne komplettes Neuzeichnen (jede Sekunde und bei jedem GPS-Punkt)
function runPaint() {
  const r = S.run; if (!r) return;
  const txt = (id, v) => { const el = $('#' + id); if (el && el.textContent !== v) el.textContent = v; };
  const sec = runSec(r), km = r.m / 1000;
  txt('runKm', fmt(km, 2)); txt('runT', hms(sec * 1000)); txt('runPace', paceTxt(sec, km).replace(' /km', ''));
  const g = $('#runGps');
  if (g) { const [c, t] = gpsState(), h = `<span class="ld ${c}"></span>${esc(t)}`; if (g.dataset.h !== h) { g.dataset.h = h; g.innerHTML = h; } }
  txt('runWake', wakeTxt());
  const m = $('#runMap');
  if (m && m.dataset.n !== String(r.pts.length)) { m.dataset.n = String(r.pts.length); m.innerHTML = routeSvg(r.pts) || mapEmpty; }
}

// Ablauf
function startRun() {
  if (!guard()) return;
  if (S.run) { go('laufen'); return; }
  if (S.active) { toast('Es läuft gerade ein Krafttraining – beende es zuerst.'); go('training'); return; }
  if (!navigator.geolocation) { toast('Dieser Browser liefert keinen Standort – trag den Lauf von Hand ein.'); openSheet(() => runForm()); return; }
  const now = Date.now();
  S.run = { t0: now, acc: 0, seg: now, st: 'run', m: 0, last: null, pts: [], gaps: 0 };
  GPS.t = 0;
  saveRun(); geoStart(); wakeOn(); closeSheet();
  if (S.view !== 'laufen') go('laufen'); else render();
  scrollTo(0, 0);
}
function runPause() {
  const r = S.run; if (!r || r.st !== 'run') return;
  r.acc += Date.now() - r.seg; r.seg = null; r.st = 'pause'; r.last = null;
  if (r.pts.length && r.pts[r.pts.length - 1]) r.pts.push(null);
  saveRun(); wakeOff(); render();
}
function runResume() {
  const r = S.run; if (!r || r.st !== 'pause') return;
  r.seg = Date.now(); r.st = 'run';
  saveRun(); geoStart(); wakeOn(); render();
}
function finishRun() {
  const r = S.run; if (!r || !guard()) return;
  const sec = runSec(r), km = Math.round(r.m) / 1000;
  if (km < 0.1) { openSheet(runShortSheet); return; }
  const o = { t0: r.t0, t1: Date.now(), km: Math.round(km * 100) / 100, sec, src: 'gps', pts: thinPts(r.pts), gaps: r.gaps || 0 };
  runHalt(); clearRun();
  const id = saveRunDoc(o);
  confetti();
  openSheet(() => summarySheet(id));
}
// Nach dem Neuladen oder Zurückkommen in die App
function runRestore() {
  const r = S.docs.run;
  if (!r || typeof r !== 'object' || !(+r.t0 > 0)) { if (r) clearRun(); return; }
  const last = r.last && Number.isFinite(+r.last.la) && Number.isFinite(+r.last.lo) && +r.last.t > 0 ? r.last : null;
  S.run = { t0: +r.t0, acc: +r.acc || 0, seg: r.st === 'run' && +r.seg > 0 ? +r.seg : null, st: r.st === 'run' && +r.seg > 0 ? 'run' : 'pause', m: Math.max(0, +r.m || 0), last, pts: Array.isArray(r.pts) ? r.pts.slice(-1500) : [], gaps: +r.gaps || 0, u: +r.u || Date.now() };
  runStale();
  if (S.run.st === 'run') { geoStart(); wakeOn(); }
}
// Über 3 Stunden ohne neuen Punkt: wohl vergessen – an der letzten Stelle pausieren
function runStale() {
  const r = S.run; if (!r || r.st !== 'run') return;
  const u = Math.max(+r.u || 0, r.seg);
  if (Date.now() - u < 3 * 3600e3) return;
  r.acc += u - r.seg; r.seg = null; r.st = 'pause'; r.last = null;
  saveRun(); runHalt();
  toast('Dein Lauf hatte über 3 Stunden kein Signal – ich habe ihn pausiert. Die Zeit kannst du danach korrigieren.');
}
function runHidden() { if (S.run) { runHidAt = Date.now(); saveRun(); } }
function runVisible() {
  const r = S.run; if (!r) return;
  runStale();
  if (r.st === 'run') {
    geoStart(); wakeOn();
    if (runHidAt && Date.now() - runHidAt > 20000) toast('Willkommen zurück! Im Hintergrund konnte GPS nicht mitschreiben – das Stück dazwischen zähle ich als Luftlinie.');
  }
  runHidAt = 0; runPaint();
}

// Speichern (GPS und von Hand)
function runPrs(km, sec, skipId) {
  const rs = stats().runs.filter(r => r.id !== skipId), prs = [];
  if (!rs.length) return prs;
  if (km > Math.max(...rs.map(r => +r.km || 0)) + 0.005) prs.push('Längster Lauf');
  const fast = rs.filter(r => +r.km >= 1 && +r.sec > 0).map(r => r.sec / r.km);
  if (km >= 1 && fast.length && sec / km < Math.min(...fast) - 0.5) prs.push('Schnellstes Tempo');
  return prs;
}
function saveRunDoc(o) {
  let id = o.id;
  if (!id) { let t = o.t0; while (S.docs['wo-' + t.toString(36)]) t++; o.t0 = t; id = 'wo-' + t.toString(36); }
  const prs = runPrs(o.km, o.sec, id);
  const doc = { id, k: 'run', d: o.d || ymd(new Date(o.t0)), t0: o.t0, t1: o.t1, name: 'Laufen', ex: [], n: 0, vol: 0, km: o.km, sec: o.sec, src: o.src, xp: runXp(o.km, prs.length), prs };
  if (o.pts) doc.pts = o.pts;
  if (o.gaps) doc.gaps = o.gaps;
  if (o.ed) doc.ed = 1;
  put(id, doc);
  return id;
}

// Von Hand eintragen oder korrigieren. o.id = bestehender Lauf, o.live = statt des laufenden GPS-Laufs
function runForm(o = {}) {
  const w = o.id && isRun(S.docs[o.id]) ? S.docs[o.id] : null, tk = ymd(new Date());
  const sec = Math.round(w ? +w.sec || 0 : +o.sec || 0), km = w ? +w.km || 0 : +o.km || 0;
  const days = Array.from({ length: 14 }, (_, i) => ymd(addDays(new Date(), -i))), cur = w ? w.d : tk;
  if (!days.includes(cur)) days.push(cur);
  const lbl = ds => { const i = Math.round((parseYmd(tk) - parseYmd(ds)) / 864e5), d = parseYmd(ds); return `${i === 0 ? 'Heute' : i === 1 ? 'Gestern' : WDL[dow(d)]}, ${dshort(d)}`; };
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  const inp = (id, v, l) => `<label><input id="${id}" inputmode="numeric" autocomplete="off" maxlength="3" placeholder="0" value="${v}" aria-label="${l}"><span>${l === 'Stunden' ? 'Std.' : l === 'Minuten' ? 'Min.' : 'Sek.'}</span></label>`;
  return `<div class="sheet-head"><h2>${w ? 'Lauf korrigieren' : 'Lauf eintragen'}</h2>${closeBtn()}</div>
   ${o.live ? '<p class="mut">Trag ein, was du gelaufen bist – der GPS-Lauf wird dann durch diesen Eintrag ersetzt.</p>' : ''}
   <form class="stack" data-form="run" data-id="${esc(w ? w.id : '')}" data-live="${o.live ? '1' : ''}">
     <label class="f">Wann?<select id="runDay">${days.map(ds => `<option value="${ds}" ${ds === cur ? 'selected' : ''}>${lbl(ds)}</option>`).join('')}</select></label>
     <label class="f">Strecke in Kilometern<input id="runKmIn" inputmode="decimal" autocomplete="off" placeholder="z. B. 5,2" value="${km >= 0.1 ? fmtIn(Math.round(km * 100) / 100) : ''}"></label>
     <div class="f">Zeit<div class="runtime">${inp('runH', h || '', 'Stunden')}${inp('runM', sec ? m : '', 'Minuten')}${inp('runS', sec ? s : '', 'Sekunden')}</div></div>
     <p class="mut small" id="runCalc" aria-live="polite">${runCalcTxt(km, sec)}</p>
     <button class="btn hot big">${w ? 'Speichern' : 'Lauf speichern'}</button>
   </form>`;
}
const runCalcTxt = (km, sec) => (km > 0 && sec > 0 ? `Tempo ${paceTxt(sec, km)} · ${kmhTxt(sec, km)} km/h` : 'Trag Strecke und Zeit ein – das Tempo rechne ich aus.');
function runFormRead() {
  const k = num($('#runKmIn')?.value ?? ''), n = id => Math.max(0, parseInt($('#' + id)?.value || '0', 10) || 0);
  return { km: k === '' ? 0 : k, sec: n('runH') * 3600 + n('runM') * 60 + n('runS') };
}
function submitRun(f) {
  if (!guard()) return;
  const { km, sec } = runFormRead(), tk = ymd(new Date()), ds = $('#runDay')?.value || tk;
  if (!(km >= 0.1 && km <= 200)) { toast('Bitte eine Strecke zwischen 0,1 und 200 km eintragen.'); return; }
  if (!(sec >= 60 && sec < 86400)) { toast('Bitte die Zeit eintragen – mindestens eine Minute.'); return; }
  if (sec / km < 120 || sec / km > 1800) { toast('Das Tempo wirkt unrealistisch – prüf Kilometer und Zeit.'); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ds) || ds > tk) return;
  const old = f.dataset.id && isRun(S.docs[f.dataset.id]) ? S.docs[f.dataset.id] : null, live = !!f.dataset.live && !!S.run;
  let t0;
  if (old && old.d === ds) t0 = old.t0;
  else if (live && ds === tk) t0 = S.run.t0;
  else if (ds === tk) t0 = Date.now() - sec * 1000;
  else { const ot = old ? new Date(old.t0) : null, d = parseYmd(ds); d.setHours(ot ? ot.getHours() : 18, ot ? ot.getMinutes() : 0); t0 = d.getTime(); }
  const pts = old ? old.pts || null : live ? thinPts(S.run.pts) : null;
  if (live) { runHalt(); clearRun(); }
  const id = saveRunDoc({ id: old ? old.id : '', d: ds, t0, t1: t0 + sec * 1000, km: Math.round(km * 100) / 100, sec, src: old ? old.src : 'hand', pts, gaps: old ? old.gaps : 0, ed: old ? 1 : 0 });
  if (old) { closeSheet(); toast('Lauf gespeichert.'); return; }
  confetti();
  openSheet(() => summarySheet(id));
}

// Streckenskizze ohne Karte (keine fremden Server, nichts verlässt das Gerät)
function routeSvg(pts) {
  const ps = (Array.isArray(pts) ? pts : []).filter(p => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1]));
  if (ps.length < 2) return '';
  const W = 300, H = 200, pad = 14, k = Math.cos((ps[0][0] * Math.PI) / 180);
  const xs = ps.map(p => p[1] * k), ys = ps.map(p => -p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((W - 2 * pad) / (x1 - x0 || 1e-9), (H - 2 * pad) / (y1 - y0 || 1e-9));
  const ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2;
  const P = p => [((p[1] * k - x0) * s + ox).toFixed(1), ((-p[0] - y0) * s + oy).toFixed(1)];
  let d = '', pen = false;
  for (const p of pts) { if (!Array.isArray(p)) { pen = false; continue; } const [x, y] = P(p); d += (pen ? 'L' : 'M') + x + ' ' + y; pen = true; }
  const [ax, ay] = P(ps[0]), [bx, by] = P(ps[ps.length - 1]);
  return `<svg class="route" viewBox="0 0 ${W} ${H}" role="img" aria-label="Skizze deiner Strecke"><path d="${d}" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/><circle cx="${ax}" cy="${ay}" r="5.5" class="st"/><circle cx="${bx}" cy="${by}" r="5.5" class="en"/></svg>`;
}
const gapNote = '<p class="note small">Ein Teil lief im Hintergrund – dort zählt die Luftlinie. Stimmt die Strecke nicht ganz, tippe auf „Korrigieren“.</p>';
const prNote = w => (w.prs?.length ? `<p class="note">${ic('star', 'sm')} Neuer Rekord: ${w.prs.map(esc).join(', ')}</p>` : '');
const runKv = w => `<div class="kv"><div><span class="num">${fmt(w.km, 2)}</span>km</div><div><span class="num">${hms((+w.sec || 0) * 1000)}</span>Zeit</div><div><span class="num">${paceTxt(+w.sec || 0, +w.km || 0).replace(' /km', '')}</span>min pro km</div><div><span class="num">${kmhTxt(+w.sec || 0, +w.km || 0)}</span>km/h</div></div>`;

// Ansichten
const trainNav = cur => `<div class="chips">${[['training', 'Krafttraining'], ['laufen', 'Laufen']].map(([v, l]) => `<a class="chip" href="#${v}" ${v === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</div>`;

V.laufen = () => (S.run ? runView() : S.active ? workoutView() : laufenHome());

function runView() {
  const r = S.run, sec = runSec(r), km = r.m / 1000, [gc, gt] = gpsState(), on = r.st === 'run';
  return `<section class="band"><div class="wrap stack" style="gap:18px">
    <div class="row"><h1>${on ? 'Du läufst' : 'Pause'}</h1><span class="sp"></span><span class="gps" id="runGps"><span class="ld ${gc}"></span>${esc(gt)}</span></div>
    <div class="runnums">
      <div class="big"><span class="num" id="runKm">${fmt(km, 2)}</span>Kilometer</div>
      <div><span class="num" id="runT">${hms(sec * 1000)}</span>Zeit</div>
      <div><span class="num" id="runPace">${paceTxt(sec, km).replace(' /km', '')}</span>min pro km (Schnitt)</div>
    </div>
    <div class="row">${on ? `<button class="btn white big" data-act="run-pause">${ic('pause')} Pause</button>` : `<button class="btn white big" data-act="run-resume">${ic('play')} Weiter</button>`}<button class="btn hot big" data-act="run-finish">${ic('check')} Fertig</button><span class="sp"></span><button class="ib" data-act="run-menu" aria-label="Weitere Optionen">${ic('dots')}</button></div>
    <p class="mut small" id="runWake">${wakeTxt()}</p>
  </div></section>
  <section class="sec"><div class="wrap"><div class="card"><h3>Strecke</h3><div id="runMap" data-n="${r.pts.length}">${routeSvg(r.pts) || mapEmpty}</div></div></div></section>`;
}

function laufenHome() {
  const st = stats(), now = new Date(), ws = st.weeks[weekKey(now)] || {}, runs = st.runs.slice().reverse();
  const wks = Array.from({ length: 8 }, (_, i) => weekKey(addDays(now, -7 * (7 - i))));
  const max = Math.max(1, ...wks.map(k => st.weeks[k]?.km || 0));
  return `<section class="band"><div class="wrap stack" style="gap:18px">${trainNav('laufen')}
    <h1>Laufen</h1>
    <div class="grid" style="align-items:start">
      <div class="stack" style="gap:14px">
        <p>Zeichne deinen Lauf mit GPS auf oder trag Strecke und Zeit danach ein. Jeder Lauf zählt als Training für dein Wochenziel.</p>
        <div class="row"><button class="btn hot big" data-act="run-start">${ic('play')} Lauf starten</button><button class="btn ghost" data-act="run-add">${ic('edit')} Von Hand eintragen</button></div>
        <p class="mut small">${navigator.geolocation ? 'GPS zeichnet auf, solange die App offen und der Bildschirm an ist. Deine Strecke bleibt auf diesem Gerät.' : 'Dieser Browser liefert keinen Standort – trag deine Läufe von Hand ein.'}</p>
      </div>
      <div class="hero-stats">
        <div class="hs"><span class="num">${fmt(ws.km || 0, 1)}</span>km diese Woche</div>
        <div class="hs"><span class="num">${ws.runs || 0}</span>${ws.runs === 1 ? 'Lauf' : 'Läufe'} diese Woche</div>
        <div class="hs"><span class="num">${st.runMax ? fmt(st.runMax, 1) : '–'}</span>km längster Lauf</div>
        <div class="hs"><span class="num">${st.runFast ? mmss(Math.round(st.runFast)) : '–:–'}</span>bestes Tempo (min/km)</div>
      </div>
    </div></div></section>
  <section class="sec"><div class="wrap grid" style="align-items:start">
    <div class="card"><h3>Deine Läufe</h3>${runs.length ? `<div>${runs.slice(0, 20).map(histRow).join('')}</div>` : '<div class="empty"><b>Noch kein Lauf eingetragen.</b><p class="mut">Auch 2 km zählen. Locker loslaufen – Gehpausen sind erlaubt.</p></div>'}</div>
    <div class="card"><h3>Kilometer pro Woche</h3>
      <div class="vbars">${wks.map(k => { const v = st.weeks[k]?.km || 0, d = parseYmd(k); return `<div><b>${fmt(v, 1)}</b><i style="height:calc((100% - 44px) * ${(v / max).toFixed(3)})"></i><span>${d.getDate()}.${d.getMonth() + 1}.</span></div>`; }).join('')}</div>
      <p class="mut small">Insgesamt ${fmt(st.km, 1)} km in ${st.runs.length} ${st.runs.length === 1 ? 'Lauf' : 'Läufen'}.</p></div>
  </div></section>`;
}

function runSummary(id) {
  const w = S.docs[id], st = stats(), lv = st.level, base = xpFor(lv), nxt = xpFor(lv + 1);
  return `<div class="sheet-head"><h2>Stark – Lauf geschafft!</h2>${closeBtn()}</div>
  ${runKv(w)}
  <p class="mut">+${w.xp} XP · zählt als Training für dein Wochenziel</p>
  ${prNote(w)}${routeSvg(w.pts)}${w.gaps ? gapNote : ''}
  <div class="stack"><div class="row"><b>Level ${lv} · ${esc(levelTitle(lv))}</b><span class="sp mut small">${fmt(st.xp - base, 0)} / ${fmt(nxt - base, 0)} XP</span></div><div class="bar hot"><i style="width:${((st.xp - base) / (nxt - base)) * 100}%"></i></div></div>
  <div class="row"><button class="btn" data-act="wo-share" data-id="${esc(id)}">${ic('copy')} Als Text teilen</button>${w.src === 'gps' ? `<button class="btn ghost" data-act="run-edit" data-id="${esc(id)}">${ic('edit')} Korrigieren</button>` : ''}<button class="btn blue" data-act="close">Fertig</button></div>`;
}

function runSheet(id) {
  const w = S.docs[id], d = parseYmd(w.d);
  return `<div class="sheet-head"><h2>Laufen</h2>${closeBtn()}</div>
  <p class="mut">${WDL[dow(d)]}, ${dshort(d)} · ${w.src === 'gps' ? 'mit GPS aufgezeichnet' : 'von Hand eingetragen'}${w.ed ? ' · korrigiert' : ''} · +${w.xp} XP</p>
  ${runKv(w)}${prNote(w)}${routeSvg(w.pts)}${w.gaps && !w.ed ? gapNote : ''}
  <div class="row"><button class="btn" data-act="wo-share" data-id="${esc(id)}">${ic('copy')} Als Text teilen</button><button class="btn ghost" data-act="run-edit" data-id="${esc(id)}">${ic('edit')} Korrigieren</button><button class="btn ghost" data-act="wo-del" data-id="${esc(id)}">${ic('trash')} Löschen</button></div>
  ${S.confirmDel === id ? `<div class="note row">Wirklich löschen? <button class="btn hot" data-act="wo-del-yes" data-id="${esc(id)}">Ja, löschen</button></div>` : ''}`;
}

function runMenu() {
  return `<div class="sheet-head"><h2>Lauf</h2>${closeBtn()}</div>
   <button class="btn ghost wide" data-act="run-hand-live">${ic('edit')} Strecke lieber von Hand eintragen</button>
   ${S.confirmDiscard ? `<div class="note stack"><b>Lauf wirklich verwerfen?</b><span class="mut">Strecke und Zeit gehen verloren.</span><div class="row"><button class="btn hot" data-act="run-discard-yes">Ja, verwerfen</button><button class="btn" data-act="close">Zurück</button></div></div>` : `<button class="btn ghost wide" data-act="run-discard">${ic('trash')} Lauf verwerfen</button>`}`;
}
function runShortSheet() {
  const r = S.run; if (!r) return `<div class="sheet-head"><h2>Kein Lauf aktiv</h2>${closeBtn()}</div>`;
  return `<div class="sheet-head"><h2>Noch kaum Strecke</h2>${closeBtn()}</div>
   <p>Bisher sind erst ${fmt(r.m, 0)} m aufgezeichnet${GPS.err === 'denied' ? ' – ohne Standortzugriff kann die App die Strecke nicht messen' : ''}.</p>
   <div class="stack"><button class="btn blue" data-act="close">Weiterlaufen</button><button class="btn ghost" data-act="run-hand-live">${ic('edit')} Strecke von Hand eintragen</button><button class="btn ghost" data-act="run-discard-yes">${ic('trash')} Lauf verwerfen</button></div>`;
}
