'use strict';

// ---------- Stato e memoria locale (tutto resta sul telefono) ----------
const KEY = { hist: 'sb_hist_v1', act: 'sb_active_v1', set: 'sb_settings_v1' };
const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Memoria piena: esporta il backup'); } };

let SCHEDA = null;
let hist = load(KEY.hist, []);
let active = load(KEY.act, null);
let settings = Object.assign({ sound: true, vibrate: true, deload: false }, load(KEY.set, {}));
let installPrompt = null;

// ---------- Utilità ----------
const seduta = id => SCHEDA.sedute.find(s => s.id === id);
const esercizi = s => s.sezioni.flatMap(z => z.blocchi);
const findEx = id => { for (const s of SCHEDA.sedute) { const e = esercizi(s).find(x => x.id === id); if (e) return e; } return null; };
const tagOf = ex => ex.id.split('-')[1];
const groupOf = ex => tagOf(ex).replace(/\d+$/, '');
const maxRip = ex => { const m = String(ex.rip).match(/(\d+)\D*$/); return m ? parseInt(m[1], 10) : 0; };
const nSerie = ex => (settings.deload ? Math.max(1, ex.serie - 1) : ex.serie);
const parseNum = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n; };
const fmtNum = n => String(Math.round(n * 100) / 100).replace('.', ',');
const fmtTime = sec => String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
const todayStr = () => new Date().toLocaleDateString('sv-SE');
const fmtDate = iso => new Date(iso + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const unitLabel = ex => (ex.unita === 'sec' ? 'sec' : 'rip');

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.add('hidden'), 2600);
}

// ---------- Storico, precompilazione e progressione ----------
function lastSets(sid, exId) {
  for (let i = hist.length - 1; i >= 0; i--) {
    const h = hist[i];
    if (h.sid === sid && h.logs && h.logs[exId]) {
      const done = h.logs[exId].filter(s => s.done);
      if (done.length) return { date: h.date, sets: done };
    }
  }
  return null;
}

// Progressione a doppio intervallo: se nell'ultima seduta tutte le serie hanno raggiunto
// il massimo delle ripetizioni, propone +2,5 kg. In scarico: carichi -10%.
function prefill(ex, i, last) {
  let kg = '';
  let rep = String(maxRip(ex) || '');
  if (last) {
    const ls = last.sets[Math.min(i, last.sets.length - 1)];
    kg = ls.kg == null ? '' : String(ls.kg);
    rep = ls.rep || rep;
    const mr = maxRip(ex);
    const allTop = mr && ex.unita !== 'sec' && last.sets.length >= ex.serie && last.sets.every(s => (parseNum(s.rep) || 0) >= mr);
    let k = parseNum(kg);
    if (k !== null && k > 0) {
      if (allTop) k += 2.5;
      if (settings.deload) k = Math.round(k * 0.9 * 2) / 2;
      kg = String(k).replace('.', ',');
    }
  }
  return { kg, rep };
}

function lastText(last, ex) {
  return last.sets.map(s => {
    const k = parseNum(s.kg);
    const r = s.rep || '?';
    return k ? fmtNum(k) + '×' + r : r + (ex.unita === 'sec' ? ' sec' : '');
  }).join(' · ');
}

// ---------- Allenamento attivo ----------
function startWorkout(sid) {
  const s = seduta(sid);
  const logs = {};
  for (const ex of esercizi(s)) {
    const last = lastSets(sid, ex.id);
    logs[ex.id] = Array.from({ length: nSerie(ex) }, (_, i) => Object.assign(prefill(ex, i, last), { done: false }));
  }
  active = { id: Date.now(), sid, date: todayStr(), start: Date.now(), logs };
  save(KEY.act, active);
  lockScreen();
}

function endWorkout() {
  active = null;
  localStorage.removeItem(KEY.act);
  hideTimer();
  unlockScreen();
}

