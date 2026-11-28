import './guild-lobby.css';
import { FRESH_MAP_REGIONS } from '../server/db';
import { legalMoves, needsPromotion, promotionOptions, revivePlacements } from '../game';
import { GameState, Square, squareName } from '../types';
import { createPieceElement } from '../ui/pieces';

interface Seat {
  id: string;
  guild: string;
  paid: number;
  registered: number;
  wins: number;
  losses: number;
  disputed: number;
  outFlag: number;
  qualified: number;
  status: string;
}
interface League {
  id: number;
  phase: string;
  opens: number;
  start: number;
  end: number;
  winner: string | null;
  lossLimit: number;
}
interface Battle {
  id: number;
  kind: string;
  mode: string;
  map: number | null;
  owner: string | null;
  red: string;
  blue: string;
  deadline: number;
  due: number;
  status: string;
  revision: number;
}
interface Snapshot {
  leagues: League[];
  l: League;
  maps: { n: number; owner: string | null; defender: string | null }[];
  players: Seat[];
  a: { id: string; rank: number; guild: string; seen: number } | null;
  roster: { id: string }[];
  balance: number;
  inventory: { item: string; uses: number }[];
  withdrawals: { cents: number; status: string }[];
  notices: { message: string }[];
  used: { kind: string }[];
  battles: Battle[];
  match: (Battle & { game: GameState }) | null;
}
function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}
function button(label: string, click: () => void) {
  const node = element('button', label);
  node.className = 'btn btn-secondary';
  node.type = 'button';
  node.onclick = click;
  return node;
}
export function mountGuildLobby(root: HTMLElement) {
  const page = element('section');
  page.className = 'rankings-page guild-league';
  const status = element('p');
  status.setAttribute('role', 'status');
  const body = element('div');
  page.append(
    element('h1', 'Guild tournaments'),
    element(
      'strong',
      'You can challenge and eliminate opposing players even if you do not currently control a map.',
    ),
    status,
    body,
  );
  root.replaceChildren(page);
  let t = 0,
    alive = true,
    busy = false,
    available = false,
    state: Snapshot,
    sequence = 0,
    selected: Square | null = null;
  const mode = element('select');
  mode.setAttribute('aria-label', 'Challenge timing');
  for (const value of ['scheduled', 'live']) mode.add(new Option(value, value));
  const at = element('input');
  at.type = 'datetime-local';
  at.setAttribute('aria-label', 'Schedule for');
  const target = element('select');
  target.setAttribute('aria-label', 'Opponent or defender');
  const roster = element('select');
  roster.multiple = true;
  roster.setAttribute('aria-label', 'Registration roster');
  const access = element('input');
  access.type = 'password';
  access.placeholder = 'Tournament account key';
  access.autocomplete = 'off';
  function options(el: HTMLSelectElement, values: string[]) {
    if (JSON.stringify([...el.options].map((o) => o.value)) === JSON.stringify(values)) return;
    const chosen = new Set([...el.selectedOptions].map((o) => o.value));
    el.replaceChildren(...values.map((v) => new Option(v, v, false, chosen.has(v))));
  }
  const endpoint = '/api/tournament';
  async function send(payload: Record<string, unknown>) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || 'Request failed.');
    return result;
  }
  async function refresh() {
    const current = ++sequence;
    const res = await fetch(endpoint + '?t=' + t, { cache: 'no-store' });
    if (!res.ok) throw Error('Tournament service unavailable.');
    const data: Snapshot = await res.json();
    if (!alive || sequence !== current) return;
    state = data;
    t = data.l.id;
    draw();
  }
  async function act(op: string, extra: Record<string, unknown> = {}) {
    if (busy) return;
    busy = true;
    try {
      const result = await send({ t, op, ...extra, request: crypto.randomUUID() });
      if (result.t) t = result.t;
      if (op === 'logout') available = false;
      if (op === 'login') access.value = '';
      status.textContent = '';
      selected = null;
      await refresh();
    } catch (e) {
      if (alive) status.textContent = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  function section(title: string) {
    const node = element('section');
    node.className = 'card';
    node.append(element('h2', title));
    body.append(node);
    return node;
  }
  function draw() {
    const { a, l, players, maps, battles, match } = state;
    const active = document.activeElement as HTMLElement | null;
    if (active === access && access.value) return;
    body.replaceChildren();
    const leagues = element('select');
    leagues.setAttribute('aria-label', 'Tournament lobby');
    for (const x of state.leagues)
      leagues.add(
        new Option(
          '#' + x.id + ' · ' + x.phase + ' · ' + new Date(x.start).toLocaleDateString(),
          String(x.id),
          false,
          x.id === t,
        ),
      );
    leagues.onchange = () => {
      t = Number(leagues.value);
      selected = null;
      void refresh().catch(report);
    };
    const now = Date.now(),
      until = now < l.opens ? l.opens : l.phase === 'registration' ? l.start : l.end;
    const registered = players.filter((p) => p.registered).length;
    const summary = section('Tournament lobby');
    summary.append(
      leagues,
      element(
        'p',
        registered +
          ' / 2,000 spots · 200 required · ' +
          (registered === 2000 ? 'Full' : l.phase) +
          ' · ' +
          Math.max(0, Math.ceil((until - now) / 3600000)) +
          ' hours remaining',
      ),
    );
    if (l.winner) summary.append(element('strong', 'Winning guild · ' + l.winner));
    const me = players.find((p) => p.id === a?.id);
    if (!a)
      summary.append(
        access,
        button('Sign in', () => void act('login', { token: access.value })),
      );
    else {
      summary.append(
        element('p', a.id + ' · ' + a.guild + ' · ' + (me?.status ?? 'spectating')),
        button('Sign out', () => void act('logout')),
        button(available ? 'Go offline' : 'Go online', () => {
          available = !available;
          void act('presence', { online: available });
        }),
      );
      const reg = section('Guild registration');
      reg.append(
        element('p', 'Leader $30 · Members $25 each · Minimum three spots ($80) · Maximum 70 per guild'),
      );
      if (a.rank === 12 && l.phase === 'registration') {
        options(
          roster,
          state.roster.filter((p) => !players.some((x) => x.id === p.id && x.registered)).map((p) => p.id),
        );
        const quote = element('span');
        const price = () => {
          const ids = [...roster.selectedOptions].map((o) => o.value);
          quote.textContent = 'Entry fee $' + (ids.length * 25 + (ids.includes(a.id) ? 5 : 0));
        };
        roster.onchange = price;
        price();
        reg.append(
          roster,
          quote,
          button(
            'Register selected members',
            () => void act('register', { ids: [...roster.selectedOptions].map((o) => o.value) }),
          ),
        );
      }
      const vacancy = registered < 1000 && players.filter(p => p.guild === a.guild && p.registered).length < 70;
      if ((!me || (!me.registered && !me.outFlag && vacancy)) && ['registration','active'].includes(l.phase)) {
        reg.append(button(vacancy ? 'Claim open tournament spot' : 'Join as guild outsider', () => void act('outsider')));
      }
    }
    const canFight = a && me && !me.outFlag && l.phase === 'active';
    if (canFight) {
      const controls = section('Issue a challenge');
      options(
        target,
        players.filter((p) => !p.outFlag).map((p) => p.id),
      );
      controls.append(
        target,
        mode,
        button(
          'Challenge player',
          () => void act('challenge', { target: target.value, kind: 'elimination', mode: mode.value }),
        ),
      );
      if (!me.registered && !me.qualified)
        controls.append(
          button(
            'Draw qualification opponent',
            () => void act('challenge', { kind: 'qualification', mode: mode.value }),
          ),
        );
      controls.append(
        element(
          'p',
          me.registered
            ? 10 - state.used.length + ' daily challenges remaining'
            : 7 - state.used.filter((x) => x.kind === 'territory').length + ' daily map challenges remaining',
        ),
      );
    }
    if (match && a) {
      const board = section('Battle #' + match.id + ' · You play ' + (match.red === a.id ? 'red' : 'blue'));
      const game = match.game,
        myTurn = (game.turn === 'red' ? match.red : match.blue) === a.id;
      board.append(
        element('p', 'Red · ' + match.red + ' | Blue · ' + match.blue + ' | ' + game.turn + ' to move'),
      );
      const grid = element('div');
      grid.className = 'guild-battle-board';
      board.append(grid);
      const moves = selected && myTurn ? legalMoves(game, selected) : [];
      const play = (op: string, extra: Record<string, unknown>) =>
        void act(op, { battle: match.id, revision: match.revision, ...extra });
      for (let rank = 8; rank >= 0; rank--)
        for (let file = 0; file < 9; file++) {
          const sq = { rank, file },
            piece = game.board[rank][file],
            tile = element('button');
          tile.title = squareName(sq) + (piece ? ' ' + piece.color + ' ' + piece.type : '');
          tile.setAttribute('aria-label', tile.title);
          if (piece) tile.append(createPieceElement(piece.color, piece.type));
          const choices = moves.filter((m) => m.to.rank === rank && m.to.file === file);
          tile.className = choices.length ? 'legal' : '';
          tile.onclick = () => {
            if (!myTurn) return;
            if (choices.length) {
              const select =
                choices.length === 1
                  ? 0
                  : Number(
                      prompt(
                        'Choose capture path (starting at 1)\n' +
                          choices
                            .map((m, i) => i + 1 + '. ' + (m.capture ? squareName(m.capture) : tile.title))
                            .join('\n'),
                      ),
                    ) - 1;
              const move = choices[select];
              if (!move) return;
              if (needsPromotion(game, move)) {
                const choice = promptOnce(game);
                const promotion = promotionOptions(game, game.turn).find((p) => p === choice);
                if (!promotion) return;
                move.promotion = promotion;
              }
              play('move', { move });
            } else {
              selected = piece?.color === game.turn ? sq : null;
              draw();
            }
          };
          grid.append(tile);
        }
      if (myTurn && game.pending) {
        board.append(button('Skip follow-up', () => play('skip', {})));
        if (game.pending.kind === 'revive')
          game.pending.candidates.forEach((c, index) => {
            for (const sq of revivePlacements(game, index))
              board.append(
                button('Revive ' + c.piece.type + ' at ' + squareName(sq), () =>
                  play('revive', { index, square: sq }),
                ),
              );
          });
      }
    }
    const people = section('Participants');
    for (const p of players)
      people.append(
        element(
          'div',
          p.id +
            ' · ' +
            p.guild +
            ' · ' +
            p.status +
            ' · ' +
            (p.paid ? 'Paid spot' : p.registered ? 'Awarded spot' : p.qualified ? 'Qualified, awaiting spot' : 'Outsider') +
            ' · ' +
            (p.outFlag ? 'Eliminated' : p.losses + ' eligible losses') +
            (p.disputed ? ' · ' + p.disputed + ' under review' : ''),
        ),
      );
    if (!players.length) people.append(element('p', 'No participants yet.'));
    const standings = section('Territory leaderboard');
    const guilds = new Set(players.map((p) => p.guild));
    for (const [guild, n] of [...guilds]
      .map((g) => [g, maps.filter((m) => m.owner === g).length] as const)
      .sort((a, b) => b[1] - a[1]))
      standings.append(element('div', guild + ' · ' + n + ' maps'));
    const territory = section('Territories');
    for (const m of maps) {
      const row = element(
        'p',
        'Map ' + m.n + ' · ' + (FRESH_MAP_REGIONS.find(r=>r.number===m.n)?.name ?? '') + ' · ' + (m.owner ?? 'Neutral') + ' · Defender ' + (m.defender ?? 'unassigned') + ' ',
      );
      if (canFight && m.owner !== a.guild)
        row.append(
          button(
            'Challenge map',
            () =>
              void act('challenge', { map: m.n, target: target.value, mode: mode.value, kind: 'territory' }),
          ),
        );
      if (a?.rank === 12 && m.owner === a.guild)
        row.append(
          button('Assign selected player', () => void act('assign', { map: m.n, target: target.value })),
        );
      territory.append(row);
    }
    const challenges = section('Pending challenges and scheduled battles');
    challenges.append(at);
    for (const c of battles) {
      const row = element(
        'p',
        c.red +
          ' vs ' +
          c.blue +
          ' · ' +
          c.kind +
          ' / ' +
          c.mode +
          ' · ' +
          c.status +
          ' · ' +
          new Date(c.due || c.deadline).toLocaleString() +
          ' ',
      );
      if (canFight && c.status === 'pending' && (c.blue === a.id || c.owner === a.guild))
        row.append(
          button('Accept', () => void act('accept', { battle: c.id, due: new Date(at.value).getTime() })),
        );
      if (canFight && c.status === 'scheduled' && [c.red, c.blue].includes(a.id))
        row.append(button('Start battle', () => void act('start', { battle: c.id })));
      challenges.append(row);
    }
    if (a) {
      const wallet = section('Tournament balance · $' + (state.balance / 100).toFixed(2));
      for (const item of state.inventory)
        wallet.append(element('p', item.item + ' · ' + item.uses + ' uses'));
      for (const req of state.withdrawals)
        wallet.append(element('p', 'Withdrawal $' + (req.cents / 100).toFixed(2) + ' · ' + req.status));
      const amount = () => Math.round(Number(prompt('Amount in USD')) * 100);
      wallet.append(
        button('Request withdrawal', () => void act('withdraw', { cents: amount() })),
        button('Buy item', () => {
          const item = prompt(
            'Item: rolex ($20), holy_grail ($45), ring_of_richard ($50), sword_of_justice ($60)',
          );
          if (item) void act('purchase', { item });
        }),
      );
      if (a.rank === 12)
        wallet.append(
          button('Reward guild member', () => {
            const recipient = prompt('Guild member ID');
            if (recipient) void act('gift', { target: recipient, cents: amount() });
          }),
        );
      const notices = section('Notifications');
      for (const n of state.notices) notices.append(element('p', n.message));
    }
    if (active && body.contains(active)) active.focus({ preventScroll: true });
  }
  function report(e: unknown) {
    if (alive) status.textContent = (e as Error).message;
  }
  void refresh().catch(report);
  const timer = setInterval(async () => {
    if (busy) return;
    try {
      if (available && state?.a)
        await send({ op: 'presence', online: true, t, request: crypto.randomUUID() });
      if (!body.contains(document.activeElement) || document.activeElement?.tagName !== 'INPUT')
        await refresh();
    } catch (e) {
      report(e);
    }
  }, 5000);
  return () => {
    alive = false;
    clearInterval(timer);
  };
}
function promptOnce(game: GameState) {
  return prompt('Promote to ' + promotionOptions(game, game.turn).join(', '));
}
