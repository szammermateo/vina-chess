import { distance, generateMoves, isAttacked, promotionRank, sameSquare } from './moves';
import {
  Board, Color, GameState, Loss, Move, Piece, PieceType, PIECE_INFO, SIZE, Square, opponent, squareName,
} from './types';

export const MAX_PER_TYPE = 3;
/** Seconds available for the optional Spy follow-up. */
export const SPY_FOLLOW_UP_SECONDS = 15;

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    board: cloneBoard(state.board),
    captured: { red: [...state.captured.red], blue: [...state.captured.blue] },
    history: [...state.history],
    lastLoss: { red: [...state.lastLoss.red], blue: [...state.lastLoss.blue] },
    revivesLeft: { ...state.revivesLeft },
  };
}

export function findKing(board: Board, color: Color): Square | null {
  for (let rank = 0; rank < SIZE; rank++) {
    for (let file = 0; file < SIZE; file++) {
      const p = board[rank][file];
      if (p && p.color === color && p.type === 'king') return { file, rank };
    }
  }
  return null;
}

export function kingIsProtected(state: GameState, color: Color, board: Board = state.board): boolean {
  return state.ranked === false && state.queenBeforeKing?.[color] === true &&
    board.some((row) => row.some((piece) => piece?.color === color && piece.type === 'queen'));
}

export function isInCheck(board: Board, color: Color, state?: GameState): boolean {
  if (state && kingIsProtected(state, color, board)) return false;
  const king = findKing(board, color);
  return !!king && isAttacked(board, king, opponent(color));
}

function boardAfter(board: Board, move: Move): Board {
  const next = cloneBoard(board);
  const piece = next[move.from.rank][move.from.file];
  next[move.from.rank][move.from.file] = null;
  if (move.capture) next[move.capture.rank][move.capture.file] = null;
  if (move.capture2) next[move.capture2.rank][move.capture2.file] = null;
  next[move.to.rank][move.to.file] = piece;
  return next;
}

function pseudoMoves(state: GameState, from: Square): Move[] {
  if (state.winner || state.result) return [];
  const piece = state.board[from.rank][from.file];
  if (!piece || piece.color !== state.turn) return [];
  const pending = state.pending;
  if (pending?.kind === 'revive') return [];
  if (pending?.kind === 'spy') {
    if (piece.type !== 'spy') return [];
    const sameSpy = sameSquare(from, pending.moved);
    return generateMoves(state.board, from).filter((m) =>
      distance(m.from, m.to) === 1 &&
      (!sameSpy || (pending.canCaptureAgain && !!m.capture)),
    );
  }
  return generateMoves(state.board, from);
}

/** Legal moves for the piece on `from`. In Checkmate mode, moves that leave your King attacked are removed. */
export function legalMoves(state: GameState, from: Square): Move[] {
  const moves = pseudoMoves(state, from).filter((move) => {
    const board = cloneBoard(state.board);
    for (const square of [move.capture, move.capture2]) {
      if (!square) continue;
      const victim = board[square.rank][square.file];
      if (victim?.type === 'king' && kingIsProtected(state, victim.color, board)) return false;
      board[square.rank][square.file] = null;
    }
    return true;
  });
  if (state.mode !== 'checkmate') return moves;
  return moves.filter((m) => !isInCheck(boardAfter(state.board, m), state.turn, state));
}

function hasAnyLegalMove(state: GameState): boolean {
  for (let rank = 0; rank < SIZE; rank++) {
    for (let file = 0; file < SIZE; file++) {
      if (legalMoves(state, { file, rank }).length > 0) return true;
    }
  }
  return false;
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
    (t) => t !== 'king' && t !== 'pikeman' && t !== 'queen' && (counts.get(t) ?? 0) < MAX_PER_TYPE,
  );
}

function sameMove(a: Move, b: Move): boolean {
  return (
    sameSquare(a.from, b.from) &&
    sameSquare(a.to, b.to) &&
    (a.capture2 ? sameSquare(a.capture, b.capture) && sameSquare(a.capture2, b.capture2) : !b.capture2)
  );
}

