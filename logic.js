/**
 * Game rules — the same rules the Apps Script version used.
 * Pure functions: they take the saved state and change it.
 */
export const CFG = { PLAYERS: 6, TARGET: 250, RESET_HOUR: 9, TZ: 'Asia/Dhaka' };

export class GameError extends Error {}   // a message meant for the player

export function defaultNames() {
  return Array.from({ length: CFG.PLAYERS }, (_, i) => 'Player ' + (i + 1));
}

export function activeIdx(active) {
  const out = [];
  for (let i = 0; i < CFG.PLAYERS; i++) if (!active || active[i]) out.push(i);
  return out;
}

export function act(b) { return b.act || activeIdx(null); }

export function newBoard(n, a) {
  return { n, act: a, games: [], done: false, winners: [], busted: [], hunters: [] };
}

/** "Game day": anything before 9 AM (Dhaka time) still belongs to the previous night. */
export function dayKey(now = Date.now()) {
  const shifted = new Date(now - CFG.RESET_HOUR * 3600 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: CFG.TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(shifted);
}

export function blankState(names, rev, active) {
  active = active || [true, true, true, true, true, true];
  return {
    names: names || defaultNames(),
    active,
    namesConfirmed: false,
    dayKey: dayKey(),
    sid: Math.random().toString(36).slice(2) + Date.now().toString(36),   // one id per session, for the sheet
    boards: [newBoard(1, activeIdx(active))],
    celebrate: null,
    rev: rev || 0
  };
}

export function totals(b) {
  const t = Array(CFG.PLAYERS).fill(0);
  b.games.forEach(g => g.s.forEach((v, i) => { t[i] += (v || 0); }));
  return t;
}

export function latest(s) {
  for (let bi = s.boards.length - 1; bi >= 0; bi--) {
    const b = s.boards[bi];
    if (b.games.length) return { bi, b, gi: b.games.length - 1, g: b.games[b.games.length - 1] };
  }
  return null;
}

/** Has the board hit 250? Then work out winner / hunter / busted and open the next board. */
export function evaluate(s, bi) {
  const b = s.boards[bi];
  const t = totals(b), a = act(b);
  const vals = a.map(i => t[i]);
  const max = Math.max(...vals), min = Math.min(...vals);
  if (max >= CFG.TARGET) {
    b.done = true;
    b.busted = a.filter(i => t[i] >= CFG.TARGET);
    b.winners = a.filter(i => t[i] === min);
    const lastDeal = b.games[b.games.length - 1].s;
    b.hunters = a.filter(i => lastDeal[i] === 0);
    s.celebrate = { id: (s.rev || 0) + 1, board: b.n, winners: b.winners, hunters: b.hunters, busted: b.busted, totals: t, at: Date.now() };
    if (bi === s.boards.length - 1) s.boards.push(newBoard(b.n + 1, activeIdx(s.active)));
  } else if (b.done) {
    // an edit brought everyone back under 250 — reopen this board
    b.done = false; b.winners = []; b.busted = []; b.hunters = [];
    const next = s.boards[bi + 1];
    if (bi === s.boards.length - 2 && next && next.games.length === 0) s.boards.pop();
    s.celebrate = null;
  }
}

export function cleanScores(arr, a) {
  if (!arr || arr.length !== CFG.PLAYERS) throw new GameError('Please enter a score for every player.');
  return arr.map((v, i) => {
    if (!a.includes(i)) return null;
    const n = Number(v);
    if (v === '' || v === null || !Number.isFinite(n) || Math.floor(n) !== n || n < 0 || n > 9999) {
      throw new GameError('Scores must be whole numbers, 0 or more.');
    }
    return n;
  });
}

export function cleanNames(names) {
  if (!names || names.length !== CFG.PLAYERS) throw new GameError('Please enter all names.');
  return names.map(n => {
    const c = String(n || '').replace(/\s+/g, ' ').trim().slice(0, 18);
    if (!c) throw new GameError('A player name cannot be empty.');
    return c;
  });
}

/** Start a fresh day if it is past 9 AM. Returns the (maybe new) state. */
export function rollDay(s) {
  if (!s) return blankState();
  if (s.dayKey !== dayKey()) return blankState(s.names, s.rev, s.active);
  return s;
}

/* ---------------- actions (each returns the new state) ---------------- */

export function submitDeal(s, p) {
  const bi = s.boards.length - 1, b = s.boards[bi];
  if (!p || p.board !== b.n || p.game !== b.games.length + 1) {
    throw new GameError('Someone else just saved a deal. The screen has been refreshed — please check and try again.');
  }
  b.games.push({ s: cleanScores(p.scores, act(b)), e: 0, t: Date.now() });
  evaluate(s, bi);
  return s;
}

export function editDeal(s, p) {
  const l = latest(s);
  if (!l || !p || l.b.n !== p.board || l.gi + 1 !== p.game) {
    throw new GameError('This deal can no longer be edited because a newer deal has been saved.');
  }
  l.g.s = cleanScores(p.scores, act(l.b));
  l.g.e = 1;
  evaluate(s, l.bi);
  return s;
}

export function setPlayers(s, names, active) {
  const clean = cleanNames(names);
  if (!active || active.length !== CFG.PLAYERS) throw new GameError('Please tick who is playing.');
  active = active.map(Boolean);
  if (active.filter(Boolean).length < 2) throw new GameError('Tick at least 2 players.');
  const b = s.boards[s.boards.length - 1];
  const newAct = activeIdx(active);
  if (b.games.length && newAct.join(',') !== act(b).join(',')) {
    throw new GameError('Who is playing can only be changed before Deal 1 of a game. To rename only, keep the same players ticked.');
  }
  s.names = clean;
  s.active = active;
  if (!b.games.length) b.act = newAct;
  s.namesConfirmed = true;
  return s;
}

export function resetToday(s) {
  return blankState(s.names, s.rev, s.active);
}
