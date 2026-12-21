'use strict';
// Training: Plan, Logger, Pausentimer, Rekorde, Verlauf, Plan-Editor

function saveActive() {
  if (!S.active) return;
  S.active.u = Date.now();
  const d = clone(S.active);
  S.docs.active = d;
  queue('active', d, 800);
}

function mkEx(e, n, rr, rest) {
  const ex = exm(e), h = stats().hist[e], last = h ? h[h.length - 1].sets : null, [, hi] = range(rr);
  let k = '', sugT = '';
  if (last && last.length) {
    k = Math.max(...last.map(s => +s.k || 0)) || '';
    if (hi && last.every(s => (+s.r || 0) >= hi)) {
      if (ex.t === 'w' && k) { k = Math.round((k + (ex.inc || 2.5)) * 100) / 100; sugT = `Ziel geschafft – heute ${fmt(k)} kg`; }
      else if (ex.t === 'b') sugT = 'Ziel geschafft – 1–2 Wdh. mehr oder Zusatzgewicht';
      else if (ex.t === 't') sugT = 'Ziel geschafft – 5–10 Sek. länger halten';
    }
  }
  return { e, rr, rest: rest || cfg().rest, sugT, sets: Array.from({ length: Math.max(1, n) }, () => ({ k: ex.t === 'm' ? '' : k, r: '', ok: false })) };
}

function startWorkout(di, pid) {
  if (!guard()) return;
  if (S.active) { toast('Es läuft schon ein Training.'); go('training'); return; }
  if (S.run) { toast('Du bist gerade beim Laufen – beende den Lauf zuerst.'); go('laufen'); return; }
  const p = (pid && progs().find(x => x.id === pid)) || curProg(), day = di == null ? null : p.days[di];
  S.active = { t0: Date.now(), name: day ? day.n : 'Freies Training', prog: day ? p.id : null, day: day ? di : null, ex: day ? day.ex.map(([e, n, rr, rest]) => mkEx(e, n, rr, rest)) : [] };
  saveActive(); ensureAudio(); closeSheet(); go('training'); render(); scrollTo(0, 0);
  if (!day) openSheet(() => exPicker('add'));
}

function setOk(i, j) {
  const x = S.active?.ex[i], s = x?.sets[j]; if (!s) return;
  const ex = exm(x.e), row = $(`#set-${i}-${j}`);
  ensureAudio();
  if (!s.ok) {
    const inK = row?.querySelector('[data-f=k]'), inR = row?.querySelector('[data-f=r]');
    if (inK && s.k === '' && num(inK.placeholder) !== '') { s.k = num(inK.placeholder); inK.value = fmtIn(s.k); }
    if (inR && s.r === '' && num(inR.placeholder) !== '') { s.r = num(inR.placeholder); inR.value = fmtIn(s.r); }
    if (s.r === '' || s.r == null) { toast('Trag erst ein, wie viele du geschafft hast.'); inR?.focus(); return; }
    s.ok = true;
    const best = stats().best[x.e]?.sc || 0, sc = score(ex, s);
    const sess = Math.max(0, ...S.active.ex.filter(y => y.e === x.e).flatMap(y => y.sets).filter(z => z !== s && z.ok).map(z => score(ex, z)));
    s.pr = best > 0 && sc > Math.max(best, sess);
    if (s.pr) { toast(`Neuer Rekord: ${ex.n} ${setTxt(ex, s)}!`); confetti(); }
    startRest(x.rest);
  } else { s.ok = false; s.pr = false; }
  if (row) {
    row.classList.toggle('ok', s.ok); row.classList.toggle('pr', !!s.pr);
    const b = row.querySelector('.tick'); b.classList.toggle('on', s.ok); b.setAttribute('aria-pressed', String(s.ok));
  }
  const cnt = $('#woCount'); if (cnt) cnt.textContent = woCountTxt();
  saveActive();
}
const woCountTxt = () => { const all = S.active.ex.flatMap(x => x.sets); return `${all.filter(s => s.ok).length} von ${all.length} Sätzen`; };

