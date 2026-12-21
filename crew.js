'use strict';
// Crew ohne Server: Wochenstand per Link austauschen, Wochenkarte als Bild,
// persönliche Heißhunger-Zeit, Erinnerungen über den Kalender, Datenschutz.

const CLAIM = 'Weniger Süßes. Mehr Comeback.';
const ID_RE = /^[a-z0-9]{6,16}$/;
const crewDoc = () => S.docs.crew || {};
const friends = () => Object.values(crewDoc().f || {}).filter(f => f && ID_RE.test(f.id));
const fired = id => crewDoc().fire?.[id] === weekKey(new Date());
const gen = n => (/[sßxz]$/i.test(n) ? n + '’' : n + 's');
// Jede Person in der Crew bekommt eine eigene, gleichbleibende Farbe
let colMemo = null;
function crewCol(id) {
  const ids = [cfg().cid || 'me', ...friends().map(f => f.id)].sort(), key = ids.join(',');
  if (!colMemo || colMemo.key !== key) {
    const used = new Set(), m = {};
    for (const x of ids) { let c = hash(String(x)) % AVC.length; for (let i = 0; i < AVC.length && used.has(c); i++) c = (c + 1) % AVC.length; used.add(c); m[x] = AVC[c]; }
    colMemo = { key, m };
  }
  return colMemo.m[id] || avc(id);
}
const avF = (id, n) => `<span class="av" style="background:${crewCol(id)}">${esc(String(n || '?').trim().charAt(0).toUpperCase() || '?')}</span>`;
const appUrl = () => location.href.split('#')[0].replace(/index\.html$/, '');

function myCid() {
  const c = cfg();
  if (c.cid && ID_RE.test(c.cid)) return c.cid;
  const id = rid();
  setCfg({ cid: id });
  return id;
}

function myWeek() {
  const c = cfg(), st = stats(), wk = weekKey(new Date()), ws = st.weeks[wk] || {};
  return { wk, goal: c.goal, wo: ws.wo || 0, vol: Math.round(ws.vol || 0), km: Math.round((ws.km || 0) * 10) / 10, sf: ws.sf || 0, xpw: ws.xp || 0, crave: ws.crave || 0, streak: st.streak, lvl: st.level, tot: st.wo, lost: st.lost || 0 };
}

// Was im Link steckt
function myPayload() {
  const c = cfg(), w = myWeek();
  const r = stats().wos.filter(x => weekKey(parseYmd(x.d)) === w.wk).slice(-3).reverse()
    .map(x => ({ a: String(isRun(x) ? 'Laufen' : x.name || 'Training').slice(0, 40), t: x.t1 || x.t0, b: woLine(x), pr: (x.prs || []).slice(0, 3) }));
  const f = Object.entries(crewDoc().fire || {}).filter(([, wk]) => wk === w.wk).map(([id]) => id).slice(0, 30);
  return { v: 1, id: myCid(), n: String(c.nick || '').trim().slice(0, 24), wk: w.wk, goal: w.goal, wo: w.wo, vol: w.vol, km: w.km,
    sf: c.share.sugar ? w.sf : null, xpw: w.xpw, streak: w.streak, lvl: w.lvl, tot: w.tot,
    lost: c.share.weight && w.lost > 0 ? Math.round(w.lost * 10) / 10 : null, r, f, t: Date.now() };
}
function b64e(o) {
  let s = '';
  for (const b of new TextEncoder().encode(JSON.stringify(o))) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64d(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0))));
}
const crewLink = () => appUrl() + '#c=' + b64e(myPayload());

// Links kommen von anderen: alles prüfen und begrenzen
const N = (v, max) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n * 10) / 10)) : 0; };
const T = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
function cleanPayload(o) {
  if (!o || typeof o !== 'object' || o.v !== 1) return null;
  const id = String(o.id || '');
  if (!ID_RE.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(String(o.wk))) return null;
  return {
    id, n: T(o.n, 24) || 'Crew-Mitglied', wk: String(o.wk), goal: N(o.goal, 14) || 3, wo: N(o.wo, 50), vol: N(o.vol, 1e7), km: N(o.km, 1e4),
    sf: o.sf == null ? null : N(o.sf, 7), xpw: N(o.xpw, 1e5), streak: N(o.streak, 1000), lvl: N(o.lvl, 500) || 1, tot: N(o.tot, 1e5),
    lost: o.lost == null ? null : N(o.lost, 300),
    r: (Array.isArray(o.r) ? o.r : []).slice(0, 3).map(x => ({ a: T(x?.a, 40) || 'Training', t: N(x?.t, 4e12), b: T(x?.b, 60), pr: (Array.isArray(x?.pr) ? x.pr : []).slice(0, 3).map(p => T(p, 40)) })),
    f: (Array.isArray(o.f) ? o.f : []).slice(0, 50).map(String).filter(x => ID_RE.test(x)),
    t: N(o.t, 4e12)
  };
}

function editCrew(fn) {
  if (!guard()) return;
  const cd = clone(crewDoc()) || {};
  delete cd.u;
  cd.f = { ...(cd.f || {}) }; cd.fire = { ...(cd.fire || {}) }; cd.fl = { ...(cd.fl || {}) };
  fn(cd);
  const fl = Object.keys(cd.fl);
  if (fl.length > 500) fl.slice(0, fl.length - 400).forEach(k => delete cd.fl[k]);
  put('crew', cd);
}

