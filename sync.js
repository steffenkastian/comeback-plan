'use strict';
// Live-Abgleich für Familienpläne über Supabase – ohne Bibliothek und Ende-zu-Ende-verschlüsselt.
// Ohne Eintrag in config.js bleibt alles wie bisher: Abgleich nur per Link.
//
// Haushalts-Schlüssel hk (steckt nur im Familienlink). Daraus per SHA-256:
//   sid = Haushalts-ID für den Server, key = AES-GCM-Schlüssel. Der Server sieht nur sid und Chiffretext.
// Jedes Gerät schreibt seine eigene Zeile (fam_push) und liest die der anderen (fam_pull, siehe supabase/setup.sql).
// Über einen Realtime-Kanal sagen sich die Geräte "es gibt Neues"; zusätzlich wird regelmäßig nachgesehen.

const SB = (() => {
  const c = window.SYNC_CFG || {}, url = String(c.url || '').trim().replace(/\/+$/, ''), key = String(c.key || '').trim();
  return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url) && key.length > 20 ? { url, key, jwt: key.startsWith('eyJ') } : null;
})();
const syncReady = () => !!(SB && globalThis.crypto?.subtle && typeof fetch === 'function');
const famLive = () => syncReady() && HK_RE.test(String(famDoc()?.hk || ''));
S.sync = { st: '', t: 0, err: '' };

// Eigenes Geräte-Token: berechtigt, die eigene Zeile zu ändern oder zu löschen. Bleibt auch nach dem Verlassen erhalten.
function myTok() {
  const c = cfg();
  if (/^[a-z0-9]{20,40}$/.test(String(c.stok || ''))) return c.stok;
  const t = rid(24);
  setCfg({ stok: t });
  return t;
}

// Schlüssel ableiten (einmal pro Haushalt)
const utf8 = s => new TextEncoder().encode(s);
const hexOf = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
const famKeys = {};
function famIds(hk) {
  if (!famKeys[hk]) famKeys[hk] = (async () => {
    const sid = hexOf(await crypto.subtle.digest('SHA-256', utf8('comeback-fam-id:' + hk))).slice(0, 32);
    const raw = await crypto.subtle.digest('SHA-256', utf8('comeback-fam-key:' + hk));
    return { sid, key: await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  })().catch(e => { delete famKeys[hk]; throw e; });
  return famKeys[hk];
}

// Verschlüsseln: [Version 1][deflate ja/nein][IV 12 Byte][AES-GCM]. Die Geräte-ID ist mit eingebunden,
// damit niemand den Stand eines Mitglieds als den eines anderen ausgeben kann.
async function sealFam(o, key, cid) {
  let raw = utf8(JSON.stringify(o)), z = 0;
  if (typeof CompressionStream === 'function') { try { raw = await streamBytes(raw, new CompressionStream('deflate-raw'), 2e6); z = 1; } catch (e) { raw = utf8(JSON.stringify(o)); } }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(cid) }, key, raw));
  const out = new Uint8Array(14 + ct.length);
  out[0] = 1; out[1] = z; out.set(iv, 2); out.set(ct, 14);
  return b64u(out);
}
async function openFam(s, key, cid) {
  const b = unb64u(String(s || ''));
  if (b.length < 30 || b[0] !== 1) throw new Error('Format');
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(2, 14), additionalData: utf8(cid) }, key, b.slice(14)));
  const raw = b[1] === 1 ? await streamBytes(pt, new DecompressionStream('deflate-raw'), 4e5) : pt;
  return JSON.parse(new TextDecoder().decode(raw));
}

