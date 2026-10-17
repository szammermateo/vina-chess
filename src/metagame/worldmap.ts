// ============================================================================
// Interactive Geographically Accurate World Map (32 Strategic Territories)
// Uses Static Antique Map Background Image & Absolute HTML/CSS Challenge Nodes
// Territory Inspector positioned to the Right of the World Map
// Reverted Authentic Territory Names (Strictly Zero Fictional Medieval Names)
// ============================================================================

import { metagame } from './store';
import { MapRegion } from './types';

const CAMPAIGN_ROUTES: [string, string][] = [
  ['reg_1', 'reg_2'],   // #1 <-> #2
  ['reg_2', 'reg_4'],   // #2 <-> #4
  ['reg_1', 'reg_3'],   // #1 <-> #3
  ['reg_3', 'reg_10'],  // #3 <-> #10
  ['reg_5', 'reg_6'],   // #5 <-> #6
  ['reg_5', 'reg_10'],  // #5 <-> #10
  ['reg_5', 'reg_9'],   // #5 <-> #9
  ['reg_12', 'reg_13'], // #12 <-> #13
  ['reg_13', 'reg_16'], // #13 <-> #16
  ['reg_16', 'reg_17'], // #16 <-> #17
  ['reg_20', 'reg_14'], // #20 <-> #14
  ['reg_14', 'reg_15'], // #14 <-> #15
];