function crewImport(raw) {
  let p = null;
  try {
    const s = String(raw || '').trim(), m = s.match(/#c=([A-Za-z0-9_-]{10,8000})/) || s.match(/^([A-Za-z0-9_-]{10,8000})$/);
    p = m ? cleanPayload(b64d(m[1])) : null;
  } catch (e) { p = null; }
  if (!p) { toast('Mit diesem Link kann ich nichts anfangen – bitte den ganzen Link kopieren.'); return false; }
  if (!guard()) return false;
  if (p.id === cfg().cid) { toast('Das ist dein eigener Link – schick ihn deinen Freunden.'); return false; }
  const old = crewDoc().f?.[p.id];
  if (old && old.t >= p.t) S.crewLast = { id: p.id, same: old.t === p.t, older: old.t > p.t };
  else { S.crewLast = { id: p.id, isNew: !old }; editCrew(cd => { cd.f[p.id] = { ...p, got: Date.now() }; }); }
  S.view = 'crew';
  try { history.replaceState(null, '', '#crew'); } catch (e) { /* egal */ }
  render(); scrollTo(0, 0);
  openSheet(crewWelcome);
  return true;
}

function shareCrew() {
  if (!guard()) return;
  if (!String(cfg().nick || '').trim()) { openSheet(nameSheet); return; }
  const c = cfg(), w = myWeek(), n = String(c.nick).trim();
  const bits = [`${w.wo}/${w.goal} Trainings`];
  if (w.km) bits.push(`${fmt(w.km, 1)} km gelaufen`);
  if (c.share.sugar) bits.push(`${w.sf} ${w.sf === 1 ? 'süßfreier Tag' : 'süßfreie Tage'}`);
  if (w.streak) bits.push(`${w.streak} ${w.streak === 1 ? 'Woche' : 'Wochen'} in Folge`);
  const txt = `${gen(n)} Comeback-Woche (KW ${isoWeek(new Date())}): ${bits.join(' · ')}.\nÖffne den Link, dann bin ich in deiner Crew – und schick mir deinen Stand zurück:\n${crewLink()}`;
  shareOrCopy(txt);
  const wk = weekKey(new Date());
  if (crewDoc().last !== wk) editCrew(cd => { cd.last = wk; for (const k of Object.keys(cd.fire)) if (cd.fire[k] !== wk) delete cd.fire[k]; });
}

function toggleFire(id) {
  const wk = weekKey(new Date()), on = !fired(id);
  editCrew(cd => { if (on) { cd.fire[id] = wk; cd.fl[id + '|' + wk] = 1; } else { delete cd.fire[id]; delete cd.fl[id + '|' + wk]; } });
  if (on && S.ready) toast('Feuer gegeben! Es kommt an, sobald du deinen Stand schickst.', { label: 'Jetzt schicken', fn: shareCrew });
}

// Sheets
// next: 'crew' oder 'fam' – wohin es nach dem Namen weitergeht
function nameSheet(next = 'crew') {
  const fam = next !== 'crew', only = next === 'famname';
  return `<div class="sheet-head"><h2>${fam ? 'Wie heißt du?' : 'Wie heißt du in der Crew?'}</h2>${closeBtn()}</div>
   <p class="mut">Vorname oder Spitzname – ${fam ? 'so sieht deine Familie, von wem der Plan kommt' : 'so erkennen dich deine Freunde'}.</p>
   <form class="stack" data-form="crew-name" data-next="${only ? 'famname' : fam ? 'fam' : 'crew'}"><input id="crewName" maxlength="24" autocomplete="nickname" placeholder="z. B. Alex" value="${esc(cfg().nick)}" aria-label="Dein Name"><button class="btn hot">${ic('send')} ${only ? 'Speichern' : fam ? 'Weiter und Plan schicken' : 'Weiter und Stand schicken'}</button></form>`;
}
function pasteSheet() {
  return `<div class="sheet-head"><h2>Link einfügen</h2>${closeBtn()}</div>
   <p class="mut">Hat dir jemand seinen Crew-Stand oder euren Familienplan geschickt? Kopier den Link aus der Nachricht und füg ihn hier ein. Das brauchst du vor allem, wenn du die App vom Home-Bildschirm nutzt.</p>
   <form class="stack" data-form="crew-paste"><textarea id="crewIn" style="min-height:110px" placeholder="https://…#c=… oder https://…#h=…" aria-label="Link"></textarea><button class="btn hot">Übernehmen</button></form>`;
}
// Crew- oder Familien-Link
// Crew-, Familien- oder Geräte-Link (auch der nackte Geräte-Code geht)
function importLink(raw) {
  const s = String(raw || '').trim();
  if (/#k=/.test(s) || (s.length <= 40 && akNorm(s))) return acctLinkOpen(s);
  return /#h=|^[zj][A-Za-z0-9_-]{40,}$/.test(s) ? famImport(s) : crewImport(s);
}
function crewWelcome() {
  const L = S.crewLast, f = L && crewDoc().f?.[L.id];
  if (!f) return `<div class="sheet-head"><h2>Crew</h2>${closeBtn()}</div><p class="mut">Dieser Eintrag ist nicht mehr da.</p>`;
  const c = cfg(), cur = f.wk === weekKey(new Date()), firedMe = cur && !!c.cid && f.f.includes(c.cid);
  const head = L.older ? `Du hast schon einen neueren Stand von ${f.n}` : L.same ? `${f.n} ist schon in deiner Crew` : L.isNew ? `${f.n} ist jetzt in deiner Crew` : `Neuer Stand von ${f.n}`;
  return `<div class="sheet-head"><h2>${esc(head)}</h2>${closeBtn()}</div>
   <div class="row nw" style="gap:14px">${avF(f.id, f.n)}<div><b>${esc(f.n)}</b><br><span class="mut small">Level ${fmt(f.lvl, 0)} · Stand: ${ago(f.t)}</span></div></div>
   <div class="kv">${cur ? `<div><span class="num">${fmt(f.wo, 0)}/${fmt(f.goal, 0)}</span>Trainings diese Woche</div>${f.sf != null ? `<div><span class="num">${fmt(f.sf, 0)}</span>süßfreie Tage</div>` : ''}` : `<div><span class="num">${fmt(f.tot, 0)}</span>Trainings insgesamt</div>`}<div><span class="num">${fmt(f.streak, 0)}</span>Wochen in Folge</div></div>
   ${firedMe ? `<p class="note">${ic('flame', 'sm')} ${esc(f.n)} feuert dich an!</p>` : ''}
   ${c.onboarded
     ? `<p>Schick ${esc(f.n)} deinen Stand zurück – dann seht ihr euch gegenseitig in der Rangliste.</p>
        <div class="row"><button class="btn hot" data-act="crew-share">${ic('send')} Meinen Stand schicken</button><button class="fire ${fired(f.id) ? 'on' : ''}" data-act="crew-fire" data-id="${esc(f.id)}" aria-pressed="${fired(f.id)}">${ic('flame', 'sm')} ${fired(f.id) ? 'Feuer gegeben' : 'Feuer geben'}</button></div>`
     : `<div class="card hotcard"><b class="kicker">${CLAIM}</b><p>${esc(f.n)} nutzt Comeback-Plan: Wochenplan mit schnellen Gerichten, Einkaufsliste, ein sanftes Süß-Budget und Training mit Levels. Kostenlos und ohne Anmeldung.</p><div><button class="btn hot" data-act="crew-start">Selbst starten – dauert 30 Sekunden</button></div></div>`}
   <p class="mut small">Nutzt du die App vom Home-Bildschirm? Dann kopier den Link und füge ihn dort unter Crew → „Link einfügen“ ein.</p>`;
}
const feedPost = (id, n, r, me) => `<div class="post">${avF(id, n)}<div class="body"><div><b>${esc(me ? 'Du' : n)}</b> ${r.a === 'Laufen' ? `${me ? 'warst' : 'war'} <b>laufen</b>` : `${me ? 'hast' : 'hat'} <b>${esc(r.a)}</b> trainiert`}</div><span class="mut small">${esc(r.b)}</span>${r.pr?.length ? `<br><span class="sug">${ic('star', 'sm')} Rekord: ${r.pr.map(esc).join(', ')}</span>` : ''}${r.t ? `<div class="mut small" style="margin-top:6px">${ago(r.t)}</div>` : ''}</div></div>`;
function friendSheet(id) {
  const f = crewDoc().f?.[id];
  if (!f) return `<div class="sheet-head"><h2>Nicht mehr in der Crew</h2>${closeBtn()}</div>`;
  const cur = f.wk === weekKey(new Date()), on = fired(f.id);
  return `<div class="sheet-head">${avF(f.id, f.n)}<h2>${esc(f.n)}</h2>${closeBtn()}</div>
   <p class="mut">Level ${fmt(f.lvl, 0)} · Stand: ${ago(f.t)}${cur ? '' : ' · noch kein Stand für diese Woche'}</p>
   <div class="kv">${cur ? `<div><span class="num">${fmt(f.wo, 0)}/${fmt(f.goal, 0)}</span>Trainings diese Woche</div>${f.sf != null ? `<div><span class="num">${fmt(f.sf, 0)}</span>süßfreie Tage</div>` : ''}<div><span class="num">${fmt(f.xpw, 0)}</span>XP diese Woche</div>${f.km ? `<div><span class="num">${fmt(f.km, 1)}</span>km gelaufen</div>` : ''}` : ''}<div><span class="num">${fmt(f.streak, 0)}</span>Wochen in Folge</div><div><span class="num">${fmt(f.tot, 0)}</span>Trainings insgesamt</div>${f.lost ? `<div><span class="num">−${fmt(f.lost)}</span>kg seit Start</div>` : ''}</div>
   ${f.r.length ? `<div class="feed">${f.r.map(r => feedPost(f.id, f.n, r)).join('')}</div>` : ''}
   <div class="row"><button class="fire ${on ? 'on' : ''}" data-act="crew-fire" data-id="${esc(f.id)}" aria-pressed="${on}">${ic('flame', 'sm')} ${on ? 'Feuer gegeben' : 'Feuer geben'}</button><span class="sp"></span>
   ${S.confirmDel === 'crew:' + f.id ? `<button class="btn hot" data-act="crew-del-yes" data-id="${esc(f.id)}">Wirklich entfernen</button>` : `<button class="btn ghost" data-act="crew-del" data-id="${esc(f.id)}">${ic('trash')} Aus Crew entfernen</button>`}</div>`;
}

// Crew-Ansicht ohne Server
function crewLocalView() {
  const c = cfg(), wk = weekKey(new Date()), me = myWeek(), fs = friends().sort((a, b) => b.t - a.t), myId = c.cid || 'me';
  const firedBy = fs.filter(f => f.wk === wk && !!c.cid && f.f.includes(c.cid));
  const rows = [{ id: myId, n: c.nick || 'Du', me: true, goal: me.goal, wo: me.wo, vol: me.vol, sf: c.share.sugar ? me.sf : null, xpw: me.xpw, streak: me.streak, lvl: me.lvl },
    ...fs.map(f => ({ ...f, stale: f.wk !== wk }))];
  const val = (r, k) => (k === 'streak' ? +r.streak || 0 : r.stale ? 0 : +r[k] || 0);
  const ch = CH[isoWeek(new Date()) % CH.length], target = Math.max(1, ch.target(rows)), sum = rows.reduce((a, r) => a + val(r, ch.k), 0);
  const seg = rows.map(r => { const v = val(r, ch.k); return v ? `<i style="width:${Math.min(100, (v / target) * 100)}%;background:${crewCol(r.id)};border-radius:0"></i>` : ''; }).join('');
  const k = LB.some(x => x[0] === S.lb) ? S.lb : 'wo', unit = { wo: '', vol: ' kg', sf: ' T.', xpw: ' XP', streak: ' Wo.' }[k];
  const lb = rows.filter(r => !(k === 'sf' && r.sf == null)).map(r => [r, val(r, k)]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...lb.map(x => x[1]));
  const feed = [...fs.flatMap(f => f.r.map(r => ({ ...r, id: f.id, n: f.n }))),
    ...stats().wos.slice(-5).map(w => ({ a: isRun(w) ? 'Laufen' : w.name, t: w.t1 || w.t0, b: woLine(w), pr: (w.prs || []).slice(0, 3), id: myId, n: c.nick || 'Du', me: true }))]
    .sort((a, b) => b.t - a.t).slice(0, 12);
  return `<section class="band"><div class="wrap stack" style="gap:14px">
    <h1>Deine Crew</h1>
    ${fs.length ? `<p class="mut">${fs.length + 1} dabei · Wochen-Challenge bis Sonntag</p>
    <div class="row" style="align-items:end"><h2 style="flex:1">${ch.t(target)}</h2><span class="num" style="font-size:44px">${fmt(sum, 0)}/${fmt(target, 0)}</span></div>
    <div class="bar" style="height:16px;display:flex">${seg}</div>
    <div class="row small">${rows.map(r => `<span class="row nw" style="gap:6px"><span style="width:12px;height:12px;border-radius:50%;background:${crewCol(r.id)}"></span>${esc(r.me ? 'Du' : r.n)}: ${fmt(val(r, ch.k), 0)}</span>`).join('')}</div>`
    : `<p class="mut">Zusammen dranbleiben ist leichter. Schick deinen Wochenstand an Freunde – wer den Link öffnet, hat dich in seiner Crew und schickt seinen Stand zurück.</p>`}
    ${firedBy.length ? `<p class="fired">${ic('flame', 'sm')} ${firedBy.map(f => esc(f.n)).join(', ')} ${firedBy.length === 1 ? 'feuert' : 'feuern'} dich diese Woche an!</p>` : ''}
    <div class="row"><button class="btn hot big" data-act="crew-share">${ic('send')} Meinen Stand schicken</button><button class="btn ghost" data-act="crew-card">${ic('image')} Als Bild</button><button class="btn ghost" data-act="crew-paste">${ic('link')} Link einfügen</button></div>
  </div></section>
  <section class="sec"><div class="wrap grid" style="align-items:start">
    ${fs.length ? `<div class="card"><h3>Rangliste dieser Woche</h3><div class="chips">${LB.map(([kk, l]) => `<button class="chip" data-act="lb" data-k="${kk}" aria-pressed="${k === kk}">${l}</button>`).join('')}</div>
      <div class="lb">${lb.map(([r, v], i) => `<div class="r"><span class="pos">${i + 1}</span>${avF(r.id, r.n)}<div><b>${esc(r.me ? 'Du' : r.n)}</b><span class="mut small"> · Level ${fmt(r.lvl, 0)}${r.stale && k !== 'streak' ? ' · noch kein Stand diese Woche' : ''}</span><div class="bar ${r.me ? 'hot' : ''}"><i style="width:${(v / max) * 100}%"></i></div></div><b class="num" style="font-size:22px">${fmt(v, 0)}${unit}</b></div>`).join('')}</div></div>
    <div class="card"><h3>Mitglieder</h3><div>${fs.map(f => `<button class="hist" data-act="crew-friend" data-id="${esc(f.id)}">${avF(f.id, f.n)}<span style="flex:1"><b>${esc(f.n)}</b><br><span class="mut small">${f.wk === wk ? `${fmt(f.wo, 0)}/${fmt(f.goal, 0)} Trainings` : 'noch kein Stand diese Woche'} · Stand: ${ago(f.t)}</span></span>${fired(f.id) ? ic('flame') : ic('right')}</button>`).join('')}</div></div>` : ''}
    <div class="card"><h3>Feed</h3>${feed.length ? `<div class="feed">${feed.map(p => feedPost(p.id, p.n, p, p.me)).join('')}</div>` : '<p class="mut">Hier erscheinen eure Trainings, sobald ihr eure Stände austauscht.</p>'}</div>
    <div class="card"><h3>So funktioniert's</h3><ol class="steps"><li>Tippe auf <b>Meinen Stand schicken</b> und teile den Link, zum Beispiel in eurer WhatsApp-Gruppe.</li><li>Wer den Link öffnet, hat dich in seiner Crew – und schickt seinen Stand zurück.</li><li>Am besten jeden Sonntag neu schicken, dann bleibt die Rangliste aktuell. Feuer, das du gibst, reist mit deinem nächsten Link.</li></ol>
      <p class="mut small">Es gibt keinen Server: Dein Stand steckt komplett im Link. Darin stehen nur Name, Trainings, Serie, Level und – wenn du willst – süßfreie Tage und abgenommene Kilos.</p></div>
    <div class="card"><h3>Was ich teile</h3>
      <label class="f">Mein Name in der Crew<input id="set-nick" data-set="nick" value="${esc(c.nick)}" maxlength="24" placeholder="z. B. Alex"></label>
      <label class="check"><input type="checkbox" id="shSugar" data-share="sugar" ${c.share.sugar ? 'checked' : ''}> Süßfreie Tage zeigen</label>
      <label class="check"><input type="checkbox" id="shWeight" data-share="weight" ${c.share.weight ? 'checked' : ''}> Abgenommene Kilos zeigen</label>
      <p class="mut small">Essensplan, Einkaufsliste, Gewicht und Süßigkeiten-Zahlen stehen nie im Crew-Link.</p></div>
  </div></section>`;
}

// Hinweis auf Heute: Crew-Stand und Erinnerung ans Teilen zum Wochenende
function crewNudge() {
  if (!cfg().onboarded) return '';
  const wk = weekKey(new Date()), d = dow(new Date()), fs = friends(), due = crewDoc().last !== wk && d >= 4;
  if (!fs.length && !due) return '';
  const cur = fs.filter(f => f.wk === wk).sort((a, b) => b.wo - a.wo).slice(0, 3);
  return `<div class="card"><div class="row"><h3>Crew</h3><span class="sp"></span><a class="btn ghost" href="#crew">Ansehen</a></div>
   ${cur.length ? `<div class="stack">${cur.map(f => `<div class="row nw">${avF(f.id, f.n)}<span style="flex:1"><b>${esc(f.n)}</b><br><span class="mut small">${fmt(f.wo, 0)}/${fmt(f.goal, 0)} Trainings${f.sf != null ? ` · ${fmt(f.sf, 0)} süßfrei` : ''}</span></span></div>`).join('')}</div>` : fs.length ? '<p class="mut">Von deiner Crew gibt es diese Woche noch keinen neuen Stand.</p>' : ''}
   ${due ? `<p class="mut">${d >= 5 ? 'Wochenende – Zeit für deinen Wochenstand.' : 'Die Woche ist fast rum.'} Schick deiner Crew, wie es läuft${fs.length ? '' : ', oder lade jemanden ein, der mitmacht'}.</p>
   <div class="row"><button class="btn hot" data-act="crew-share">${ic('send')} Stand schicken</button><button class="btn ghost" data-act="crew-card">${ic('image')} Als Bild</button></div>` : ''}</div>`;
}

// Wochenkarte als Bild (1080 × 1350, passt für Feed und Story)
function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
async function weekCardBlob() {
  const c = cfg(), w = myWeek();
  try { await Promise.all([document.fonts.load('800 120px Manrope'), document.fonts.load('600 40px Manrope')]); } catch (e) { /* Ersatzschrift */ }
  const W = 1080, H = 1350, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), F = (wt, s) => `${wt} ${s}px Manrope, system-ui, sans-serif`;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f1226'); bg.addColorStop(1, '#232a55');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const gl = g.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, 620);
  gl.addColorStop(0, 'rgba(229,72,42,.25)'); gl.addColorStop(1, 'rgba(229,72,42,0)');
  g.fillStyle = gl; g.fillRect(0, 0, W, H);
  // Kopf
  g.lineCap = 'round'; g.lineWidth = 9;
  g.strokeStyle = '#ffffff'; g.beginPath(); g.arc(110, 110, 32, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#e5482a'; g.beginPath(); g.arc(110, 110, 32, -Math.PI / 2, 0); g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = F(800, 46); g.fillText('Comeback', 166, 112);
  g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.7)'; g.font = F(600, 32); g.fillText(weekLabel(w.wk), W - 76, 112);
  const nick = String(c.nick || '').trim();
  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = F(800, 70); g.fillText(nick ? `${gen(nick)} Woche` : 'Meine Woche', 76, 240);
  // Ring
  const cx = W / 2, cy = 545, R = 205, p = Math.min(1, w.wo / Math.max(1, w.goal));
  g.lineWidth = 34; g.strokeStyle = 'rgba(255,255,255,.13)'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
  if (p > 0) { g.strokeStyle = '#ff6a4d'; g.beginPath(); g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); g.stroke(); }
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = F(800, 150); g.fillText(`${w.wo}/${w.goal}`, cx, cy - 8);
  g.font = F(600, 38); g.fillStyle = '#ff9a85'; g.fillText(w.wo >= w.goal ? 'Wochenziel geschafft!' : 'Trainings', cx, cy + 92);
  // Kacheln
  // Erfolge zuerst, Nullen nur als Lückenfüller
  const cand = [c.share.sugar && [w.sf, w.sf === 1 ? 'süßfreier Tag' : 'süßfreie Tage'], [w.crave, '× Heißhunger besiegt'],
    [w.streak, w.streak === 1 ? 'Woche in Folge' : 'Wochen in Folge'], [w.xpw, 'XP diese Woche'], [w.tot, w.tot === 1 ? 'Training insgesamt' : 'Trainings insgesamt']].filter(Boolean);
  const tiles = [...cand.filter(x => x[0] > 0), ...cand.filter(x => !(x[0] > 0))].slice(0, 3).map(([v, l]) => [fmt(v, 0), l]);
  tiles.push([`Level ${w.lvl}`, levelTitle(w.lvl)]);
  tiles.forEach(([v, l], i) => {
    const x = 76 + (i % 2) * 474, y = 815 + Math.floor(i / 2) * 186, tw = 454, th = 166;
    g.fillStyle = 'rgba(255,255,255,.07)'; rrect(g, x, y, tw, th, 28); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; g.stroke();
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = F(800, 66); g.fillText(v, x + 32, y + 64);
    g.fillStyle = 'rgba(255,255,255,.72)'; g.font = F(600, 30); g.fillText(l, x + 32, y + 124);
  });
  // Fuß
  g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = F(800, 40); g.fillText(CLAIM, 76, 1238);
  g.fillStyle = 'rgba(255,255,255,.6)'; g.font = F(600, 28); g.fillText((location.host + location.pathname).replace(/index\.html$/, ''), 76, 1290);
  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('kein Bild'))), 'image/png'));
}
async function openCard() {
  const loading = () => `<div class="sheet-head"><h2>Deine Woche als Bild</h2>${closeBtn()}</div><p class="mut">Bild wird erstellt …</p>`;
  openSheet(loading);
  let blob = null;
  try { blob = await weekCardBlob(); } catch (e) { blob = null; }
  if (S.sheet !== loading) return;
  if (!blob) { closeSheet(); toast('Das Bild konnte nicht erstellt werden.'); return; }
  if (S.card?.url) URL.revokeObjectURL(S.card.url);
  const name = `comeback-kw${isoWeek(new Date())}.png`;
  let file = null;
  try { file = new File([blob], name, { type: 'image/png' }); } catch (e) { file = null; }
  S.card = { url: URL.createObjectURL(blob), file, name };
  openSheet(cardSheet);
}
function cardSheet() {
  const k = S.card;
  if (!k) return '';
  let canFiles = false;
  try { canFiles = !!(k.file && navigator.canShare && navigator.canShare({ files: [k.file] })); } catch (e) { canFiles = false; }
  return `<div class="sheet-head"><h2>Deine Woche als Bild</h2>${closeBtn()}</div>
   <img class="weekcard" src="${k.url}" alt="Wochenkarte mit Trainings, süßfreien Tagen, Serie und Level">
   <div class="row">${canFiles ? `<button class="btn hot" data-act="card-share">${ic('send')} Teilen</button>` : ''}<a class="btn ${canFiles ? 'ghost' : 'hot'}" href="${k.url}" download="${k.name}">Bild speichern</a></div>
   <p class="mut small">Für die Instagram-Story oder eure Gruppe. Am Handy kannst du das Bild auch lange drücken und sichern.</p>`;
}

