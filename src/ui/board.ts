import {
  SPY_FOLLOW_UP_SECONDS, applyMove, endTurn, findKing, legalMoves, needsPromotion, promotionOptions, revive,
  revivePlacements,
} from '../game';
import { sameSquare } from '../moves';
import { newGame } from '../setup';
import { FILES, GameMode, GameState, Move, PIECE_INFO, PieceType, SIZE, Square } from '../types';
import { animateMove, animateRevive } from './animate';
import { hideGameOver, showGameOver } from './gameover';
import { createPieceElement } from './pieces';

export function mountGame(root: HTMLElement) {
  let state: GameState = newGame();
  let selected: Square | null = null;
  let moves: Move[] = [];
  let pendingPromotion: Move | null = null;
  /** Musketeer: first target chosen, waiting for an optional bounce target. */
  let musketeerFirst: Square | null = null;
  /** Which fallen piece is being revived (index into pending.candidates). */
  let reviveIndex: number | null = null;
  let spyTimer: number | null = null;
  let spyDeadline = 0;
  /** Clicks are ignored until this time while a piece is sliding across the board. */
  let busyUntil = 0;
  const fxEl = document.createElement('div');
  fxEl.className = 'fx';
  const gameoverEl = document.createElement('div');
  gameoverEl.className = 'gameover';
  let gameOverTimer: number | null = null;

  root.innerHTML = `
    <div class="layout">
      <div class="board-wrap"><div class="board" id="board"></div></div>
      <aside class="side">
        <h1>Vina Chess <small>Cờ Nhân Đức</small></h1>
        <label class="mode">Game mode
          <select id="mode">
            <option value="capture">Capture the King</option>
            <option value="checkmate">Checkmate</option>
          </select>
        </label>
        <div id="status" class="status"></div>
        <div id="action" class="action hidden"></div>
        <button id="new-game">New Game</button>
        <h2>Captured</h2>
        <div id="captured"></div>
        <div id="revives" class="revives"></div>
        <h2>Moves</h2>
        <ol id="history" class="history"></ol>
      </aside>
    </div>
    <div id="promo" class="promo hidden"></div>`;

  const boardEl = root.querySelector<HTMLElement>('#board')!;
  const statusEl = root.querySelector<HTMLElement>('#status')!;
  const actionEl = root.querySelector<HTMLElement>('#action')!;
  const capturedEl = root.querySelector<HTMLElement>('#captured')!;
  const revivesEl = root.querySelector<HTMLElement>('#revives')!;
  const historyEl = root.querySelector<HTMLElement>('#history')!;
  const promoEl = root.querySelector<HTMLElement>('#promo')!;
  const modeEl = root.querySelector<HTMLSelectElement>('#mode')!;

  function clearSelection() {
    selected = null;
    moves = [];
    musketeerFirst = null;
  }

  /** Shows the end-of-game banner after `delay` ms (so capture effects can finish first), or hides it. */
  function scheduleGameOver(delay: number) {
    if (gameOverTimer !== null) window.clearTimeout(gameOverTimer);
    gameOverTimer = null;
    if (!state.result) {
      hideGameOver(gameoverEl);
      return;
    }
    gameOverTimer = window.setTimeout(() => {
      gameOverTimer = null;
      showGameOver(gameoverEl, state, { onNewGame: restart, onClose: () => hideGameOver(gameoverEl) });
    }, delay);
  }

  function setState(next: GameState) {
    state = next;
    clearSelection();
    pendingPromotion = null;
    reviveIndex = state.pending?.kind === 'revive' && state.pending.candidates.length === 1 ? 0 : null;
    render();
    scheduleGameOver(700);
  }

  function restart() {
    setState(newGame(modeEl.value as GameMode));
  }
  root.querySelector('#new-game')!.addEventListener('click', restart);
  modeEl.addEventListener('change', restart);

  /** Applies a move, re-renders, then plays the move/capture animation. */
  function commit(move: Move) {
    const prev = state;
    const next = applyMove(prev, move);
    setState(next);
    const animMs = animateMove(boardEl, fxEl, prev, next, move);
    busyUntil = Date.now() + animMs;
    scheduleGameOver(animMs + (animMs ? 900 : 0));
  }

  function choose(move: Move) {
    if (needsPromotion(state, move)) {
      pendingPromotion = move;
      render();
    } else {
      commit(move);
    }
  }

  function onSquareClick(sq: Square) {
    if (state.result || pendingPromotion || Date.now() < busyUntil) return;

    if (state.pending?.kind === 'revive') {
      if (reviveIndex !== null && revivePlacements(state, reviveIndex).some((s) => sameSquare(s, sq))) {
        setState(revive(state, reviveIndex, sq));
        animateRevive(boardEl, fxEl, sq);
      }
      return;
    }

    if (musketeerFirst) {
      const first = musketeerFirst;
      if (sameSquare(sq, first)) {
        return choose(moves.find((m) => !m.capture2 && sameSquare(m.to, first))!);
      }
      const double = moves.find((m) => m.capture2 && sameSquare(m.capture, first) && sameSquare(m.to, sq));
      if (double) return choose(double);
      musketeerFirst = null;
    }

    const target = selected && moves.find((m) => !m.capture2 && sameSquare(m.to, sq));
    if (target) {
      const hasBounce = moves.some((m) => m.capture2 && sameSquare(m.capture, sq));
      if (target.capture && hasBounce) {
        musketeerFirst = sq;
        render();
        return;
      }
      return choose(target);
    }

    const piece = state.board[sq.rank][sq.file];
    if (piece && piece.color === state.turn && !sameSquare(selected, sq)) {
      selected = sq;
      moves = legalMoves(state, sq);
      musketeerFirst = null;
    } else {
      clearSelection();
    }
    render();
  }

  function cellHighlight(sq: Square): string[] {
    const classes: string[] = [];
    if (sameSquare(selected, sq)) classes.push('selected');
    if (state.pending?.kind === 'revive') {
      if (reviveIndex !== null && revivePlacements(state, reviveIndex).some((s) => sameSquare(s, sq))) {
        classes.push('revive');
      }
      const fallen = state.pending.candidates.some((l) => sameSquare(l.square, sq));
      if (fallen) classes.push('fallen');
      return classes;
    }
    if (musketeerFirst) {
      if (sameSquare(musketeerFirst, sq)) classes.push('capture', 'first-shot');
      if (moves.some((m) => m.capture2 && sameSquare(m.capture, musketeerFirst) && sameSquare(m.to, sq))) {
        classes.push('capture2');
      }
      return classes;
    }
    const m = moves.find((x) => !x.capture2 && sameSquare(x.to, sq));
    if (m) classes.push(m.capture ? 'capture' : 'target');
    if (state.pending?.kind === 'spy' && !selected) {
      const p = state.board[sq.rank][sq.file];
      if (p && p.type === 'spy' && p.color === state.turn && !sameSquare(sq, state.pending.moved)) {
        if (legalMoves(state, sq).length) classes.push('spy-ready');
      }
    }
    return classes;
  }

  function renderBoard() {
    boardEl.replaceChildren();
    const checkedKing = state.inCheck && !state.result ? findKing(state.board, state.turn) : null;
    // Render rank 9 at the top, rank 1 at the bottom.
    for (let rank = SIZE - 1; rank >= 0; rank--) {
      for (let file = 0; file < SIZE; file++) {
        const sq = { file, rank };
        const cell = document.createElement('div');
        // a1 (file 0, rank 0) is light.
        cell.className = `cell ${(file + rank) % 2 === 0 ? 'light' : 'dark'}`;
        cell.dataset.file = String(file);
        cell.dataset.rank = String(rank);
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
        if (piece) {
          const el = createPieceElement(piece.color, piece.type);
          if (state.result && piece.type === 'king') {
            if (piece.color === state.winner) el.classList.add('king-win');
            else if (state.result === 'checkmate') el.classList.add('king-down');
          }
          cell.append(el);
        }
        cell.classList.add(...cellHighlight(sq));
        if (sameSquare(checkedKing, sq)) cell.classList.add('in-check');
        cell.addEventListener('click', () => onSquareClick(sq));
        boardEl.append(cell);
      }
    }
    boardEl.append(fxEl, gameoverEl); // overlays: move/capture animations, end-of-game banner
  }

  function statusText(): string {
    if (state.result === 'king-captured') return `${cap(state.winner!)} wins – King captured!`;
    if (state.result === 'checkmate') return `${cap(state.winner!)} wins – Checkmate!`;
    if (state.result === 'stalemate') return 'Draw – no legal moves';
    return `${cap(state.turn)} to move${state.inCheck ? ' – Check!' : ''}`;
  }

  function renderAction() {
    const pending = state.pending;
    if (musketeerFirst) {
      actionEl.className = 'action';
      actionEl.textContent =
        'Musketeer shot: click a gold-ringed piece to bounce and kill it too, or click the first target again to stop there.';
      return;
    }
    if (!pending) {
      actionEl.className = 'action hidden';
      return;
    }
    actionEl.className = 'action';
    actionEl.replaceChildren();
    if (pending.kind === 'spy') {
      const p = document.createElement('p');
      p.id = 'spy-countdown';
      actionEl.append(p);
      updateSpyCountdown();
      const skip = document.createElement('button');
      skip.textContent = 'Skip';
      skip.addEventListener('click', () => setState(endTurn(state)));
      actionEl.append(skip);
      return;
    }
    const p = document.createElement('p');
    p.textContent =
      reviveIndex === null
        ? 'Healer: choose which fallen piece to revive.'
        : `Healer: click a green square to revive the ${PIECE_INFO[pending.candidates[reviveIndex].piece.type].name}.`;
    actionEl.append(p);
    if (pending.candidates.length > 1) {
      pending.candidates.forEach((loss, i) => {
        const b = document.createElement('button');
        b.className = `revive-choice${i === reviveIndex ? ' active' : ''}`;
        b.textContent = PIECE_INFO[loss.piece.type].name;
        b.disabled = revivePlacements(state, i).length === 0;
        b.addEventListener('click', () => {
          reviveIndex = i;
          render();
        });
        actionEl.append(b);
      });
    }
    const skip = document.createElement('button');
    skip.textContent = 'No revive';
    skip.addEventListener('click', () => setState(endTurn(state)));
    actionEl.append(skip);
  }

  function updateSpyCountdown() {
    const el = document.getElementById('spy-countdown');
    if (!el) return;
    const left = Math.max(0, Math.ceil((spyDeadline - Date.now()) / 1000));
    el.textContent = `Shared Spy move: move your other Spy 1 square – ${left}s left`;
  }

  function syncSpyTimer() {
    const active = state.pending?.kind === 'spy' && !state.result;
    if (active && spyTimer === null) {
      spyDeadline = Date.now() + SPY_FOLLOW_UP_SECONDS * 1000;
      spyTimer = window.setInterval(() => {
        if (Date.now() >= spyDeadline) {
          stopSpyTimer();
          setState(endTurn(state));
        } else {
          updateSpyCountdown();
        }
      }, 200);
    } else if (!active) {
      stopSpyTimer();
    }
  }

  function stopSpyTimer() {
    if (spyTimer !== null) window.clearInterval(spyTimer);
    spyTimer = null;
  }

  function renderSide() {
    statusEl.textContent = statusText();
    statusEl.className = `status ${state.result === 'stalemate' ? 'draw' : (state.winner ?? state.turn)}`;
    modeEl.value = state.mode;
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
    revivesEl.textContent = `Healer revives left – Red: ${state.revivesLeft.red}, Blue: ${state.revivesLeft.blue}`;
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
    for (const type of promotionOptions(state, color) as PieceType[]) {
      const b = document.createElement('button');
      b.className = 'promo-option';
      b.append(createPieceElement(color, type));
      b.addEventListener('click', () => commit({ ...pendingPromotion!, promotion: type }));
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
    syncSpyTimer();
    renderBoard();
    renderSide();
    renderAction();
    renderPromotion();
  }

  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  render();
}
