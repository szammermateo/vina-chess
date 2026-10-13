import { describe, expect, it } from 'vitest';
import { applyMove, legalMoves, promotionOptions } from '../src/game';
import { generateMoves } from '../src/moves';
import { emptyBoard, newGame } from '../src/setup';
import { Color, GameState, PieceType, Square } from '../src/types';

function put(state: GameState, type: PieceType, color: Color, file: number, rank: number, hasMoved = true) {
  state.board[rank][file] = { type, color, hasMoved };
}

function blank(): GameState {
  const s = newGame();
  s.board = emptyBoard();
  return s;
}

const sq = (file: number, rank: number): Square => ({ file, rank });
const dests = (s: GameState, f: number, r: number) =>
  generateMoves(s.board, sq(f, r)).map((m) => `${m.to.file},${m.to.rank}`).sort();

describe('starting position', () => {
  it('has 27 pieces per side in the right layout', () => {
    const s = newGame();
    for (const color of ['red', 'blue'] as const) {
      const pieces = s.board.flat().filter((p) => p && p.color === color);
      expect(pieces).toHaveLength(27);
    }
    expect(s.board[0][4]?.type).toBe('king');
    expect(s.board[8][4]?.type).toBe('king');
    expect(s.board[1][4]?.type).toBe('general');
    expect(s.board[2].every((p) => p?.type === 'pikeman' && p.color === 'red')).toBe(true);
    expect(s.board[4].every((p) => p === null)).toBe(true);
  });
});

describe('piece movement', () => {
  it('pikeman double-steps only on its first move and captures diagonally', () => {
    const s = blank();
    put(s, 'pikeman', 'red', 4, 2, false);
    put(s, 'pikeman', 'blue', 5, 3, true);
    expect(dests(s, 4, 2)).toEqual(['4,3', '4,4', '5,3']);
    s.board[2][4]!.hasMoved = true;
    expect(dests(s, 4, 2)).toEqual(['4,3', '5,3']);
  });

  it('king and elephant move one square', () => {
    const s = blank();
    put(s, 'king', 'red', 4, 4);
    put(s, 'elephant', 'red', 0, 0);
    expect(dests(s, 4, 4)).toHaveLength(8);
    expect(dests(s, 0, 0)).toHaveLength(3);
  });

  it('knight leaps', () => {
    const s = blank();
    put(s, 'knight', 'red', 4, 4);
    expect(dests(s, 4, 4)).toHaveLength(8);
  });

  it('bowman moves like a rook, swordman like a bishop', () => {
    const s = blank();
    put(s, 'bowman', 'red', 4, 4);
    put(s, 'swordman', 'red', 0, 1); // off the bowman's diagonal
    expect(dests(s, 4, 4)).toHaveLength(16);
    expect(dests(s, 0, 1)).toHaveLength(8);
  });

  it('musketeer moves straight but captures only diagonally', () => {
    const s = blank();
    put(s, 'musketeer', 'red', 4, 4);
    put(s, 'pikeman', 'blue', 4, 6); // straight: not capturable
    put(s, 'pikeman', 'blue', 6, 6); // diagonal: capturable
    const d = dests(s, 4, 4);
    expect(d).toContain('4,5');
    expect(d).not.toContain('4,6');
    expect(d).toContain('6,6');
    expect(d).not.toContain('5,5');
  });

  it('cannon jumps exactly one screen to capture', () => {
    const s = blank();
    put(s, 'cannon', 'red', 0, 0);
    put(s, 'pikeman', 'red', 0, 3); // screen
    put(s, 'pikeman', 'blue', 0, 6);
    const d = dests(s, 0, 0);
    expect(d).toContain('0,6');
    expect(d).not.toContain('0,3');
    // no screen -> no capture
    s.board[3][0] = null;
    expect(dests(s, 0, 0)).not.toContain('0,6');
    expect(dests(s, 0, 0)).toContain('0,5');
  });

  it('general moves like a queen and also jump-captures', () => {
    const s = blank();
    put(s, 'general', 'red', 0, 0);
    put(s, 'pikeman', 'blue', 0, 3);
    put(s, 'pikeman', 'blue', 0, 6);
    const d = dests(s, 0, 0);
    expect(d).toContain('0,3'); // queen capture
    expect(d).toContain('0,6'); // jump capture over the blue pike
    expect(d).not.toContain('0,4');
  });

  it('spy moves two squares and cannot leap', () => {
    const s = blank();
    put(s, 'spy', 'red', 4, 4);
    expect(dests(s, 4, 4)).toEqual(
      expect.arrayContaining(['6,4', '2,4', '4,6', '4,2', '6,6', '2,2', '6,5', '5,6']),
    );
    put(s, 'pikeman', 'red', 5, 4); // blocks (2,0) and the straight-first route of (2,1)
    const d = dests(s, 4, 4);
    expect(d).not.toContain('6,4');
    expect(d).toContain('6,5'); // reachable diagonal-first
  });
});

describe('game rules', () => {
  it('capturing the king wins', () => {
    const s = blank();
    put(s, 'bowman', 'red', 0, 0);
    put(s, 'king', 'blue', 0, 5);
    const next = applyMove(s, { from: sq(0, 0), to: sq(0, 5) });
    expect(next.winner).toBe('red');
    expect(legalMoves(next, sq(0, 5))).toEqual([]);
  });

  it('pikeman promotion needs a type and respects the limit of 3 (queens and kings excluded)', () => {
    const s = blank();
    put(s, 'pikeman', 'red', 0, 7);
    expect(() => applyMove(s, { from: sq(0, 7), to: sq(0, 8) })).toThrow();
    // Rule amendment: Pikemen can no longer be promoted to Queens
    expect(() => applyMove(s, { from: sq(0, 7), to: sq(0, 8), promotion: 'queen' })).toThrow();
    const next = applyMove(s, { from: sq(0, 7), to: sq(0, 8), promotion: 'general' });
    expect(next.board[8][0]?.type).toBe('general');
    expect(promotionOptions(s, 'red')).not.toContain('queen');
    expect(promotionOptions(s, 'red')).not.toContain('king');
    for (let i = 0; i < 3; i++) put(s, 'general', 'red', i + 1, 0);
    expect(promotionOptions(s, 'red')).not.toContain('general');
  });

  it('alternates turns', () => {
    const s = newGame();
    const next = applyMove(s, { from: sq(0, 2), to: sq(0, 3) });
    expect(next.turn).toBe('blue');
    expect(() => applyMove(next, { from: sq(1, 2), to: sq(1, 3) })).toThrow();
  });
});
