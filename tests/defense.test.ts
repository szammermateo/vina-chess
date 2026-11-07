import { describe, expect, it } from 'vitest';
import { chooseAIAction, AIDifficulty } from '../src/ai';
import { applyMove, isInCheck } from '../src/game';
import { emptyBoard, newGame } from '../src/setup';
import { MetagameStore } from '../src/metagame/store';
import { GameState, PieceType } from '../src/types';

function put(s: GameState, f: number, r: number, type: PieceType, color: 'red' | 'blue') {
  s.board[r][f] = { type, color, hasMoved: true };
}
function position() {
  const s = newGame('capture');
  s.board = emptyBoard(); s.turn = 'blue';
  put(s, 0, 0, 'king', 'blue'); put(s, 8, 8, 'king', 'red');
  put(s, 0, 8, 'bowman', 'red');
  return s;
}
describe('mandatory AI defense', () => {
  for (const level of ['easy', 'medium', 'hard', 'extreme'] as AIDifficulty[]) {
    it(level + ' escapes to safety', () => {
      const s = position();
      const a = chooseAIAction(s, level, () => 0);
      expect(a?.kind).toBe('move');
      if (a?.kind === 'move') expect(isInCheck(applyMove(s, a.move).board, 'blue')).toBe(false);
    });
    it(level + ' blocks when the King cannot move', () => {
      const s = position();
      put(s, 1, 0, 'pikeman', 'blue'); put(s, 1, 1, 'pikeman', 'blue');
      put(s, 2, 2, 'knight', 'blue');
      const a = chooseAIAction(s, level, () => 0);
      expect(a?.kind).toBe('move');
      if (a?.kind === 'move') {
        expect(a.move.from).toEqual({ file: 2, rank: 2 });
        expect(isInCheck(applyMove(s, a.move).board, 'blue')).toBe(false);
      }
    });
    it(level + ' captures the attacker', () => {
      const s = position(); s.board[8][0] = null;
      put(s, 0, 1, 'bowman', 'red');
      put(s, 1, 0, 'pikeman', 'blue'); put(s, 1, 1, 'pikeman', 'blue');
      const a = chooseAIAction(s, level, () => 0);
      expect(a?.kind).toBe('move');
      if (a?.kind === 'move') {
        expect(a.move.to).toEqual({ file: 0, rank: 1 });
        expect(isInCheck(applyMove(s, a.move).board, 'blue')).toBe(false);
      }
    });
    it(level + ' declares checkmate with no defense', () => {
      const s = position(); put(s, 1, 8, 'bowman', 'red');
      expect(chooseAIAction(s, level)).toEqual({ kind: 'defeat', checkmate: true });
    });
  }
  it('a living Queen does not prevent King capture', () => {
    const s = position(); s.turn = 'red'; put(s, 8, 0, 'queen', 'blue');
    expect(applyMove(s, { from: { file: 0, rank: 8 }, to: { file: 0, rank: 0 } }).winner).toBe('red');
  });
});
describe('item slots', () => {
  it.each(['rolex', 'golden_rolex'])('allows %s plus each companion and rejects a third purchase without charging', (watch) => {
    for (const companion of ['holy_grail', 'ring_of_richard', 'sword_of_justice']) {
      const store = new MetagameStore(); store.resetAllToFresh();
      store.getUser().gameCoins = 1000;
      expect(() => store.buyItem(companion)).toThrow('Rolex');
      store.buyItem(watch); store.buyItem(companion);
      const before = store.getUser().gameCoins;
      expect(() => store.buyItem(companion === 'holy_grail' ? 'ring_of_richard' : 'holy_grail')).toThrow('two items');
      expect(store.getUser().gameCoins).toBe(before);
      expect(store.getUser().inventory).toHaveLength(2);
      store.getUser().inventory[1].remainingUses = 0;
      store.buyItem(companion);
      expect(store.getUser().inventory).toHaveLength(2);
    }
  });
});
