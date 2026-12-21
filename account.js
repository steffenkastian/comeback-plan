'use strict';
// Konto ohne E-Mail: Ein persönlicher Code verbindet deine Geräte. Ende-zu-Ende-verschlüsselt über Supabase
// (Tabellen und Funktionen in supabase/setup.sql, Abschnitt "Konto").
//
// Code ak: 24 Zeichen aus 31 gut lesbaren Zeichen (rund 119 Bit Zufall). Daraus per SHA-256:
//   uid = Konto-ID, tok = Berechtigung (der Server speichert nur dessen Hash), key = AES-GCM-Schlüssel,
//   did = Zeilen-ID je Eintrag – der Server sieht nicht einmal, ob eine Zeile ein Training oder ein Tag ist.
// Jeder Eintrag liegt als eigene verschlüsselte Zeile: { id, u, d }, d = null heißt gelöscht.
// Abgleich: Was sich hier seit dem letzten Abgleich nicht geändert hat, übernimmt den Stand vom Server.
// Haben sich beide Seiten geändert, werden Tage (Süßes, Gewicht …) und die Crew zusammengeführt, sonst gewinnt die neuere Änderung.
// Beim ersten Anmelden eines Geräts gewinnt das Konto – nur Tage, Trainings und Crew werden zusammengelegt.

const AK_ABC = 'abcdefghjkmnpqrstuvwxyz23456789', AK_LEN = 24;
const AK_RE = /^[abcdefghjkmnpqrstuvwxyz23456789]{24}$/;
const ACCT_RE = /^(settings$|crew$|shop$|fam$|w-|m-|wo-|p-|x-)/;
const FAM_LOCAL = ['since', 'seen', 'ps', 'pushed', 'got']; // Abgleich-Stand des Familienplans: gehört zum Gerät
const ACCT_POLL = 30000, ACCT_PAGE = 900;
const KEEP = Symbol('lokal');
S.acct = null; S.acctSt = { st: '', t: 0, err: '' }; S.acctUi = '';

