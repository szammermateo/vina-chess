import { Color, PIECE_INFO, PieceType } from '../types';

/** Cache of PNG availability: undefined = not checked, true/false = result. */
const pngAvailable = new Map<string, boolean>();

function pngUrl(color: Color, type: PieceType): string {
  return `${import.meta.env.BASE_URL}pieces/${color}-${type}.png`;
}

/** Builds a piece token: a placeholder, replaced by public/pieces/{color}-{type}.png if that file exists. */
export function createPieceElement(color: Color, type: PieceType): HTMLElement {
  const info = PIECE_INFO[type];
  const el = document.createElement('div');
  el.className = `piece piece-${color}`;
  el.title = `${info.name} (${info.vietnamese}) – ${info.virtue}`;

  const placeholder = document.createElement('span');
  placeholder.className = 'piece-symbol';
  placeholder.textContent = info.symbol;
  const label = document.createElement('span');
  label.className = 'piece-label';
  label.textContent = info.name;
  el.append(placeholder, label);

  const key = `${color}-${type}`;
  const useImage = () => {
    const img = document.createElement('img');
    img.src = pngUrl(color, type);
    img.alt = info.name;
    img.draggable = false;
    el.replaceChildren(img);
    el.classList.add('piece-image');
  };
  const known = pngAvailable.get(key);
  if (known) useImage();
  else if (known === undefined) {
    const probe = new Image();
    probe.onload = () => {
      pngAvailable.set(key, true);
      if (el.isConnected) useImage();
    };
    probe.onerror = () => pngAvailable.set(key, false);
    probe.src = pngUrl(color, type);
  }
  return el;
}
