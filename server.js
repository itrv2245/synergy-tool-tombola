// Synergy Tool Tombola - tombola digitale con tabellone, cartelle via QR e premi in tempo reale
// Server locale senza dipendenze: i dati restano solo in memoria (si azzerano alla chiusura).
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { generateCard, cardPrizes, PRIZES } = require('./tombola-core.js');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const VERSION = '1.2';
const DONATE_URL = String(process.env.DONATE_URL || 'https://paypal.me/RenatoSynergyTool').trim();
const DEFAULT_PIN = '1234';
const ADMIN_PIN = String(process.env.ADMIN_PIN || DEFAULT_PIN);
const THROTTLE = process.env.NO_THROTTLE ? 0 : 1500;
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
const ONLINE = !!PUBLIC_URL;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_CARDS = 4; // limite massimo assoluto; il gestore può scegliere da 1 a 4

// ---------------------------------------------------------------- stato in memoria
const state = {
  phase: 'setup',   // setup (scelta schede) | running (estrazioni) | ended (tombola fatta)
  round: 1,
  extracted: [],    // numeri estratti in ordine
  extractedSet: new Set(),
  players: new Map(),// id -> { id, token, name, cards:[{cardId, grid, won:[]}], confirmed }
  prizes: { ambo: [], terno: [], quaterna: [], cinquina: [], tombola: [] }, // [{playerId,name,cardId,at}]
  prizeWonAt: { ambo: null, terno: null, quaterna: null, cinquina: null, tombola: null }, // conteggio estrazioni alla prima rivendicazione
  showQR: true,
  usedSigs: new Set(),
  cardLimit: { max: MAX_CARDS, exact: false }, // scelta dal gestore: max cartelle per giocatore; exact = obbligatorio averne esattamente max
  prizesOn: { ambo: true, terno: true, quaterna: true, cinquina: true }, // premi in palio scelti dal gestore (la tombola c'è sempre)
};
// Premi opzionali: se manca un premio, mancano per forza anche tutti quelli più piccoli
// (senza terno niente ambo, senza quaterna niente terno e ambo, ecc.). Togliere l'ambo non tocca gli altri.
const OPTIONAL = ['cinquina', 'quaterna', 'terno', 'ambo']; // dal più grande al più piccolo
function normalizePrizes(on) {
  const out = {}; let keep = true;
  for (const P of OPTIONAL) { out[P] = keep && !!on[P]; if (!out[P]) keep = false; }
  return out;
}
function enabledMap() { const o = {}; for (const P of PRIZES) o[P] = prizeEnabled(P); return o; } // in ordine: ambo..tombola
function prizeEnabled(P) { return P === 'tombola' || !!state.prizesOn[P]; }
// premio di riga precedente: vincerlo blocca il successivo sulla STESSA cartella
const PRED = { terno: 'ambo', quaterna: 'terno', cinquina: 'quaterna' };
// un premio è "aperto" se nessuno l'ha ancora preso, oppure solo finché non si estrae il numero dopo la prima rivendicazione
function prizeOpen(P) { const w = state.prizes[P]; if (!w.length) return true; return state.extracted.length === state.prizeWonAt[P]; }
function closedMap() { const o = {}; for (const P of PRIZES) o[P] = !prizeOpen(P); return o; }
let seq = 0;
const newId = () => (++seq).toString(36) + crypto.randomBytes(3).toString('hex');

