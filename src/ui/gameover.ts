import { GameState } from '../types';
import { prefersReducedMotion } from './animate';

const CONFETTI = {
  red: ['#e0574a', '#ff8a65', '#ffd54f', '#ffffff', '#c0392b'],
  blue: ['#4a82e0', '#64b5f6', '#ffd54f', '#ffffff', '#2b5fc0'],
} as const;

function titleFor(state: GameState): { title: string; sub: string } {
  const who = state.winner ? state.winner[0].toUpperCase() + state.winner.slice(1) : '';
  if (state.result === 'checkmate') return { title: `${who} wins!`, sub: 'Checkmate' };
  if (state.result === 'king-captured') return { title: `${who} wins!`, sub: 'The King has been captured' };
  return { title: 'Draw', sub: 'Stalemate – no legal moves' };
}

function confetti(layer: HTMLElement, colors: readonly string[]) {
  const w = layer.clientWidth;
  const h = layer.clientHeight;
  const count = 90;
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('div');
    bit.className = 'go-confetti-bit';
    const size = 6 + Math.random() * 8;
    Object.assign(bit.style, {
      width: `${size}px`,
      height: `${size * (Math.random() < 0.5 ? 1 : 0.45)}px`,
      left: `${Math.random() * w}px`,
      background: colors[i % colors.length],
    });
    layer.append(bit);
    const drift = (Math.random() - 0.5) * 160;
    const spin = (Math.random() - 0.5) * 1440;
    bit
      .animate(
        [
          { transform: 'translate(0, -30px) rotate(0deg)', opacity: 1 },
          { transform: `translate(${drift}px, ${h * 0.55}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.6 },
          { transform: `translate(${drift * 1.4}px, ${h + 30}px) rotate(${spin}deg)`, opacity: 0.8 },
        ],
        { duration: 2200 + Math.random() * 1800, delay: Math.random() * 900, easing: 'ease-in', fill: 'both' },
      )
      .finished.then(() => bit.remove())
      .catch(() => bit.remove());
  }
}

/** Fills the overlay with the end-of-game banner (and confetti for a win). */
export function showGameOver(
  container: HTMLElement,
  state: GameState,
  actions: { onNewGame: () => void; onClose: () => void },
) {
  hideGameOver(container);
  const { title, sub } = titleFor(state);
  const side = state.winner ?? 'draw';
  container.replaceChildren();
  container.className = `gameover show ${side}`;

  const banner = document.createElement('div');
  banner.className = `go-banner ${side}`;
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-label', title);
  const icon = document.createElement('div');
  icon.className = 'go-icon';
  icon.textContent = state.winner ? '♛' : '🤝';
  const h = document.createElement('h2');
  h.textContent = title;
  const p = document.createElement('p');
  p.textContent = sub;
  const again = document.createElement('button');
  again.className = 'btn btn-gold';
  again.textContent = 'Play again';
  again.addEventListener('click', actions.onNewGame);
  const view = document.createElement('button');
  view.className = 'btn btn-secondary';
  view.textContent = 'View board';
  view.addEventListener('click', actions.onClose);
  banner.append(icon, h, p, again, view);
  container.append(banner);
  again.focus({ preventScroll: true });

  if (state.winner && !prefersReducedMotion()) {
    const layer = document.createElement('div');
    layer.className = 'go-confetti';
    layer.setAttribute('aria-hidden', 'true');
    container.prepend(layer);
    confetti(layer, CONFETTI[state.winner]);
  }
}

export function hideGameOver(container: HTMLElement) {
  container.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
  container.replaceChildren();
  container.className = 'gameover';
}