function finishWorkout() {
  const a = S.active; if (!a || !guard()) return;
  const ex = a.ex.map(x => ({ e: x.e, rr: x.rr, sets: x.sets.filter(s => s.ok).map(s => ({ k: s.k === '' ? 0 : +s.k || 0, r: +s.r || 0 })) })).filter(x => x.sets.length);
  if (!ex.length) { openSheet(() => `<div class="sheet-head"><h2>Noch kein Satz abgehakt</h2>${closeBtn()}</div><p>Hake erledigte Sätze mit dem Haken ab, dann zählt das Training.</p><div class="row"><button class="btn blue" data-act="close">Weiter trainieren</button><button class="btn ghost" data-act="wo-discard-yes">Training verwerfen</button></div>`); return; }
  const st = stats(), prs = [];
  for (const x of ex) { const e = exm(x.e), best = st.best[x.e]?.sc || 0, top = Math.max(...x.sets.map(s => score(e, s))); if (best > 0 && top > best) prs.push(e.n); }
  const n = ex.reduce((s, x) => s + x.sets.length, 0);
  const vol = Math.round(ex.reduce((s, x) => s + x.sets.reduce((t, z) => t + vol1(exm(x.e), z), 0), 0));
  const id = 'wo-' + a.t0.toString(36);
  S.active = null; S.rest = null; hideRest();
  del('active');
  put(id, { id, d: ymd(new Date(a.t0)), t0: a.t0, t1: Date.now(), name: a.name, prog: a.prog, day: a.day, ex, n, vol, xp: 100 + 3 * n + 50 * prs.length, prs });
  confetti();
  openSheet(() => summarySheet(id));
}

function summarySheet(id) {
  const w = S.docs[id]; if (!w) return '';
  if (isRun(w)) return runSummary(id);
  const st = stats(), lv = st.level, base = xpFor(lv), nxt = xpFor(lv + 1);
  return `<div class="sheet-head"><h2>Stark – Training geschafft!</h2>${closeBtn()}</div>
  <div class="kv"><div><span class="num">${Math.max(1, Math.round((w.t1 - w.t0) / 6e4))}</span>Minuten</div><div><span class="num">${w.n}</span>Sätze</div><div><span class="num">${fmt(w.vol, 0)}</span>kg bewegt</div><div><span class="num">+${w.xp}</span>XP</div></div>
  ${w.prs?.length ? `<p class="note">${ic('star', 'sm')} Neue Rekorde: ${w.prs.map(esc).join(', ')}</p>` : ''}
  <div class="stack"><div class="row"><b>Level ${lv} · ${esc(levelTitle(lv))}</b><span class="sp mut small">${fmt(st.xp - base, 0)} / ${fmt(nxt - base, 0)} XP</span></div><div class="bar hot"><i style="width:${((st.xp - base) / (nxt - base)) * 100}%"></i></div></div>

  <div class="row"><button class="btn" data-act="wo-share" data-id="${id}">${ic('copy')} Als Text teilen</button><button class="btn blue" data-act="close">Fertig</button></div>`;
}
function shareText(w) {
  if (!w) return '';
  if (isRun(w)) return `Gelaufen: ${fmt(w.km, 2)} km in ${hms((+w.sec || 0) * 1000)} (${paceTxt(+w.sec || 0, +w.km || 0)}).${w.prs?.length ? ' Neuer Rekord: ' + w.prs.join(', ') + '.' : ''} Level ${stats().level}. Wer läuft mit?`;
  const min = Math.max(1, Math.round((w.t1 - w.t0) / 6e4));
  return `Training erledigt: ${w.name} – ${w.n} Sätze, ${fmt(w.vol, 0)} kg bewegt in ${min} ${min === 1 ? 'Minute' : 'Minuten'}.${w.prs?.length ? ' Neue Rekorde: ' + w.prs.join(', ') + '.' : ''} Level ${stats().level}. Wer ist als Nächstes dran?`;
}

