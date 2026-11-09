import { describe, expect, it } from 'vitest';
import { applyMove, isInCheck, legalMoves } from '../src/game';
import { emptyBoard, newGame } from '../src/setup';
import { MetagameStore } from '../src/metagame/store';

function position() {
  const state = newGame('capture');
  state.board = emptyBoard();
  state.ranked = false;
  state.queenBeforeKing = { blue: true };
  state.board[8][8] = { type: 'king', color: 'red', hasMoved: true };
  state.board[0][0] = { type: 'king', color: 'blue', hasMoved: true };
  state.board[0][3] = { type: 'queen', color: 'blue', hasMoved: true };
  state.board[8][0] = { type: 'bowman', color: 'red', hasMoved: true };
  return state;
}
const captureKing = { from: { file: 0, rank: 8 }, to: { file: 0, rank: 0 } };
describe('Queen Before King', () => {
  it('rejects King capture only while the protected Queen lives', () => {
    const state = position();
    expect(() => applyMove(state, captureKing)).toThrow('Illegal move');
    expect(isInCheck(state.board, 'blue', state)).toBe(false);
    state.board[0][3] = null;
    expect(isInCheck(state.board, 'blue', state)).toBe(true);
    expect(applyMove(state, captureKing).result).toBe('king-captured');
  });
  it('disables protection in ranked matches and when inactive', () => {
    const state = position();
    state.ranked = true;
    expect(applyMove(state, captureKing).winner).toBe('red');
    state.ranked = false;
    state.queenBeforeKing = undefined;
    expect(applyMove(state, captureKing).winner).toBe('red');
  });
  it('handles a Musketeer killing the Queen then King in one bounce', () => {
    const state = position();
    state.board = emptyBoard();
    state.board[0][0] = { type: 'musketeer', color: 'red', hasMoved: true };
    state.board[2][2] = { type: 'queen', color: 'blue', hasMoved: true };
    state.board[4][0] = { type: 'king', color: 'blue', hasMoved: true };
    const move = legalMoves(state, { file: 0, rank: 0 }).find((m) => m.capture2);
    expect(move).toBeDefined();
    expect(applyMove(state, move!).winner).toBe('red');
  });
  it.each(['rolex', 'golden_rolex'])('requires %s pairing, blocks ranked activation and charges one use per match', (watch) => {
    const store = new MetagameStore();
    store.resetAllToFresh();
    store.getUser().gameCoins = 1000;
    expect(() => store.buyItem('queen_before_king')).toThrow('Rolex');
    store.buyItem(watch);
    store.buyItem('queen_before_king');
    expect(store.getUser().inventory).toHaveLength(2);
    expect(() => store.buyItem('holy_grail')).toThrow('two items');
    const item = store.getUser().inventory.find((i) => i.type === 'queen_before_king')!;
    expect(() => store.activateQueenBeforeKing(true)).toThrow('non-ranked');
    expect(item.remainingUses).toBe(20);
    store.activateQueenBeforeKing(false);
    expect(item.remainingUses).toBe(19);
    item.remainingUses = 0;
    expect(() => store.activateQueenBeforeKing(false)).toThrow();
  });
});
