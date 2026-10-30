# Leaderboard integration

The frontend is ready; no endpoint, database, Elo calculation, or match submission is connected. Open **Realm Codex → Leaderboards**. Personal Elo and Clan Elo are separate datasets; the default order is most wins, with highest Elo also selectable.

Replace `leaderboardSource` in `src/leaderboards.ts` with your async API adapter, or inject a `LeaderboardSource` into `mountLeaderboards(root, source)`.

Request: `{ kind: 'personal' | 'clan', sort: 'wins' | 'elo', page: number, pageSize: number, signal: AbortSignal }`. Pages are one-based, currently 20 entries each. Pass the signal to fetch to cancel outdated requests.

Response: `{ entries: LeaderboardEntry[], total: number }`. Each entry contains `{ id, rank, name, elo, wins, losses, draws }`. Numbers must be finite; record counts and ranks are nonnegative integers (rank starts at 1). `total` is the total number of entries in the selected dataset, not the current page size.

The backend must calculate global ranks, sort the entire dataset, break ties consistently, then paginate. Rows are displayed in response order and preserve server ranks. Personal names are usernames; clan names are clan display names. Names are rendered as text, never HTML.

The UI handles loading, empty results, errors with retry, pagination, switching datasets, and cancellation on navigation. Local and AI games do not write to these rankings. Use authoritative backend match results when adding ranked play.
