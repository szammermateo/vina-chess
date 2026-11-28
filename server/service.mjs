import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { openLeague, digest } from './tournament.mjs';

export function service() {
  const league = openLeague(process.env.VINA_TOURNAMENT_DB || join(homedir(), '.vina-chess', 'league.db'), {
    lossLimit: Number(process.env.VINA_LOSS_LIMIT || 7),
  });
  const { db, one, run, all, tx } = league;
  db.exec(`CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,id TEXT REFERENCES accounts,expires INTEGER);
    CREATE TABLE IF NOT EXISTS receipts(id TEXT,request TEXT,hash TEXT,result TEXT,PRIMARY KEY(id,request));`);
  let sending = false;
  async function tick() {
    tx(() => league.advance(Date.now()));
    if (sending || !process.env.VINA_EMAIL_ENDPOINT) return;
    sending = true;
    try {
      for (const n of all(
        'SELECT n.id,a.email,n.message FROM notices n JOIN accounts a ON n.recipient=a.id WHERE sent=0 ORDER BY n.id LIMIT 30',
      )) {
        const response = await fetch(process.env.VINA_EMAIL_ENDPOINT, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': 'tournament-email-' + n.id,
            Authorization: 'Bearer ' + (process.env.VINA_EMAIL_TOKEN || ''),
          },
          body: JSON.stringify({ to: n.email, subject: 'Vina Chess guild tournament', text: n.message }),
        });
        if (!response.ok) break;
        run('UPDATE notices SET sent=1 WHERE id=?', n.id);
      }
    } finally {
      sending = false;
    }
  }
  const timer = setInterval(() => tick().catch(() => console.error('Tournament worker retry pending')), 5000);
  timer.unref();
  async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    try {
      const url = new URL(req.url, 'http://localhost');
      const cookie = String(req.headers.cookie || '').match(/(?:^|; )vinaLeague=([A-Za-z0-9_-]+)/)?.[1] || '';
      const session = one('SELECT id FROM sessions WHERE token=? AND expires>?', digest(cookie), Date.now());
      const id = session?.id ?? '';
      if (req.method === 'GET' && url.pathname === '/api/tournament') {
        res.end(JSON.stringify(league.view(id, Number(url.searchParams.get('t')))));
        return;
      }
      if (
        req.method !== 'POST' ||
        url.pathname !== '/api/tournament' ||
        req.headers['content-type'] !== 'application/json'
      )
        throw Error('Invalid request.');
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw Error('Origin mismatch.');
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 16384) throw Error('Request too large.');
      }
      const b = JSON.parse(raw);
      if (b.op === 'login') {
        const account = one('SELECT id FROM accounts WHERE token=?', digest(String(b.token)));
        if (!account) throw Error('Invalid account key.');
        const token = randomBytes(32).toString('base64url');
        run('INSERT INTO sessions VALUES(?,?,?)', digest(token), account.id, Date.now() + DAY);
        res.setHeader(
          'Set-Cookie',
          'vinaLeague=' +
            token +
            '; Path=/api/tournament; HttpOnly; SameSite=Strict; Max-Age=86400' +
            (process.env.NODE_ENV === 'production' ? '; Secure' : ''),
        );
        res.end('{}');
        return;
      }
      if (!id) {
        res.statusCode = 401;
        throw Error('Sign in first.');
      }
      if (b.op === 'logout') {
        run('DELETE FROM sessions WHERE token=?', digest(cookie));
        run('UPDATE accounts SET seen=0 WHERE id=?', id);
        res.end('{}');
        return;
      }
      if (typeof b.request !== 'string' || !/^[a-z0-9-]{36}$/i.test(b.request))
        throw Error('Missing request identifier.');
      const hash = createHash('sha256').update(raw).digest('hex');
      db.exec('SAVEPOINT request');
      try {
        const receipt = one('SELECT * FROM receipts WHERE id=? AND request=?', id, b.request);
        if (receipt && receipt.hash !== hash) throw Error('Request identifier already used.');
        const result = receipt?.result ?? JSON.stringify({ t: league.action(id, b) });
        if (!receipt && b.op !== 'presence')
          run('INSERT INTO receipts VALUES(?,?,?,?)', id, b.request, hash, result);
        db.exec('RELEASE request');
        res.end(result);
      } catch (e) {
        db.exec('ROLLBACK TO request; RELEASE request');
        throw e;
      }
    } catch (e) {
      if (res.statusCode === 200) res.statusCode = 400;
      res.end(
        JSON.stringify({
          error: e.message.includes('constraint') ? 'Entry conflicts with an existing record.' : e.message,
        }),
      );
    }
  }
  return {
    handler,
    league,
    close() {
      clearInterval(timer);
      db.close();
    },
  };
}
const DAY = 86400000;
