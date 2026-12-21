'use strict';
// Gewicht: Verlauf als Diagramm, Trend pro Woche, Einträge nachtragen und löschen.
// Ein Wert pro Tag, gespeichert im Tag (m-YYYY-MM → d[TT].w).

const W_RANGES = [['1m', 'Monat', 30], ['3m', '3 Monate', 91], ['1j', 'Jahr', 365], ['all', 'Alles', 0]];
const W_BACK = 14; // so viele Tage lassen sich nachtragen
const kgTxt = v => `${fmt(v)} kg`;
const signKg = v => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v))}`;
const wDate = ds => { const d = parseYmd(ds); return `${WD[dow(d)]}, ${dshort(d)}`; };

// Trend: lineare Regression über die letzten 5 Wochen (mind. 3 Einträge über mind. 7 Tage), in kg pro Woche
function wTrend(ws, now = new Date()) {
  const from = ymd(addDays(now, -35)), pts = ws.filter(([ds]) => ds >= from).map(([ds, v]) => [parseYmd(ds).getTime() / 864e5, v]);
  if (pts.length < 3 || pts[pts.length - 1][0] - pts[0][0] < 7) return null;
  const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
  let sxy = 0, sxx = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) * (x - mx); }
  return sxx ? (sxy / sxx) * 7 : null;
}
const trendTxt = t => (t == null ? '–' : Math.abs(t) < 0.05 ? '±0' : signKg(t));

// Saubere Achsenschritte: 0,5 · 1 · 2 · 5 · 10 kg
function wTicks(lo, hi) {
  if (hi - lo < 1) { const m = (hi + lo) / 2; lo = m - 0.5; hi = m + 0.5; }
  const step = [0.5, 1, 2, 5, 10, 20].find(s => (hi - lo) / s <= 4) || 20;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, t = [];
  for (let v = a; v <= b + 1e-9; v += step) t.push(Math.round(v * 10) / 10);
  return t;
}

// Diagramm: Linie im SVG (gestreckt, Striche bleiben 2 px), Punkte und Beschriftung als HTML darüber – bleiben rund und scharf
function wChart(ws, c, o = {}) {
  if (!ws.length) return '';
  const now = new Date(), tEnd = Math.max(parseYmd(ws[ws.length - 1][0]).getTime(), parseYmd(ymd(now)).getTime());
  const days = o.days || 0, tStart = days ? parseYmd(ymd(addDays(now, -days))).getTime() : parseYmd(ws[0][0]).getTime();
  const span = Math.max(864e5, tEnd - tStart);
  const vals = ws.map(w => w[1]), dLo = Math.min(...vals), dHi = Math.max(...vals);
  // Ziel nur in die Skala nehmen, wenn es nah genug ist – sonst würde die Linie platt
  const goal = +c.goalW || 0, gIn = goal >= 30 && goal >= dLo - Math.max(2, (dHi - dLo) * 0.8) && goal <= dHi + Math.max(2, (dHi - dLo) * 0.8);
  const ticks = wTicks(Math.min(dLo, gIn ? goal : dLo), Math.max(dHi, gIn ? goal : dHi)), yLo = ticks[0], yHi = ticks[ticks.length - 1];
  const X = ds => ((parseYmd(ds).getTime() - tStart) / span) * 100, Y = v => 100 - ((v - yLo) / (yHi - yLo)) * 100;
  const P = ws.map(([ds, v]) => [+X(ds).toFixed(2), +Y(v).toFixed(2), v, ds]);
  const last = P[P.length - 1], dots = P.length <= (o.small ? 12 : 30) ? P : [last];
  const xl = days ? [tStart, tStart + span / 2, tEnd] : P.length > 1 ? [tStart, tStart + span / 2, tEnd] : [tEnd];
  const xLab = t => { const d = new Date(t); return days >= 365 || (!days && span > 300 * 864e5) ? `${MON[d.getMonth()]} ${String(d.getFullYear()).slice(2)}` : dshort(d); };
  const desc = `Gewicht von ${wDate(ws[0][0])} bis ${wDate(last[3])}: ${kgTxt(ws[0][1])} bis ${kgTxt(last[2])}${goal ? `, Ziel ${kgTxt(goal)}` : ''}. Mit Pfeiltasten durch die Einträge.`;
  return `<div class="wchart${o.small ? ' sm' : ''}">
   <div class="wy" aria-hidden="true">${ticks.map(v => `<span style="top:${Y(v).toFixed(2)}%">${fmt(v)}</span>`).join('')}</div>
   <div class="wplot" tabindex="0" role="img" aria-label="${esc(desc)}" data-w='${esc(JSON.stringify(P.map(p => [p[0], p[1], p[2], p[3]])))}'>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
     ${ticks.map(v => `<line class="g" x1="0" x2="100" y1="${Y(v).toFixed(2)}" y2="${Y(v).toFixed(2)}"/>`).join('')}
     ${gIn ? `<line class="goal" x1="0" x2="100" y1="${Y(goal).toFixed(2)}" y2="${Y(goal).toFixed(2)}"/>` : ''}
     ${P.length > 1 ? `<polyline class="ln" points="${P.map(p => p[0] + ',' + p[1]).join(' ')}"/>` : ''}
     <line class="cx" x1="0" x2="0" y1="0" y2="100" visibility="hidden"/>
    </svg>
    ${gIn ? `<span class="wgoal" style="top:${Y(goal).toFixed(2)}%">Ziel ${kgTxt(goal)}</span>` : ''}
    ${dots.map(p => `<i class="wdot" style="left:${p[0]}%;top:${p[1]}%"></i>`).join('')}
    <span class="wend" style="left:${last[0]}%;top:${last[1]}%">${fmt(last[2])}</span>
    <i class="wdot hv" hidden></i>
    <div class="wtip" hidden><b></b><span></span></div>
   </div>
   <div class="wx" aria-hidden="true">${xl.map((t, i) => `<span class="${i === 0 && xl.length > 1 ? 'a' : i === xl.length - 1 ? 'z' : ''}" style="left:${(((t - tStart) / span) * 100).toFixed(2)}%">${xLab(t)}</span>`).join('')}</div>
  </div>`;
}

// Hover und Tastatur: Fadenkreuz und Tooltip springen zum nächsten Eintrag
function wShow(plot, i) {
  let P;
  try { P = JSON.parse(plot.dataset.w || '[]'); } catch (e) { P = []; }
  const tip = plot.querySelector('.wtip'), dot = plot.querySelector('.wdot.hv'), cx = plot.querySelector('.cx');
  if (!P.length || i == null || i < 0) { tip.hidden = true; dot.hidden = true; cx.setAttribute('visibility', 'hidden'); plot.dataset.i = ''; return; }
  i = Math.max(0, Math.min(P.length - 1, i));
  const [x, y, v, ds] = P[i], pv = i > 0 ? P[i - 1] : null;
  plot.dataset.i = i;
  cx.setAttribute('x1', x); cx.setAttribute('x2', x); cx.setAttribute('visibility', 'visible');
  dot.style.left = x + '%'; dot.style.top = y + '%'; dot.hidden = false;
  tip.querySelector('b').textContent = kgTxt(v);
  tip.querySelector('span').textContent = wDate(ds) + (pv ? ` · ${signKg(Math.round((v - pv[2]) * 10) / 10)} kg` : '');
  tip.style.left = x + '%'; tip.style.top = y + '%';
  tip.className = 'wtip' + (x > 70 ? ' l' : x < 30 ? ' r' : '') + (y < 35 ? ' b' : '');
  tip.hidden = false;
}
function wNearest(plot, clientX) {
  let P;
  try { P = JSON.parse(plot.dataset.w || '[]'); } catch (e) { return -1; }
  const r = plot.getBoundingClientRect(), px = ((clientX - r.left) / Math.max(1, r.width)) * 100;
  let best = -1, bd = Infinity;
  P.forEach((p, i) => { const d = Math.abs(p[0] - px); if (d < bd) { bd = d; best = i; } });
  return best;
}
document.addEventListener('pointermove', e => {
  const plot = e.target.closest && e.target.closest('.wplot');
  document.querySelectorAll('.wplot[data-i]:not([data-i=""])').forEach(p => { if (p !== plot && p !== document.activeElement) wShow(p, null); });
  if (plot) wShow(plot, wNearest(plot, e.clientX));
});
document.addEventListener('pointerleave', e => { if (e.target.classList?.contains('wplot') && e.target !== document.activeElement) wShow(e.target, null); }, true);
document.addEventListener('focusin', e => { if (e.target.classList?.contains('wplot')) { const n = JSON.parse(e.target.dataset.w || '[]').length; wShow(e.target, n - 1); } });
document.addEventListener('focusout', e => { if (e.target.classList?.contains('wplot')) wShow(e.target, null); });
document.addEventListener('keydown', e => {
  const plot = e.target.classList?.contains('wplot') ? e.target : null;
  if (!plot) return;
  const n = JSON.parse(plot.dataset.w || '[]').length, i = plot.dataset.i === '' || plot.dataset.i == null ? n - 1 : +plot.dataset.i;
  const k = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: n - 1 }[e.key];
  if (k == null) return;
  e.preventDefault(); wShow(plot, k);
});

// Formular: Gewicht für heute oder einen der letzten Tage
function wForm(st, o = {}) {
  const tk = new Date(), opts = Array.from({ length: W_BACK }, (_, i) => ymd(addDays(tk, -i)));
  const lbl = (ds, i) => (i === 0 ? 'Heute' : i === 1 ? 'Gestern' : wDate(ds)) + (dayE(ds)?.w ? ` (${fmt(dayE(ds).w)})` : '');
  const today = dayE(opts[0])?.w;
  return `<form class="wform" data-form="weight">
   ${o.dates ? `<select name="d" aria-label="Tag">${opts.map((ds, i) => `<option value="${ds}">${lbl(ds, i)}</option>`).join('')}</select>` : ''}
   <input name="kg" type="text" inputmode="decimal" autocomplete="off" maxlength="6" placeholder="${today ? fmt(today) + ' kg' : st.curW ? 'z. B. ' + fmt(st.curW) : 'kg'}" aria-label="Gewicht in kg">
   <button class="btn blue">${today && !o.dates ? 'Ändern' : 'Eintragen'}</button></form>`;
}
function saveWeight(form) {
  const v = num(form.elements.kg?.value), sel = form.elements.d, ds = sel ? sel.value : ymd(new Date());
  const ok = Array.from({ length: W_BACK }, (_, i) => ymd(addDays(new Date(), -i)));
  if (!ok.includes(ds)) { toast('Bitte einen der letzten 14 Tage wählen.'); return; }
  if (!v || v < 30 || v > 300) { toast('Bitte ein Gewicht zwischen 30 und 300 kg eintragen.'); return; }
  if (!guard()) return;
  const kg = Math.round(v * 10) / 10, prev = stats().weights.filter(([d]) => d < ds).pop();
  editDay(ds, x => { x.w = kg; });
  const msg = prev ? `${kgTxt(kg)} eingetragen – ${signKg(Math.round((kg - prev[1]) * 10) / 10)} kg seit ${dshort(parseYmd(prev[0]))}.` : `${kgTxt(kg)} eingetragen. Ab jetzt siehst du deinen Verlauf.`;
  toast(msg);
}
function delWeight(ds) {
  const old = dayE(ds)?.w;
  if (!old || !guard()) return;
  editDay(ds, x => { delete x.w; });
  toast(`Eintrag vom ${dshort(parseYmd(ds))} gelöscht.`, { label: 'Rückgängig', fn: () => editDay(ds, x => { x.w = old; }) });
}

const wSince = ds => { const n = Math.round((parseYmd(ymd(new Date())) - parseYmd(ds)) / 864e5); return n === 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`; };
function wStats(c, st, ws) {
  const t = wTrend(st.weights), goal = +c.goalW || 0, last = st.weights[st.weights.length - 1];
  const toGoal = goal ? Math.round((st.curW - goal) * 10) / 10 : null;
  return `<div class="kv wkv">
   <div><span class="num">${fmt(st.curW)}</span>kg · ${wSince(last[0])}</div>
   <div><span class="num">${signKg(Math.round(-st.lost * 10) / 10)}</span>kg seit Start (${fmt(st.startW)})</div>
   <div><span class="num">${trendTxt(t)}</span>kg pro Woche${t == null ? ' (ab 3 Einträgen)' : ''}</div>
   ${goal ? `<div><span class="num">${toGoal > 0 ? fmt(toGoal) : '✓'}</span>${toGoal > 0 ? `kg bis Ziel (${fmt(goal)})` : `Ziel erreicht (${fmt(goal)})`}</div>` : ''}
  </div>`;
}