// Persönliche Heißhunger-Zeit
function peakHour() {
  const h = stats().hours, tot = Object.values(h).reduce((a, n) => a + n, 0);
  if (tot < 4) return null;
  let best = -1, bh = null;
  for (let i = 0; i < 24; i++) { const v = (h[i] || 0) + (h[(i + 1) % 24] || 0); if (v > best) { best = v; bh = i; } }
  return bh;
}
const peakTxt = h => `${h} und ${(h + 2) % 24} Uhr`;
function craveTimeCard() {
  const h = peakHour();
  if (h == null) return '';
  const now = new Date().getHours();
  if (!((h - now + 24) % 24 <= 1 || (now - h + 24) % 24 <= 1)) return '';
  const r = nextSnack();
  return `<div class="card hotcard"><h3>Gleich kommt deine Heißhunger-Zeit</h3><p>Meist wird es zwischen ${peakTxt(h)} schwer. Jetzt vorbeugen ist leichter als später widerstehen:</p>
   <ol class="steps"><li>${r ? `Snack bereitstellen: <b>${esc(r.n)}</b>` : 'Einen Snack aus deinem Plan bereitstellen.'}</li><li>Ein großes Glas Wasser oder einen Tee trinken.</li><li>Süßes außer Sichtweite räumen.</li></ol>
   <div class="row"><button class="btn white" data-act="sos">${ic('shield')} Heißhunger-Hilfe</button><button class="btn ghost" data-act="remind">${ic('bell')} Erinnerung einrichten</button></div></div>`;
}
function craveHoursHtml(st) {
  const B = [['Morgens', 6, 10], ['Mittags', 10, 14], ['Nachmittags', 14, 18], ['Abends', 18, 21], ['Spätabends', 21, 24], ['Nachts', 0, 6]];
  const v = B.map(([l, a, b]) => { let n = 0; for (let i = a; i < b; i++) n += st.hours[i] || 0; return [l, n]; });
  const tot = v.reduce((a, x) => a + x[1], 0), max = Math.max(1, ...v.map(x => x[1])), h = peakHour();
  if (!tot) return '<h3>Deine Heißhunger-Zeit</h3><p class="mut">Sobald du Süßes einträgst oder die Heißhunger-Hilfe nutzt, siehst du hier, zu welcher Tageszeit es dich am meisten erwischt.</p>';
  return `<h3>Deine Heißhunger-Zeit</h3><div class="bars">${v.map(([l, n]) => `<div class="brow"><span>${l}</span><div class="bar hot"><i style="width:${(n / max) * 100}%"></i></div><span class="v">${n}×</span></div>`).join('')}</div>
   <p class="mut small">${h != null ? `Am häufigsten zwischen ${peakTxt(h)}. Kurz vorher zeigt dir „Heute“ einen Plan.` : 'Noch zu wenige Einträge für ein Muster – ab 4 Einträgen zeigt die App deine kritische Zeit.'}</p>`;
}

