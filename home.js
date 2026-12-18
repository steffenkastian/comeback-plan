'use strict';
// Heute, Heißhunger-Hilfe, Crew, Ich

function wheelSvg(p1, p2) {
  const R1 = 128, R2 = 100, L1 = 2 * Math.PI * R1, L2 = 2 * Math.PI * R2;
  return `<svg viewBox="0 0 300 316" role="img" aria-label="Wochenfortschritt: Training ${Math.round(p1 * 100)} Prozent, Süß-Budget ${Math.round(p2 * 100)} Prozent verbraucht">
   <defs><linearGradient id="steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset="1" stop-color="#7f8bbd" stop-opacity=".9"/></linearGradient></defs>
   <ellipse cx="150" cy="304" rx="90" ry="6" fill="rgba(0,0,20,.35)"/>
   <circle cx="150" cy="150" r="${R1}" fill="none" stroke="url(#steel)" stroke-width="12"/>
   <circle cx="150" cy="150" r="${R1}" fill="none" stroke="rgba(10,14,40,.4)" stroke-width="12" stroke-dasharray="10 ${(L1 / 8 - 10).toFixed(1)}"/>
   <circle cx="150" cy="150" r="${R1}" fill="none" stroke="#ff6a4d" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(L1 * p1).toFixed(1)} ${L1.toFixed(1)}" transform="rotate(-90 150 150)" ${p1 ? '' : 'opacity="0"'}/>
   <path d="M27.8 104.5A132 132 0 0 1 104.5 27.8" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-linecap="round"/>
   <circle cx="150" cy="150" r="${R2}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="4"/>
   <circle cx="150" cy="150" r="${R2}" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(L2 * p2).toFixed(1)} ${L2.toFixed(1)}" transform="rotate(-90 150 150)" ${p2 ? '' : 'opacity="0"'}/>
  </svg>`;
}

V.heute = () => {
  const c = cfg(), st = stats(), now = new Date(), wk = weekKey(now), ws = st.weeks[wk] || {};
  const budget = budgetFor(wk), used = ws.sw || 0, h = now.getHours();
  const greet = h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
  return `<section class="band"><div class="wrap hero">
    <div class="wheel-box">${wheelSvg(Math.min(1, (ws.wo || 0) / c.goal), budget ? Math.min(1, used / budget) : used ? 1 : 0)}
      <div class="wheel-mid"><span class="num">${ws.wo || 0}/${c.goal}</span><span class="lab hot">Trainings diese Woche</span><span class="lab">Süßes: ${used} von ${budget}</span></div></div>
    <div class="stack" style="gap:18px">
      <div class="greet"><h1>${greet}!</h1><p class="mut">${WDL[dow(now)]}, ${now.getDate()}. ${MONL[now.getMonth()]} · KW ${isoWeek(now)}</p></div>
      <div class="hero-stats">
        <div class="hs"><span class="num">${st.streak}</span>${st.streak === 1 ? 'Woche' : 'Wochen'} in Folge</div>
        <div class="hs"><span class="num">${ws.sf || 0}</span>süßfreie Tage diese Woche</div>
        <div class="hs"><span class="num">${st.craveWon}</span>× Heißhunger überstanden</div>
        <div class="hs"><span class="num">${st.wo}</span>Trainings insgesamt</div>
      </div>
      ${trainCta()}
    </div></div></section>
  <section class="sec"><div class="wrap grid" style="align-items:start">
    ${c.onboarded ? '' : onboardCard()}
    ${checkinCard()}
    ${craveTimeCard()}
    ${sweetsCard(budget, used)}
    ${todayMealsCard()}
    ${weekCard()}
    ${c.why ? `<div class="card"><h3>Mein Warum</h3><p class="why">${esc(c.why)}</p></div>` : ''}
    ${crewTeaser()}
    ${crewNudge()}
  </div></section>`;
};

function trainCta() {
  if (S.active) return `<div class="row"><button class="btn hot big" data-act="go" data-v="training">${ic('play')} Training läuft – weiter</button></div>`;
  const c = cfg(), p = curProg(), di = nextDayIdx(p), day = p.days[di] || p.days[0], now = new Date();
  const planned = c.days.includes(dow(now)), done = stats().woDays[ymd(now)];
  const txt = done ? 'Heute schon trainiert. Stark!' : planned ? `Heute ist Trainingstag: <b>${esc(day.n)}</b>` : `Nächstes Training: <b>${esc(day.n)}</b>`;
  const hp = p.id === 'home' ? null : progs().find(x => x.id === 'home');
  const home = hp && !done ? `<p class="small mut">Kein Studio heute? <button class="linkbtn" data-act="wo-start" data-p="home" data-d="${nextDayIdx(hp)}">20 Minuten zuhause</button> zählen auch.</p>` : '';
  return `<p>${txt}</p><div class="row"><button class="btn ${planned && !done ? 'hot' : 'white'} big" data-act="wo-start" data-d="${di}">${ic('play')} Training starten</button><a class="btn ghost" href="#training">Trainingsplan</a></div>${home}`;
}