function finishWorkout() {
  const done = Object.values(active.logs).reduce((n, a) => n + a.filter(l => l.done).length, 0);
  if (!done) {
    if (confirm('Nessuna serie completata. Annullare l\'allenamento?')) { endWorkout(); location.hash = '#/'; }
    return;
  }
  const logs = {}, names = {};
  for (const [id, arr] of Object.entries(active.logs)) {
    const d = arr.filter(l => l.done).map(l => ({ kg: l.kg, rep: l.rep, done: true }));
    if (d.length) { logs[id] = d; const ex = findEx(id); names[id] = ex ? ex.nome : id; }
  }
  const rec = { id: active.id, sid: active.sid, date: active.date, start: active.start, end: Date.now(), deload: settings.deload, logs, names };
  hist.push(rec);
  save(KEY.hist, hist);
  endWorkout();
  toast('Allenamento salvato');
  location.hash = '#/storico/' + rec.id;
}

function nextSet(exId) {
  const all = esercizi(seduta(active.sid));
  const cur = all.find(e => e.id === exId);
  const pending = arr => arr.filter(e => active.logs[e.id].some(l => !l.done));
  const doneN = e => active.logs[e.id].filter(l => l.done).length;
  const pick = ex => ({ ex, k: active.logs[ex.id].findIndex(l => !l.done) });
  const inGroup = pending(all.filter(e => groupOf(e) === groupOf(cur)));
  if (inGroup.length) { inGroup.sort((a, b) => doneN(a) - doneN(b)); return pick(inGroup[0]); }
  const rest = pending(all);
  return rest.length ? pick(rest[0]) : null;
}

function toggleSet(exId, i, row) {
  const log = active.logs[exId][i];
  log.done = !log.done;
  log.kg = row.querySelector('.kg').value;
  log.rep = row.querySelector('.rep').value;
  save(KEY.act, active);
  row.classList.toggle('done', log.done);
  row.querySelector('.ok').textContent = log.done ? '✓' : '';
  if (log.done) {
    primeAudio();
    const ex = findEx(exId);
    startTimer(ex.recupero, ex, exId);
  } else {
    hideTimer();
  }
}

// ---------- Timer di recupero ----------
let tEnd = 0, tTot = 0, tInt = null, tRun = false, audioCtx = null, wl = null;

function primeAudio() {
  if (!settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* senza audio si va avanti con la vibrazione */ }
}

function alarm() {
  if (settings.vibrate && navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 450]);
  if (settings.sound && audioCtx) {
    const t0 = audioCtx.currentTime;
    [[880, 0], [880, 0.28], [1175, 0.56]].forEach(([f, d]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.24);
      o.start(t0 + d); o.stop(t0 + d + 0.26);
    });
  }
}

function startTimer(sec, ex, exId) {
  if (!sec) return;
  tTot = sec; tEnd = Date.now() + sec * 1000; tRun = true;
  $('#t-label').textContent = 'Recupero · ' + ex.nome;
  const n = nextSet(exId);
  $('#t-next').innerHTML = n
    ? 'Prossimo: <b>' + esc(n.ex.nome) + '</b> · serie ' + (n.k + 1) + '/' + active.logs[n.ex.id].length
    : 'Serie finite: puoi terminare l\'allenamento';
  markNext(n);
  const t = $('#timer');
  t.classList.remove('hidden', 'done');
  document.body.classList.add('timer-on');
  clearInterval(tInt);
  tInt = setInterval(tickTimer, 250);
  tickTimer();
}

function tickTimer() {
  if (!tRun) return;
  const ms = tEnd - Date.now();
  $('#t-count').textContent = fmtTime(Math.max(0, Math.ceil(ms / 1000)));
  $('#t-bar').style.width = Math.max(0, Math.min(100, 100 * ms / (tTot * 1000))) + '%';
  if (ms <= 0) {
    tRun = false;
    clearInterval(tInt);
    $('#timer').classList.add('done');
    $('#t-count').textContent = 'Via!';
    alarm();
    setTimeout(() => { if (!tRun) hideTimer(); }, 5000);
  }
}

