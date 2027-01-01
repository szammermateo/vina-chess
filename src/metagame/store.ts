// ============================================================================
// Metagame State Store & Persistent Reactive Engine (Fresh Clean State)
// ============================================================================

import { supabase } from '../lib/supabase';
import { api } from '../server/api';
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
    const rolex = this.user.inventory.find((item) => item.type === 'rolex' || item.type === 'golden_rolex');
    const companion = this.user.inventory.find((item) => item !== rolex);
    const retained = rolex ? [rolex, ...(companion ? [companion] : [])] : [];
    for (const item of this.user.inventory) {
      if (!retained.includes(item)) this.user.gameCoins += item.priceUSD * Math.min(1, Math.max(0, item.remainingUses / (item.maxUses || 1)));
    }
    this.user.inventory = retained;
    this.saveToStorage();
    if (typeof window !== 'undefined' && supabase) {
      void this.hydrateFromSupabase();
    }
  }

  public isSupabaseConnected(): boolean {
    return Boolean(supabase);
  }

  private rankLevelToEnum(level: number): string {
    const map: Record<number, string> = {
      1: 'pikeman',
      2: 'swordman',
      3: 'knight',
      4: 'squad_leader',
      5: 'royal_guard',
      6: 'lieutenant',
      7: 'captain',
      8: 'brigadier',
      9: 'general',
      10: 'marshal',
      11: 'governor',
      12: 'king',
    };
    return map[level] ?? 'pikeman';
  }

  private isAuthenticatedUserId(id: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  }

  private runSupabaseSync(task: () => Promise<void>) {
    if (!supabase || !this.isAuthenticatedUserId(this.user.id)) return;
    void task().catch((err) => {
      console.warn('[Supabase sync skipped]', err?.message ?? err);
    });
  }

  public async hydrateFromSupabase(): Promise<void> {
    if (!supabase) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const authUser = sessionData?.session?.user ?? null;

      if (!authUser) {
        const regionsRes = await api.getRegions();
        if (regionsRes.success && regionsRes.data && regionsRes.data.length > 0) {
          this.regions = regionsRes.data;
          this.notify();
        }
        return;
      }

      this.user.id = authUser.id;
      const [userRes, guildsRes, regionsRes, chatRes] = await Promise.all([
        api.getUser(authUser.id),
        api.listGuilds(),
        api.getRegions(),
        supabase.from('chat_messages').select('*').order('created_at', { ascending: true }).limit(50),
      ]);

      if (userRes.success && userRes.data) {
        this.user = {
          ...this.user,
          ...userRes.data,
        };
      }

      if (guildsRes.success && guildsRes.data) {
        this.allGuilds = guildsRes.data;
        if (this.user.guildId) {
          this.guild = this.allGuilds.find((g) => g.id === this.user.guildId) ?? null;
        }
      }

      if (regionsRes.success && regionsRes.data && regionsRes.data.length > 0) {
        this.regions = regionsRes.data;
      }

      if (!chatRes.error && chatRes.data && chatRes.data.length > 0) {
        this.chat = chatRes.data.map((row: any) => ({
          id: row.id,
          channel: row.channel === 'guild' ? 'guild' : 'global',
          sender: row.sender_name,
          senderAvatar: row.sender_avatar ?? '♟️',
          rankBadge: row.rank_badge ?? undefined,
          vipTier: row.vip_tier ?? undefined,
          text: row.message_text,
          timestamp: row.created_at
            ? new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : '',
          isSystem: Boolean(row.is_system),
        }));
      }

      this.saveToStorage();
      this.notify();
    } catch (err: any) {
      console.warn('[Supabase hydrate failed]', err?.message ?? err);
    }
  }

  private syncUserAndWalletToSupabase() {
    const u = this.user;
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('users').upsert({
        id: u.id,
        username: u.username,
        avatar: u.avatar,
        vip_tier: u.vipTier,
        wins: u.wins,
        consecutive_losses: u.consecutiveLosses,
        total_losses: u.totalLosses,
        is_eliminated: u.isEliminated,
        daily_challenges_used: u.dailyChallengesUsed,
        daily_challenges_max: u.dailyChallengesMax,
      });
        await supabase.from('wallets').upsert({
          user_id: u.id,
          game_coins: u.gameCoins,
        });
      });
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
      throw new Error('Guild creation requires the Guild Packet (30 Coins, one-time) or the 1-Year Immortal Packet (300 Coins).');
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
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('guilds').upsert({
        id: newGuild.id,
        name: newGuild.name,
        tag: newGuild.tag,
        leader_id: newGuild.leaderId,
        vip_tier: newGuild.vipTier,
        is_vip3_immortal: newGuild.isImmortalVIP3,
        banner_url: newGuild.bannerUrl,
        banner_active: newGuild.bannerActive,
        max_capacity: newGuild.maxCapacity,
        treasury_coins: newGuild.treasuryCoins,
        roster_spots_count: newGuild.rosterSpotsCount,
        base_regions_count: newGuild.baseRegionsCount,
      });
      await supabase.from('guild_members').upsert({
        guild_id: newGuild.id,
        user_id: this.user.id,
        rank: this.rankLevelToEnum(12),
        rank_level: 12,
        is_online: true,
        tournament_assigned: true,
      });
    });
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
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('guild_members').upsert({
        guild_id: target.id,
        user_id: this.user.id,
        rank: 'pikeman',
        rank_level: 1,
        is_online: true,
        tournament_assigned: false,
      });
    });
    this.notify();
  }

  public leaveGuild() {
    if (!this.guild) return;
    const oldGuildId = this.guild.id;
    this.guild.members = this.guild.members.filter((m) => m.userId !== this.user.id);
    this.guild = null;
    this.user.guildId = undefined;
    this.user.guildRankLevel = undefined;
    this.user.isGuildLeader = false;
    this.user.dailyChallengesMax = 7; // Reset to Solo 7/day
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('guild_members').delete().eq('guild_id', oldGuildId).eq('user_id', this.user.id);
    });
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
    const guildId = this.guild.id;
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase
        .from('guild_members')
        .update({ rank_level: member.rankLevel, rank: this.rankLevelToEnum(member.rankLevel) })
        .eq('guild_id', guildId)
        .eq('user_id', targetUserId);
    });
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
    const guildId = this.guild.id;
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase
        .from('guild_members')
        .update({ tournament_assigned: assign })
        .eq('guild_id', guildId)
        .eq('user_id', targetUserId);
    });
    this.notify();
  }

  public activateGuildBanner() {
    if (!this.guild) throw new Error('You are not in a guild.');
    if (this.user.vipTier === 'free' || this.user.vipTier === 'vip_1') {
      throw new Error('Custom guild banners require the Guild Packet (30 Coins) or the 1-Year Immortal Packet.');
    }
    if (this.user.gameCoins < 50) {
      throw new Error('Guild banners cost $50/month (50 coins). Insufficient balance.');
    }
    this.user.gameCoins -= 50;
    this.guild.bannerActive = true;
    this.addChatMessage('guild', 'System', '🛡️', `🚩 Guild War Banner renewed for $50/mo.`, true);
    const guildId = this.guild.id;
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('guilds').update({ banner_active: true }).eq('id', guildId);
      await supabase.from('coin_transactions').insert({
        user_id: this.user.id,
        amount: -50,
        transaction_type: 'banner_renewal',
        description: 'Guild War Banner ($50/mo)',
      });
    });
    this.notify();
  }

  // --- Coin Wallet & VIP ---
  public buyCoins(amountUSD: number) {
    if (amountUSD < 20) throw new Error('Minimum coin purchase is 20 coins ($20).');
    this.user.gameCoins += amountUSD;
    this.addChatMessage('global', 'System', '🌐', `💰 ${this.user.username} deposited ${amountUSD} Game Coins.`, true);
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('coin_transactions').insert({
        user_id: this.user.id,
        amount: amountUSD,
        transaction_type: 'purchase',
        description: `Deposited ${amountUSD} Game Coins`,
      });
    });
    this.saveToStorage();
    this.notify();
  }

  public resetCoins() {
    this.user.gameCoins = 0.00;
    this.syncUserAndWalletToSupabase();
    this.saveToStorage();
    this.notify();
  }

  public upgradeVIPTier(tier: VIPTier) {
    const plan = VIP_PLANS[tier];
    if (this.user.gameCoins < plan.price) {
      throw new Error(`Insufficient coins! ${plan.name} requires ${plan.price} Game Coins.`);
    }
    this.user.gameCoins -= plan.price;
    this.user.vipTier = tier;
    if (tier === 'vip_3' && this.guild) {
      this.guild.vipTier = 'vip_3';
      this.guild.isImmortalVIP3 = true;
      this.addChatMessage('global', 'System', '🌐', `✨ Guild "${this.guild.name}" has acquired the 1-Year Immortal Packet!`, true);
    }
    this.syncUserAndWalletToSupabase();
    const guildId = this.guild?.id;
    // Guild Packet is a permanent one-time unlock; the Immortal Packet lasts one year.
    let expiresAt: string | null = null;
    if (plan.billing === 'yearly_coins') {
      const expiry = new Date();
      expiry.setFullYear(expiry.getFullYear() + 1);
      expiresAt = expiry.toISOString();
    }
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('user_vip_subscriptions').insert({
        user_id: this.user.id,
        tier,
        monthly_cost: plan.price,
        expires_at: expiresAt,
        auto_renew: plan.billing === 'monthly_usd',
        is_active: true,
      });
      await supabase.from('coin_transactions').insert({
        user_id: this.user.id,
        amount: -plan.price,
        transaction_type: 'vip_upgrade',
        description: `Purchased ${plan.name}`,
      });
      if (tier === 'vip_3' && guildId) {
        await supabase.from('guilds').update({ vip_tier: 'vip_3', is_vip3_immortal: true }).eq('id', guildId);
      }
    });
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
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('tournament_registrations').upsert({
        tournament_id: 'season_active',
        user_id: this.user.id,
        reg_type: 'solo',
        is_guild_spot: false,
      });
      await supabase.from('coin_transactions').insert({
        user_id: this.user.id,
        amount: -25,
        transaction_type: 'tournament_entry',
        description: 'Solo tournament entry',
      });
    });
    this.notify();
  }

  public registerGuildTournamentRoster(additionalSpots: number) {
    if (!this.guild) {
      throw new Error('You must be in a guild to register a guild roster.');
    }
    if (this.user.vipTier === 'free' || this.user.vipTier === 'vip_1') {
      throw new Error('Guild tournament registration requires the Guild Packet (30 Coins) or the 1-Year Immortal Packet.');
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
    const guildId = this.guild.id;
    const spotsCount = this.guild.rosterSpotsCount;
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('guilds').update({ roster_spots_count: spotsCount }).eq('id', guildId);
      await supabase.from('coin_transactions').insert({
        user_id: this.user.id,
        amount: -cost,
        transaction_type: 'guild_entry',
        description: `Unlocked ${additionalSpots} guild tournament spots`,
      });
    });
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
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase
        .from('tournament_region_ownership')
        .update({ under_attack: true })
        .eq('tournament_id', 'season_active')
        .eq('region_id', reg.id);
    });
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
    this.syncUserAndWalletToSupabase();
    if (reg) {
      const guildId = this.guild?.id ?? null;
      this.runSupabaseSync(async () => {
        if (!supabase) return;
        await supabase
          .from('tournament_region_ownership')
          .update({
            owner_user_id: won ? this.user.id : undefined,
            owner_guild_id: won ? guildId : undefined,
            owner_name: reg.currentOwnerName,
            owner_type: reg.currentOwnerType,
            defense_garrison: reg.garrisonDefense,
            under_attack: false,
          })
          .eq('tournament_id', 'season_active')
          .eq('region_id', reg.id);
      });
    }
    this.notify();
  }

  // --- Abilities Activation in Chess Match ---
  private syncInventoryItemUses(item: InventoryItem) {
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase
        .from('user_item_inventory')
        .update({ remaining_uses: item.remainingUses })
        .eq('id', item.id);
    });
  }

  public useRolex(color: 'red' | 'blue'): boolean {
    const item = this.user.inventory.find((i) => (i.type === 'rolex' || i.type === 'golden_rolex') && i.remainingUses > 0);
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
    this.syncInventoryItemUses(item);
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
    this.syncInventoryItemUses(item);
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
    this.syncInventoryItemUses(item);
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
    this.syncInventoryItemUses(item);
    this.notify();
    return true;
  }

  // --- Shop & Cashout via Webmaster ---
  public canUseQueenBeforeKing(ranked: boolean): boolean {
    return !ranked && this.user.inventory.length === 2 &&
      this.user.inventory.some((item) => (item.type === 'rolex' || item.type === 'golden_rolex') && item.remainingUses > 0) &&
      this.user.inventory.some((item) => item.type === 'queen_before_king' && item.remainingUses > 0);
  }

  public activateQueenBeforeKing(ranked: boolean): void {
    if (!this.canUseQueenBeforeKing(ranked)) throw new Error('Queen Before King requires a Rolex and is available only in non-ranked matches.');
    this.user.inventory.find((item) => item.type === 'queen_before_king')!.remainingUses -= 1;
    this.notify();
  }

  public buyItem(type: string) {
    const shopPrices: Record<string, { price: number; name: string; icon: string; desc: string }> = {
      queen_before_king: { price: 60, name: 'Queen Before King', icon: '♛', desc: 'Non-ranked only. Requires Rolex. Protects your King while your Queen lives; one use per match.' },
      rolex: { price: 20, name: 'Rolex Watch', icon: '⌚', desc: 'Pauses game 10m (max 30 uses overall, max 2/game)' },
      golden_rolex: { price: 75, name: 'Golden Rolex', icon: '👑⌚', desc: 'Ally buff or 200 pauses' },
      holy_grail: { price: 45, name: 'Holy Grail', icon: '🏆', desc: 'Revives Queen, General, or Healer' },
      ring_of_richard: { price: 50, name: 'Ring of Richard the Lion Hearted', icon: '💍', desc: 'King summons Queen adjacent' },
      sword_of_justice: { price: 60, name: 'Sword of Justice', icon: '🗡️', desc: 'Queen takes down up to 2 targets per turn' },
    };

    const info = shopPrices[type];
    if (!info) return;
    if (this.user.gameCoins < info.price) {
      throw new Error(`Insufficient coins! Item costs ${info.price} Game Coins. Deposit coins first.`);
    }

    const existing = this.user.inventory.find((i) => i.type === type);
    if (!existing) {
      if (this.user.inventory.length >= 2) throw new Error('You can hold at most two items.');
      const hasRolex = this.user.inventory.some((item) => item.type === 'rolex' || item.type === 'golden_rolex');
      if (!hasRolex && type !== 'rolex' && type !== 'golden_rolex') throw new Error('Acquire a Rolex first.');
    }
    if (existing && existing.remainingUses >= existing.maxUses) throw new Error('This item already has its maximum uses.');
    this.user.gameCoins -= info.price;
    let syncedItem: InventoryItem;
    if (existing) {
      existing.remainingUses = Math.min(20, existing.remainingUses + 20);
      syncedItem = existing;
    } else {
      syncedItem = {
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
      };
      this.user.inventory.push(syncedItem);
    }

    this.addChatMessage('global', 'System', '🛍️', `${this.user.username} acquired ${info.name} (20 uses).`, true);
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('user_item_inventory').upsert({
        id: syncedItem.id,
        user_id: this.user.id,
        item_type: syncedItem.type,
        name: syncedItem.name,
        remaining_uses: syncedItem.remainingUses,
        max_uses: syncedItem.maxUses,
        unit_price_usd: syncedItem.priceUSD,
        description: syncedItem.description,
        icon: syncedItem.icon,
      });
      await supabase.from('coin_transactions').insert({
        user_id: this.user.id,
        amount: -info.price,
        transaction_type: 'gift_buy',
        description: `Purchased ${info.name}`,
      });
    });
    this.notify();
  }

  public requestWebmasterCashout(itemId: string, paymentMethod: string, paymentDetails: string): string {
    const item = this.user.inventory.find((i) => i.id === itemId);
    if (!item) throw new Error('Item not found in inventory.');
    const refundUSD = (item.priceUSD * (item.remainingUses / item.maxUses)).toFixed(2);
    const remainingBeforeCashout = item.remainingUses;
    item.remainingUses = 0;
    this.addChatMessage('global', 'System', '🏦', `Cashout request submitted: $${refundUSD} USD via ${paymentMethod} sent to Webmaster queue.`, true);
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('user_item_inventory').update({ remaining_uses: 0 }).eq('id', item.id);
      await supabase.from('webmaster_cashout_requests').insert({
        user_id: this.user.id,
        inventory_item_id: item.id,
        item_type: item.type,
        remaining_uses: remainingBeforeCashout,
        requested_amount_usd: Number(refundUSD),
        payment_method: paymentMethod,
        payment_details: paymentDetails,
      });
    });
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
    const guildId = channel === 'guild' ? (this.guild?.id ?? null) : null;
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('chat_messages').insert({
        id: msg.id,
        lobby_id: channel === 'global' ? 'lobby_global' : null,
        channel,
        guild_id: guildId,
        user_id: isSystem ? null : this.user.id,
        sender_name: sender,
        sender_avatar: senderAvatar,
        rank_badge: msg.rankBadge ?? null,
        vip_tier: msg.vipTier ?? null,
        message_text: text,
        is_system: isSystem,
      });
    });
    this.notify();
  }

  public sendSpectatorGift(targetName: string, giftName: string, cost: number) {
    if (this.user.gameCoins < cost) {
      throw new Error(`Insufficient coins! Sending ${giftName} costs ${cost} coins.`);
    }
    this.user.gameCoins -= cost;
    this.addChatMessage('global', 'Spectator', '👀', `🎁 ${this.user.username} showered ${targetName} with a ${giftName} (${cost} coins)! ✨`, true);
    this.syncUserAndWalletToSupabase();
    this.runSupabaseSync(async () => {
      if (!supabase) return;
      await supabase.from('match_spectator_gifts').insert({
        sender_user_id: this.user.id,
        target_player_name: targetName,
        gift_name: giftName,
        coin_cost: cost,
      });
    });
    this.notify();
  }
}

// Global singleton instance
export const metagame = new MetagameStore();
