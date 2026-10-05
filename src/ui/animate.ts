import { sameSquare } from '../moves';
import { GameState, Move, Piece, Square } from '../types';
import { createPieceElement } from './pieces';

const COLORS = { red: '#e0574a', blue: '#4a82e0' } as const;

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

interface Point {
  x: number;
  y: number;
}

/** Centre and size of a board square, relative to the fx overlay. */
function squareBox(boardEl: HTMLElement, fxEl: HTMLElement, sq: Square) {
  const cell = boardEl.querySelector<HTMLElement>(`.cell[data-file="${sq.file}"][data-rank="${sq.rank}"]`);
  if (!cell) return null;
  const c = cell.getBoundingClientRect();
  const o = fxEl.getBoundingClientRect();
  return { cell, cx: c.left - o.left + c.width / 2, cy: c.top - o.top + c.height / 2, size: c.width };
}

function makeGhost(fxEl: HTMLElement, piece: Piece, center: { cx: number; cy: number }, cellSize: number): HTMLElement {
  const el = createPieceElement(piece.color, piece.type);
  const size = cellSize * 0.86;
  el.classList.add('ghost');
  el.style.position = 'absolute';
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.left = `${center.cx - size / 2}px`;
  el.style.top = `${center.cy - size / 2}px`;
  el.style.margin = '0';
  fxEl.append(el);
  return el;
}

