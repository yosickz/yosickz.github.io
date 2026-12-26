/* Multiplayer online (até 4 jogadores) - arquivo separado, não altera o jogo original.
   Quem cria a sala roda a partida; os convidados mandam os botões e recebem a tela. */
'use strict';
(() => {
const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js';
const PREFIX = 'arenapx-';
const KEYS = ['l','r','u','d','jump','atk','spc','shd','grab'];
let role = null, peer = null, conn = null, code = '', playing = false, tick = 0, sounds = [], lastSent = '';
let guests = [];   // no host: {conn, id, held, taps, fighter}
let lobby = {players: [], stage: 0, time: 120, items: true};
const num = (v, max) => Math.max(0, Math.min(max, v | 0));
const send = (c, m) => { if (c && c.open) c.send(m); };

/* ---------- conexão ---------- */
function load(then) {
  if (window.Peer) return then();
  const s = document.createElement('script');
  s.src = LIB; s.onload = then; s.onerror = () => toast('Sem internet: não deu para carregar o online.');
  document.head.appendChild(s);
}
function leave(msg) {
  const p = peer;
  role = null; peer = null; conn = null; guests = []; playing = false; code = '';
  if (p) p.destroy();
  if (msg) toast(msg);
}
function lobbyState() {
  lobby.players = [sel.p1].concat(guests.map(g => g.id));
  guests.forEach((g, i) => send(g.conn, {t: 'lobby', lobby, you: i + 1}));
}
function host() {
  load(() => {
    role = 'host';
    code = Array.from({length: 5}, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.random() * 32 | 0]).join('');
    peer = new Peer(PREFIX + code);
    peer.on('error', () => { leave('Erro de conexão. Tente criar de novo.'); });
    peer.on('connection', c => {
      const g = {conn: c, id: 0, held: {}, taps: {}, fighter: null};
      c.on('data', m => {
        if (!m) return;
        if (m.t === 'hi') {
          if (!guests.includes(g)) {
            if (playing || guests.length >= 3) return send(c, {t: 'full'});
            guests.push(g);
          }
          if (!playing) g.id = num(m.id, F.length - 1);
          lobbyState();
        } else if (m.t === 'in') {
          for (const k of KEYS) { g.held[k] = m.held && m.held[k] ? 1 : 0; if (m.taps && m.taps[k]) g.taps[k] = 1; }
        }
      });
      c.on('close', () => {
        guests = guests.filter(x => x !== g);
        if (g.fighter) { g.fighter.out = 1e9; g.fighter.stocks = 0; }
        lobbyState();
      });
    });
    lobbyState();
  });
}
function join() {
  const typed = (prompt('Código da sala:') || '').trim().toUpperCase();
  if (!typed) return;
  load(() => {
    role = 'guest'; code = typed; lobby = {players: [], stage: 0, time: 120, items: true};
    peer = new Peer();
    peer.on('error', () => leave('Não achei essa sala.'));
    peer.on('open', () => {
      conn = peer.connect(PREFIX + code);
      conn.on('open', () => send(conn, {t: 'hi', id: sel.p1}));
      conn.on('data', receive);
      conn.on('close', () => { leave('A sala foi fechada.'); M = null; screen = 'online'; });
    });
  });
}

/* ---------- partida no host ---------- */
function startOnline() {
  const players = [{id: sel.p1, cpu: false}].concat(guests.map(g => ({id: g.id, cpu: true, lv: 1})));
  startMatch({mode: 'vs', players, stage: lobby.stage, time: lobby.time, stocks: 0, items: lobby.items});
  guests.forEach((g, i) => { g.fighter = M.fs[i + 1]; g.fighter.net = g; g.held = {}; g.taps = {}; });
  playing = true; screen = 'game';
  guests.forEach(g => send(g.conn, {t: 'start', stage: lobby.stage, time: lobby.time}));
}
const originalThink = think;
think = function (o) {
  if (!o.net) return originalThink(o);
  o.in = Object.assign({}, o.net.held);
  o.tp = Object.assign({}, o.net.taps);
  for (const k in o.tp) o.in[k] = 1;
  o.net.taps = {};
};
const originalTone = tone;
tone = function (...a) { if (role === 'host' && playing && sounds.length < 12) sounds.push(a); return originalTone(...a); };

function snapshot() {
  return {
    t: M.t, time: M.time, count: M.count, over: M.over, banner: M.banner, shake: M.shake, paused: M.paused,
    cam: M.cam, fx: M.fx, ball: M.ball,
    fs: M.fs.map(o => ({id: o.id, slot: o.slot, cpu: o.cpu, x: o.x, y: o.y, vx: o.vx, vy: o.vy, face: o.face,
      ground: o.ground ? 1 : null, pct: o.pct, act: o.act && {name: o.act.name, t: o.act.t, counter: o.act.counter},
      stun: o.stun, shielding: o.shielding, shield: o.shield, inv: o.inv, dodge: o.dodge, kos: o.kos, falls: o.falls,
      out: o.out, stocks: o.stocks, charge: o.charge, power: o.power, ang: o.ang, hold: o.hold ? 1 : null})),
    shots: M.shots.map(s => ({x: s.x, y: s.y, vx: s.vx, vy: s.vy, r: s.r, c: s.c, type: s.type,
      boomerang: s.boomerang, own: M.fs.indexOf(s.own)})),
    items: M.items.map(i => ({k: i.k, x: i.x, y: i.y}))
  };
}

/* ---------- convidado ---------- */
function receive(m) {
  if (m.t === 'full') { leave('Sala cheia ou partida em andamento.'); screen = 'online'; }
  else if (m.t === 'lobby') { lobby = m.lobby; if (!playing) screen = 'online'; }
  else if (m.t === 'start') {
    startMatch({mode: 'vs', players: [{id: 0, cpu: false}], stage: m.stage, time: m.time, stocks: 0, items: false});
    M.fs = []; playing = true; lastSent = ''; screen = 'game';
  } else if (m.t === 'state' && playing && M) {
    const s = m.s;
    s.fs.forEach(o => { o.f = F[o.id]; });
    s.shots.forEach(q => { q.own = s.fs[q.own] || null; });
    Object.assign(M, s, {paused: s.paused || M.paused && M.localPause});
    for (const a of m.sounds) originalTone(...a);
  } else if (m.t === 'end') {
    playing = false; M = null; screen = 'results';
    result = {rank: m.rank, coins: 0, xp: 0, title: m.title, next: () => { screen = 'online'; SFX.ui(); }};
  } else if (m.t === 'abort') { playing = false; M = null; screen = 'online'; toast('O dono da sala encerrou a partida.'); }
}
const originalStep = step;
step = function () {
  if (!(role === 'guest' && playing)) return originalStep();
  const held = {}, taps = Object.assign({}, tap);
  for (const k of KEYS) held[k] = keys[k] ? 1 : 0;
  const now = JSON.stringify(held);
  if (now !== lastSent || Object.keys(taps).length) { send(conn, {t: 'in', held, taps}); lastSent = now; }
  for (const k in tap) delete tap[k];
};
const originalRender = renderMatch;
renderMatch = function () {
  if (!role || !M) return originalRender();
  const originalTxt = txt;
  txt = (s, ...a) => originalTxt(s === 'CPU' ? 'ON' : s, ...a);   // nome sobre os outros jogadores
  try { originalRender(); } finally { txt = originalTxt; }
};

/* ---------- telas ---------- */
const originalMenu = SCREENS.menu;
SCREENS.menu = () => {
  originalMenu();
  btn(14, 208, 140, 32, 'ONLINE', '#1f8f8a', () => go('online'), null, 12);
};
SCREENS.online = () => {
  backdrop();
  btn(10, 10, 52, 22, '← SAIR', '#5a4d8c', () => { leave(); go('menu'); }, null, 9);
  txt('MULTIPLAYER ONLINE', W / 2, 22, 18);
  const changeChar = d => {
    let i = sel.p1;
    do { i = (i + d + F.length) % F.length; } while (!save.owned.includes(i));
    sel.p1 = save.sel = i; persist();
    if (role === 'host') lobbyState(); else if (role === 'guest') send(conn, {t: 'hi', id: i});
  };
  if (!role) {
    btn(200, 110, 240, 46, 'CRIAR SALA', '#f07818', host, 'você passa o código aos amigos', 18);
    btn(200, 172, 240, 46, 'ENTRAR EM SALA', '#2f6fe8', join, 'digite o código recebido', 18);
  } else {
    txt('SALA: ' + code, W / 2, 56, 22, '#ffe27a');
    for (let i = 0; i < 4; i++) {
      const x = 26 + i * 150, id = lobby.players[i];
      box(x, 80, 138, 140, '#2e2670'); box(x, 80, 138, 16, PCOL[i]);
      txt(i ? 'JOGADOR ' + (i + 1) : 'DONO DA SALA', x + 69, 88, 10);
      if (id === undefined) txt('aguardando...', x + 69, 150, 11, '#aab');
      else { drawFighter(F[id], x + 69, 190, 1, 'idle', T + i * 20, 1.9); txt(F[id].n.toUpperCase(), x + 69, 208, 10); }
    }
    btn(220, 232, 40, 28, '◀', '#5a4d8c', () => changeChar(-1));
    txt('SEU LUTADOR', W / 2, 246, 12);
    btn(380, 232, 40, 28, '▶', '#5a4d8c', () => changeChar(1));
    if (role === 'host') {
      btn(26, 280, 170, 28, 'FASE: ' + STAGES[lobby.stage].n, '#4a5578', () => { lobby.stage = (lobby.stage + 1) % STAGES.length; lobbyState(); }, null, 10);
      btn(206, 280, 110, 28, `TEMPO ${lobby.time / 60} MIN`, '#4a5578', () => { lobby.time = lobby.time >= 300 ? 60 : lobby.time + 60; lobbyState(); }, null, 10);
      btn(326, 280, 110, 28, 'ITENS: ' + (lobby.items ? 'SIM' : 'NÃO'), '#4a5578', () => { lobby.items = !lobby.items; lobbyState(); }, null, 10);
      btn(470, 276, 140, 40, 'COMEÇAR', guests.length ? '#e0307a' : '#5a5470', () => { if (guests.length) startOnline(); else toast('Espere alguém entrar.'); }, null, 16);
    } else {
      txt('Esperando o dono da sala começar...', W / 2, 296, 12, '#8fd8ff');
    }
  }
};

/* ---------- envio e saída, a cada quadro ---------- */
const originalFrame = frame;
frame = function () {
  originalFrame();
  tick++;
  if (!role || !playing) return;
  if (role === 'host') {
    if (screen === 'game' && M) {
      if (tick % 2 === 0) { const s = snapshot(); guests.forEach(g => send(g.conn, {t: 'state', s, sounds})); sounds = []; }
    } else {
      playing = false;
      guests.forEach(g => { g.fighter = null; });
      if (screen === 'results') {
        guests.forEach(g => send(g.conn, {t: 'end', rank: result.rank, title: result.title}));
        result.next = () => { screen = 'online'; SFX.ui(); lobbyState(); };
      } else {
        guests.forEach(g => send(g.conn, {t: 'abort'}));
        screen = 'online'; lobbyState();
      }
    }
  } else if (screen !== 'game') {   // convidado saiu pelo menu de pausa
    leave('Você saiu da sala.');
  }
};
})();