export function renderWorldMap(container: HTMLElement, onSelectRegionForMatch?: (region: MapRegion) => void) {
  const regions = metagame.getRegions();
  const user = metagame.getUser();
  const guild = metagame.getGuild();
  const tournament = metagame.getTournament();

  let selectedRegionId: string = user.assignedRegionId || (regions[0]?.id || 'reg_1');
  let activeFilter: string = 'all';

  const controlledCount = guild
    ? regions.filter((r) => r.currentOwnerName === guild.name).length
    : regions.filter((r) => r.currentOwnerName === user.username).length;

  container.innerHTML = `
    <div class="map-view-container">
      <div class="map-header">
        <div class="map-title-block">
          <h2>🌍 Global War Map: 32 Conquerable Territories</h2>
          <p class="map-subtitle">
            Tournament Season 10 &bull; 
            <span class="badge ${tournament.phase === 'phase_2_conquest' ? 'badge-gold' : 'badge-blue'}">
              ${tournament.phase === 'phase_1_qualification' ? 'Phase 1: Free-For-All' : tournament.phase === 'phase_2_conquest' ? 'Phase 2: Base Defense & Conquest' : 'Season Lockout'}
            </span>
            &bull; Day ${tournament.currentDay}/${tournament.totalDays || 30}
          </p>
        </div>
        <div class="map-stats-chips">
          <div class="chip">⚔️ Daily Challenges: <strong>${user.dailyChallengesUsed}/${user.dailyChallengesMax}</strong></div>
          <div class="chip">🛡️ Controlled: <strong>${controlledCount} Regions</strong></div>
          <div class="chip">💀 Elimination Streak: <strong>${user.consecutiveLosses}/3 (Total: ${user.totalLosses}/10)</strong></div>
        </div>
      </div>

      <div class="map-controls-bar">
        <div class="filter-buttons" id="continent-filters">
          <button class="filter-btn active" data-continent="all">All (32)</button>
          <button class="filter-btn" data-continent="North America">North America (3)</button>
          <button class="filter-btn" data-continent="South America">South America (1)</button>
          <button class="filter-btn" data-continent="Europe">Europe (8)</button>
          <button class="filter-btn" data-continent="Africa">Africa (5)</button>
          <button class="filter-btn" data-continent="Asia">Asia (9)</button>
          <button class="filter-btn" data-continent="Middle East">Middle East (4)</button>
          <button class="filter-btn" data-continent="Oceania">Oceania (2)</button>
        </div>
        <div class="map-legend">
          <span class="legend-item"><span class="dot guild-dot"></span> Guild Owned</span>
          <span class="legend-item"><span class="dot solo-dot"></span> Solo Champion</span>
          <span class="legend-item"><span class="dot neutral-dot"></span> Neutral</span>
          <span class="legend-item"><span class="dot base-dot"></span> Base Fortress</span>
        </div>
      </div>

      <!-- Main War Arena: Static Background World Map on Left, Territory Inspector on Right -->
      <div class="war-arena-layout">
        <!-- 1. The Battle Scroll Frame with Static World Map Image and Absolute Challenge Nodes -->
        <div class="battle-scroll-frame" id="world-map-wrapper">
          <div class="static-world-map-viewport" id="world-map-viewport">
            <!-- Authentic High-Resolution Cartography Background Image -->
            <img 
              src="/world-map.jpg" 
              alt="Geographically Accurate Global War Map" 
              class="world-map-bg-image" 
              id="world-map-bg-image"
              loading="eager"
            />

            <!-- Scalable Campaign Routes Connecting Adjacent Nodes -->
            <svg class="map-routes-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              ${CAMPAIGN_ROUTES.map(([idA, idB]) => {
                const regA = regions.find((r) => r.id === idA);
                const regB = regions.find((r) => r.id === idB);
                if (!regA || !regB) return '';
                return `
                  <line 
                    x1="${regA.coordinates.x}" 
                    y1="${regA.coordinates.y}" 
                    x2="${regB.coordinates.x}" 
                    y2="${regB.coordinates.y}" 
                    vector-effect="non-scaling-stroke"
                  />
                `;
              }).join('')}
            </svg>

            <!-- 32 Absolute Positioned Interactive Challenge Nodes Overlaying Territories -->
            <div class="map-nodes-overlay" id="map-nodes-overlay">
              ${regions
                .map((reg) => {
                  const isSelected = reg.id === selectedRegionId;
                  const isUserGuild = guild && reg.currentOwnerName === guild.name;
                  const isBase = reg.isBaseMap;

                  let ownerClass = 'node-neutral';
                  if (reg.currentOwnerType === 'guild') {
                    ownerClass = isUserGuild ? 'node-guild-owned' : 'node-enemy-guild';
                  } else if (reg.currentOwnerType === 'solo') {
                    ownerClass = 'node-solo-owned';
                  }

                  return `
                    <button 
                      type="button"
                      class="map-challenge-node ${isSelected ? 'node-selected' : ''} ${isBase ? 'node-base' : ''} ${ownerClass} ${reg.underAttack ? 'node-under-attack' : ''}" 
                      data-region-id="${reg.id}" 
                      style="left: ${reg.coordinates.x}%; top: ${reg.coordinates.y}%;"
                      title="${reg.name} (#${reg.number})"
                      aria-label="Sector ${reg.number}: ${reg.name}"
                    >
                      <span class="node-num">${reg.number}</span>
                      <div class="node-tooltip">
                        <span class="tt-num">SECTOR #${reg.number} &bull; ${reg.continent.toUpperCase()}</span>
                        <span class="tt-name">${reg.name}</span>
                        <span class="tt-owner">⚔️ ${reg.currentOwnerName}</span>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>

        <!-- 2. Selected Territory Inspector Card (Positioned to the Right of the World Map) -->
        <div class="territory-inspector-card" id="territory-inspector"></div>
      </div>

      <div class="map-hint">💡 Click any numbered challenge node on the map, or select from the 32 Territory Garrison Directory cards below to inspect and initiate battle.</div>

      <!-- Quick 32-Region Grid Browser (Full Width Below) -->
      <div class="region-browser-section">
        <h3>⚔️ Territory Garrison Directory (32 Strategic Sectors)</h3>
        <div class="region-cards-grid" id="region-cards-grid"></div>
      </div>
    </div>
  `;

  const inspectorEl = container.querySelector<HTMLElement>('#territory-inspector')!;
  const cardsGridEl = container.querySelector<HTMLElement>('#region-cards-grid')!;
  const filterBtns = container.querySelectorAll<HTMLButtonElement>('.filter-btn');

  function updateInspector() {
    const reg = regions.find((r) => r.id === selectedRegionId) || regions[0];
    const isUserGuild = guild && reg.currentOwnerName === guild.name;
    const isOwnTerritory = isUserGuild || (reg.currentOwnerType === 'solo' && reg.currentOwnerName === user.username);
    const hpPercent = Math.min(100, Math.round((reg.garrisonDefense / 650) * 100));

    inspectorEl.innerHTML = `
      <div class="inspector-header ${isUserGuild ? 'own-guild-border' : ''}">
        <div class="inspector-flag-box">${reg.flagEmoji}</div>
        <div class="inspector-title-area">
          <div class="inspector-num">Sector #${reg.number} &bull; ${reg.continent}</div>
          <h4>${reg.name.toUpperCase()}</h4>
        </div>
        <span class="badge ${reg.isBaseMap ? 'badge-gold' : 'badge-neutral'}">${reg.isBaseMap ? 'BASE MAP FORTRESS' : 'NEUTRAL OUTPOST'}</span>
      </div>

      <p class="inspector-desc">${reg.description}</p>

      <div class="inspector-meta-grid">
        <div class="meta-item">
          <span class="meta-label">CURRENT CONTROLLER</span>
          <span class="meta-value ${isUserGuild ? 'text-gold' : 'text-crimson'}">
            ${reg.currentOwnerName}
            <small>(${reg.currentOwnerType.toUpperCase()})</small>
          </span>
        </div>
        <div class="meta-item">
          <span class="meta-label">STRATEGIC VALUE</span>
          <span class="meta-value text-gold">⭐ ${reg.strategicValue}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">DEFENSE STRENGTH</span>
          <span class="meta-value">🛡️ ${reg.garrisonDefense}</span>
        </div>
        <div class="meta-item">
          <span class="meta-label">SIEGE STATUS</span>
          <span class="meta-value ${reg.underAttack ? 'text-red' : 'text-green'}">
            ${reg.underAttack ? '⚠️ UNDER ASSAULT' : '✅ SECURE'}
          </span>
        </div>
      </div>

      <div class="hp-bar-wrapper">
        <div class="hp-bar-label">
          <span>Garrison Fortification</span>
          <span>${reg.garrisonDefense} / 650</span>
        </div>
        <div class="hp-bar-track">
          <div class="hp-bar-fill" style="width: ${hpPercent}%; background: ${isUserGuild ? 'var(--tarnished-gold)' : 'var(--crimson)'};"></div>
        </div>
      </div>

      <div class="inspector-actions">
        ${
          isOwnTerritory
            ? `
              <button class="btn btn-secondary full-width" disabled>
                🛡️ You Currently Defend This Sector
              </button>
            `
            : `
              <button class="btn btn-challenge full-width" id="btn-challenge-territory">
                ⚔️ CHALLENGE FOR TERRITORY (${user.dailyChallengesUsed}/${user.dailyChallengesMax} TODAY)
              </button>
            `
        }
        <button class="btn btn-play-match full-width" id="btn-quick-preview-board">
          ♟️ PLAY MATCH ON ${reg.name.toUpperCase()} BATTLEFIELD
        </button>
      </div>

      ${
        user.isEliminated
          ? `
            <div class="alert alert-warning">
              ⚠️ Elimination Notice: You have 3 consecutive or 10 total tournament losses. You cannot claim this map spot, but can challenge for training.
            </div>
          `
          : ''
      }
    `;

    // Challenge button handler
    const challengeBtn = inspectorEl.querySelector('#btn-challenge-territory');
    challengeBtn?.addEventListener('click', () => {
      const result = metagame.initiateTerritoryChallenge(reg.id);
      if (!result.ok) {
        alert(`Cannot initiate challenge: ${result.reason}`);
        return;
      }
      if (result.queue) {
        alert(`Defending guild has no online members! ${result.reason}`);
        renderWorldMap(container, onSelectRegionForMatch);
        return;
      }
      if (onSelectRegionForMatch) onSelectRegionForMatch(reg);
    });

    const previewBtn = inspectorEl.querySelector('#btn-quick-preview-board');
    previewBtn?.addEventListener('click', () => {
      if (onSelectRegionForMatch) onSelectRegionForMatch(reg);
    });
  }

  function renderRegionList() {
    const filtered = regions.filter((r) => activeFilter === 'all' || r.continent === activeFilter);

    cardsGridEl.innerHTML = filtered
      .map((reg) => {
        const isSelected = reg.id === selectedRegionId;
        const isUserGuild = guild && reg.currentOwnerName === guild.name;

        return `
          <div class="region-card ${isSelected ? 'active-card' : ''} ${reg.isBaseMap ? 'base-card' : ''}" data-card-id="${reg.id}">
            <div class="rc-header">
              <span class="rc-flag">${reg.flagEmoji}</span>
              <span class="rc-num">#${reg.number}</span>
              <span class="rc-name">${reg.name}</span>
            </div>
            <div class="rc-owner">
              <span class="rc-label">Owner:</span>
              <span class="rc-val ${isUserGuild ? 'text-gold' : ''}">${reg.currentOwnerName}</span>
            </div>
            <div class="rc-footer">
              <span class="rc-hp">🛡️ ${reg.garrisonDefense}</span>
              <span class="rc-pts">⭐ ${reg.strategicValue}</span>
            </div>
          </div>
        `;
      })
      .join('');

    cardsGridEl.querySelectorAll('.region-card').forEach((el) => {
      el.addEventListener('click', () => {
        selectedRegionId = el.getAttribute('data-card-id')!;
        highlightSelectedMarker(selectedRegionId);
        cardsGridEl.querySelectorAll('.region-card').forEach((c) => c.classList.remove('active-card'));
        el.classList.add('active-card');
        updateInspector();
      });
    });
  }

  function highlightSelectedMarker(id: string) {
    container.querySelectorAll('.map-challenge-node').forEach((m) => {
      if (m.getAttribute('data-region-id') === id) {
        m.classList.add('node-selected');
      } else {
        m.classList.remove('node-selected');
      }
    });
  }

  // Continent filter clicks
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.getAttribute('data-continent')!;
      renderRegionList();
    });
  });

  // Challenge Node Button Clicks
  container.querySelectorAll('.map-challenge-node').forEach((nodeBtn) => {
    nodeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      selectedRegionId = nodeBtn.getAttribute('data-region-id')!;
      highlightSelectedMarker(selectedRegionId);
      updateInspector();

      // Update card active class without scrolling or panning down
      cardsGridEl.querySelectorAll('.region-card').forEach((c) => {
        if (c.getAttribute('data-card-id') === selectedRegionId) {
          c.classList.add('active-card');
        } else {
          c.classList.remove('active-card');
        }
      });
    });
  });

  updateInspector();
  renderRegionList();
}

export function renderMiniDefendingMap(container: HTMLElement, region: MapRegion, onSurrender?: () => void) {
  const user = metagame.getUser();
  const guild = metagame.getGuild();

  container.innerHTML = `
    <div class="mini-defending-map-hud">
      <div class="mini-map-header">
        <div class="mini-map-badge">${region.flagEmoji}</div>
        <div class="mini-map-title">
          <div class="mini-sub">DEFENDING TERRITORY</div>
          <div class="mini-name">${region.name} (#${region.number})</div>
        </div>
      </div>

      <div class="parchment-crest-card">
        <svg viewBox="0 0 220 125" class="parchment-crest-svg" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="parchmentGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#f5ecdb" />
              <stop offset="50%" stop-color="#ede0c8" />
              <stop offset="100%" stop-color="#dfcfb0" />
            </linearGradient>
            <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#4a2e1b" />
              <stop offset="100%" stop-color="#26170d" />
            </linearGradient>
            <radialGradient id="waxGrad" cx="35%" cy="35%" r="65%">
              <stop offset="0%" stop-color="#c0392b" />
              <stop offset="70%" stop-color="#8b1e1e" />
              <stop offset="100%" stop-color="#4a0e0e" />
            </radialGradient>
            <linearGradient id="goldFiligree" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#e5c158" />
              <stop offset="50%" stop-color="#c99e32" />
              <stop offset="100%" stop-color="#8c6916" />
            </linearGradient>
          </defs>

          <!-- Outer Parchment Scroll with Deckled Border -->
          <rect x="4" y="4" width="212" height="117" rx="5" fill="url(#parchmentGrad)" stroke="#b89f7a" stroke-width="1.5" />
          <rect x="7" y="7" width="206" height="111" rx="4" fill="none" stroke="#cfbe9f" stroke-dasharray="4,2" stroke-width="1" />

          <!-- Cartographic Contour Lines -->
          <path d="M 10 35 Q 60 15 110 38 T 210 25" fill="none" stroke="#d5c3a3" stroke-width="0.8" opacity="0.6" />
          <path d="M 10 90 Q 75 110 135 85 T 210 95" fill="none" stroke="#d5c3a3" stroke-width="0.8" opacity="0.6" />
          <path d="M 40 10 Q 55 65 30 115" fill="none" stroke="#d5c3a3" stroke-width="0.8" opacity="0.5" />
          <path d="M 180 10 Q 165 65 190 115" fill="none" stroke="#d5c3a3" stroke-width="0.8" opacity="0.5" />

          <!-- Compass Rose (Background) -->
          <g transform="translate(110, 60)" opacity="0.25">
            <circle r="36" fill="none" stroke="#7a5c3e" stroke-width="0.8" stroke-dasharray="2,2" />
            <polygon points="0,-36 4,-8 0,0 -4,-8" fill="#7a5c3e" />
            <polygon points="0,36 4,8 0,0 -4,8" fill="#7a5c3e" />
            <polygon points="-36,0 -8,-4 0,0 -8,4" fill="#7a5c3e" />
            <polygon points="36,0 8,-4 0,0 8,4" fill="#7a5c3e" />
          </g>

          <!-- Heraldic Crest Shield -->
          <g transform="translate(110, 48)">
            <!-- Shield Outline with Tarnished Gold Rim -->
            <path d="M -30,-28 L 30,-28 Q 30,10 0,34 Q -30,10 -30,-28 Z" fill="url(#shieldGrad)" stroke="url(#goldFiligree)" stroke-width="2.5" />
            <path d="M 0,-28 L 0,34" stroke="url(#goldFiligree)" stroke-width="1" opacity="0.5" />
            <path d="M -28,-3 L 28,-3" stroke="url(#goldFiligree)" stroke-width="1" opacity="0.5" />
            <text x="0" y="4" text-anchor="middle" font-size="22" dominant-baseline="central">${region.flagEmoji}</text>
            <path d="M -16,-30 L -12,-38 L -6,-32 L 0,-40 L 6,-32 L 12,-38 L 16,-30 Z" fill="url(#goldFiligree)" stroke="#5c441b" stroke-width="0.8" />
          </g>

          <!-- Crimson Wax Seal (Bottom-Right) -->
          <g transform="translate(182, 94)">
            <polygon points="-8,-6 -14,18 -8,14 -2,18 -5,-6" fill="#6d1616" />
            <polygon points="4,-6 -2,18 4,14 10,18 7,-6" fill="#8b1e1e" />
            <circle r="14" fill="url(#waxGrad)" stroke="#4a0e0e" stroke-width="1" />
            <circle r="11" fill="none" stroke="#d47d7d" stroke-width="0.8" opacity="0.6" />
            <text x="0" y="4" text-anchor="middle" font-size="11" fill="#f5eedb" font-weight="bold">⚔️</text>
          </g>

          <!-- Vintage Cartouche Banner with Region Name -->
          <g transform="translate(110, 108)">
            <rect x="-82" y="-12" width="164" height="18" rx="3" fill="#2b1c12" stroke="url(#goldFiligree)" stroke-width="1.2" />
            <text x="0" y="1" text-anchor="middle" font-family="'Cinzel', Georgia, serif" font-size="9.5" font-weight="bold" fill="#f5eedb" letter-spacing="1">
              ${region.name.toUpperCase()}
            </text>
          </g>
        </svg>
      </div>

      <div class="mini-combatants-row">
        <div class="combatant red-box">
          <span class="combat-side">ATTACKER</span>
          <span class="combat-name">${user.username}</span>
          <span class="combat-guild">${guild ? `[${guild.tag}]` : '[Solo]'}</span>
        </div>
        <div class="vs-divider">VS</div>
        <div class="combatant blue-box">
          <span class="combat-side">DEFENDER</span>
          <span class="combat-name">${region.currentOwnerName}</span>
          <span class="combat-guild">${region.isBaseMap ? 'BASE FORTRESS' : 'OUTPOST'}</span>
        </div>
      </div>

      <div class="mini-garrison-stats">
        <div class="g-stat"><span>Garrison Fortification:</span> <strong>🛡️ ${region.garrisonDefense}</strong></div>
        <div class="g-stat"><span>Strategic Spoils:</span> <strong>⭐ ${region.strategicValue}</strong></div>
        <div class="g-stat"><span>Continent:</span> <strong>${region.continent}</strong></div>
      </div>

      <div class="mini-map-actions">
        <button class="btn btn-xs btn-outline full-width" id="btn-surrender-challenge">
          🏳️ Concede Territory Challenge
        </button>
      </div>
    </div>
  `;

  const surrenderBtn = container.querySelector('#btn-surrender-challenge');
  if (surrenderBtn && onSurrender) {
    surrenderBtn.addEventListener('click', () => {
      if (confirm('Concede this territory battle? Your loss count will increase.')) {
        onSurrender();
      }
    });
  }
}