// Pausentimer mit Ton
let ac = null, restInt = null;
function ensureAudio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { ac = null; } }
function beep() {
  if (!ac) return;
  try {
    [0, 0.25, 0.5].forEach(t => {
      const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + t;
      o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.3, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
      o.start(at); o.stop(at + 0.2);
    });
  } catch (e) { /* kein Ton */ }
}
function startRest(sec) {
  S.rest = { end: Date.now() + sec * 1000, dur: sec };
  let el = $('#restbar');
  if (!el) { el = document.createElement('div'); el.id = 'restbar'; el.className = 'restbar'; el.setAttribute('role', 'timer'); document.body.append(el); }
  el.innerHTML = `${ic('timer')}<span class="num" id="restT"></span><div class="bar"><i id="restB"></i></div><button class="ib" data-act="rest-add" data-n="-15" aria-label="15 Sekunden weniger">−15</button><button class="ib" data-act="rest-add" data-n="15" aria-label="15 Sekunden mehr">+15</button><button class="ib" data-act="rest-stop" aria-label="Pause beenden">${ic('x')}</button>`;
  clearInterval(restInt); restInt = setInterval(tickRest, 250); tickRest();
}
function tickRest() {
  if (!S.rest) { hideRest(); return; }
  const left = Math.max(0, Math.ceil((S.rest.end - Date.now()) / 1000));
  const t = $('#restT'), b = $('#restB');
  if (t) t.textContent = mmss(left);
  if (b) b.style.width = Math.min(100, (100 * left) / S.rest.dur) + '%';
  if (left <= 0) { beep(); try { navigator.vibrate?.([200, 100, 200]); } catch (e) { /* egal */ } S.rest = null; hideRest(); toast('Pause vorbei – nächster Satz!'); }
}
function hideRest() { clearInterval(restInt); restInt = null; $('#restbar')?.remove(); }

// Ansichten
V.training = () => (S.run ? runView() : S.active ? workoutView() : trainingHome());

function trainingHome() {
  const c = cfg(), st = stats(), p = curProg(), di = nextDayIdx(p), day = p.days[di] || p.days[0], ws = st.weeks[weekKey(new Date())] || {};
  const exRows = day.ex.map(([e, n, rr]) => { const ex = exm(e); return `<li><span>${esc(ex.n)}</span><span class="mut">${n} × ${esc(rrTxt(rr, ex))}</span></li>`; }).join('');
  const others = p.days.map((x, i) => (i === di ? '' : `<button class="btn ghost" data-act="wo-start" data-d="${i}">${esc(x.n)}</button>`)).join('');
  return `<section class="band"><div class="wrap stack" style="gap:18px">${trainNav('training')}
    <div class="row"><h1>Krafttraining</h1><span class="sp"></span><button class="btn ghost" data-act="prog-pick">${ic('list')} ${esc(p.n)}</button></div>
    <div class="grid" style="align-items:start">
      <div class="stack"><span class="mut">Als Nächstes</span><h2 style="font-size:clamp(32px,5vw,48px)">${esc(day.n)}</h2>
        <ul class="exlist">${exRows}</ul>
        <div class="row"><button class="btn hot big" data-act="wo-start" data-d="${di}">${ic('play')} Training starten</button><button class="btn ghost" data-act="wo-start" data-d="">Freies Training</button></div></div>
      <div class="stack" style="gap:14px">
        <div class="hero-stats">
          <div class="hs"><span class="num">${ws.wo || 0}/${c.goal}</span>diese Woche</div>
          <div class="hs"><span class="num">${st.streak}</span>Wochen-Serie</div>
          <div class="hs"><span class="num">${fmt((ws.vol || 0) / 1000, 1)} t</span>bewegt diese Woche</div>
          <div class="hs"><span class="num">${st.prs}</span>Rekorde insgesamt</div>
        </div>
        <p class="mut">Trainingstage: ${c.days.length ? c.days.sort((a, b) => a - b).map(d => WD[d]).join(' · ') : 'keine festgelegt'} – ändern unter „Ich“.</p>
        ${others ? `<div class="stack"><span class="mut">Andere Einheit starten</span><div class="row">${others}</div></div>` : ''}
      </div>
    </div></div></section>
  <section class="sec"><div class="wrap grid" style="align-items:start">
    <div class="card"><h3>Verlauf</h3>${historyHtml()}</div>
    <div class="card"><div class="row"><h3>Rekorde</h3><span class="sp"></span><button class="btn ghost" data-act="ex-lib">${ic('search')} Alle Übungen</button></div>${recordsHtml()}</div>
  </div></section>`;
}