// ---------------------------------------------------------------- utilità
function lanAddresses() {
  const out = [];
  for (const [ifname, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal) continue;
      if (a.address.startsWith('169.254.')) continue;
      out.push({ ip: a.address, name: ifname });
    }
  }
  const score = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  out.sort((a, b) => score(a.ip) - score(b.ip));
  return out;
}
function clean(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 20000) { data = ''; req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
function isAdmin(req, url) {
  const pin = req.headers['x-admin-pin'] || url.searchParams.get('pin') || '';
  const a = Buffer.from(String(pin)); const b = Buffer.from(ADMIN_PIN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const lastPost = new Map();
function tooFast(key, ms) {
  if (!ms) return false;
  const now = Date.now(); const prev = lastPost.get(key) || 0;
  if (now - prev < ms) return true;
  lastPost.set(key, now); return false;
}
function getPlayer(b) {
  if (!b || !b.pid || !b.tok) return null;
  const p = state.players.get(b.pid);
  if (!p || p.token !== b.tok) return null;
  return p;
}

// ---------------------------------------------------------------- tempo reale (SSE)
const adminClients = new Set();
const publicClients = new Set();

function winnersByName(prize) {
  return state.prizes[prize].map((w) => w.name);
}
function publicSnapshot() {
  return {
    phase: state.phase,
    round: state.round,
    extracted: state.extracted,
    last: state.extracted.length ? state.extracted[state.extracted.length - 1] : null,
    count: state.extracted.length,
    prizes: Object.fromEntries(PRIZES.map((p) => [p, winnersByName(p)])),
    closed: closedMap(),
    showQR: state.showQR,
    players: state.players.size,
    cards: [...state.players.values()].reduce((s, p) => s + p.cards.length, 0),
    maxCards: state.cardLimit.max,
    exactCards: state.cardLimit.exact,
    enabled: enabledMap(),
    version: VERSION,
  };
}
function adminSnapshot() {
  const players = [...state.players.values()].map((p) => {
    let best = 0, total = 0;
    const achieved = { ambo: false, terno: false, quaterna: false, cinquina: false, tombola: false };
    for (const card of p.cards) {
      const pr = cardPrizes({ rows: gridRows(card.grid) }, state.extractedSet);
      if (pr.bestRow > best) best = pr.bestRow;
      total += pr.total;
      for (const k of PRIZES) if (pr[k]) achieved[k] = true;
    }
    return { id: p.id, name: p.name, cards: p.cards.length, confirmed: p.confirmed, matched: total, best, achieved };
  }).sort((a, b) => b.matched - a.matched);
  return {
    phase: state.phase, round: state.round, extracted: state.extracted,
    last: state.extracted.length ? state.extracted[state.extracted.length - 1] : null,
    count: state.extracted.length,
    prizes: state.prizes, closed: closedMap(), showQR: state.showQR, players,
    maxCards: state.cardLimit.max, exactCards: state.cardLimit.exact, enabled: enabledMap(), version: VERSION,
  };
}
function gridRows(grid) { return grid.map((row) => row.filter((n) => n > 0)); }

function sseSend(set, data) { const m = 'data: ' + JSON.stringify(data) + '\n\n'; for (const r of set) r.write(m); }
function broadcast() { sseSend(adminClients, adminSnapshot()); sseSend(publicClients, publicSnapshot()); }
function openStream(req, res, set, snap) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Content-Encoding': 'identity', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 2000\n\n');
  res.write('data: ' + JSON.stringify(snap()) + '\n\n');
  set.add(res); req.on('close', () => set.delete(res));
}
setInterval(() => { for (const s of [adminClients, publicClients]) for (const r of s) r.write(': ping\n\n'); }, 20000);

// ---------------------------------------------------------------- file statici
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8' };
function serveStatic(res, pathname) {
  const routes = { '/': 'index.html', '/admin': 'admin.html', '/tabellone': 'tabellone.html' };
  const rel = routes[pathname] || pathname.replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Pagina non trovata'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}
function info() {
  return { version: VERSION, defaultPin: ADMIN_PIN === DEFAULT_PIN, donateUrl: /^https:\/\//.test(DONATE_URL) ? DONATE_URL : '', port: PORT, publicUrl: PUBLIC_URL ? PUBLIC_URL + '/' : '', addresses: ONLINE ? [] : lanAddresses(), maxCards: state.cardLimit.max, exactCards: state.cardLimit.exact };
}

// ---------------------------------------------------------------- gioco
function freshCard() {
  for (let i = 0; i < 50; i++) {
    const c = generateCard();
    if (!state.usedSigs.has(c.sig)) { state.usedSigs.add(c.sig); return c; }
  }
  return generateCard(); // fallback (collisione quasi impossibile)
}
function publicCard(c, cardId) { return { cardId, grid: c.grid }; }

// ---------------------------------------------------------------- API
async function handleApi(req, res, url) {
  const p = url.pathname, m = req.method;

  if (m === 'GET' && p === '/api/stream') return openStream(req, res, publicClients, publicSnapshot);
  if (m === 'GET' && p === '/api/state') return sendJson(res, 200, publicSnapshot());
  if (m === 'GET' && p === '/api/info') return sendJson(res, 200, info());

  if (m === 'POST' && p === '/api/join') {
    const b = await readBody(req);
    const name = clean(b.name, 32);
    if (!name) return sendJson(res, 400, { error: 'Scrivi il tuo nome.' });
    if (state.players.size >= 600) return sendJson(res, 503, { error: 'Troppi giocatori collegati.' });
    const id = newId(), token = crypto.randomBytes(8).toString('hex');
    state.players.set(id, { id, token, name, cards: [], confirmed: false });
    broadcast();
    return sendJson(res, 200, { ok: true, playerId: id, token, maxCards: state.cardLimit.max, exactCards: state.cardLimit.exact });
  }

  if (m === 'GET' && p === '/api/mycards') {
    const pl = getPlayer({ pid: url.searchParams.get('pid'), tok: url.searchParams.get('tok') });
    if (!pl) return sendJson(res, 401, { error: 'Sessione non valida' });
    return sendJson(res, 200, { ok: true, name: pl.name, confirmed: pl.confirmed, phase: state.phase, cards: pl.cards.map((c) => ({ cardId: c.cardId, grid: c.grid })) });
  }

  if (m === 'POST' && p === '/api/cards/take') {
    const b = await readBody(req); const pl = getPlayer(b);
    if (!pl) return sendJson(res, 401, { error: 'Sessione non valida' });
    if (state.phase !== 'setup') return sendJson(res, 403, { error: 'La partita è in corso, aspetta la prossima.' });
    if (pl.confirmed) return sendJson(res, 403, { error: 'Hai già confermato le schede.' });
    const lim = state.cardLimit.max;
    if (pl.cards.length >= lim) return sendJson(res, 403, { error: lim === 1 ? 'Puoi avere 1 sola cartella.' : 'Massimo ' + lim + ' cartelle.' });
    if (tooFast('take|' + pl.id, THROTTLE)) return sendJson(res, 429, { error: 'Aspetta un attimo.' });
    const c = freshCard(); const cardId = newId();
    pl.cards.push({ cardId, grid: c.grid, sig: c.sig, won: [] });
    broadcast();
    return sendJson(res, 200, { ok: true, card: publicCard(c, cardId) });
  }

  if (m === 'POST' && p === '/api/cards/remove') {
    const b = await readBody(req); const pl = getPlayer(b);
    if (!pl) return sendJson(res, 401, { error: 'Sessione non valida' });
    if (state.phase !== 'setup' || pl.confirmed) return sendJson(res, 403, { error: 'Non puoi modificare ora.' });
    const idx = pl.cards.findIndex((c) => c.cardId === b.cardId);
    if (idx >= 0) { state.usedSigs.delete(pl.cards[idx].sig); pl.cards.splice(idx, 1); broadcast(); }
    return sendJson(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/cards/confirm') {
    const b = await readBody(req); const pl = getPlayer(b);
    if (!pl) return sendJson(res, 401, { error: 'Sessione non valida' });
    if (state.phase !== 'setup') return sendJson(res, 403, { error: 'La partita è in corso.' });
    if (!pl.cards.length) return sendJson(res, 400, { error: 'Prendi almeno una cartella.' });
    const { max, exact } = state.cardLimit;
    if (pl.cards.length > max) return sendJson(res, 400, { error: 'Puoi avere al massimo ' + max + (max === 1 ? ' cartella.' : ' cartelle.') });
    if (exact && pl.cards.length !== max) return sendJson(res, 400, { error: 'Devi avere esattamente ' + max + (max === 1 ? ' cartella.' : ' cartelle.') });
    pl.confirmed = true; broadcast();
    return sendJson(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/cards/edit') { // sblocca per modificare (solo in setup)
    const b = await readBody(req); const pl = getPlayer(b);
    if (!pl) return sendJson(res, 401, { error: 'Sessione non valida' });
    if (state.phase !== 'setup') return sendJson(res, 403, { error: 'La partita è in corso.' });
    pl.confirmed = false; broadcast();
    return sendJson(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/claim') {
    const b = await readBody(req); const pl = getPlayer(b);
    if (!pl) return sendJson(res, 401, { error: 'Sessione non valida' });
    const prize = String(b.prize || '');
    if (!PRIZES.includes(prize)) return sendJson(res, 400, { error: 'Premio non valido' });
    if (!prizeEnabled(prize)) return sendJson(res, 200, { ok: true, valid: false, reason: 'disabled' }); // premio non in palio
    const card = pl.cards.find((c) => c.cardId === b.cardId);
    if (!card) return sendJson(res, 404, { error: 'Cartella non trovata' });
    const pr = cardPrizes({ rows: gridRows(card.grid) }, state.extractedSet);
    if (!card.won) card.won = [];
    if (card.won.includes(prize)) return sendJson(res, 200, { ok: true, valid: true, prize }); // già preso da questa cartella
    if (!pr[prize]) return sendJson(res, 200, { ok: true, valid: false, reason: 'not_achieved' });
    // blocco: vincere un premio blocca solo il successivo sulla stessa cartella
    if (PRED[prize] && card.won.includes(PRED[prize])) return sendJson(res, 200, { ok: true, valid: false, reason: 'blocked' });
    // premio già chiuso (qualcuno l'ha preso a un numero precedente)
    if (!prizeOpen(prize)) return sendJson(res, 200, { ok: true, valid: false, reason: 'closed' });
    // valido
    if (!state.prizes[prize].length) state.prizeWonAt[prize] = state.extracted.length;
    state.prizes[prize].push({ playerId: pl.id, name: pl.name, cardId: card.cardId, at: Date.now() });
    card.won.push(prize);
    if (prize === 'tombola' && state.phase === 'running') state.phase = 'ended';
    broadcast();
    return sendJson(res, 200, { ok: true, valid: true, prize });
  }

  // --- admin
  if (!p.startsWith('/api/admin/')) return sendJson(res, 404, { error: 'Non trovato' });
  if (!isAdmin(req, url)) return sendJson(res, 401, { error: 'PIN errato' });
  if (m === 'GET' && p === '/api/admin/stream') return openStream(req, res, adminClients, adminSnapshot);
  if (m === 'GET' && p === '/api/admin/state') return sendJson(res, 200, adminSnapshot());
  if (m === 'GET' && p === '/api/admin/info') return sendJson(res, 200, info());
  if (m !== 'POST') return sendJson(res, 404, { error: 'Non trovato' });

  const b = await readBody(req);
  switch (p) {
    case '/api/admin/start':
      if (state.phase === 'setup') { state.phase = 'running'; state.showQR = false; }
      break;
    case '/api/admin/cards': { // il gestore fissa quante cartelle può avere ogni giocatore (1-4)
      if (state.phase !== 'setup') return sendJson(res, 403, { error: 'Puoi cambiarlo solo prima di avviare la partita.' });
      const max = parseInt(b.max, 10);
      if (!(max >= 1 && max <= MAX_CARDS)) return sendJson(res, 400, { error: 'Valore non valido (1-' + MAX_CARDS + ').' });
      const exact = !!b.exact;
      state.cardLimit = { max, exact };
      for (const pl of state.players.values()) {
        // chi ha troppe cartelle perde le ultime e deve riconfermare
        if (pl.cards.length > max) {
          for (const c of pl.cards.splice(max)) state.usedSigs.delete(c.sig);
          pl.confirmed = false;
        }
        // con numero obbligatorio, chi non ne ha esattamente max deve completare e riconfermare
        if (exact && pl.cards.length !== max) pl.confirmed = false;
      }
      break;
    }
    case '/api/admin/prizes': { // il gestore sceglie quali premi sono in palio (ambo/terno/quaterna/cinquina)
      if (state.phase !== 'setup') return sendJson(res, 403, { error: 'Puoi cambiarlo solo prima di avviare la partita.' });
      state.prizesOn = normalizePrizes(b || {});
      break;
    }
    case '/api/admin/qr':
      state.showQR = !!b.on;
      break;
    case '/api/admin/extract': {
      if (state.phase !== 'running') return sendJson(res, 403, { error: 'Avvia prima la partita.' });
      if (state.extracted.length >= 90) return sendJson(res, 200, { ok: true, done: true });
      let n; do { n = 1 + Math.floor(Math.random() * 90); } while (state.extractedSet.has(n));
      state.extracted.push(n); state.extractedSet.add(n);
      broadcast();
      return sendJson(res, 200, { ok: true, number: n });
    }
    case '/api/admin/undo':
      if (state.extracted.length) { const n = state.extracted.pop(); state.extractedSet.delete(n); }
      break;
    case '/api/admin/end':
      if (state.phase === 'running') state.phase = 'ended';
      break;
    case '/api/admin/newgame':
      state.phase = 'setup'; state.round += 1; state.showQR = true;
      state.extracted = []; state.extractedSet = new Set();
      state.prizes = { ambo: [], terno: [], quaterna: [], cinquina: [], tombola: [] };
      state.prizeWonAt = { ambo: null, terno: null, quaterna: null, cinquina: null, tombola: null };
      for (const pl of state.players.values()) { pl.confirmed = false; for (const c of pl.cards) c.won = []; }
      break;
    case '/api/admin/reset':
      state.phase = 'setup'; state.round = 1; state.showQR = true;
      state.extracted = []; state.extractedSet = new Set();
      state.prizes = { ambo: [], terno: [], quaterna: [], cinquina: [], tombola: [] };
      state.prizeWonAt = { ambo: null, terno: null, quaterna: null, cinquina: null, tombola: null };
      state.players = new Map(); state.usedSigs = new Set();
      break;
    default:
      return sendJson(res, 404, { error: 'Non trovato' });
  }
  broadcast();
  return sendJson(res, 200, { ok: true });
}

// ---------------------------------------------------------------- avvio
const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); return res.end(); }
  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url).catch((e) => { console.error(e); sendJson(res, 500, { error: 'Errore del server' }); });
  } else if (req.method === 'GET') { serveStatic(res, url.pathname); }
  else { res.writeHead(405); res.end(); }
});
server.keepAliveTimeout = 65000;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\n  La porta ${PORT} è già in uso: il programma è forse già aperto altrove.\n`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, '0.0.0.0', () => {
  if (ONLINE) { console.log(`Synergy Tool Tombola v${VERSION} online su ${PUBLIC_URL} (porta ${PORT})`); return; }
  const ips = lanAddresses(); const line = '='.repeat(60);
  console.log('\n' + line);
  console.log('  SYNERGY TOOL TOMBOLA  v' + VERSION);
  console.log(line);
  console.log(`  Tabellone/gestore (su questo PC):  http://localhost:${PORT}/admin`);
  console.log(`  PIN gestore: ${ADMIN_PIN}`);
  if (ips.length) { console.log('\n  Indirizzo per i giocatori (stessa rete Wi-Fi):'); for (const a of ips) console.log(`     http://${a.ip}:${PORT}    (${a.name})`); }
  else console.log('\n  ATTENZIONE: nessuna rete trovata. Collega il PC al Wi-Fi e riavvia.');
  console.log('\n  Tabellone da proiettare:  http://localhost:' + PORT + '/tabellone');
  console.log('\n  Per chiudere: chiudi questa finestra (i dati della serata verranno cancellati).');
  console.log(line + '\n');
});
