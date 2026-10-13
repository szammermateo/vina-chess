// ============================================================================
// Server Database Architecture & Fresh Storage Client
// ============================================================================

import {
  GuildData,
  InventoryItem,
  MapRegion,
  PlayerProfile,
  TournamentSeason,
  VIPTier,
} from '../metagame/types';

export interface DBUser extends PlayerProfile {
  email?: string;
  createdAt: string;
}

export interface DBGuild extends GuildData {
  createdAt: string;
}

export interface DBTournamentRegistration {
  id: string;
  tournamentId: string;
  userId: string;
  guildId?: string;
  isEliminated: boolean;
  consecutiveLosses: number;
  totalLosses: number;
  wins: number;
  registeredAt: string;
}

export interface DBChatMessage {
  id: string;
  lobbyType: 'global' | 'guild';
  guildId?: string;
  userId: string;
  senderName: string;
  senderAvatar: string;
  messageText: string;
  createdAt: string;
}

// 32 Real World Strategic Map Regions (All start 100% UNCLAIMED / NEUTRAL)
export const FRESH_MAP_REGIONS: MapRegion[] = [
  { id: 'reg_1', number: 1, name: 'North America', continent: 'North America', strategicValue: 140, coordinates: { x: 17, y: 25 }, flagEmoji: '🌲', description: 'Expansive northern territory spanning fortified boreal forestry and plains.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_2', number: 2, name: 'Central America', continent: 'North America', strategicValue: 130, coordinates: { x: 17, y: 42 }, flagEmoji: '☀️', description: 'Strategic tropical isthmus linking northern and southern continental campaigns.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_3', number: 3, name: 'Green Land', continent: 'North America', strategicValue: 110, coordinates: { x: 33, y: 15 }, flagEmoji: '❄️', description: 'Frozen northern island redoubt commanding transatlantic passage.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_4', number: 4, name: 'Latin America', continent: 'South America', strategicValue: 150, coordinates: { x: 24, y: 60 }, flagEmoji: '🌴', description: 'Vast southern continent with dense river valleys, mountain bastions, and plains.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_5', number: 5, name: 'England', continent: 'Europe', strategicValue: 160, coordinates: { x: 39, y: 26 }, flagEmoji: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', description: 'Island stronghold commanding maritime naval lines and coastal defense.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_6', number: 6, name: 'France', continent: 'Europe', strategicValue: 145, coordinates: { x: 41, y: 29 }, flagEmoji: '🍷', description: 'Central European crossway heartland with historic chivalric forts.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_7', number: 7, name: 'Iberia', continent: 'Europe', strategicValue: 135, coordinates: { x: 40, y: 34 }, flagEmoji: '🛡️', description: 'Peninsular gateway controlling the Mediterranean straits and Atlantic access.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_8', number: 8, name: 'Italy', continent: 'Europe', strategicValue: 140, coordinates: { x: 44, y: 32 }, flagEmoji: '🏛️', description: 'Maritime peninsula commanding Mediterranean commerce and fortifications.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_9', number: 9, name: 'Central Europe', continent: 'Europe', strategicValue: 155, coordinates: { x: 45, y: 29 }, flagEmoji: '🏰', description: 'Dense continental crossroad fortified with castles and engineering bastions.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_10', number: 10, name: 'Norse Land', continent: 'Europe', strategicValue: 130, coordinates: { x: 45, y: 18 }, flagEmoji: '⚔️', description: 'Rugged northern fjord redoubts and maritime seafaring camps.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_11', number: 11, name: 'Baltic State', continent: 'Europe', strategicValue: 125, coordinates: { x: 48, y: 21 }, flagEmoji: '🛡️', description: 'Coastal trade and tactical choke point guarding eastern maritime gulfs.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_12', number: 12, name: 'Russia', continent: 'Asia', strategicValue: 165, coordinates: { x: 64, y: 19 }, flagEmoji: '🐻', description: 'Massive northern Eurasian territory spanning dense taiga and tundra.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_13', number: 13, name: 'Mongolia', continent: 'Asia', strategicValue: 140, coordinates: { x: 71, y: 28 }, flagEmoji: '🏹', description: 'Open grassland plateaus famed for rapid mobile cavalry sweeps.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_14', number: 14, name: 'Indonesia', continent: 'Asia', strategicValue: 135, coordinates: { x: 74, y: 55 }, flagEmoji: '🌴', description: 'Equatorial island chain connecting the Indian and Pacific ocean campaigns.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_15', number: 15, name: 'Australia', continent: 'Oceania', strategicValue: 140, coordinates: { x: 74, y: 67 }, flagEmoji: '🦘', description: 'Expansive red earth continent featuring rugged outback defenses and eastern ports.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_16', number: 16, name: 'China', continent: 'Asia', strategicValue: 170, coordinates: { x: 68, y: 35 }, flagEmoji: '🐉', description: 'Dynastic heartland commanding fertile river basins and imperial citadels.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_17', number: 17, name: 'Sea Of Japan', continent: 'Asia', strategicValue: 160, coordinates: { x: 74, y: 33 }, flagEmoji: '🌸', description: 'Island stronghold commanding tactical maritime discipline and sea lanes.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_18', number: 18, name: 'Philippines', continent: 'Asia', strategicValue: 125, coordinates: { x: 74, y: 44 }, flagEmoji: '🌺', description: 'Archipelago of tropical islands guarding western Pacific trade passages.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_19', number: 19, name: 'Central Asia', continent: 'Asia', strategicValue: 130, coordinates: { x: 58, y: 27 }, flagEmoji: '🐎', description: 'Vast steppes and trade oasis network of the ancient Silk Road.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_20', number: 20, name: 'Southeast Asia', continent: 'Asia', strategicValue: 175, coordinates: { x: 67, y: 43 }, flagEmoji: '🇻🇳', description: 'Historic cradle of Vina Chess (Cờ Nhân Đức) fortified with delta defenses.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_21', number: 21, name: 'Mideast', continent: 'Middle East', strategicValue: 140, coordinates: { x: 53, y: 39 }, flagEmoji: '🕌', description: 'Arid desert peninsula with fortified oasis bastions and trading roads.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_22', number: 22, name: 'East Africa', continent: 'Africa', strategicValue: 140, coordinates: { x: 48, y: 47 }, flagEmoji: '🏺', description: 'Historic Nile delta and highland crossroads bordering the Red Sea.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_23', number: 23, name: 'East Europe', continent: 'Europe', strategicValue: 135, coordinates: { x: 51, y: 27 }, flagEmoji: '🦅', description: 'Vast fertile plains and strategic buffer between western castles and the steppes.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_24', number: 24, name: 'Central Africa', continent: 'Africa', strategicValue: 120, coordinates: { x: 45, y: 54 }, flagEmoji: '🌿', description: 'Dense equatorial basin shielded by impenetrable jungle and riverways.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_25', number: 25, name: 'South Africa', continent: 'Africa', strategicValue: 135, coordinates: { x: 46, y: 69 }, flagEmoji: '⚓', description: 'Strategic southern vantage commanding global maritime shipping lanes.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_26', number: 26, name: 'Madagascar', continent: 'Africa', strategicValue: 115, coordinates: { x: 52, y: 63 }, flagEmoji: '🏝️', description: 'Isolated oceanic island redoubt in the southern Indian waters.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_27', number: 27, name: 'West Africa', continent: 'Africa', strategicValue: 120, coordinates: { x: 40, y: 43 }, flagEmoji: '🏜️', description: 'Expansive gold and salt caravan territory across the western Sahara and coast.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_28', number: 28, name: 'Caucasus', continent: 'Middle East', strategicValue: 130, coordinates: { x: 55, y: 29 }, flagEmoji: '⛰️', description: 'High mountain fortress chain between the Black and Caspian Seas.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_29', number: 29, name: 'Iran', continent: 'Middle East', strategicValue: 135, coordinates: { x: 55, y: 35 }, flagEmoji: '🏛️', description: 'Fortified mountain plateau guarding transit between the Middle East and Central Asia.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_30', number: 30, name: 'India', continent: 'Asia', strategicValue: 150, coordinates: { x: 60, y: 41 }, flagEmoji: '🐘', description: 'Vast southern Asian peninsula featuring war elephant regiments and royal palaces.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_31', number: 31, name: 'Byzantium', continent: 'Europe', strategicValue: 150, coordinates: { x: 48, y: 33 }, flagEmoji: '👑', description: 'Ancient imperial crossroad bridging European empires and Anatolian passes.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
  { id: 'reg_32', number: 32, name: 'Antarctica', continent: 'Oceania', strategicValue: 110, coordinates: { x: 50, y: 93 }, flagEmoji: '🧊', description: 'Frozen southern continent outpost testing endurance and survival.', currentOwnerName: 'Unclaimed Territory', currentOwnerType: 'neutral', isBaseMap: false, garrisonDefense: 100, underAttack: false },
];

export class DatabaseService {
  public users: Map<string, DBUser> = new Map();
  public guilds: Map<string, DBGuild> = new Map();
  public registrations: Map<string, DBTournamentRegistration> = new Map();
  public regions: Map<string, MapRegion> = new Map();
  public chatMessages: DBChatMessage[] = [];

  constructor() {
    this.clearAll();
  }

  /**
   * Resets all tables to clean, fresh state without any mock guilds or pre-populated users.
   */
  public clearAll() {
    this.users.clear();
    this.guilds.clear();
    this.registrations.clear();
    this.chatMessages = [];
    this.regions.clear();
    for (const r of FRESH_MAP_REGIONS) {
      this.regions.set(r.id, { ...r });
    }
  }

  // Users CRUD
  public createUser(userData: Partial<DBUser>): DBUser {
    const id = userData.id || `usr_${Date.now()}`;
    const user: DBUser = {
      id,
      username: userData.username || 'Player',
      avatar: userData.avatar || '♟️',
      gameCoins: userData.gameCoins || 0.0,
      vipTier: userData.vipTier || 'free',
      isGuildLeader: userData.isGuildLeader || false,
      dailyChallengesUsed: 0,
      dailyChallengesMax: 7,
      tournamentRegistered: false,
      tournamentType: null,
      wins: userData.wins || 0,
      consecutiveLosses: 0,
      totalLosses: 0,
      isEliminated: false,
      inventory: [],
      createdAt: new Date().toISOString(),
    };
    this.users.set(id, user);
    return user;
  }

  public getUser(id: string): DBUser | undefined {
    return this.users.get(id);
  }

  // Guilds CRUD
  public createGuild(guildData: { name: string; tag: string; leaderId: string; vipTier?: VIPTier }): DBGuild {
    const id = `guild_${Date.now()}`;
    const guild: DBGuild = {
      id,
      name: guildData.name,
      tag: guildData.tag.toUpperCase(),
      leaderId: guildData.leaderId,
      vipTier: guildData.vipTier || 'vip_2',
      isImmortalVIP3: guildData.vipTier === 'vip_3',
      bannerActive: false,
      bannerUrl: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=400&q=80',
      maxCapacity: 200,
      members: [],
      treasuryCoins: 0,
      rosterSpotsCount: 1,
      baseRegionsCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.guilds.set(id, guild);
    return guild;
  }

  public getGuild(id: string): DBGuild | undefined {
    return this.guilds.get(id);
  }

  public listGuilds(): DBGuild[] {
    return Array.from(this.guilds.values());
  }

  public getRegions(): MapRegion[] {
    return Array.from(this.regions.values());
  }
}

// Global server DB singleton
export const db = new DatabaseService();
