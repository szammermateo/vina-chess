import { LeaderboardKind, LeaderboardSort, LeaderboardSource, leaderboardSource } from '../leaderboards';

export function mountLeaderboards(root: HTMLElement, source: LeaderboardSource = leaderboardSource): () => void {
  let kind: LeaderboardKind = 'personal';
  let sort: LeaderboardSort = 'wins';
  let page = 1;
  const pageSize = 20;
  let request: AbortController | null = null;
  let disposed = false;
  root.innerHTML = `
    <section class="rankings-page" aria-labelledby="rankings-title">
      <header class="rankings-header"><span class="setup-eyebrow">HALL OF CHAMPIONS</span>
        <h1 id="rankings-title">Leaderboards</h1><p>Follow the players and clans rising through the ranks.</p>
      </header>
      <div class="rankings-controls">
        <div class="rankings-tabs" role="tablist" aria-label="Leaderboard type">
          <button type="button" id="personal-ranking-tab" role="tab" aria-controls="rankings-panel" data-kind="personal">Personal Elo</button>
          <button type="button" id="clan-ranking-tab" role="tab" aria-controls="rankings-panel" data-kind="clan">Clan Elo</button>
        </div>
        <label class="mode" for="ranking-sort"><span class="mode-label">Rank by</span>
          <select id="ranking-sort"><option value="wins">Most wins</option><option value="elo">Highest Elo</option></select>
        </label>
      </div>
      <div id="rankings-panel" role="tabpanel">
        <p class="ranking-status" role="status" aria-live="polite"></p>
        <div class="ranking-table-scroll"><table class="ranking-table">
          <caption class="ranking-caption">Personal Elo rankings · most wins</caption>
          <thead><tr><th scope="col">Rank</th><th scope="col" class="ranking-name-heading">Player</th><th scope="col" data-sort="elo">Elo</th><th scope="col" data-sort="wins">Wins</th><th scope="col">Losses</th><th scope="col">Draws</th></tr></thead>
          <tbody></tbody>
        </table></div>
        <div class="ranking-pagination"><button type="button" class="btn btn-secondary" id="ranking-prev">Previous</button><span id="ranking-page"></span><button type="button" class="btn btn-secondary" id="ranking-next">Next</button></div>
      </div>
    </section>`;
  const status = root.querySelector<HTMLElement>('.ranking-status')!;
  const panel = root.querySelector<HTMLElement>('#rankings-panel')!;
  const body = root.querySelector('tbody')!;
  const previous = root.querySelector<HTMLButtonElement>('#ranking-prev')!;
  const next = root.querySelector<HTMLButtonElement>('#ranking-next')!;
  const pageLabel = root.querySelector<HTMLElement>('#ranking-page')!;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];

  async function load() {
    request?.abort();
    const current = new AbortController();
    request = current;
    for (const tab of tabs) {
      const active = tab.dataset.kind === kind;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    panel.setAttribute('aria-labelledby', `${kind}-ranking-tab`);
    panel.setAttribute('aria-busy', 'true');
    root.querySelector('.ranking-name-heading')!.textContent = kind === 'personal' ? 'Player' : 'Clan';
    root.querySelector('caption')!.textContent = `${kind === 'personal' ? 'Personal' : 'Clan'} Elo rankings · ${sort === 'wins' ? 'most wins' : 'highest Elo'}`;
    root.querySelectorAll<HTMLElement>('th[data-sort]').forEach((th) => th.setAttribute('aria-sort', th.dataset.sort === sort ? 'descending' : 'none'));
    body.replaceChildren();
    status.textContent = 'Loading rankings…';
    previous.disabled = next.disabled = true;
    pageLabel.textContent = '';
    try {
      const result = await source({ kind, sort, page, pageSize, signal: current.signal });
      if (disposed || current.signal.aborted) return;
      const pages = Math.max(1, Math.ceil(result.total / pageSize));
      if (page > pages) { page = pages; void load(); return; }
      for (const entry of result.entries) {
        const row = document.createElement('tr');
        for (const value of [`#${entry.rank}`, entry.name, entry.elo.toLocaleString(), entry.wins.toLocaleString(), entry.losses.toLocaleString(), entry.draws.toLocaleString()]) {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        }
        if (entry.rank <= 3) row.classList.add('ranking-podium');
        body.append(row);
      }
      status.textContent = result.entries.length ? `${result.total.toLocaleString()} ${kind === 'personal' ? 'players' : 'clans'} ranked` : `No ${kind === 'personal' ? 'player' : 'clan'} rankings yet. Check back when the rankings are available.`;
      pageLabel.textContent = `Page ${page} of ${pages}`;
      previous.disabled = page <= 1;
      next.disabled = page >= pages;
    } catch {
      if (disposed || current.signal.aborted) return;
      status.textContent = 'Rankings could not be loaded. ';
      const retry = document.createElement('button');
      retry.className = 'btn btn-secondary';
      retry.textContent = 'Try again';
      retry.addEventListener('click', () => void load());
      status.append(retry);
    } finally {
      if (!disposed && !current.signal.aborted) panel.setAttribute('aria-busy', 'false');
    }
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => { kind = tab.dataset.kind as LeaderboardKind; page = 1; void load(); });
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const target = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs[1] : tabs[1 - index];
      target.focus(); target.click();
    });
  });
  root.querySelector<HTMLSelectElement>('#ranking-sort')!.addEventListener('change', (event) => {
    sort = (event.target as HTMLSelectElement).value as LeaderboardSort; page = 1; void load();
  });
  previous.addEventListener('click', () => { page--; void load(); });
  next.addEventListener('click', () => { page++; void load(); });
  void load();
  return () => { disposed = true; request?.abort(); };
}