function hideTimer() {
  tRun = false;
  clearInterval(tInt);
  $('#timer').classList.add('hidden');
  document.body.classList.remove('timer-on');
}

function markNext(n) {
  document.querySelectorAll('.set.next').forEach(e => e.classList.remove('next'));
  if (!n) return;
  const row = $('.set[data-ex="' + n.ex.id + '"][data-i="' + n.k + '"]');
  if (row) { row.classList.add('next'); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}

document.getElementById('timer').addEventListener('click', e => {
  const b = e.target.closest('[data-t]');
  if (b) {
    const v = b.dataset.t;
    if (v === 'skip') { hideTimer(); return; }
    if (!tRun) return;
    const d = parseInt(v, 10);
    tEnd += d * 1000; tTot = Math.max(5, tTot + d);
    tickTimer();
    return;
  }
  if (e.target.closest('#t-close')) hideTimer();
});

async function lockScreen() {
  try {
    if ('wakeLock' in navigator && !wl) {
      wl = await navigator.wakeLock.request('screen');
      wl.addEventListener('release', () => { wl = null; });
    }
  } catch (e) { /* non supportato: nessun problema */ }
}
function unlockScreen() { if (wl) { wl.release().catch(() => {}); wl = null; } }

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { if (active) lockScreen(); tickTimer(); tickElapsed(); }
});

function tickElapsed() {
  const el = $('#elapsed');
  if (!el || !active) return;
  const sec = Math.floor((Date.now() - active.start) / 1000);
  el.textContent = fmtTime(sec);
  el.classList.toggle('warn', sec >= 3600 && sec < 4200);
  el.classList.toggle('over', sec >= 4200);
}

// ---------- Schermate ----------
const pageTop = (title, sub, extra, back) => '<header class="top">' +
  (back ? '<a class="icon" href="' + back + '" aria-label="Indietro">←</a>' : '') +
  '<div><h1>' + title + '</h1>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div>' + (extra || '') + '</header>';

function renderHome() {
  const now = new Date();
  const oggi = SCHEDA.sedute.find(s => s.giorno === now.getDay());
  let h = pageTop('Scheda palestra', esc(now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })),
    '<a class="icon" href="#/impostazioni" aria-label="Impostazioni">⚙</a>');
  if (active) h += '<a class="resume" href="#/s/' + active.sid + '">▶ Riprendi: ' + esc(seduta(active.sid).nome) + '</a>';
  h += '<div class="list">';
  for (const s of SCHEDA.sedute) {
    const ultimo = [...hist].reverse().find(x => x.sid === s.id);
    const isToday = oggi && oggi.id === s.id;
    h += '<a class="seduta' + (isToday ? ' today' : '') + '" href="#/s/' + s.id + '"><div><b>' + esc(s.nome) + '</b><span>' + esc(s.titolo) +
      '</span><small>' + esercizi(s).length + ' esercizi' + (ultimo ? ' · ultima volta ' + fmtDate(ultimo.date) : '') + '</small></div>' +
      (isToday ? '<em>Oggi</em>' : '') + '</a>';
  }
  h += '</div><a class="btn ghost" href="#/storico">Storico allenamenti</a>';
  app.innerHTML = h;
}

function targetText(ex, n) {
  return n + ' × ' + esc(ex.rip) + (ex.unita === 'sec' ? ' sec' : '') + (ex.suffisso ? ' ' + esc(ex.suffisso) : '');
}

function setRow(ex, i, l) {
  return '<div class="set' + (l.done ? ' done' : '') + '" data-ex="' + ex.id + '" data-i="' + i + '">' +
    '<span class="n">' + (i + 1) + '</span>' +
    '<div class="f"><input class="kg" inputmode="decimal" autocomplete="off" value="' + esc(l.kg) + '" placeholder="' + (ex.corpoLibero ? '+' : '') + '0"><span>kg</span></div>' +
    '<span class="x">×</span>' +
    '<div class="f"><input class="rep" inputmode="numeric" autocomplete="off" value="' + esc(l.rep) + '" placeholder="0"><span>' + unitLabel(ex) + '</span></div>' +
    '<button class="ok" aria-label="Serie completata">' + (l.done ? '✓' : '') + '</button></div>';
}

