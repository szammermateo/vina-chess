export const SIZE = 9;

export type Color = 'red' | 'blue';

export type GameMode = 'capture' | 'checkmate';

export type PieceType =
  | 'pikeman'
  | 'elephant'
  | 'musketeer'
  | 'bowman'
  | 'healer'
  | 'spy'
  | 'knight'
  | 'cannon'
  | 'swordman'
  | 'general'
  | 'queen'
  | 'king';

export interface Piece {
  type: PieceType;
  color: Color;
  hasMoved: boolean;
}

/** Board coordinates: file 0..8 = a..i (left to right), rank 0..8 = 1..9 (bottom to top). */
export interface Square {
  file: number;
  rank: number;
}

export type Board = (Piece | null)[][]; // board[rank][file]

export interface Move {
  from: Square;
  to: Square;
  /** Square of the piece being captured, if any. */
  capture?: Square;
  /** Musketeer bounce shot: second piece captured; the Musketeer ends on this square (= to). */
  capture2?: Square;
  /** Set when a Pikeman reaches the far rank. */
  promotion?: PieceType;
}

export interface MoveRecord {
  move: Move;
  piece: Piece;
  captured: Piece[];
  notation: string;
}

/** A piece lost on the opponent's last turn, which a Healer may revive. */
export interface Loss {
  piece: Piece;
  square: Square;
}

export type Pending =
  /** One remaining Spy action: another Spy steps, or the capturing Spy attacks again. */
  | { kind: 'spy'; moved: Square; canCaptureAgain?: boolean }
  /** A Healer reached a fallen comrade; the player places the revived piece. */
  | { kind: 'revive'; candidates: Loss[] };

export type Result = 'king-captured' | 'checkmate' | 'stalemate';

export interface GameState {
  mode: GameMode;
  ranked?: boolean;
  queenBeforeKing?: Partial<Record<Color, boolean>>;
  board: Board;
  turn: Color;
  captured: Record<Color, Piece[]>; // pieces captured BY that color
  history: MoveRecord[];
  winner: Color | null;
  result: Result | null;
  /** Whether the side to move is in check. */
  inCheck: boolean;
  /** A follow-up step the side to move must finish or skip before the turn passes. */
  pending: Pending | null;
  /** Pieces of each color lost during the opponent's latest turn. */
  lastLoss: Record<Color, Loss[]>;
  revivesLeft: Record<Color, number>;
}

export const PIECE_INFO: Record<PieceType, { name: string; vietnamese: string; virtue: string; symbol: string }> = {
  pikeman: { name: 'Pike Man', vietnamese: 'Tốt', virtue: 'Thi Tâm – Action of Heart', symbol: 'P' },
  elephant: { name: 'War Elephant', vietnamese: 'Voi', virtue: 'Kiên Tâm – Patience of Heart', symbol: 'E' },
  musketeer: { name: 'Musketeer', vietnamese: 'Súng hỏa mai', virtue: 'Khiêm Tâm – Humility of Heart', symbol: 'M' },
  bowman: { name: 'Bow Man', vietnamese: 'Cung thủ', virtue: 'Thanh Tâm – Purity of Heart', symbol: 'B' },
  healer: { name: 'Healer', vietnamese: 'Thái y', virtue: 'Từ Tâm – Mercy of Heart', symbol: 'H' },
  spy: { name: 'Spy', vietnamese: 'Mật thám', virtue: 'Nhãn Tâm – Sense of Heart', symbol: 'S' },
  knight: { name: 'Knight', vietnamese: 'Kỵ binh', virtue: 'Thành Tâm – Loyalty of Heart', symbol: 'N' },
  cannon: { name: 'Cannon', vietnamese: 'Súng thần công', virtue: 'Thiện Tâm – Righteousness of Heart', symbol: 'C' },
  swordman: { name: 'Sword Man', vietnamese: 'Kiếm thủ', virtue: 'Dũng Tâm – Courage of Heart', symbol: 'W' },
  general: { name: 'General', vietnamese: 'Nguyên soái', virtue: 'Mẫu Tâm – Model of Heart', symbol: 'G' },
  queen: { name: 'Queen', vietnamese: 'Hậu', virtue: 'Mỹ Tâm – Beauty of Heart', symbol: 'Q' },
  king: { name: 'King', vietnamese: 'Vua', virtue: 'Ái Tâm – Charity of Heart', symbol: 'K' },
};

export const FILES = 'abcdefghi';

export function squareName(sq: Square): string {
  return `${FILES[sq.file]}${sq.rank + 1}`;
}

export function opponent(c: Color): Color {
  return c === 'red' ? 'blue' : 'red';
}