// Karte unter "Ich"
function weightCard(c, st) {
  const ws = st.weights, inRange = ws.filter(([ds]) => ds >= ymd(addDays(new Date(), -91)));
  const show = inRange.length >= 2 ? inRange : ws.slice(-12);
  return `<div class="card"><div class="row"><h3>Gewicht</h3><span class="sp"></span>${ws.length ? `<button class="btn ghost" data-act="w-open">${ic('trend')} Verlauf</button>` : ''}</div>
  ${wForm(st)}
  ${ws.length ? `${wStats(c, st, ws)}${show.length > 1 ? wChart(show, c, { small: true, days: inRange.length >= 2 ? 91 : 0 }) : ''}` : '<p class="mut">Einmal pro Woche wiegen reicht – morgens, nach dem Aufstehen, gleiche Waage. Schwankungen von 1–2 kg sind normal, der Trend zählt.</p>'}</div>`;
}

// Heute: höchstens einmal pro Woche ans Wiegen erinnern
function weighCard() {
  const c = cfg(), st = stats();
  if (!S.ready || !c.onboarded) return '';
  const last = st.weights[st.weights.length - 1];
  if (last && last[0] > ymd(addDays(new Date(), -7))) return '';
  return `<div class="card"><div class="row"><h3>Wiegetag?</h3><span class="sp"></span>${last ? `<button class="btn ghost" data-act="w-open">${ic('trend')} Verlauf</button>` : ''}</div>
   ${wForm(st)}
   <p class="mut small">${last ? `Zuletzt ${kgTxt(last[1])} ${wSince(last[0])}. ` : ''}Einmal pro Woche reicht – morgens, nach dem Aufstehen. Der Trend zählt, nicht der einzelne Tag.</p></div>`;
}

