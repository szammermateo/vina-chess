import { describe, expect, it } from 'vitest';
import { AIDifficulty, chooseAIAction } from '../src/ai';
import { applyMove, endTurn, revive } from '../src/game';
import { emptyBoard, newGame } from '../src/setup';
import { GameState } from '../src/types';

function advance(state: GameState): GameState {
  const action = chooseAIAction(state);
  expect(action).not.toBeNull();
  if (action?.kind === 'move') return applyMove(state, action.move);
  if (action?.kind === 'revive') return revive(state, action.index, action.square);
  return endTurn(state);
}

describe('local AI', () => {
  it.each(['easy', 'medium', 'hard', 'extreme'] as AIDifficulty[])('%s produces legal moves in both game modes', (difficulty) => {
    for (const mode of ['capture', 'checkmate'] as const) {
      const state = newGame(mode);
      const action = chooseAIAction(state, difficulty, () => 0);
      expect(action?.kind).toBe('move');
      if (action?.kind === 'move') expect(() => applyMove(state, action.move)).not.toThrow();
    }
  }, 15000);

  it('Easy varies its choices instead of always choosing the highest-scoring move', () => {
    const state = newGame();
    expect(chooseAIAction(state, 'easy', () => 0)).not.toEqual(chooseAIAction(state, 'easy', () => 0.999));
  });

  it.each(['hard', 'extreme'] as AIDifficulty[])('%s protects its King instead of taking a distant piece', (difficulty) => {
    const state = newGame();
    state.board = emptyBoard();
    state.turn = 'blue';
    state.board[8][8] = { type: 'king', color: 'blue', hasMoved: true };
    state.board[0][0] = { type: 'king', color: 'red', hasMoved: true };
    state.board[8][0] = { type: 'bowman', color: 'red', hasMoved: true };
    state.board[4][4] = { type: 'bowman', color: 'blue', hasMoved: true };
    state.board[4][6] = { type: 'queen', color: 'red', hasMoved: true };
    const action = chooseAIAction(state, difficulty);
    expect(action?.kind).toBe('move');
    if (action?.kind === 'move') {
      const next = applyMove(state, action.move);
      const reply = chooseAIAction(next, 'medium');
      if (reply?.kind === 'move') expect(applyMove(next, reply.move).winner).not.toBe('red');
    }
  }, 10000);

  it.each(['capture', 'checkmate'] as const)('plays legal turns in %s mode', (mode) => {
    let state = newGame(mode);
    for (let i = 0; i < 12 && !state.result; i++) state = advance(state);
    expect(state.history.length).toBeGreaterThan(0);
  });

  it('takes a King when available and stops after the game', () => {
    const state = newGame();
    state.board = emptyBoard();
    state.turn = 'blue';
    state.board[0][0] = { type: 'king', color: 'red', hasMoved: true };
    state.board[8][8] = { type: 'king', color: 'blue', hasMoved: true };
    state.board[0][5] = { type: 'bowman', color: 'blue', hasMoved: true };
    const next = advance(state);
    expect(next.winner).toBe('blue');
    expect(chooseAIAction(next)).toBeNull();
  });

  it('completes a Spy double capture', () => {
    const state = newGame();
    state.board = emptyBoard();
    state.turn = 'blue';
    state.board[8][8] = { type: 'king', color: 'blue', hasMoved: true };
    state.board[0][0] = { type: 'king', color: 'red', hasMoved: true };
    state.board[4][4] = { type: 'spy', color: 'blue', hasMoved: true };
    state.board[3][4] = { type: 'pikeman', color: 'red', hasMoved: true };
    state.board[2][4] = { type: 'bowman', color: 'red', hasMoved: true };
    const first = applyMove(state, { from: { file: 4, rank: 4 }, to: { file: 4, rank: 3 } });
    const next = advance(first);
    expect(next.captured.blue).toHaveLength(2);
    expect(next.turn).toBe('red');
  });

  it('selects a valid promotion', () => {
    const state = newGame();
    state.board = emptyBoard();
    state.turn = 'blue';
    state.board[1][4] = { type: 'pikeman', color: 'blue', hasMoved: true };
    const next = advance(state);
    expect(next.board[0][4]?.type).not.toBe('pikeman');
    expect(next.board[0][4]).not.toBeNull();
  });

  it('resolves pending healer revives', () => {
    const state = newGame();
    state.turn = 'blue';
    state.pending = { kind: 'revive', candidates: [{ piece: { type: 'general', color: 'blue', hasMoved: true }, square: { file: 4, rank: 4 } }] };
    state.history.push({ move: { from: { file: 3, rank: 6 }, to: { file: 3, rank: 4 } }, piece: { type: 'healer', color: 'blue', hasMoved: true }, captured: [], notation: 'Hd7-d5' });
    const next = advance(state);
    expect(next.revivesLeft.blue).toBe(state.revivesLeft.blue - 1);
    expect(next.pending).toBeNull();
    expect(next.turn).toBe('red');
  });
});
