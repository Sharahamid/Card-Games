/**
 * Scoreboard+ — where the scores live for everyone who isn't you.
 *
 * Each person signs in with their own Google account (inside the Android app),
 * and the app keeps their scores in a Google Sheet of their own:
 * "Scoreboard — their@gmail.com", in their own Google Drive.
 *
 *   • "Live Scores" tab — every deal, totals and winners, formatted like the original sheet
 *   • "App data" tab (hidden) — the app's saved state, so any phone signed in
 *     to the same account picks up where the last one left off
 *
 * The app only asks for Google's "drive.file" permission: it can see and change
 * the files it created itself, and nothing else in the person's Drive.
 *
 * Same interface as the Firebase store (subscribe / transact), so app.js is unchanged.
 */
import { rollDay } from './logic.js';

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const TAG = 'scoreboardPlus';               // marks the sheet in Drive so we can find it again
const LIVE = 'Live Scores', DATA = 'App data';
const PLAYERS = 6, TZ = 'Asia/Dhaka';
const POLL_MS = 20000;                      // look for changes from the person's other phones
const CHUNK = 40000, CHUNKS = 20;           // a Sheets cell holds 50,000 characters

/* ---------------- talking to the Android app ---------------- */

const native = window.ScoreboardNative || null;
const waiting = new Map();
let seq = 0;
window.__sbNative = (id, ok, payload) => {
  const p = waiting.get(id); if (!p) return;
  waiting.delete(id);
  ok ? p.resolve(JSON.parse(payload)) : p.reject(new SignInError(payload));
};
class SignInError extends Error {}
function ask(method) {
  return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); native[method](id); });
}

let token = '', tokenAt = 0, email = '';
async function getToken(fresh) {
  if (!fresh && token && Date.now() - tokenAt < 45 * 60 * 1000) return token;
  const r = await ask('token');             // silent when the person has already said yes
  token = r.token; tokenAt = Date.now(); email = r.email || email;
  return token;
}

async function api(url, opt = {}, retried = false) {
  const t = await getToken(retried);
  const res = await fetch(url, {
    method: opt.method || 'GET',
    headers: Object.assign({ Authorization: 'Bearer ' + t }, opt.body ? { 'Content-Type': 'application/json' } : {}),
    body: opt.body ? JSON.stringify(opt.body) : undefined
  });
  if (res.status === 401 && !retried) return api(url, opt, true);   // token expired — get a new one once
  if (!res.ok) { const e = new Error('Google ' + res.status); e.status = res.status; throw e; }
  return res.status === 204 ? null : res.json();
}
const q = s => encodeURIComponent(s);
const range = (tab, a1) => `'${tab}'!${a1}`;

/* ---------------- finding (or making) the person's sheet ---------------- */

let sheetId = '', liveTabId = null;

async function findSheet() {
  const saved = localStorage.getItem('sb.sheet.' + email);
  if (saved && await tabsOf(saved).catch(() => false)) return saved;
  const list = await api(`${DRIVE}?q=${q(`appProperties has { key='${TAG}' and value='1' } and trashed = false`)}&fields=files(id)&orderBy=createdTime`);
  for (const f of (list.files || [])) if (await tabsOf(f.id).catch(() => false)) return f.id;
  return createSheet();
}

async function createSheet() {
  const made = await api(SHEETS, { method: 'POST', body: {
    properties: { title: `Scoreboard — ${email}`, timeZone: TZ },
    sheets: [
      { properties: { title: LIVE, gridProperties: { columnCount: 5 + PLAYERS } } },
      { properties: { title: DATA, hidden: true, gridProperties: { columnCount: 1, rowCount: CHUNKS } } }
    ]
  } });
  await api(`${DRIVE}/${made.spreadsheetId}?fields=id`, { method: 'PATCH', body: { appProperties: { [TAG]: '1' } } });
  const live = made.sheets[0].properties.sheetId;
  const width = (from, to, px) => ({ updateDimensionProperties: {
    range: { sheetId: live, dimension: 'COLUMNS', startIndex: from, endIndex: to },
    properties: { pixelSize: px }, fields: 'pixelSize' } });
  await api(`${SHEETS}/${made.spreadsheetId}:batchUpdate`, { method: 'POST', body: { requests: [
    width(0, 1, 100), width(1, 2, 80), width(2, 4, 90), width(4, 4 + PLAYERS, 105), width(4 + PLAYERS, 5 + PLAYERS, 420)
  ] } });
  await tabsOf(made.spreadsheetId);
  return made.spreadsheetId;
}

