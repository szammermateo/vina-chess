import { describe, expect, it } from 'vitest';
import { applyMove, endTurn, legalMoves, revive, revivePlacements } from '../src/game';
import { generateMoves, isAttacked } from '../src/moves';
import { emptyBoard, newGame } from '../src/setup';
import { Color, GameMode, GameState, PieceType, Square } from '../src/types';

/** Parse "e5" into a Square. */
const at = (name: string): Square => ({ file: name.charCodeAt(0) - 97, rank: Number(name.slice(1)) - 1 });

function blank(mode: GameMode = 'capture', turn: Color = 'red'): GameState {
  const s = newGame(mode);
  s.board = emptyBoard();
  s.turn = turn;
  return s;
}

function put(s: GameState, type: PieceType, color: Color, name: string) {
  const sq = at(name);
  s.board[sq.rank][sq.file] = { type, color, hasMoved: true };
}

const canCapture = (s: GameState, from: string, victim: string) =>
  generateMoves(s.board, at(from)).some((m) => m.capture && m.capture.file === at(victim).file && m.capture.rank === at(victim).rank);

describe('War Elephant', () => {
  it('cannot be captured from the front, the side, or the front diagonals', () => {
    const s = blank();
    put(s, 'elephant', 'red', 'e5');
    put(s, 'bowman', 'blue', 'e8'); // front
    put(s, 'bowman', 'blue', 'a5'); // side
    put(s, 'swordman', 'blue', 'h8'); // front diagonal
    put(s, 'knight', 'blue', 'd7'); // front, leaping
    for (const from of ['e8', 'a5', 'h8', 'd7']) expect(canCapture(s, from, 'e5')).toBe(false);
  });

  it('can be captured from behind', () => {
    const s = blank();
    put(s, 'elephant', 'red', 'e5');
    put(s, 'bowman', 'blue', 'e2'); // straight behind
    put(s, 'swordman', 'blue', 'b2'); // diagonally behind
    put(s, 'knight', 'blue', 'd3'); // knight from behind
    for (const from of ['e2', 'b2', 'd3']) expect(canCapture(s, from, 'e5')).toBe(true);
  });

  it('"behind" is relative to the Elephant\'s own side', () => {
    const s = blank();
    put(s, 'elephant', 'blue', 'e5');
    put(s, 'bowman', 'red', 'e2'); // in front of a Blue elephant
    put(s, 'bowman', 'red', 'e8'); // behind a Blue elephant
    expect(canCapture(s, 'e2', 'e5')).toBe(false);
    expect(canCapture(s, 'e8', 'e5')).toBe(true);
  });
});

