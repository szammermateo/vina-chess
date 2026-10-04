import { Board, Color, GameMode, GameState, PieceType, SIZE } from './types';

export const BACK_RANK: PieceType[] = [
  'bowman', 'knight', 'swordman', 'queen', 'king', 'swordman', 'healer', 'knight', 'bowman',
];

export const SECOND_RANK: PieceType[] = [
  'musketeer', 'cannon', 'spy', 'elephant', 'general', 'elephant', 'spy', 'cannon', 'musketeer',
];

export function emptyBoard(): Board {
  return Array.from({ length: SIZE }, () => Array<null>(SIZE).fill(null));
}

function placeRow(board: Board, rank: number, types: PieceType[], color: Color) {
  types.forEach((type, file) => {
    board[rank][file] = { type, color, hasMoved: false };
  });
}

export function initialBoard(): Board {
  const board = emptyBoard();
  const pikes = Array<PieceType>(SIZE).fill('pikeman');
  // Red at the bottom (ranks 1–3), Blue at the top (ranks 7–9). Same left-to-right order.
  placeRow(board, 0, BACK_RANK, 'red');
  placeRow(board, 1, SECOND_RANK, 'red');
  placeRow(board, 2, pikes, 'red');
  placeRow(board, 6, pikes, 'blue');
  placeRow(board, 7, SECOND_RANK, 'blue');
  placeRow(board, 8, BACK_RANK, 'blue');
  return board;
}

export const REVIVES_PER_GAME = 3;

export function newGame(mode: GameMode = 'capture'): GameState {
  return {
    mode,
    board: initialBoard(),
    turn: 'red',
    captured: { red: [], blue: [] },
    history: [],
    winner: null,
    result: null,
    inCheck: false,
    pending: null,
    lastLoss: { red: [], blue: [] },
    revivesLeft: { red: REVIVES_PER_GAME, blue: REVIVES_PER_GAME },
  };
}
