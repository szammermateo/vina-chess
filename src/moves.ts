import { Board, Color, Move, Piece, PieceType, SIZE, Square } from './types';

type Dir = [number, number]; // [dFile, dRank]

const ORTHO: Dir[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG: Dir[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL: Dir[] = [...ORTHO, ...DIAG];

export function inBounds(f: number, r: number): boolean {
  return f >= 0 && f < SIZE && r >= 0 && r < SIZE;
}

export function pawnDirection(color: Color): number {
  return color === 'red' ? 1 : -1;
}

export function promotionRank(color: Color): number {
  return color === 'red' ? SIZE - 1 : 0;
}

type Generator = (board: Board, from: Square, piece: Piece) => Move[];

function mv(from: Square, f: number, r: number, capture = false): Move {
  const to = { file: f, rank: r };
  return capture ? { from, to, capture: to } : { from, to };
}

/** Slide in each direction; stop at the first piece, capturing it if it's an enemy. */
function slide(board: Board, from: Square, piece: Piece, dirs: Dir[]): Move[] {
  const out: Move[] = [];
  for (const [df, dr] of dirs) {
    let f = from.file + df;
    let r = from.rank + dr;
    while (inBounds(f, r)) {
      const target = board[r][f];
      if (!target) out.push(mv(from, f, r));
      else {
        if (target.color !== piece.color) out.push(mv(from, f, r, true));
        break;
      }
      f += df;
      r += dr;
    }
  }
  return out;
}

/** Slide over empty squares only; never captures. */
function slideEmpty(board: Board, from: Square, dirs: Dir[]): Move[] {
  const out: Move[] = [];
  for (const [df, dr] of dirs) {
    let f = from.file + df;
    let r = from.rank + dr;
    while (inBounds(f, r) && !board[r][f]) {
      out.push(mv(from, f, r));
      f += df;
      r += dr;
    }
  }
  return out;
}

/** Slide to the first piece in each direction; only enemy pieces are captured, nothing else is a move. */
function slideCaptureOnly(board: Board, from: Square, piece: Piece, dirs: Dir[]): Move[] {
  const out: Move[] = [];
  for (const [df, dr] of dirs) {
    let f = from.file + df;
    let r = from.rank + dr;
    while (inBounds(f, r) && !board[r][f]) {
      f += df;
      r += dr;
    }
    if (inBounds(f, r) && board[r][f]!.color !== piece.color) out.push(mv(from, f, r, true));
  }
  return out;
}

/** Cannon-style capture: jump exactly one piece (the screen) and capture the first piece beyond it. */
function jumpCaptures(board: Board, from: Square, piece: Piece, dirs: Dir[]): Move[] {
  const out: Move[] = [];
  for (const [df, dr] of dirs) {
    let f = from.file + df;
    let r = from.rank + dr;
    while (inBounds(f, r) && !board[r][f]) {
      f += df;
      r += dr;
    }
    if (!inBounds(f, r)) continue; // no screen
    f += df;
    r += dr;
    while (inBounds(f, r) && !board[r][f]) {
      f += df;
      r += dr;
    }
    if (inBounds(f, r) && board[r][f]!.color !== piece.color) out.push(mv(from, f, r, true));
  }
  return out;
}

/** Single steps / leaps to fixed offsets; empty or enemy-occupied destinations are allowed. */
function offsets(board: Board, from: Square, piece: Piece, deltas: Dir[]): Move[] {
  const out: Move[] = [];
  for (const [df, dr] of deltas) {
    const f = from.file + df;
    const r = from.rank + dr;
    if (!inBounds(f, r)) continue;
    const target = board[r][f];
    if (!target) out.push(mv(from, f, r));
    else if (target.color !== piece.color) out.push(mv(from, f, r, true));
  }
  return out;
}

const KNIGHT_DELTAS: Dir[] = [
  [1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1],
];

const pikeman: Generator = (board, from, piece) => {
  const out: Move[] = [];
  const dir = pawnDirection(piece.color);
  const r1 = from.rank + dir;
  if (inBounds(from.file, r1) && !board[r1][from.file]) {
    out.push(mv(from, from.file, r1));
    const r2 = r1 + dir;
    if (!piece.hasMoved && inBounds(from.file, r2) && !board[r2][from.file]) {
      out.push(mv(from, from.file, r2));
    }
  }
  for (const df of [-1, 1]) {
    const f = from.file + df;
    if (inBounds(f, r1) && board[r1][f] && board[r1][f]!.color !== piece.color) {
      out.push(mv(from, f, r1, true));
    }
  }
  return out;
};

const spy: Generator = (board, from, piece) => {
  // Each destination lists the intermediate squares it can be reached through;
  // at least one route must be unoccupied (the Spy cannot leap).
  const out: Move[] = [];
  const seen = new Set<string>();
  const tryDest = (df: number, dr: number, routes: Dir[]) => {
    const f = from.file + df;
    const r = from.rank + dr;
    if (!inBounds(f, r)) return;
    const key = `${f},${r}`;
    if (seen.has(key)) return;
    const clear = routes.some(([mf, mr]) => {
      const rf = from.file + mf;
      const rr = from.rank + mr;
      return inBounds(rf, rr) && !board[rr][rf];
    });
    if (!clear) return;
    const target = board[r][f];
    if (target && target.color === piece.color) return;
    seen.add(key);
    out.push(mv(from, f, r, !!target));
  };
  for (const sf of [-1, 1]) {
    tryDest(2 * sf, 0, [[sf, 0]]);
    tryDest(0, 2 * sf, [[0, sf]]);
    for (const sr of [-1, 1]) {
      tryDest(2 * sf, 2 * sr, [[sf, sr]]);
      tryDest(2 * sf, sr, [[sf, 0], [sf, sr]]); // 1 straight + 1 diagonal
      tryDest(sf, 2 * sr, [[0, sr], [sf, sr]]);
    }
  }
  return out;
};

const GENERATORS: Record<PieceType, Generator> = {
  pikeman,
  elephant: (b, f, p) => offsets(b, f, p, ALL),
  musketeer: (b, f, p) => [...slideEmpty(b, f, ORTHO), ...slideCaptureOnly(b, f, p, DIAG)],
  bowman: (b, f, p) => slide(b, f, p, ORTHO),
  healer: (b, f, p) => slide(b, f, p, ALL),
  spy,
  knight: (b, f, p) => offsets(b, f, p, KNIGHT_DELTAS),
  cannon: (b, f, p) => [...slideEmpty(b, f, ALL), ...jumpCaptures(b, f, p, ALL)],
  swordman: (b, f, p) => slide(b, f, p, DIAG),
  general: (b, f, p) => [...slide(b, f, p, ALL), ...jumpCaptures(b, f, p, ALL)],
  queen: (b, f, p) => slide(b, f, p, ALL),
  king: (b, f, p) => offsets(b, f, p, ALL),
};

/** All legal destinations for the piece on `from`. (No check rules: capturing the King wins.) */
export function generateMoves(board: Board, from: Square): Move[] {
  const piece = board[from.rank][from.file];
  if (!piece) return [];
  return GENERATORS[piece.type](board, from, piece);
}