function exCard(ex, live) {
  const sid = ex.id.split('-')[0];
  const last = lastSets(sid, ex.id);
  const logs = live ? (active.logs[ex.id] || []) : null;
  return '<article class="ex" data-ex="' + ex.id + '"><div class="ex-head"><span class="tag">' + esc(tagOf(ex)) + '</span><div><h3>' + esc(ex.nome) +
    '</h3><p class="target">' + targetText(ex, live ? logs.length : nSerie(ex)) + '</p></div></div>' +
    (ex.nota ? '<p class="nota">' + esc(ex.nota) + '</p>' : '') +
    (last ? '<p class="last">Ultima volta (' + fmtDate(last.date) + '): ' + esc(lastText(last, ex)) + '</p>' : '') +
    (live ? '<div class="sets">' + logs.map((l, i) => setRow(ex, i, l)).join('') + '</div><button class="btn small ghost" data-act="addset" data-ex="' + ex.id + '">+ serie</button>' : '') +
    '</article>';
}

function renderSeduta(sid) {
  const s = seduta(sid);
  if (!s) return renderHome();
  const live = !!(active && active.sid === sid);
  if (live) {
    for (const ex of esercizi(s)) {
      if (!active.logs[ex.id]) active.logs[ex.id] = Array.from({ length: nSerie(ex) }, (_, i) => Object.assign(prefill(ex, i, lastSets(sid, ex.id)), { done: false }));
    }
  }
  let h = pageTop(esc(s.nome), esc(s.titolo) + (s.nota ? ' · ' + esc(s.nota) : ''), live ? '<div id="elapsed" class="elapsed">00:00</div>' : '', '#/');
  if (!live && active) h += '<div class="warn">Hai un allenamento in corso (' + esc(seduta(active.sid).nome) + '). <a href="#/s/' + active.sid + '">Riprendi</a></div>';
  if (settings.deload) h += '<div class="banner">Settimana di scarico: una serie in meno e carichi -10%</div>';
  for (const z of s.sezioni) {
    h += '<h2 class="luogo">' + esc(z.luogo) + '</h2>';
    for (const ex of z.blocchi) h += exCard(ex, live);
  }
  if (live) h += '<div class="actions"><button class="btn primary" data-act="finish">Termina allenamento</button><button class="btn ghost danger" data-act="cancel">Annulla allenamento</button></div>';
  else if (!active) h += '<div class="actions"><button class="btn primary" data-act="start" data-sid="' + s.id + '">Inizia allenamento</button></div>';
  app.innerHTML = h;
  if (live) tickElapsed();
}

function summary(h) {
  let sets = 0, vol = 0;
  for (const [id, arr] of Object.entries(h.logs)) {
    const ex = findEx(id);
    for (const s of arr) {
      sets++;
      const k = parseNum(s.kg), r = parseNum(s.rep);
      if (k && r && !(ex && ex.unita === 'sec')) vol += k * r;
    }
  }
  return { sets, vol: Math.round(vol), min: Math.round((h.end - h.start) / 60000) };
}

function renderStorico() {
  let h = pageTop('Storico', hist.length + ' allenamenti', '', '#/');
  if (!hist.length) h += '<p class="hint">Ancora nessun allenamento salvato.</p>';
  for (const x of [...hist].reverse()) {
    const s = seduta(x.sid), sm = summary(x);
    h += '<a class="hrow" href="#/storico/' + x.id + '"><div><b>' + esc(s ? s.nome : x.sid) + '</b><small>' + fmtDate(x.date) + ' · ' + sm.min + ' min · ' + sm.sets + ' serie</small></div><span>' + sm.vol.toLocaleString('it-IT') + ' kg</span></a>';
  }
  app.innerHTML = h;
}

