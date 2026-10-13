-- ============================================================================
-- VINA CHESS METAGAME DATABASE SCHEMA (PostgreSQL / Supabase Compatible)
-- Architecture for World Map Territory, Tournaments, Guilds, Monetization & VIP
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ENUMS & DOMAINS
-- ----------------------------------------------------------------------------

CREATE TYPE vip_tier AS ENUM ('free', 'vip_1', 'vip_2', 'vip_3');
CREATE TYPE tournament_phase AS ENUM ('phase_1_qualification', 'phase_2_conquest', 'season_ended');
CREATE TYPE match_type AS ENUM ('friendly', 'tournament_solo', 'tournament_guild_defense', 'spectated');
CREATE TYPE match_status AS ENUM ('queued', 'in_progress', 'paused', 'completed', 'forfeited');
CREATE TYPE challenge_status AS ENUM ('pending', 'queued_offline', 'accepted', 'declined', 'completed');
CREATE TYPE gift_ability_type AS ENUM (
  'rolex',
  'golden_rolex',
  'holy_grail',
  'ring_of_richard',
  'sword_of_justice',
  'spectator_rose',
  'spectator_crown'
);

-- Guild 12-Rank Hierarchy (Rank 1: Pikeman to Rank 12: King)
-- Rank 4 (squad_leader) and above are classified as 'Elite Members'
CREATE TYPE guild_rank AS ENUM (
  'pikeman',        -- Rank 1
  'swordman',       -- Rank 2
  'knight',         -- Rank 3
  'squad_leader',   -- Rank 4 (Elite Member threshold)
  'royal_guard',    -- Rank 5 (Elite)
  'lieutenant',     -- Rank 6 (Elite)
  'captain',        -- Rank 7 (Elite)
  'brigadier',      -- Rank 8 (Elite)
  'general',        -- Rank 9 (Elite)
  'marshal',        -- Rank 10 (Elite)
  'governor',       -- Rank 11 (Elite)
  'king'            -- Rank 12 (Guild Leader)
);

-- ----------------------------------------------------------------------------
-- 2. USERS & WALLETS
-- ----------------------------------------------------------------------------

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(40) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_url TEXT DEFAULT '/avatars/default.png',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Game Coin System: $1 = 1 coin, min purchase 20 coins
CREATE TABLE wallets (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  game_coins NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (game_coins >= 0),
  real_currency_equivalent NUMERIC(12, 2) GENERATED ALWAYS AS (game_coins * 1.00) STORED,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE coin_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL,
  transaction_type VARCHAR(50) NOT NULL, -- 'purchase', 'tournament_entry', 'guild_entry', 'gift_buy', 'cashout', 'prize_payout'
  description TEXT,
  reference_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- VIP Subscriptions: Free, VIP 1 ($5/mo), VIP 2 ($30/mo), VIP 3 ($300/mo guild immortality)
CREATE TABLE user_vip_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier vip_tier NOT NULL DEFAULT 'free',
  monthly_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. GUILDS & 12-RANK HIERARCHY
-- ----------------------------------------------------------------------------

CREATE TABLE guilds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(60) UNIQUE NOT NULL,
  tag VARCHAR(6) UNIQUE NOT NULL,
  leader_id UUID NOT NULL REFERENCES users(id),
  vip_tier vip_tier NOT NULL DEFAULT 'vip_2', -- Guild creation requires VIP 2 ($30/mo)
  is_vip3_immortal BOOLEAN NOT NULL DEFAULT FALSE, -- $300/mo guild immortality status
  vip3_expires_at TIMESTAMPTZ,
  banner_url TEXT,
  banner_active BOOLEAN NOT NULL DEFAULT FALSE, -- Banners cost an additional $50/mo
  banner_expires_at TIMESTAMPTZ,
  max_capacity INT NOT NULL DEFAULT 200, -- Maximum 200 members per guild
  treasury_coins NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE guild_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guild_id UUID NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rank guild_rank NOT NULL DEFAULT 'pikeman',
  rank_level INT NOT NULL DEFAULT 1 CHECK (rank_level BETWEEN 1 AND 12),
  is_elite BOOLEAN GENERATED ALWAYS AS (rank_level >= 4) STORED, -- Rank 4 (squad_leader) and above
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  last_active_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id), -- One user can only belong to one guild at a time
  UNIQUE(guild_id, user_id)
);

CREATE INDEX idx_guild_members_elite ON guild_members(guild_id, is_elite);
CREATE INDEX idx_guild_members_online ON guild_members(guild_id, is_online);

-- ----------------------------------------------------------------------------
-- 4. TOURNAMENTS & 32 CONQUERABLE REGIONS
-- ----------------------------------------------------------------------------