function onboardCard() {
  const o = S.ob;
  return `<div class="card hotcard" style="grid-column:1/-1">
   <b class="kicker">${CLAIM}</b>
   <h2>In 30 Sekunden startklar</h2>
   <p>Fünf kurze Fragen, dann passt sich alles an dich an. Ändern kannst du alles später unter „Ich“.</p>
   <div class="grid3">
    <label class="f"><span>Süßes pro Tag im Moment: <b id="obSv">${o.sweets}</b> ${o.sweets === 1 ? 'Portion' : 'Portionen'}</span><input type="range" id="obSweets" min="0" max="12" value="${o.sweets}"><small>1 Portion ≈ 1 Riegel, eine Handvoll oder 3 Kekse. Dein Budget startet hier und sinkt Woche für Woche.</small></label>
    <div class="f">Trainings pro Woche<div class="chips">${[2, 3, 4, 5].map(n => `<button class="chip" data-act="ob-goal" data-n="${n}" aria-pressed="${o.goal === n}">${n}×</button>`).join('')}</div></div>
    <div class="f">Wie isst du?<div class="chips">${DIETS.slice(0, 4).map(([k, l]) => `<button class="chip" data-act="ob-diet" data-v="${k}" aria-pressed="${(o.diet || 'alles') === k}">${l}</button>`).join('')}</div></div>
    <label class="f">Für wie viele Personen kochst du?<select id="obPersons">${[1, 2, 3, 4].map(n => `<option value="${n}" ${o.persons === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">Mein Warum (optional)<input id="obWhy" value="${esc(o.why)}" maxlength="140" placeholder="z. B. Ich will mich wieder so stark fühlen wie früher."></label>
   </div>
   <div><button class="btn hot big" data-act="ob-save">Los geht's</button></div></div>`;
}

function checkinCard() {
  if (!S.ready || !cfg().onboarded) return '';
  const tk = ymd(new Date()), yd = ymd(addDays(new Date(), -1)), e = dayE(yd);
  if ((e && e.k) || (S.docs.settings?.since || tk) >= tk) return '';
  return `<div class="card"><h3>Kurzer Check: Wie war gestern?</h3><p class="mut">Ehrlich eintragen zählt mehr als perfekt sein.</p>
   <div class="row"><button class="btn blue" data-act="ci" data-n="0">${ic('leaf')} Süßfrei</button>
   <div class="counter"><button class="ib" data-act="day-adj" data-d="${yd}" data-n="-1" aria-label="Eine Portion weniger">${ic('minus')}</button><span class="num" style="font-size:40px">${e?.s || 0}</span><button class="ib" data-act="day-adj" data-d="${yd}" data-n="1" aria-label="Eine Portion mehr">${ic('plus')}</button></div>
   <button class="btn" data-act="ci" data-n="keep">Speichern</button></div></div>`;
}

function sweetsCard(budget, used) {
  const tk = ymd(new Date()), s = dayE(tk)?.s || 0, left = budget - used;
  return `<div class="card"><div class="row"><h3>Süßes heute</h3><span class="sp mut small">Woche: ${used} von ${budget}</span></div>
   <div class="row nw"><div class="counter"><button class="ib" data-act="day-adj" data-d="${tk}" data-n="-1" aria-label="Eine Portion weniger">${ic('minus')}</button><span class="num">${s}</span><button class="ib" data-act="day-adj" data-d="${tk}" data-n="1" aria-label="Eine Portion mehr">${ic('plus')}</button></div>
   <p class="mut small">${left >= 0 ? `Noch ${left} ${left === 1 ? 'Portion' : 'Portionen'} diese Woche – etwa ${fmt(left / Math.max(1, 7 - dow(new Date())), 1)} pro Tag.` : `${-left} über dem Wochenbudget. Kein Drama – jeder Tag ist ein neuer Versuch.`}</p></div>
   <div class="bar hot"><i style="width:${budget ? Math.min(100, (used / budget) * 100) : 100}%"></i></div>
   <button class="btn hot big wide" data-act="sos">${ic('shield')} Heißhunger? Hilfe holen</button></div>`;
}

function todayMealsCard() {
  const c = cfg(), now = new Date(), wk = weekKey(now), d = dow(now), meals = weekMeals(wk);
  const rows = SLOTS.filter(s => c.slots[s]).map(s => mealRow(wk, d, s, meals, true)).join('');
  return `<div class="card"><div class="row"><h3>Essen heute</h3><span class="sp"></span><a class="btn ghost" href="#essen">Wochenplan</a></div><div>${rows || '<p class="mut">Keine Mahlzeiten geplant.</p>'}</div><a class="btn blue" href="#einkauf">${ic('cart')} Einkaufsliste</a></div>`;
}

function weekCard() {
  const st = stats(), now = new Date(), mon = mondayOf(now), tk = ymd(now);
  const cells = WD.map((w, i) => {
    const dd = addDays(mon, i), ds = ymd(dd), e = st.days[ds], tr = st.woDays[ds];
    const marks = `${tr ? ic('dumbbell', 'tr') : ''}${e && e.s === 0 && ds < tk ? ic('leaf', 'lf') : ''}${e && e.s > 0 ? `<span class="sw">${e.s}</span>` : ''}`;
    const inner = `${w}<b>${dd.getDate()}</b><span class="marks">${marks}</span>`;
    return ds <= tk ? `<button class="wd ${ds === tk ? 'today' : ''}" data-act="day-edit" data-d="${ds}" aria-label="${WDL[i]} ansehen">${inner}</button>` : `<div class="wd">${inner}</div>`;
  }).join('');
  return `<div class="card"><h3>Deine Woche</h3><div class="weekstrip">${cells}</div><p class="mut small">Hantel = trainiert · Blatt = süßfrei · Zahl = Portionen Süßes. Tag antippen zum Nachtragen.</p></div>`;
}

function daySheet(ds) {
  const e = dayE(ds) || {}, d = parseYmd(ds), tr = stats().woDays[ds], past = ds < ymd(new Date());
  return `<div class="sheet-head"><h2>${WDL[dow(d)]}, ${dshort(d)}</h2>${closeBtn()}</div>
   <div class="row nw"><span style="flex:1"><b>Süßes</b><br><span class="mut small">Portionen an diesem Tag</span></span><div class="counter"><button class="ib" data-act="day-adj" data-d="${ds}" data-n="-1" aria-label="Eine Portion weniger">${ic('minus')}</button><span class="num">${e.s || 0}</span><button class="ib" data-act="day-adj" data-d="${ds}" data-n="1" aria-label="Eine Portion mehr">${ic('plus')}</button></div></div>
   ${past && e.s !== 0 ? `<button class="btn blue" data-act="day-zero" data-d="${ds}">${ic('leaf')} War süßfrei</button>` : ''}
   ${past && e.s === 0 ? `<p class="note">${ic('leaf', 'sm')} Süßfreier Tag – zählt.</p>` : ''}
   <p class="mut">${tr ? `${tr}× trainiert` : 'Kein Training'} · ${e.c || 0}× Heißhunger überstanden${e.w ? ` · ${fmt(e.w)} kg` : ''}</p>`;
}

function sosSheet() {
  const c = cfg(), now = new Date(), r = RX[resolveMeal(weekMeals(weekKey(now)), dow(now), 's')];
  const C = 2 * Math.PI * 52;
  return `<div class="sheet-head"><h2>Heißhunger? Kurz durchatmen.</h2>${closeBtn()}</div>
   ${c.why ? `<p class="why">${esc(c.why)}</p>` : ''}
   <div class="sos-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--card2)" stroke-width="10"/><circle id="sosArc" cx="60" cy="60" r="52" fill="none" stroke="var(--hot)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="0"/></svg><span class="num" id="sosT">10:00</span></div>
   <p class="mut" style="text-align:center">Heißhunger kommt in Wellen und flaut oft wieder ab. Überbrück die nächsten 10 Minuten:</p>
   <div class="stack">${(S.sosIdeas || []).map((t, i) => `<label class="check"><input type="checkbox" id="sosI${i}"> ${esc(t)}</label>`).join('')}</div>
   ${r ? `<div class="note">Dein geplanter Snack heute: <b>${esc(r.n)}</b></div>` : ''}
   ${S.sosAlt && RX[S.sosAlt] && S.sosAlt !== r?.id ? `<div class="note row nw"><span style="flex:1">Lust auf Süßes? Probier: <b>${esc(RX[S.sosAlt].n)}</b> · ca. ${RX[S.sosAlt].k} kcal</span><button class="btn ghost" data-act="rx" data-id="${S.sosAlt}">Rezept</button></div>` : ''}
   <div class="stack"><b>Was ist gerade los?</b><div class="chips">${D.triggers.map(t => `<button class="chip" data-act="sos-tr" data-t="${esc(t)}" aria-pressed="${S.sosTr === t}">${esc(t)}</button>`).join('')}</div></div>
   <button class="btn blue big wide" data-act="sos-won">${ic('shield')} Geschafft – Heißhunger überstanden</button>
   <button class="btn ghost wide" data-act="sos-gave">Ich gönn mir bewusst eine Portion</button>`;
}

// Crew
const AVC = ['#e8401f', '#0f8f4f', '#6a3de8', '#0077b6', '#c2185b', '#8a6200', '#00796b', '#5d4037'];
const avc = id => AVC[hash(String(id)) % AVC.length];
const nm = id => (id === S.me ? 'Du' : S.names[id] || String(S.members[id]?.nick || '').slice(0, 24) || 'Crew-Mitglied');
const av = id => { const n = id === S.me ? S.names[id] || cfg().nick || 'Du' : nm(id); return `<span class="av" style="background:${avc(id)}">${esc(n.trim().charAt(0).toUpperCase() || '?')}</span>`; };

function feedItems() {
  const out = [];
  for (const [id, m] of Object.entries(S.members)) for (const it of Array.isArray(m?.recent) ? m.recent.slice(0, 20) : []) if (it && typeof it.t === 'number' && it.i) out.push({ ...it, m: id });
  return out.sort((a, b) => b.t - a.t).slice(0, 40);
}
function postHtml(p) {
  const key = p.m + '|' + p.i, n = Object.values(S.kudos).filter(k => k?.to?.[key]).length, mine = !!S.kudos[S.me]?.to?.[key], own = p.m === S.me;
  const who = `<b>${esc(nm(p.m))}</b>`;
  const what = p.k === 'wo' ? `${who} ${own ? 'hast' : 'hat'} <b>${esc(p.a)}</b> trainiert` : `${who}: ${esc(p.a)}`;
  const sub = p.k === 'wo' ? `<span class="mut small">${esc(p.b || '')}</span>${Array.isArray(p.pr) && p.pr.length ? `<br><span class="sug">${ic('star', 'sm')} Rekord: ${p.pr.map(esc).join(', ')}</span>` : ''}` : '';
  const fire = own ? (n ? `<span class="mut small">${ic('flame', 'sm')} ${n}</span>` : '') : `<button class="fire ${mine ? 'on' : ''}" data-act="fire" data-m="${esc(p.m)}" data-i="${esc(p.i)}" aria-pressed="${mine}">${ic('flame', 'sm')} ${n || 'Feuer geben'}</button>`;
  return `<div class="post">${av(p.m)}<div class="body"><div>${what}</div>${sub}<div class="row" style="margin-top:6px"><span class="mut small">${ago(p.t)}</span><span class="sp"></span>${fire}</div></div></div>`;
}
function crewTeaser() {
  if (S.mode !== 'db') return '';
  const posts = feedItems().slice(0, 3);
  return `<div class="card"><div class="row"><h3>Crew</h3><span class="sp"></span><a class="btn ghost" href="#crew">Alle ansehen</a></div>${posts.length ? `<div class="feed">${posts.map(postHtml).join('')}</div>` : '<p class="mut">Noch keine Aktivitäten. Lade Freunde ein, dann seht ihr gegenseitig eure Trainings.</p>'}</div>`;
}

const CH = [
  { k: 'wo', t: n => `Gemeinsam ${fmt(n, 0)} Trainings`, target: ms => ms.reduce((a, m) => a + (+m?.goal || 3), 0) },
  { k: 'sf', t: n => `Gemeinsam ${fmt(n, 0)} süßfreie Tage`, target: ms => ms.length * 4 },
  { k: 'xpw', t: n => `Gemeinsam ${fmt(n, 0)} XP sammeln`, target: ms => ms.length * 700 }
];
const LB = [['wo', 'Trainings'], ['vol', 'Volumen'], ['sf', 'Süßfrei'], ['xpw', 'XP'], ['streak', 'Serie']];

V.crew = () => {
  if (S.mode !== 'db' && linkCrew()) return crewLocalView();
  if (S.mode !== 'db') {
    const wos = stats().wos.slice(-6).reverse();
    return `<section class="band"><div class="wrap stack"><h1>Crew</h1><p class="mut">Zusammen trainieren und sich gegenseitig anfeuern.</p></div></section>
    <section class="sec"><div class="wrap grid" style="align-items:start">
      <div class="card"><h3>Trainings mit Freunden teilen</h3><p class="mut">${S.mode === 'wait' ? 'Deine Daten laden noch …' : 'In dieser Version bleiben alle Daten auf deinem Gerät. Teile deine Trainings als Nachricht, zum Beispiel in eurer WhatsApp-Gruppe – das motiviert genauso.'}</p>
        ${wos.length ? `<div>${wos.map(w => `<div class="hist"><span style="flex:1"><b>${esc(w.name)}</b><br><span class="mut small">${dshort(parseYmd(w.d))} · ${w.n} Sätze · ${fmt(w.vol, 0)} kg</span></span><button class="btn ghost" data-act="wo-share" data-id="${esc(w.id)}">${ic('copy')} Teilen</button></div>`).join('')}</div>` : '<div class="empty"><b>Noch kein Training.</b><p class="mut">Nach deinem ersten Training kannst du es hier mit einem Tipp teilen.</p></div>'}</div>
      <div class="card"><h3>Ideen für eure Gruppe</h3><ol class="steps"><li>Jeden Sonntag teilt jeder seine Wochen-Serie.</li><li>Wer das Wochenziel verpasst, bringt beim nächsten Treffen Obst mit.</li><li>Gemeinsames Ziel setzen: zusammen 30 Trainings im Monat.</li></ol></div>
    </div></section>`;
  }
  const c = cfg(), wk = weekKey(new Date()), ids = Object.keys(S.members), ms = ids.map(id => S.members[id]);
  const val = (m, k) => (m && m.wk === wk ? +m[k] || 0 : 0);
  const ch = CH[isoWeek(new Date()) % CH.length], target = Math.max(1, ch.target(ms)), sum = ms.reduce((a, m) => a + val(m, ch.k), 0);
  const seg = ids.map(id => { const v = val(S.members[id], ch.k); return v ? `<i style="width:${Math.min(100, (v / target) * 100)}%;background:${avc(id)};border-radius:0"></i>` : ''; }).join('');
  const feed = feedItems();
  return `<section class="band"><div class="wrap stack" style="gap:14px">
    <h1>Deine Crew</h1>
    <p class="mut">${ids.length} ${ids.length === 1 ? 'Mitglied' : 'Mitglieder'} · Wochen-Challenge bis Sonntag${c.share.on ? '' : ' · Du teilst gerade nichts: Du siehst die Crew, sie dich nicht.'}</p>
    <div class="row" style="align-items:end"><h2 style="flex:1">${ch.t(target)}</h2><span class="num" style="font-size:44px">${fmt(sum, 0)}/${fmt(target, 0)}</span></div>
    <div class="bar" style="height:16px;display:flex">${seg}</div>
    <div class="row small">${ids.map(id => `<span class="row nw" style="gap:6px"><span style="width:12px;height:12px;border-radius:50%;background:${avc(id)}"></span>${esc(nm(id))}: ${fmt(val(S.members[id], ch.k), 0)}</span>`).join('')}</div>
  </div></section>
  <section class="sec"><div class="wrap grid" style="align-items:start">
    <div class="card"><h3>Rangliste dieser Woche</h3><div class="chips">${LB.map(([k, l]) => `<button class="chip" data-act="lb" data-k="${k}" aria-pressed="${S.lb === k}">${l}</button>`).join('')}</div><div class="lb">${lbRows(wk)}</div></div>
    <div class="card"><h3>Feed</h3>${feed.length ? `<div class="feed">${feed.map(postHtml).join('')}</div>` : '<p class="mut">Noch nichts los. Das erste Training im Feed könnte deins sein.</p>'}</div>
    <div class="card"><h3>Deine Woche als Bild</h3><p class="mut">Trainings, süßfreie Tage und Serie auf einer Karte – für die Instagram-Story oder eure Gruppe.</p><div><button class="btn hot" data-act="crew-card">${ic('image')} Bild erstellen</button></div></div>
    ${inviteCard(c)}
  </div></section>`;
};
function lbRows(wk) {
  const k = S.lb, unit = { wo: '', vol: ' kg', sf: ' T.', xpw: ' XP', streak: ' Wo.' }[k];
  const rows = Object.entries(S.members).filter(([, m]) => !(k === 'sf' && m?.sf == null))
    .map(([id, m]) => [id, k === 'streak' ? +m?.streak || 0 : m?.wk === wk ? +m?.[k] || 0 : 0, m]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(r => r[1]));
  return rows.map(([id, v, m], i) => `<div class="r"><span class="pos">${i + 1}</span>${av(id)}<div><b>${esc(nm(id))}</b>${+m?.lvl ? `<span class="mut small"> · Level ${fmt(m.lvl, 0)}</span>` : ''}${+m?.lost > 0 ? `<span class="mut small"> · −${fmt(m.lost)} kg</span>` : ''}<div class="bar ${id === S.me ? 'hot' : ''}"><i style="width:${(v / max) * 100}%"></i></div></div><b class="num" style="font-size:22px">${fmt(v, 0)}${unit}</b></div>`).join('') || '<p class="mut">Noch keine Daten.</p>';
}
function inviteCard(c) {
  return `<div class="card"><h3>Freunde einladen</h3>
  <ol class="steps"><li>Öffne diese App in Claude und tippe auf <b>Teilen</b>.</li><li>Lade deine Freunde per E-Mail als <b>Bearbeiter</b> ein – nur so können sie eigene Daten speichern. Sie brauchen ein Claude-Konto.</li><li>Jeder hat seinen eigenen Plan. In der Crew erscheinen nur Trainings, Serie, Level und – wenn freigegeben – süßfreie Tage und abgenommene Kilos.</li></ol>
  <div class="stack"><b>Was ich teile</b>
   <label class="check"><input type="checkbox" id="shOn" data-share="on" ${c.share.on ? 'checked' : ''}> Mich in der Crew zeigen</label>
   <label class="check"><input type="checkbox" id="shSugar" data-share="sugar" ${c.share.sugar ? 'checked' : ''}> Süßfreie Tage zeigen</label>
   <label class="check"><input type="checkbox" id="shWeight" data-share="weight" ${c.share.weight ? 'checked' : ''}> Abgenommene Kilos zeigen</label>
   <label class="f">Spitzname (falls dein Name nicht angezeigt wird)<input id="set-nick" data-set="nick" value="${esc(c.nick)}" maxlength="24" placeholder="z. B. Turner"></label>
  </div><p class="mut small">Essensplan, Einkaufsliste, Gewicht und Süßigkeiten-Zahlen bleiben immer privat.</p></div>`;
}

// Eigenes Crew-Dokument aktuell halten
let memTimer = null;
function scheduleMember() { if (S.mode !== 'db' || !S.ready) return; clearTimeout(memTimer); memTimer = setTimeout(syncMember, 2500); }
function syncMember() {
  if (!S.memLoaded) return scheduleMember();
  const c = cfg(), st = stats(), key = 's:members/' + S.me;
  if (!c.share.on || (!c.onboarded && !st.wo)) { if (S.members[S.me]) queue(key, null, 0); return; }
  const ws = st.weeks[weekKey(new Date())] || {};
  const m = { wk: weekKey(new Date()), goal: c.goal, wo: ws.wo || 0, vol: Math.round(ws.vol || 0), xpw: ws.xp || 0, streak: st.streak, lvl: st.level, xp: st.xp, total: st.wo,
    sf: c.share.sugar ? ws.sf || 0 : null, lost: c.share.weight && st.lost > 0 ? Math.round(st.lost * 10) / 10 : null,
    nick: String(c.nick || '').slice(0, 24), recent: st.recent.filter(r => r.k !== 'sf' || c.share.sugar).slice(0, 12) };
  m.h = hash(JSON.stringify(m));
  if (S.members[S.me]?.h === m.h) return;
  m.u = Date.now();
  S.members[S.me] = m;
  queue(key, m, 0);
}
function fire(mid, iid) {
  if (!guard() || S.mode !== 'db') return;
  const key = mid + '|' + iid, mine = clone(S.kudos[S.me]) || {};
  mine.to = mine.to || {};
  if (mine.to[key]) delete mine.to[key]; else mine.to[key] = Date.now();
  const ks = Object.keys(mine.to);
  if (ks.length > 400) ks.sort((a, b) => mine.to[a] - mine.to[b]).slice(0, ks.length - 300).forEach(k => delete mine.to[k]);
  S.kudos[S.me] = mine;
  queue('s:kudos/' + S.me, mine, 300);
  changed();
}

// Ich
V.ich = () => {
  const c = cfg(), st = stats(), lv = st.level, base = xpFor(lv), nxt = xpFor(lv + 1);
  return `<section class="band"><div class="wrap stack" style="gap:16px">
   <div class="row" style="gap:18px"><span class="lvl-medal"><span class="num" style="font-size:38px">${lv}</span></span><div><h1>${esc(levelTitle(lv))}</h1><p class="mut">Level ${lv} · ${fmt(st.xp, 0)} XP · noch ${fmt(nxt - st.xp, 0)} XP bis Level ${lv + 1}</p></div></div>
   <div class="bar" style="height:14px"><i style="width:${((st.xp - base) / (nxt - base)) * 100}%"></i></div>
   <div class="hero-stats" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">
     <div class="hs"><span class="num">${st.wo}</span>Trainings</div>
     <div class="hs"><span class="num">${st.prs}</span>Rekorde</div>
     <div class="hs"><span class="num">${st.sfDays}</span>süßfreie Tage</div>
     <div class="hs"><span class="num">${st.mealsDone}</span>Mahlzeiten nach Plan</div>
     <div class="hs"><span class="num">${st.bestStreak}</span>beste Serie (Wochen)</div>
   </div>
   <p class="mut small">XP gibt's für: Training 100 (+3 pro Satz, +50 pro Rekord) · Wochenziel 50 · süßfreier Tag 30 · Heißhunger überstanden 25 · Mahlzeit nach Plan 10 · Einkauf erledigt 50 · Süß-Budget einer Woche gehalten 100.</p>
  </div></section>
  <section class="sec"><div class="wrap stack" style="gap:16px">
   <div class="card"><div class="row"><h3>Abzeichen</h3><span class="sp mut">${st.badges.length} von ${D.badges.length}</span></div><div class="badges">${D.badges.map(b => { const on = st.badges.includes(b.id); return `<div class="badge ${on ? '' : 'lock'}"><span class="medal">${ic(on ? b.ic : 'lock', 'lg')}</span><b>${b.n}</b><small>${b.d}</small></div>`; }).join('')}</div></div>
   <div class="grid" style="align-items:start">${weightCard(c, st)}${trainStatsCard(c, st)}${sweetStatsCard(c, st)}${heatCard(st)}</div>
   ${settingsCard(c)}
  </div></section>`;
};

function weightCard(c, st) {
  const ws = st.weights.slice(-60);
  return `<div class="card"><h3>Gewicht</h3>
  <form class="row nw" data-form="weight"><input id="wIn" type="number" step="0.1" min="30" max="300" inputmode="decimal" placeholder="${st.curW ? fmt(st.curW) + ' kg' : 'kg heute'}" aria-label="Gewicht heute in kg"><button class="btn blue">Eintragen</button></form>
  ${ws.length ? `<div class="kv"><div><span class="num">${fmt(st.curW)}</span>kg aktuell</div><div><span class="num">${st.lost > 0 ? '−' : st.lost < 0 ? '+' : ''}${fmt(Math.abs(st.lost))}</span>kg seit Start (${fmt(st.startW)})</div>${c.goalW ? `<div><span class="num">${fmt(Math.max(0, st.curW - c.goalW))}</span>kg bis Ziel (${fmt(c.goalW)})</div>` : ''}</div>
  ${ws.length > 1 ? `${spark(ws.map(w => w[1]), c.goalW ? +c.goalW : null)}<div class="row small mut"><span>${dshort(parseYmd(ws[0][0]))}</span><span class="sp">${dshort(parseYmd(ws[ws.length - 1][0]))}</span></div>` : ''}` : '<p class="mut">Einmal pro Woche wiegen reicht – morgens, gleiche Uhrzeit. Schwankungen sind normal, der Trend zählt.</p>'}</div>`;
}
function trainStatsCard(c, st) {
  const now = new Date(), wks = Array.from({ length: 8 }, (_, i) => weekKey(addDays(now, -7 * (7 - i))));
  const max = Math.max(c.goal, ...wks.map(k => st.weeks[k]?.wo || 0));
  const sets = Object.entries(st.weeks[weekKey(now)]?.sets || {}).sort((a, b) => b[1] - a[1]), smax = Math.max(1, ...sets.map(s => s[1]));
  return `<div class="card"><h3>Trainings pro Woche</h3>
  <div class="vbars">${wks.map(k => { const v = st.weeks[k]?.wo || 0, d = parseYmd(k); return `<div class="${v >= c.goal ? 'goal' : ''}"><b>${v}</b><i style="height:calc((100% - 44px) * ${(v / max).toFixed(3)})"></i><span>${d.getDate()}.${d.getMonth() + 1}.</span></div>`; }).join('')}</div>
  <p class="mut small">Rote Säulen: Wochenziel (${c.goal}×) erreicht.</p>
  <h3>Sätze pro Muskel diese Woche</h3>
  ${sets.length ? `<div class="bars">${sets.map(([m, n]) => `<div class="brow"><span>${esc(m)}</span><div class="bar"><i style="width:${(n / smax) * 100}%"></i></div><span class="v">${n}</span></div>`).join('')}</div>` : '<p class="mut">Diese Woche noch keine Sätze.</p>'}</div>`;
}
function sweetStatsCard(c, st) {
  const now = new Date(), wks = Array.from({ length: 6 }, (_, i) => weekKey(addDays(now, -7 * (5 - i))));
  const vals = wks.map(k => [k, st.weeks[k]?.sw || 0, budgetFor(k)]), max = Math.max(1, ...vals.map(v => Math.max(v[1], v[2])));
  const tr = Object.entries(st.trig).sort((a, b) => b[1] - a[1]).slice(0, 6), tmax = Math.max(1, ...tr.map(t => t[1]));
  return `<div class="card"><h3>Süßes pro Woche</h3>
   <div class="vbars">${vals.map(([k, v, b]) => { const d = parseYmd(k); return `<div class="${v > b ? 'over' : 'ok'}"><b>${v}/${b}</b><i style="height:calc((100% - 44px) * ${(v / max).toFixed(3)})"></i><span>${d.getDate()}.${d.getMonth() + 1}.</span></div>`; }).join('')}</div>
   <p class="mut small">Gegessen / Budget. Grün = im Budget, rot = drüber. Das Budget sinkt jede Woche um etwa 15 %, bis ${fmt(c.sweetTarget)} pro Tag.</p>
   <h3>Deine Heißhunger-Auslöser</h3>
   ${tr.length ? `<div class="bars">${tr.map(([t, n]) => `<div class="brow"><span>${esc(t)}</span><div class="bar hot"><i style="width:${(n / tmax) * 100}%"></i></div><span class="v">${n}×</span></div>`).join('')}</div><p class="mut small">Wer seine Auslöser kennt, kann vorplanen – zum Beispiel den Snack fürs Abend-TV schon bereitstellen.</p>` : '<p class="mut">Wenn du die Heißhunger-Hilfe nutzt, siehst du hier, was dich am häufigsten triggert.</p>'}
   ${craveHoursHtml(st)}</div>`;
}
function heatCard(st) {
  const tk = ymd(new Date()), start = addDays(mondayOf(new Date()), -77);
  const cells = Array.from({ length: 84 }, (_, i) => { const ds = ymd(addDays(start, i)), e = st.days[ds], t = st.woDays[ds], s = e && e.s === 0 && ds < tk; return `<i class="${t && s ? 'c' : t ? 'a' : s ? 'b' : ''}" ${ds > tk ? 'style="opacity:.3"' : ''}></i>`; }).join('');
  return `<div class="card"><h3>Die letzten 12 Wochen</h3><div class="heat" aria-label="Aktivität der letzten 12 Wochen">${cells}</div><p class="mut small">Jede Spalte eine Woche, Montag oben. Blau = trainiert, grün = süßfrei, beides = geteilt.</p></div>`;
}
function settingsCard(c) {
  const sel = (k, opts) => `<select id="set-${k}" data-set="${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(c[k]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return `<div class="card"><h2>Einstellungen</h2><div class="settings">
   <div class="stack"><h3>Essen</h3>
    <label class="f">Personen im Haushalt${sel('persons', [[1, '1 Person'], [2, '2 Personen'], [3, '3 Personen'], [4, '4 Personen']])}</label>
    <label class="f">Ernährung${sel('diet', DIETS)}</label>
    ${c.diet === 'weniger' ? `<label class="f">Fleischgerichte pro Woche höchstens${sel('meatMax', [0, 1, 2, 3, 4].map(n => [n, n + '×']))}</label>` : ''}
    <label class="f">Einkaufsliste standardmäßig für${sel('shopDays', [[3, '3 Tage'], [4, '4 Tage'], [5, '5 Tage'], [7, '7 Tage'], [10, '10 Tage'], [14, '14 Tage']])}</label>
    <div class="f">Mahlzeiten planen${SLOTS.map(s => `<label class="check"><input type="checkbox" id="slot-${s}" data-slot="${s}" ${c.slots[s] ? 'checked' : ''}> ${SLOTL[s]}</label>`).join('')}</div>
    <label class="check"><input type="checkbox" id="set-lunchRest" data-set="lunchRest" ${c.lunchRest ? 'checked' : ''}> Abends doppelt kochen, mittags gibt's den Rest</label>
   </div>
   <div class="stack"><h3>Training</h3>
    <label class="f">Trainings pro Woche${sel('goal', [[2, '2×'], [3, '3×'], [4, '4×'], [5, '5×'], [6, '6×']])}</label>
    <div class="f">Trainingstage<div class="chips">${WD.map((w, i) => `<button class="chip" data-act="day-toggle" data-d="${i}" aria-pressed="${c.days.includes(i)}">${w}</button>`).join('')}</div></div>
    <label class="f">Standard-Pause${sel('rest', [[60, '60 Sekunden'], [90, '90 Sekunden'], [120, '2 Minuten'], [180, '3 Minuten']])}</label>
   </div>
   <div class="stack"><h3>Süßes und Ziele</h3>
    <label class="f">Start: Portionen Süßes pro Tag<input id="set-sweetStart" type="number" min="0" max="20" step="1" data-set="sweetStart" value="${c.sweetStart}"></label>
    <label class="f">Ziel: Portionen pro Tag<input id="set-sweetTarget" type="number" min="0" max="10" step="0.5" data-set="sweetTarget" value="${c.sweetTarget}"></label>
    <p class="mut small">Budget diese Woche: ${budgetFor(weekKey(new Date()))} Portionen.</p>
    <button class="btn ghost" data-act="sweet-reset">Budget-Plan ab dieser Woche neu starten</button>
    <label class="f">Startgewicht in kg<input id="set-startW" type="number" step="0.1" data-set="startW" value="${c.startW ?? ''}" placeholder="erster Eintrag"></label>
    <label class="f">Zielgewicht in kg<input id="set-goalW" type="number" step="0.1" data-set="goalW" value="${c.goalW ?? ''}"></label>
    <label class="f">Mein Warum<textarea id="set-why" data-set="why" maxlength="200" placeholder="z. B. Ich will mich wieder so stark fühlen wie früher.">${esc(c.why)}</textarea></label>
   </div>
  </div>
  <div class="row"><button class="btn ghost" data-act="export">${ic('copy')} Daten sichern (als Text kopieren)</button><button class="btn ghost" data-act="import">Daten importieren</button>${S.standalone ? `<button class="btn ghost" data-act="remind">${ic('bell')} Erinnerungen</button>` : ''}<button class="btn ghost" data-act="privacy">${ic('info')} Datenschutz & Hinweise</button><span class="mut small">${S.mode === 'db' ? 'Gespeichert in deinem Claude-Konto, privat.' : S.mode === 'local' ? 'Gespeichert nur auf diesem Gerät – sichere deine Daten ab und zu.' : 'Lädt …'}</span></div></div>`;
}