/** Checks the sheet is there and has both tabs (puts back any the person deleted). */
async function tabsOf(id) {
  const info = await api(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`);
  const tabs = info.sheets.map(s => s.properties);
  const add = [LIVE, DATA].filter(t => !tabs.some(p => p.title === t)).map(title => ({
    addSheet: { properties: { title, hidden: title === DATA } } }));
  if (add.length) {
    const r = await api(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests: add } });
    r.replies.forEach(x => tabs.push(x.addSheet.properties));
  }
  liveTabId = tabs.find(p => p.title === LIVE).sheetId;
  return true;
}

/* ---------------- the saved state ---------------- */

async function readState() {
  const r = await api(`${SHEETS}/${sheetId}/values/${q(range(DATA, `A1:A${CHUNKS}`))}`);
  const json = (r.values || []).map(row => row[0] || '').join('');
  return json ? JSON.parse(json) : null;
}

async function writeState(s) {
  const json = JSON.stringify(s), rows = [];
  for (let i = 0; i < CHUNKS; i++) rows.push([json.slice(i * CHUNK, (i + 1) * CHUNK)]);
  if (json.length > CHUNK * CHUNKS) throw new Error('too much data');
  await api(`${SHEETS}/${sheetId}/values/${q(range(DATA, `A1:A${CHUNKS}`))}?valueInputOption=RAW`,
    { method: 'PUT', body: { values: rows } });
}

/* ---------------- the "Live Scores" tab (same layout as the original sheet) ---------------- */

const W = 5 + PLAYERS;
const STYLE = {
  head:    { bg: '#1F2A44', fg: '#FFFFFF', bold: true },
  game:    { bg: '#FFFFFF', fg: '#111111', bold: false },
  running: { bg: '#EEF2FA', fg: '#111111', bold: true },
  final:   { bg: '#D6F5E7', fg: '#0B3D2A', bold: true }
};
const rgb = h => ({ red: parseInt(h.slice(1, 3), 16) / 255, green: parseInt(h.slice(3, 5), 16) / 255, blue: parseInt(h.slice(5, 7), 16) / 255 });
const act = b => b.act || [0, 1, 2, 3, 4, 5];
const sum = b => { const t = Array(PLAYERS).fill(0); b.games.forEach(g => g.s.forEach((v, i) => { t[i] += (v || 0); })); return t; };

function liveRows(s) {
  const rows = [], kinds = [];
  const time = t => t ? new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(t)) : '';
  const names = list => (list || []).map(i => s.names[i]).join(' & ');
  const blank = (arr, a) => arr.map((v, i) => (a.indexOf(i) < 0 || v === null ? '' : v));
  rows.push(['Date', 'Time', 'Game', 'Deal'].concat(s.names).concat(['Result'])); kinds.push('head');
  s.boards.forEach(b => {
    if (!b.games.length) return;
    b.games.forEach((g, gi) => {
      rows.push([s.dayKey, time(g.t), 'Game ' + b.n, 'Deal ' + (gi + 1)].concat(blank(g.s, act(b))).concat([g.e ? 'edited' : '']));
      kinds.push('game');
    });
    rows.push([s.dayKey, '', 'Game ' + b.n, b.done ? 'FINAL TOTAL' : 'Total so far'].concat(blank(sum(b), act(b))).concat([
      b.done ? 'Winner: ' + names(b.winners) + (b.hunters && b.hunters.length ? '  |  Hunter: ' + names(b.hunters) : '') +
        '  |  Busted: ' + names(b.busted) : 'In play']));
    kinds.push(b.done ? 'final' : 'running');
  });
  const wins = Array(PLAYERS).fill(0);
  s.boards.forEach(b => { if (b.done) b.winners.forEach(i => { wins[i]++; }); });
  if (wins.some(w => w > 0)) { rows.push([s.dayKey, '', '', 'GAMES WON'].concat(wins).concat(['Wins today'])); kinds.push('running'); }
  return { rows, kinds, any: s.boards.some(b => b.games.length > 0) };
}

/** Works out where today's block goes. Each day (or reset) gets its own block under the last one. */
async function placeLive(s, live) {
  if (!live.any && !(s._live && s._live.sid === s.sid && s._live.len)) return null;
  const was = s._live && s._live.sid === s.sid ? s._live : null;
  let row = was ? was.row : 0;
  if (!row) {
    const r = await api(`${SHEETS}/${sheetId}/values/${q(range(LIVE, 'A:A'))}`);
    const last = (r.values || []).length;
    row = last ? last + 2 : 1;
  }
  const old = was ? was.len : 0;
  s._live = { sid: s.sid, row, len: live.rows.length };
  return { row, old };
}

async function writeLive(at, live) {
  const cell = (v, k) => ({
    userEnteredValue: v === '' || v === null || v === undefined ? undefined
      : typeof v === 'number' ? { numberValue: v } : { stringValue: String(v) },
    userEnteredFormat: { backgroundColor: rgb(STYLE[k].bg), textFormat: { foregroundColor: rgb(STYLE[k].fg), bold: STYLE[k].bold } }
  });
  const requests = [];
  if (at.old) requests.push({ updateCells: {
    range: { sheetId: liveTabId, startRowIndex: at.row - 1, endRowIndex: at.row - 1 + at.old, startColumnIndex: 0, endColumnIndex: W },
    fields: 'userEnteredValue,userEnteredFormat' } });
  requests.push({ updateCells: {
    start: { sheetId: liveTabId, rowIndex: at.row - 1, columnIndex: 0 },
    rows: live.rows.map((r, i) => ({ values: r.map(v => cell(v, live.kinds[i])) })),
    fields: 'userEnteredValue,userEnteredFormat' } });
  // make room first if the tab is too short
  const info = await api(`${SHEETS}/${sheetId}?fields=sheets.properties(sheetId,gridProperties.rowCount)`);
  const tab = info.sheets.map(s => s.properties).find(p => p.sheetId === liveTabId);
  const need = at.row - 1 + Math.max(at.old, live.rows.length) - ((tab && tab.gridProperties.rowCount) || 0);
  if (need > 0) requests.unshift({ appendDimension: { sheetId: liveTabId, dimension: 'ROWS', length: need + 50 } });
  await api(`${SHEETS}/${sheetId}:batchUpdate`, { method: 'POST', body: { requests } });
}

/* ---------------- sign-in screen + account card ---------------- */

const css = `
.sbx{position:fixed;inset:0;z-index:60;background:radial-gradient(120% 80% at 50% 0%,rgba(91,140,255,.22),transparent 60%),#0A0F1E;
  display:flex;align-items:center;justify-content:center;padding:calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));overflow-y:auto}