CREATE TABLE tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(100) NOT NULL,
  month_season VARCHAR(7) NOT NULL, -- e.g. '2026-10'
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL, -- 1 month duration
  current_day_number INT NOT NULL DEFAULT 1 CHECK (current_day_number BETWEEN 1 AND 31),
  phase tournament_phase NOT NULL DEFAULT 'phase_1_qualification',
  is_registration_open BOOLEAN NOT NULL DEFAULT TRUE,
  late_signups_closed BOOLEAN NOT NULL DEFAULT FALSE, -- Closed during last 5 days
  total_spots_capacity INT NOT NULL DEFAULT 32, -- Requires 32 players/guilds to fill all map spots
  spots_filled INT NOT NULL DEFAULT 0,
  grand_prize_pool NUMERIC(10, 2) NOT NULL DEFAULT 1500.00, -- $1,500 tournament winner
  single_player_prize NUMERIC(10, 2) NOT NULL DEFAULT 200.00, -- $200 single-player winners
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 32 Conquerable Real-World Regions
CREATE TABLE map_regions (
  id VARCHAR(32) PRIMARY KEY, -- e.g., 'reg_cascadia', 'reg_gaul', 'reg_tokyo'
  region_number INT UNIQUE NOT NULL CHECK (region_number BETWEEN 1 AND 32),
  name VARCHAR(60) NOT NULL,
  continent VARCHAR(40) NOT NULL,
  svg_path_id VARCHAR(50) NOT NULL,
  center_lat NUMERIC(6, 3),
  center_lng NUMERIC(6, 3),
  strategic_value INT NOT NULL DEFAULT 100,
  terrain_type VARCHAR(30) DEFAULT 'plains'
);

-- Tournament Map Ownership & Garrisons
CREATE TABLE tournament_region_ownership (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  region_id VARCHAR(32) NOT NULL REFERENCES map_regions(id),
  owner_user_id UUID REFERENCES users(id),
  owner_guild_id UUID REFERENCES guilds(id),
  is_base_map BOOLEAN NOT NULL DEFAULT FALSE, -- Assigned base map in Phase 2
  conquered_at TIMESTAMPTZ DEFAULT NOW(),
  defense_garrison_count INT NOT NULL DEFAULT 1,
  UNIQUE(tournament_id, region_id)
);

-- Tournament Roster Registrations
-- Guild leaders can sign up for up to 20 tournament spots.
-- First spot costs $100; additional spots cost $25 each.
-- Solo player entry costs $25 (requires VIP 1).
CREATE TABLE tournament_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guild_id UUID REFERENCES guilds(id) ON DELETE SET NULL,
  is_guild_spot BOOLEAN NOT NULL DEFAULT FALSE,
  spot_number_in_guild INT DEFAULT 1 CHECK (spot_number_in_guild BETWEEN 1 AND 20),
  assigned_region_id VARCHAR(32) REFERENCES map_regions(id),
  is_active_in_tournament BOOLEAN NOT NULL DEFAULT TRUE,
  is_eliminated BOOLEAN NOT NULL DEFAULT FALSE, -- Eliminated if 3 consecutive losses OR 10 total losses
  consecutive_losses INT NOT NULL DEFAULT 0,
  total_losses INT NOT NULL DEFAULT 0,
  total_wins INT NOT NULL DEFAULT 0,
  registered_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(tournament_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 5. MATCH RULES, CHALLENGES & WAITING QUEUE
-- ----------------------------------------------------------------------------

-- Daily Challenge Limits Tracker
-- Solo players: 7 challenges/day
-- Guild members attacking a map: standard members 3 challenges/day; guild leaders 5/day
CREATE TABLE daily_challenge_quotas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  challenge_date DATE NOT NULL DEFAULT CURRENT_DATE,
  challenges_used INT NOT NULL DEFAULT 0,
  daily_max_challenges INT NOT NULL DEFAULT 7,
  UNIQUE(user_id, tournament_id, challenge_date)
);

-- Challenges for Territory & Waiting Queue
-- If challenging a guild with no online members, attacker waits in queue
CREATE TABLE territory_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  region_id VARCHAR(32) NOT NULL REFERENCES map_regions(id),
  challenger_user_id UUID NOT NULL REFERENCES users(id),
  challenger_guild_id UUID REFERENCES guilds(id),
  defender_user_id UUID REFERENCES users(id),
  defender_guild_id UUID REFERENCES guilds(id),
  status challenge_status NOT NULL DEFAULT 'pending',
  is_queued_offline BOOLEAN NOT NULL DEFAULT FALSE,
  queue_entered_at TIMESTAMPTZ,
  queue_position INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- Live Active Chess Match Instances
