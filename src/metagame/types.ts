// ============================================================================
// Vina Chess Metagame Types & Domain Models
// ============================================================================

export type VIPTier = 'free' | 'vip_1' | 'vip_2' | 'vip_3';

export type VIPBilling = 'monthly_usd' | 'one_time_coins' | 'yearly_coins';

export interface VIPPlanInfo {
  tier: VIPTier;
  name: string;
  /** Price in the plan's currency: USD for monthly_usd, Game Coins otherwise. */
  price: number;
  billing: VIPBilling;
  /** Human-readable price label, e.g. "$5/mo" or "30 Coins (one-time)". */
  priceLabel: string;
  perks: string[];
  color: string;
}

export const VIP_PLANS: Record<VIPTier, VIPPlanInfo> = {
  free: {
    tier: 'free',
    name: 'Free Adventurer',
    price: 0,
    billing: 'monthly_usd',
    priceLabel: '$0/mo',
    perks: ['Play core casual Vina Chess', 'View global rankings', 'Spectate matches', 'Tournaments locked'],
    color: '#8c8c8c',
  },
  vip_1: {
    tier: 'vip_1',
    name: 'VIP 1 (Solo Knight)',
    price: 5,
    billing: 'monthly_usd',
    priceLabel: '$5/mo',
    perks: ['Free premium avatars', 'Solo tournament sign-ups ($25)', 'Global chat badges'],
    color: '#3498db',
  },
  vip_2: {
    tier: 'vip_2',
    name: 'Guild Packet',
    price: 30,
    billing: 'one_time_coins',
    priceLabel: '30 Coins (one-time)',
    perks: ['Guild creation (200 members)', 'Guild tournament roster sign-ups', 'Custom guild banners ($50/mo)', 'Priority queue status'],
    color: '#e67e22',
  },
  vip_3: {
    tier: 'vip_3',
    name: '1-Year Immortal Packet',
    price: 300,
    billing: 'yearly_coins',
    priceLabel: '300 Coins (1 year)',
    perks: [
      'Whole guild "Immortal" status',
      'Healers, Queens & Generals can revive up to 5x total',
      'The King remains vulnerable while the Queen is alive. Standard defeat rules apply.',
      'Custom gold guild aura and animated banners',
    ],
    color: '#f1c40f',
  },
};

export type GuildRankName =
  | 'Pike man'
  | 'Sword man'
  | 'Knight'
  | 'Squad Leader'
  | 'Royal guard'
  | 'Lieutenant'
  | 'Captain'
  | 'Brigadier'
  | 'General'
  | 'Marshal'
  | 'Governor'
  | 'King';

export interface GuildRankInfo {
  level: number; // 1 to 12
  name: GuildRankName;
  vietnamese: string;
  isElite: boolean; // level >= 4 (Squad Leader and above)
  dailyChallengesAllowed: number;
  canDefendMap: boolean;
  canAcceptChallenges: boolean;
  canManageRoster: boolean;
  canPromote: boolean;
  badge: string;
}

export const GUILD_RANKS: Record<number, GuildRankInfo> = {
  1: { level: 1, name: 'Pike man', vietnamese: 'Tốt Thủ', isElite: false, dailyChallengesAllowed: 3, canDefendMap: false, canAcceptChallenges: false, canManageRoster: false, canPromote: false, badge: '🛡️1' },
  2: { level: 2, name: 'Sword man', vietnamese: 'Kiếm Sĩ', isElite: false, dailyChallengesAllowed: 3, canDefendMap: false, canAcceptChallenges: false, canManageRoster: false, canPromote: false, badge: '⚔️2' },
  3: { level: 3, name: 'Knight', vietnamese: 'Kỵ Binh', isElite: false, dailyChallengesAllowed: 3, canDefendMap: false, canAcceptChallenges: false, canManageRoster: false, canPromote: false, badge: '🐎3' },
  4: { level: 4, name: 'Squad Leader', vietnamese: 'Tiểu Đội Trưởng', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: false, canPromote: false, badge: '⭐4 [Elite]' },
  5: { level: 5, name: 'Royal guard', vietnamese: 'Cận Vệ Hoàng Gia', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: false, canPromote: false, badge: '👑5 [Elite]' },
  6: { level: 6, name: 'Lieutenant', vietnamese: 'Trung Úy', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: false, canPromote: false, badge: '🎖️6 [Elite]' },
  7: { level: 7, name: 'Captain', vietnamese: 'Đại Úy', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: false, canPromote: false, badge: '🎖️7 [Elite]' },
  8: { level: 8, name: 'Brigadier', vietnamese: 'Chuẩn Tướng', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: false, canPromote: false, badge: '🎗️8 [Elite]' },
  9: { level: 9, name: 'General', vietnamese: 'Nguyên Soái', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: false, canPromote: false, badge: '🦅9 [Elite]' },
  10: { level: 10, name: 'Marshal', vietnamese: 'Thống Chế', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: true, canPromote: false, badge: '⚜️10 [Elite]' },
  11: { level: 11, name: 'Governor', vietnamese: 'Tổng Đốc', isElite: true, dailyChallengesAllowed: 3, canDefendMap: true, canAcceptChallenges: true, canManageRoster: true, canPromote: false, badge: '🏛️11 [Elite]' },
  12: { level: 12, name: 'King', vietnamese: 'Quân Vương (Leader)', isElite: true, dailyChallengesAllowed: 5, canDefendMap: true, canAcceptChallenges: true, canManageRoster: true, canPromote: true, badge: '👑12 [Leader]' },
};

