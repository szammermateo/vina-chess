import {
  SPY_FOLLOW_UP_SECONDS,
  applyMove,
  endTurn,
  findKing,
  kingIsProtected,
  legalMoves,
  needsPromotion,
  promotionOptions,
  revive,
  revivePlacements,
} from '../game';
import { metagame } from '../metagame/store';
import { MapRegion } from '../metagame/types';
import { renderMiniDefendingMap } from '../metagame/worldmap';
import { sameSquare } from '../moves';
import { newGame } from '../setup';
import { FILES, GameMode, GameState, Move, PIECE_INFO, PieceType, SIZE, Square } from '../types';
import { animateMove, animateRevive } from './animate';
import { hideGameOver, showGameOver } from './gameover';
import { createPieceElement, pieceImageUrl } from './pieces';
import { AIAction } from '../ai';
import { showLobby } from './lobby';
import { MatchOptions, showMatchSetup } from './setup';

export function mountGame(root: HTMLElement, selectedRegion?: MapRegion) {
  let disposeMatch: (() => void) | undefined;
  let options: MatchOptions = { mode: 'capture', opponent: 'ai', difficulty: 'medium' };
  const openSetup = () => {
    disposeMatch?.();
    disposeMatch = undefined;
    showMatchSetup(root, options, (chosen) => {
      options = chosen;
      disposeMatch = mountMatch(root, options, openSetup, selectedRegion);
    }, () => { disposeMatch = showLobby(root, openSetup); }, !!selectedRegion || !!metagame.getActiveMatchHUD()?.isTournamentMatch);
  };
  openSetup();
  return () => disposeMatch?.();
}

