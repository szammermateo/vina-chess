// ============================================================================
// Tournament Hub: Monthly Seasons, 2-Phase Progress, Registration & Elimination
// (With Safe Empty States & Null Guild Safety)
// ============================================================================

import { metagame } from './store';

export function renderTournamentHub(container: HTMLElement) {
  const user = metagame.getUser();
  const guild = metagame.getGuild();
  const tournament = metagame.getTournament();
  const regions = metagame.getRegions();

  const totalDays = tournament.totalDays || 31;
  const lockoutStartDay = totalDays - 4; // Last 5 days of the month
  const lateSignupsEndDay = lockoutStartDay - 1; // Last day late signups are open
  const phase2RemainingDays = totalDays - 7; // Days 8 through end of month

  const claimedRegions = regions.filter((r) => r.currentOwnerType !== 'neutral');

  container.innerHTML = `
    <div class="tournament-hub-container">
      <!-- Season Hero Banner -->
      <div class="tournament-hero">
        <div class="hero-content">
          <div class="season-badge">🏆 1-MONTH WORLD TOURNAMENT</div>
          <h1>${tournament.title}</h1>
          <p class="hero-desc">
            32 Elite Champions and Guilds compete across a 1-month territorial campaign for the 
            <strong>$1,500 Grand Prize</strong> and <strong>$200 Solo Winner Purses</strong>.
          </p>
          <div class="hero-prizes-row">
            <div class="prize-pill gold-pill">🥇 Grand Champion: <strong>$1,500 USD</strong></div>
            <div class="prize-pill silver-pill">🥈 Solo Champions: <strong>$200 USD each</strong></div>
            <div class="prize-pill bronze-pill">🛡️ Guild Conquest Bonus: <strong>$500 Treasury</strong></div>
          </div>
        </div>
        <div class="hero-phase-clock">
          <div class="clock-label">CURRENT SEASON PROGRESS</div>
          <div class="clock-day">DAY ${tournament.currentDay} <small>/ ${totalDays}</small></div>
          <div class="clock-phase-tag">${
            tournament.phase === 'phase_1_qualification'
              ? 'Phase 1: Free-for-All (Days 1–7)'
              : tournament.phase === 'phase_2_conquest'
                ? `Phase 2: Base Defense & Conquest (Days 8–${totalDays})`
                : `Season Lockout (Last 5 Days: Days ${lockoutStartDay}–${totalDays})`
          }</div>
          
          <!-- Simulation Day Changer for Testing -->
          <div class="sim-day-selector">
            <label for="sim-day-slider">Simulate Season Day: <strong id="sim-day-val">${tournament.currentDay}</strong> / ${totalDays}</label>
            <input type="range" id="sim-day-slider" min="1" max="${totalDays}" value="${tournament.currentDay}" />
            <button class="btn btn-xs btn-outline" id="btn-sync-today" style="margin-top: 6px; font-size: 11px;">
              🔄 Sync to Real Calendar (Day ${new Date().getDate()})
            </button>
          </div>
        </div>
      </div>

      <!-- Phase Timeline & Rules Tracker -->
      <div class="tournament-timeline-card">
        <h3>📅 Monthly Tournament Phases & Schedule</h3>
        <div class="phase-steps-grid">
          <div class="phase-step ${tournament.currentDay <= 7 ? 'current-step' : 'completed-step'}">
            <div class="step-num">PHASE 1</div>
            <div class="step-days">First 7 Days (Days 1–7)</div>
            <div class="step-title">Free-For-All Challenge</div>
            <p class="step-text">Open battlefield matches. All entrants challenge freely. The top 32 winners advance to the World Map.</p>
            <span class="step-status">${tournament.currentDay <= 7 ? '🟢 ACTIVE NOW' : '✅ COMPLETED'}</span>
          </div>

          <div class="phase-step ${tournament.currentDay > 7 && tournament.currentDay <= totalDays ? 'current-step' : tournament.currentDay > totalDays ? 'completed-step' : ''}">
            <div class="step-num">PHASE 2</div>
            <div class="step-days">Remaining ${phase2RemainingDays} Days (Days 8–${totalDays})</div>
            <div class="step-title">Territory Conquest & Defense</div>
            <p class="step-text">Top 32 are assigned a Base Map to defend and launch raids to conquer up to 32 world territories.</p>
            <span class="step-status">${tournament.currentDay > 7 && tournament.currentDay <= totalDays ? '🟢 ACTIVE NOW' : tournament.currentDay > totalDays ? '✅ COMPLETED' : '🔒 UPCOMING'}</span>
          </div>

          <div class="phase-step ${tournament.currentDay >= 8 && tournament.currentDay <= lateSignupsEndDay ? 'current-step' : tournament.currentDay > lateSignupsEndDay ? 'completed-step' : ''}">
            <div class="step-num">LATE SIGN-UPS</div>
            <div class="step-days">Days 8–${lateSignupsEndDay} (Closes Last 5 Days)</div>
            <div class="step-title">Late Entrant Window</div>
            <p class="step-text">Late players get 7 days to conquer a map. Registration strictly locks on Days ${lockoutStartDay}–${totalDays} for next month.</p>
            <span class="step-status ${tournament.lateSignupsAllowed ? 'text-green' : 'text-red'}">
              ${tournament.lateSignupsAllowed ? '🟢 SIGN-UPS PERMITTED' : '⛔ CLOSED FOR THIS MONTH'}
            </span>
          </div>
        </div>

        ${
          !tournament.lateSignupsAllowed
            ? `
              <div class="alert alert-danger lockout-banner">
                ⛔ <strong>Notice: Late sign-ups are closed during the last 5 days of the month!</strong>
                Please sign up for next month's tournament season. Current map owners are locked in final defense.
              </div>
            `
            : ''
        }
      </div>

      <!-- Registration & Elimination Status Grid -->
      <div class="tournament-two-col">
        <!-- Registration Cards -->
        <div class="card registration-card">
          <h3>✍️ Tournament Registration</h3>
          <p class="card-desc">Requires 32 players/guilds to fill all map spots. Register below:</p>

          <div class="reg-options-split">
            <!-- Solo Registration -->
            <div class="reg-box">
              <div class="reg-badge">SOLO CHALLENGER</div>
              <h4>Individual Player Spot</h4>
              <div class="reg-price">$25 <small>(25 Game Coins)</small></div>
              <ul class="reg-perks">
                <li>Entry into the 32-player world tournament</li>
                <li>Qualify for the $200 solo prize & $1,500 grand prize</li>
                <li>Up to 7 map challenges per day</li>
                <li>Requires <strong>VIP 1 ($5/mo)</strong> or higher</li>
              </ul>
              ${
                user.tournamentRegistered && user.tournamentType === 'solo'
                  ? '<button class="btn btn-secondary full-width" disabled>✅ Registered as Solo Champion</button>'
                  : `
                    <button class="btn btn-primary full-width" id="btn-solo-signup" ${!tournament.lateSignupsAllowed ? 'disabled' : ''}>
                      Register Solo ($25 Coins)
                    </button>
                  `
              }
            </div>

            <!-- Guild Registration -->
            <div class="reg-box highlighted-guild-box">
              <div class="reg-badge gold-badge">GUILD ROSTER</div>
              <h4>Guild Team Spots (Up to 20)</h4>
              <div class="reg-price">$100 <small>1st Spot</small> + $25 <small>/extra spot</small></div>
              <ul class="reg-perks">
                <li>Guild leader signs up up to 20 tournament roster spots</li>
                <li>Current spots unlocked: <strong>${guild ? guild.rosterSpotsCount : 0} / 20</strong></li>
                <li>Guild leaders get 5 challenges/day; members get 3/day</li>
                <li>Requires <strong>VIP 2 ($30/mo)</strong> or higher</li>
              </ul>
              <div class="roster-add-row">
                ${
                  !guild
                    ? `
                      <button class="btn btn-outline full-width" disabled title="Create or join a guild first">
                        🛡️ Guild Required (Create Guild First)
                      </button>
                    `
                    : `
                      <button class="btn btn-gold full-width" id="btn-guild-add-spot" ${!tournament.lateSignupsAllowed || !user.isGuildLeader ? 'disabled' : ''}>
                        Add Guild Spot (+$25 Coins)
                      </button>
                    `
                }
              </div>
            </div>
          </div>
        </div>

        <!-- Elimination & Combat Rules Card -->
        <div class="card elimination-card">
          <h3>💀 Elimination & Match Rules</h3>
          <p class="card-desc">Strict tournament standards govern territory defense:</p>

          <div class="elimination-tracker-box ${user.isEliminated ? 'eliminated-alert' : ''}">
            <div class="et-title">YOUR TOURNAMENT INTEGRITY STATUS</div>
            <div class="et-bars">
              <div class="et-row">
                <span>Consecutive Losses:</span>
                <strong>${user.consecutiveLosses} / 3</strong>
                <div class="mini-bar"><div class="mini-bar-fill" style="width: ${(user.consecutiveLosses / 3) * 100}%; background: #ef4444;"></div></div>
              </div>
              <div class="et-row">
                <span>Total Losses:</span>
                <strong>${user.totalLosses} / 10</strong>
                <div class="mini-bar"><div class="mini-bar-fill" style="width: ${(user.totalLosses / 10) * 100}%; background: #ef4444;"></div></div>
              </div>
            </div>
            ${
              user.isEliminated
                ? `
                  <div class="eliminated-msg">
                    ☠️ <strong>ELIMINATED FROM MAP OWNERSHIP</strong>: You reached 3 consecutive losses or 10 total losses. You hold no territory, but may still challenge others for training.
                  </div>
                `
                : user.tournamentRegistered
                ? `
                  <div class="safe-msg">
                    ✅ Active & Defending. You can withstand ${3 - user.consecutiveLosses} more consecutive loss(es) or ${10 - user.totalLosses} total loss(es) before eviction.
                  </div>
                `
                : `
                  <div class="safe-msg text-muted">
                    ℹ️ You are not yet registered in Season 10. Register above to defend territories.
                  </div>
                `
            }
          </div>

          <div class="rules-callout-list">
            <div class="rule-bullet">
              <span class="rule-icon">⚔️</span>
              <div>
                <strong>Daily Challenge Caps:</strong> Solo players get 7 challenges/day. Guild leaders attacking get 5/day; standard guild members get 3/day.
              </div>
            </div>
            <div class="rule-bullet">
              <span class="rule-icon">⏳</span>
              <div>
                <strong>Waiting Queue:</strong> If challenging a guild with zero online members, attackers are placed in a live queue until defense arrives.
              </div>
            </div>
            <div class="rule-bullet">
              <span class="rule-icon">👑</span>
              <div>
                <strong>Elite Assignment:</strong> Only Elite Members (Rank 4/Squad Leader and above) can be assigned to tournament spots and defend territories.
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Current 32 Tournament Standings Table -->
      <div class="card leaderboard-card">
        <div class="lb-header">
          <h3>📊 World Territory Standings (Top 32 Seedings)</h3>
          <span class="spots-pill">${tournament.totalSpotsFilled} / 32 Map Spots Claimed</span>
        </div>
        <div class="table-responsive">
          ${
            claimedRegions.length === 0
              ? `
                <div class="empty-list-placeholder">
                  <span class="elp-icon">🌍</span>
                  <p><strong>No Tournament Contenders Have Conquered Territories Yet!</strong></p>
                  <p class="elp-sub">All 32 world sectors are currently neutral outposts. Challenge for a region on the World Map to establish your dominion!</p>
                </div>
              `
              : `
                <table class="tournament-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Participant / Guild</th>
                      <th>Type</th>
                      <th>Base Sector</th>
                      <th>Territories Held</th>
                      <th>Record (W-L)</th>
                      <th>Streak</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${claimedRegions.map((r, i) => {
                      const isUser = guild ? r.currentOwnerName === guild.name : r.currentOwnerName === user.username;
                      return `
                        <tr class="${isUser ? 'highlight-row' : ''}">
                          <td><strong>#${i + 1}</strong></td>
                          <td>
                            <span class="p-flag">${r.flagEmoji}</span>
                            <strong>${r.currentOwnerName}</strong>
                            ${isUser ? '<span class="badge badge-gold">You</span>' : ''}
                          </td>
                          <td><span class="type-tag ${r.currentOwnerType}">${r.currentOwnerType.toUpperCase()}</span></td>
                          <td>${r.name}</td>
                          <td><strong>1</strong></td>
                          <td>${isUser ? `${user.wins}-${user.totalLosses}` : '-'}</td>
                          <td>${isUser ? (user.consecutiveLosses > 0 ? `L${user.consecutiveLosses}` : user.wins > 0 ? `🔥 W${user.wins}` : '-') : '-'}</td>
                          <td><span class="text-green">Defending</span></td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              `
          }
        </div>
      </div>
    </div>
  `;

  // Attach slider & sync button
  const simSlider = container.querySelector<HTMLInputElement>('#sim-day-slider');
  const simVal = container.querySelector<HTMLElement>('#sim-day-val');
  simSlider?.addEventListener('input', () => {
    const day = Number(simSlider.value);
    if (simVal) simVal.textContent = String(day);
    metagame.setSeasonDay(day);
    renderTournamentHub(container);
  });

  container.querySelector('#btn-sync-today')?.addEventListener('click', () => {
    metagame.syncSeasonDayToToday();
    renderTournamentHub(container);
  });

  // Solo signup
  container.querySelector('#btn-solo-signup')?.addEventListener('click', () => {
    try {
      metagame.registerSoloTournament();
      alert('Registered as Solo Challenger! 25 Game Coins deducted.');
      renderTournamentHub(container);
    } catch (err: any) {
      alert(err.message);
    }
  });

  // Guild spot
  container.querySelector('#btn-guild-add-spot')?.addEventListener('click', () => {
    try {
      metagame.registerGuildTournamentRoster(1);
      alert('Added 1 roster spot!');
      renderTournamentHub(container);
    } catch (err: any) {
      alert(err.message);
    }
  });
}
