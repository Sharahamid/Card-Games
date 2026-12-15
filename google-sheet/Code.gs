/**
 * SCOREBOARD → GOOGLE SHEET LINK
 * ------------------------------------------------------------
 * The app now lives on GitHub Pages with Firebase.
 * This small script only receives the scores after every save and
 * writes them into the "Live Scores" tab of this Google Sheet.
 *
 * Paste this in place of the old Code.gs (you can delete Index.html),
 * then Deploy → Manage deployments → pencil → New version → Deploy.
 */

var CFG = { PLAYERS: 6, TZ: 'Asia/Dhaka', LIVE_SHEET: 'Live Scores' };
var NEW_APP_URL = 'https://sharahamid.github.io/Card-Games/';

/** Anyone opening the old link is sent to the new app. */
function doGet() {
  return HtmlService.createHtmlOutput(
    '<meta http-equiv="refresh" content="0; url=' + NEW_APP_URL + '">' +
    '<p style="font-family:sans-serif">The scoreboard has moved: <a href="' + NEW_APP_URL + '" target="_top">open the new app</a>.</p>');
}

/** The app sends the day's scores here after every save. */
function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return ContentService.createTextOutput('busy');
  try {
    var s = JSON.parse(e.postData.contents);
    if (!s || !s.sid || !s.boards) return ContentService.createTextOutput('ignored');
    var props = PropertiesService.getScriptProperties();
    var key = 'live_' + s.sid;
    var where = JSON.parse(props.getProperty(key) || '{}');
    if (where.rev && s.rev <= where.rev) return ContentService.createTextOutput('old');   // a late, older copy
    s.liveRow = where.row || 0;
    s.liveLen = where.len || 0;
    writeLive_(s);
    props.setProperty(key, JSON.stringify({ row: s.liveRow, len: s.liveLen, rev: s.rev }));
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- writing the Live Scores tab ---------------- */

function act_(b) { return b.act || [0, 1, 2, 3, 4, 5]; }

function totals_(b) {
  var t = [0, 0, 0, 0, 0, 0];
  b.games.forEach(function (g) { g.s.forEach(function (v, i) { t[i] += (v || 0); }); });
  return t;
}

function writeLive_(s) {
  var any = s.boards.some(function (b) { return b.games.length > 0; });
  if (!any && !s.liveLen) return;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(CFG.LIVE_SHEET) || ss.insertSheet(CFG.LIVE_SHEET);
  var W = 5 + CFG.PLAYERS;
  var rows = [], kinds = [];
  var time = function (t) { return t ? Utilities.formatDate(new Date(t), CFG.TZ, 'h:mm a') : ''; };
  var names = function (list) { return (list || []).map(function (i) { return s.names[i]; }).join(' & '); };
  var blank = function (arr, a) { return arr.map(function (v, i) { return a.indexOf(i) < 0 || v === null ? '' : v; }); };

  rows.push(['Date', 'Time', 'Game', 'Deal'].concat(s.names).concat(['Result'])); kinds.push('head');
  s.boards.forEach(function (b) {
    if (!b.games.length) return;
    b.games.forEach(function (g, gi) {
      rows.push([s.dayKey, time(g.t), 'Game ' + b.n, 'Deal ' + (gi + 1)].concat(blank(g.s, act_(b))).concat([g.e ? 'edited' : '']));
      kinds.push('game');
    });
    var t = totals_(b);
    rows.push([s.dayKey, '', 'Game ' + b.n, b.done ? 'FINAL TOTAL' : 'Total so far'].concat(blank(t, act_(b))).concat([
      b.done ? 'Winner: ' + names(b.winners) +
        (b.hunters && b.hunters.length ? '  |  Hunter: ' + names(b.hunters) : '') +
        '  |  Busted: ' + names(b.busted) : 'In play'
    ]));
    kinds.push(b.done ? 'final' : 'running');
  });
  var wins = [0, 0, 0, 0, 0, 0];
  s.boards.forEach(function (b) { if (b.done) b.winners.forEach(function (i) { wins[i]++; }); });
  if (wins.some(function (w) { return w > 0; })) {
    rows.push([s.dayKey, '', '', 'GAMES WON'].concat(wins).concat(['Wins today'])); kinds.push('running');
  }

  if (!s.liveRow) {
    var last = sh.getLastRow();
    s.liveRow = last ? last + 2 : 1;
    s.liveLen = 0;
  }
  var start = s.liveRow;
  if (s.liveLen) sh.getRange(start, 1, s.liveLen, W).clearContent().clearFormat();
  sh.getRange(start, 3, rows.length, 2).setNumberFormat('@');
  sh.getRange(start, 1, rows.length, W).setValues(rows);

  var colors = { head: '#1F2A44', game: '#FFFFFF', running: '#EEF2FA', final: '#D6F5E7' };
  var fonts  = { head: '#FFFFFF', game: '#111111', running: '#111111', final: '#0B3D2A' };
  var weight = { head: 'bold', game: 'normal', running: 'bold', final: 'bold' };
  var fill = function (v) { var a = []; for (var i = 0; i < W; i++) a.push(v); return a; };
  sh.getRange(start, 1, rows.length, W)
    .setBackgrounds(kinds.map(function (k) { return fill(colors[k]); }))
    .setFontColors(kinds.map(function (k) { return fill(fonts[k]); }))
    .setFontWeights(kinds.map(function (k) { return fill(weight[k]); }));
  s.liveLen = rows.length;
}