export type Continent =
  | 'North America'
  | 'South America'
  | 'Europe'
  | 'Africa'
  | 'Asia'
  | 'Oceania'
  | 'Middle East';

export interface MapRegion {
  id: string;
  number: number; // 1 to 32
  name: string;
  continent: Continent;
  strategicValue: number;
  coordinates: { x: number; y: number }; // Relative percentage on world map (0 to 100)
  flagEmoji: string;
  description: string;
  baseOwnerGuildId?: string;
  currentOwnerName: string;
  currentOwnerType: 'guild' | 'solo' | 'neutral';
  isBaseMap: boolean;
  garrisonDefense: number;
  underAttack: boolean;
}

export type TournamentPhase = 'phase_1_qualification' | 'phase_2_conquest' | 'season_lockout';

export interface TournamentSeason {
  id: string;
  title: string;
  currentDay: number; // 1 to totalDays
  totalDays: number; // e.g. 28, 29, 30, or 31 (days in current month)
  phase: TournamentPhase;
  phase1DaysLeft: number;
  phase2DaysLeft: number;
  lateSignupsAllowed: boolean;
  lateSignupsNotice: string;
  totalSpotsFilled: number;
  requiredSpots: number; // 32
  grandPrizeUSD: number; // $1,500
  soloPrizeUSD: number; // $200
}

export type AbilityItemType =
  | 'rolex'
  | 'golden_rolex'
  | 'holy_grail'
  | 'ring_of_richard'
  | 'sword_of_justice'
  | 'queen_before_king';

export interface InventoryItem {
  id: string;
  type: AbilityItemType;
  name: string;
  priceUSD: number;
  remainingUses: number;
  maxUses: number;
  description: string;
  icon: string;
  isTradable: boolean;
  isRedeemable: boolean;
}

export interface GuildMember {
  userId: string;
  username: string;
  avatar: string;
  rankLevel: number;
  isOnline: boolean;
  tournamentAssigned: boolean;
  consecutiveLosses: number;
  totalLosses: number;
  wins: number;
}

export interface GuildData {
  id: string;
  name: string;
  tag: string;
  leaderId: string;
  vipTier: VIPTier;
  isImmortalVIP3: boolean;
  bannerActive: boolean;
  bannerUrl: string;
  maxCapacity: number; // 200
  members: GuildMember[];
  treasuryCoins: number;
  rosterSpotsCount: number; // up to 20
  baseRegionsCount: number;
}

export interface PlayerProfile {
  id: string;
  username: string;
  avatar: string;
  gameCoins: number;
  vipTier: VIPTier;
  guildId?: string;
  guildRankLevel?: number;
  isGuildLeader: boolean;
  dailyChallengesUsed: number;
  dailyChallengesMax: number;
  tournamentRegistered: boolean;
  tournamentType: 'solo' | 'guild' | null;
  assignedRegionId?: string;
  wins: number;
  consecutiveLosses: number;
  totalLosses: number;
  isEliminated: boolean;
  inventory: InventoryItem[];
}

export interface ChatMessage {
  id: string;
  channel: 'global' | 'guild';
  sender: string;
  senderAvatar: string;
  rankBadge?: string;
  vipTier?: VIPTier;
  text: string;
  timestamp: string;
  isSystem?: boolean;
}

export interface ChallengeQueueItem {
  id: string;
  regionId: string;
  challengerName: string;
  challengerGuildTag?: string;
  defenderGuildName: string;
  status: 'waiting_for_online' | 'ready' | 'in_match';
  queueEnteredAt: string;
  position: number;
}

export interface ActiveMatchMetagameHUD {
  region: MapRegion;
  attackerName: string;
  defenderName: string;
  spectatorCount: number;
  isTournamentMatch: boolean;
  pausedUntil: number | null;
  rolexUsesLeftThisMatch: { red: number; blue: number };
  vip3ImmortalActive: { red: boolean; blue: boolean };
  vip3KingRevivesUsed: { red: number; blue: number };
  vip3SpecialRevivesUsed: { red: number; blue: number };
  swordOfJusticePending: boolean;
}