// Großer Verlauf mit Zeitraum, Trend, Ziel und allen Einträgen
function weightSheet() {
  const c = cfg(), st = stats(), ws = st.weights, rk = W_RANGES.some(r => r[0] === S.wRange) ? S.wRange : '3m', rg = W_RANGES.find(r => r[0] === rk);
  const from = rg[2] ? ymd(addDays(new Date(), -rg[2])) : '', sel = ws.filter(([ds]) => ds >= from);
  const list = ws.slice().reverse().slice(0, 120);
  return `<div class="sheet-head"><h2>Gewichtsverlauf</h2>${closeBtn()}</div>
   ${ws.length ? wStats(c, st, ws) : ''}
   ${ws.length ? `<div class="chips" role="group" aria-label="Zeitraum">${W_RANGES.map(([k, l]) => `<button class="chip" data-act="w-range" data-v="${k}" aria-pressed="${k === rk}">${l}</button>`).join('')}</div>
   ${sel.length ? wChart(sel, c, { days: rg[2] }) : `<p class="note">In diesem Zeitraum gibt es keinen Eintrag. Wähl einen längeren Zeitraum.</p>`}` : ''}
   <div class="stack"><h3>Eintragen</h3>${wForm(st, { dates: true })}<p class="mut small">Für einen Tag mit Eintrag überschreibt der neue Wert den alten.</p></div>
   <div class="row wgoals">
    <label class="f">Startgewicht<input id="w-startW" type="text" inputmode="decimal" data-set="startW" value="${c.startW ? fmtIn(c.startW) : ''}" placeholder="${ws.length ? fmt(ws[0][1]) + ' (erster Eintrag)' : 'kg'}"></label>
    <label class="f">Zielgewicht<input id="w-goalW" type="text" inputmode="decimal" data-set="goalW" value="${c.goalW ? fmtIn(c.goalW) : ''}" placeholder="kg"></label>
   </div>
   ${ws.length ? `<div class="stack"><h3>Einträge (${ws.length})</h3><div class="wlist">${list.map(([ds, v], i) => {
     const pv = list[i + 1]; const d = pv ? Math.round((v - pv[1]) * 10) / 10 : null;
     return `<div class="wrow"><span>${wDate(ds)}${ds.slice(0, 4) !== String(new Date().getFullYear()) ? ' ' + ds.slice(0, 4) : ''}</span><b class="num">${fmt(v)} kg</b><span class="mut small">${d == null ? '' : signKg(d)}</span><button class="ib" data-act="w-del" data-d="${ds}" aria-label="Eintrag vom ${dshort(parseYmd(ds))} löschen">${ic('trash')}</button></div>`;
   }).join('')}</div>${ws.length > list.length ? `<p class="mut small">Die ältesten ${ws.length - list.length} Einträge sind im Diagramm unter „Alles“.</p>` : ''}</div>` : '<p class="mut">Noch keine Einträge. Einmal pro Woche wiegen reicht – morgens, nach dem Aufstehen, gleiche Waage.</p>'}`;
}
