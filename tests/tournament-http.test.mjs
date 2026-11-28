import { it, expect } from 'vitest';
import { createServer } from 'node:http';
import { service } from '../server/service.mjs';

it('authenticates the lobby and handles a retried withdrawal exactly once', async () => {
  const old = process.env.VINA_TOURNAMENT_DB;
  process.env.VINA_TOURNAMENT_DB = ':memory:';
  const app = service(),
    server = createServer(app.handler);
  try {
    const token = app.league.provision('Captain', 'Guild', 12, 'captain@example.test', 10000);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port + '/api/tournament';
    const publicState = await (await fetch(url)).json();
    expect(publicState.maps).toHaveLength(32);
    const post = (body, cookie = '') =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify(body),
      });
    const request = { t: publicState.l.id, op: 'withdraw', cents: 1000, request: crypto.randomUUID() };
    expect((await post(request)).status).toBe(401);
    const login = await post({ op: 'login', token });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    expect((await post(request, cookie)).ok).toBe(true);
    expect((await post(request, cookie)).ok).toBe(true);
    expect(app.league.balance('Captain')).toBe(9000);
    expect(app.league.all('SELECT * FROM requests')).toHaveLength(1);
    const personal = await (await fetch(url, { headers: { cookie } })).json();
    expect(personal.a.id).toBe('Captain');
    expect(personal.balance).toBe(9000);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    app.close();
    if (old === undefined) delete process.env.VINA_TOURNAMENT_DB;
    else process.env.VINA_TOURNAMENT_DB = old;
  }
});