// Code: zufällig, ohne Verzerrung (248 = 8 × 31)
function akNew() {
  const out = [], buf = new Uint8Array(48);
  while (out.length < AK_LEN) { crypto.getRandomValues(buf); for (const b of buf) if (b < 248 && out.length < AK_LEN) out.push(AK_ABC[b % 31]); }
  return out.join('');
}
// Eingabe säubern: Bindestriche, Leerzeichen und Großschreibung egal, auch ein ganzer Link geht
const akNorm = s => { const m = String(s || '').match(/#k=([A-Za-z0-9-]+)/); const t = (m ? m[1] : String(s || '')).toLowerCase().replace(/[^a-z0-9]/g, ''); return AK_RE.test(t) ? t : ''; };
const akShow = ak => ak.match(/.{4}/g).join('-');
const acctOn = () => !!(S.acct && AK_RE.test(S.acct.ak || ''));
const acctLive = () => acctOn() && syncReady();
const acctLink = ak => appUrl() + '#k=' + akShow(ak);

let acctK = null;
function acctIds(ak) {
  if (!acctK || acctK.ak !== ak) {
    const p = (async () => {
      const H = async s => hexOf(await crypto.subtle.digest('SHA-256', utf8(s)));
      const uid = (await H('comeback-acct-id:' + ak)).slice(0, 32), tok = await H('comeback-acct-tok:' + ak);
      const key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', utf8('comeback-acct-key:' + ak)), 'AES-GCM', false, ['encrypt', 'decrypt']);
      return { uid, tok, key, dids: {} };
    })();
    acctK = { ak, p };
    p.catch(() => { if (acctK && acctK.p === p) acctK = null; });
  }
  return acctK.p;
}
async function docDid(ak, ids, id) {
  return ids.dids[id] || (ids.dids[id] = hexOf(await crypto.subtle.digest('SHA-256', utf8('comeback-doc:' + ak + ':' + id))).slice(0, 32));
}

// Gespeichert unter comeback:v1:acct – nie in S.docs, also auch nicht in "Daten sichern"
function acctLoad() {
  const a = S.docs.acct;
  delete S.docs.acct;
  S.acct = a && typeof a === 'object' && AK_RE.test(String(a.ak || '')) ? { ak: a.ak, since: String(a.since || ''), h: a.h && typeof a.h === 'object' && !Array.isArray(a.h) ? a.h : {}, t: +a.t || 0, at: +a.at || 0 } : null;
}
const acctSave = () => queue('acct', S.acct ? { ak: S.acct.ak, since: S.acct.since, h: S.acct.h, t: S.acct.t, at: S.acct.at } : null, 300);

// Was abgeglichen wird: ohne Zeitstempel und ohne den Familien-Abgleichstand des Geräts
const acctDocOk = (id, d) => ACCT_RE.test(id) && !!d && typeof d === 'object' && !Array.isArray(d);
function acctForm(id, d) {
  const f = { ...d };
  delete f.u;
  if (id === 'fam') for (const k of FAM_LOCAL) delete f[k];
  return f;
}
const acctHash = f => { const s = JSON.stringify(f); return hash(s).toString(36) + '.' + s.length; };

// Status für die Anzeige
function setAcct(st, err = '') {
  const before = S.acctSt.st + '|' + S.acctSt.err;
  S.acctSt = { st, err, t: st === 'ok' ? Date.now() : S.acctSt.t };
  if (st === 'ok' && S.acct) { S.acct.t = Date.now(); acctSave(); }
  if (S.ready && before !== st + '|' + err) changed(true);
}
function acctLabel() {
  const s = S.acctSt;
  if (s.st === 'off') return ['off', 'Offline – deine Änderungen werden nachgeholt'];
  if (s.st === 'err') return ['off', s.err === '54000' ? 'Dein Konto ist voll (höchstens 5000 Einträge)' : 'Abgleich klappt gerade nicht – deine Daten bleiben auf diesem Gerät gespeichert'];
  if (s.st === 'ok' || (!s.st && S.acct?.t)) return ['on', `Abgeglichen ${ago(s.t || S.acct.t)}`];
  return ['busy', 'Gleiche ab …'];
}

// Hochladen, was sich seit dem letzten Abgleich geändert hat – in Paketen
async function acctPush(a, opt = {}) {
  const ids = await acctIds(a.ak), out = [];
  for (const id of new Set([...Object.keys(S.docs), ...Object.keys(a.h)])) {
    const d = S.docs[id];
    if (acctDocOk(id, d)) { const f = acctForm(id, d), hh = acctHash(f); if (a.h[id] !== hh) out.push({ id, u: +d.u || Date.now(), d: f, hh }); }
    else if (!d && ACCT_RE.test(id) && a.h[id] && a.h[id] !== '-') out.push({ id, u: Date.now(), d: null, hh: '-' });
  }
  let i = 0, n = 0;
  while (i < out.length) {
    const part = [], body = [];
    let size = 0;
    while (i < out.length && part.length < 100 && size < 400000) {
      const x = out[i++], did = await docDid(a.ak, ids, x.id), data = await sealFam({ id: x.id, u: x.u, d: x.d }, ids.key, did);
      if (data.length > 500000) continue; // zu groß für eine Zeile (passiert praktisch nie): bleibt nur auf dem Gerät
      part.push(x); body.push({ did, data }); size += data.length;
    }
    if (!body.length) continue;
    await rpc('acct_push', { p_uid: ids.uid, p_tok: ids.tok, p_docs: body }, { timeout: 30000, keepalive: !!opt.keepalive && size < 60000 });
    if (a.dead) return n;
    for (const x of part) a.h[x.id] = x.hh;
    n += part.length;
    if (a === S.acct) acctSave();
  }
  return n;
}

// Abholen und einarbeiten. first = erstes Anmelden dieses Geräts
async function acctPull(a, first = false) {
  const ids = await acctIds(a.ak), got = [];
  let since = a.since || '', from = since || null;
  for (let page = 0; page < 20; page++) {
    const rows = await rpc('acct_pull', { p_uid: ids.uid, p_tok: ids.tok, p_since: from }, { timeout: 30000 });
    if (a.dead || !Array.isArray(rows)) return 0;
    for (const r of rows) {
      if (!r || typeof r.did !== 'string' || typeof r.updated_at !== 'string' || typeof r.data !== 'string') continue;
      if (!since || Date.parse(r.updated_at) > Date.parse(since)) since = r.updated_at;
      try {
        const o = await openFam(r.data, ids.key, r.did);
        if (!o || typeof o.id !== 'string' || o.id.length > 60 || !ACCT_RE.test(o.id) || !safeKey(o.id)) continue;
        if (await docDid(a.ak, ids, o.id) !== r.did) continue; // Zeile passt nicht zum Eintrag: nicht übernehmen
        if (o.d !== null && !(o.d && typeof o.d === 'object' && !Array.isArray(o.d))) continue;
        got.push({ id: o.id, u: Math.max(0, +o.u || 0), d: o.d });
      } catch (e) { /* nicht lesbar: überspringen */ }
    }
    // Mehr als eine Seite (großes Konto): ab der letzten Zeile weiter – der Server zieht zwei Minuten ab
    if (rows.length < ACCT_PAGE) break;
    from = new Date(Date.parse(rows[rows.length - 1].updated_at) + 120000).toISOString();
  }
  if (a.dead) return 0;
  const n = acctApply(a, got, first);
  a.since = since;
  if (a === S.acct) acctSave();
  return n;
}

// Beide Seiten haben sich geändert
function acctMerge(id, local, o, first) {
  if (!o.d) return KEEP; // anderswo gelöscht, hier bearbeitet: behalten
  if (!local) return o.d; // hier gelöscht, anderswo bearbeitet: die Bearbeitung zählt
  const L = acctForm(id, local), R = o.d, remoteWins = first || o.u >= (+local.u || 0);
  const [old, neu] = remoteWins ? [L, R] : [R, L];
  if (id.startsWith('m-')) {
    // Tage einzeln zusammenlegen, innerhalb eines Tages Feld für Feld
    const out = { ...old, ...neu, d: {} }, od = old.d || {}, nd = neu.d || {};
    for (const k of new Set([...Object.keys(od), ...Object.keys(nd)])) out.d[k] = od[k] && nd[k] ? { ...od[k], ...nd[k] } : nd[k] || od[k];
    return out;
  }
  if (id === 'crew') {
    const ob = o => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
    return { ...old, ...neu, f: { ...ob(old.f), ...ob(neu.f) }, fl: { ...ob(old.fl), ...ob(neu.fl) } };
  }
  return remoteWins ? R : KEEP;
}

function acctApply(a, got, first) {
  const c0 = cfg(), before = { cid: c0.cid || '', tok: c0.stok || '', hk: famDoc()?.hk || '' };
  let n = 0;
  for (const o of got) {
    const local = S.docs[o.id], lf = acctDocOk(o.id, local) ? acctHash(acctForm(o.id, local)) : '-', rf = o.d ? acctHash(o.d) : '-';
    if (lf === rf) { a.h[o.id] = rf; continue; }
    // Drei-Wege-Vergleich mit dem Stand des letzten Abgleichs: Ist die Server-Zeile unverändert (z. B. wegen der
    // zwei Minuten Überlappung noch einmal geliefert), gilt die Änderung hier und geht beim nächsten Upload raus
    const base = a.h[o.id] === undefined ? '-' : a.h[o.id];
    if (rf === base) continue;
    const res = lf !== base ? acctMerge(o.id, local, o, first) : o.d;
    a.h[o.id] = rf; // weicht das Ergebnis vom Server ab, lädt der nächste Abgleich es hoch
    if (res === KEEP) continue;
    if (res === null) { if (local) { delete S.docs[o.id]; queue(o.id, null); n++; } continue; }
    const keep = o.id === 'fam' && local && local.hk === res.hk ? Object.fromEntries(FAM_LOCAL.filter(k => k in local).map(k => [k, local[k]])) : {};
    S.docs[o.id] = { ...res, ...keep, u: res === o.d ? o.u : Date.now() };
    queue(o.id, S.docs[o.id]);
    n++;
  }
  if (!n) return 0;
  const c1 = cfg(), after = { cid: c1.cid || '', hk: famDoc()?.hk || '' };
  // Familienplan: Hat dieses Gerät jetzt eine andere Geräte-ID oder einen anderen Haushalt, die alte Zeile auf dem Server räumen
  if (before.hk && before.cid && (before.hk !== after.hk || before.cid !== after.cid)) famLeaveAs(before.hk, before.cid, before.tok);
  if (after.hk && before.cid !== after.cid && S.docs.fam) { S.docs.fam = { ...S.docs.fam, ps: '' }; queue('fam', S.docs.fam); }
  memo = null; S.prev = null; // Abzeichen von deinen anderen Geräten nicht noch einmal feiern
  changed(true);
  if (before.hk !== after.hk || before.cid !== after.cid) { famStop(); syncKick(); }
  return n;
}

// Ein Durchlauf: abholen (optional), dann hochladen. Mehrfache Aufrufe werden zusammengefasst
let acctBusy = null, acctMore = false, acctMorePull = false;
function acctRun(pull = true, opt = {}) {
  if (!acctLive() || !S.ready) return Promise.resolve();
  if (acctBusy) { acctMore = true; acctMorePull = acctMorePull || pull; return acctBusy; }
  const a = S.acct;
  acctBusy = (async () => {
    try {
      if (pull) await acctPull(a);
      if (!a.dead) await acctPush(a, opt);
      if (!a.dead) setAcct('ok');
    } catch (e) { if (!a.dead) acctFail(e); }
  })().finally(() => {
    acctBusy = null;
    if (acctMore) { const p = acctMorePull; acctMore = false; acctMorePull = false; setTimeout(() => acctRun(p), 50); }
  });
  return acctBusy;
}
function acctFail(e) {
  if (e && e.code === 'P0002') { acctDrop(); toast('Dein Konto gibt es nicht mehr – es wurde wohl auf einem anderen Gerät gelöscht. Deine Daten bleiben auf diesem Gerät.'); return; }
  if (e && e.code === '54000' && S.acctSt.err !== '54000') toast('Dein Konto ist voll – höchstens 5000 Einträge.');
  setAcct(e && e.http ? 'err' : 'off', (e && e.code) || '');
}

// Nach jeder Änderung kurz warten, dann hochladen
let acctW = 0, acctT = 0;
function acctWatch() {
  if (!acctLive() || !S.ready) return;
  clearTimeout(acctW);
  acctW = setTimeout(() => acctRun(false), 2000);
}
function acctLoop() {
  clearTimeout(acctT);
  if (!acctLive()) return;
  acctT = setTimeout(() => { if (document.visibilityState === 'hidden') acctLoop(); else acctRun(true).finally(acctLoop); }, ACCT_POLL);
}
function acctKick() {
  if (!acctLive() || !S.ready) return;
  if (!S.acctSt.st) setAcct('busy');
  acctRun(true);
  acctLoop();
}
function acctHide() {
  if (!acctLive() || !S.ready) return;
  clearTimeout(acctW);
  acctRun(false, { keepalive: true });
}
function acctStop() {
  clearTimeout(acctW); clearTimeout(acctT);
  if (S.acct) S.acct.dead = true;
}
// Abmelden: Daten bleiben auf dem Gerät, es wird nur nicht mehr abgeglichen
function acctDrop() {
  acctStop();
  S.acct = null; S.acctSt = { st: '', t: 0, err: '' };
  acctSave();
  if (S.ready) changed(true);
}

// Neues Konto: erst wenn der erste Upload geklappt hat, gilt es
async function acctCreate() {
  if (!guard() || !syncReady() || S.acctUi) return;
  const a = { ak: akNew(), since: '', h: {}, t: 0, at: Date.now() };
  S.acctUi = 'new'; renderSheet();
  try {
    await acctPush(a);
    acctStop();
    S.acct = a; S.acctUi = ''; acctSave(); setAcct('ok'); acctLoop();
    openSheet(acctCodeSheet);
    toast('Fertig – deine Daten sind jetzt verschlüsselt gesichert.');
  } catch (e) {
    S.acctUi = ''; renderSheet();
    toast(e && e.http ? 'Das hat nicht geklappt. Bitte später noch einmal versuchen.' : 'Keine Verbindung – bitte gleich noch einmal versuchen.');
  }
}
// Mit vorhandenem Code anmelden
async function acctJoin(raw) {
  const ak = akNorm(raw);
  if (!ak) { toast('Der Code hat 24 Zeichen, z. B. abcd-efgh-jkmn-pqrs-tuvw-xyz2. Bitte noch einmal prüfen.'); return false; }
  if (!guard() || !syncReady() || S.acctUi) return false;
  if (S.acct?.ak === ak) { closeSheet(); toast('Dieses Gerät ist schon mit diesem Code verbunden.'); return true; }
  if (acctOn()) { toast('Dieses Gerät ist mit einem anderen Code verbunden. Melde es zuerst unter „Ich“ ab.'); return false; }
  const a = { ak, since: '', h: {}, t: 0, at: Date.now() };
  S.acctUi = 'login'; renderSheet();
  try {
    const n = await acctPull(a, true);
    acctStop();
    S.acct = a; acctSave();
    await acctPush(a);
    S.acctUi = ''; setAcct('ok'); acctLoop();
    closeSheet();
    toast(n ? `Verbunden – ${n} ${n === 1 ? 'Eintrag' : 'Einträge'} von deinen anderen Geräten übernommen.` : 'Verbunden – ab jetzt gleichen deine Geräte ab.');
    confetti();
    return true;
  } catch (e) {
    S.acctUi = ''; renderSheet();
    if (S.acct === a) { if (e && e.http) acctFail(e); else setAcct('off'); return true; } // angemeldet, nur der Upload hakt: holt der nächste Abgleich nach
    toast(e && e.code === 'P0002' ? 'Diesen Code kenne ich nicht. Bitte genau prüfen – oder auf dem ersten Gerät unter „Ich“ nachsehen.' : e && e.http ? 'Das hat nicht geklappt. Bitte später noch einmal versuchen.' : 'Keine Verbindung – bitte gleich noch einmal versuchen.');
    return false;
  }
}
async function acctDelete() {
  if (!acctLive() || S.acctUi) return;
  const a = S.acct;
  S.acctUi = 'del'; renderSheet();
  try {
    const ids = await acctIds(a.ak);
    await rpc('acct_delete', { p_uid: ids.uid, p_tok: ids.tok });
    S.acctUi = ''; acctDrop(); closeSheet();
    toast('Konto gelöscht. Deine Daten liegen jetzt nur noch auf deinen Geräten.');
  } catch (e) {
    S.acctUi = ''; renderSheet();
    toast(e && e.http ? 'Löschen hat nicht geklappt. Bitte später noch einmal versuchen.' : 'Keine Verbindung – bitte gleich noch einmal versuchen.');
  }
}

// Link #k=… von einem anderen Gerät
function acctLinkOpen(raw) {
  const ak = akNorm(raw);
  try { history.replaceState(null, '', '#ich'); } catch (e) { /* egal */ }
  S.view = 'ich'; render();
  if (!ak) { toast('Mit diesem Link kann ich nichts anfangen – bitte den ganzen Link kopieren.'); return false; }
  if (!syncReady()) { toast('Der Geräte-Abgleich ist in dieser Version nicht eingerichtet.'); return false; }
  if (S.acct?.ak === ak) { toast('Dieses Gerät ist schon mit deinem Konto verbunden.'); return true; }
  if (acctOn()) { toast('Dieses Gerät ist mit einem anderen Code verbunden. Melde es zuerst unter „Ich“ ab.'); return false; }
  S.akIn = ak;
  openSheet(acctLoginSheet);
  return true;
}

// Ansichten
const acctIc = () => `<span class="acct-ic">${ic('devices', 'lg')}</span>`;
function acctCard() {
  if (!syncReady()) return '';
  if (!acctOn()) {
    return `<div class="card acct"><div class="row nw" style="align-items:flex-start">${acctIc()}<div class="stack" style="gap:6px;flex:1"><h3>Auf all deinen Geräten</h3><p class="mut">Bisher liegen deine Daten nur auf diesem Gerät. Mit einem persönlichen Code siehst du alles auch auf Handy, Tablet oder Laptop – ohne E-Mail und ohne Passwort, Ende-zu-Ende-verschlüsselt.</p></div></div>
     <div class="row"><button class="btn blue" data-act="acct-new">${ic('cloud')} Code erstellen</button><button class="btn ghost" data-act="acct-login">Ich habe schon einen Code</button></div></div>`;
  }
  const [cls, txt] = acctLabel();
  return `<div class="card acct"><div class="row nw" style="align-items:flex-start">${acctIc()}<div class="stack" style="gap:6px;flex:1"><h3>Auf all deinen Geräten</h3><p class="small"><span class="ld ${cls}"></span>${esc(txt)}</p><p class="mut small">Neues Gerät? Dort die App öffnen und unter „Ich“ deinen Code eingeben.</p></div></div>
   <div class="row"><button class="btn ghost" data-act="acct-code">${ic('lock')} Code anzeigen</button><button class="btn ghost" data-act="acct-sync">${ic('sync')} Jetzt abgleichen</button><button class="btn ghost" data-act="acct-out">Abmelden …</button></div></div>`;
}
function acctNewSheet() {
  return `<div class="sheet-head"><h2>Auf mehreren Geräten nutzen</h2>${closeBtn()}</div>
   <ol class="steps"><li>Ich erstelle dir einen persönlichen Code und sichere deine Daten verschlüsselt.</li><li>Auf dem anderen Gerät öffnest du die App und gibst unter „Ich“ den Code ein – oder öffnest dort deinen Link.</li><li>Ab dann gleichen sich deine Geräte von selbst ab: Trainings, Läufe, Gewicht, Süßes, Wochenplan, Einkaufsliste, Crew und Einstellungen.</li></ol>
   <p class="note">${ic('lock', 'sm')} Verschlüsselt wird auf deinem Gerät. Der Schlüssel ist dein Code – der Server bekommt ihn nie zu sehen. Deshalb gilt aber auch: Ohne Code und ohne angemeldetes Gerät kommt niemand mehr an die Daten, auch wir nicht.</p>
   ${S.acctUi === 'new' ? '<p class="mut"><span class="ld busy"></span>Sichere deine Daten …</p>' : `<div><button class="btn hot" data-act="acct-new-go">${ic('cloud')} Code erstellen</button></div>`}`;
}
function acctCodeSheet() {
  if (!acctOn()) return `<div class="sheet-head"><h2>Nicht angemeldet</h2>${closeBtn()}</div>`;
  return `<div class="sheet-head"><h2>Dein Geräte-Code</h2>${closeBtn()}</div>
   <div class="akcode num" aria-label="Dein Code">${akShow(S.acct.ak)}</div>
   <div class="row"><button class="btn blue" data-act="acct-copy">${ic('copy')} Code kopieren</button><button class="btn ghost" data-act="acct-share">${ic('send')} Link an mich schicken</button></div>
   <div class="stack"><h3>So kommt ein neues Gerät dazu</h3><ol class="steps"><li>Auf dem anderen Gerät die App öffnen.</li><li>Unter „Ich“ auf <b>Ich habe schon einen Code</b> tippen und den Code eingeben – oder dort einfach deinen Link öffnen.</li></ol></div>
   <p class="note">${ic('alert', 'sm')} Der Code ist der Schlüssel zu all deinen Daten. Gib ihn niemandem – auch nicht deiner Crew oder Familie, dafür gibt es eigene Links. Heb ihn gut auf, zum Beispiel im Passwort-Manager.</p>`;
}
function acctLoginSheet() {
  const busy = S.acctUi === 'login';
  return `<div class="sheet-head"><h2>Mit deinem Code anmelden</h2>${closeBtn()}</div>
   <p class="mut">Den Code findest du auf deinem anderen Gerät unter „Ich“ → „Code anzeigen“.</p>
   <form class="stack" data-form="acct-login"><input id="akIn" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="200" placeholder="xxxx-xxxx-xxxx-xxxx-xxxx-xxxx" value="${S.akIn ? akShow(S.akIn) : ''}" aria-label="Dein Code" class="akin">
    ${busy ? '<p class="mut"><span class="ld busy"></span>Hole deine Daten …</p>' : `<button class="btn hot">${ic('devices')} Verbinden</button>`}</form>
   <p class="mut small">Was schon auf diesem Gerät ist, wird zusammengeführt: Trainings, Läufe und Tage mit Süßem oder Gewicht bleiben erhalten. Einstellungen, Wochenplan und Einkaufsliste kommen von deinem Konto.</p>`;
}
function acctOutSheet() {
  const del = S.confirmDel === 'acct', busy = S.acctUi === 'del';
  return `<div class="sheet-head"><h2>Abmelden</h2>${closeBtn()}</div>
   <div class="stack"><h3>Nur dieses Gerät</h3><p class="mut">Deine Daten bleiben hier und auf deinen anderen Geräten. Dieses Gerät gleicht nur nicht mehr ab. Mit dem Code kannst du es jederzeit wieder verbinden.</p><div><button class="btn ghost" data-act="acct-out-yes">Dieses Gerät abmelden</button></div></div>
   <div class="stack"><h3>Konto löschen</h3><p class="mut">Löscht die verschlüsselte Kopie auf dem Server. Was auf deinen Geräten liegt, bleibt dort – sie gleichen aber nicht mehr ab.</p>
   ${busy ? '<p class="mut"><span class="ld busy"></span>Lösche …</p>' : del ? `<div class="note"><b>Konto wirklich löschen?</b> Das lässt sich nicht rückgängig machen.<div class="row" style="margin-top:12px"><button class="btn hot" data-act="acct-del-yes">Ja, Konto löschen</button><button class="btn ghost" data-act="acct-del-no">Abbrechen</button></div></div>` : `<div><button class="btn ghost" data-act="acct-del">${ic('trash')} Konto löschen</button></div>`}</div>`;
}
