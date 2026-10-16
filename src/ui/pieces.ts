import { Color, PIECE_INFO, PieceType } from '../types';

export function pieceImageUrl(color: Color, type: PieceType): string {
  return `${import.meta.env.BASE_URL}pieces/${color}-${type}.webp`;
}

/** A text token, used only if a portrait fails to load. */
function fillToken(el: HTMLElement, type: PieceType) {
  const info = PIECE_INFO[type];
  const symbol = document.createElement('span');
  symbol.className = 'piece-symbol';
  symbol.textContent = info.symbol;
  const label = document.createElement('span');
  label.className = 'piece-label';
  label.textContent = info.name;
  el.classList.remove('piece-card');
  el.replaceChildren(symbol, label);
}

/** Builds a piece card showing the icon from public/pieces/{color}-{type}.webp (name on hover). */
export function createPieceElement(color: Color, type: PieceType): HTMLElement {
  const info = PIECE_INFO[type];
  const el = document.createElement('div');
  el.className = `piece piece-${color} piece-card`;
  el.title = `${info.name} (${info.vietnamese}) – ${info.virtue}`;

  const img = document.createElement('img');
  img.src = pieceImageUrl(color, type);
  img.alt = info.name;
  img.draggable = false;
  img.addEventListener('error', () => fillToken(el, type), { once: true });

  el.append(img);
  return el;
}