function historyHtml() {
  const wos = stats().wos.slice(-12).reverse();
  if (!wos.length) return '<div class="empty"><b>Noch kein Training geloggt.</b><p class="mut">Starte oben dein erstes. Jeder Satz zählt – auch der leichte.</p></div>';
  return `<div>${wos.map(histRow).join('')}</div>`;
}
function histRow(w) {
  const d = parseYmd(w.d), pr = w.prs?.length || 0, run = isRun(w);
  const sub = run ? runLine(w) : `${w.n} Sätze · ${fmt(w.vol, 0)} kg · ${Math.max(1, Math.round((w.t1 - w.t0) / 6e4))} Min.`;
  return `<button class="hist" data-act="wo-view" data-id="${esc(w.id)}"><span class="dt"><b>${d.getDate()}</b><span class="mut small">${MON[d.getMonth()]}</span></span><span style="flex:1"><b>${esc(run ? 'Laufen' : w.name)}</b><br><span class="mut small">${sub}${pr ? ` · ${pr} Rekord${pr > 1 ? 'e' : ''}` : ''}</span></span>${pr ? ic('star') : run ? ic('run') : ''}</button>`;
}
function recordsHtml() {
  const st = stats(), ids = Object.keys(st.best).sort((a, b) => st.hist[b].at(-1).t0 - st.hist[a].at(-1).t0).slice(0, 10);
  if (!ids.length) return '<p class="mut">Nach deinem ersten Training stehen hier deine Bestleistungen.</p>';
  return `<div class="pick">${ids.map(e => { const ex = exm(e), b = st.best[e]; return `<button data-act="ex-info" data-e="${esc(e)}"><span>${esc(ex.n)}<br><small>${dshort(parseYmd(b.d))}</small></span><b>${esc(setTxt(ex, b.s))}</b></button>`; }).join('')}</div>`;
}

function workoutView() {
  const a = S.active;
  return `<section class="band wo-head" style="padding-block:12px"><div class="wrap">
     <div style="flex:1"><h2>${esc(a.name)}</h2><span class="mut small" id="woCount">${woCountTxt()}</span></div>
     <span class="num" id="woTime" aria-label="Trainingsdauer">${hms(Date.now() - a.t0)}</span>
     <button class="btn hot" data-act="wo-finish">${ic('check')} Fertig</button>
     <button class="ib" data-act="wo-menu" aria-label="Weitere Optionen">${ic('dots')}</button>
   </div></section>
   <section class="sec"><div class="wrap" style="display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr));align-items:start">
     ${a.ex.map(exCard).join('')}
     <button class="btn ghost big wide" data-act="ex-add">${ic('plus')} Übung hinzufügen</button>
   </div></section>`;
}

