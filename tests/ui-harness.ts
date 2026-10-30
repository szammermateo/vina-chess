// Development-only fixture. Not included in the production entry point.
import '../src/style.css';
import { mountLeaderboards } from '../src/ui/leaderboards';
import { showGameOver, hideGameOver } from '../src/ui/gameover';
import { newGame } from '../src/setup';
import { LeaderboardQuery } from '../src/leaderboards';

const root = document.querySelector<HTMLElement>('#qa')!;
root.innerHTML = `<div style="padding:16px;display:flex;gap:10px;flex-wrap:wrap"><button id="sample">Sample rankings</button><button id="error">Error & retry</button><button id="red">Red victory</button><button id="blue">Blue victory</button><button id="draw">Draw</button></div><div id="preview"></div><p id="qa-result" role="status"></p>`;
const preview = root.querySelector<HTMLElement>('#preview')!;
let dispose: (() => void) | undefined;
function rankings(fail: boolean) {
  dispose?.();
  let first = true;
  dispose = mountLeaderboards(preview, async ({ kind, page, sort, signal }: LeaderboardQuery) => {
    await new Promise((resolve) => setTimeout(resolve, kind === 'personal' ? 200 : 20));
    if (signal.aborted) throw new Error('Aborted');
    if (fail && first) { first = false; throw new Error('Test error'); }
    return { total: 21, entries: Array.from({ length: page === 1 ? 20 : 1 }, (_, i) => ({
      id: `${kind}-${i}`, rank: (page - 1) * 20 + i + 1,
      name: `${kind === 'personal' ? 'Test player' : 'Test clan'} ${i + 1}${i === 0 ? ' <b>text only</b>' : ''}`,
      elo: 1800 - i * 10, wins: sort === 'wins' ? 100 - i : 50 + i, losses: 10, draws: 2,
    })) };
  });
}
root.querySelector('#sample')!.addEventListener('click', () => rankings(false));
root.querySelector('#error')!.addEventListener('click', () => rankings(true));
for (const color of ['red', 'blue', 'draw'] as const) {
  root.querySelector(`#${color}`)!.addEventListener('click', () => {
    dispose?.();
    preview.innerHTML = '<div style="position:relative;width:min(650px,95vw);height:min(650px,80vh);container-type:inline-size;margin:auto;background:repeating-conic-gradient(#755b3f 0% 25%,#302418 0% 50%) 0/100px 100px"><div id="celebration"></div></div>';
    const overlay = preview.querySelector<HTMLElement>('#celebration')!;
    dispose = () => hideGameOver(overlay);
    const state = newGame();
    state.winner = color === 'draw' ? null : color;
    state.result = color === 'draw' ? 'stalemate' : 'king-captured';
    showGameOver(overlay, state, { onNewGame: () => { hideGameOver(overlay); root.querySelector('#qa-result')!.textContent = 'Play again works'; }, onClose: () => { hideGameOver(overlay); root.querySelector('#qa-result')!.textContent = 'View board works'; } });
    const layer = overlay.querySelector<HTMLElement>('.go-confetti');
    const bit = overlay.querySelector<HTMLElement>('.go-confetti-bit');
    const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const correct = color === 'draw' || !motion ? !layer : !!layer && !!bit && getComputedStyle(layer).position === 'absolute' && getComputedStyle(bit).position === 'absolute' && layer.clientWidth > 0 && layer.clientHeight > 0;
    root.querySelector('#qa-result')!.textContent = correct ? 'PASS: celebration positioning and motion preference' : 'FAIL: celebration layout';
  });
}
