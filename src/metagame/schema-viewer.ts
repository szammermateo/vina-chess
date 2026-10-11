// ============================================================================
// Database Architecture & Schema Explorer
// ============================================================================

export function renderSchemaViewer(container: HTMLElement) {
  container.innerHTML = `
    <div class="schema-viewer-container">
      <div class="schema-header">
        <h2>🗄️ Metagame Database Architecture & System Blueprints</h2>
        <p class="schema-sub">
          Enterprise PostgreSQL relational schema powering 32 map regions, 12-tier guild ranks, 2-phase tournaments, game coin wallets, and VIP immortality.
        </p>
      </div>

      <!-- Entity Relationship Blueprint Summary -->
      <div class="schema-er-card">
        <h3>📐 Relational Domain Entity Diagram</h3>
        <div class="er-mermaid-diagram">
          <pre class="schema-code-block">
┌─────────────────┐       1:1       ┌──────────────────┐
│      users      ├─────────────────┤     wallets      │ (game_coins, min 20, $1=1)
└────────┬────────┘                 └──────────────────┘
         │ 1:N                              │ 1:N
         │                                  ▼
         │                         ┌───────────────────┐
         │                         │ coin_transactions │
         │                         └───────────────────┘
         │ 1:N
         ▼
┌─────────────────┐       1:N       ┌──────────────────┐
│     guilds      ├─────────────────┤  guild_members   │ (12 Ranks, is_elite: rank >= 4)
└────────┬────────┘                 └──────────────────┘
         │
         │ 1:N (Tournament Roster up to 20 spots)
         ▼
┌─────────────────┐       1:32      ┌──────────────────────────────┐
│   tournaments   ├─────────────────┤ tournament_region_ownership  │ (32 World Regions)
└────────┬────────┘                 └──────────────┬───────────────┘
         │                                         │
         │ 1:N                                     ▼
         ▼                                  ┌──────────────────────────────┐
┌─────────────────────────────┐             │      map_regions (1..32)     │
│  tournament_registrations   │             └──────────────────────────────┘
│  (consecutive_losses < 3    │
│   total_losses < 10)        │
└────────┬────────────────────┘
         │
         ▼
┌─────────────────────────────┐       1:N   ┌──────────────────────────────┐
│     territory_challenges    ├─────────────┤         live_matches         │ (Mini Defending Map HUD)
│  (offline defender queue)   │             └──────────────┬───────────────┘
└─────────────────────────────┘                            │
                                                           ▼
                                            ┌──────────────────────────────┐
                                            │     match_spectator_gifts    │
                                            └──────────────────────────────┘
          </pre>
        </div>
      </div>

      <!-- SQL Table Schemas and Code Explorer -->
      <div class="schema-code-section">
        <div class="scs-header">
          <h3>📜 DDL Specification (PostgreSQL / Supabase Schema)</h3>
          <span class="file-tag">src/metagame/schema.sql</span>
        </div>
        <pre class="sql-code-display"><code>-- 1. Guild 12-Rank Enum & Elite Member Classification
CREATE TYPE guild_rank AS ENUM (
  'pikeman',        -- Rank 1 (Standard, 3 ch/day)
  'swordman',       -- Rank 2 (Standard, 3 ch/day)
  'knight',         -- Rank 3 (Standard, 3 ch/day)
  'squad_leader',   -- Rank 4 (Elite Threshold, 3 ch/day)
  'royal_guard',    -- Rank 5 (Elite, 3 ch/day)
  'lieutenant',     -- Rank 6 (Elite, 3 ch/day)
  'captain',        -- Rank 7 (Elite, 3 ch/day)
  'brigadier',      -- Rank 8 (Elite, 3 ch/day)
  'general',        -- Rank 9 (Elite, 3 ch/day)
  'marshal',        -- Rank 10 (Elite, 3 ch/day)
  'governor',       -- Rank 11 (Elite, 3 ch/day)
  'king'            -- Rank 12 (Leader, 5 ch/day, can promote)
);

-- 2. Guilds Table with 200 Member Capacity Constraint
CREATE TABLE guilds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(60) UNIQUE NOT NULL,
  tag VARCHAR(6) UNIQUE NOT NULL,
  leader_id UUID NOT NULL REFERENCES users(id),
  vip_tier vip_tier NOT NULL DEFAULT 'vip_2',
  is_vip3_immortal BOOLEAN NOT NULL DEFAULT FALSE, -- $300/mo Immortality
  banner_active BOOLEAN NOT NULL DEFAULT FALSE,   -- $50/mo War Banner
  max_capacity INT NOT NULL DEFAULT 200,          -- Max 200 members
  treasury_coins NUMERIC(12, 2) NOT NULL DEFAULT 0.00
);

-- 3. 32 Real World Conquerable Regions
CREATE TABLE map_regions (
  id VARCHAR(32) PRIMARY KEY,
  region_number INT UNIQUE NOT NULL CHECK (region_number BETWEEN 1 AND 32),
  name VARCHAR(60) NOT NULL,
  continent VARCHAR(40) NOT NULL,
  strategic_value INT NOT NULL DEFAULT 100,
  is_base_map BOOLEAN NOT NULL DEFAULT FALSE
);

-- 4. Tournament Registrations & Elimination Rules
CREATE TABLE tournament_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guild_id UUID REFERENCES guilds(id),
  is_eliminated BOOLEAN NOT NULL DEFAULT FALSE,
  consecutive_losses INT NOT NULL DEFAULT 0,  -- Kicked if >= 3
  total_losses INT NOT NULL DEFAULT 0         -- Kicked if >= 10
);

-- 5. Trigger for Tournament Elimination
CREATE OR REPLACE FUNCTION check_tournament_elimination()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.consecutive_losses >= 3 OR NEW.total_losses >= 10 THEN
    NEW.is_eliminated := TRUE;
    DELETE FROM tournament_region_ownership 
    WHERE tournament_id = NEW.tournament_id AND owner_user_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;</code></pre>
      </div>
    </div>
  `;
}