function renderDettaglio(id) {
  const x = hist.find(e => String(e.id) === id);
  if (!x) return renderStorico();
  const s = seduta(x.sid), sm = summary(x);
  let h = pageTop(esc(s ? s.nome : x.sid), fmtDate(x.date) + ' · ' + sm.min + ' min · volume ' + sm.vol.toLocaleString('it-IT') + ' kg' + (x.deload ? ' · scarico' : ''), '', '#/storico');
  for (const [exId, sets] of Object.entries(x.logs)) {
    const ex = findEx(exId);
    h += '<article class="ex"><h3>' + esc((x.names && x.names[exId]) || (ex && ex.nome) || exId) + '</h3>' +
      sets.map((st, i) => {
        const k = parseNum(st.kg);
        return '<div class="rowline"><span>' + (i + 1) + '</span><b>' + (k ? fmtNum(k) + ' kg × ' + esc(st.rep) : esc(st.rep) + (ex && ex.unita === 'sec' ? ' sec' : ' rip')) + '</b></div>';
      }).join('') + '</article>';
  }
  h += '<div class="actions"><button class="btn ghost danger" data-act="delhist" data-id="' + x.id + '">Elimina allenamento</button></div>';
  app.innerHTML = h;
}

function renderImpostazioni() {
  const tg = (k, label) => '<label class="toggle"><span>' + label + '</span><input type="checkbox" data-set="' + k + '"' + (settings[k] ? ' checked' : '') + '></label>';
  let h = pageTop('Impostazioni', 'Scheda ' + esc(SCHEDA.versione), '', '#/');
  h += tg('sound', 'Suono a fine recupero') + tg('vibrate', 'Vibrazione a fine recupero') + tg('deload', 'Settimana di scarico');
  h += '<p class="hint">Scarico: una serie in meno per esercizio e carichi proposti -10%. Da usare ogni quarta settimana.</p>';
  h += '<h2 class="sec">Dati</h2>' +
    '<button class="btn ghost" data-act="exp-json">Esporta backup (JSON)</button><div style="height:8px"></div>' +
    '<button class="btn ghost" data-act="exp-csv">Esporta tabella (CSV)</button><div style="height:8px"></div>' +
    '<button class="btn ghost" data-act="imp">Importa backup (JSON)</button>' +
    '<input id="imp-file" type="file" accept=".json,application/json" hidden>' +
    '<p class="hint">I dati restano solo su questo telefono. Esporta il backup ogni tanto: se cancelli i dati del browser si perdono.</p>';
  if (installPrompt) h += '<button class="btn primary" data-act="install">Installa app</button>';
  else h += '<p class="hint">Per installarla: menu ⋮ di Chrome, poi «Installa app» o «Aggiungi a schermata Home».</p>';
  h += '<h2 class="sec">Zona pericolosa</h2><button class="btn ghost danger" data-act="wipe">Cancella tutti i dati</button>';
  app.innerHTML = h;
}

// ---------- Esporta e importa ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function exportJSON() {
  download('scheda-palestra-' + todayStr() + '.json', JSON.stringify({ app: 'scheda-palestra', versione: 1, esportato: new Date().toISOString(), hist, settings }, null, 1), 'application/json');
}

function exportCSV() {
  const rows = [['data', 'seduta', 'id_esercizio', 'esercizio', 'serie', 'kg', 'ripetizioni', 'scarico']];
  for (const x of hist) {
    const s = seduta(x.sid);
    for (const [id, sets] of Object.entries(x.logs)) {
      const name = (x.names && x.names[id]) || (findEx(id) || {}).nome || id;
      sets.forEach((st, i) => rows.push([x.date, s ? s.nome : x.sid, id, name, i + 1, st.kg, st.rep, x.deload ? 'si' : 'no']));
    }
  }
  const csv = rows.map(r => r.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  download('scheda-palestra-' + todayStr() + '.csv', '﻿' + csv, 'text/csv');
}

function importJSON(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!Array.isArray(d.hist)) throw new Error('formato');
      const ids = new Set(hist.map(h => h.id));
      let n = 0;
      d.hist.forEach(h => { if (!ids.has(h.id)) { hist.push(h); n++; } });
      hist.sort((a, b) => a.start - b.start);
      save(KEY.hist, hist);
      toast('Importati ' + n + ' allenamenti');
      route();
    } catch (e) { toast('File non valido'); }
  };
  r.readAsText(file);
}