/** Applies a move for the side to move. Throws on an illegal move. */
export function applyMove(state: GameState, move: Move): GameState {
  const legal = legalMoves(state, move.from).find((m) => sameMove(m, move));
  if (!legal) throw new Error('Illegal move');

  const promote = needsPromotion(state, legal);
  const piece = state.board[move.from.rank][move.from.file] as Piece;
  if (promote && (!move.promotion || !promotionOptions(state, piece.color).includes(move.promotion))) {
    throw new Error('Promotion required');
  }

  const next = cloneState(state);
  const enemy = opponent(piece.color);
  const captured: Piece[] = [];
  for (const sq of [legal.capture, legal.capture2]) {
    if (!sq) continue;
    const victim = next.board[sq.rank][sq.file]!;
    next.board[sq.rank][sq.file] = null;
    captured.push(victim);
    next.captured[piece.color].push(victim);
    next.lastLoss[enemy].push({ piece: victim, square: sq });
  }
  next.board[move.from.rank][move.from.file] = null;
  const placed: Piece = { ...piece, hasMoved: true };
  if (promote) placed.type = move.promotion!;
  next.board[move.to.rank][move.to.file] = placed;

  const sym = PIECE_INFO[piece.type].symbol;
  const notation = legal.capture2
    ? `${sym}${squareName(legal.from)}x${squareName(legal.capture!)}x${squareName(legal.capture2)}`
    : `${sym}${squareName(legal.from)}${captured.length ? 'x' : '-'}${squareName(legal.to)}` +
      (promote ? `=${PIECE_INFO[move.promotion!].symbol}` : '');
  next.history.push({ move: { ...legal, promotion: move.promotion }, piece, captured, notation });

  if (captured.some((p) => p.type === 'king')) {
    next.winner = piece.color;
    next.result = 'king-captured';
    next.pending = null;
    return next;
  }

  const wasFollowUp = state.pending?.kind === 'spy';
  next.pending = null;

  // Share the remaining step, or follow a 1-square capture with another adjacent capture.
  if (!wasFollowUp && piece.type === 'spy' && distance(legal.from, legal.to) === 1) {
    next.pending = { kind: 'spy', moved: legal.to, ...(legal.capture ? { canCaptureAgain: true } : {}) };
    if (hasAnyLegalMove(next)) return next;
    next.pending = null;
  }

  // Healer revive: the Healer reached a square next to where a comrade fell on the opponent's last turn.
  if (piece.type === 'healer' && next.revivesLeft[piece.color] > 0) {
    const candidates = next.lastLoss[piece.color].filter((l) => distance(l.square, legal.to) === 1);
    if (candidates.length) {
      next.pending = { kind: 'revive', candidates };
      if (candidates.some((_, i) => revivePlacements(next, i).length > 0)) return next;
      next.pending = null;
    }
  }

  return endTurn(next);
}

/** Ends the current player's turn (also used to skip a Spy follow-up or decline a revive). */
export function endTurn(state: GameState): GameState {
  const next = cloneState(state);
  next.pending = null;
  next.lastLoss[next.turn] = []; // the chance to revive those pieces has passed
  next.turn = opponent(next.turn); // its losses from the turn just played stay available for a revive
  next.inCheck = isInCheck(next.board, next.turn, next);
  if (!hasAnyLegalMove(next)) {
    if (next.mode === 'checkmate' && next.inCheck) {
      next.winner = opponent(next.turn);
      next.result = 'checkmate';
    } else {
      next.result = 'stalemate';
    }
  }
  return next;
}

/** Empty squares where candidate `index` of a pending revive may be placed. */
export function revivePlacements(state: GameState, index: number): Square[] {
  if (state.pending?.kind !== 'revive') return [];
  const loss: Loss | undefined = state.pending.candidates[index];
  if (!loss) return [];
  const out: Square[] = [];
  for (let rank = 0; rank < SIZE; rank++) {
    for (let file = 0; file < SIZE; file++) {
      if (state.board[rank][file]) continue;
      if (loss.piece.type === 'pikeman' && rank === promotionRank(loss.piece.color)) continue;
      if (state.mode === 'checkmate') {
        const b = cloneBoard(state.board);
        b[rank][file] = { ...loss.piece };
        if (isInCheck(b, state.turn, state)) continue; // e.g. it would become a Cannon screen
      }
      out.push({ file, rank });
    }
  }
  return out;
}

/** Places revived candidate `index` on `square`, uses one revive, and ends the turn. */
export function revive(state: GameState, index: number, square: Square): GameState {
  if (state.pending?.kind !== 'revive') throw new Error('No revive pending');
  if (!revivePlacements(state, index).some((s) => sameSquare(s, square))) throw new Error('Illegal placement');
  const loss = state.pending.candidates[index];
  const next = cloneState(state);
  next.board[square.rank][square.file] = { ...loss.piece, hasMoved: true };
  next.revivesLeft[loss.piece.color] -= 1;
  const takenBy = next.captured[opponent(loss.piece.color)];
  const i = takenBy.indexOf(loss.piece);
  if (i >= 0) takenBy.splice(i, 1);
  next.lastLoss[loss.piece.color] = next.lastLoss[loss.piece.color].filter((l) => l !== loss);
  const last = next.history[next.history.length - 1];
  next.history[next.history.length - 1] = {
    ...last,
    notation: `${last.notation} +${PIECE_INFO[loss.piece.type].symbol}@${squareName(square)}`,
  };
  return endTurn(next);
}