describe('Spy', () => {
  function capturePosition(turn: Color = 'red') {
    const s = blank('capture', turn);
    put(s, 'king', 'red', 'a1');
    put(s, 'king', 'blue', 'i9');
    put(s, 'spy', turn, 'e4');
    const enemy = turn === 'red' ? 'blue' : 'red';
    put(s, 'pikeman', enemy, 'e5');
    put(s, 'bowman', enemy, 'e6');
    return s;
  }

  it.each(['red', 'blue'] as Color[])('%s Spy can capture two adjacent enemies in sequence, even without another Spy', (color) => {
    let s = applyMove(capturePosition(color), { from: at('e4'), to: at('e5') });
    expect(s.turn).toBe(color);
    expect(s.pending).toMatchObject({ kind: 'spy', canCaptureAgain: true });
    expect(s.board[4][4]).toMatchObject({ type: 'spy', color });
    s = applyMove(s, { from: at('e5'), to: at('e6') });
    expect(s.board[4][4]).toBeNull();
    expect(s.board[5][4]).toMatchObject({ type: 'spy', color });
    expect(s.captured[color].map((p) => p.type)).toEqual(['pikeman', 'bowman']);
    expect(s.lastLoss[color === 'red' ? 'blue' : 'red']).toHaveLength(2);
    expect(s.history.map((h) => h.notation)).toEqual(['Se4xe5', 'Se5xe6']);
    expect(s.pending).toBeNull();
    expect(s.turn).not.toBe(color);
    expect(() => applyMove(s, { from: at('e6'), to: at('e7') })).toThrow('Illegal move');
  });

  it('limits the same Spy follow-up to an adjacent capture, including diagonals', () => {
    const initial = capturePosition();
    put(initial, 'pikeman', 'blue', 'f6');
    put(initial, 'pikeman', 'blue', 'g5');
    put(initial, 'pikeman', 'red', 'd5');
    const s = applyMove(initial, { from: at('e4'), to: at('e5') });
    expect(legalMoves(s, at('e5')).map((m) => m.to)).toEqual(expect.arrayContaining([at('e6'), at('f6')]));
    for (const to of ['e4', 'g5', 'd5']) {
      expect(() => applyMove(s, { from: at('e5'), to: at(to) })).toThrow('Illegal move');
    }
  });

  it('can spend the follow-up on another Spy instead, but cannot use both options', () => {
    const initial = capturePosition();
    put(initial, 'spy', 'red', 'g2');
    let s = applyMove(initial, { from: at('e4'), to: at('e5') });
    s = applyMove(s, { from: at('g2'), to: at('g3') });
    expect(s.turn).toBe('blue');
    expect(s.pending).toBeNull();
    expect(s.captured.red).toHaveLength(1);
    expect(() => applyMove(s, { from: at('e5'), to: at('e6') })).toThrow('Illegal move');
  });

  it('ends the turn after a two-square capture', () => {
    const initial = capturePosition();
    initial.board[4][4] = null;
    put(initial, 'pikeman', 'blue', 'e7');
    const s = applyMove(initial, { from: at('e4'), to: at('e6') });
    expect(s.turn).toBe('blue');
    expect(s.pending).toBeNull();
  });

  it('can skip a second capture and automatically ends if no follow-up is available', () => {
    const initial = capturePosition();
    const skipped = endTurn(applyMove(initial, { from: at('e4'), to: at('e5') }));
    expect(skipped.turn).toBe('blue');
    expect(skipped.captured.red).toHaveLength(1);
    initial.board[5][4] = null;
    const s = applyMove(initial, { from: at('e4'), to: at('e5') });
    expect(s.turn).toBe('blue');
    expect(s.pending).toBeNull();
  });

  it('respects Elephant protection and King safety on the second capture', () => {
    const initial = capturePosition();
    put(initial, 'elephant', 'blue', 'e6');
    let s = applyMove(initial, { from: at('e4'), to: at('e5') });
    expect(s.pending).toBeNull(); // cannot attack the Elephant from its front

    const pinned = capturePosition();
    pinned.mode = 'checkmate';
    pinned.board[0][0] = null;
    put(pinned, 'king', 'red', 'a5');
    put(pinned, 'bowman', 'blue', 'i5');
    s = applyMove(pinned, { from: at('e4'), to: at('e5') });
    expect(legalMoves(s, at('e5'))).toEqual([]); // leaving e5 exposes the King
  });

  it('recognizes a King threatened through a first adjacent capture', () => {
    const s = capturePosition();
    s.board[8][8] = null;
    put(s, 'king', 'blue', 'e6');
    expect(isAttacked(s.board, at('e6'), 'red')).toBe(true);
    const won = applyMove(applyMove(s, { from: at('e4'), to: at('e5') }), { from: at('e5'), to: at('e6') });
    expect(won.result).toBe('king-captured');
    expect(won.pending).toBeNull();
    expect(won.winner).toBe('red');
  });

  it('moves 1 or 2 squares', () => {
    const s = blank();
    put(s, 'spy', 'red', 'e5');
    const dests = generateMoves(s.board, at('e5')).map((m) => m.to);
    expect(dests).toContainEqual(at('e6'));
    expect(dests).toContainEqual(at('d4'));
    expect(dests).toContainEqual(at('e7'));
    expect(dests).toContainEqual(at('g7'));
  });

  it('a 1-square move lets the other Spy step 1 square in the same turn', () => {
    let s = blank();
    put(s, 'king', 'red', 'a1');
    put(s, 'king', 'blue', 'i9');
    put(s, 'spy', 'red', 'c2');
    put(s, 'spy', 'red', 'g2');
    s = applyMove(s, { from: at('c2'), to: at('c3') });
    expect(s.turn).toBe('red');
    expect(s.pending).toEqual({ kind: 'spy', moved: at('c3') });
    expect(legalMoves(s, at('c3'))).toEqual([]); // the Spy that moved is done
    expect(legalMoves(s, at('a1'))).toEqual([]); // nothing else may move
    const follow = legalMoves(s, at('g2'));
    expect(follow.length).toBeGreaterThan(0);
    expect(follow.every((m) => Math.max(Math.abs(m.to.file - 6), Math.abs(m.to.rank - 1)) === 1)).toBe(true);
    s = applyMove(s, { from: at('g2'), to: at('g3') });
    expect(s.turn).toBe('blue');
    expect(s.pending).toBeNull();
  });

  it('skipping (or the timer running out) passes the turn', () => {
    let s = blank();
    put(s, 'king', 'red', 'a1');
    put(s, 'king', 'blue', 'i9');
    put(s, 'spy', 'red', 'c2');
    put(s, 'spy', 'red', 'g2');
    s = endTurn(applyMove(s, { from: at('c2'), to: at('c3') }));
    expect(s.turn).toBe('blue');
    expect(s.pending).toBeNull();
  });

  it('a 2-square move ends the turn', () => {
    let s = blank();
    put(s, 'king', 'red', 'a1');
    put(s, 'king', 'blue', 'i9');
    put(s, 'spy', 'red', 'c2');
    put(s, 'spy', 'red', 'g2');
    s = applyMove(s, { from: at('c2'), to: at('c4') });
    expect(s.turn).toBe('blue');
  });
});