CREATE TABLE live_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL,
  region_id VARCHAR(32) REFERENCES map_regions(id),
  red_player_id UUID NOT NULL REFERENCES users(id),
  blue_player_id UUID NOT NULL REFERENCES users(id),
  current_state_fen TEXT NOT NULL,
  match_status match_status NOT NULL DEFAULT 'in_progress',
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  paused_until TIMESTAMPTZ,
  red_rolex_uses_in_game INT NOT NULL DEFAULT 0 CHECK (red_rolex_uses_in_game <= 2),
  blue_rolex_uses_in_game INT NOT NULL DEFAULT 0 CHECK (blue_rolex_uses_in_game <= 2),
  red_vip3_king_revives INT NOT NULL DEFAULT 0 CHECK (red_vip3_king_revives <= 2),
  blue_vip3_king_revives INT NOT NULL DEFAULT 0 CHECK (blue_vip3_king_revives <= 2),
  red_vip3_special_revives INT NOT NULL DEFAULT 0 CHECK (red_vip3_special_revives <= 5),
  blue_vip3_special_revives INT NOT NULL DEFAULT 0 CHECK (blue_vip3_special_revives <= 5),
  winner_user_id UUID REFERENCES users(id),
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 6. IN-GAME GIFTS, ABILITIES & INVENTORY
-- ----------------------------------------------------------------------------

-- Items: Rolex ($20), Golden Rolex ($75), Holy Grail, Ring of Richard the Lion Hearted, Sword of Justice
-- Usable up to 20 times, sellable, giftable, redeemable for real cash via webmaster
CREATE TABLE user_item_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_type gift_ability_type NOT NULL,
  remaining_uses INT NOT NULL DEFAULT 20 CHECK (remaining_uses >= 0),
  max_uses INT NOT NULL DEFAULT 20,
  unit_price_usd NUMERIC(10, 2) NOT NULL,
  is_tradable BOOLEAN NOT NULL DEFAULT TRUE,
  is_redeemable BOOLEAN NOT NULL DEFAULT TRUE,
  purchased_at TIMESTAMPTZ DEFAULT NOW()
);

-- Redemption Requests (Selling back for real money via Webmaster)
CREATE TABLE webmaster_cashout_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  inventory_item_id UUID REFERENCES user_item_inventory(id) ON DELETE SET NULL,
  item_type gift_ability_type NOT NULL,
  remaining_uses INT NOT NULL,
  requested_amount_usd NUMERIC(10, 2) NOT NULL,
  payment_method VARCHAR(50) NOT NULL, -- 'paypal', 'bank_wire', 'usdt'
  payment_details TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'paid'
  webmaster_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 7. CHAT LOBBIES & SPECTATING GIFTS
-- ----------------------------------------------------------------------------

CREATE TABLE chat_lobbies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lobby_type VARCHAR(20) NOT NULL, -- 'global', 'guild'
  guild_id UUID REFERENCES guilds(id) ON DELETE CASCADE,
  title VARCHAR(80) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lobby_id UUID NOT NULL REFERENCES chat_lobbies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_rank guild_rank,
  message_text TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE match_spectators (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES live_matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connected_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(match_id, user_id)
);

CREATE TABLE match_spectator_gifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES live_matches(id) ON DELETE CASCADE,
  sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_player_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gift_name VARCHAR(50) NOT NULL,
  coin_cost NUMERIC(8, 2) NOT NULL,
  reaction_animation VARCHAR(50) DEFAULT 'sparkle',
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. TRIGGERS & CONSTRAINTS
-- ----------------------------------------------------------------------------

-- Ensure Guild capacity never exceeds 200
CREATE OR REPLACE FUNCTION check_guild_capacity()
RETURNS TRIGGER AS $$
DECLARE
  current_count INT;
BEGIN
  SELECT COUNT(*) INTO current_count FROM guild_members WHERE guild_id = NEW.guild_id;
  IF current_count >= 200 THEN
    RAISE EXCEPTION 'Guild capacity exceeded: maximum 200 members allowed.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guild_capacity
BEFORE INSERT ON guild_members
FOR EACH ROW EXECUTE FUNCTION check_guild_capacity();

-- Automatically track elimination when losses reach 3 consecutive OR 10 total
CREATE OR REPLACE FUNCTION check_tournament_elimination()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.consecutive_losses >= 3 OR NEW.total_losses >= 10 THEN
    NEW.is_eliminated := TRUE;
    -- Remove owned map region if eliminated
    DELETE FROM tournament_region_ownership 
    WHERE tournament_id = NEW.tournament_id AND owner_user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_tournament_elimination
BEFORE UPDATE ON tournament_registrations
FOR EACH ROW EXECUTE FUNCTION check_tournament_elimination();