.sbx .in{width:100%;max-width:380px;text-align:center}
.sbx .logo{margin:0 auto 22px;width:64px;height:64px;border-radius:18px;font-size:30px}
.sbx h1{font:800 28px 'Outfit',system-ui,sans-serif;margin:0 0 8px;letter-spacing:-.01em}
.sbx .lead{color:var(--muted);font-size:15px;line-height:1.5;margin:0 0 26px}
.sbx ul{list-style:none;padding:0;margin:0 0 28px;text-align:left;display:grid;gap:10px}
.sbx li{display:flex;gap:12px;align-items:flex-start;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px;font-size:14px;line-height:1.45}
.sbx li i{font-style:normal;flex:none;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:rgba(61,220,151,.12);color:var(--accent);font-weight:800;font-size:13px}
.sbx .gbtn{width:100%;height:54px;border:0;border-radius:16px;background:#fff;color:#1F1F1F;font:700 16px 'Plus Jakarta Sans',system-ui,sans-serif;
  display:flex;align-items:center;justify-content:center;gap:12px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.sbx .gbtn:disabled{opacity:.7}
.sbx .gbtn svg{width:20px;height:20px;flex:none}
.sbx .err{min-height:20px;margin-top:14px;color:#FF8FA3;font-size:13px;font-weight:600;line-height:1.45}
.sbx .fine{margin-top:18px;color:var(--muted);font-size:12px;line-height:1.5}
.sbacct .who{display:flex;align-items:center;gap:12px;margin:12px 0 14px;min-width:0}
.sbacct .who .em{font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sbacct .who .av{--c:#5B8CFF}
.sbacct .stack{display:grid;gap:10px}
`;
const G = '<svg viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function addStyle() { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); }

function signInScreen() {
  return new Promise(resolve => {
    const box = document.createElement('div');
    box.className = 'sbx';
    box.innerHTML = `<div class="in">
      <div class="logo">♠</div>
      <h1>Scoreboard</h1>
      <p class="lead">Keep score for your card nights. Lowest total wins, 250 is busted.</p>
      <ul>
        <li><i>1</i><span>Sign in with your Google account.</span></li>
        <li><i>2</i><span>The app makes a Google Sheet just for you, in your own Drive.</span></li>
        <li><i>3</i><span>Every deal you save is written to it, ready to view or share.</span></li>
      </ul>
      <button class="gbtn" id="sbGo">${G}<span>Continue with Google</span></button>
      <div class="err" id="sbErr"></div>
      <div class="fine">The app can only open the spreadsheet it creates. It can't see anything else in your Google Drive.</div>
    </div>`;
    document.body.appendChild(box);
    const go = box.querySelector('#sbGo'), err = box.querySelector('#sbErr');
    if (!native) { go.disabled = true; err.textContent = 'Please open this inside the Scoreboard+ Android app.'; return; }
    go.onclick = async () => {
      go.disabled = true; err.textContent = '';
      go.lastElementChild.textContent = 'Signing in…';
      try {
        const r = await ask('signIn');
        token = r.token; tokenAt = Date.now(); email = r.email;
        box.remove(); resolve();
      } catch (e) {
        go.disabled = false; go.lastElementChild.textContent = 'Continue with Google';
        err.textContent = signInMessage(e.message);
      }
    };
  });
}

function signInMessage(code) {
  if (code === 'cancelled') return 'Sign-in was cancelled. Tap the button to try again.';
  if (code === 'setup') return 'Google sign-in isn\'t switched on for this app yet. Please contact the app owner.';
  if (code === 'offline') return 'No internet connection. Check Wi-Fi or mobile data, then try again.';
  return 'Couldn\'t sign in (' + code + '). Please try again.';
}

function accountCard() {
  const area = document.getElementById('moreArea');
  if (!area || document.getElementById('sbAcct')) return;
  const card = document.createElement('div');
  card.className = 'card sbacct'; card.id = 'sbAcct';
  card.innerHTML = `<div class="ch">Your Google Sheet</div>
    <div class="sub">Every deal is saved to your own spreadsheet in Google Drive.</div>
    <div class="who"><div class="av">${esc((email[0] || '?').toUpperCase())}</div><div class="em">${esc(email)}</div></div>
    <div class="stack"><button class="btn ghost" id="sbOpen">Open my spreadsheet</button>
    <button class="btn ghost" id="sbOut">Sign out</button></div>`;
  area.parentNode.insertBefore(card, area);
  card.querySelector('#sbOpen').onclick = () => native.openUrl(`https://docs.google.com/spreadsheets/d/${sheetId}/edit`);
  card.querySelector('#sbOut').onclick = () => {
    localStorage.removeItem('sb.sheet.' + email);
    native.signOut();
    location.reload();
  };
}

/* ---------------- the store ---------------- */

export function createStore() {
  addStyle();
  const listeners = [];
  let last = null, queue = Promise.resolve();

  const ready = (async () => {
    email = native ? native.account() : '';
    if (email) {
      try { await getToken(true); }
      catch (e) { if (e instanceof SignInError && e.message !== 'offline') email = ''; else throw e; }
    }
    if (!email) await signInScreen();
    document.getElementById('bootMsg').textContent = 'Opening your Google Sheet…';
    sheetId = await findSheet();
    localStorage.setItem('sb.sheet.' + email, sheetId);
    accountCard();
  })();

  const tell = (s, offline) => listeners.forEach(l => l.cb(s, { offline }));

  async function poll() {
    try { const s = await readState(); if (!last || !s || s.rev >= last.rev) last = s || last; tell(s, false); }
    catch (e) { tell(last, true); }
  }

  return {
    subscribe(cb, onError) {
      listeners.push({ cb });
      let failed = false;
      const first = async () => {
        try { await ready; last = await readState(); cb(last, { offline: false }); }
        catch (e) { if (!failed) { failed = true; onError(e); } setTimeout(first, 5000); return; }
        setInterval(() => { if (document.visibilityState !== 'hidden') poll(); }, POLL_MS);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(); });
        window.__sbResume = poll;            // the Android app calls this when it comes back to the front
      };
      first();
    },
    transact(fn) {
      const run = queue.then(async () => {
        await ready;
        let s = rollDay(await readState());                // past 9 AM? start a fresh day first
        s = fn(s) || s;
        s.rev = (s.rev || 0) + 1;
        const live = liveRows(s);
        const at = await placeLive(s, live);
        await writeState(s);
        if (at) await writeLive(at, live).catch(() => {});   // the tab is a copy; the state is what counts
        last = s;
        tell(s, false);
        return s;
      });
      queue = run.catch(() => {});
      return run;
    }
  };
}