describe('Musketeer', () => {
  function screenshot(): GameState {
    // The position from the user's screenshot: a2 shoots d5, the shot bounces to a8.
    const s = blank();
    put(s, 'king', 'red', 'e1');
    put(s, 'king', 'blue', 'e9');
    put(s, 'musketeer', 'red', 'a2');
    put(s, 'pikeman', 'blue', 'd5');
    put(s, 'musketeer', 'blue', 'a8');
    return s;
  }

  it('kills two pieces with a bounce and ends on the last kill', () => {
    const s = applyMove(screenshot(), { from: at('a2'), to: at('a8'), capture: at('d5'), capture2: at('a8') });
    expect(s.board[at('d5').rank][at('d5').file]).toBeNull();
    expect(s.board[at('a2').rank][at('a2').file]).toBeNull();
    expect(s.board[at('a8').rank][at('a8').file]).toMatchObject({ type: 'musketeer', color: 'red' });
    expect(s.captured.red.map((p) => p.type)).toEqual(['pikeman', 'musketeer']);
    expect(s.history[0].notation).toBe('Ma2xd5xa8');
  });

  it('can stop after one kill, ending on that square', () => {
    const s = applyMove(screenshot(), { from: at('a2'), to: at('d5'), capture: at('d5') });
    expect(s.board[at('d5').rank][at('d5').file]).toMatchObject({ type: 'musketeer', color: 'red' });
    expect(s.board[at('a8').rank][at('a8').file]).toMatchObject({ type: 'musketeer', color: 'blue' });
  });

  it('cannot shoot straight or bounce straight back', () => {
    const s = blank();
    put(s, 'musketeer', 'red', 'e5');
    put(s, 'pikeman', 'blue', 'e7');
    put(s, 'pikeman', 'blue', 'g7');
    put(s, 'pikeman', 'blue', 'c3'); // straight back from g7 would pass e5 itself
    const moves = generateMoves(s.board, at('e5'));
    expect(moves.some((m) => m.to.file === 4 && m.to.rank === 6)).toBe(false);
    expect(moves.some((m) => m.capture2 && m.capture2.file === 2 && m.capture2.rank === 2 && m.capture!.file === 6)).toBe(false);
  });
});

