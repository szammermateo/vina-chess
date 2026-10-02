import { generateMoves, promotionRank } from './moves';
import { Color, GameState, Move, Piece, PieceType, PIECE_INFO, Square, opponent, squareName } from './types';

export const MAX_PER_TYPE = 3;

export function cloneState(state: GameState): GameState {
  return {
    board: state.board.map((row) => row.map((p) => (p ? { ...p } : null))),
    turn: state.turn,
    captured: { red: [...state.captured.red], blue: [...state.captured.blue] },
    history: [...state.history],
    winner: state.winner,
  };
}

export function legalMoves(state: GameState, from: Square): Move[] {
  if (state.winner) return [];
  const piece = state.board[from.rank][from.file];
  if (!piece || piece.color !== state.turn) return [];
  return generateMoves(state.board, from);
}

export function needsPromotion(state: GameState, move: Move): boolean {
  const piece = state.board[move.from.rank][move.from.file];
  return !!piece && piece.type === 'pikeman' && move.to.rank === promotionRank(piece.color);
}

/** Types a Pikeman may promote into: not King/Pikeman, and fewer than 3 of that type on the board. */
export function promotionOptions(state: GameState, color: Color): PieceType[] {
  const counts = new Map<PieceType, number>();
  for (const row of state.board) {
    for (const p of row) if (p && p.color === color) counts.set(p.type, (counts.get(p.type) ?? 0) + 1);
  }
  return (Object.keys(PIECE_INFO) as PieceType[]).filter(
    (t) => t !== 'king' && t !== 'pikeman' && (counts.get(t) ?? 0) < MAX_PER_TYPE,
  );
}

/** Applies a move for the side to move and returns the new state. Throws on an illegal move. */
export function applyMove(state: GameState, move: Move): GameState {
  const legal = legalMoves(state, move.from).find(
    (m) => m.to.file === move.to.file && m.to.rank === move.to.rank,
  );
  if (!legal) throw new Error('Illegal move');

  const next = cloneState(state);
  const piece = next.board[move.from.rank][move.from.file] as Piece;
  const captured = legal.capture ? next.board[legal.capture.rank][legal.capture.file] : null;

  if (needsPromotion(state, legal)) {
    if (!move.promotion || !promotionOptions(state, piece.color).includes(move.promotion)) {
      throw new Error('Promotion required');
    }
  }

  next.board[move.from.rank][move.from.file] = null;
  if (legal.capture) next.board[legal.capture.rank][legal.capture.file] = null;
  const placed: Piece = { ...piece, hasMoved: true };
  if (needsPromotion(state, legal)) placed.type = move.promotion!;
  next.board[move.to.rank][move.to.file] = placed;

  if (captured) {
    next.captured[piece.color].push(captured);
    if (captured.type === 'king') next.winner = piece.color;
  }

  const notation =
    `${PIECE_INFO[piece.type].symbol}${squareName(move.from)}${captured ? 'x' : '-'}${squareName(move.to)}` +
    (needsPromotion(state, legal) ? `=${PIECE_INFO[move.promotion!].symbol}` : '');
  next.history.push({ move: { ...legal, promotion: move.promotion }, piece, captured, notation });
  if (!next.winner) next.turn = opponent(state.turn);
  return next;
}
