/* ---------------------- Audio: tiny WebAudio kit ---------------------- */
const AudioKit = (() => {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  let muted = false;
  const setMuted = (v) => (muted = !!v);
  const playBeep = (freq = 600, time = 0.1, type = 'triangle', gain = 0.03) => {
    if (muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.linearRampToValueAtTime(0.0001, now + time);
    o.connect(g); g.connect(ctx.destination);
    o.start(now); o.stop(now + time + 0.02);
  };
  const sweep = (from = 300, to = 900, dur = 0.5, gain = 0.04, type = 'sine') => {
    if (muted) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + 0.05);
    g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur + 0.02);
  };
  return { playBeep, sweep, setMuted };
})();

/* ----------------------------- Confetti ------------------------------ */
const Confetti = (() => {
  const cvs = document.getElementById('confetti');
  const ctx = cvs.getContext('2d');
  let pieces = [], anim;
  const resize = () => { cvs.width = innerWidth; cvs.height = innerHeight; };
  addEventListener('resize', resize); resize();
  const makePiece = () => ({
    x: Math.random() * cvs.width, y: -10, w: 6 + Math.random() * 6, h: 10 + Math.random() * 14,
    vx: -2 + Math.random() * 4, vy: 2 + Math.random() * 4, r: Math.random() * Math.PI, vr: (-0.2 + Math.random() * 0.4)
  });
  const colors = ['#ff5e7e', '#ffd166', '#06d6a0', '#4cc9f0', '#f72585', '#b5179e', '#7209b7', '#3f37c9', '#4895ef', '#4cc9f0'];
  function start(duration = 4000) {
    cancelAnimationFrame(anim);
    pieces = Array.from({ length: 220 }, makePiece);
    const t0 = performance.now();
    (function loop(t) {
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      pieces.forEach((p, i) => {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        if (p.y > cvs.height + 20) pieces[i] = makePiece();
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (t - t0 < duration) anim = requestAnimationFrame(loop);
    })(t0);
  }
  return { start };
})();

/* ------------------------- Board & Game State ------------------------ */
const boardEl = document.getElementById('board');
const gridEl = document.getElementById('grid');
const tokensLayer = document.getElementById('tokens-layer');
const turnEl = document.getElementById('turn');
const diceEl = document.getElementById('dice');
const logBox = document.getElementById('logBox');
const rollBtn = document.getElementById('rollBtn');
const newGameBtn = document.getElementById('newGame');
const playerCountSel = document.getElementById('playerCount');
const playersList = document.getElementById('playersList');
const resultEl = document.getElementById('result');
const diceWrapper = document.querySelector('.dice-wrapper');
const ring = diceWrapper.querySelector('.roll-ring');

const SIZE = 10;
const ladders = { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92 };
const snakes = { 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 };

const state = {
  players: [], // {id,pos,el,finished,rank}
  turn: 0,
  moving: false,
  finishedCount: 0,
  nextRank: 1,
  muted: false,
};

/* ---------------------- Helpers --------------------- */
function createCellElements() {
  const frag = document.createDocumentFragment();
  for (let i = 100; i >= 1; i--) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.n = i;
    frag.appendChild(cell);
  }
  gridEl.appendChild(frag);
}

function idxToCoord(n) {
  const zero = n - 1;
  const rowFromBottom = Math.floor(zero / SIZE);
  const colInRow = zero % SIZE;
  const col = (rowFromBottom % 2 === 0) ? colInRow : (SIZE - 1 - colInRow);

  const w = boardEl.clientWidth;
  const h = boardEl.clientHeight;
  const cellW = w / SIZE;
  const cellH = h / SIZE;

  const rowFromTop = SIZE - 1 - rowFromBottom;

  return { x: col * cellW + cellW / 2, y: rowFromTop * cellH + cellH / 2 };
}

function addLog(msg) {
  const el = document.createElement('div');
  el.className = 'item'; el.textContent = msg;
  logBox.appendChild(el); logBox.scrollTop = logBox.scrollHeight;
}

/* ---------------------- Tokens ---------------------- */
function layoutTokens() {
  const waitingZone = [
    { x: -60, y: boardEl.clientHeight - 60 },
    { x: -60, y: boardEl.clientHeight - 120 },
    { x: -60, y: boardEl.clientHeight - 180 },
    { x: -60, y: boardEl.clientHeight - 240 }
  ];
  const offset = [
    { dx: -10, dy: -10 }, { dx: 10, dy: -10 },
    { dx: -10, dy: 10 }, { dx: 10, dy: 10 }
  ];

  state.players.forEach((p, i) => {
    if (p.pos === 0) {
      const pos = waitingZone[i] || { x: -60, y: 50 * (i + 1) };
      p.el.style.left = pos.x + 'px';
      p.el.style.top = pos.y + 'px';
    } else {
      const pos = Math.max(1, Math.min(100, p.pos));
      const { x, y } = idxToCoord(pos);
      const o = offset[i] || { dx: 0, dy: 0 };
      p.el.style.left = (x + o.dx) + 'px';
      p.el.style.top = (y + o.dy) + 'px';
    }
  });
}

function setupPlayers(count) {
  state.players = []; 
  tokensLayer.innerHTML = ''; 
  playersList.innerHTML = '';
  state.finishedCount = 0; 
  state.nextRank = 1;

  for (let i = 1; i <= count; i++) {
    const el = document.createElement('div');
    el.className = `token p${i}`; 
    el.textContent = i;
    tokensLayer.appendChild(el);
    state.players.push({ id: i, pos: 0, el, finished: false, rank: null });

    const li = document.createElement('li');
    li.innerHTML = `<span class="token p${i}" style="width:14px;height:14px;border-width:2px;margin-left:-10px;margin-top:15px"></span> Player ${i} <span class="muted">(waiting)</span>`;
    playersList.appendChild(li);
  }
  layoutTokens();
}

function setTurn(t) {
  state.turn = t;
  turnEl.textContent = `Player ${state.players[t].id}`;
}

/* ---------------------- Dice ---------------------- */
const pipLayouts = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8], 
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function renderDice(num) {
  diceEl.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const pip = document.createElement('div');
    if (pipLayouts[num].includes(i)) pip.className = 'pip';
    diceEl.appendChild(pip);
  }
}

