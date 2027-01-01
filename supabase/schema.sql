-- ============================================================================
-- VINA CHESS (CỜ NHÂN ĐỨC) — SUPABASE POSTGRESQL SCHEMA (GOOGLE OAUTH / AUTH)
-- ============================================================================
-- Built from: vina_chess.db, src/server/*, src/metagame/*, and src/types.ts
-- Run this script in the Supabase Dashboard -> SQL Editor.
-- Includes:
--   1. Core Chess & Metagame ENUM types
--   2. All relational tables with public.users(id) -> auth.users(id) (UUID)
--   3. Constraints, Indexes & Triggers (including on_auth_user_created for Google OAuth)
--   4. Seed data for the 32 Map Regions, Default Tournament Season & Global Lobby
--   5. GRANTs & auth.uid() Row Level Security (RLS) Policies
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ENUMS & DOMAIN TYPES
-- ----------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE public.game_mode AS ENUM ('capture', 'checkmate');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.piece_color AS ENUM ('red', 'blue');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.piece_type AS ENUM (
    'pikeman',
    'elephant',
    'musketeer',
    'bowman',
    'healer',
    'spy',
    'knight',
    'cannon',
    'swordman',
    'general',
    'queen',
    'king'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.game_result AS ENUM ('king-captured', 'checkmate', 'stalemate');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.vip_tier AS ENUM ('free', 'vip_1', 'vip_2', 'vip_3');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tournament_phase AS ENUM (
    'phase_1_qualification',
    'phase_2_conquest',
    'season_lockout',
    'season_ended'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.match_type AS ENUM (
    'friendly',
    'tournament_solo',
    'tournament_guild_defense',
    'spectated'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.match_status AS ENUM (
    'queued',
    'in_progress',
    'paused',
    'completed',
    'forfeited'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.challenge_status AS ENUM (
    'pending',
    'queued_offline',
    'waiting_for_online',
    'ready',
    'in_match',
    'accepted',
    'declined',
    'completed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.gift_ability_type AS ENUM (
    'rolex',
    'golden_rolex',
    'queen_before_king',
    'holy_grail',
    'ring_of_richard',
    'sword_of_justice',
    'spectator_rose',
    'spectator_crown'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE public.gift_ability_type ADD VALUE IF NOT EXISTS 'queen_before_king';

-- Guild 12-Rank Hierarchy (Rank 1: Pikeman to Rank 12: King)
-- Rank 4 (squad_leader) and above are classified as 'Elite Members'
DO $$ BEGIN
  CREATE TYPE public.guild_rank AS ENUM (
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
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 2. USERS (PROFILES LINKED TO auth.users), WALLETS & VIP SUBSCRIPTIONS
-- ----------------------------------------------------------------------------

-- ----------------------------------------------------------------------------
-- 2a. LEGACY UPGRADE (TEXT user ids -> UUID referencing auth.users)
-- ----------------------------------------------------------------------------
-- If this database was created by the earlier pre-auth version of this script,
-- public.users.id (and every user FK column) is TEXT. CREATE TABLE IF NOT EXISTS
-- would skip those tables, and every auth.uid() policy would then fail with
-- "operator does not exist: uuid = text". This block converts them in place.
-- Rows whose user id is not a real auth.users id (e.g. 'usr_player' demo data)
-- are removed (or nulled for optional references). No-op on fresh/upgraded DBs.
DO $$
DECLARE
  r RECORD;
  spec TEXT[];
  tbl TEXT;
  col TEXT;
  act TEXT;
  specs TEXT[][] := ARRAY[
    ARRAY['wallets',                     'user_id',            'CASCADE'],
    ARRAY['coin_transactions',           'user_id',            'CASCADE'],
    ARRAY['payment_transactions',        'user_id',            'CASCADE'],
    ARRAY['user_vip_subscriptions',      'user_id',            'CASCADE'],
    ARRAY['guilds',                      'leader_id',          'CASCADE'],
    ARRAY['guild_members',               'user_id',            'CASCADE'],
    ARRAY['tournament_registrations',    'user_id',            'CASCADE'],
    ARRAY['daily_challenge_quotas',      'user_id',            'CASCADE'],
    ARRAY['territory_challenges',        'challenger_user_id', 'CASCADE'],
    ARRAY['user_item_inventory',         'user_id',            'CASCADE'],
    ARRAY['webmaster_cashout_requests',  'user_id',            'CASCADE'],
    ARRAY['match_spectators',            'user_id',            'CASCADE'],
    ARRAY['tournament_region_ownership', 'owner_user_id',      'SET NULL'],
    ARRAY['territory_challenges',        'defender_user_id',   'SET NULL'],
    ARRAY['live_matches',                'red_player_id',      'SET NULL'],
    ARRAY['live_matches',                'blue_player_id',     'SET NULL'],
    ARRAY['live_matches',                'winner_user_id',     'SET NULL'],
    ARRAY['chat_messages',               'user_id',            'SET NULL'],
    ARRAY['match_spectator_gifts',       'sender_user_id',     'SET NULL'],
    ARRAY['match_spectator_gifts',       'target_player_id',   'SET NULL']
  ];
BEGIN
  IF to_regclass('public.users') IS NULL THEN
    RETURN;
  END IF;

  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'id') = 'uuid' THEN
    RETURN;
  END IF;

  RAISE NOTICE 'Upgrading legacy TEXT user ids to UUID (auth.users)...';

  -- Objects that depend on the user id columns must be dropped before ALTER TYPE
  DROP VIEW IF EXISTS public.public_profiles;

  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;

  FOR r IN
    SELECT conrelid::regclass AS rel, conname
    FROM pg_constraint
    WHERE contype = 'f'
      AND (confrelid = 'public.users'::regclass OR conrelid = 'public.users'::regclass)
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', r.rel, r.conname);
  END LOOP;

  -- Remove / null references to users that do not exist in auth.users
  FOREACH spec SLICE 1 IN ARRAY specs LOOP
    tbl := spec[1]; col := spec[2]; act := spec[3];
    CONTINUE WHEN NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = col
    );
    IF act = 'CASCADE' THEN
      EXECUTE format(
        'DELETE FROM public.%I WHERE %I::text NOT IN (SELECT id::text FROM auth.users)', tbl, col);
    ELSE
      EXECUTE format(
        'UPDATE public.%I SET %I = NULL WHERE %I IS NOT NULL AND %I::text NOT IN (SELECT id::text FROM auth.users)',
        tbl, col, col, col);
    END IF;
  END LOOP;

  DELETE FROM public.users WHERE id::text NOT IN (SELECT id::text FROM auth.users);

  -- Convert column types
  ALTER TABLE public.users ALTER COLUMN id DROP DEFAULT;
  ALTER TABLE public.users ALTER COLUMN id TYPE UUID USING id::uuid;

  FOREACH spec SLICE 1 IN ARRAY specs LOOP
    tbl := spec[1]; col := spec[2];
    CONTINUE WHEN NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = col
    );
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I DROP DEFAULT', tbl, col);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN %I TYPE UUID USING %I::uuid', tbl, col, col);
  END LOOP;

  -- Re-create foreign keys
  ALTER TABLE public.users
    ADD CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

  FOREACH spec SLICE 1 IN ARRAY specs LOOP
    tbl := spec[1]; col := spec[2]; act := spec[3];
    CONTINUE WHEN NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = col
    );
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES public.users(id) ON DELETE %s',
      tbl, tbl || '_' || col || '_fkey', col, act);
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE,
  avatar TEXT NOT NULL DEFAULT '♟️',
  vip_tier public.vip_tier NOT NULL DEFAULT 'free',
  wins INT NOT NULL DEFAULT 0,
  consecutive_losses INT NOT NULL DEFAULT 0,
  total_losses INT NOT NULL DEFAULT 0,
  is_eliminated BOOLEAN NOT NULL DEFAULT FALSE,
  daily_challenges_used INT NOT NULL DEFAULT 0,
  daily_challenges_max INT NOT NULL DEFAULT 7,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Public profile directory: only the non-sensitive columns (no email / vip_tier).
-- Kept in sync from public.users by trg_sync_profile_directory (section 8).
-- This lets other players see names/avatars while public.users stays
-- strictly "own row only" under RLS.
CREATE TABLE IF NOT EXISTS public.profile_directory (
  id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT '♟️',
  wins INT NOT NULL DEFAULT 0
);

-- Public safe profile view for guild/lobby lookups.
-- security_invoker = on: the view runs with the querying user's privileges,
-- so RLS on the underlying table is enforced (no SECURITY DEFINER bypass).
DROP VIEW IF EXISTS public.public_profiles;
CREATE VIEW public.public_profiles
WITH (security_invoker = on) AS
  SELECT id, username, avatar, wins
  FROM public.profile_directory;

-- Game Coin System: $1 = 1 coin, min purchase 20 coins
CREATE TABLE IF NOT EXISTS public.wallets (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  game_coins NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (game_coins >= 0),
  real_currency_equivalent NUMERIC(12, 2) GENERATED ALWAYS AS (game_coins * 1.00) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.coin_transactions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(12, 2) NOT NULL,
  transaction_type TEXT NOT NULL, -- 'purchase', 'tournament_entry', 'guild_entry', 'gift_buy', 'cashout', 'prize_payout', 'vip_upgrade', 'banner_renewal', 'reset'
  description TEXT,
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_coin_transactions_user_id ON public.coin_transactions(user_id, created_at DESC);

-- Squarespace Commerce Order Redemptions (idempotency & audit log; written only by service_role)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  squarespace_order_id TEXT UNIQUE NOT NULL,
  squarespace_order_number TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  customer_email TEXT,
  skus JSONB NOT NULL DEFAULT '[]'::jsonb,
  coins_granted NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (coins_granted >= 0),
  vip_days_granted INT NOT NULL DEFAULT 0 CHECK (vip_days_granted >= 0),
  amount_total NUMERIC(12, 2),
  currency TEXT NOT NULL DEFAULT 'USD',
  is_test_order BOOLEAN NOT NULL DEFAULT FALSE,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_user_id
  ON public.payment_transactions(user_id, redeemed_at DESC);

-- VIP tiers: Free, VIP 1 ($5/mo), vip_2 = Guild Packet (30 coins, one-time),
-- vip_3 = 1-Year Immortal Packet (300 coins, expires_at = purchase + 1 year)
CREATE TABLE IF NOT EXISTS public.user_vip_subscriptions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tier public.vip_tier NOT NULL DEFAULT 'free',
  monthly_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_vip_subs_user ON public.user_vip_subscriptions(user_id, is_active);

-- ----------------------------------------------------------------------------
-- 3. GUILDS & 12-RANK HIERARCHY
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.guilds (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT UNIQUE NOT NULL,
  tag TEXT UNIQUE NOT NULL,
  leader_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  vip_tier public.vip_tier NOT NULL DEFAULT 'vip_2', -- Guild creation requires the Guild Packet
  is_vip3_immortal BOOLEAN NOT NULL DEFAULT FALSE,   -- 1-Year Immortal Packet status
  vip3_expires_at TIMESTAMPTZ,
  banner_url TEXT DEFAULT 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?auto=format&fit=crop&w=400&q=80',
  banner_active BOOLEAN NOT NULL DEFAULT FALSE,      -- Banners cost an additional $50/mo
  banner_expires_at TIMESTAMPTZ,
  max_capacity INT NOT NULL DEFAULT 200 CHECK (max_capacity <= 200),
  treasury_coins NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  roster_spots_count INT NOT NULL DEFAULT 1 CHECK (roster_spots_count BETWEEN 1 AND 20),
  base_regions_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.guild_members (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  guild_id TEXT NOT NULL REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id UUID UNIQUE NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  rank public.guild_rank NOT NULL DEFAULT 'pikeman',
  rank_level INT NOT NULL DEFAULT 1 CHECK (rank_level BETWEEN 1 AND 12),
  is_elite BOOLEAN GENERATED ALWAYS AS (rank_level >= 4) STORED, -- Rank 4 (squad_leader) and above
  is_online BOOLEAN NOT NULL DEFAULT TRUE,
  tournament_assigned BOOLEAN NOT NULL DEFAULT FALSE,
  consecutive_losses INT NOT NULL DEFAULT 0,
  total_losses INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_guild_members_elite ON public.guild_members(guild_id, is_elite);
CREATE INDEX IF NOT EXISTS idx_guild_members_online ON public.guild_members(guild_id, is_online);

-- ----------------------------------------------------------------------------
-- 4. TOURNAMENTS & 32 CONQUERABLE WORLD MAP REGIONS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tournaments (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  month_season TEXT NOT NULL, -- e.g. '2026-12'
  starts_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', NOW()),
  ends_at TIMESTAMPTZ NOT NULL DEFAULT (date_trunc('month', NOW()) + INTERVAL '1 month' - INTERVAL '1 second'),
  current_day_number INT NOT NULL DEFAULT 1 CHECK (current_day_number BETWEEN 1 AND 31),
  total_days INT NOT NULL DEFAULT 30 CHECK (total_days BETWEEN 28 AND 31),
  phase public.tournament_phase NOT NULL DEFAULT 'phase_1_qualification',
  is_registration_open BOOLEAN NOT NULL DEFAULT TRUE,
  late_signups_closed BOOLEAN NOT NULL DEFAULT FALSE, -- Closed during last 5 days
  total_spots_capacity INT NOT NULL DEFAULT 32,
  spots_filled INT NOT NULL DEFAULT 0,
  grand_prize_pool NUMERIC(10, 2) NOT NULL DEFAULT 1500.00,  -- $1,500 tournament winner
  single_player_prize NUMERIC(10, 2) NOT NULL DEFAULT 200.00, -- $200 single-player winners
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 32 Conquerable Real-World Regions (synced with FRESH_MAP_REGIONS)
CREATE TABLE IF NOT EXISTS public.map_regions (
  id TEXT PRIMARY KEY, -- 'reg_1' .. 'reg_32'
  region_number INT UNIQUE NOT NULL CHECK (region_number BETWEEN 1 AND 32),
  name TEXT NOT NULL,
  continent TEXT NOT NULL,
  strategic_value INT NOT NULL DEFAULT 100,
  coord_x NUMERIC(6, 2) NOT NULL,
  coord_y NUMERIC(6, 2) NOT NULL,
  flag_emoji TEXT NOT NULL,
  description TEXT NOT NULL,
  terrain_type TEXT NOT NULL DEFAULT 'plains'
);

-- Tournament Map Ownership & Garrisons
CREATE TABLE IF NOT EXISTS public.tournament_region_ownership (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  tournament_id TEXT NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  region_id TEXT NOT NULL REFERENCES public.map_regions(id) ON DELETE CASCADE,
  owner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  owner_guild_id TEXT REFERENCES public.guilds(id) ON DELETE SET NULL,
  owner_name TEXT NOT NULL DEFAULT 'Unclaimed Territory',
  owner_type TEXT NOT NULL DEFAULT 'neutral' CHECK (owner_type IN ('neutral', 'solo', 'guild')),
  is_base_map BOOLEAN NOT NULL DEFAULT FALSE,
  defense_garrison INT NOT NULL DEFAULT 100,
  under_attack BOOLEAN NOT NULL DEFAULT FALSE,
  conquered_at TIMESTAMPTZ,
  UNIQUE(tournament_id, region_id)
);

CREATE INDEX IF NOT EXISTS idx_region_ownership_tournament ON public.tournament_region_ownership(tournament_id, owner_type);

-- Tournament Roster Registrations
CREATE TABLE IF NOT EXISTS public.tournament_registrations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  tournament_id TEXT NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  guild_id TEXT REFERENCES public.guilds(id) ON DELETE SET NULL,
  reg_type TEXT NOT NULL DEFAULT 'solo' CHECK (reg_type IN ('solo', 'guild')),
  is_guild_spot BOOLEAN NOT NULL DEFAULT FALSE,
  spot_number_in_guild INT DEFAULT 1 CHECK (spot_number_in_guild BETWEEN 1 AND 20),
  assigned_region_id TEXT REFERENCES public.map_regions(id) ON DELETE SET NULL,
  is_active_in_tournament BOOLEAN NOT NULL DEFAULT TRUE,
  is_eliminated BOOLEAN NOT NULL DEFAULT FALSE, -- Eliminated if 3 consecutive losses OR 10 total losses
  consecutive_losses INT NOT NULL DEFAULT 0,
  total_losses INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tournament_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 5. MATCH RULES, CHALLENGES, LIVE MATCHES & MOVE LOGS (from src/types.ts)
-- ----------------------------------------------------------------------------

-- Daily Challenge Limits Tracker
-- Solo: 7/day | Guild member: 3/day | Guild leader: 5/day
CREATE TABLE IF NOT EXISTS public.daily_challenge_quotas (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  tournament_id TEXT NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  challenge_date DATE NOT NULL DEFAULT CURRENT_DATE,
  challenges_used INT NOT NULL DEFAULT 0,
  daily_max_challenges INT NOT NULL DEFAULT 7,
  UNIQUE(user_id, tournament_id, challenge_date)
);

-- Challenges for Territory & Offline Defender Waiting Queue
CREATE TABLE IF NOT EXISTS public.territory_challenges (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  tournament_id TEXT NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  region_id TEXT NOT NULL REFERENCES public.map_regions(id) ON DELETE CASCADE,
  challenger_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  challenger_guild_id TEXT REFERENCES public.guilds(id) ON DELETE SET NULL,
  defender_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  defender_guild_id TEXT REFERENCES public.guilds(id) ON DELETE SET NULL,
  status public.challenge_status NOT NULL DEFAULT 'pending',
  is_queued_offline BOOLEAN NOT NULL DEFAULT FALSE,
  queue_entered_at TIMESTAMPTZ,
  queue_position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- Live Active & Historical Vina Chess Match Instances (models GameState in src/types.ts + ActiveMatchMetagameHUD)
CREATE TABLE IF NOT EXISTS public.live_matches (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  tournament_id TEXT REFERENCES public.tournaments(id) ON DELETE SET NULL,
  region_id TEXT REFERENCES public.map_regions(id) ON DELETE SET NULL,
  match_type public.match_type NOT NULL DEFAULT 'friendly',
  is_tournament_match BOOLEAN NOT NULL DEFAULT FALSE,
  red_player_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  blue_player_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  attacker_name TEXT NOT NULL DEFAULT 'Player',
  defender_name TEXT NOT NULL DEFAULT 'Opponent',
  game_mode public.game_mode NOT NULL DEFAULT 'capture',
  turn public.piece_color NOT NULL DEFAULT 'red',
  board_state JSONB, -- 9x9 Board of (Piece | null)
  captured_pieces JSONB NOT NULL DEFAULT '{"red":[],"blue":[]}'::jsonb,
  move_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  in_check BOOLEAN NOT NULL DEFAULT FALSE,
  pending_action JSONB, -- { kind: 'spy', moved } | { kind: 'revive', candidates } | null
  last_loss JSONB NOT NULL DEFAULT '{"red":[],"blue":[]}'::jsonb,
  revives_left JSONB NOT NULL DEFAULT '{"red":3,"blue":3}'::jsonb,
  current_state_fen TEXT,
  match_status public.match_status NOT NULL DEFAULT 'in_progress',
  winner_color public.piece_color,
  winner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  game_result public.game_result,
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  paused_until TIMESTAMPTZ,
  red_rolex_uses_in_game INT NOT NULL DEFAULT 0 CHECK (red_rolex_uses_in_game BETWEEN 0 AND 2),
  blue_rolex_uses_in_game INT NOT NULL DEFAULT 0 CHECK (blue_rolex_uses_in_game BETWEEN 0 AND 2),
  red_vip3_immortal BOOLEAN NOT NULL DEFAULT FALSE,
  blue_vip3_immortal BOOLEAN NOT NULL DEFAULT FALSE,
  red_vip3_king_revives INT NOT NULL DEFAULT 0 CHECK (red_vip3_king_revives BETWEEN 0 AND 2),
  blue_vip3_king_revives INT NOT NULL DEFAULT 0 CHECK (blue_vip3_king_revives BETWEEN 0 AND 2),
  red_vip3_special_revives INT NOT NULL DEFAULT 0 CHECK (red_vip3_special_revives BETWEEN 0 AND 5),
  blue_vip3_special_revives INT NOT NULL DEFAULT 0 CHECK (blue_vip3_special_revives BETWEEN 0 AND 5),
  sword_of_justice_pending BOOLEAN NOT NULL DEFAULT FALSE,
  spectator_count INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_live_matches_status ON public.live_matches(match_status, started_at DESC);

-- Normalized Move Records (models MoveRecord & Move in src/types.ts)
CREATE TABLE IF NOT EXISTS public.match_moves (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  match_id TEXT NOT NULL REFERENCES public.live_matches(id) ON DELETE CASCADE,
  ply_number INT NOT NULL,
  color public.piece_color NOT NULL,
  piece_type public.piece_type NOT NULL,
  from_file INT NOT NULL CHECK (from_file BETWEEN 0 AND 8),
  from_rank INT NOT NULL CHECK (from_rank BETWEEN 0 AND 8),
  to_file INT NOT NULL CHECK (to_file BETWEEN 0 AND 8),
  to_rank INT NOT NULL CHECK (to_rank BETWEEN 0 AND 8),
  capture_square JSONB,
  capture2_square JSONB, -- Musketeer bounce shot second victim
  promotion public.piece_type,
  captured_pieces JSONB NOT NULL DEFAULT '[]'::jsonb,
  notation TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(match_id, ply_number)
);

-- ----------------------------------------------------------------------------
-- 6. IN-GAME GIFTS, ABILITIES INVENTORY & WEBMASTER CASHOUT
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_item_inventory (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  item_type public.gift_ability_type NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  remaining_uses INT NOT NULL DEFAULT 20 CHECK (remaining_uses >= 0),
  max_uses INT NOT NULL DEFAULT 20,
  unit_price_usd NUMERIC(10, 2) NOT NULL,
  description TEXT DEFAULT '',
  icon TEXT DEFAULT '⚔️',
  is_tradable BOOLEAN NOT NULL DEFAULT TRUE,
  is_redeemable BOOLEAN NOT NULL DEFAULT TRUE,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_inventory_user ON public.user_item_inventory(user_id);

CREATE TABLE IF NOT EXISTS public.webmaster_cashout_requests (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  inventory_item_id TEXT REFERENCES public.user_item_inventory(id) ON DELETE SET NULL,
  item_type public.gift_ability_type NOT NULL,
  remaining_uses INT NOT NULL,
  requested_amount_usd NUMERIC(10, 2) NOT NULL,
  payment_method TEXT NOT NULL, -- 'PayPal', 'USDT', 'Bank Wire'
  payment_details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'paid'
  webmaster_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

-- ----------------------------------------------------------------------------
-- 7. CHAT LOBBIES, MESSAGES & LIVE SPECTATING GIFTS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.chat_lobbies (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  lobby_type TEXT NOT NULL CHECK (lobby_type IN ('global', 'guild')),
  guild_id TEXT REFERENCES public.guilds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  lobby_id TEXT REFERENCES public.chat_lobbies(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'global' CHECK (channel IN ('global', 'guild')),
  guild_id TEXT REFERENCES public.guilds(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  sender_name TEXT NOT NULL,
  sender_avatar TEXT NOT NULL DEFAULT '♟️',
  rank_badge TEXT,
  vip_tier public.vip_tier,
  sender_rank public.guild_rank,
  message_text TEXT NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_channel ON public.chat_messages(channel, created_at DESC);

CREATE TABLE IF NOT EXISTS public.match_spectators (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  match_id TEXT NOT NULL REFERENCES public.live_matches(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(match_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.match_spectator_gifts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  match_id TEXT REFERENCES public.live_matches(id) ON DELETE CASCADE,
  sender_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  target_player_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  target_player_name TEXT NOT NULL,
  gift_name TEXT NOT NULL,
  coin_cost NUMERIC(8, 2) NOT NULL,
  reaction_animation TEXT NOT NULL DEFAULT 'sparkle',
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. TRIGGERS & BUSINESS RULE FUNCTIONS (INCLUDING GOOGLE OAUTH AUTO-PROFILE)
-- ----------------------------------------------------------------------------

-- Mirror the public columns of public.users into public.profile_directory
CREATE OR REPLACE FUNCTION public.sync_profile_directory()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profile_directory (id, username, avatar, wins)
  VALUES (NEW.id, NEW.username, NEW.avatar, NEW.wins)
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    avatar   = EXCLUDED.avatar,
    wins     = EXCLUDED.wins;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_directory ON public.users;
CREATE TRIGGER trg_sync_profile_directory
AFTER INSERT OR UPDATE OF username, avatar, wins ON public.users
FOR EACH ROW EXECUTE FUNCTION public.sync_profile_directory();

-- Backfill the directory for existing profiles
INSERT INTO public.profile_directory (id, username, avatar, wins)
SELECT id, username, avatar, wins FROM public.users
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  avatar   = EXCLUDED.avatar,
  wins     = EXCLUDED.wins;

-- Shared helper: create a profile in public.users (+ wallet & free VIP row)
-- for a given auth.users id. Idempotent (safe to call repeatedly).
CREATE OR REPLACE FUNCTION public.ensure_profile(p_id UUID, p_email TEXT, p_meta JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  meta JSONB := COALESCE(p_meta, '{}'::jsonb);
  raw_name TEXT;
  base_username TEXT;
  final_username TEXT;
  avatar_val TEXT;
  email_val TEXT := p_email;
BEGIN
  raw_name := COALESCE(
    NULLIF(TRIM(meta->>'full_name'), ''),
    NULLIF(TRIM(meta->>'name'), ''),
    NULLIF(TRIM(meta->>'preferred_username'), ''),
    NULLIF(SPLIT_PART(COALESCE(p_email, ''), '@', 1), ''),
    'Player'
  );
  base_username := LEFT(REGEXP_REPLACE(raw_name, '\s+', ' ', 'g'), 32);
  final_username := base_username;

  IF EXISTS (SELECT 1 FROM public.users WHERE username = final_username AND id <> p_id) THEN
    final_username := LEFT(base_username, 25) || '_' || SUBSTR(REPLACE(p_id::text, '-', ''), 1, 6);
  END IF;

  -- email is UNIQUE; don't let a stale row with the same email block the insert
  IF email_val IS NOT NULL AND EXISTS (SELECT 1 FROM public.users WHERE email = email_val AND id <> p_id) THEN
    email_val := NULL;
  END IF;

  avatar_val := COALESCE(
    NULLIF(TRIM(meta->>'avatar_url'), ''),
    NULLIF(TRIM(meta->>'picture'), ''),
    '♟️'
  );

  BEGIN
    INSERT INTO public.users (id, username, email, avatar)
    VALUES (p_id, final_username, email_val, avatar_val)
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN unique_violation THEN
    final_username := LEFT(base_username, 20) || '_' || REPLACE(p_id::text, '-', '');
    INSERT INTO public.users (id, username, email, avatar)
    VALUES (p_id, LEFT(final_username, 60), NULL, avatar_val)
    ON CONFLICT (id) DO NOTHING;
  END;

  INSERT INTO public.wallets (user_id, game_coins)
  VALUES (p_id, 0.00)
  ON CONFLICT (user_id) DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM public.user_vip_subscriptions WHERE user_id = p_id) THEN
    INSERT INTO public.user_vip_subscriptions (user_id, tier, monthly_cost, is_active)
    VALUES (p_id, 'free', 0.00, TRUE);
  END IF;
END;
$$;

-- Trigger: auto-create a profile whenever a new user signs in via Google OAuth
-- for the first time (a row is inserted into auth.users).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.ensure_profile(NEW.id, NEW.email, NEW.raw_user_meta_data);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill: create profiles for Google accounts that signed in before this
-- trigger existed (or whose profile was removed by the legacy upgrade).
DO $$
DECLARE
  au RECORD;
BEGIN
  FOR au IN
    SELECT a.id, a.email, a.raw_user_meta_data
    FROM auth.users a
    LEFT JOIN public.users u ON u.id = a.id
    WHERE u.id IS NULL
  LOOP
    PERFORM public.ensure_profile(au.id, au.email, au.raw_user_meta_data);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_wallets_updated_at ON public.wallets;
CREATE TRIGGER trg_wallets_updated_at
BEFORE UPDATE ON public.wallets
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_guilds_updated_at ON public.guilds;
CREATE TRIGGER trg_guilds_updated_at
BEFORE UPDATE ON public.guilds
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Ensure Guild capacity never exceeds 200
CREATE OR REPLACE FUNCTION public.check_guild_capacity()
RETURNS TRIGGER AS $$
DECLARE
  current_count INT;
BEGIN
  SELECT COUNT(*) INTO current_count FROM public.guild_members WHERE guild_id = NEW.guild_id;
  IF current_count >= 200 THEN
    RAISE EXCEPTION 'Guild capacity exceeded: maximum 200 members allowed.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guild_capacity ON public.guild_members;
CREATE TRIGGER trg_guild_capacity
BEFORE INSERT ON public.guild_members
FOR EACH ROW EXECUTE FUNCTION public.check_guild_capacity();

-- Automatically track elimination when losses reach 3 consecutive OR 10 total
CREATE OR REPLACE FUNCTION public.check_tournament_elimination()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.consecutive_losses >= 3 OR NEW.total_losses >= 10 THEN
    NEW.is_eliminated := TRUE;
    -- Revert owned map regions in this tournament back to neutral
    UPDATE public.tournament_region_ownership
    SET owner_user_id = NULL,
        owner_guild_id = NULL,
        owner_name = 'Unclaimed Territory',
        owner_type = 'neutral',
        is_base_map = FALSE,
        under_attack = FALSE
    WHERE tournament_id = NEW.tournament_id
      AND owner_user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_tournament_elimination ON public.tournament_registrations;
CREATE TRIGGER trg_tournament_elimination
BEFORE UPDATE ON public.tournament_registrations
FOR EACH ROW EXECUTE FUNCTION public.check_tournament_elimination();

-- ----------------------------------------------------------------------------
-- 9. SEED DATA (32 Map Regions, Current Month Tournament, Global Chat Lobby)
-- ----------------------------------------------------------------------------

INSERT INTO public.map_regions (id, region_number, name, continent, strategic_value, coord_x, coord_y, flag_emoji, description)
VALUES
  ('reg_1',  1,  'North America',   'North America', 140, 17.0, 25.0, '🌲', 'Expansive northern territory spanning fortified boreal forestry and plains.'),
  ('reg_2',  2,  'Central America', 'North America', 130, 17.0, 42.0, '☀️', 'Strategic tropical isthmus linking northern and southern continental campaigns.'),
  ('reg_3',  3,  'Green Land',      'North America', 110, 33.0, 15.0, '❄️', 'Frozen northern island redoubt commanding transatlantic passage.'),
  ('reg_4',  4,  'Latin America',   'South America', 150, 24.0, 60.0, '🌴', 'Vast southern continent with dense river valleys, mountain bastions, and plains.'),
  ('reg_5',  5,  'England',         'Europe',        160, 39.0, 26.0, '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Island stronghold commanding maritime naval lines and coastal defense.'),
  ('reg_6',  6,  'France',          'Europe',        145, 41.0, 29.0, '🍷', 'Central European crossway heartland with historic chivalric forts.'),
  ('reg_7',  7,  'Iberia',          'Europe',        135, 40.0, 34.0, '🛡️', 'Peninsular gateway controlling the Mediterranean straits and Atlantic access.'),
  ('reg_8',  8,  'Italy',           'Europe',        140, 44.0, 32.0, '🏛️', 'Maritime peninsula commanding Mediterranean commerce and fortifications.'),
  ('reg_9',  9,  'Central Europe',  'Europe',        155, 45.0, 29.0, '🏰', 'Dense continental crossroad fortified with castles and engineering bastions.'),
  ('reg_10', 10, 'Norse Land',      'Europe',        130, 45.0, 18.0, '⚔️', 'Rugged northern fjord redoubts and maritime seafaring camps.'),
  ('reg_11', 11, 'Baltic State',    'Europe',        125, 48.0, 21.0, '🛡️', 'Coastal trade and tactical choke point guarding eastern maritime gulfs.'),
  ('reg_12', 12, 'Russia',          'Asia',          165, 64.0, 19.0, '🐻', 'Massive northern Eurasian territory spanning dense taiga and tundra.'),
  ('reg_13', 13, 'Mongolia',        'Asia',          140, 71.0, 28.0, '🏹', 'Open grassland plateaus famed for rapid mobile cavalry sweeps.'),
  ('reg_14', 14, 'Indonesia',       'Asia',          135, 74.0, 55.0, '🌴', 'Equatorial island chain connecting the Indian and Pacific ocean campaigns.'),
  ('reg_15', 15, 'Australia',       'Oceania',       140, 74.0, 67.0, '🦘', 'Expansive red earth continent featuring rugged outback defenses and eastern ports.'),
  ('reg_16', 16, 'China',           'Asia',          170, 68.0, 35.0, '🐉', 'Dynastic heartland commanding fertile river basins and imperial citadels.'),
  ('reg_17', 17, 'Sea Of Japan',    'Asia',          160, 74.0, 33.0, '🌸', 'Island stronghold commanding tactical maritime discipline and sea lanes.'),
  ('reg_18', 18, 'Philippines',     'Asia',          125, 74.0, 44.0, '🌺', 'Archipelago of tropical islands guarding western Pacific trade passages.'),
  ('reg_19', 19, 'Central Asia',    'Asia',          130, 58.0, 27.0, '🐎', 'Vast steppes and trade oasis network of the ancient Silk Road.'),
  ('reg_20', 20, 'Southeast Asia',  'Asia',          175, 67.0, 43.0, '🇻🇳', 'Historic cradle of Vina Chess (Cờ Nhân Đức) fortified with delta defenses.'),
  ('reg_21', 21, 'Mideast',         'Middle East',   140, 53.0, 39.0, '🕌', 'Arid desert peninsula with fortified oasis bastions and trading roads.'),
  ('reg_22', 22, 'East Africa',     'Africa',        140, 48.0, 47.0, '🏺', 'Historic Nile delta and highland crossroads bordering the Red Sea.'),
  ('reg_23', 23, 'East Europe',     'Europe',        135, 51.0, 27.0, '🦅', 'Vast fertile plains and strategic buffer between western castles and the steppes.'),
  ('reg_24', 24, 'Central Africa',  'Africa',        120, 45.0, 54.0, '🌿', 'Dense equatorial basin shielded by impenetrable jungle and riverways.'),
  ('reg_25', 25, 'South Africa',    'Africa',        135, 46.0, 69.0, '⚓', 'Strategic southern vantage commanding global maritime shipping lanes.'),
  ('reg_26', 26, 'Madagascar',      'Africa',        115, 52.0, 63.0, '🏝️', 'Isolated oceanic island redoubt in the southern Indian waters.'),
  ('reg_27', 27, 'West Africa',     'Africa',        120, 40.0, 43.0, '🏜️', 'Expansive gold and salt caravan territory across the western Sahara and coast.'),
  ('reg_28', 28, 'Caucasus',        'Middle East',   130, 55.0, 29.0, '⛰️', 'High mountain fortress chain between the Black and Caspian Seas.'),
  ('reg_29', 29, 'Iran',            'Middle East',   135, 55.0, 35.0, '🏛️', 'Fortified mountain plateau guarding transit between the Middle East and Central Asia.'),
  ('reg_30', 30, 'India',           'Asia',          150, 60.0, 41.0, '🐘', 'Vast southern Asian peninsula featuring war elephant regiments and royal palaces.'),
  ('reg_31', 31, 'Byzantium',       'Europe',        150, 48.0, 33.0, '👑', 'Ancient imperial crossroad bridging European empires and Anatolian passes.'),
  ('reg_32', 32, 'Antarctica',      'Oceania',       110, 50.0, 93.0, '🧊', 'Frozen southern continent outpost testing endurance and survival.')
ON CONFLICT (id) DO UPDATE SET
  region_number   = EXCLUDED.region_number,
  name            = EXCLUDED.name,
  continent       = EXCLUDED.continent,
  strategic_value = EXCLUDED.strategic_value,
  coord_x         = EXCLUDED.coord_x,
  coord_y         = EXCLUDED.coord_y,
  flag_emoji      = EXCLUDED.flag_emoji,
  description     = EXCLUDED.description;

INSERT INTO public.tournaments (
  id,
  title,
  month_season,
  current_day_number,
  total_days,
  phase,
  grand_prize_pool,
  single_player_prize
)
VALUES (
  'season_active',
  'Vina World Championship',
  to_char(NOW(), 'YYYY-MM'),
  EXTRACT(DAY FROM NOW())::int,
  EXTRACT(DAY FROM (date_trunc('month', NOW()) + INTERVAL '1 month' - INTERVAL '1 day'))::int,
  CASE
    WHEN EXTRACT(DAY FROM NOW())::int <= 7 THEN 'phase_1_qualification'::public.tournament_phase
    WHEN EXTRACT(DAY FROM NOW())::int < EXTRACT(DAY FROM (date_trunc('month', NOW()) + INTERVAL '1 month' - INTERVAL '1 day'))::int - 4 THEN 'phase_2_conquest'::public.tournament_phase
    ELSE 'season_lockout'::public.tournament_phase
  END,
  1500.00,
  200.00
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tournament_region_ownership (tournament_id, region_id, owner_name, owner_type, is_base_map, defense_garrison, under_attack)
SELECT 'season_active', mr.id, 'Unclaimed Territory', 'neutral', FALSE, 100, FALSE
FROM public.map_regions mr
ON CONFLICT (tournament_id, region_id) DO NOTHING;

INSERT INTO public.chat_lobbies (id, lobby_type, title)
VALUES ('lobby_global', 'global', 'Global War Council & Match Finder')
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 10. GRANTS & auth.uid() ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Revoke broad anon write privileges; anon may only read public map/tournament catalogs
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT ON public.map_regions, public.tournaments TO anon;

-- Authenticated users get table privileges governed by RLS below
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT SELECT ON public.public_profiles TO authenticated;
-- profile_directory is read-only for clients (written only by the sync trigger)
REVOKE INSERT, UPDATE, DELETE ON public.profile_directory FROM authenticated;
-- payment_transactions is written exclusively by /api/redeem-squarespace (service_role)
REVOKE INSERT, UPDATE, DELETE ON public.payment_transactions FROM anon, authenticated;
REVOKE ALL ON public.public_profiles FROM anon;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;

-- Undo default privileges granted to anon by the earlier pre-auth script
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- ensure_profile is internal (used by the auth trigger); clients must not call it
REVOKE EXECUTE ON FUNCTION public.ensure_profile(UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_profile_directory() FROM PUBLIC, anon, authenticated;

-- Enable RLS on all tables and remove any legacy anon_full_access_* policies
DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'users',
    'profile_directory',
    'wallets',
    'coin_transactions',
    'payment_transactions',
    'user_vip_subscriptions',
    'guilds',
    'guild_members',
    'tournaments',
    'map_regions',
    'tournament_region_ownership',
    'tournament_registrations',
    'daily_challenge_quotas',
    'territory_challenges',
    'live_matches',
    'match_moves',
    'user_item_inventory',
    'webmaster_cashout_requests',
    'chat_lobbies',
    'chat_messages',
    'match_spectators',
    'match_spectator_gifts'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', 'anon_full_access_' || tbl, tbl);
  END LOOP;
END $$;

-- 10a. Private User Profile, Wallet, Inventory & VIP Status (strict auth.uid())
DROP POLICY IF EXISTS "users_select_own" ON public.users;
CREATE POLICY "users_select_own" ON public.users
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "users_insert_own" ON public.users;
CREATE POLICY "users_insert_own" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "wallets_own_all" ON public.wallets;
CREATE POLICY "wallets_own_all" ON public.wallets
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "coin_transactions_select_own" ON public.coin_transactions;
CREATE POLICY "coin_transactions_select_own" ON public.coin_transactions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "coin_transactions_insert_own" ON public.coin_transactions;
CREATE POLICY "coin_transactions_insert_own" ON public.coin_transactions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Squarespace payment redemptions: players may only view their own redeemed orders;
-- inserts/updates are restricted to service_role via /api/redeem-squarespace.
DROP POLICY IF EXISTS "payment_transactions_select_own" ON public.payment_transactions;
CREATE POLICY "payment_transactions_select_own" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- VIP Status: players can only read/create/update their own VIP subscriptions
DROP POLICY IF EXISTS "vip_subscriptions_select_own" ON public.user_vip_subscriptions;
CREATE POLICY "vip_subscriptions_select_own" ON public.user_vip_subscriptions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "vip_subscriptions_insert_own" ON public.user_vip_subscriptions;
CREATE POLICY "vip_subscriptions_insert_own" ON public.user_vip_subscriptions
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "vip_subscriptions_update_own" ON public.user_vip_subscriptions;
CREATE POLICY "vip_subscriptions_update_own" ON public.user_vip_subscriptions
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Inventory: players can only access & modify their own items
DROP POLICY IF EXISTS "inventory_select_own" ON public.user_item_inventory;
CREATE POLICY "inventory_select_own" ON public.user_item_inventory
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "inventory_insert_own" ON public.user_item_inventory;
CREATE POLICY "inventory_insert_own" ON public.user_item_inventory
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "inventory_update_own" ON public.user_item_inventory;
CREATE POLICY "inventory_update_own" ON public.user_item_inventory
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "inventory_delete_own" ON public.user_item_inventory;
CREATE POLICY "inventory_delete_own" ON public.user_item_inventory
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "cashout_requests_own" ON public.webmaster_cashout_requests;
CREATE POLICY "cashout_requests_own" ON public.webmaster_cashout_requests
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "daily_challenge_quotas_own" ON public.daily_challenge_quotas;
CREATE POLICY "daily_challenge_quotas_own" ON public.daily_challenge_quotas
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Public profile directory (backs the security_invoker public_profiles view):
-- any signed-in player may read names/avatars/wins; no client writes.
DROP POLICY IF EXISTS "profile_directory_select_authenticated" ON public.profile_directory;
CREATE POLICY "profile_directory_select_authenticated" ON public.profile_directory
  FOR SELECT TO authenticated
  USING (true);

-- 10b. Guilds & Guild Members
DROP POLICY IF EXISTS "guilds_select_authenticated" ON public.guilds;
CREATE POLICY "guilds_select_authenticated" ON public.guilds
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "guilds_insert_leader" ON public.guilds;
CREATE POLICY "guilds_insert_leader" ON public.guilds
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = leader_id);

DROP POLICY IF EXISTS "guilds_update_leader" ON public.guilds;
CREATE POLICY "guilds_update_leader" ON public.guilds
  FOR UPDATE TO authenticated
  USING (auth.uid() = leader_id)
  WITH CHECK (auth.uid() = leader_id);

DROP POLICY IF EXISTS "guilds_delete_leader" ON public.guilds;
CREATE POLICY "guilds_delete_leader" ON public.guilds
  FOR DELETE TO authenticated
  USING (auth.uid() = leader_id);

DROP POLICY IF EXISTS "guild_members_select_authenticated" ON public.guild_members;
CREATE POLICY "guild_members_select_authenticated" ON public.guild_members
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "guild_members_insert_self" ON public.guild_members;
CREATE POLICY "guild_members_insert_self" ON public.guild_members
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "guild_members_update_self_or_leader" ON public.guild_members;
CREATE POLICY "guild_members_update_self_or_leader" ON public.guild_members
  FOR UPDATE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND g.leader_id = auth.uid())
  )
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND g.leader_id = auth.uid())
  );

DROP POLICY IF EXISTS "guild_members_delete_self_or_leader" ON public.guild_members;
CREATE POLICY "guild_members_delete_self_or_leader" ON public.guild_members
  FOR DELETE TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM public.guilds g WHERE g.id = guild_id AND g.leader_id = auth.uid())
  );

-- 10c. Public Map Regions, Tournaments & Territory Ownership
DROP POLICY IF EXISTS "map_regions_public_read" ON public.map_regions;
CREATE POLICY "map_regions_public_read" ON public.map_regions
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "tournaments_public_read" ON public.tournaments;
CREATE POLICY "tournaments_public_read" ON public.tournaments
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "region_ownership_select_authenticated" ON public.tournament_region_ownership;
CREATE POLICY "region_ownership_select_authenticated" ON public.tournament_region_ownership
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "region_ownership_modify_authenticated" ON public.tournament_region_ownership;
CREATE POLICY "region_ownership_modify_authenticated" ON public.tournament_region_ownership
  FOR ALL TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "tournament_registrations_select_authenticated" ON public.tournament_registrations;
CREATE POLICY "tournament_registrations_select_authenticated" ON public.tournament_registrations
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "tournament_registrations_own_write" ON public.tournament_registrations;
CREATE POLICY "tournament_registrations_own_write" ON public.tournament_registrations
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "tournament_registrations_own_update" ON public.tournament_registrations;
CREATE POLICY "tournament_registrations_own_update" ON public.tournament_registrations
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 10d. Challenges, Live Matches & Move Logs
DROP POLICY IF EXISTS "territory_challenges_select_authenticated" ON public.territory_challenges;
CREATE POLICY "territory_challenges_select_authenticated" ON public.territory_challenges
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "territory_challenges_insert_challenger" ON public.territory_challenges;
CREATE POLICY "territory_challenges_insert_challenger" ON public.territory_challenges
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = challenger_user_id);

DROP POLICY IF EXISTS "territory_challenges_update_participants" ON public.territory_challenges;
CREATE POLICY "territory_challenges_update_participants" ON public.territory_challenges
  FOR UPDATE TO authenticated
  USING (auth.uid() = challenger_user_id OR auth.uid() = defender_user_id)
  WITH CHECK (auth.uid() = challenger_user_id OR auth.uid() = defender_user_id);

DROP POLICY IF EXISTS "live_matches_select_authenticated" ON public.live_matches;
CREATE POLICY "live_matches_select_authenticated" ON public.live_matches
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "live_matches_modify_players" ON public.live_matches;
CREATE POLICY "live_matches_modify_players" ON public.live_matches
  FOR ALL TO authenticated
  USING (auth.uid() = red_player_id OR auth.uid() = blue_player_id)
  WITH CHECK (auth.uid() = red_player_id OR auth.uid() = blue_player_id);

DROP POLICY IF EXISTS "match_moves_select_authenticated" ON public.match_moves;
CREATE POLICY "match_moves_select_authenticated" ON public.match_moves
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "match_moves_insert_players" ON public.match_moves;
CREATE POLICY "match_moves_insert_players" ON public.match_moves
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.live_matches m
      WHERE m.id = match_id
        AND (m.red_player_id = auth.uid() OR m.blue_player_id = auth.uid())
    )
  );

-- 10e. Chat Lobbies, Messages & Spectator Gifts
DROP POLICY IF EXISTS "chat_lobbies_select_authenticated" ON public.chat_lobbies;
CREATE POLICY "chat_lobbies_select_authenticated" ON public.chat_lobbies
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "chat_messages_select_channel" ON public.chat_messages;
CREATE POLICY "chat_messages_select_channel" ON public.chat_messages
  FOR SELECT TO authenticated
  USING (
    channel = 'global'
    OR EXISTS (
      SELECT 1 FROM public.guild_members gm
      WHERE gm.guild_id = chat_messages.guild_id
        AND gm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "chat_messages_insert_own" ON public.chat_messages;
CREATE POLICY "chat_messages_insert_own" ON public.chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    (is_system = FALSE AND auth.uid() = user_id)
    OR (is_system = TRUE AND user_id IS NULL AND auth.uid() IS NOT NULL)
  );

DROP POLICY IF EXISTS "match_spectators_select_authenticated" ON public.match_spectators;
CREATE POLICY "match_spectators_select_authenticated" ON public.match_spectators
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "match_spectators_own_manage" ON public.match_spectators;
CREATE POLICY "match_spectators_own_manage" ON public.match_spectators
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "spectator_gifts_select_authenticated" ON public.match_spectator_gifts;
CREATE POLICY "spectator_gifts_select_authenticated" ON public.match_spectator_gifts
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "spectator_gifts_insert_sender" ON public.match_spectator_gifts;
CREATE POLICY "spectator_gifts_insert_sender" ON public.match_spectator_gifts
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = sender_user_id);
