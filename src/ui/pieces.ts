import { Color, PIECE_INFO, PieceType } from '../types';

export function pieceImageUrl(color: Color, type: PieceType): string {
  return `${import.meta.env.BASE_URL}pieces/${color}-${type}.png`;
}

/** Shorter names for the card's name plate, where the full name would not fit. */
const PLATE_NAME: Partial<Record<PieceType, string>> = {
  elephant: 'Elephant',
};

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

/** Builds a piece card: the portrait from public/pieces/{color}-{type}.png with a name plate. */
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

  const plate = document.createElement('span');
  plate.className = 'piece-nameplate';
  plate.textContent = PLATE_NAME[type] ?? info.name;

  el.append(img, plate);
  return el;
}