/** Expanding ring + particles at `at`, starting after `delay` ms. Returns when the effect is over. */
function burst(fxEl: HTMLElement, at: Point, cellSize: number, color: string, delay: number): Promise<unknown> {
  const anims: Animation[] = [];
  const add = (el: HTMLElement, keyframes: Keyframe[], duration: number) => {
    el.style.opacity = '0';
    fxEl.append(el);
    const a = el.animate(keyframes, { duration, delay, fill: 'both', easing: 'ease-out' });
    a.finished.then(() => el.remove()).catch(() => el.remove());
    anims.push(a);
  };

  const ring = document.createElement('div');
  ring.className = 'fx-ring';
  const rs = cellSize * 0.8;
  Object.assign(ring.style, {
    left: `${at.x - rs / 2}px`, top: `${at.y - rs / 2}px`, width: `${rs}px`, height: `${rs}px`,
    borderColor: color,
  });
  add(ring, [
    { transform: 'scale(0.3)', opacity: 0.95 },
    { transform: 'scale(1.9)', opacity: 0 },
  ], 480);

  const count = 10;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const dist = cellSize * (0.55 + Math.random() * 0.45);
    const p = document.createElement('div');
    p.className = 'fx-particle';
    const ps = cellSize * (0.07 + Math.random() * 0.06);
    Object.assign(p.style, {
      left: `${at.x - ps / 2}px`, top: `${at.y - ps / 2}px`, width: `${ps}px`, height: `${ps}px`,
      background: i % 3 === 0 ? '#ffd54f' : color,
    });
    add(p, [
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist}px) scale(0.2)`, opacity: 0 },
    ], 520);
  }
  return Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
}

/**
 * Animates the move that produced `next` from `prev`: the piece slides (leaping slightly) from its
 * origin; each captured piece is hit on arrival, shakes, shrinks away and bursts into particles.
 * Call right after rendering `next`. Returns the ms the board should ignore clicks for.
 */
export function animateMove(
  boardEl: HTMLElement,
  fxEl: HTMLElement,
  prev: GameState,
  next: GameState,
  move: Move,
): number {
  if (prefersReducedMotion()) return 0;
  const moving = next.board[move.to.rank][move.to.file];
  const start = squareBox(boardEl, fxEl, move.from);
  const end = squareBox(boardEl, fxEl, move.to);
  if (!moving || !start || !end) return 0;

  // Path of the mover: origin -> (first victim) -> destination.
  const stops: Square[] = [move.from];
  if (move.capture2 && move.capture) stops.push(move.capture);
  stops.push(move.to);
  const boxes = stops.map((s) => squareBox(boardEl, fxEl, s)!);

  const segMs = (a: Square, b: Square) =>
    Math.min(460, 170 + 45 * Math.max(Math.abs(a.file - b.file), Math.abs(a.rank - b.rank)));
  const segTimes = stops.slice(1).map((s, i) => segMs(stops[i], s));
  const total = segTimes.reduce((a, b) => a + b, 0);

  // Hide the real piece while a ghost travels over the board (cells clip their contents).
  const realPiece = end.cell.querySelector<HTMLElement>('.piece');
  if (realPiece) realPiece.style.visibility = 'hidden';

  const ghost = makeGhost(fxEl, moving, boxes[0], start.size);
  ghost.classList.add('moving');
  const rel = (b: { cx: number; cy: number }) => `translate(${b.cx - boxes[0].cx}px, ${b.cy - boxes[0].cy}px)`;
  const frames: Keyframe[] = [{ transform: `${rel(boxes[0])} scale(1)`, offset: 0, easing: 'ease-in-out' }];
  let elapsed = 0;
  segTimes.forEach((ms, i) => {
    const a = boxes[i];
    const b = boxes[i + 1];
    const last = i === segTimes.length - 1;
    // Mid-point lift gives each leg a small "hop".
    frames.push({
      transform: `translate(${(a.cx + b.cx) / 2 - boxes[0].cx}px, ${(a.cy + b.cy) / 2 - boxes[0].cy}px) scale(1.18)`,
      offset: (elapsed + ms / 2) / total,
      easing: 'ease-in-out',
    });
    elapsed += ms;
    frames.push({ transform: `${rel(b)} scale(${last ? 1 : 1.1})`, offset: elapsed / total, easing: 'ease-in-out' });
  });
  const travel = ghost.animate(frames, { duration: total, fill: 'forwards' });
  travel.finished
    .then(() => {
      ghost.remove();
      if (realPiece) realPiece.style.visibility = '';
    })
    .catch(() => {
      ghost.remove();
      if (realPiece) realPiece.style.visibility = '';
    });

  // Captures: each victim is hit when the mover reaches its square.
  const victims: Square[] = [];
  if (move.capture) victims.push(move.capture);
  if (move.capture2) victims.push(move.capture2);
  victims.forEach((sq) => {
    const victim = prev.board[sq.rank][sq.file];
    const box = squareBox(boardEl, fxEl, sq);
    if (!victim || !box) return;
    const stopIndex = stops.findIndex((s) => sameSquare(s, sq));
    const hitAt = segTimes.slice(0, stopIndex).reduce((a, b) => a + b, 0) - 30;
    const delay = Math.max(0, hitAt);
    const ghostVictim = makeGhost(fxEl, victim, box, box.size);
    ghostVictim.classList.add('victim');
    ghostVictim
      .animate(
        [
          { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1, offset: 0 },
          { transform: 'translate(-5px,0) scale(1.22) rotate(-8deg)', opacity: 1, offset: 0.2 },
          { transform: 'translate(5px,0) scale(1.28) rotate(8deg)', opacity: 1, offset: 0.4 },
          { transform: 'translate(0,0) scale(0.1) rotate(200deg)', opacity: 0, offset: 1 },
        ],
        { duration: 520, delay, fill: 'both', easing: 'ease-in' },
      )
      .finished.then(() => ghostVictim.remove())
      .catch(() => ghostVictim.remove());
    burst(fxEl, { x: box.cx, y: box.cy }, box.size, COLORS[victim.color], delay + 120);
    const heavy = victim.type === 'king';
    boardEl.animate(
      [
        { transform: 'translate(0,0)' },
        { transform: `translate(${heavy ? -9 : -4}px, ${heavy ? 5 : 2}px)` },
        { transform: `translate(${heavy ? 8 : 4}px, ${heavy ? -5 : -2}px)` },
        { transform: `translate(${heavy ? -5 : -2}px, 0)` },
        { transform: 'translate(0,0)' },
      ],
      { duration: heavy ? 480 : 260, delay: delay + 60, easing: 'ease-out' },
    );
  });

  return total;
}

/** Pop-in with a green glow for a piece revived by the Healer. */
export function animateRevive(boardEl: HTMLElement, fxEl: HTMLElement, square: Square) {
  if (prefersReducedMotion()) return;
  const box = squareBox(boardEl, fxEl, square);
  const piece = box?.cell.querySelector<HTMLElement>('.piece');
  if (!box || !piece) return;
  piece.animate(
    [
      { transform: 'scale(0) rotate(-120deg)', opacity: 0, offset: 0 },
      { transform: 'scale(1.25) rotate(8deg)', opacity: 1, offset: 0.65 },
      { transform: 'scale(1) rotate(0deg)', opacity: 1, offset: 1 },
    ],
    { duration: 560, easing: 'ease-out' },
  );
  burst(fxEl, { x: box.cx, y: box.cy }, box.size, '#4caf50', 0);
}
