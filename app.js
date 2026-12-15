/**
 * Scoreboard — phone app screens.
 * The scores live in Firebase; every phone sees changes instantly.
 */
import * as R from './logic.js';

const N = 6, TARGET = R.CFG.TARGET;
const COLORS = ['#5B8CFF','#3DDC97','#FFB547','#B57BFF','#2EC5E6','#FF7AB6'];

let store = null;
let S = null, REV = -1, welcomed = false;
let mode = 'new', editTarget = '', draftKey = '', draft = ['','','','','',''];
let namesDirty = false, saving = false, shownCeleb = null;
let justSaved = false, bgSaving = false;

const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ini = n => { const p = String(n).trim().split(/\s+/); return ((p[0]||'?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); };
const cur = () => S.boards[S.boards.length - 1];
const totals = R.totals, act = R.act;
const lowestIn = (t, a) => { const m = Math.min(...a.map(i => t[i])); return a.filter(i => t[i] === m); };
let WINS = [0,0,0,0,0,0];
const calcWins = () => { const w = [0,0,0,0,0,0]; S.boards.forEach(b => { if (b.done) b.winners.forEach(i => w[i]++); }); return w; };
const winTag = i => WINS[i] ? `<span class="wins">(${WINS[i]} win${WINS[i] > 1 ? 's' : ''})</span> ` : '';
const label = i => winTag(i) + esc(S.names[i]);
const latest = () => R.latest(S);
const avatar = i => `<div class="av" style="--c:${COLORS[i]}">${esc(ini(S.names[i]))}</div>`;

/* ---------------- saving ---------------- */
const ACTIONS = {
  submitGame: (s, p) => R.submitDeal(s, p),
  editGame:   (s, p) => R.editDeal(s, p),
  setPlayers: (s, names, active) => R.setPlayers(s, names, active),
  resetToday: s => R.resetToday(s),
  roll:       s => s
};
function server(fn, args, ok, fail){
  store.transact(s => ACTIONS[fn](s, ...(args || [])))
    .then(s => ok && ok(s))
    .catch(e => (fail || (err => toast(cleanErr(err), 'err')))(e));
}
function cleanErr(e){
  if (e instanceof R.GameError) return e.message;
  return 'Not saved — check the internet and try again.';
}

function take(state){
  if (!state) return;
  if (S && state.rev < S.rev) return;               // an older answer never overwrites newer scores
  S = state; REV = S.rev; WINS = calcWins();
  $('#boot').classList.add('hidden');
  renderPhone();
  celebrate(Date.now());
}
function setLive(ok){
  const el = $('#live'); if (!el) return;
  el.classList.toggle('off', !ok);
  const t = el.querySelector('span:last-child'); if (t) t.textContent = ok ? 'Live' : 'Offline';
}

/* ---------------- notice + modal ---------------- */
let noticeTimer = null;
function toast(msg, kind){
  const slot = $('#noticeSlot'); if (!slot) return;
  slot.innerHTML = `<div class="notice ${kind || ''}">${esc(msg)}</div>`;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => slot.innerHTML = '', 3500);
}
function modal(o){
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="sheet"><h3>${esc(o.title)}</h3><p>${esc(o.body)}</p>
    <div class="two"><button class="btn ghost" data-x>Cancel</button><button class="btn ${o.danger ? 'danger' : 'primary'}" data-ok>${esc(o.ok || 'OK')}</button></div></div>`;
  document.body.appendChild(m);
  m.addEventListener('click', e => {
    if (e.target === m || e.target.hasAttribute('data-x')) m.remove();
    if (e.target.hasAttribute('data-ok')) { m.remove(); o.onOk && o.onOk(); }
  });
}

/* ---------------- screens ---------------- */
function go(tab){
  $$('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + tab));
  $$('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#savebar').classList.toggle('hidden', tab !== 'score');
  window.scrollTo(0, 0);
}

function renderPhone(){
  const b = cur();
  $('#subline').textContent = `Game ${b.n} · Deal ${b.games.length + 1}`;
  const needNames = S.boards.length === 1 && b.games.length === 0 && !S.namesConfirmed;
  if (needNames && !welcomed){ welcomed = true; go('players'); }
  if (mode === 'edit'){
    const l = latest();
    if (!l || `${l.b.n}-${l.gi + 1}` !== editTarget){ mode = 'new'; draftKey = ''; toast('Edit closed — a newer deal was saved.', 'err'); }
  }
  renderScore(); renderTable(); renderPlayers(needNames); renderMore();
}

function formBase(){
  if (mode === 'edit'){ const l = latest(); return totals(l.b).map((v,i) => v - (l.g.s[i] || 0)); }
  return totals(cur());
}

function renderScore(){
  const b = cur(), t = totals(b), vals = act(b).map(i => t[i]);
  const lead = b.games.length ? Math.max(...vals) : 0;
  const low = b.games.length ? Math.min(...vals) : 0;
  const pctOf = v => Math.max(0, Math.min(100, Math.round(v / TARGET * 100)));
  $('#hero').innerHTML = `<div><div class="k">Now playing</div><div class="h1">Game ${b.n}</div>
    <div class="k2">Next: Deal ${b.games.length + 1} · ${act(b).length} players · ${TARGET} = busted</div></div>
    <div class="rings2">
      <div class="ring low" style="--p:${pctOf(low)}"><div><b>${low}</b><small>LOWEST</small></div></div>
      <div class="ring" style="--p:${pctOf(lead)}"><div><b>${lead}</b><small>HIGHEST</small></div></div>
    </div>`;

  const l = latest();
  if (!l){
    $('#lastCard').innerHTML = `<div class="lastbar"><span>Nothing to edit yet</span><button class="mini" disabled>Edit this game</button></div>`;
  } else {
    const fin = l.bi < S.boards.length - 1 ? ' (final deal)' : '';
    $('#lastCard').innerHTML = `<div class="lastbar">
      <span>Last saved · Game ${l.b.n} · Deal ${l.gi + 1}${fin}</span>
      ${mode !== 'edit' ? '<button class="mini" id="editBtn">Edit this game</button>' : ''}
    </div>`;
    const eb = $('#editBtn');
    if (eb) eb.onclick = () => { mode = 'edit'; editTarget = `${l.b.n}-${l.gi + 1}`; draftKey = ''; renderScore(); $('#editBanner').scrollIntoView({behavior:'smooth'}); };
  }

  if (mode === 'edit'){
    $('#editBanner').innerHTML = `<div class="editbanner"><span>Editing Game ${editTarget.replace('-', ' · Deal ')}</span><button id="cancelEdit">Cancel</button></div>`;
    $('#cancelEdit').onclick = () => { mode = 'new'; draftKey = ''; renderScore(); };
  } else $('#editBanner').innerHTML = '';

  // score boxes are rebuilt only when the deal changes, so typing is never wiped
  const fb = mode === 'edit' ? latest().b : b;
  const key = (mode === 'edit' ? 'e-' + editTarget : `n-${b.n}-${b.games.length + 1}`) + '-' + act(fb).join('');
  if (key !== draftKey){
    const carry = mode === 'new' && !justSaved && draftKey.startsWith('n-') && draft.some(v => v !== '' && v !== '0');
    const oldDeal = draftKey.split('-')[2];
    draftKey = key;
    $('#keepNote').innerHTML = carry
      ? `<div class="keepnote">Deal ${oldDeal} was just saved from another phone. Your numbers are kept — check them before saving as Deal ${b.games.length + 1}.</div>` : '';
    if (!carry) draft = mode === 'edit' ? latest().g.s.map(v => v == null ? '' : String(v)) : ['','','','','',''];   // empty box shows 0 and saves as 0
    justSaved = false;
    const A = act(fb);
    $('#form').innerHTML = A.map(i => `<div class="tile" data-row="${i}" style="--c:${COLORS[i]}">
      <div class="tname" data-nm="${i}"></div>
      <div class="tsub">Total<span class="tafter hidden" data-af="${i}"> → <b class="nt" data-nt="${i}"></b></span></div>
      <div class="ttot" data-bt="${i}"></div>
      <div class="twins" data-w="${i}"></div>
      <input class="sc" data-sc="${i}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" enterkeyhint="${i === A[A.length - 1] ? 'done' : 'next'}" placeholder="0" value="${esc(draft[i])}">
    </div>`).join('');
    $$('#form .sc').forEach(inp => {
      inp.addEventListener('input', () => {
        const i = +inp.dataset.sc; let v = inp.value.replace(/\D/g, '').slice(0, 4);
        if (v.length > 1) v = v.replace(/^0+(?=\d)/, '');
        inp.value = v; draft[i] = v; updatePreview();
      });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); const all = $$('#form .sc'), nx = all[all.indexOf(inp) + 1]; nx ? nx.focus() : inp.blur(); } });
      inp.addEventListener('focus', () => {
        document.body.classList.add('typing');
        setTimeout(() => inp.scrollIntoView({block: 'center', behavior: 'smooth'}), 300);
      });
      inp.addEventListener('blur', () => setTimeout(() => {
        const a = document.activeElement;
        if (!a || !a.classList.contains('sc')) document.body.classList.remove('typing');
      }, 150));
    });
  }
  updatePreview();
  if (!saving) $('#saveBtn').textContent = mode === 'edit' ? `Save changes to Deal ${editTarget.split('-')[1]}` : `Save Deal ${b.games.length + 1}`;
}

function updatePreview(){
  const base = formBase();
  const hb = mode === 'edit' ? latest().b : cur();
  const lowR = hb.games.length ? lowestIn(totals(hb), act(hb)) : [];
  $$('#form .tile').forEach(r => r.classList.toggle('is-low', lowR.includes(+r.dataset.row)));
  for (let i = 0; i < N; i++){
    const nmEl = $(`[data-nm="${i}"]`); if (!nmEl) continue;
    nmEl.textContent = S.names[i];
    const wEl = $(`[data-w="${i}"]`);
    wEl.textContent = WINS[i] ? `${WINS[i]} win${WINS[i] > 1 ? 's' : ''}` : '';
    wEl.classList.toggle('hidden', !WINS[i]);
    $(`[data-bt="${i}"]`).textContent = base[i];
    const n = parseInt(draft[i], 10), nt = base[i] + (isNaN(n) ? 0 : n);
    const el = $(`[data-nt="${i}"]`); el.textContent = nt; el.classList.toggle('hot', nt >= TARGET);
    $(`[data-af="${i}"]`).classList.toggle('hidden', isNaN(n) || n === 0);
  }
}

function onSave(){
  if (saving) return;
  const fb = mode === 'edit' ? latest().b : cur(), A = act(fb);
  const vals = draft.map(v => String(v).trim() === '' ? '0' : String(v).trim());   // empty = 0
  const nums = vals.map((v,i) => A.includes(i) ? parseInt(v, 10) : null);
  let board, game;
  if (mode === 'edit'){ [board, game] = editTarget.split('-').map(Number); }
  else { board = cur().n; game = cur().games.length + 1; }
  const doit = () => {
    if (document.activeElement) document.activeElement.blur();
    document.body.classList.remove('typing');
    saving = true; $('#saveBtn').disabled = true; $('#saveBtn').innerHTML = '<span class="spin"></span>Saving…';
    $('#saveCover').classList.remove('hidden');
    const wasEdit = mode === 'edit';
    const done = () => { saving = false; $('#saveBtn').disabled = false; $('#saveCover').classList.add('hidden'); };
    server(wasEdit ? 'editGame' : 'submitGame', [{board, game, scores: nums}], s => {
      done(); mode = 'new'; draftKey = ''; justSaved = true; draft = ['','','','','',''];
      take(s); toast(wasEdit ? 'Changes saved' : `Deal ${game} saved`, 'ok'); window.scrollTo(0, 0);
    }, e => {
      done(); renderScore();
      toast(e instanceof R.GameError ? e.message : 'Not saved — check the internet and tap Save again. Your numbers are kept.', 'err');
    });
  };
  const zeros = A.filter(i => nums[i] === 0);
  if (zeros.length >= 2){
    const who = zeros.map(i => S.names[i]);
    const list = who.length === 2 ? who.join(' and ') : who.slice(0, -1).join(', ') + ' and ' + who[who.length - 1];
    modal({ title: 'More than one 0', body: `${list} ${who.length === 2 ? 'both' : 'all'} have 0. Save anyway?`, ok: 'Save anyway', onOk: doit });
  } else doit();
}

function boardTable(b){
  const A = act(b), t = totals(b), low = b.games.length ? lowestIn(t, A) : [];
  return `<div class="tblwrap"><table class="sb"><thead><tr><th>Deal</th>${A.map(i => `<th>${label(i)}</th>`).join('')}</tr></thead>
    <tbody>${b.games.map((g,gi) => `<tr><td class="gn">${gi + 1}${g.e ? '<i class="ed">✎</i>' : ''}</td>${A.map(i => `<td>${g.s[i]}</td>`).join('')}</tr>`).join('') ||
      `<tr><td colspan="${A.length + 1}" class="gn" style="padding:16px">No deals yet</td></tr>`}</tbody>
    <tfoot><tr><td class="gn">Total</td>${A.map(i => `<td class="${low.includes(i) ? 'low' : ''}">${t[i]}</td>`).join('')}</tr></tfoot></table></div>`;
}
function resultLine(b){
  const H = b.hunters || [];
  return `Winner: <b>${esc(b.winners.map(i => S.names[i]).join(' & '))}</b>` +
    (H.length ? ` · Hunter: <span class="hunt">${esc(H.map(i => S.names[i]).join(' & '))}</span>` : '') +
    ` · Busted: <em>${esc(b.busted.map(i => S.names[i]).join(' & '))}</em>`;
}
function renderTable(){
  const b = cur();
  let h = `<div class="card"><div class="ch"><span>Game ${b.n}</span><span class="badge ok">In play</span></div>
    <div class="sub">Lowest total (winning) is shown in green. ✎ = edited deal.</div>${boardTable(b)}</div>`;
  S.boards.slice(0, -1).reverse().forEach(pb => {
    h += `<details class="card past"><summary><div class="pastline"><b>Game ${pb.n}</b><span class="badge">${pb.games.length} deals · tap to view</span></div>
      <div class="res">${resultLine(pb)}</div></summary>${boardTable(pb)}</details>`;
  });
  $('#tableArea').innerHTML = h;
}

function renderPlayers(needNames){
  $('#welcome').innerHTML = needNames ? `<div class="card welcome"><div class="ch">New day, fresh games ☀️</div>
    <div class="sub">Tick who's playing today (2 to 6 players) and check the names. Then tap <b>Start playing</b>.</div></div>` : '';
  $('#saveNames').textContent = needNames ? 'Start playing' : 'Save players';
  const locked = cur().games.length > 0;
  $('#lockNote').innerHTML = locked
    ? `<div class="locknote">Game ${cur().n} has started, so who's playing is locked until it ends. You can still rename players.</div>` : '';
  if (namesDirty && $('#nameRows').children.length){ $$('#nameRows [data-act]').forEach(c => c.disabled = locked); return; }
  const on = act(cur());
  $('#nameRows').innerHTML = S.names.map((n,i) => `<div class="prow ${on.includes(i) ? '' : 'off'}" data-prow="${i}">
    <label class="tick"><input type="checkbox" data-act="${i}" ${on.includes(i) ? 'checked' : ''} ${locked ? 'disabled' : ''} aria-label="Playing"><span></span></label>
    ${avatar(i)}<input data-name="${i}" maxlength="18" value="${esc(n)}" placeholder="Player ${i + 1}"></div>`).join('');
  $$('#nameRows [data-name]').forEach(inp => inp.addEventListener('input', () => {
    namesDirty = true;
    inp.previousElementSibling.textContent = ini(inp.value || '?');
  }));
  $$('#nameRows [data-act]').forEach(c => c.addEventListener('change', () => {
    namesDirty = true;
    $(`[data-prow="${c.dataset.act}"]`).classList.toggle('off', !c.checked);
  }));
}
function saveNames(){
  const active = $$('#nameRows [data-act]').map(c => c.checked);
  const names = $$('#nameRows [data-name]').map((inp, i) => inp.value.trim() || (active[i] ? '' : S.names[i]));
  if (active.filter(Boolean).length < 2) return toast('Tick at least 2 players.', 'err');
  if (names.some(n => !n)) return toast('Please type a name for every ticked player.', 'err');
  const wasStart = $('#saveNames').textContent === 'Start playing';
  // show the change straight away, save in the background
  const before = JSON.parse(JSON.stringify(S));
  const b = cur();
  if (!b.games.length) b.act = active.map((a, i) => a ? i : -1).filter(i => i >= 0);
  S.names = names; S.active = active; S.namesConfirmed = true;
  namesDirty = false; draftKey = ''; justSaved = true;
  renderPhone(); toast('Players saved', 'ok');
  if (wasStart) go('score');
  bgSaving = true;
  server('setPlayers', [names, active], s => { bgSaving = false; justSaved = true; take(s); }, e => {
    bgSaving = false;
    S = before; draftKey = ''; justSaved = true; namesDirty = false;
    renderPhone();
    toast(e instanceof R.GameError ? e.message : 'Players not saved — check the internet and try again. The previous names are back.', 'err');
  });
}

let moreBuilt = false;
function renderMore(){
  if (moreBuilt) return; moreBuilt = true;
  $('#moreArea').innerHTML = `
    <div class="card"><div class="ch">Rules</div>
      <div class="info"><span>Winner</span><b>Lowest total</b></div>
      <div class="info"><span>Busted at</span><b>${TARGET} points</b></div>
      <div class="info"><span>Hunter</span><b>0 in the final deal</b></div>
      <div class="info"><span>Edit a deal</span><b>Until next deal is saved</b></div>
      <div class="info"><span>Players</span><b>2 to 6</b></div>
      <div class="info"><span>Fresh start</span><b>Every day at 9:00 AM</b></div></div>
    <div class="card"><div class="ch">Start over</div>
      <div class="sub">Starts again from Game 1. Every deal already played stays in the Live Scores tab of the Google Sheet. Names are kept.</div>
      <div class="stack"><button class="btn danger" id="resetBtn">Reset today's games</button></div></div>`;
  $('#resetBtn').onclick = () => modal({ title: 'Reset today\'s games?', danger: true, ok: 'Yes, reset',
    body: 'The app starts again from Game 1, Deal 1. All deals played so far stay in the Live Scores tab.',
    onOk: () => server('resetToday', [], s => { mode = 'new'; draftKey = ''; justSaved = true; take(s); toast('Games reset', 'ok'); go('score'); }) });
}

/* ---------------- winner screen ---------------- */
function celebrate(now){
  const c = S.celebrate, el = $('#blast');
  if (!c){ if (!el.classList.contains('hidden')) hideBlast(); return; }
  if (shownCeleb === c.id) return;
  shownCeleb = c.id;
  if (now - c.at > 90000) return;               // old news — don't replay
  const nm = i => S.names[i];
  $('#bKick').textContent = `Game ${c.board} complete`;
  const bn = $('#bName'); bn.textContent = c.winners.map(nm).join(' & '); bn.style.fontSize = '';
  const w = WINS[c.winners[0]] || 1;
  $('#bSub').textContent = `Lowest score · ${c.totals[c.winners[0]]} · ${w} game win${w > 1 ? 's' : ''} today`;
  const H = c.hunters || [];
  $('#bHuntWrap').classList.toggle('hidden', !H.length);
  $('#bHunt').innerHTML = H.map(i => `<span class="huntchip">${esc(nm(i))}</span>`).join('');
  $('#bLowLabel').textContent = `Busted at ${TARGET}`;
  $('#bLow').innerHTML = c.busted.map(i => `<span class="lowchip">${esc(nm(i))} <b>${c.totals[i]}</b></span>`).join('');
  el.classList.remove('hidden', 'play'); void el.offsetWidth;
  let fs = parseFloat(getComputedStyle(bn).fontSize);
  while (bn.scrollWidth > bn.clientWidth + 1 && fs > 20){ fs -= 3; bn.style.fontSize = fs + 'px'; }
  el.classList.add('play');
  confetti(4500);                                // stays on screen until Continue is tapped
}
function hideBlast(){ $('#blast').classList.add('hidden'); $('#blast').classList.remove('play'); }

let confRun = 0;
function confetti(ms){
  const cv = $('#confetti'), ctx = cv.getContext('2d'), run = ++confRun;
  const k = Math.min(devicePixelRatio || 1, 1.5);
  const W = cv.width = innerWidth * k, H = cv.height = innerHeight * k;
  const cols = ['#FFC857','#5B8CFF','#3DDC97','#FF7AB6','#B57BFF','#2EC5E6','#ffffff'];
  const P = [];
  const burst = (n, x, y) => { for (let i = 0; i < n; i++){ const a = Math.random() * Math.PI * 2, s = (6 + Math.random() * 14) * k;
    P.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6 * k, w: (6 + Math.random() * 8) * k, h: (4 + Math.random() * 6) * k,
      r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[i % cols.length]}); } };
  burst(130, W / 2, H * .45);
  setTimeout(() => burst(60, W * .2, H * .35), 600);
  setTimeout(() => burst(60, W * .8, H * .35), 1100);
  const end = performance.now() + ms;
  (function frame(){
    if (run !== confRun) return;
    ctx.clearRect(0, 0, W, H);
    P.forEach(p => { p.vx *= .985; p.vy = p.vy * .985 + .35 * k; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
    if (performance.now() < end && !$('#blast').classList.contains('hidden')) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
  })();
}

/* ---------------- start ---------------- */
export function start(theStore){
  store = theStore;
  $('#bClose').onclick = hideBlast;
  $$('.tabbar button').forEach(b => b.onclick = () => go(b.dataset.tab));
  $('#saveBtn').onclick = onSave;
  $('#saveNames').onclick = saveNames;
  const home = () => { hideBlast(); go('score'); };
  $('#homeBrand').onclick = home;
  $('#homeBrand').onkeydown = e => { if (e.key === 'Enter') home(); };

  let rolling = false;
  const needRoll = s => !s || s.dayKey !== R.dayKey();
  const roll = () => { if (rolling) return; rolling = true; store.transact(s => s).catch(() => {}).finally(() => { rolling = false; }); };

  store.subscribe((s, meta) => {
    setLive(!meta.offline);
    if (needRoll(s)) { if (!meta.offline) roll(); if (!s) return; }
    if (bgSaving) return;                        // a name change is on its way — don't flicker back
    take(s);
  }, () => { setLive(false); $('#bootMsg').textContent = 'Can\'t connect. Check the internet — the app will keep trying.'; });

  setInterval(() => { if (S && needRoll(S)) roll(); }, 60000);   // fresh start at 9 AM even if the app stays open
  window.addEventListener('online', () => setLive(true));
  window.addEventListener('offline', () => setLive(false));

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// When opened for real, connect to Firebase. (Tests load the screens with a pretend store instead.)
if (!window.__TEST_STORE__) {
  import('./store.js').then(m => start(m.createStore())).catch(() => {
    document.getElementById('bootMsg').textContent = 'The app is not set up yet: add your Firebase settings to firebase-config.js.';
  });
} else {
  start(window.__TEST_STORE__);
}