function exCard(x, i) {
  const ex = exm(x.e), h = stats().hist[x.e], last = h ? h[h.length - 1].sets : null, [lo] = range(x.rr), isM = ex.t === 'm';
  const kh = ex.t === 'w' ? 'kg' : '+kg', rh = ex.t === 't' ? 'Sek.' : isM ? 'Min.' : 'Wdh.';
  const rows = x.sets.map((s, j) => {
    const ls = last ? last[Math.min(j, last.length - 1)] : null;
    const pk = ls && +ls.k ? fmtIn(ls.k) : kh, pr = ls ? ls.r : lo ?? '';
    return `<div class="set ${s.ok ? 'ok' : ''} ${s.pr ? 'pr' : ''} ${isM ? 'single' : ''}" id="set-${i}-${j}"><span class="n">${j + 1}</span>${isM ? '' : `<input id="k-${i}-${j}" inputmode="decimal" autocomplete="off" data-f="k" data-i="${i}" data-j="${j}" value="${fmtIn(s.k)}" placeholder="${esc(pk)}" aria-label="${kh} Satz ${j + 1}">`}<input id="r-${i}-${j}" inputmode="numeric" autocomplete="off" data-f="r" data-i="${i}" data-j="${j}" value="${fmtIn(s.r)}" placeholder="${esc(pr)}" aria-label="${rh} Satz ${j + 1}"><button class="tick ${s.ok ? 'on' : ''}" data-act="set-ok" data-i="${i}" data-j="${j}" aria-pressed="${!!s.ok}" aria-label="Satz ${j + 1} erledigt">${ic('check')}</button></div>`;
  }).join('');
  return `<article class="ex"><header><h3>${esc(ex.n)}<br><small class="mut">${esc(ex.m)} · Ziel ${x.sets.length} × ${esc(rrTxt(x.rr, ex))}</small></h3><button class="ib" data-act="ex-info" data-e="${esc(x.e)}" aria-label="Verlauf ansehen">${ic('chart')}</button><button class="ib" data-act="ex-menu" data-i="${i}" aria-label="Optionen">${ic('dots')}</button></header>
  <p class="last">${last ? 'Letztes Mal: ' + esc(setsTxt(ex, last)) : 'Erstes Mal – taste dich an dein Arbeitsgewicht heran.'}</p>
  ${x.sugT ? `<span class="sug">${ic('up', 'sm')} ${esc(x.sugT)}</span>` : ''}
  <div class="sets"><div class="set h ${isM ? 'single' : ''}"><span>Satz</span>${isM ? '' : `<span>${kh}</span>`}<span>${rh}</span><span></span></div>${rows}</div>
  <div class="row"><button class="btn" data-act="set-add" data-i="${i}">${ic('plus')} Satz</button><button class="btn ghost" data-act="set-del" data-i="${i}">${ic('minus')} Satz</button><span class="sp mut small">Pause ${x.rest} s</span></div></article>`;
}

function woMenu() {
  return `<div class="sheet-head"><h2>Training</h2>${closeBtn()}</div>
   <button class="btn ghost wide" data-act="ex-add">${ic('plus')} Übung hinzufügen</button>
   ${S.confirmDiscard ? `<div class="note stack"><b>Training wirklich verwerfen?</b><span class="mut">Alle Sätze dieser Einheit gehen verloren.</span><div class="row"><button class="btn hot" data-act="wo-discard-yes">Ja, verwerfen</button><button class="btn" data-act="close">Zurück</button></div></div>` : `<button class="btn ghost wide" data-act="wo-discard">${ic('trash')} Training verwerfen</button>`}`;
}
function exMenu(i) {
  const x = S.active?.ex[i]; if (!x) return '';
  return `<div class="sheet-head"><h2>${esc(exm(x.e).n)}</h2>${closeBtn()}</div>
   <label class="f">Pause zwischen den Sätzen<select id="exRest" data-i="${i}">${[45, 60, 90, 120, 150, 180, 240].map(s => `<option value="${s}" ${s === x.rest ? 'selected' : ''}>${s} Sekunden</option>`).join('')}</select></label>
   <div class="stack"><button class="btn ghost" data-act="ex-swap" data-i="${i}">${ic('swap')} Übung tauschen</button><button class="btn ghost" data-act="ex-move" data-i="${i}" data-n="-1">${ic('up')} Nach oben</button><button class="btn ghost" data-act="ex-move" data-i="${i}" data-n="1">${ic('down')} Nach unten</button><button class="btn ghost" data-act="ex-del" data-i="${i}">${ic('trash')} Übung entfernen</button></div>`;
}

