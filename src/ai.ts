import { applyMove, endTurn, isInCheck, legalMoves, needsPromotion, promotionOptions, revive, revivePlacements } from './game';
import { isAttacked } from './moves';
import { Color, GameState, Move, PieceType, SIZE, Square, opponent } from './types';

export type AIDifficulty = 'easy' | 'medium' | 'hard' | 'extreme';

export type AIAction = { kind: 'move'; move: Move } | { kind: 'revive'; index: number; square: Square } | { kind: 'skip' } | { kind: 'defeat'; checkmate: boolean };
const value: Record<PieceType, number> = {
  king: 10000, queen: 90, general: 100, cannon: 60, musketeer: 65,
  bowman: 50, healer: 70, spy: 45, knight: 30, elephant: 35, swordman: 35, pikeman: 10,
};

/** Local tactical opponent: legal captures, promotions, and safer destinations. */
function chooseTacticalAction(state: GameState): AIAction | null {
  if (state.result || state.winner) return null;
  if (state.pending?.kind === 'revive') {
    const candidates = state.pending.candidates.map((loss, index) => ({ index, value: value[loss.piece.type] }))
      .sort((a, b) => b.value - a.value);
    for (const { index } of candidates) {
      const squares = revivePlacements(state, index);
      if (squares.length) return { kind: 'revive', index, square: squares[0] };
    }
    return { kind: 'skip' };
  }
  let best: Move | null = null;
  let bestScore = state.pending ? 0 : -Infinity;
  for (let rank = 0; rank < SIZE; rank++) {
    for (let file = 0; file < SIZE; file++) {
      for (const move of legalMoves(state, { file, rank })) {
        const promotions = needsPromotion(state, move) ? promotionOptions(state, state.turn) : [undefined];
        for (const promotion of promotions) {
          const candidate = { ...move, ...(promotion ? { promotion } : {}) };
          const next = applyMove(state, candidate);
          const piece = next.board[move.to.rank][move.to.file]!;
          let score = next.winner === state.turn ? 100000 : 0;
          for (const square of [move.capture, move.capture2]) {
            if (square) score += value[state.board[square.rank][square.file]!.type] * 10;
          }
          if (promotion) score += value[promotion] - value.pikeman;
          if (isAttacked(next.board, move.to, opponent(state.turn))) score -= value[piece.type] * 8;
          score += 4 - Math.abs(move.to.file - 4);
          score += state.turn === 'red' ? move.to.rank - rank : rank - move.to.rank;
          if (score > bestScore) { bestScore = score; best = candidate; }
        }
      }
    }
  }
  return best ? { kind: 'move', move: best } : { kind: 'skip' };
}

function actions(state: GameState): AIAction[] {
  if (state.result || state.winner) return [];
  if (state.pending?.kind === 'revive') {
    const action = chooseTacticalAction(state);
    return action && action.kind !== 'skip' ? [action, { kind: 'skip' }] : [{ kind: 'skip' }];
  }
  const result: AIAction[] = [];
  for (let rank = 0; rank < SIZE; rank++) {
    for (let file = 0; file < SIZE; file++) {
      for (const move of legalMoves(state, { file, rank })) {
        const promotions = needsPromotion(state, move) ? promotionOptions(state, state.turn) : [undefined];
        for (const promotion of promotions) result.push({ kind: 'move', move: { ...move, ...(promotion ? { promotion } : {}) } });
      }
    }
  }
  if (state.pending || !result.length) result.push({ kind: 'skip' });
  return result;
}

function afterAction(state: GameState, action: AIAction): GameState {
  if (action.kind === 'move') return applyMove(state, action.move);
  if (action.kind === 'revive') return revive(state, action.index, action.square);
  return endTurn(state);
}

function evaluate(state: GameState, color: Color): number {
  if (state.winner) return state.winner === color ? 1000000 : -1000000;
  if (state.result) return 0;
  let score = 0;
  for (let rank = 0; rank < SIZE; rank++) {
    for (let file = 0; file < SIZE; file++) {
      const piece = state.board[rank][file];
      if (!piece) continue;
      const center = 4 - Math.abs(file - 4);
      const advance = piece.color === 'red' ? rank : 8 - rank;
      score += (piece.color === color ? 1 : -1) * (value[piece.type] * 10 + center + advance);
    }
  }
  return score;
}

/** Easy varies legal moves; Medium uses tactics; Hard/Extreme search replies in a worker. */
export function chooseAIAction(state: GameState, difficulty: AIDifficulty = 'medium', random = Math.random): AIAction | null {
  if (state.result || state.winner) return null;
  state = { ...state, mode: 'checkmate', inCheck: isInCheck(state.board, state.turn, state) };
  if (!state.pending && !actions(state).some((action) => action.kind === 'move')) {
    return { kind: 'defeat', checkmate: state.inCheck };
  }
  if (difficulty === 'easy') {
    const choices = actions(state);
    return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))] ?? null;
  }
  const fallback = chooseTacticalAction(state);
  if (difficulty === 'medium' || !fallback) return fallback;

  // Iterative deepening keeps the last completed result if the time limit is reached.
  const deadline = performance.now() + (difficulty === 'hard' ? 900 : 2500);
  const width = difficulty === 'hard' ? 12 : 20;
  const maxDepth = difficulty === 'hard' ? 2 : 4;
  const color = state.turn;
  const timeout = Symbol('search-timeout');
  const checkTime = () => { if (performance.now() > deadline) throw timeout; };
  const ordered = (position: GameState) => {
    const children = actions(position).map((action) => {
      checkTime();
      const next = afterAction(position, action);
      return { action, next, score: evaluate(next, color) };
    });
    children.sort((a, b) => position.turn === color ? b.score - a.score : a.score - b.score);
    return children.slice(0, width);
  };
  const search = (position: GameState, depth: number, alpha: number, beta: number): number => {
    checkTime();
    if (depth === 0 || position.result) return evaluate(position, color);
    const maximizing = position.turn === color;
    let best = maximizing ? -Infinity : Infinity;
    for (const child of ordered(position)) {
      const score = search(child.next, depth - 1, alpha, beta);
      best = maximizing ? Math.max(best, score) : Math.min(best, score);
      if (maximizing) alpha = Math.max(alpha, best); else beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return Number.isFinite(best) ? best : evaluate(position, color);
  };
  let best = fallback;
  try {
    const roots = ordered(state);
    for (let depth = 2; depth <= maxDepth; depth++) {
      let roundBest = best;
      let score = -Infinity;
      for (const child of roots) {
        const candidateScore = search(child.next, depth - 1, score, Infinity);
        if (candidateScore > score) { score = candidateScore; roundBest = child.action; }
      }
      best = roundBest;
    }
  } catch (error) {
    if (error !== timeout) throw error;
  }
  return best;
}
