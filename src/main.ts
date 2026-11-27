import {
  CELLS, EMPTY, X, O, WIN_LINES, CENTER, checkWin, isFull, findBestMove,
} from './rules';
import { GameScene } from './scene';

type Mode = 'ai' | '2p';
const CONFIG = {
  // AI feels snappy but not instant
  AI_DELAY_MS: 520,
};

const board = new Int8Array(CELLS).fill(EMPTY);
const scores = { 1: 0, 2: 0 } as Record<1 | 2, number>;
let turn: 1 | 2 = X;
let mode: Mode = 'ai';
let over = false;
let winner: number | null = null;
let soundsOn = true;
let aiThinking = false;

// ---------- audio ----------
let audioCtx: AudioContext | null = null;
function ensureAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    } catch { /* no audio */ }
  }
  return audioCtx;
}
function tone(freq: number, dur = 0.12, type: OscillatorType = 'triangle', gain = 0.16, delay = 0) {
  if (!soundsOn) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}
const sfx = {
  place: () => tone(540, 0.1, 'triangle', 0.18),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.18, i * 0.11)),
  draw: () => { tone(330, 0.25, 'sine', 0.14); tone(262, 0.3, 'sine', 0.12, 0.18); },
  lose: () => [392, 311, 262].forEach((f, i) => tone(f, 0.2, 'sine', 0.15, i * 0.13)),
  click: () => tone(700, 0.05, 'sine', 0.08),
};

// ---------- dom ----------
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const turnPill = document.getElementById('turn-pill')!;
const winsXEl = document.getElementById('wins-x')!;
const winsOEl = document.getElementById('wins-o')!;
const overlay = document.getElementById('overlay')!;
const overlayKicker = document.getElementById('overlay-kicker')!;
const overlayTitle = document.getElementById('overlay-title')!;
const overlaySub = document.getElementById('overlay-sub')!;
const overlayBtn = document.getElementById('overlay-btn')!;
const restartBtn = document.getElementById('restart-btn')!;
const modeBtn = document.getElementById('mode-btn')!;
const soundBtn = document.getElementById('sound-btn')!;

const scene = new GameScene(canvas);
scene.setInteractive(true);

// ---------- game flow ----------
function updateHud() {
  winsXEl.textContent = String(scores[1]);
  winsOEl.textContent = String(scores[2]);
  if (over) {
    turnPill.textContent = 'Game over';
    turnPill.className = 'turn-pill';
    return;
  }
  if (mode === 'ai' && aiThinking) {
    turnPill.textContent = 'Opponent thinking…';
    turnPill.className = 'turn-pill thinking';
  } else if (mode === 'ai') {
    turnPill.textContent = 'Your move · X';
    turnPill.className = 'turn-pill x';
  } else {
    turnPill.textContent = turn === X ? 'X to move' : 'O to move';
    turnPill.className = `turn-pill ${turn === X ? 'x' : 'o'}`;
  }
}

function showOverlay(kind: 'win' | 'lose' | 'draw') {
  overlayKicker.textContent = 'Game over';
  if (kind === 'win') {
    overlayTitle.textContent = mode === 'ai' ? 'You win!' : 'X wins!';
    overlaySub.textContent = 'Three in a line through the cube.';
  } else if (kind === 'lose') {
    overlayTitle.textContent = mode === 'ai' ? 'Opponent wins' : 'O wins!';
    overlaySub.textContent = 'The cube belongs to O this time.';
  } else {
    overlayTitle.textContent = "It's a draw";
    overlaySub.textContent = 'The full cube is buzzing.';
  }
  overlay.classList.remove('hidden');
}

function hideOverlay() {
  overlay.classList.add('hidden');
}

function finishGame() {
  over = true;
  aiThinking = false;
  scene.setInteractive(false);
  scene.setGhost(null, 1);
  const result = checkWin(board);
  if (result) {
    winner = result.player;
    scores[result.player as 1 | 2]++;
    const line = result.line;
    scene.showWinLine(line, result.player as 1 | 2);
    const youWon = mode === 'ai' && result.player === X;
    if (mode === 'ai' && result.player === O) sfx.lose();
    else sfx.win();
    showOverlay(youWon ? 'win' : mode === 'ai' ? 'lose' : result.player === X ? 'win' : 'lose');
  } else {
    winner = null;
    sfx.draw();
    showOverlay('draw');
  }
  turn = X;
  updateHud();
}