// Supabase-Funktion aufrufen
async function rpc(fn, body, opt = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const tm = ctl ? setTimeout(() => ctl.abort(), opt.timeout || 12000) : 0;
  try {
    const res = await fetch(`${SB.url}/rest/v1/rpc/${fn}`, {
      method: 'POST', body: JSON.stringify(body), keepalive: !!opt.keepalive, signal: ctl?.signal, cache: 'no-store',
      headers: { 'Content-Type': 'application/json', apikey: SB.key, ...(SB.jwt ? { Authorization: 'Bearer ' + SB.key } : {}) }
    });
    const txt = await res.text();
    let j = null;
    try { j = txt ? JSON.parse(txt) : null; } catch (e) { /* kein JSON */ }
    if (!res.ok) { const e = new Error((j && j.message) || 'HTTP ' + res.status); e.code = String((j && j.code) || res.status); e.http = res.status; throw e; }
    return j;
  } finally { clearTimeout(tm); }
}

// Status für die Anzeige
function setSync(st, err = '') {
  const before = S.sync.st + '|' + S.sync.err + '|' + RT.ok;
  S.sync = { st, err, t: st === 'ok' ? Date.now() : S.sync.t };
  if (S.ready && before !== st + '|' + err + '|' + RT.ok) changed(true);
}
function syncLabel() {
  const st = S.sync.st;
  if (st === 'off') return ['off', 'Offline – deine Änderungen werden nachgeholt'];
  if (st === 'err') return ['off', S.sync.err === '54000' ? 'Familienplan ist voll (höchstens 12 Geräte)' : 'Abgleich klappt gerade nicht – deine Änderungen bleiben gespeichert'];
  if (st === 'ok') return ['on', RT.ok ? 'Live – Änderungen erscheinen sofort bei allen' : 'Verbunden – Abgleich alle 20 Sekunden'];
  return ['busy', 'Verbinde …'];
}
function syncFail(e) {
  if (e && e.code === '54000' && S.sync.err !== '54000') toast('Euer Familienplan ist voll – höchstens 12 Geräte.');
  setSync(e && e.http ? 'err' : 'off', (e && e.code) || '');
}

// Was dieses Gerät zuletzt hochgeladen hat – ändert sich der gemeinsame Stand oder der Name, wird neu hochgeladen
const syncSig = () => famStateLocal() + '|' + String(cfg().nick || '').trim() + '|' + JSON.stringify(ownNi());

let pushing = null, pushAgain = false;
function syncPush(opt = {}) {
  if (!famLive() || !S.ready) return Promise.resolve();
  if (pushing) { pushAgain = true; return pushing; }
  // Hinweis: erst zuweisen, dann zurücksetzen – läuft der Block ohne await durch, wäre die Sperre sonst für immer gesetzt
  pushing = (async () => {
    try {
      do {
        pushAgain = false;
        // Diese und nächste Woche festschreiben, damit alle denselben Plan sehen
        const tw = weekKey(new Date());
        for (const wk of [tw, ymd(addDays(parseYmd(tw), 7))]) if (!S.docs['w-' + wk]) editWeek(wk, () => {});
        const f = famDoc(), sig = syncSig();
        if (!opt.force && f.ps === sig) continue;
        const me = myCid(), tok = myTok(), { sid, key } = await famIds(f.hk);
        const data = await sealFam(famPayload(), key, me);
        await rpc('fam_push', { p_hid: sid, p_cid: me, p_tok: tok, p_data: data }, opt);
        if (famDoc()?.hk === f.hk) editFam(x => { x.ps = sig; x.pushed = Date.now(); });
        rtSend();
        setSync('ok');
      } while (pushAgain);
    } catch (e) { syncFail(e); }
  })().finally(() => { pushing = null; });
  return pushing;
}

