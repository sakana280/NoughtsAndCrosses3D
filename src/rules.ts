export const SIZE = 3;
export const CELLS = SIZE * SIZE * SIZE; // 27
export const EMPTY = 0;
export const X = 1; // human player
export const O = 2; // AI player

export type Coords = [number, number, number];

export function idx(x: number, y: number, z: number): number {
  return x * 9 + y * 3 + z;
}

export function coordsOf(i: number): Coords {
  return [Math.floor(i / 9), Math.floor(i / 3) % 3, i % 3];
}

// The middle cell is deliberately off limits: it can't be chosen with the
// current controls, and banning it adds tactical depth.
export const CENTER = idx(1, 1, 1);

// Unique winning lines: axis, face-diagonal and body-diagonal triples.
export function buildWinLines(): number[][] {
  const directions: Coords[] = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        const canonical =
          dx > 0 || (dx === 0 && dy > 0) || (dx === 0 && dy === 0 && dz > 0);
        if (canonical) directions.push([dx, dy, dz]);
      }
  const lines: number[][] = [];
  for (const [dx, dy, dz] of directions) {
    for (let x = 0; x < SIZE; x++)
      for (let y = 0; y < SIZE; y++)
        for (let z = 0; z < SIZE; z++) {
          const x2 = x + dx, y2 = y + dy, z2 = z + dz;
          const x3 = x + 2 * dx, y3 = y + 2 * dy, z3 = z + 2 * dz;
          if (
            x2 < 0 || x2 >= SIZE || y2 < 0 || y2 >= SIZE || z2 < 0 || z2 >= SIZE ||
            x3 < 0 || x3 >= SIZE || y3 < 0 || y3 >= SIZE || z3 < 0 || z3 >= SIZE
          )
            continue;
          lines.push([idx(x, y, z), idx(x2, y2, z2), idx(x3, y3, z3)]);
        }
  }
  const key = (l: number[]) => [...l].sort((a, b) => a - b).join(',');
  const seen = new Set<string>();
  return lines.filter((l) => {
    const k = key(l);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const WIN_LINES = buildWinLines();

export function checkWin(
  board: Int8Array
): { line: number[]; player: number } | null {
  for (const line of WIN_LINES) {
    const a = board[line[0]];
    if (a !== EMPTY && board[line[1]] === a && board[line[2]] === a) {
      return { line, player: a };
    }
  }
  return null;
}

export function isFull(board: Int8Array): boolean {
  for (let i = 0; i < board.length; i++) {
    if (i === CENTER) continue; // not playable
    if (board[i] === EMPTY) return false;
  }
  return true;
}

export function emptyCells(board: Int8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < board.length; i++) if (i !== CENTER && board[i] === EMPTY) out.push(i);
  return out;
}

function lineScore(board: Int8Array, me: number, opp: number): number {
  let score = 0;
  for (const line of WIN_LINES) {
    let mine = 0, theirs = 0;
    for (const c of line) {
      if (board[c] === me) mine++;
      else if (board[c] === opp) theirs++;
    }
    if (mine === 2 && theirs === 0) score += 12; // open winning threat
    if (mine === 1 && theirs === 0) score += 1;
    if (theirs === 2 && mine === 0) score -= 14; // opponent threatening
    if (mine === 0 && theirs === 0) score += 0.2; // neutral line
  }
  return score;
}

function simulate(board: Int8Array, cell: number, player: number): Int8Array {
  const next = Int8Array.from(board);
  next[cell] = player;
  return next;
}

export function findBestMove(board: Int8Array, me: number, rng: () => number): number {
  const opp = me === X ? O : X;
  const empties = emptyCells(board);
  if (empties.length === 0) return -1;

  // 1. Win now
  for (const c of empties) {
    const next = simulate(board, c, me);
    const w = checkWin(next);
    if (w && w.player === me) return c;
  }
  // 2. Block opponent
  for (const c of empties) {
    const next = simulate(board, c, opp);
    const w = checkWin(next);
    if (w && w.player === opp) return c;
  }

  // 3. Depth-2 minimax (me, then opponent best reply)
  let best = -Infinity;
  let bestCells: number[] = [];
  for (const c of empties) {
    const afterMe = simulate(board, c, me);
    let worst = Infinity;
    let any = false;
    for (const d of emptyCells(afterMe)) {
      any = true;
      const afterOpp = simulate(afterMe, d, opp);
      const w = checkWin(afterOpp);
      if (w && w.player === opp) {
        worst = -100000;
        break;
      }
      const sc = lineScore(afterOpp, me, opp);
      if (sc < worst) worst = sc;
    }
    const score = any ? worst : lineScore(afterMe, me, opp);
    if (score > best + 1e-9) {
      best = score;
      bestCells = [c];
    } else if (Math.abs(score - best) < 1e-9) {
      bestCells.push(c);
    }
  }
  return bestCells[Math.floor(rng() * bestCells.length)];
}
