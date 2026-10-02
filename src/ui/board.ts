import { applyMove, legalMoves, needsPromotion, promotionOptions } from '../game';
import { newGame } from '../setup';
import { FILES, GameState, Move, PIECE_INFO, PieceType, SIZE, Square } from '../types';
import { createPieceElement } from './pieces';

export function mountGame(root: HTMLElement) {
  let state: GameState = newGame();
  let selected: Square | null = null;
  let moves: Move[] = [];
  let pendingPromotion: Move | null = null;

  root.innerHTML = `
    <div class="layout">
      <div class="board-wrap"><div class="board" id="board"></div></div>
      <aside class="side">
        <h1>Vina Chess <small>Cờ Nhân Đức</small></h1>
        <div id="status" class="status"></div>
        <button id="new-game">New Game</button>
        <h2>Captured</h2>
        <div id="captured"></div>
        <h2>Moves</h2>
        <ol id="history" class="history"></ol>
      </aside>
    </div>
    <div id="promo" class="promo hidden"></div>`;

  const boardEl = root.querySelector<HTMLElement>('#board')!;
  const statusEl = root.querySelector<HTMLElement>('#status')!;
  const capturedEl = root.querySelector<HTMLElement>('#captured')!;
  const historyEl = root.querySelector<HTMLElement>('#history')!;
  const promoEl = root.querySelector<HTMLElement>('#promo')!;

  root.querySelector('#new-game')!.addEventListener('click', () => {
    state = newGame();
    selected = null;
    moves = [];
    pendingPromotion = null;
    render();
  });

  function choose(move: Move) {
    if (needsPromotion(state, move)) {
      pendingPromotion = move;
    } else {
      state = applyMove(state, move);
      selected = null;
      moves = [];
    }
    render();
  }

  function onSquareClick(sq: Square) {
    if (state.winner || pendingPromotion) return;
    const target = moves.find((m) => m.to.file === sq.file && m.to.rank === sq.rank);
    if (selected && target) return choose(target);
    const piece = state.board[sq.rank][sq.file];
    if (piece && piece.color === state.turn && !(selected && selected.file === sq.file && selected.rank === sq.rank)) {
      selected = sq;
      moves = legalMoves(state, sq);
    } else {
      selected = null;
      moves = [];
    }
    render();
  }

  function renderBoard() {
    boardEl.replaceChildren();
    // Render rank 9 at the top, rank 1 at the bottom.
    for (let rank = SIZE - 1; rank >= 0; rank--) {
      for (let file = 0; file < SIZE; file++) {
        const cell = document.createElement('div');
        // a1 (file 0, rank 0) is light.
        cell.className = `cell ${(file + rank) % 2 === 0 ? 'light' : 'dark'}`;
        if (file === 0) {
          const l = document.createElement('span');
          l.className = 'coord rank-label';
          l.textContent = String(rank + 1);
          cell.append(l);
        }
        if (rank === 0) {
          const l = document.createElement('span');
          l.className = 'coord file-label';
          l.textContent = FILES[file];
          cell.append(l);
        }
        const piece = state.board[rank][file];
        if (piece) cell.append(createPieceElement(piece.color, piece.type));
        if (selected && selected.file === file && selected.rank === rank) cell.classList.add('selected');
        const m = moves.find((x) => x.to.file === file && x.to.rank === rank);
        if (m) cell.classList.add(m.capture ? 'capture' : 'target');
        cell.addEventListener('click', () => onSquareClick({ file, rank }));
        boardEl.append(cell);
      }
    }
  }

  function renderSide() {
    statusEl.textContent = state.winner
      ? `${cap(state.winner)} wins – King captured!`
      : `${cap(state.turn)} to move`;
    statusEl.className = `status ${state.winner ?? state.turn}`;
    capturedEl.replaceChildren();
    for (const color of ['red', 'blue'] as const) {
      const row = document.createElement('div');
      row.className = 'captured-row';
      row.append(`${cap(color)} took: `);
      for (const p of state.captured[color]) {
        const s = document.createElement('span');
        s.className = `mini piece-${p.color}`;
        s.textContent = PIECE_INFO[p.type].symbol;
        s.title = PIECE_INFO[p.type].name;
        row.append(s);
      }
      capturedEl.append(row);
    }
    historyEl.replaceChildren();
    for (const rec of state.history) {
      const li = document.createElement('li');
      li.textContent = rec.notation;
      historyEl.append(li);
    }
    historyEl.scrollTop = historyEl.scrollHeight;
  }

  function renderPromotion() {
    if (!pendingPromotion) {
      promoEl.classList.add('hidden');
      return;
    }
    const color = state.turn;
    promoEl.classList.remove('hidden');
    promoEl.replaceChildren();
    const box = document.createElement('div');
    box.className = 'promo-box';
    box.innerHTML = '<h3>Promote Pike Man</h3>';
    const options = promotionOptions(state, color);
    for (const type of options as PieceType[]) {
      const b = document.createElement('button');
      b.className = 'promo-option';
      b.append(createPieceElement(color, type));
      b.addEventListener('click', () => {
        const move = { ...pendingPromotion!, promotion: type };
        pendingPromotion = null;
        state = applyMove(state, move);
        selected = null;
        moves = [];
        render();
      });
      box.append(b);
    }
    const cancel = document.createElement('button');
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => {
      pendingPromotion = null;
      render();
    });
    box.append(cancel);
    promoEl.append(box);
  }

  function render() {
    renderBoard();
    renderSide();
    renderPromotion();
  }

  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  render();
}