function doPlace(cell: number, player: 1 | 2) {
  if (over || cell < 0 || cell >= CELLS) return;
  if (cell === CENTER) return; // off limits
  if (board[cell] !== EMPTY) return;
  if (player === X && mode === 'ai' && turn !== X) return; // only human places as X
  if (player === O && mode === 'ai' && turn !== O) return; // AI only on O's turn
  if (aiThinking && player === X) return;

  turn = player;
  board[cell] = player;
  scene.placeToken(cell, player);
  sfx.place();
  scene.setGhost(null, player);
  scene.setHighlight(null);

  const result = checkWin(board);
  if (result) {
    winner = result.player;
    finishGame();
    return;
  }
  if (isFull(board)) {
    finishGame();
    return;
  }

  turn = player === X ? O : X;
  updateHud();

  if (mode === 'ai' && turn === O && !over) scheduleAi();
}

function scheduleAi() {
  aiThinking = true;
  updateHud();
  window.setTimeout(() => {
    if (over) return;
    const cell = findBestMove(board, O, Math.random);
    aiThinking = false;
    if (cell >= 0) doPlaceAsAi(cell);
    else updateHud();
  }, CONFIG.AI_DELAY_MS);
}

function doPlaceAsAi(cell: number) {
  doPlace(cell, O);
}

function reset() {
  board.fill(EMPTY);
  turn = X;
  over = false;
  winner = null;
  aiThinking = false;
  scene.clearTokens();
  scene.clearWinLine();
  scene.setGhost(null, 1);
  scene.setHighlight(null);
  scene.setInteractive(true);
  hideOverlay();
  updateHud();
}

scene.onCellClick = (cell) => {
  if (over || aiThinking) return;
  if (cell === CENTER) return; // off limits
  if (board[cell] !== EMPTY) return;
  if (mode === 'ai' && turn !== X) return;
  doPlace(cell, mode === 'ai' ? X : turn);
};

scene.onHoverChange = (cell) => {
  if (over || aiThinking) { scene.setGhost(null, 1); scene.setHighlight(null); return; }
  if (cell === null) { scene.setGhost(null, turn); scene.setHighlight(null); return; }
  if (cell === CENTER) { scene.setGhost(null, turn); scene.setHighlight(null); return; }
  if (board[cell] !== EMPTY) { scene.setGhost(null, turn); scene.setHighlight(null); return; }
  const ghostPlayer = mode === 'ai' ? X : turn;
  scene.setGhost(cell, ghostPlayer as 1 | 2);
  scene.setHighlight(cell);
};

// ---------- buttons ----------
restartBtn.addEventListener('click', () => { sfx.click(); reset(); });
overlayBtn.addEventListener('click', () => { sfx.click(); reset(); });

modeBtn.addEventListener('click', () => {
  sfx.click();
  mode = mode === 'ai' ? '2p' : 'ai';
  modeBtn.textContent = mode === 'ai' ? 'vs AI' : '2 players';
  reset();
});

soundBtn.addEventListener('click', () => {
  soundsOn = !soundsOn;
  soundBtn.textContent = soundsOn ? 'Sound on' : 'Sound off';
  if (soundsOn) sfx.click();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') reset();
});

// ---------- playtest bridge ----------
(globalThis as any).__OHMYGAME_PLAYTEST__ = {
  snapshot() {
    return {
      board: Array.from(board),
      turn,
      mode,
      over,
      winner,
      scores: { ...scores },
      aiThinking,
      winLines: WIN_LINES.length,
    };
  },
  reset() { reset(); },
  setSeed(seed: number) { Math.random = () => (seed += 0x6d2b79f5, ((seed >>> 0) % 100000) / 100000); },
  step() { /* frame-driven */ },
};

reset();
updateHud();
