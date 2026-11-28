import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { newGame } from '../src/setup.ts';
import { applyMove, revive, endTurn, SPY_FOLLOW_UP_SECONDS } from '../src/game.ts';

export const DAY = 86400000;
const ANCHOR = Date.UTC(2026, 0, 5);
export const digest = (token) => createHash('sha256').update(token).digest('hex');
function requireRule(ok, message) {
  if (!ok) throw new Error(message);
}

export function openLeague(path, { lossLimit = 7 } = {}) {
  requireRule([7, 10].includes(lossLimit), 'Loss limit must be seven or ten.');
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,guild TEXT NOT NULL,rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 12),
      email TEXT NOT NULL,token TEXT UNIQUE NOT NULL,seen INTEGER DEFAULT 0);
    CREATE UNIQUE INDEX IF NOT EXISTS one_leader ON accounts(guild) WHERE rank=12;
    CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts, cents INTEGER NOT NULL, reason TEXT NOT NULL, ref TEXT NOT NULL, UNIQUE(account,reason,ref));
    CREATE TABLE IF NOT EXISTS leagues(id INTEGER PRIMARY KEY,opens INTEGER NOT NULL,start INTEGER NOT NULL,end INTEGER NOT NULL,
      phase TEXT DEFAULT 'registration', lossLimit INTEGER NOT NULL,winner TEXT);
    CREATE TABLE IF NOT EXISTS players(t INTEGER REFERENCES leagues,id TEXT REFERENCES accounts,paid INTEGER NOT NULL,wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,disputed INTEGER DEFAULT 0,outFlag INTEGER DEFAULT 0,streak INTEGER DEFAULT 0,qualified INTEGER DEFAULT 0,PRIMARY KEY(t,id));
    CREATE TABLE IF NOT EXISTS maps(t INTEGER REFERENCES leagues,n INTEGER,owner TEXT,defender TEXT,since INTEGER,PRIMARY KEY(t,n));
    CREATE TABLE IF NOT EXISTS battles(id INTEGER PRIMARY KEY,t INTEGER REFERENCES leagues,kind TEXT,mode TEXT,red TEXT REFERENCES accounts,blue TEXT REFERENCES accounts,
      map INTEGER,owner TEXT,version INTEGER,made INTEGER,deadline INTEGER,due INTEGER,acceptedAt INTEGER,status TEXT,game TEXT,revision INTEGER DEFAULT 0,followUpUntil INTEGER);
    CREATE INDEX IF NOT EXISTS battle_lookup ON battles(t,status);
    CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY,t INTEGER,recipient TEXT REFERENCES accounts,message TEXT,sent INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY,account TEXT REFERENCES accounts,cents INTEGER,status TEXT DEFAULT 'pending');
    CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,account TEXT REFERENCES accounts,item TEXT,uses INTEGER DEFAULT 20);
  `);
  // Existing paid entries retain their funding history when free seats are introduced.
  const playerColumns = db.prepare('PRAGMA table_xinfo(players)').all().map(row => row.name);
  if (!playerColumns.includes('awarded')) db.exec('ALTER TABLE players ADD COLUMN awarded INTEGER NOT NULL DEFAULT 0');
  if (!playerColumns.includes('registered')) db.exec('ALTER TABLE players ADD COLUMN registered INTEGER GENERATED ALWAYS AS (paid=1 OR awarded=1) VIRTUAL');
  const battleColumns = db.prepare('PRAGMA table_info(battles)').all().map(row => row.name);
  for (const column of ['acceptedAt','followUpUntil']) {
    if (!battleColumns.includes(column)) db.exec('ALTER TABLE battles ADD COLUMN '+column+' INTEGER');
  }
  const all = (q, ...args) => db.prepare(q).all(...args);
  const one = (q, ...args) => db.prepare(q).get(...args);
  const run = (q, ...args) => db.prepare(q).run(...args);
  function tx(fn) {
    db.exec('SAVEPOINT league_operation');
    try {
      const result = fn();
      db.exec('RELEASE league_operation');
      return result;
    } catch (e) {
      db.exec('ROLLBACK TO league_operation; RELEASE league_operation');
      throw e;
    }
  }
  const balance = (id) => one('SELECT coalesce(sum(cents),0) n FROM ledger WHERE account=?', id).n;
  function post(id, cents, reason, ref) {
    requireRule(
      Number.isSafeInteger(cents) && cents !== 0 && balance(id) + cents >= 0,
      'Insufficient funds or invalid amount.',
    );
    run('INSERT INTO ledger(account,cents,reason,ref) VALUES(?,?,?,?)', id, cents, reason, String(ref));
  }
  function provision(id, guild, rank, email, cents = 0) {
    return tx(() => {
      requireRule(
        [id, guild, email].every((x) => typeof x === 'string' && x.trim() && x.length <= 200) &&
          Number.isInteger(rank) &&
          Number.isSafeInteger(cents) &&
          cents >= 0,
        'Invalid account.',
      );
      const token = randomBytes(32).toString('base64url');
      run(
        'INSERT INTO accounts(id,guild,rank,email,token) VALUES(?,?,?,?,?)',
        id,
        guild,
        rank,
        email,
        digest(token),
      );
      if (cents) post(id, cents, 'opening balance', id);
      return token;
    });
  }
  function notify(t, ids, message) {
    for (const id of new Set(ids.filter(Boolean)))
      run('INSERT INTO notices(t,recipient,message) VALUES(?,?,?)', t, id, message);
  }
  const members = (t, guild) =>
    all('SELECT p.*,a.guild,a.rank FROM players p JOIN accounts a USING(id) WHERE t=? AND guild=?', t, guild);
  const player = (t, id) =>
    one(
      'SELECT p.*,a.guild,a.rank,a.seen FROM players p JOIN accounts a USING(id) WHERE t=? AND id=?',
      t,
      id,
    );
  const busy = (id) => !!one("SELECT 1 FROM battles WHERE status='playing' AND (red=? OR blue=?)", id, id);
  const online = (p, now) => p && p.seen > now - 45000 && !busy(p.id);
  const count = (t) => one('SELECT count(*) n FROM players WHERE t=? AND registered=1', t).n;
  function lobby(opens) {
    const t = Number(
      run(
        'INSERT INTO leagues(opens,start,end,lossLimit) VALUES(?,?,?,?)',
        opens,
        opens + 7 * DAY,
        opens + 21 * DAY,
        lossLimit,
      ).lastInsertRowid,
    );
    for (let n = 1; n <= 32; n++) run('INSERT INTO maps(t,n) VALUES(?,?)', t, n);
    return t;
  }
  function finish(t, winner) {
    run('UPDATE leagues SET phase=?, winner=? WHERE id=?', winner ? 'completed' : 'tie review', winner, t);
    run(
      "UPDATE battles SET status='closed',game=NULL WHERE t=? AND status IN ('pending','scheduled','playing')",
      t,
    );
    if (!winner) return;
    const roster = members(t, winner);
    notify(
      t,
      roster.map((x) => x.id),
      'Your guild won the tournament.',
    );
    if (process.env.VINA_PRIZE_POLICY === 'active-paid-by-wins') {
      const ranked = roster
        .filter((p) => p.rank !== 12 && p.paid && !p.outFlag)
        .sort((a, b) => b.wins - a.wins);
      if (ranked.length >= 10 && ranked[9].wins !== ranked[10]?.wins)
        settle(
          t,
          winner,
          ranked.slice(0, 10).map((p) => p.id),
        );
    }
  }
  function settle(t, winner, ids) {
    const roster = members(t, winner);
    const leader = roster.find((p) => p.rank === 12 && p.paid);
    requireRule(
      one("SELECT 1 FROM leagues WHERE id=? AND phase='completed' AND winner=?", t, winner) &&
        leader &&
        ids.length === 10 &&
        new Set(ids).size === 10 &&
        ids.every((id) => id !== leader.id && roster.some((p) => p.id === id)),
      'Settlement requires the winning leader and ten approved distinct members.',
    );
    if (one("SELECT 1 FROM ledger WHERE reason='prize' AND ref=?", String(t))) return;
    for (const id of [leader.id, ...ids]) {
      const cents = id === leader.id ? 200000 : 10000;
      post(id, cents, 'prize', t);
      notify(t, [id], 'Tournament victory! $' + cents / 100 + ' deposited into your account.');
    }
  }
  function advance(now) {
    for(const battle of all("SELECT b.* FROM battles b JOIN leagues l ON l.id=b.t WHERE b.status='playing' AND b.followUpUntil<=? AND b.followUpUntil<l.end",now)){
      const state=endTurn(JSON.parse(battle.game));
      run('UPDATE battles SET game=?,revision=revision+1,followUpUntil=NULL WHERE id=?',JSON.stringify(state),battle.id);
      if(state.result)resolve(battle,state,battle.followUpUntil);
    }
    const opens = ANCHOR + Math.floor((now - ANCHOR) / (14 * DAY)) * 14 * DAY;
    for (const slot of [opens, opens + 14 * DAY])
      if (!one('SELECT 1 FROM leagues WHERE opens=?', slot)) lobby(slot);
    for (const l of all("SELECT * FROM leagues WHERE phase IN ('registration','active') AND start<=?", now)) {
      if (l.phase === 'registration') {
        if (count(l.id) < 200) {
          run("UPDATE leagues SET phase='underfilled review' WHERE id=?", l.id);
          continue;
        }
        run("UPDATE leagues SET phase='active' WHERE id=?", l.id);
      }
      const standings = all(
        'SELECT owner,count(*) n,max(since) since FROM maps WHERE t=? AND owner IS NOT NULL GROUP BY owner ORDER BY n DESC',
        l.id,
      );
      const top = standings[0];
      const early = top?.n === 32 ? top.since + 3 * DAY : Infinity;
      const cutoff = Math.min(now, l.end, early);
      for (const c of all(
        "SELECT * FROM battles WHERE t=? AND status='pending' AND deadline<=? ORDER BY deadline,id",
        l.id,
        cutoff,
      )) {
        run("UPDATE battles SET status='expired' WHERE id=?", c.id);
        notify(l.id, [c.red, c.blue], 'Challenge expired.');
        const answered =
          c.map &&
          one(
            'SELECT 1 FROM battles WHERE t=? AND map=? AND version=? AND acceptedAt>=? AND acceptedAt<=?',
            c.t,
            c.map,
            c.version,
            c.made,
            c.deadline,
          );
        if (c.map && c.owner && !answered && c.deadline - c.made >= 3 * DAY) {
          const changed = run(
            'UPDATE maps SET owner=NULL,defender=NULL,since=NULL WHERE t=? AND n=? AND owner=? AND since=?',
            l.id,
            c.map,
            c.owner,
            c.version,
          ).changes;
          if (changed)
            notify(
              l.id,
              members(l.id, c.owner).map((p) => p.id),
              'Your guild lost map ' + c.map + ' after three days without acceptance.',
            );
        }
      }
      const ranks = all(
        'SELECT owner,count(*) n,max(since) since FROM maps WHERE t=? AND owner IS NOT NULL GROUP BY owner ORDER BY n DESC',
        l.id,
      );
      if (ranks[0]?.n === 32 && ranks[0].since + 3 * DAY <= Math.min(now, l.end))
        finish(l.id, ranks[0].owner);
      else if (now >= l.end) finish(l.id, ranks[0] && ranks[0].n !== ranks[1]?.n ? ranks[0].owner : null);
    }
  }
  function register(l, a, ids, now) {
    requireRule(
      a.rank === 12 &&
        Array.isArray(ids) &&
        ids.length > 0 &&
        ids.length <= 70 &&
        new Set(ids).size === ids.length,
      'Select distinct members as guild leader.',
    );
    const own = members(l.id, a.guild).filter((x) => x.registered);
    requireRule(
      own.length || (ids.includes(a.id) && ids.length >= 3),
      'Include the leader and at least two members.',
    );
    requireRule(own.length + ids.length <= 70, 'Guild limit is 70.');
    for (const id of ids)
      requireRule(
        one('SELECT 1 FROM accounts WHERE id=? AND guild=?', id, a.guild) && !player(l.id, id)?.registered,
        'Invalid or already registered member.',
      );
    let t = l.id;
    if (l.phase !== 'registration' || l.start <= now || l.opens > now || count(t) + ids.length > 2000) {
      requireRule(!own.length, 'Additional spots must fit in the registered guild lobby.');
      const next = all(
        "SELECT * FROM leagues WHERE phase='registration' AND opens<=? AND start>? ORDER BY opens,id",
        now,
        now,
      ).find((x) => count(x.id) + ids.length <= 2000);
      requireRule(next || (l.opens <= now && l.start > now), 'Registration is outside its seven-day window.');
      t = next?.id ?? lobby(l.opens);
    }
    for (const id of ids) {
      requireRule(
        !one(
          'SELECT 1 FROM players p JOIN leagues l ON l.id=p.t WHERE p.id=? AND (p.t<>? OR p.registered=1) AND l.opens=(SELECT opens FROM leagues WHERE id=?)',
          id,
          t,
          t,
        ),
        'Already entered in this cycle.',
      );
      post(a.id, id === a.id ? -3000 : -2500, 'registration', t + '/' + id);
      run('INSERT INTO players(t,id,paid) VALUES(?,?,1) ON CONFLICT(t,id) DO UPDATE SET paid=1', t, id);
    }
    if (count(t) === 2000) lobby(one('SELECT opens FROM leagues WHERE id=?', t).opens);
    notify(t, ids, 'Tournament registration confirmed.');
    return t;
  }
  function issue(t, a, p, b, now) {
    requireRule(
      ['territory', 'elimination', 'qualification'].includes(b.kind) &&
        ['live', 'scheduled'].includes(b.mode),
      'Choose a challenge type.',
    );
    let blue = b.target;
    let map = null;
    if (b.kind === 'territory') {
      map = one('SELECT * FROM maps WHERE t=? AND n=?', t, b.map);
      requireRule(map && map.owner !== a.guild, 'Choose an opposing map.');
      if (map.owner) blue = map.defender ?? members(t, map.owner).find((m) => m.rank === 12)?.id;
      else
        requireRule(
          process.env.VINA_NEUTRAL_RULE === 'opposing-duel',
          'Neutral-map defender policy awaits confirmation.',
        );
    }
    const pending = (id) =>
      one("SELECT count(*) n FROM battles WHERE t=? AND status='pending' AND (red=? OR blue=?)", t, id, id).n;
    if (b.kind === 'qualification') {
      requireRule(!p.registered && !p.qualified, 'Only an unqualified outsider can apply.');
      const rivals = all(
        'SELECT p.id,a.seen,EXISTS(SELECT 1 FROM maps m WHERE m.t=p.t AND defender=p.id) holds FROM players p JOIN accounts a USING(id) WHERE t=? AND paid=1 AND outFlag=0 AND guild<>? ORDER BY holds',
        t,
        a.guild,
      ).filter((x) => online(x, now) && pending(x.id) < 3);
      const pool = rivals.filter((x) => x.holds === rivals[0]?.holds);
      requireRule(pool.length, 'No available registered opponent.');
      blue = pool[randomInt(pool.length)].id;
    }
    const rival = player(t, blue);
    requireRule(rival && rival.guild !== a.guild && !rival.outFlag, 'Choose an eligible opponent.');
    requireRule(pending(a.id) < 3 && pending(blue) < 3, 'Three pending challenges reached.');
    const used = all(
      'SELECT kind FROM battles WHERE t=? AND red=? AND made>=?',
      t,
      a.id,
      Math.floor(now / DAY) * DAY,
    );
    requireRule(!p.registered || used.length < 10, 'Daily challenge limit reached.');
    requireRule(
      p.registered || !map || used.filter((x) => x.kind === 'territory').length < 7,
      'Daily map limit reached.',
    );
    if (b.mode === 'live')
      requireRule(online(a, now) && online(rival, now), 'Both players must be available.');
    const deadline = now + (b.mode === 'live' ? 60000 : 3 * DAY);
    run(
      "INSERT INTO battles(t,kind,mode,red,blue,map,owner,version,made,deadline,status) VALUES(?,?,?,?,?,?,?,?,?,?,'pending')",
      t,
      b.kind,
      b.mode,
      a.id,
      blue,
      map?.n ?? null,
      map?.owner ?? null,
      map?.since ?? null,
      now,
      deadline,
    );
    notify(t, [blue], 'Incoming ' + b.mode + ' ' + b.kind + ' challenge.');
  }
  function validMap(c) {
    if (!c.map) return true;
    const m = one('SELECT * FROM maps WHERE t=? AND n=?', c.t, c.map);
    return m.owner === c.owner && m.since === c.version;
  }
  function resolve(c, game, now) {
    run("UPDATE battles SET status='completed' WHERE id=?", c.id);
    if (!game.winner) return;
    const winner = player(c.t, game.winner === 'red' ? c.red : c.blue);
    const loser = player(c.t, game.winner === 'red' ? c.blue : c.red);
    run('UPDATE players SET wins=wins+1 WHERE t=? AND id=?', c.t, winner.id);
    const disputed = loser.registered && !winner.registered;
    run(
      'UPDATE players SET losses=losses+?,disputed=disputed+?,streak=0 WHERE t=? AND id=?',
      disputed ? 0 : 1,
      disputed ? 1 : 0,
      c.t,
      loser.id,
    );
    const threshold = loser.registered ? one('SELECT lossLimit FROM leagues WHERE id=?', c.t).lossLimit : 7;
    if (!disputed && loser.losses + 1 >= threshold) {
      run('UPDATE players SET outFlag=1 WHERE t=? AND id=?', c.t, loser.id);
      run('UPDATE maps SET defender=NULL WHERE t=? AND defender=?', c.t, loser.id);
      run(
        "UPDATE battles SET status='closed' WHERE t=? AND (red=? OR blue=?) AND status IN ('pending','scheduled')",
        c.t,
        loser.id,
        loser.id,
      );
      notify(c.t, [loser.id], 'Eliminated from tournament battles.');
    }
    if (c.kind === 'qualification' && winner.id === c.red) {
      run('UPDATE players SET streak=streak+1, qualified=(streak+1>=3) WHERE t=? AND id=?', c.t, winner.id);
      if (winner.streak === 2)
        notify(c.t, [winner.id], 'Three qualification wins. Official spot pending placement.');
    }
    if (c.map && winner.id === c.red && validMap(c)) {
      run('UPDATE maps SET owner=?,defender=NULL,since=? WHERE t=? AND n=?', winner.guild, now, c.t, c.map);
      run(
        "UPDATE battles SET status='closed' WHERE t=? AND map=? AND status IN ('scheduled','pending')",
        c.t,
        c.map,
      );
      notify(
        c.t,
        members(c.t, winner.guild).map((p) => p.id),
        'Captured map ' + c.map + '. Assign a defender.',
      );
      if (c.owner)
        notify(
          c.t,
          members(c.t, c.owner).map((p) => p.id),
          'Lost map ' + c.map + '.',
        );
    }
  }
  function action(id, b, now = Date.now()) {
    tx(() => advance(now));
    return tx(() => {
      const a = one('SELECT * FROM accounts WHERE id=?', id);
      requireRule(a, 'Sign in first.');
      const l = one('SELECT * FROM leagues WHERE id=?', b.t);
      requireRule(l, 'Unknown tournament.');
      if (b.op === 'register') return register(l, a, b.ids, now);
      if (b.op === 'presence') {
        run('UPDATE accounts SET seen=? WHERE id=?', b.online ? now : 0, id);
        return;
      }
      if (b.op === 'withdraw' || b.op === 'gift' || b.op === 'purchase') {
        if (b.op === 'purchase') {
          const price = new Map([
            ['rolex', 2000],
            ['holy_grail', 4500],
            ['ring_of_richard', 5000],
            ['sword_of_justice', 6000],
          ]);
          requireRule(price.has(b.item), 'Unknown item.');
          const item = run('INSERT INTO items(account,item) VALUES(?,?)', id, b.item);
          post(id, -price.get(b.item), 'item purchase', item.lastInsertRowid);
          return;
        }
        requireRule(Number.isSafeInteger(b.cents) && b.cents > 0, 'Enter an amount in whole cents.');
        if (b.op === 'withdraw') {
          const req = run('INSERT INTO requests(account,cents) VALUES(?,?)', id, b.cents);
          post(id, -b.cents, 'withdrawal reserve', req.lastInsertRowid);
          return;
        }
        requireRule(
          a.rank === 12 &&
            b.target !== id &&
            one('SELECT 1 FROM accounts WHERE guild=? AND id=?', a.guild, b.target),
          'Choose another guild member.',
        );
        const ref = randomBytes(16).toString('hex');
        post(id, -b.cents, 'guild gift', ref);
        post(b.target, b.cents, 'guild gift', ref);
        return;
      }
      if (b.op === 'outsider') {
        requireRule(
          ['registration', 'active'].includes(l.phase) &&
            members(l.id, a.guild).some((p) => p.rank === 12 && p.paid),
          'Leader registration required.',
        );
        const existing = player(l.id, id);
        requireRule(!existing?.outFlag && !existing?.registered, 'Already registered or eliminated.');
        const otherLobby = one('SELECT 1 FROM players p JOIN leagues l ON l.id=p.t WHERE p.id=? AND p.t<>? AND l.opens=?', id, l.id, l.opens);
        requireRule(!otherLobby, 'Already entered in this cycle.');
        const hasVacancy = count(l.id) < 1000 && members(l.id, a.guild).filter(m => m.registered).length < 70;
        if (!existing) run('INSERT INTO players(t,id,paid) VALUES(?,?,0)', l.id, id);
        if (hasVacancy) {
          run('UPDATE players SET awarded=1, qualified=0, streak=0 WHERE t=? AND id=?', l.id, id);
          run("UPDATE battles SET status='closed' WHERE t=? AND red=? AND kind='qualification' AND status IN ('pending','scheduled')", l.id,id);
          notify(l.id, [id], 'You received an open tournament spot.');
        }
        return;
      }
      const p = player(l.id, id);
      requireRule(l.phase === 'active' && p, 'Active tournament membership required.');
      if (b.op === 'assign') {
        requireRule(
          a.rank === 12 && one('SELECT 1 FROM maps WHERE t=? AND n=? AND owner=?', l.id, b.map, a.guild),
          'Only the owning leader can assign defenders.',
        );
        const d = player(l.id, b.target);
        requireRule(
          d &&
            d.guild === a.guild &&
            !d.outFlag &&
            one('SELECT count(*) n FROM maps WHERE t=? AND defender=? AND n<>?', l.id, d.id, b.map).n < 5,
          'Select an eligible defender with capacity.',
        );
        run('UPDATE maps SET defender=? WHERE t=? AND n=?', d.id, l.id, b.map);
        notify(l.id, [d.id], 'Assigned to map ' + b.map);
        return;
      }
      requireRule(!p.outFlag, 'Player eliminated.');
      if (b.op === 'challenge') return issue(l.id, a, p, b, now);
      const c = one('SELECT * FROM battles WHERE id=? AND t=?', b.battle, l.id);
      requireRule(
        c && (c.status === 'playing' || validMap(c)),
        'Challenge unavailable or map ownership changed.',
      );
      if (b.op === 'accept') {
        const red = player(l.id, c.red),
          original = player(l.id, c.blue);
        requireRule(c.status === 'pending' && now < c.deadline && !red.outFlag, 'Challenge closed.');
        const designated = c.owner
          ? (one('SELECT defender FROM maps WHERE t=? AND n=?', l.id, c.map).defender ?? original.id)
          : original.id;
        requireRule(
          id === designated ||
            (c.owner === a.guild && a.rank >= 4 && online(a, now) && !online(player(l.id, designated), now)),
          'Only the defender or available elite substitute can accept.',
        );
        const live = c.mode === 'live';
        requireRule(!live || (online(red, now) && online(a, now)), 'Both players must be available.');
        const due = live ? now : b.due;
        requireRule(
          Number.isSafeInteger(due) && due >= now && due < l.end,
          'Choose a future battle time before tournament end.',
        );
        run(
          'UPDATE battles SET blue=?,due=?,acceptedAt=?,status=?,game=? WHERE id=?',
          id,
          due,
          now,
          live ? 'playing' : 'scheduled',
          live ? JSON.stringify(newGame()) : null,
          c.id,
        );
        notify(
          l.id,
          [red.id, id],
          live
            ? 'Challenge accepted. Battle started.'
            : 'Battle scheduled for ' + new Date(due).toISOString(),
        );
        return;
      }
      requireRule(id === c.red || id === c.blue, 'This battle belongs to other players.');
      if (b.op === 'start') {
        requireRule(
          c.status === 'scheduled' &&
            now >= c.due &&
            online(player(l.id, c.red), now) &&
            online(player(l.id, c.blue), now),
          'Battle requires both available players at the scheduled time.',
        );
        run("UPDATE battles SET status='playing',game=? WHERE id=?", JSON.stringify(newGame()), c.id);
        return;
      }
      requireRule(c.status === 'playing' && b.revision === c.revision, 'Refresh the battle.');
      const game = JSON.parse(c.game);
      requireRule(id === (game.turn === 'red' ? c.red : c.blue), 'Wait for your turn.');
      let next;
      if (b.op === 'move') next = applyMove(game, b.move);
      else if (b.op === 'skip' && game.pending) next = endTurn(game);
      else if (b.op === 'revive') next = revive(game, b.index, b.square);
      else throw new Error('Invalid battle action.');
      const followUp = next.pending?.kind === 'spy' ? now + 1000 * SPY_FOLLOW_UP_SECONDS : null;
      run('UPDATE battles SET game=?,revision=revision+1,followUpUntil=? WHERE id=?', JSON.stringify(next), followUp, c.id);
      if (next.result) resolve(c, next, now);
    });
  }
  function view(id, t, now = Date.now()) {
    return tx(() => {
      advance(now);
      const leagues = all('SELECT * FROM leagues ORDER BY opens DESC,id');
      const l =
        leagues.find((x) => x.id === t) ??
        leagues.find((x) => x.opens <= now && now < x.start && count(x.id) < 2000) ??
        leagues.find((x) => x.phase === 'active') ??
        leagues[0];
      const a = one('SELECT id,guild,rank,seen FROM accounts WHERE id=?', id);
      const maps = all('SELECT * FROM maps WHERE t=? ORDER BY n', l.id);
      const players = all(
        'SELECT p.*,a.guild,a.seen FROM players p JOIN accounts a USING(id) WHERE t=?',
        l.id,
      ).map((p) => ({ ...p, status: busy(p.id) ? 'busy' : online(p, now) ? 'online' : 'offline' }));
      const priority = (p) => Number(p.status === 'online' && maps.some((m) => m.defender === p.id));
      players.sort((a, b) => priority(b) - priority(a) || a.id.localeCompare(b.id));
      const battles = all(
        "SELECT id,kind,mode,map,owner,red,blue,due,deadline,status,revision FROM battles WHERE t=? AND status IN ('pending','scheduled','playing')",
        l.id,
      );
      const match = battles.find((c) => c.status === 'playing' && [c.red, c.blue].includes(id));
      return {
        leagues,
        l,
        maps,
        players,
        battles,
        match: match
          ? { ...match, game: JSON.parse(one('SELECT game FROM battles WHERE id=?', match.id).game) }
          : null,
        a,
        balance: a ? balance(id) : 0,
        roster: a ? all('SELECT id FROM accounts WHERE guild=? ORDER BY id', a.guild) : [],
        used: all(
          'SELECT kind FROM battles WHERE t=? AND red=? AND made>=?',
          l.id,
          id,
          Math.floor(now / DAY) * DAY,
        ),
        inventory: all('SELECT item,uses FROM items WHERE account=?', id),
        withdrawals: all('SELECT cents,status FROM requests WHERE account=? ORDER BY id DESC LIMIT 10', id),
        notices: all(
          'SELECT message FROM notices WHERE recipient=? AND t=? ORDER BY id DESC LIMIT 20',
          id,
          l.id,
        ),
      };
    });
  }
  return { db, all, one, run, tx, post, notify, advance, provision, action, view, balance, settle };
}
