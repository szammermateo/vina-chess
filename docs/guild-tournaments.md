# Guild tournaments

Use Node 24. The Tournament Hub uses the same-origin `/api/tournament` endpoint. Both `npm run dev` and `npm run preview` mount it. For continuous operation, run `npm run build`, start `npm run tournament` as a persistent process, serve `dist/` as static files, and reverse-proxy `/api/tournament` to the service on loopback port 8787 (override with `PORT`). Preserve the Host header and use HTTPS with `NODE_ENV=production`. Run one notification worker per database.

## Account setup

The existing browser profile and coin balance are local practice data. Tournament accounts, ranks, guild membership and opening credit are provisioned by a trusted operator. From the checkout, run:

```sh
npm run build:server
npm run tournament -- account PLAYER_ID GUILD_ID RANK EMAIL OPENING_CENTS
```

The command prints a private sign-in key once. Give the key to the account owner through your existing secure channel. Rank 12 is the guild leader. Rank 4 and above may substitute. Use the same guild ID for the leader and members. Opening credit represents funds already verified by the operator. There is no card processor or bank transfer integration. The Hub supports balance purchases, guild gifts and withdrawal requests with reserved funds.

Store the SQLite database on a private durable volume outside the web root. By default it lives in the OS user's `.vina-chess/league.db`. Set `VINA_TOURNAMENT_DB` for both the application and account command to override it. Back up SQLite using a consistent snapshot. Restrict filesystem access to the service account. Never host the server bundle or database as static files.

## Schedule and operation

Registration windows start every other Monday at 00:00 UTC, anchored on January 5, 2026. Registration lasts seven days, followed by fourteen days of play. Full lobbies open overflow lobbies in the same cycle. A registration batch stays together. Each eligible lobby has 32 separate maps. Daily limits reset at 00:00 UTC. The service checks deadlines and victory every five seconds and before league operations. Availability expires after 45 seconds without a heartbeat. Both players must open the lobby and go online for immediate play.

The issuing player plays red. An accepting defender or elite substitute plays blue. Moves use the existing server-side chess engine. Only a terminal game result changes standings. A withdrawn or underfilled tournament never generates a winner by default.

## Decisions awaiting confirmation

- Set `VINA_LOSS_LIMIT` to 7 (default) or 10 for new lobbies. Outsiders always have a seven-loss threshold. Registered losses to outsiders are recorded separately pending the consecutive-loss ruling. Battle records preserve the participants and outcomes.
- An eligible guild outsider joining below 1,000 occupied spots receives an open spot, subject to the 70-seat guild limit. Awarded seats count toward registration and challenge limits. At or above 1,000, three consecutive qualification wins can earn a paid player's spot. Final transfer awaits confirmation of opponent selection, displaced-player status and fees. The existing 2,000-seat maximum remains in effect pending clarification.
- Neutral maps await a founding-defense rule. If opposing-player duels for neutral territory are approved, set `VINA_NEUTRAL_RULE=opposing-duel`. Subsequent captures require a win against the owning guild.
- Underfilled lobbies and tied finishes enter review. Entry fees remain recorded. No automatic refund, rollover or tiebreak has been chosen.
- The $3,000 distribution is atomic and unique per tournament. If active paid members ranked by wins are approved as the top-ten rule, enable `VINA_PRIZE_POLICY=active-paid-by-wins` before the finish. Ties at tenth and fewer than ten eligible members leave settlement pending. With this policy unset, an operator can settle a confirmed winner after receiving the ten approved member IDs using `npm run tournament -- settle TOURNAMENT_ID WINNING_GUILD MEMBER1 ... MEMBER10`. The leader receives $2,000 separately. Retrying settlement cannot duplicate the credits.

## Email

Each event saves its notification in the same database transaction. Set `VINA_EMAIL_ENDPOINT` to your HTTPS delivery adapter and `VINA_EMAIL_TOKEN` to its bearer credential. The worker posts JSON with `to`, `subject`, and `text`. The adapter should return success after accepting delivery and deduplicate on the supplied Idempotency-Key. Unsent messages remain queued across restarts. Players can read their in-game inbox while email delivery is pending.