function playVoice(num) {
  if (state.muted) return;
  const utter = new SpeechSynthesisUtterance(`You rolled ${num}`);
  const voices = speechSynthesis.getVoices();
  const guess = voices.find(v => /female|woman|sara|samantha|zira/i.test(v.name));
  if (guess) utter.voice = guess;
  utter.pitch = 1.1; utter.rate = 1.0;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

async function rollAndMove() {
  if (state.moving) return;
  ring.style.display = 'block';
  resultEl.textContent = 'Rolling…';
  await new Promise(r => setTimeout(r, 700));
  ring.style.display = 'none';

  const val = 1 + Math.floor(Math.random() * 6);
  renderDice(val);
  resultEl.textContent = `Rolled: ${val}`;
  AudioKit.playBeep(420, 0.08, 'square', 0.05);
  setTimeout(() => AudioKit.playBeep(640, 0.08, 'square', 0.04), 60);
  playVoice(val);

  moveCurrent(val);
}

/* ---------------------- Game ---------------------- */
async function moveCurrent(steps) {
  const player = state.players[state.turn];
  if (player.finished) { nextTurn(); return; }

  addLog(`Player ${player.id} rolls ${steps}`);
  state.moving = true;

  // enter board first time
  if (player.pos === 0) {
    player.pos = 1;
    layoutTokens();
    await sleep(300);
    steps--; 
  }

  // move step by step
  for (let i = 0; i < steps; i++) {
    if (player.pos + 1 > 100) break;
    await step(player, player.pos + 1);
  }

  const here = player.pos;

  // snake or ladder
  if (ladders[here]) {
    const to = ladders[here];
    addLog(`🪜 Ladder! ${here} → ${to}`);
    AudioKit.sweep(300, 1000, 0.5, 0.06, 'sine');
    await sleep(250); await jump(player, to);
  } else if (snakes[here]) {
    const to = snakes[here];
    addLog(`🐍 Snake! ${here} → ${to}`);
    AudioKit.sweep(700, 180, 0.55, 0.07, 'sawtooth');
    await sleep(250); await jump(player, to);
  }

  // finish check
  if (player.pos === 100 && !player.finished) {
    player.finished = true;
    player.rank = state.nextRank++;
    state.finishedCount++;
    addLog(`🎉 Player ${player.id} reaches 100 and ranks #${player.rank}`);
    if (player.rank === 1) celebrate(player.id);
    if (state.finishedCount === state.players.length) { endGame(); return; }
  }

  state.moving = false;
  nextTurn();
}

function nextTurn() {
  do { state.turn = (state.turn + 1) % state.players.length; }
  while (state.players[state.turn].finished && state.finishedCount < state.players.length);
  turnEl.textContent = `Player ${state.players[state.turn].id}`;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function step(player, to) {
  player.pos = to; layoutTokens();
  AudioKit.playBeep(520, 0.045, 'triangle', 0.03);
  await sleep(180);
}

async function jump(player, to) {
  player.pos = to; layoutTokens();
  await sleep(260);
}

function celebrate(playerId) {
  turnEl.textContent = `Player ${playerId} finished FIRST!`;
  Confetti.start(5500);
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => AudioKit.playBeep(f, 0.14, 'sine', 0.08), i * 180));
}

function endGame() {
  const winner = state.players.find(p => p.rank === 1) || state.players.reduce((a, b) => a.pos > b.pos ? a : b);
  addLog(`🏆 Game over. Winner: Player ${winner.id}`);
  turnEl.textContent = `🏆 Player ${winner.id} WINS`;
}

function newGame() {
  const count = parseInt(playerCountSel.value, 10);
  setupPlayers(count);
  renderDice(6);
  resultEl.textContent = 'Roll';
  logBox.innerHTML = '';
  addLog(`Game started with ${count} player(s).`);
  setTurn(0);
}

function init() {
  createCellElements();
  newGame();
}

/* ----------------------------- Wire up ------------------------------ */
rollBtn.addEventListener('click', rollAndMove);
diceEl.addEventListener('click', rollAndMove);
newGameBtn.addEventListener('click', newGame);
window.addEventListener('resize', layoutTokens);

document.getElementById('muteBtn').addEventListener('click', (e) => {
  state.muted = !state.muted;
  e.currentTarget.textContent = state.muted ? '🔇' : '🔊';
  AudioKit.setMuted(state.muted);
  if (state.muted) speechSynthesis.cancel();
});

window.addEventListener('pointerdown', () => {
  if (AudioKit && AudioKit._resumed) return;
  try { (new (window.AudioContext || window.webkitAudioContext)()); } catch { }
}, { once: true });

init();