function mountMatch(root: HTMLElement, options: MatchOptions, openSetup: () => void, selectedRegion?: MapRegion) {
  let state: GameState = newGame(options.mode);
  state.ranked = !!selectedRegion || !!metagame.getActiveMatchHUD()?.isTournamentMatch;
  if (options.queenBeforeKing) {
    metagame.activateQueenBeforeKing(state.ranked);
    state.queenBeforeKing = { red: true };
  }
  let disposed = false;
  let aiTimer: number | null = null;
  let aiWorker: Worker | null = null;
  const isAITurn = () => options.opponent === 'ai' && state.turn === 'blue' && !state.result;
  let selected: Square | null = null;
  let moves: Move[] = [];
  let pendingPromotion: Move | null = null;
  let musketeerFirst: Square | null = null;
  let reviveIndex: number | null = null;
  let spyTimer: number | null = null;
  let spyDeadline = 0;
  let busyUntil = 0;
  let swordOfJusticeActive = false;
  let swordFirstTarget: Square | null = null;

  // Active contested region (from metagame or selected from world map)
  let activeRegion: MapRegion | null = selectedRegion || metagame.getActiveMatchHUD()?.region || null;
  const userGuild = metagame.getGuild();

  const fxEl = document.createElement('div');
  fxEl.className = 'fx';
  const gameoverEl = document.createElement('div');
  gameoverEl.className = 'gameover';
  let gameOverTimer: number | null = null;
  let gameOverShown = false;

  root.innerHTML = `
    <!-- Rolex 10-Minute Game Pause Banner -->
    <div id="rolex-pause-banner" class="rolex-pause-banner hidden">
      <div class="rpb-content">
        <span class="rpb-icon">⌚</span>
        <div class="rpb-text">
          <h3>GAME PAUSED BY ROLEX ARTIFACT</h3>
          <p>Tactical 10-minute timeout invoked. Both players have time to strategize.</p>
          <div id="rolex-countdown" class="rpb-timer">10:00 remaining</div>
        </div>
        <button class="btn btn-gold" id="btn-resume-rolex">Resume Battle ⚔️</button>
      </div>
    </div>

    <!-- Main Game & Territory Battlefield Arena Layout -->
    <!-- Main Game & Territory Battlefield Arena Layout -->
    <div class="arena-layout">
      <button class="rail-show-tab" id="rail-show" type="button" title="Show the side panel">▶ Panel</button>
      <!-- 1. Left Sideboard Panel: Defending Territory (Parchment & Deep Oak) -->
      <!-- Left rail: territory scroll + armory (can be hidden to give the board more room) -->
      <div class="left-rail" id="left-rail">
        <button class="rail-hide" id="rail-hide" type="button" title="Hide this panel to enlarge the board">◀ Hide panel</button>
        <aside class="sideboard-panel defending-sideboard" id="mini-defending-map-container"></aside>
        <!-- Vertical Tactical Artifacts Inventory Dock -->
        <div class="tactical-inventory-dock" id="abilities-hud">
          <div class="dock-header" title="Tactical Armory">
            <span class="dock-crest">🛡️</span>
            <span class="dock-title">ARMORY</span>
          </div>

          <button class="artifact-dock-btn" id="btn-use-rolex" title="Rolex Pause: 10-Minute Timeout (Max 2/game)">
            <span class="ab-icon">⌚</span>
            <span class="ab-badge" id="rolex-uses-tag">2</span>
            <span class="ab-tooltip">Rolex Pause (10m)</span>
          </button>

          <button class="artifact-dock-btn" id="btn-use-holy-grail" title="Holy Grail: Revive a Queen, General, or Healer">
            <span class="ab-icon">🏆</span>
            <span class="ab-tooltip">Holy Grail (Revive)</span>
          </button>

          <button class="artifact-dock-btn" id="btn-use-ring-richard" title="Ring of Richard: King summons a Queen adjacent">
            <span class="ab-icon">💍</span>
            <span class="ab-tooltip">Ring of Richard (Summon)</span>
          </button>

          <button class="artifact-dock-btn" id="btn-use-sword-justice" title="Sword of Justice: Queen double strike">
            <span class="ab-icon">🗡️</span>
            <span class="ab-tooltip">Sword of Justice (Double Strike)</span>
          </button>

          <div class="vip3-immortal-dock-badge ${userGuild?.isImmortalVIP3 ? '' : 'hidden'}" id="vip3-immortal-tag" title="VIP 3 Immortal: 5 Special Revives & King Life Active">
            <span class="ab-icon">✨👑</span>
            <span class="ab-tooltip">VIP 3 Immortal Active</span>
          </div>
        </div>
      </div>

      <!-- 2. Central Chessboard & Tactical Artifacts Vertical Dock -->
      <div class="board-column">
        <div class="board-arena-frame">
          <!-- Central Chessboard -->
          <div class="board-wrap">
            <div class="board-scene" aria-hidden="true"></div>
            <div class="board-stage">
              <div class="banner banner-blue banner-left"><span class="banner-dragon">🐉</span><span class="banner-glyph">楚</span></div>
              <div class="banner banner-blue banner-right"><span class="banner-dragon">🐉</span><span class="banner-glyph">楚</span></div>
              <div class="banner banner-red banner-left"><span class="banner-dragon">🐉</span><span class="banner-glyph">漢</span></div>
              <div class="banner banner-red banner-right"><span class="banner-dragon">🐉</span><span class="banner-glyph">漢</span></div>
              <div class="board" id="board"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. Right Sideboard Panel: Battle Record & Captured Pieces (Parchment & Deep Oak) -->
      <aside class="sideboard-panel side">
        <div class="sideboard-header arena-match-title">
          <div class="sideboard-crest">📜</div>
          <div>
            <h2>${activeRegion ? `Battle of ${activeRegion.name}` : 'Casual Match'}</h2>
            <small class="badge badge-gold">${activeRegion ? `Territory #${activeRegion.number} &bull; ${activeRegion.continent}` : 'Uncontested Arena'}</small>
          </div>
        </div>

        <div id="status" class="status"></div>
        <div id="action" class="action hidden"></div>
        <div class="arena-control-btns">
          <button id="new-game" class="btn btn-secondary full-width">⚔️ Restart Match</button>
        </div>

        <div class="sideboard-section">
          <h3>Captured Pieces</h3>
          <div id="captured"></div>
          <div id="revives" class="revives"></div>
        </div>

        <div class="sideboard-section">
          <h3>Battle Record</h3>
          <ol id="history" class="history"></ol>
        </div>
      </aside>
    </div>
    <div id="promo" class="promo hidden"></div>
  `;

  const boardEl = root.querySelector<HTMLElement>('#board')!;
  const statusEl = root.querySelector<HTMLElement>('#status')!;
  const actionEl = root.querySelector<HTMLElement>('#action')!;
  const capturedEl = root.querySelector<HTMLElement>('#captured')!;
  const revivesEl = root.querySelector<HTMLElement>('#revives')!;
  const historyEl = root.querySelector<HTMLElement>('#history')!;
  const promoEl = root.querySelector<HTMLElement>('#promo')!;
  // Hide / show the left rail so the board can use the space (remembered between visits).
  const arenaLayout = root.querySelector<HTMLElement>('.arena-layout')!;
  const RAIL_KEY = 'vina.railHidden';
  const setRailHidden = (hidden: boolean) => {
    arenaLayout.classList.toggle('rail-hidden', hidden);
    try {
      localStorage.setItem(RAIL_KEY, hidden ? '1' : '0');
    } catch {
      /* storage unavailable: the choice just won't persist */
    }
  };
  try {
    arenaLayout.classList.toggle('rail-hidden', localStorage.getItem(RAIL_KEY) === '1');
  } catch {
    /* ignore */
  }
  root.querySelector('#rail-hide')?.addEventListener('click', () => setRailHidden(true));
  root.querySelector('#rail-show')?.addEventListener('click', () => setRailHidden(false));

  const miniMapContainer = root.querySelector<HTMLElement>('#mini-defending-map-container')!;
  const rolexBanner = root.querySelector<HTMLElement>('#rolex-pause-banner')!;
  const rolexUsesTag = root.querySelector<HTMLElement>('#rolex-uses-tag')!;

  // Render Defending Mini Map
  function updateMiniMap() {
    if (!activeRegion) {
      miniMapContainer.innerHTML = `
        <div class="mini-defending-map-hud">
          <div class="sideboard-header">
            <div class="sideboard-crest">🗺️</div>
            <div>
              <div class="mini-sub">TERRITORY SCROLL</div>
              <div class="mini-name">Casual Match</div>
            </div>
          </div>
          <div class="empty-list-placeholder" style="padding: 1.5rem 0.5rem; text-align: center;">
            <span class="elp-icon" style="font-size: 2.2rem; display: block; margin-bottom: 0.5rem;">⚔️</span>
            <p style="font-family: var(--font-heading); font-weight: 700; margin-bottom: 0.25rem;">No Contested Territory</p>
            <p class="text-muted" style="font-size: 0.8rem;">
              Casual Match in progress. Open the Realm Codex to claim world territories!
            </p>
          </div>
        </div>
      `;
      return;
    }
    renderMiniDefendingMap(miniMapContainer, activeRegion, () => {
      metagame.recordMatchOutcome(false, activeRegion.id);
      alert('Conceded challenge. Loss recorded.');
      restart();
    });
  }

  function clearSelection() {
    selected = null;
    moves = [];
    musketeerFirst = null;
  }

  function scheduleGameOver(delay: number) {
    if (gameOverTimer !== null) window.clearTimeout(gameOverTimer);
    gameOverTimer = null;
    if (!state.result) {
      hideGameOver(gameoverEl);
      return;
    }
    if (gameOverShown) return;
    gameOverTimer = window.setTimeout(() => {
      gameOverTimer = null;
      if (disposed || !boardEl.isConnected || gameOverShown) return;
      gameOverShown = true;
      // Record match outcome for territory conquest!
      const won = state.winner === 'red';
      if (activeRegion) {
        metagame.recordMatchOutcome(won, activeRegion.id);
      }
      showGameOver(gameoverEl, state, {
        onNewGame: restart,
        onClose: () => hideGameOver(gameoverEl),
      });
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
    openSetup();
  }

  root.querySelector('#new-game')!.addEventListener('click', restart);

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
    if (disposed || isAITurn() || state.result || pendingPromotion || Date.now() < busyUntil) return;

    // Sword of Justice double strike logic
    if (swordOfJusticeActive) {
      const piece = state.board[sq.rank][sq.file];
      if (piece?.type === 'king' && kingIsProtected(state, piece.color)) return;
      if (!swordFirstTarget) {
        if (piece && piece.color !== state.turn) {
          swordFirstTarget = sq;
          state.board[sq.rank][sq.file] = null;
          state.captured[state.turn].push(piece);
          render();
          actionEl.className = 'action';
          actionEl.textContent = 'Sword of Justice: 1st target slain! Click a 2nd enemy target or click pass.';
          return;
        }
      } else {
        if (piece && piece.color !== state.turn) {
          state.board[sq.rank][sq.file] = null;
          state.captured[state.turn].push(piece);
          swordOfJusticeActive = false;
          swordFirstTarget = null;
          setState(endTurn(state));
          return;
        }
      }
    }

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
      if (p && p.type === 'spy' && p.color === state.turn) {
        if (legalMoves(state, sq).length) classes.push('spy-ready');
      }
    }
    return classes;
  }

  function renderBoard() {
    boardEl.replaceChildren();
    const checkedKing = state.inCheck && !state.result ? findKing(state.board, state.turn) : null;
    for (let rank = SIZE - 1; rank >= 0; rank--) {
      for (let file = 0; file < SIZE; file++) {
        const sq = { file, rank };
        const cell = document.createElement('div');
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
    boardEl.append(fxEl, gameoverEl);
  }

  function statusText(): string {
    if (state.result === 'king-captured') return `${cap(state.winner!)} wins – King captured!`;
    if (state.result === 'checkmate') return `${cap(state.winner!)} wins – Checkmate!`;
    if (state.result === 'stalemate') return 'Draw – no legal moves';
    if (isAITurn()) return `Blue AI (${cap(options.difficulty)}) is thinking…${state.inCheck ? ' – Check!' : ''}`;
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
    if (isAITurn()) {
      actionEl.textContent = 'The computer is completing its turn…';
      return;
    }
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
    const canCaptureAgain = state.pending?.kind === 'spy' && state.pending.canCaptureAgain;
    el.textContent = canCaptureAgain
      ? `Spy follow-up: capture an adjacent enemy with the same Spy, or move another Spy 1 square – ${left}s left`
      : `Shared Spy move: move another Spy 1 square – ${left}s left`;
  }

  function syncSpyTimer() {
    const active = state.pending?.kind === 'spy' && !state.result && !isAITurn();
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
    capturedEl.replaceChildren();
    for (const color of ['red', 'blue'] as const) {
      const row = document.createElement('div');
      row.className = 'captured-row';
      const label = document.createElement('span');
      label.className = `captured-label captured-label-${color}`;
      label.textContent = `${cap(color)} took:`;
      row.append(label);
      for (const p of state.captured[color]) {
        const s = document.createElement('span');
        s.className = `mini mini-portrait piece-${p.color}`;
        s.style.backgroundImage = `url(${pieceImageUrl(p.color, p.type)})`;
        s.title = PIECE_INFO[p.type].name;
        row.append(s);
      }
      capturedEl.append(row);
    }
    revivesEl.innerHTML = `
      <span class="revives-label">Healer Revives Left</span>
      <span class="revives-tally">
        <span class="revive-pill revive-red">Red: <strong>${state.revivesLeft.red}</strong></span>
        <span class="revive-pill revive-blue">Blue: <strong>${state.revivesLeft.blue}</strong></span>
      </span>
    `;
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
    box.innerHTML = '<h3>Promote Pike Man (No Queens Allowed)</h3>';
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

  // --- Tactical Abilities Handlers ---
  const rolexBtn = root.querySelector('#btn-use-rolex');
  rolexBtn?.addEventListener('click', () => {
    if (isAITurn() || state.result) return;
    const success = metagame.useRolex(state.turn);
    if (success) {
      rolexBanner.classList.remove('hidden');
      if (rolexUsesTag) rolexUsesTag.textContent = '1/2 Left';
    }
  });

  root.querySelector('#btn-resume-rolex')?.addEventListener('click', () => {
    metagame.resumeGame();
    rolexBanner.classList.add('hidden');
  });

  const holyGrailBtn = root.querySelector('#btn-use-holy-grail');
  holyGrailBtn?.addEventListener('click', () => {
    if (isAITurn() || state.result) return;
    const success = metagame.useHolyGrail();
    if (success) {
      // Find fallen Queen, General, or Healer from captured pieces
      const enemy = state.turn === 'red' ? 'blue' : 'red';
      const capturedCandidates = state.captured[enemy].filter((p) => p.type === 'queen' || p.type === 'general' || p.type === 'healer');
      if (!capturedCandidates.length) {
        alert('Holy Grail activated, but no fallen Queen, General, or Healer to revive!');
        return;
      }
      const revivedPiece = capturedCandidates.pop()!;
      // Find an empty square in back rank
      const backRank = state.turn === 'red' ? 0 : 8;
      for (let f = 0; f < SIZE; f++) {
        if (!state.board[backRank][f]) {
          state.board[backRank][f] = revivedPiece;
          animateRevive(boardEl, fxEl, { file: f, rank: backRank });
          alert(`🏆 Holy Grail blessed the battlefield: Revived ${PIECE_INFO[revivedPiece.type].name} to ${FILES[f]}${backRank + 1}!`);
          render();
          return;
        }
      }
    }
  });

  const ringRichardBtn = root.querySelector('#btn-use-ring-richard');
  ringRichardBtn?.addEventListener('click', () => {
    if (isAITurn() || state.result) return;
    const success = metagame.useRingOfRichard();
    if (success) {
      // Find king
      const kingSq = findKing(state.board, state.turn);
      if (!kingSq) return;
      // Find adjacent empty square to king
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          const nf = kingSq.file + df;
          const nr = kingSq.rank + dr;
          if (nf >= 0 && nf < SIZE && nr >= 0 && nr < SIZE && !state.board[nr][nf]) {
            state.board[nr][nf] = { type: 'queen', color: state.turn, hasMoved: true };
            animateRevive(boardEl, fxEl, { file: nf, rank: nr });
            alert(`💍 Ring of Richard the Lion Hearted: King summoned Queen to ${FILES[nf]}${nr + 1}!`);
            render();
            return;
          }
        }
      }
      alert('No empty adjacent square next to King to summon Queen!');
    }
  });

  const swordJusticeBtn = root.querySelector('#btn-use-sword-justice');
  swordJusticeBtn?.addEventListener('click', () => {
    if (isAITurn() || state.result) return;
    const success = metagame.useSwordOfJustice();
    if (success) {
      swordOfJusticeActive = true;
      swordFirstTarget = null;
      alert('🗡️ Sword of Justice Activated! Click an enemy piece on the board to strike down your first target (up to 2 targets this turn)!');
    }
  });

  function render() {
    syncSpyTimer();
    renderBoard();
    renderSide();
    renderAction();
    renderPromotion();
    root.querySelectorAll<HTMLButtonElement>('.artifact-dock-btn').forEach((button) => {
      button.disabled = isAITurn() || !!state.result;
    });
    scheduleAI();
  }

  function scheduleAI() {
    if (aiWorker) return;
    if (aiTimer !== null) window.clearTimeout(aiTimer);
    aiTimer = null;
    if (disposed || !isAITurn()) return;
    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      if (disposed || !boardEl.isConnected || !isAITurn()) return;
      if (Date.now() < busyUntil) { scheduleAI(); return; }
      const worker = new Worker(new URL('../ai.worker.ts', import.meta.url), { type: 'module' });
      aiWorker = worker;
      worker.onmessage = (event: MessageEvent<AIAction | null>) => {
        worker.terminate();
        aiWorker = null;
        if (disposed || !boardEl.isConnected || !isAITurn()) return;
        const action = event.data;
        if (action?.kind === 'defeat') {
          setState({ ...state, pending: null, inCheck: action.checkmate,
            result: action.checkmate ? 'checkmate' : 'stalemate',
            winner: action.checkmate ? 'red' : null });
        }
        else if (action?.kind === 'move') commit(action.move);
        else if (action?.kind === 'revive') setState(revive(state, action.index, action.square));
        else if (action?.kind === 'skip') setState(endTurn(state));
      };
      worker.onerror = () => {
        worker.terminate();
        aiWorker = null;
        if (!disposed) {
          statusEl.textContent = 'The AI could not finish its move. Restart the match to try again.';
        }
      };
      worker.postMessage({ state, difficulty: options.difficulty });
    }, 450);
  }

  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  updateMiniMap();
  render();
  return () => {
    disposed = true;
    hideGameOver(gameoverEl);
    aiWorker?.terminate();
    stopSpyTimer();
    if (aiTimer !== null) window.clearTimeout(aiTimer);
    if (gameOverTimer !== null) window.clearTimeout(gameOverTimer);
  };
}
