import { describe, expect, it } from 'vitest';
import { promotionOptions } from '../src/game';
import { MetagameStore } from '../src/metagame/store';
import { GUILD_RANKS } from '../src/metagame/types';
import { newGame } from '../src/setup';

describe('Vina Chess Metagame & Rules Expansion', () => {
  it('rule amendment: Pikemen can NEVER promote to Queen', () => {
    const s = newGame();
    const options = promotionOptions(s, 'red');
    expect(options).not.toContain('queen');
    expect(options).not.toContain('king');
    expect(options).not.toContain('pikeman');
  });

  it('fresh database starts with zero mock guilds, empty inventory, and neutral territories', () => {
    const store = new MetagameStore();
    store.resetAllToFresh();

    expect(store.getGuild()).toBeNull();
    expect(store.getAllGuilds()).toHaveLength(0);
    expect(store.getUser().inventory).toHaveLength(0);
    expect(store.getUser().guildId).toBeUndefined();

    // All 32 regions start neutral / unclaimed
    const regions = store.getRegions();
    expect(regions).toHaveLength(32);
    expect(regions.every((r) => r.currentOwnerType === 'neutral')).toBe(true);
  });

  it('guild hierarchy has 12 ranks and correctly designates Elite Members (Rank 4+)', () => {
    expect(Object.keys(GUILD_RANKS)).toHaveLength(12);
    expect(GUILD_RANKS[1].isElite).toBe(false);
    expect(GUILD_RANKS[2].isElite).toBe(false);
    expect(GUILD_RANKS[3].isElite).toBe(false);

    // Rank 4 (Squad Leader) is the Elite threshold
    expect(GUILD_RANKS[4].name).toBe('Squad Leader');
    expect(GUILD_RANKS[4].isElite).toBe(true);

    // Rank 12 is King (Guild Leader)
    expect(GUILD_RANKS[12].name).toBe('King');
    expect(GUILD_RANKS[12].isElite).toBe(true);
    expect(GUILD_RANKS[12].dailyChallengesAllowed).toBe(5);
    expect(GUILD_RANKS[4].dailyChallengesAllowed).toBe(3);
  });

  it('tournament seasons enforce Phase 1, Phase 2, and Late Sign-ups Lockout', () => {
    const store = new MetagameStore();
    
    // Day 3: Phase 1 (First 7 Days)
    store.setSeasonDay(3);
    let tourney = store.getTournament();
    expect(tourney.phase).toBe('phase_1_qualification');
    expect(tourney.lateSignupsAllowed).toBe(true);

    // Day 15: Phase 2 (Days 8-28)
    store.setSeasonDay(15);
    tourney = store.getTournament();
    expect(tourney.phase).toBe('phase_2_conquest');
    expect(tourney.lateSignupsAllowed).toBe(true);

    // Day 27: Final 5 days lockout
    store.setSeasonDay(27);
    tourney = store.getTournament();
    expect(tourney.phase).toBe('season_lockout');
    expect(tourney.lateSignupsAllowed).toBe(false);

    // Initial tournament reflects the real calendar date and total days in month
    store.syncSeasonDayToToday();
    const today = store.getTournament();
    expect(today.currentDay).toBe(new Date().getDate());
    expect(today.totalDays).toBeGreaterThanOrEqual(28);
    expect(today.totalDays).toBeLessThanOrEqual(31);
  });

  it('elimination triggers when player reaches 3 consecutive losses or 10 total losses', () => {
    const store = new MetagameStore();
    const user0 = store.getUser();
    expect(user0.isEliminated).toBe(false);

    // Simulate 3 losses in a row
    store.recordMatchOutcome(false, 'reg_1');
    store.recordMatchOutcome(false, 'reg_1');
    expect(store.getUser().consecutiveLosses).toBe(2);
    expect(store.getUser().isEliminated).toBe(false);

    store.recordMatchOutcome(false, 'reg_1');
    expect(store.getUser().consecutiveLosses).toBe(3);
    expect(store.getUser().isEliminated).toBe(true);
  });

  it('guild creation, promotion, and elite tournament roster enforcement', () => {
    const store = new MetagameStore();
    store.resetAllToFresh();

    // Must own the Guild Packet to create a guild
    expect(() => store.createGuild('Iron Legion', 'IRON')).toThrowError(/Guild Packet/);

    // Deposit coins and buy the Guild Packet (30 coins, one-time)
    store.buyCoins(50);
    store.upgradeVIPTier('vip_2');

    // Create guild successfully
    const guild = store.createGuild('Iron Legion', 'IRON');
    expect(guild.name).toBe('Iron Legion');
    expect(guild.tag).toBe('IRON');
    expect(store.getGuild()).not.toBeNull();
    expect(store.getUser().isGuildLeader).toBe(true);

    // Add recruit member
    guild.members.push({
      userId: 'usr_recruit_1',
      username: 'Recruit_One',
      avatar: '🛡️',
      rankLevel: 1, // Pikeman
      isOnline: true,
      tournamentAssigned: false,
      consecutiveLosses: 0,
      totalLosses: 0,
      wins: 0,
    });

    // Rank 1 cannot be assigned to tournament roster
    expect(() => store.assignTournamentRoster('usr_recruit_1', true)).toThrowError(/Elite Members/);

    // Promote to Rank 4 (Squad Leader)
    store.promoteGuildMember('usr_recruit_1', 4);
    expect(guild.members.find((m) => m.userId === 'usr_recruit_1')?.rankLevel).toBe(4);

    // Now Rank 4 can be assigned to tournament roster!
    expect(() => store.assignTournamentRoster('usr_recruit_1', true)).not.toThrow();
    expect(guild.members.find((m) => m.userId === 'usr_recruit_1')?.tournamentAssigned).toBe(true);
  });

  it('game coins enforce $1 = 1 coin, min 20 purchase', () => {
    const store = new MetagameStore();
    expect(() => store.buyCoins(15)).toThrowError(/Minimum coin purchase is 20/);
    const balanceBefore = store.getUser().gameCoins;
    store.buyCoins(50);
    expect(store.getUser().gameCoins).toBe(balanceBefore + 50);
  });
});