// ---------- Eventi ----------
app.addEventListener('click', e => {
  const ok = e.target.closest('.ok');
  if (ok) { const row = ok.closest('.set'); toggleSet(row.dataset.ex, +row.dataset.i, row); return; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  if (a === 'start') { startWorkout(b.dataset.sid); renderSeduta(b.dataset.sid); window.scrollTo(0, 0); }
  else if (a === 'finish') finishWorkout();
  else if (a === 'cancel') { if (confirm('Annullare l\'allenamento? Le serie inserite andranno perse.')) { endWorkout(); location.hash = '#/'; } }
  else if (a === 'addset') {
    const logs = active.logs[b.dataset.ex], prev = logs[logs.length - 1];
    logs.push({ kg: prev ? prev.kg : '', rep: prev ? prev.rep : '', done: false });
    save(KEY.act, active);
    $('.ex[data-ex="' + b.dataset.ex + '"]').outerHTML = exCard(findEx(b.dataset.ex), true);
  }
  else if (a === 'delhist') { if (confirm('Eliminare questo allenamento dallo storico?')) { hist = hist.filter(h => String(h.id) !== b.dataset.id); save(KEY.hist, hist); location.hash = '#/storico'; } }
  else if (a === 'exp-json') exportJSON();
  else if (a === 'exp-csv') exportCSV();
  else if (a === 'imp') $('#imp-file').click();
  else if (a === 'install' && installPrompt) { installPrompt.prompt(); installPrompt = null; }
  else if (a === 'wipe') {
    if (confirm('Cancellare TUTTI i dati (storico e allenamento in corso)? Non si può annullare.')) {
      hist = []; endWorkout(); localStorage.removeItem(KEY.hist); toast('Dati cancellati'); location.hash = '#/';
    }
  }
});

app.addEventListener('input', e => {
  const row = e.target.closest('.set');
  if (!row || !active) return;
  const exId = row.dataset.ex, i = +row.dataset.i, logs = active.logs[exId], log = logs[i];
  if (e.target.classList.contains('kg')) {
    log.kg = e.target.value;
    log.manual = true;
    logs.forEach((l, j) => {
      if (j > i && !l.done && !l.manual) {
        l.kg = log.kg;
        const inp = $('.set[data-ex="' + exId + '"][data-i="' + j + '"] .kg');
        if (inp) inp.value = log.kg;
      }
    });
  } else {
    log.rep = e.target.value;
  }
  save(KEY.act, active);
});

app.addEventListener('change', e => {
  if (e.target.matches('[data-set]')) {
    settings[e.target.dataset.set] = e.target.checked;
    save(KEY.set, settings);
    if (e.target.dataset.set === 'sound' && e.target.checked) primeAudio();
  } else if (e.target.id === 'imp-file' && e.target.files[0]) {
    importJSON(e.target.files[0]);
  }
});

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });

// ---------- Navigazione ----------
function route() {
  const parts = (location.hash || '#/').split('/');
  const a = parts[1] || '', b = parts[2];
  if (a === 's') renderSeduta(b);
  else if (a === 'storico') (b ? renderDettaglio(b) : renderStorico());
  else if (a === 'impostazioni') renderImpostazioni();
  else renderHome();
  if (a !== 's') window.scrollTo(0, 0);
}

async function init() {
  try {
    const r = await fetch('scheda.json', { cache: 'no-cache' });
    SCHEDA = await r.json();
  } catch (e) {
    app.innerHTML = '<p class="loading">Impossibile caricare la scheda.</p>';
    return;
  }
  window.addEventListener('hashchange', route);
  route();
  setInterval(tickElapsed, 1000);
  if (active) lockScreen();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
init();
