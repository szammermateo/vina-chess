// ============================================================================
// Server API Router & Endpoint Handlers (Supabase + Local Fallback)
// ============================================================================

import { supabase } from '../lib/supabase';
import { Continent, GuildMember, MapRegion, VIPTier } from '../metagame/types';
import { db, DBGuild, DBUser } from './db';

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: string;
}

function success<T>(data: T): ApiResponse<T> {
  return { success: true, data, timestamp: new Date().toISOString() };
}

function failure<T>(error: string): ApiResponse<T> {
  return { success: false, error, timestamp: new Date().toISOString() };
}

function mapGuildRow(row: any, members: GuildMember[] = []): DBGuild {
  return {
    id: row.id,
    name: row.name,
    tag: row.tag,
    leaderId: row.leader_id,
    vipTier: row.vip_tier as VIPTier,
    isImmortalVIP3: Boolean(row.is_vip3_immortal),
    bannerActive: Boolean(row.banner_active),
    bannerUrl: row.banner_url ?? '',
    maxCapacity: Number(row.max_capacity ?? 200),
    members,
    treasuryCoins: Number(row.treasury_coins ?? 0),
    rosterSpotsCount: Number(row.roster_spots_count ?? 1),
    baseRegionsCount: Number(row.base_regions_count ?? 0),
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

function mapMemberRow(m: any, profile?: { username?: string; avatar?: string }): GuildMember {
  return {
    userId: m.user_id,
    username: profile?.username ?? m.users?.username ?? 'Player',
    avatar: profile?.avatar ?? m.users?.avatar ?? '♟️',
    rankLevel: Number(m.rank_level ?? 1),
    isOnline: Boolean(m.is_online),
    tournamentAssigned: Boolean(m.tournament_assigned),
    consecutiveLosses: Number(m.consecutive_losses ?? 0),
    totalLosses: Number(m.total_losses ?? 0),
    wins: Number(m.wins ?? 0),
  };
}

function mapRegionRow(reg: any, ownership?: any): MapRegion {
  return {
    id: reg.id,
    number: Number(reg.region_number),
    name: reg.name,
    continent: reg.continent as Continent,
    strategicValue: Number(reg.strategic_value ?? 100),
    coordinates: { x: Number(reg.coord_x), y: Number(reg.coord_y) },
    flagEmoji: reg.flag_emoji,
    description: reg.description,
    baseOwnerGuildId: ownership?.owner_guild_id ?? undefined,
    currentOwnerName: ownership?.owner_name ?? 'Unclaimed Territory',
    currentOwnerType: (ownership?.owner_type ?? 'neutral') as MapRegion['currentOwnerType'],
    isBaseMap: Boolean(ownership?.is_base_map),
    garrisonDefense: Number(ownership?.defense_garrison ?? 100),
    underAttack: Boolean(ownership?.under_attack),
  };
}

export const api = {
  // --- Guild Endpoints ---
  async listGuilds(): Promise<ApiResponse<DBGuild[]>> {
    if (supabase) {
      const { data: guildRows, error } = await supabase
        .from('guilds')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) return failure(error.message);

      const { data: memberRows } = await supabase.from('guild_members').select('*');
      const memberIds = Array.from(new Set((memberRows ?? []).map((m) => m.user_id)));
      const { data: profiles } = memberIds.length
        ? await supabase.from('public_profiles').select('id, username, avatar').in('id', memberIds)
        : { data: [] };
      const profileMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));

      const byGuild = new Map<string, GuildMember[]>();
      for (const m of memberRows ?? []) {
        const list = byGuild.get(m.guild_id) ?? [];
        list.push(mapMemberRow(m, profileMap.get(m.user_id)));
        byGuild.set(m.guild_id, list);
      }
      return success((guildRows ?? []).map((g) => mapGuildRow(g, byGuild.get(g.id) ?? [])));
    }
    return success(db.listGuilds());
  },

  async getGuildById(id: string): Promise<ApiResponse<DBGuild | null>> {
    if (supabase) {
      const { data: g, error } = await supabase.from('guilds').select('*').eq('id', id).maybeSingle();
      if (error) return failure(error.message);
      if (!g) return success(null);

      const { data: memberRows } = await supabase
        .from('guild_members')
        .select('*')
        .eq('guild_id', id);
      const memberIds = Array.from(new Set((memberRows ?? []).map((m) => m.user_id)));
      const { data: profiles } = memberIds.length
        ? await supabase.from('public_profiles').select('id, username, avatar').in('id', memberIds)
        : { data: [] };
      const profileMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));

      return success(mapGuildRow(g, (memberRows ?? []).map((m) => mapMemberRow(m, profileMap.get(m.user_id)))));
    }
    return success(db.getGuild(id) || null);
  },

  async createGuild(params: { name: string; tag: string; leaderId: string; vipTier?: VIPTier }): Promise<ApiResponse<DBGuild>> {
    if (!params.name || params.name.trim().length < 3) {
      return failure('Guild name must be at least 3 characters.');
    }
    if (!params.tag || params.tag.trim().length < 2 || params.tag.trim().length > 5) {
      return failure('Guild tag must be between 2 and 5 characters.');
    }

    if (supabase) {
      const id = `guild_${Date.now()}`;
      const vipTier = params.vipTier || 'vip_2';
      const { data, error } = await supabase
        .from('guilds')
        .insert({
          id,
          name: params.name.trim(),
          tag: params.tag.trim().toUpperCase(),
          leader_id: params.leaderId,
          vip_tier: vipTier,
          is_vip3_immortal: vipTier === 'vip_3',
        })
        .select()
        .single();
      if (error) return failure(error.message);
      return success(mapGuildRow(data));
    }

    const created = db.createGuild(params);
    return success(created);
  },

  // --- Map & Region Endpoints ---
  async getRegions(): Promise<ApiResponse<MapRegion[]>> {
    if (supabase) {
      const { data: regionRows, error } = await supabase
        .from('map_regions')
        .select('*')
        .order('region_number', { ascending: true });
      if (error) return failure(error.message);

      const { data: ownershipRows } = await supabase
        .from('tournament_region_ownership')
        .select('*')
        .eq('tournament_id', 'season_active');

      const ownershipMap = new Map((ownershipRows ?? []).map((o) => [o.region_id, o]));
      return success((regionRows ?? []).map((r) => mapRegionRow(r, ownershipMap.get(r.id))));
    }
    return success(db.getRegions());
  },

  async getRegionById(id: string): Promise<ApiResponse<MapRegion | null>> {
    if (supabase) {
      const { data: reg, error } = await supabase.from('map_regions').select('*').eq('id', id).maybeSingle();
      if (error) return failure(error.message);
      if (!reg) return success(null);

      const { data: ownership } = await supabase
        .from('tournament_region_ownership')
        .select('*')
        .eq('tournament_id', 'season_active')
        .eq('region_id', id)
        .maybeSingle();

      return success(mapRegionRow(reg, ownership));
    }
    return success(db.regions.get(id) || null);
  },

  // --- Users & Profiles ---
  async getUser(id: string): Promise<ApiResponse<DBUser | null>> {
    if (supabase) {
      const { data: u, error } = await supabase.from('users').select('*').eq('id', id).maybeSingle();
      if (error) return failure(error.message);
      if (!u) return success(null);

      const { data: wallet } = await supabase.from('wallets').select('game_coins').eq('user_id', id).maybeSingle();
      const { data: member } = await supabase.from('guild_members').select('guild_id, rank_level').eq('user_id', id).maybeSingle();
      const { data: items } = await supabase.from('user_item_inventory').select('*').eq('user_id', id);

      const dbUser: DBUser = {
        id: u.id,
        username: u.username,
        email: u.email ?? undefined,
        avatar: u.avatar,
        gameCoins: Number(wallet?.game_coins ?? 0),
        vipTier: u.vip_tier as VIPTier,
        guildId: member?.guild_id ?? undefined,
        guildRankLevel: member?.rank_level ?? undefined,
        isGuildLeader: Number(member?.rank_level ?? 0) === 12,
        dailyChallengesUsed: Number(u.daily_challenges_used ?? 0),
        dailyChallengesMax: Number(u.daily_challenges_max ?? 7),
        tournamentRegistered: false,
        tournamentType: null,
        wins: Number(u.wins ?? 0),
        consecutiveLosses: Number(u.consecutive_losses ?? 0),
        totalLosses: Number(u.total_losses ?? 0),
        isEliminated: Boolean(u.is_eliminated),
        inventory: (items ?? []).map((inv) => ({
          id: inv.id,
          type: inv.item_type,
          name: inv.name || inv.item_type,
          priceUSD: Number(inv.unit_price_usd),
          remainingUses: Number(inv.remaining_uses),
          maxUses: Number(inv.max_uses),
          description: inv.description ?? '',
          icon: inv.icon ?? '⚔️',
          isTradable: Boolean(inv.is_tradable),
          isRedeemable: Boolean(inv.is_redeemable),
        })),
        createdAt: u.created_at,
      };
      return success(dbUser);
    }
    return success(db.getUser(id) || null);
  },

  async createUser(userData: Partial<DBUser>): Promise<ApiResponse<DBUser>> {
    if (supabase) {
      const id = userData.id || `usr_${Date.now()}`;
      const { data, error } = await supabase
        .from('users')
        .upsert({
          id,
          username: userData.username || 'Player',
          email: userData.email ?? null,
          avatar: userData.avatar || '♟️',
          vip_tier: userData.vipTier || 'free',
          wins: userData.wins || 0,
        })
        .select()
        .single();
      if (error) return failure(error.message);

      await supabase.from('wallets').upsert({
        user_id: id,
        game_coins: userData.gameCoins ?? 0,
      });

      return success({
        id: data.id,
        username: data.username,
        email: data.email ?? undefined,
        avatar: data.avatar,
        gameCoins: userData.gameCoins ?? 0,
        vipTier: data.vip_tier as VIPTier,
        isGuildLeader: false,
        dailyChallengesUsed: 0,
        dailyChallengesMax: 7,
        tournamentRegistered: false,
        tournamentType: null,
        wins: Number(data.wins ?? 0),
        consecutiveLosses: 0,
        totalLosses: 0,
        isEliminated: false,
        inventory: [],
        createdAt: data.created_at,
      });
    }
    return success(db.createUser(userData));
  },

  // --- Reset Database Endpoint ---
  async resetDatabase(): Promise<ApiResponse<{ cleared: boolean }>> {
    db.clearAll();
    return success({ cleared: true });
  },
};
