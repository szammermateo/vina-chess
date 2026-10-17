// ============================================================================
// Metagame State Store & Persistent Reactive Engine (Fresh Clean State)
// ============================================================================

import { FRESH_MAP_REGIONS } from '../server/db';
import {
  ActiveMatchMetagameHUD,
  ChatMessage,
  Continent,
  GuildData,
  GuildMember,
  GUILD_RANKS,
  InventoryItem,
  MapRegion,
  PlayerProfile,
  TournamentPhase,
  TournamentSeason,
  VIPTier,
  VIP_PLANS,
} from './types';

const FRESH_USER: PlayerProfile = {
  id: 'usr_player',
  username: 'Player',
  avatar: '♟️',
  gameCoins: 0.00,
  vipTier: 'free',
  guildId: undefined,
  guildRankLevel: undefined,
  isGuildLeader: false,
  dailyChallengesUsed: 0,
  dailyChallengesMax: 7, // Solo players get 7 challenges/day
  tournamentRegistered: false,
  tournamentType: null,
  assignedRegionId: undefined,
  wins: 0,
  consecutiveLosses: 0,
  totalLosses: 0,
  isEliminated: false,
  inventory: [],
};

export function getDaysInCurrentMonth(d = new Date()): number {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

export function getCurrentSeasonDefaults(d = new Date()): TournamentSeason {
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12
  const monthStr = month < 10 ? `0${month}` : `${month}`;
  const monthName = d.toLocaleString('en-US', { month: 'long' });
  const totalDays = new Date(year, month, 0).getDate();
  const currentDay = d.getDate();
  const lockoutStart = totalDays - 4; // last 5 days (e.g. Days 27-31 in 31-day month, Days 26-30 in 30-day month)

  let phase: TournamentPhase = 'phase_1_qualification';
  let phase1DaysLeft = 0;
  let phase2DaysLeft = 0;
  let lateSignupsAllowed = true;
  let lateSignupsNotice = '';

  if (currentDay <= 7) {
    phase = 'phase_1_qualification';
    phase1DaysLeft = 7 - currentDay;
    phase2DaysLeft = totalDays - 7;
    lateSignupsAllowed = true;
    lateSignupsNotice = 'Phase 1: Free-for-all qualification phase. Top 32 advance.';
  } else if (currentDay < lockoutStart) {
    phase = 'phase_2_conquest';
    phase1DaysLeft = 0;
    phase2DaysLeft = totalDays - currentDay;
    lateSignupsAllowed = true;
    lateSignupsNotice = `Phase 2: Base map defense & conquest. Late signups open through Day ${lockoutStart - 1}.`;
  } else {
    phase = 'season_lockout';
    phase1DaysLeft = 0;
    phase2DaysLeft = totalDays - currentDay;
    lateSignupsAllowed = false;
    lateSignupsNotice = 'Late sign-ups are CLOSED for the final 5 days. Please sign up for next month!';
  }

  return {
    id: `season_${year}_${monthStr}`,
    title: `Vina World Championship ${year} - Season ${month} (${monthName})`,
    currentDay,
    totalDays,
    phase,
    phase1DaysLeft,
    phase2DaysLeft,
    lateSignupsAllowed,
    lateSignupsNotice,
    totalSpotsFilled: 0,
    requiredSpots: 32,
    grandPrizeUSD: 1500,
    soloPrizeUSD: 200,
  };
}

const FRESH_CHAT: ChatMessage[] = [];

export class MetagameStore {
  private user: PlayerProfile;
  private guild: GuildData | null = null;
  private allGuilds: GuildData[] = [];
  private tournament: TournamentSeason;
  private regions: MapRegion[];
  private chat: ChatMessage[];
  private activeMatchHUD: ActiveMatchMetagameHUD | null = null;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.user = { ...FRESH_USER, inventory: [] };
    this.guild = null;
    this.allGuilds = [];
    this.tournament = getCurrentSeasonDefaults();
    this.regions = FRESH_MAP_REGIONS.map((r) => ({ ...r }));
    this.chat = [...FRESH_CHAT];
    this.loadFromStorage();
  }

  public resetAllToFresh() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage?.removeItem) {
        localStorage.removeItem('vina_metagame_user');
        localStorage.removeItem('vina_metagame_guild');
        localStorage.removeItem('vina_metagame_guilds_list');
        localStorage.removeItem('vina_metagame_tournament');
        localStorage.removeItem('vina_metagame_regions');
        localStorage.removeItem('vina_metagame_chat');
      }
    } catch {
      // Ignore in non-browser testing environments
    }
    this.user = { ...FRESH_USER, inventory: [] };
    this.guild = null;
    this.allGuilds = [];
    this.tournament = getCurrentSeasonDefaults();
    this.regions = FRESH_MAP_REGIONS.map((r) => ({ ...r }));
    this.chat = [...FRESH_CHAT];
    this.activeMatchHUD = null;
    this.notify();
  }

  private saveToStorage() {
    try {
      localStorage.setItem('vina_metagame_user', JSON.stringify(this.user));
      if (this.guild) {
        localStorage.setItem('vina_metagame_guild', JSON.stringify(this.guild));
      } else {
        localStorage.removeItem('vina_metagame_guild');
      }
      localStorage.setItem('vina_metagame_guilds_list', JSON.stringify(this.allGuilds));
      localStorage.setItem('vina_metagame_tournament', JSON.stringify(this.tournament));
      localStorage.setItem('vina_metagame_regions', JSON.stringify(this.regions));
      localStorage.setItem('vina_metagame_chat', JSON.stringify(this.chat.slice(-30)));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  private loadFromStorage() {
    try {
      if (typeof localStorage === 'undefined') return;
      const version = localStorage.getItem('vina_metagame_version');
      const u = localStorage.getItem('vina_metagame_user');
      // If unversioned or prior version, reset to clean state initially
      if (version !== 'v8_calendar_month_accuracy' || (u && (JSON.parse(u).id === 'usr_me' || JSON.parse(u).id === 'usr_recruit'))) {
        this.resetAllToFresh();
        localStorage.setItem('vina_metagame_version', 'v8_calendar_month_accuracy');
        return;
      }
      const g = localStorage.getItem('vina_metagame_guild');
      const gl = localStorage.getItem('vina_metagame_guilds_list');
      const t = localStorage.getItem('vina_metagame_tournament');
      const r = localStorage.getItem('vina_metagame_regions');
      const c = localStorage.getItem('vina_metagame_chat');
      if (u) {
        this.user = JSON.parse(u);
        const coinsResetKey = 'vina_coins_reset_zero_clear295';
        if (!localStorage.getItem(coinsResetKey)) {
          this.user.gameCoins = 0.00;
          localStorage.setItem(coinsResetKey, 'true');
          this.saveToStorage();
        }
      }
      if (g) this.guild = JSON.parse(g);
      if (gl) this.allGuilds = JSON.parse(gl);
      if (t) {
        const parsedT: TournamentSeason = JSON.parse(t);
        const actualDefaults = getCurrentSeasonDefaults();
        this.tournament = {
          ...actualDefaults,
          totalSpotsFilled: parsedT.totalSpotsFilled || 0,
        };
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('vina_metagame_is_simulating_day');
          }
        } catch {}
      }
      if (r) {
        const parsed: MapRegion[] = JSON.parse(r);
        // Ensure names, coordinates, and metadata reflect the reverted authentic territory names
        this.regions = parsed.map((saved) => {
          const fresh = FRESH_MAP_REGIONS.find((f) => f.id === saved.id);
          return fresh
            ? {
                ...saved,
                name: fresh.name,
                coordinates: fresh.coordinates,
                flagEmoji: fresh.flagEmoji,
                continent: fresh.continent,
                description: fresh.description,
              }
            : saved;
        });
      }
      if (c) this.chat = JSON.parse(c);
    } catch {
      // Fallback to fresh defaults
    }
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    this.saveToStorage();
    for (const l of this.listeners) l();
  }

  // --- Getters ---
  public getUser(): PlayerProfile { return this.user; }
  public getGuild(): GuildData | null { return this.guild; }
  public getAllGuilds(): GuildData[] { return this.allGuilds; }
  public getTournament(): TournamentSeason { return this.tournament; }
  public getRegions(): MapRegion[] { return this.regions; }
  public getChat(channel: 'global' | 'guild'): ChatMessage[] {
    return this.chat.filter((c) => c.channel === channel);
  }
  public getActiveMatchHUD(): ActiveMatchMetagameHUD | null { return this.activeMatchHUD; }

  // --- Guild Creation & Management ---
  public createGuild(name: string, tag: string): GuildData {
    if (!name || name.trim().length < 3) throw new Error('Guild name must be at least 3 characters.');
    if (!tag || tag.trim().length < 2 || tag.trim().length > 5) throw new Error('Guild tag must be 2-5 characters.');

    if (this.user.vipTier === 'free' || this.user.vipTier === 'vip_1') {
      throw new Error('Guild creation requires VIP 2 ($30/mo) or VIP 3 ($300/mo) subscription.');
    }

    const newGuild: GuildData = {
      id: `guild_${Date.now()}`,
      name: name.trim(),
      tag: tag.trim().toUpperCase(),
      leaderId: this.user.id,
      vipTier: this.user.vipTier,
      isImmortalVIP3: this.user.vipTier === 'vip_3',
      bannerActive: false,
      bannerUrl: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=400&q=80',
      maxCapacity: 200,
      members: [
        {
          userId: this.user.id,
          username: this.user.username,
          avatar: this.user.avatar,
          rankLevel: 12, // King (Guild Leader)
          isOnline: true,
          tournamentAssigned: true,
          consecutiveLosses: 0,
          totalLosses: 0,
          wins: 0,
        },
      ],
      treasuryCoins: 0,
      rosterSpotsCount: 1,
      baseRegionsCount: 0,
    };

    this.guild = newGuild;
    this.allGuilds.push(newGuild);
    this.user.guildId = newGuild.id;
    this.user.guildRankLevel = 12;
    this.user.isGuildLeader = true;
    this.user.dailyChallengesMax = 5; // Guild Leader gets 5/day

    this.addChatMessage('global', 'System', '🛡️', `🚩 New Guild Founded: [${newGuild.tag}] "${newGuild.name}" led by ${this.user.username}!`, true);
    this.notify();
    return newGuild;
  }

  public joinGuild(guildId: string) {
    const target = this.allGuilds.find((g) => g.id === guildId);
    if (!target) throw new Error('Guild not found.');
    if (target.members.length >= target.maxCapacity) throw new Error('Guild is at maximum capacity (200 members).');

    const member: GuildMember = {
      userId: this.user.id,
      username: this.user.username,
      avatar: this.user.avatar,
      rankLevel: 1, // Starts as Pike man
      isOnline: true,
      tournamentAssigned: false,
      consecutiveLosses: 0,
      totalLosses: 0,
      wins: 0,
    };

    target.members.push(member);
    this.guild = target;
    this.user.guildId = target.id;
    this.user.guildRankLevel = 1;
    this.user.isGuildLeader = false;
    this.user.dailyChallengesMax = 3; // Standard member gets 3 challenges/day

    this.addChatMessage('guild', 'System', '🛡️', `👋 ${this.user.username} enlisted in [${target.tag}] as Rank 1: Pike man.`, true);
    this.notify();
  }

  public leaveGuild() {
    if (!this.guild) return;
    this.guild.members = this.guild.members.filter((m) => m.userId !== this.user.id);
    this.guild = null;
    this.user.guildId = undefined;
    this.user.guildRankLevel = undefined;
    this.user.isGuildLeader = false;
    this.user.dailyChallengesMax = 7; // Reset to Solo 7/day
    this.notify();
  }

  public promoteGuildMember(targetUserId: string, newRankLevel: number) {
    if (!this.guild) throw new Error('You are not in a guild.');
    if (!this.user.isGuildLeader) throw new Error('Permission denied: Only the Guild Leader can promote players.');

    const member = this.guild.members.find((m) => m.userId === targetUserId);
    if (!member) throw new Error('Member not found in guild.');

    member.rankLevel = Math.max(1, Math.min(12, newRankLevel));
    const rankInfo = GUILD_RANKS[member.rankLevel];
    this.addChatMessage('guild', 'System', '🛡️', `🎖️ ${member.username} was promoted to Rank ${member.rankLevel}: ${rankInfo.name} (${rankInfo.vietnamese}).`, true);
    this.notify();
  }

  public assignTournamentRoster(targetUserId: string, assign: boolean) {
    if (!this.guild) throw new Error('You are not in a guild.');
    if (!this.user.isGuildLeader) throw new Error('Permission denied: Only the Guild Leader can assign roster spots.');

    const member = this.guild.members.find((m) => m.userId === targetUserId);
    if (!member) throw new Error('Member not found.');

    if (assign && member.rankLevel < 4) {
      throw new Error(`Cannot assign ${member.username}: Only Elite Members (Rank 4 / Squad Leader and above) can be assigned to tournament spots.`);
    }

    member.tournamentAssigned = assign;
    this.notify();
  }

  public activateGuildBanner() {
    if (!this.guild) throw new Error('You are not in a guild.');
    if (this.user.vipTier === 'free' || this.user.vipTier === 'vip_1') {
      throw new Error('Custom guild banners require VIP 2 ($30/mo) or above.');
    }
    if (this.user.gameCoins < 50) {
      throw new Error('Guild banners cost $50/month (50 coins). Insufficient balance.');
    }
    this.user.gameCoins -= 50;
    this.guild.bannerActive = true;
    this.addChatMessage('guild', 'System', '🛡️', `🚩 Guild War Banner renewed for $50/mo.`, true);
    this.notify();
  }

  // --- Coin Wallet & VIP ---
  public buyCoins(amountUSD: number) {
    if (amountUSD < 20) throw new Error('Minimum coin purchase is 20 coins ($20).');
    this.user.gameCoins += amountUSD;
    this.addChatMessage('global', 'System', '🌐', `💰 ${this.user.username} deposited ${amountUSD} Game Coins.`, true);
    this.saveToStorage();
    this.notify();
  }

  public resetCoins() {
    this.user.gameCoins = 0.00;
    this.saveToStorage();
    this.notify();
  }

  public upgradeVIPTier(tier: VIPTier) {
    const plan = VIP_PLANS[tier];
    if (this.user.gameCoins < plan.priceMonthly) {
      throw new Error(`Insufficient coins! ${plan.name} requires ${plan.priceMonthly} Game Coins.`);
    }
    this.user.gameCoins -= plan.priceMonthly;
    this.user.vipTier = tier;
    if (tier === 'vip_3' && this.guild) {
      this.guild.vipTier = 'vip_3';
      this.guild.isImmortalVIP3 = true;
      this.addChatMessage('global', 'System', '🌐', `✨ Guild "${this.guild.name}" has acquired VIP 3 IMMORTAL STATUS!`, true);
    }
    this.notify();
  }

  // --- Tournament Actions & Rules ---
  public setSeasonDay(day: number) {
    const totalDays = this.tournament.totalDays || getDaysInCurrentMonth();
    this.tournament.currentDay = Math.max(1, Math.min(totalDays, day));
    const lockoutStart = totalDays - 4; // last 5 days
    if (this.tournament.currentDay <= 7) {
      this.tournament.phase = 'phase_1_qualification';
      this.tournament.phase1DaysLeft = 7 - this.tournament.currentDay;
      this.tournament.phase2DaysLeft = totalDays - 7;
      this.tournament.lateSignupsAllowed = true;
      this.tournament.lateSignupsNotice = 'Phase 1: Free-for-all qualification phase. Top 32 advance.';
    } else if (this.tournament.currentDay < lockoutStart) {
      this.tournament.phase = 'phase_2_conquest';
      this.tournament.phase1DaysLeft = 0;
      this.tournament.phase2DaysLeft = totalDays - this.tournament.currentDay;
      this.tournament.lateSignupsAllowed = true;
      this.tournament.lateSignupsNotice = `Phase 2: Base map defense & conquest. Late signups open through Day ${lockoutStart - 1}.`;
    } else {
      this.tournament.phase = 'season_lockout';
      this.tournament.phase1DaysLeft = 0;
      this.tournament.phase2DaysLeft = totalDays - this.tournament.currentDay;
      this.tournament.lateSignupsAllowed = false;
      this.tournament.lateSignupsNotice = 'Late sign-ups are CLOSED for the final 5 days. Please sign up for next month!';
    }
    this.saveToStorage();
    this.notify();
  }

  public syncSeasonDayToToday() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('vina_metagame_is_simulating_day');
      }
    } catch {}
    const defaults = getCurrentSeasonDefaults();
    this.tournament = {
      ...this.tournament,
      currentDay: defaults.currentDay,
      totalDays: defaults.totalDays,
      phase: defaults.phase,
      phase1DaysLeft: defaults.phase1DaysLeft,
      phase2DaysLeft: defaults.phase2DaysLeft,
      lateSignupsAllowed: defaults.lateSignupsAllowed,
      lateSignupsNotice: defaults.lateSignupsNotice,
    };
    this.saveToStorage();
    this.notify();
  }

  public registerSoloTournament() {
    if (this.user.vipTier === 'free') {
      throw new Error('Solo tournament registration is locked for Free users. Upgrade to VIP 1 ($5/mo) first.');
    }
    if (!this.tournament.lateSignupsAllowed) {
      throw new Error('Late sign-ups are closed for the last 5 days of the month. Please sign up for next month!');
    }
    if (this.user.gameCoins < 25) {
      throw new Error('Solo tournament entry costs $25 (25 Game Coins). You need more coins.');
    }
    this.user.gameCoins -= 25;
    this.user.tournamentRegistered = true;
    this.user.tournamentType = 'solo';
    this.user.dailyChallengesMax = 7;
    this.tournament.totalSpotsFilled += 1;
    this.addChatMessage('global', 'System', '🌐', `⚔️ ${this.user.username} registered as a Solo Challenger ($25 entry fee paid).`, true);
    this.notify();
  }

  public registerGuildTournamentRoster(additionalSpots: number) {
    if (!this.guild) {
      throw new Error('You must be in a guild to register a guild roster.');
    }
    if (this.user.vipTier === 'free' || this.user.vipTier === 'vip_1') {
      throw new Error('Guild tournament registration requires VIP 2 ($30/mo) or above.');
    }
    if (!this.user.isGuildLeader) {
      throw new Error('Only the Guild Leader can register the guild roster.');
    }
    if (this.guild.rosterSpotsCount + additionalSpots > 20) {
      throw new Error('A guild can sign up for a maximum of 20 tournament spots.');
    }
    const cost = additionalSpots * 25;
    if (this.user.gameCoins < cost) {
      throw new Error(`Adding ${additionalSpots} spots costs ${cost} coins. Insufficient balance.`);
    }
    this.user.gameCoins -= cost;
    this.guild.rosterSpotsCount += additionalSpots;
    this.tournament.totalSpotsFilled = Math.min(32, this.tournament.totalSpotsFilled + additionalSpots);
    this.addChatMessage('guild', 'System', '🛡️', `Guild leader unlocked ${additionalSpots} tournament roster spots (Total spots: ${this.guild.rosterSpotsCount}).`, true);
    this.notify();
  }

  // --- Territory Challenges & Match Rules ---
  public initiateTerritoryChallenge(regionId: string): { ok: boolean; reason?: string; queue?: boolean } {
    const reg = this.regions.find((r) => r.id === regionId);
    if (!reg) return { ok: false, reason: 'Region not found.' };

    if (this.user.isEliminated) {
      return { ok: false, reason: 'You have been eliminated from owning maps, but may spectate or practice!' };
    }

    if (this.user.dailyChallengesUsed >= this.user.dailyChallengesMax) {
      return { ok: false, reason: `Daily challenge limit reached (${this.user.dailyChallengesUsed}/${this.user.dailyChallengesMax} challenges used today). Resets at midnight.` };
    }

    if (reg.currentOwnerType === 'guild' && this.guild && reg.currentOwnerName !== this.guild.name) {
      const defenderIsOnline = reg.number % 3 !== 0;
      if (!defenderIsOnline) {
        this.addChatMessage('global', 'System', '⏳', `Defenders of ${reg.name} are offline. You are placed in Queue #1 waiting for defenders.`, true);
        return { ok: true, queue: true, reason: 'Defending guild has no online members. Placed in waiting queue!' };
      }
    }

    this.user.dailyChallengesUsed += 1;
    reg.underAttack = true;
    this.activeMatchHUD = {
      region: reg,
      attackerName: this.guild ? `${this.user.username} [${this.guild.tag}]` : `${this.user.username} [Solo]`,
      defenderName: reg.currentOwnerName,
      spectatorCount: 0,
      isTournamentMatch: true,
      pausedUntil: null,
      rolexUsesLeftThisMatch: { red: 2, blue: 2 },
      vip3ImmortalActive: { red: this.guild?.isImmortalVIP3 ?? false, blue: false },
      vip3KingRevivesUsed: { red: 0, blue: 0 },
      vip3SpecialRevivesUsed: { red: 0, blue: 0 },
      swordOfJusticePending: false,
    };
    this.addChatMessage('global', 'System', '⚔️', `⚔️ BATTLE COMMENCED: ${this.user.username} challenged for ${reg.name} (${reg.continent})!`, true);
    this.notify();
    return { ok: true };
  }

  public recordMatchOutcome(won: boolean, regionId: string) {
    const reg = this.regions.find((r) => r.id === regionId);
    if (won) {
      this.user.wins = (this.user.wins || 0) + 1;
      this.user.consecutiveLosses = 0;
      if (reg) {
        if (this.guild) {
          reg.currentOwnerName = this.guild.name;
          reg.currentOwnerType = 'guild';
          this.guild.baseRegionsCount += 1;
        } else {
          reg.currentOwnerName = this.user.username;
          reg.currentOwnerType = 'solo';
        }
        reg.underAttack = false;
        reg.garrisonDefense = Math.max(300, reg.garrisonDefense + 100);
      }
      this.addChatMessage('global', 'System', '🏆', `🚩 VICTORY: ${this.user.username} conquered ${reg?.name || 'territory'}!`, true);
    } else {
      this.user.consecutiveLosses += 1;
      this.user.totalLosses += 1;
      if (reg) reg.underAttack = false;

      if (this.user.consecutiveLosses >= 3 || this.user.totalLosses >= 10) {
        this.user.isEliminated = true;
        this.user.assignedRegionId = undefined;
        this.addChatMessage('global', 'System', '☠️', `⚠️ TOURNAMENT ELIMINATION: ${this.user.username} lost 3 times in a row or 10 total. Kicked from tournament map ownership!`, true);
      } else {
        this.addChatMessage('global', 'System', '💀', `DEFENSE HELD: ${this.user.username} was repelled at ${reg?.name || 'the border'}. (Loss streak: ${this.user.consecutiveLosses}/3, Total: ${this.user.totalLosses}/10)`, true);
      }
    }
    this.activeMatchHUD = null;
    this.notify();
  }

  // --- Abilities Activation in Chess Match ---
  public useRolex(color: 'red' | 'blue'): boolean {
    const item = this.user.inventory.find((i) => i.type === 'rolex' || i.type === 'golden_rolex');
    if (!item || item.remainingUses <= 0) {
      alert('You have no remaining Rolex uses in your inventory!');
      return false;
    }
    if (!this.activeMatchHUD) return false;
    if (this.activeMatchHUD.rolexUsesLeftThisMatch[color] <= 0) {
      alert('Max 2 Rolex pauses allowed per game!');
      return false;
    }
    item.remainingUses -= 1;
    this.activeMatchHUD.rolexUsesLeftThisMatch[color] -= 1;
    const pauseMs = 10 * 60 * 1000;
    this.activeMatchHUD.pausedUntil = Date.now() + pauseMs;
    this.notify();
    return true;
  }

  public resumeGame() {
    if (this.activeMatchHUD) {
      this.activeMatchHUD.pausedUntil = null;
      this.notify();
    }
  }

  public useHolyGrail(): boolean {
    const item = this.user.inventory.find((i) => i.type === 'holy_grail');
    if (!item || item.remainingUses <= 0) {
      alert('You do not own the Holy Grail or have 0 uses remaining!');
      return false;
    }
    item.remainingUses -= 1;
    this.notify();
    return true;
  }

  public useRingOfRichard(): boolean {
    const item = this.user.inventory.find((i) => i.type === 'ring_of_richard');
    if (!item || item.remainingUses <= 0) {
      alert('You do not own the Ring of Richard the Lion Hearted!');
      return false;
    }
    item.remainingUses -= 1;
    this.notify();
    return true;
  }

  public useSwordOfJustice(): boolean {
    const item = this.user.inventory.find((i) => i.type === 'sword_of_justice');
    if (!item || item.remainingUses <= 0) {
      alert('You do not own the Sword of Justice!');
      return false;
    }
    item.remainingUses -= 1;
    if (this.activeMatchHUD) {
      this.activeMatchHUD.swordOfJusticePending = true;
    }
    this.notify();
    return true;
  }

  // --- Shop & Cashout via Webmaster ---
  public buyItem(type: string) {
    const shopPrices: Record<string, { price: number; name: string; icon: string; desc: string }> = {
      rolex: { price: 20, name: 'Rolex Watch', icon: '⌚', desc: 'Pauses game 10m (max 30 uses overall, max 2/game)' },
      golden_rolex: { price: 75, name: 'Golden Rolex', icon: '👑⌚', desc: 'Ally buff or 200 pauses' },
      holy_grail: { price: 45, name: 'Holy Grail', icon: '🏆', desc: 'Revives Queen, General, or Healer' },
      ring_of_richard: { price: 50, name: 'Ring of Richard the Lion Hearted', icon: '💍', desc: 'King summons Queen adjacent' },
      sword_of_justice: { price: 60, name: 'Sword of Justice', icon: '🗡️', desc: 'Queen takes down up to 2 targets per turn' },
    };

    const info = shopPrices[type];
    if (!info) return;
    if (this.user.gameCoins < info.price) {
      throw new Error(`Insufficient coins! Item costs $${info.price} (${info.price} Game Coins). Deposit coins first.`);
    }

    this.user.gameCoins -= info.price;
    const existing = this.user.inventory.find((i) => i.type === type);
    if (existing) {
      existing.remainingUses = Math.min(20, existing.remainingUses + 20);
    } else {
      this.user.inventory.push({
        id: `inv_${Date.now()}_${type}`,
        type: type as any,
        name: info.name,
        priceUSD: info.price,
        remainingUses: 20,
        maxUses: 20,
        description: info.desc,
        icon: info.icon,
        isTradable: true,
        isRedeemable: true,
      });
    }

    this.addChatMessage('global', 'System', '🛍️', `${this.user.username} acquired ${info.name} (20 uses).`, true);
    this.notify();
  }

  public requestWebmasterCashout(itemId: string, paymentMethod: string, paymentDetails: string): string {
    const item = this.user.inventory.find((i) => i.id === itemId);
    if (!item) throw new Error('Item not found in inventory.');
    const refundUSD = (item.priceUSD * (item.remainingUses / item.maxUses)).toFixed(2);
    item.remainingUses = 0;
    this.addChatMessage('global', 'System', '🏦', `Cashout request submitted: $${refundUSD} USD via ${paymentMethod} sent to Webmaster queue.`, true);
    this.notify();
    return `Ticket #WMO-${Math.floor(Math.random() * 899999 + 100000)}: $${refundUSD} USD requested via ${paymentMethod}. Webmaster review dispatched.`;
  }

  // --- Spectating & Chat ---
  public addChatMessage(channel: 'global' | 'guild', sender: string, senderAvatar: string, text: string, isSystem = false) {
    const msg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      channel,
      sender,
      senderAvatar,
      rankBadge: isSystem ? '⚙️' : this.user.isGuildLeader ? '👑12' : this.guild ? '🛡️' : '♟️',
      vipTier: this.user.vipTier,
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isSystem,
    };
    this.chat.push(msg);
    if (this.chat.length > 50) this.chat.shift();
    this.notify();
  }

  public sendSpectatorGift(targetName: string, giftName: string, cost: number) {
    if (this.user.gameCoins < cost) {
      throw new Error(`Insufficient coins! Sending ${giftName} costs ${cost} coins.`);
    }
    this.user.gameCoins -= cost;
    this.addChatMessage('global', 'Spectator', '👀', `🎁 ${this.user.username} showered ${targetName} with a ${giftName} (${cost} coins)! ✨`, true);
    this.notify();
  }
}

// Global singleton instance
export const metagame = new MetagameStore();