// Erinnerungen über eine Kalenderdatei (ohne Server, ohne Push)
function remindSheet() {
  const c = cfg(), h = peakHour(), swDef = h != null ? `${pad((h + 23) % 24)}:45` : '20:30';
  return `<div class="sheet-head"><h2>Erinnerungen</h2>${closeBtn()}</div>
   <p class="mut">Die App erinnert dich über deinen Kalender – ganz ohne Konto oder Server. Du bekommst eine Kalenderdatei, die du einmal öffnest und hinzufügst.</p>
   <label class="check"><input type="checkbox" id="rmTr" checked> Trainingstage (${c.days.map(i => WD[i]).join(', ') || 'keine gewählt'})</label>
   <label class="f">Uhrzeit fürs Training<input type="time" id="rmTrT" value="${esc(c.rmTr || '18:00')}"></label>
   <label class="check"><input type="checkbox" id="rmSw" checked> Täglich kurz vor deiner Heißhunger-Zeit</label>
   <label class="f">Uhrzeit<input type="time" id="rmSwT" value="${esc(c.rmSw || swDef)}"></label>
   ${h != null ? `<p class="note">Dein Heißhunger kommt meist zwischen ${peakTxt(h)}. Die Erinnerung kommt kurz davor.</p>` : ''}
   <label class="check"><input type="checkbox" id="rmWk" checked> Sonntags um 19 Uhr: Wochenstand an die Crew schicken</label>
   <button class="btn hot" data-act="remind-go">${ic('calendar')} Kalenderdatei erstellen</button>
   <p class="mut small">iPhone: Datei öffnen und „Alle hinzufügen“ tippen. Android: Datei antippen und mit deiner Kalender-App öffnen.</p>`;
}
const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
function icsFold(l) { const out = []; while (l.length > 73) { out.push(l.slice(0, 73)); l = ' ' + l.slice(73); } out.push(l); return out.join('\r\n'); }
function buildIcs(o) {
  const now = new Date(), stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), url = appUrl();
  const BY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  const next = days => { for (let i = 0; i < 7; i++) { const d = addDays(now, i); if (days.includes(dow(d))) return d; } return now; };
  const dt = (d, t) => `${ymd(d).replace(/-/g, '')}T${t.replace(':', '')}00`;
  const ev = (uid, d, t, rule, sum, desc) => ['BEGIN:VEVENT', `UID:${uid}-${o.id}@comeback-plan`, `DTSTAMP:${stamp}`, `DTSTART:${dt(d, t)}`, 'DURATION:PT15M', `RRULE:${rule}`,
    `SUMMARY:${icsEsc(sum)}`, `DESCRIPTION:${icsEsc(desc + (url ? '\n' + url : ''))}`, ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(sum)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'];
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Comeback-Plan//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  if (o.tr && o.days.length) L.push(...ev('training', next(o.days), o.trT, `FREQ=WEEKLY;BYDAY=${o.days.map(i => BY[i]).join(',')}`, 'Training – Comeback-Plan', 'Heute ist Trainingstag. Tasche packen und los. Auch 20 Minuten zuhause zählen.'));
  if (o.sw) L.push(...ev('heisshunger', now, o.swT, 'FREQ=DAILY', 'Gleich kommt deine Heißhunger-Zeit', 'Snack bereitstellen, Wasser oder Tee trinken, Süßes außer Sichtweite räumen. Wenn es hart wird: Heißhunger-Hilfe in der App.'));
  if (o.wk) L.push(...ev('crew', next([6]), '19:00', 'FREQ=WEEKLY;BYDAY=SU', 'Wochenstand an die Crew schicken', 'Kurz in die App und deinen Stand an die Crew schicken.'));
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}
function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Datenschutz und Hinweise
function privacySheet() {
  return `<div class="sheet-head"><h2>Datenschutz & Hinweise</h2>${closeBtn()}</div>
   <p><b>Kurz gesagt:</b> kein Konto nötig, keine E-Mail, keine Werbung, kein Tracking.</p>
   <p>Alles, was du einträgst, liegt im Speicher dieses Browsers auf diesem Gerät. Die App lädt keine fremden Skripte oder Schriften.${syncReady() ? ' Einen Server nutzt sie nur für den Live-Abgleich von Familienplänen und – wenn du es einschaltest – zwischen deinen eigenen Geräten. Siehe unten.' : ' Sie hat keinen eigenen Server.'}</p>
   <p>Die Seite wird über GitHub Pages ausgeliefert. Wie bei jeder Website verarbeitet der Anbieter dabei technisch notwendige Daten wie deine IP-Adresse.</p>
   <p><b>Crew-Links:</b> Wenn du deinen Stand schickst, stecken Name, Trainingszahlen, gelaufene Kilometer, Serie, Level und – falls eingeschaltet – süßfreie Tage und abgenommene Kilos im Link.</p>
   <p><b>Laufen mit GPS:</b> Den Standort fragt die App nur während eines Laufs ab. Die Strecke bleibt auf diesem Gerät und wird nirgends hingeschickt – auch nicht in Crew-Links. Die Skizze zeichnet die App selbst, ohne Kartendienst.</p>
   <p><b>Familien-Links:</b> Darin stecken dein Name, euer Wochenplan, die Einkaufsliste, Personenzahl, Ernährung und deine ausgeschlossenen Zutaten (damit der gemeinsame Plan passt) – keine Süßigkeiten, kein Gewicht, kein Training.</p>
   ${syncReady() ? '<p><b>Live-Abgleich in der Familie:</b> Sobald ihr einen Familienplan teilt, liegt euer gemeinsamer Stand (Wochenplan, Einkaufsliste, Personen, Ernährung, Vornamen) auf einem Server von Supabase. Er wird vorher auf deinem Gerät verschlüsselt (AES-GCM); den Schlüssel gibt es nur im Familienlink, nicht auf dem Server. Wenn du den Familienplan verlässt oder hier alles löschst, wird auch dein Eintrag dort gelöscht.</p>' : ''}
   ${syncReady() ? '<p><b>Auf mehreren Geräten:</b> Erstellst du unter „Ich“ einen Geräte-Code, liegen deine Einträge (Trainings, Läufe samt GPS-Strecke, Gewicht, Süßes, Pläne, Crew, Einstellungen) zusätzlich auf dem Supabase-Server – jeder Eintrag einzeln auf deinem Gerät verschlüsselt (AES-GCM). Der Schlüssel ist dein Code; der Server kennt ihn nicht und sieht weder Inhalte noch, um welche Art Eintrag es sich handelt. „Konto löschen“ entfernt alles dort.</p>' : ''}
   <p>Wer einen Link oder deinen Geräte-Code hat, kann die Daten darin lesen. Teile Links nur mit Leuten, denen du vertraust – den Geräte-Code mit niemandem.</p>
   <p><b>Gesundheit:</b> Die App ersetzt keine ärztliche oder ernährungsmedizinische Beratung. Nährwerte sind grobe Richtwerte. Bei Vorerkrankungen bitte vor dem Trainingsstart ärztlich abklären lassen.</p>
   ${S.confirmWipe
     ? `<div class="note"><b>Wirklich alles löschen?</b> Trainings, Pläne, Crew, Familie und Einstellungen auf diesem Gerät sind danach weg. ${acctOn() ? 'Das Gerät wird dabei abgemeldet – dein Konto und deine anderen Geräte bleiben, wie sie sind.' : 'Sichere sie vorher mit „Daten sichern“.'}<div class="row" style="margin-top:12px"><button class="btn hot" data-act="wipe-yes">Ja, alles löschen</button><button class="btn ghost" data-act="wipe-no">Abbrechen</button></div></div>`
     : `<div><button class="btn ghost" data-act="wipe">${ic('trash')} Alle Daten auf diesem Gerät löschen</button></div>`}`;
}
function wipeLocal() {
  // Mit Konto teilen sich deine Geräte die Familien-Zeile – dann nur dieses Gerät abmelden, nicht die Familie verlassen
  if (acctOn()) { acctDrop(); famStop(); } else famLeave(); // sonst auch die eigene Zeile im Live-Abgleich löschen
  try { Object.keys(localStorage).filter(k => k.startsWith(LS)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* kein Speicher */ }
  for (const k of Object.keys(timers)) { clearTimeout(timers[k]); delete timers[k]; }
  for (const k of Object.keys(latest)) delete latest[k];
  runHalt();
  S.docs = {}; S.active = null; S.run = null; S.rest = null; S.confirmWipe = false; S.prev = null;
  hideRest(); closeSheet(); go('heute'); changed();
  toast('Alle Daten auf diesem Gerät wurden gelöscht.');
}
