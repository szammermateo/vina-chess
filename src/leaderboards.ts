export type LeaderboardKind = 'personal' | 'clan';
export type LeaderboardSort = 'wins' | 'elo';
export interface LeaderboardEntry {
  id: string;
  rank: number;
  name: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
}
export interface LeaderboardQuery {
  kind: LeaderboardKind;
  sort: LeaderboardSort;
  page: number;
  pageSize: number;
  signal: AbortSignal;
}
export interface LeaderboardPage { entries: LeaderboardEntry[]; total: number }
/** The backend owns ranking, tie-breaking and totals. No local match results are submitted. */
export type LeaderboardSource = (query: LeaderboardQuery) => Promise<LeaderboardPage>;
export const emptyLeaderboardSource: LeaderboardSource = async () => ({ entries: [], total: 0 });

// Replace this source with your API adapter when the backend is available.
export const leaderboardSource: LeaderboardSource = emptyLeaderboardSource;