function exPicker(mode, i) {
  S.pick = { mode, i };
  const t = { info: 'Übungen', swap: 'Übung tauschen', add: 'Übung hinzufügen', pe: 'Übung zum Plan' }[mode];
  return `<div class="sheet-head"><h2>${t}</h2>${closeBtn(mode === 'pe' ? 'pe-back' : 'close')}</div>
   <input type="search" id="exQ" placeholder="Suchen, z. B. Rudern" value="${esc(S.exQ)}" aria-label="Übungen suchen">
   <div class="chips">${['', ...MUSCLES].map(m => `<button class="chip" data-act="exm" data-m="${m}" aria-pressed="${S.exM === m}">${m || 'Alle'}</button>`).join('')}</div>
   <div class="pick" id="exList">${exList()}</div>
   <details><summary class="btn ghost">Eigene Übung anlegen</summary><form data-form="custom-ex" class="stack" style="margin-top:10px"><input id="cxName" placeholder="Name der Übung" maxlength="40" required aria-label="Name der Übung"><div class="row nw"><select id="cxM" aria-label="Muskelgruppe">${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select><select id="cxT" aria-label="Art"><option value="w">Gewicht × Wdh.</option><option value="b">Körpergewicht</option><option value="t">Halten (Sek.)</option><option value="m">Cardio (Min.)</option></select></div><button class="btn blue">Anlegen</button></form></details>`;
}
function exList() {
  const q = S.exQ.trim().toLowerCase(), st = stats();
  const l = allEx().filter(e => (!S.exM || e.m === S.exM) && (!q || e.n.toLowerCase().includes(q) || String(e.eq).toLowerCase().includes(q)));
  return l.map(e => `<button data-act="ex-pick" data-e="${esc(e.id)}"><span>${esc(e.n)}<br><small>${esc(e.m)} · ${esc(e.eq)}</small></span><small>${st.best[e.id] ? esc(setTxt(e, st.best[e.id].s)) : ''}</small></button>`).join('') || '<p class="mut">Nichts gefunden.</p>';
}

function spark(pts, goal) {
  const all = goal != null ? [...pts, goal] : pts, lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1;
  const y = v => (92 - ((v - lo) / span) * 84).toFixed(1);
  const xy = pts.map((v, i) => `${((i / Math.max(1, pts.length - 1)) * 300).toFixed(1)},${y(v)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">${goal != null ? `<line x1="0" x2="300" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--hot)" stroke-width="2" stroke-dasharray="6 6" vector-effect="non-scaling-stroke"/>` : ''}<polyline points="${xy}" fill="none" stroke="var(--band)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}

function exInfo(e) {
  const ex = exm(e), st = stats(), h = (st.hist[e] || []).slice(-12), b = st.best[e];
  const pts = h.map(x => Math.max(...x.sets.map(s => score(ex, s))));
  return `<div class="sheet-head"><h2>${esc(ex.n)}</h2>${closeBtn()}</div><p class="mut">${esc(ex.m)} · ${esc(ex.eq)}</p>
  ${b ? `<div class="kv"><div><span class="num">${esc(setTxt(ex, b.s))}</span>Bestleistung · ${dshort(parseYmd(b.d))}</div>${ex.t === 'w' ? `<div><span class="num">${fmt(b.sc, 1)} kg</span>geschätztes Maximum (1 Wdh.)</div>` : ''}</div>` : '<p class="note">Noch keine Daten. Nach dem ersten Training siehst du hier deinen Verlauf.</p>'}
  ${pts.length > 1 ? spark(pts) : ''}
  <div>${h.slice().reverse().map(x => `<div class="row nw" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:10px 0"><span>${dshort(parseYmd(x.d))}</span><span class="mut">${esc(setsTxt(ex, x.sets))}</span></div>`).join('')}</div>`;
}