// Neues von den anderen holen und einarbeiten
function newsText(news) {
  return 'Neu: ' + news.map(([n, r]) => {
    const b = [];
    if (r.meals) b.push(r.meals === 1 ? '1 Gericht' : r.meals + ' Gerichte');
    if (r.list) b.push('neue Einkaufsliste'); else if (r.xs) b.push(r.xs === 1 ? '1 Artikel' : r.xs + ' Artikel');
    if (r.settings) b.push('Haushalt');
    return `${n} – ${b.join(', ')}`;
  }).join(' · ');
}
async function syncPull() {
  if (!famLive() || !S.ready) return;
  const hk = famDoc().hk, me = myCid(), { sid, key } = await famIds(hk);
  const rows = await rpc('fam_pull', { p_hid: sid, p_since: famDoc().since || null });
  const f = famDoc();
  if (f?.hk !== hk || !Array.isArray(rows)) return;
  // Direkt nach dem Beitritt per Link ist alles schon da – dann keine "Neu"-Hinweise für ältere Stände
  const seen = { ...(f.seen || {}) }, bl = f.bl || [], quiet = !f.since && Date.now() - (f.got || 0) < 60000, got = [];
  let since = f.since || '';
  for (const r of rows) {
    if (!r || typeof r.cid !== 'string' || typeof r.updated_at !== 'string' || !ID_RE.test(r.cid)) continue;
    if (!since || Date.parse(r.updated_at) > Date.parse(since)) since = r.updated_at;
    if (r.cid === me || bl.includes(r.cid) || seen[r.cid] === r.updated_at) continue;
    try { const p = cleanFam(await openFam(r.data, key, r.cid)); if (p && p.id === r.cid) got.push(p); } catch (e) { /* kaputt oder nicht für uns: überspringen */ }
    seen[r.cid] = r.updated_at;
  }
  if (famDoc()?.hk !== hk) return;
  const news = [];
  S.syncing = true; // Änderungen von anderen: nicht mitten ins Tippen hineinzeichnen
  try {
    for (const p of got) { const res = famMerge(p, { live: true }); if (res.meals || res.list || res.xs || res.settings) news.push([p.n, res]); }
    if (since !== (f.since || '') || got.length) editFam(x => { x.since = since; x.seen = seen; });
  } finally { S.syncing = false; }
  if (news.length && !quiet) toast(newsText(news));
  setSync('ok');
}

// Abholen und eigene Änderungen hochladen; mehrfache Aufrufe werden zusammengefasst
let nowP = null;
function syncNow() {
  if (!famLive() || !S.ready) return Promise.resolve();
  if (nowP) return nowP;
  nowP = (async () => {
    try { await syncPull(); await syncPush(); } catch (e) { syncFail(e); }
  })().finally(() => { nowP = null; });
  return nowP;
}
let soonT = 0;
const syncSoon = (ms = 400) => { clearTimeout(soonT); soonT = setTimeout(syncNow, ms); };

// Nach jeder Änderung: kurz warten, dann hochladen, falls sich am gemeinsamen Stand etwas getan hat
let watchT = 0;
function syncWatch() {
  if (!famLive() || S.syncing) return;
  clearTimeout(watchT);
  watchT = setTimeout(() => { if (famLive() && syncSig() !== famDoc().ps) syncPush(); }, 1200);
}

// Regelmäßig nachsehen – seltener, solange der Live-Kanal steht
let pollT = 0;
function syncLoop() {
  clearTimeout(pollT);
  if (!famLive()) return;
  pollT = setTimeout(() => { if (document.visibilityState === 'hidden') syncLoop(); else syncNow().finally(syncLoop); }, RT.ok ? 120000 : 20000);
}
// Start, Rückkehr in die App, wieder online, nach Einladung oder Beitritt
function syncKick() {
  if (!famLive() || !S.ready) return;
  if (!S.sync.st) setSync('busy');
  syncNow();
  rtOpen();
  syncLoop();
}
// Beim Verlassen der App noch schnell hochladen
function syncHide() {
  if (famLive() && S.ready && syncSig() !== famDoc().ps) syncPush({ keepalive: true });
}