describe('Healer', () => {
  function afterPikeLost(): GameState {
    // Red Pike on g5, Red Healer on i3; Blue Bowman takes the Pike.
    let s = blank('capture', 'blue');
    put(s, 'king', 'red', 'a1');
    put(s, 'king', 'blue', 'a9');
    put(s, 'pikeman', 'red', 'g5');
    put(s, 'healer', 'red', 'i3');
    put(s, 'bowman', 'blue', 'g9');
    s = applyMove(s, { from: at('g9'), to: at('g5') });
    expect(s.turn).toBe('red');
    return s;
  }

  it('revives a fallen comrade when it moves next to where it fell, anywhere the player chooses', () => {
    let s = applyMove(afterPikeLost(), { from: at('i3'), to: at('h4') });
    expect(s.pending?.kind).toBe('revive');
    expect(s.turn).toBe('red');
    expect(revivePlacements(s, 0)).toContainEqual(at('c3'));
    expect(revivePlacements(s, 0)).not.toContainEqual(at('c9')); // a Pike can't land on its promotion rank
    s = revive(s, 0, at('c3'));
    expect(s.board[at('c3').rank][at('c3').file]).toMatchObject({ type: 'pikeman', color: 'red' });
    expect(s.revivesLeft.red).toBe(2);
    expect(s.captured.blue).toHaveLength(0);
    expect(s.turn).toBe('blue');
  });

  it('only works on the very next turn', () => {
    let s = applyMove(afterPikeLost(), { from: at('a1'), to: at('a2') }); // red does something else
    s = applyMove(s, { from: at('a9'), to: at('b9') });
    s = applyMove(s, { from: at('i3'), to: at('h4') });
    expect(s.pending).toBeNull();
    expect(s.turn).toBe('blue');
  });

  it('does nothing when the Healer is not next to the fallen square', () => {
    const s = applyMove(afterPikeLost(), { from: at('i3'), to: at('i2') });
    expect(s.pending).toBeNull();
  });

  it('is limited to 3 revives per game', () => {
    const s0 = afterPikeLost();
    s0.revivesLeft.red = 0;
    const s = applyMove(s0, { from: at('i3'), to: at('h4') });
    expect(s.pending).toBeNull();
  });

  it('can decline the revive', () => {
    const s = endTurn(applyMove(afterPikeLost(), { from: at('i3'), to: at('h4') }));
    expect(s.turn).toBe('blue');
    expect(s.board.flat().filter((p) => p?.type === 'pikeman')).toHaveLength(0);
  });
});

describe('game modes', () => {
  it('Checkmate mode forbids moving into check', () => {
    const s = blank('checkmate', 'blue');
    put(s, 'king', 'blue', 'e9');
    put(s, 'king', 'red', 'a1');
    put(s, 'bowman', 'red', 'd1');
    const dests = legalMoves(s, at('e9')).map((m) => m.to);
    expect(dests).not.toContainEqual(at('d9'));
    expect(dests).not.toContainEqual(at('d8'));
    expect(dests).toContainEqual(at('f9'));
  });

  it('detects checkmate', () => {
    let s = blank('checkmate');
    put(s, 'king', 'blue', 'a9');
    put(s, 'king', 'red', 'e1');
    put(s, 'bowman', 'red', 'b2');
    put(s, 'bowman', 'red', 'i8');
    put(s, 'bowman', 'red', 'h1');
    s = applyMove(s, { from: at('h1'), to: at('h9') });
    expect(s.result).toBe('checkmate');
    expect(s.winner).toBe('red');
  });

  it('detects stalemate as a draw', () => {
    let s = blank('checkmate');
    put(s, 'king', 'blue', 'a9');
    put(s, 'king', 'red', 'e1');
    put(s, 'bowman', 'red', 'b2');
    put(s, 'bowman', 'red', 'i8');
    s = applyMove(s, { from: at('e1'), to: at('e2') });
    expect(s.result).toBe('stalemate');
    expect(s.winner).toBeNull();
  });

  it('Capture mode lets you move into check and ends when the King is taken', () => {
    let s = blank('capture', 'blue');
    put(s, 'king', 'blue', 'e9');
    put(s, 'king', 'red', 'a1');
    put(s, 'bowman', 'red', 'd1');
    expect(legalMoves(s, at('e9')).map((m) => m.to)).toContainEqual(at('d9'));
    s = applyMove(s, { from: at('e9'), to: at('d9') });
    s = applyMove(s, { from: at('d1'), to: at('d9') });
    expect(s.result).toBe('king-captured');
    expect(s.winner).toBe('red');
  });
});
