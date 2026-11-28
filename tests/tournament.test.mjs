import { describe, it, expect, afterEach } from 'vitest';
import { openLeague, DAY } from '../server/tournament.mjs';
import { newGame } from '../src/setup';
const opens = Date.UTC(2026, 0, 5),
  start = opens + 7 * DAY;
let league;
afterEach(() => league?.db.close());
function setup() {
  league = openLeague(':memory:');
  const l = league.view('', 0, opens).l;
  for (const guild of ['North', 'South']) {
    for (const [i, rank] of [12, 4, 1, 4].entries())
      league.provision(guild + i, guild, rank, 'p@example.test', 10000);
    league.action(
      guild + '0',
      { t: l.id, op: 'register', ids: [guild + '0', guild + '1', guild + '2'] },
      opens,
    );
  }
  return l.id;
}
function active(t) {
  league.tx(() => {
    for (let i = 0; i < 194; i++) {
      const id = 'entrant' + i;
      league.provision(id, 'group' + Math.floor(i / 60), 1, 'p@example.test');
      league.run('INSERT INTO players(t,id,paid) VALUES(?,?,1)', t, id);
    }
  });
  for (const id of ['North0', 'South0', 'South1'])
    league.action(id, { op: 'presence', online: true, t }, start);
}
describe('guild tournament service', () => {
  it('awards the 1,000th seat without charging a fee and keeps the next entrant an outsider', () => {
    const t = setup();
    league.db.exec(`WITH RECURSIVE seq(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM seq WHERE x<993)
      INSERT INTO accounts(id,guild,rank,email,token)
      SELECT 'fixture'||x,'group'||(x/60),1,'test@example.test','fixture'||x FROM seq`);
    league.run("INSERT INTO players(t,id,paid) SELECT ?,id,1 FROM accounts WHERE id LIKE 'fixture%'", t);
    const ledgerSize = league.one('SELECT count(*) n FROM ledger').n;
    league.action('North3', {t,op:'outsider'}, opens);
    league.action('South3', {t,op:'outsider'}, opens);
    expect(league.one("SELECT paid,registered FROM players WHERE t=? AND id='North3'",t)).toMatchObject({paid:0,registered:1});
    expect(league.one("SELECT paid,registered FROM players WHERE t=? AND id='South3'",t)).toMatchObject({paid:0,registered:0});
    expect(league.one('SELECT count(*) n FROM players WHERE t=? AND registered=1',t).n).toBe(1000);
    expect(league.one('SELECT count(*) n FROM ledger').n).toBe(ledgerSize);
  });
  it('charges the minimum entry atomically and distinguishes awarded from paid seats', () => {
    const t = setup();
    expect(league.balance('North0')).toBe(2000);
    expect(() => league.action('North0', { t, op: 'register', ids: ['North3'] }, opens)).toThrow(
      /Insufficient/,
    );
    league.action('North3', { t, op: 'outsider' }, opens);
    expect(league.view('', t, start).l.phase).toBe('underfilled review');
    expect(league.view('', t, start).players.filter((p) => p.paid)).toHaveLength(6);
  });
  it('expires live offers at 60 seconds, enforces pending limits, and records the actual substitute as blue', () => {
    const t = setup();
    active(t);
    const issue = (kind, mode, map) =>
      league.action('North0', { t, op: 'challenge', target: 'South0', kind, mode, map }, start);
    for (let n = 0; n < 3; n++) issue('elimination', 'live');
    expect(() => issue('elimination', 'live')).toThrow(/pending/);
    expect(league.view('', t, start + 60000).battles).toHaveLength(0);
    league.run("UPDATE maps SET owner='South',defender='South0',since=? WHERE t=? AND n=1", start, t);
    const now = start + 61000;
    league.action(
      'North0',
      { t, op: 'challenge', target: 'South0', map: 1, kind: 'territory', mode: 'scheduled' },
      now,
    );
    const c = league.view('', t, now).battles[0];
    league.action('South1', { t, op: 'presence', online: true }, now);
    league.action('South1', { t, op: 'accept', battle: c.id, due: now + 1000 }, now);
    for (const id of ['North0', 'South1']) league.action(id, { op: 'presence', online: true, t }, now);
    league.action('South1', { t, op: 'start', battle: c.id }, now + 1000);
    const match = league.view('North0', t, now + 1000).match;
    expect([match.red, match.blue]).toEqual(['North0', 'South1']);
    // A legal rook-like move in a terminal fixture must produce the result on the server.
    const game = newGame();
    for (const row of game.board) row.fill(null);
    game.board[0][0] = { type: 'queen', color: 'red', hasMoved: false };
    game.board[0][1] = { type: 'king', color: 'blue', hasMoved: false };
    league.run('UPDATE battles SET game=? WHERE id=?', JSON.stringify(game), c.id);
    league.action(
      'North0',
      {
        t,
        battle: c.id,
        revision: 0,
        op: 'move',
        move: { from: { file: 0, rank: 0 }, to: { file: 1, rank: 0 } },
      },
      now + 2000,
    );
    const state = league.view('', t, now + 2000);
    expect(state.maps[0].owner).toBe('North');
    expect(state.players.find((p) => p.id === 'South1').losses).toBe(1);
    expect(state.players.find((p) => p.id === 'South0').losses).toBe(0);
  });
  it('settles the full approved prize atomically and keeps it idempotent on retry', () => {
    const t = setup();
    const ids = ['North1', 'North2'];
    for (let i = 4; i < 12; i++) {
      const id = 'North' + i;
      league.provision(id, 'North', 1, 'member@example.test');
      league.run('INSERT INTO players(t,id,paid) VALUES(?,?,1)', t, id);
      ids.push(id);
    }
    league.run("UPDATE leagues SET phase='completed',winner='North' WHERE id=?", t);
    expect(() => league.tx(() => league.settle(t, 'North', ['North0', ...ids.slice(1)]))).toThrow();
    for (let i = 0; i < 2; i++) league.tx(() => league.settle(t, 'North', ids));
    expect(league.balance('North0')).toBe(202000);
    expect(league.one("SELECT count(*) n,sum(cents) total FROM ledger WHERE reason='prize'")).toMatchObject({
      n: 11,
      total: 300000,
    });
  });
  it('removes an unanswered territory after 72 hours without eliminating its defender', () => {
    const t = setup();
    active(t);
    league.run("UPDATE maps SET owner='South',defender='South1',since=? WHERE t=? AND n=1", start, t);
    league.action('North0', { t, op: 'challenge', kind: 'territory', map: 1, mode: 'scheduled' }, start);
    expect(league.view('', t, start + 3 * DAY - 1).maps[0].owner).toBe('South');
    const result = league.view('', t, start + 3 * DAY);
    expect(result.maps[0].owner).toBeNull();
    expect(result.players.find((p) => p.id === 'South1').outFlag).toBe(0);
  });
  it('opens overflow automatically and redirects a full-lobby registration without splitting the guild', () => {
    const t = setup();
    league.tx(() => {
      league.db.exec(`WITH RECURSIVE seq(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM seq WHERE x<1991)
        INSERT INTO accounts(id,guild,rank,email,token) SELECT 'seed'||x,'cohort'||(x/60),1,'seed@example.test','fixture'||x FROM seq`);
      league.run("INSERT INTO players(t,id,paid) SELECT ?,id,1 FROM accounts WHERE id LIKE 'seed%'", t);
    });
    const enroll = (guild) => {
      const ids = [0,1,2].map(i=>guild+i);
      ids.forEach((id,i)=>league.provision(id,guild,i===0?12:1,'m@example.test',8000));
      return league.action(ids[0],{op:'register',t,ids},opens);
    };
    expect(enroll('East')).toBe(t);
    const other=enroll('West');
    expect(other).not.toBe(t);
    expect(league.one('SELECT count(*) n FROM players WHERE t=?',t).n).toBe(2000);
    expect(league.one('SELECT count(*) n FROM players WHERE t=?',other).n).toBe(3);
    expect(league.one('SELECT count(*) n FROM maps WHERE t=?',other).n).toBe(32);
  });
  it('keeps tied standings in review', () => {
    const t = setup();
    active(t);
    expect(league.view('', t, start + 14 * DAY).l.phase).toBe('tie review');
  });
  it('awards an uninterrupted hold without requiring another battle', () => {
    const t = setup();
    active(t);
    league.run("UPDATE maps SET owner='North',since=? WHERE t=?", start, t);
    expect(league.view('', t, start + 3 * DAY - 1).l.phase).toBe('active');
    expect(league.view('', t, start + 3 * DAY).l.winner).toBe('North');
    expect(league.balance('North0')).toBe(2000);
  });
});