// Familie verlassen: lokal sofort, auf dem Server, sobald es geht
function famLeaveAs(hk, cid, tok) {
  if (!syncReady() || !HK_RE.test(String(hk || '')) || !ID_RE.test(String(cid || '')) || !tok) return;
  famIds(hk).then(({ sid }) => rpc('fam_leave', { p_hid: sid, p_cid: cid, p_tok: tok }, { timeout: 8000, keepalive: true })).catch(() => { /* bleibt liegen und wird aufgeräumt */ });
}
const syncLeaveHk = hk => famLeaveAs(hk, cfg().cid, cfg().stok);
// Live-Abgleich auf diesem Gerät anhalten (Server-Zeile bleibt)
function famStop() {
  rtClose(); clearTimeout(pollT); clearTimeout(watchT); clearTimeout(soonT);
  S.sync = { st: '', t: 0, err: '' };
}
function famLeave() {
  const f = famDoc();
  if (!f) return;
  famStop();
  if (f.hk) syncLeaveHk(f.hk);
  del('fam');
}

// Realtime (Phoenix-Protokoll von Supabase): nur ein Ping "es gibt Neues" – die Daten kommen verschlüsselt über fam_pull
const RT = { ws: null, topic: '', ref: 0, join: '', hb: 0, ok: false, retry: 0, again: 0 };
function rtRaw(ws, topic, event, payload) {
  if (!ws || ws.readyState !== 1) return;
  const ref = String(++RT.ref);
  if (event === 'phx_join') RT.join = ref;
  try { ws.send(JSON.stringify({ topic, event, payload, ref, join_ref: topic === 'phoenix' ? undefined : RT.join })); } catch (e) { /* Verbindung weg */ }
}
async function rtOpen() {
  if (!famLive() || typeof WebSocket !== 'function') return;
  let sid;
  try { ({ sid } = await famIds(famDoc().hk)); } catch (e) { return; }
  const topic = 'realtime:fam-' + sid;
  if (RT.ws && RT.topic === topic) return;
  rtClose();
  let ws;
  try { ws = new WebSocket(`${SB.url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(SB.key)}&vsn=1.0.0`); } catch (e) { return; }
  RT.ws = ws; RT.topic = topic;
  ws.onopen = () => {
    rtRaw(ws, topic, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false }, ...(SB.jwt ? { access_token: SB.key } : {}) });
    clearInterval(RT.hb);
    RT.hb = setInterval(() => rtRaw(ws, 'phoenix', 'heartbeat', {}), 25000);
  };
  ws.onmessage = e => {
    let m;
    try { m = JSON.parse(e.data); } catch (x) { return; }
    if (!m || m.topic !== topic || RT.ws !== ws) return;
    if (m.event === 'phx_reply' && m.ref === RT.join) {
      if (m.payload?.status === 'ok') { RT.ok = true; RT.retry = 0; syncLoop(); syncSoon(); changed(true); } else ws.close();
    } else if (m.event === 'broadcast' && m.payload?.event === 'chg') syncSoon();
    else if (m.event === 'phx_error' || m.event === 'phx_close') ws.close();
  };
  ws.onclose = () => {
    if (RT.ws !== ws) return;
    const was = RT.ok;
    clearInterval(RT.hb); RT.ws = null; RT.topic = ''; RT.ok = false;
    if (famLive() && document.visibilityState !== 'hidden') { clearTimeout(RT.again); RT.again = setTimeout(rtOpen, Math.min(60000, 2000 * 2 ** RT.retry++)); }
    if (was) { syncLoop(); changed(true); }
  };
}
function rtSend() {
  if (RT.ok) rtRaw(RT.ws, RT.topic, 'broadcast', { type: 'broadcast', event: 'chg', payload: {} });
}
function rtClose() {
  clearTimeout(RT.again); clearInterval(RT.hb);
  const ws = RT.ws;
  RT.ws = null; RT.topic = ''; RT.ok = false;
  if (ws) { try { ws.close(); } catch (e) { /* egal */ } }
}
