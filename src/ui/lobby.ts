import { metagame } from '../metagame/store';
import { GameMode } from '../types';

export interface LobbyRoom {
  id: string;
  name: string;
  ranked: boolean;
  mode: GameMode;
  players: number;
}
export interface LobbyService {
  list(signal: AbortSignal): Promise<LobbyRoom[]>;
  create(options: { name: string; ranked: boolean; mode: GameMode; queenBeforeKing: boolean }): Promise<void>;
  join(roomId: string): Promise<void>;
}

/** Supply an authenticated service to enable online room creation and joining. */
export function showLobby(root: HTMLElement, back: () => void, service?: LobbyService) {
  const controller = new AbortController();
  let disposed = false;
  root.innerHTML = `
    <section class="rankings-page lobby-page" aria-labelledby="lobby-title">
      <button class="btn btn-secondary" id="lobby-back">← Match setup</button>
      <header class="rankings-header"><h1 id="lobby-title">Game Lobby</h1><p>Find an opponent or arrange a match.</p></header>
      <form id="room-form" class="lobby-create">
        <label class="mode">Room name<input id="room-name" maxlength="40" required placeholder="Your match room"></label>
        <label class="mode">Match type<select id="room-ranked"><option value="casual">Non-ranked</option><option value="ranked">Ranked</option></select></label>
        <label class="mode">Game mode<select id="room-mode"><option value="capture">Capture the King</option><option value="checkmate">Checkmate</option></select></label>
        <div class="lobby-item-option">
          <label class="setup-item"><input type="checkbox" id="queen-before-king" aria-describedby="item-availability"> Use Queen Before King <small>Non-ranked only · requires Rolex · 1 use per match</small></label>
          <p id="item-availability" class="difficulty-description" role="status"></p>
        </div>
        <button class="btn btn-gold" type="submit" ${service ? '' : 'disabled'}>Create room</button>
      </form>
      <p class="ranking-status" id="lobby-status" role="status">${service ? 'Loading rooms…' : 'Online multiplayer is awaiting a server connection. Room creation and joining will be available once connected.'}</p>
      <button id="refresh-rooms" class="btn btn-secondary" ${service ? '' : 'disabled'}>Refresh rooms</button>
      <div id="lobby-rooms" class="lobby-rooms"></div>
    </section>`;
  const status = root.querySelector<HTMLElement>('#lobby-status')!;
  const rooms = root.querySelector<HTMLElement>('#lobby-rooms')!;
  const rankedEl = root.querySelector<HTMLSelectElement>('#room-ranked')!;
  const item = root.querySelector<HTMLInputElement>('#queen-before-king')!;
  const updateItem = () => {
    const ranked = rankedEl.value === 'ranked';
    item.disabled = !metagame.canUseQueenBeforeKing(ranked);
    if (item.disabled) item.checked = false;
    root.querySelector('#item-availability')!.textContent = ranked
      ? 'Queen Before King is prohibited in ranked matches.'
      : item.disabled
        ? 'Purchase Queen Before King and a Rolex with remaining uses in the Royal Treasury to enable this item.'
        : 'Queen Before King is available. One use will be consumed when the match starts.';
  };
  rankedEl.addEventListener('change', updateItem);
  updateItem();
  let loading = false;
  let requestPending = false;
  async function load() {
    if (!service || loading || disposed) return;
    loading = true;
    try {
      const result = await service.list(controller.signal);
      if (disposed) return;
      rooms.replaceChildren();
      status.textContent = result.length ? `${result.length} rooms available` : 'No rooms available. Create one and invite another player.';
      for (const room of result) {
        const card = document.createElement('article');
        card.className = 'lobby-room';
        const title = document.createElement('h2');
        title.textContent = room.name;
        const detail = document.createElement('p');
        detail.textContent = `${room.ranked ? 'Ranked' : 'Non-ranked'} · ${room.mode === 'capture' ? 'Capture the King' : 'Checkmate'} · ${room.players}/2 players`;
        const join = document.createElement('button');
        join.className = 'btn btn-gold';
        join.textContent = 'Join room';
        join.disabled = room.players >= 2;
        join.addEventListener('click', async () => {
          if (requestPending || disposed) return;
          requestPending = true;
          join.disabled = true;
          try { await service!.join(room.id); if (!disposed) status.textContent = 'Joined room. Waiting for the match to start…'; }
          catch {
            requestPending = false;
            if (!disposed) { status.textContent = 'Could not join this room. Refresh and try again.'; join.disabled = false; }
          }
        });
        card.append(title, detail, join);
        rooms.append(card);
      }
    } catch { if (!disposed) status.textContent = 'Could not load rooms. Please refresh to retry.'; }
    finally { loading = false; }
  }
  root.querySelector('#lobby-back')!.addEventListener('click', () => { controller.abort(); disposed = true; back(); });
  root.querySelector('#refresh-rooms')!.addEventListener('click', () => void load());
  root.querySelector('form')!.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!service || disposed || requestPending) return;
    const name = root.querySelector<HTMLInputElement>('#room-name')!.value.trim();
    if (!name) {
      status.textContent = 'Enter a room name.';
      root.querySelector<HTMLInputElement>('#room-name')!.focus();
      return;
    }
    requestPending = true;
    const submit = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    submit.disabled = true;
    try {
      await service.create({
        name,
        ranked: root.querySelector<HTMLSelectElement>('#room-ranked')!.value === 'ranked',
        mode: root.querySelector<HTMLSelectElement>('#room-mode')!.value as GameMode,
        queenBeforeKing: item.checked && metagame.canUseQueenBeforeKing(rankedEl.value === 'ranked'),
      });
      if (!disposed) await load();
    } catch { if (!disposed) status.textContent = 'Could not create room. Please try again.'; }
    finally { requestPending = false; if (!disposed) submit.disabled = false; }
  });
  void load();
  return () => { disposed = true; controller.abort(); };
}