function woSheet(id) {
  const w = S.docs[id]; if (!w) return `<div class="sheet-head"><h2>Nicht gefunden</h2>${closeBtn()}</div>`;
  if (isRun(w)) return runSheet(id);
  const d = parseYmd(w.d);
  return `<div class="sheet-head"><h2>${esc(w.name)}</h2>${closeBtn()}</div><p class="mut">${WDL[dow(d)]}, ${dshort(d)} · ${Math.max(1, Math.round((w.t1 - w.t0) / 6e4))} Min. · ${w.n} Sätze · ${fmt(w.vol, 0)} kg · +${w.xp} XP</p>
  ${w.prs?.length ? `<p class="note">${ic('star', 'sm')} Rekorde: ${w.prs.map(esc).join(', ')}</p>` : ''}
  <div class="stack">${w.ex.map(x => { const ex = exm(x.e); return `<div><b>${esc(ex.n)}</b><br><span class="mut">${esc(setsTxt(ex, x.sets))}</span></div>`; }).join('')}</div>
  <div class="row"><button class="btn" data-act="wo-share" data-id="${esc(id)}">${ic('copy')} Als Text kopieren</button><button class="btn ghost" data-act="wo-del" data-id="${esc(id)}">${ic('trash')} Löschen</button></div>
  ${S.confirmDel === id ? `<div class="note row">Wirklich löschen? <button class="btn hot" data-act="wo-del-yes" data-id="${esc(id)}">Ja, löschen</button></div>` : ''}`;
}

function progSheet() {
  const cur = cfg().prog;
  return `<div class="sheet-head"><h2>Trainingsplan wählen</h2>${closeBtn()}</div>
  <div class="stack">${progs().map(p => `<div class="card" ${p.id === cur ? 'style="background:var(--card2)"' : ''}><div class="row"><h3>${esc(p.n)}</h3>${p.id === cur ? '<span class="tag">aktiv</span>' : ''}</div>${p.d ? `<p class="mut">${esc(p.d)}</p>` : ''}<p class="small">${p.days.map(d => esc(d.n)).join(' · ')}</p><div class="row">${p.id === cur ? '' : `<button class="btn blue" data-act="prog-set" data-id="${esc(p.id)}">Diesen Plan nutzen</button>`}<button class="btn ghost" data-act="prog-edit" data-id="${esc(p.id)}">${ic('edit')} ${p.custom ? 'Bearbeiten' : 'Anpassen'}</button></div></div>`).join('')}</div>
  <button class="btn ghost" data-act="prog-new">${ic('plus')} Eigenen Plan bauen</button>`;
}

function peSheet() {
  const p = S.pe; if (!p) return '';
  return `<div class="sheet-head"><h2>Plan bearbeiten</h2>${closeBtn()}</div>
  <label class="f">Name<input id="peName" data-pe="name" value="${esc(p.n)}" maxlength="40"></label>
  ${p.days.map((d, di) => `<div class="card">
     <div class="row nw"><input id="peDay-${di}" data-pe="day" data-d="${di}" value="${esc(d.n)}" aria-label="Name des Trainingstags" maxlength="30"><button class="ib" data-act="pe-day-del" data-d="${di}" aria-label="Trainingstag löschen">${ic('trash')}</button></div>
     ${d.ex.map(([e, n, rr], xi) => `<div class="row nw"><span style="flex:1">${esc(exm(e).n)}</span><input id="peS-${di}-${xi}" data-pe="sets" data-d="${di}" data-x="${xi}" value="${n}" inputmode="numeric" style="width:54px;text-align:center" aria-label="Sätze"><span>×</span><input id="peR-${di}-${xi}" data-pe="rr" data-d="${di}" data-x="${xi}" value="${esc(rr)}" style="width:74px;text-align:center" aria-label="Wiederholungen"><button class="ib" data-act="pe-ex-up" data-d="${di}" data-x="${xi}" aria-label="Nach oben">${ic('up')}</button><button class="ib" data-act="pe-ex-del" data-d="${di}" data-x="${xi}" aria-label="Entfernen">${ic('x')}</button></div>`).join('')}
     <button class="btn ghost" data-act="pe-ex-add" data-d="${di}">${ic('plus')} Übung</button></div>`).join('')}
  <button class="btn ghost" data-act="pe-day-add">${ic('plus')} Trainingstag</button>
  <p class="mut small">Wiederholungen als Bereich (8-12), feste Zahl (5), Sekunden bei Halteübungen oder „max“.</p>
  <div class="row"><button class="btn hot big" data-act="pe-save">Speichern und nutzen</button>${p.custom && S.docs['p-' + p.id] ? `<button class="btn ghost" data-act="pe-del">${ic('trash')} Plan löschen</button>` : ''}</div>`;
}
