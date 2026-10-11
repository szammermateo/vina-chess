// ============================================================================
// Guild System: 200-Member Capacity, 12 Hierarchical Ranks, Promotions & Rosters
// (With Robust Empty States and Guild Creation Flow)
// ============================================================================

import { metagame } from './store';
import { GUILD_RANKS } from './types';

export function renderGuildHall(container: HTMLElement) {
  const guild = metagame.getGuild();
  const user = metagame.getUser();
  const allGuilds = metagame.getAllGuilds();

  // --------------------------------------------------------------------------
  // EMPTY STATE: User has no guild affiliation
  // --------------------------------------------------------------------------
  if (!guild) {
    container.innerHTML = `
      <div class="guild-hall-container">
        <!-- Empty State Hero -->
        <div class="guild-empty-state-card">
          <div class="ges-icon">🛡️</div>
          <h2>No Guild Found – Create One or Join a Legion!</h2>
          <p class="ges-desc">
            You are currently an unaffiliated adventurer in the Vina Chess realm. 
            Form a brotherhood of up to <strong>200 members</strong> to claim base territories, unlock VIP 3 Immortality, 
            and dominate the 32 world sectors!
          </p>
        </div>

        <div class="guild-create-join-split">
          <!-- Create Guild Form -->
          <div class="card guild-creation-card">
            <div class="gc-header">
              <h3>⚔️ Form a New Guild</h3>
              <span class="badge badge-gold">Guild Leader (Rank 12)</span>
            </div>
            <p class="card-desc">
              Founding a guild grants you the <strong>King (Rank 12)</strong> title, promotion authority over 12 ranks, 
              and tournament roster sign-up rights (up to 20 spots).
            </p>

            <form id="form-create-guild" class="guild-form">
              <div class="form-group">
                <label for="new-guild-name">Guild Name</label>
                <input type="text" id="new-guild-name" placeholder="e.g. Dragon Vanguard, Iron Legion" required minlength="3" maxlength="40" />
              </div>

              <div class="form-group">
                <label for="new-guild-tag">Guild Tag <small>(2–5 Letters)</small></label>
                <input type="text" id="new-guild-tag" placeholder="e.g. DVG, IRON, VINA" required minlength="2" maxlength="5" />
              </div>

              <div class="guild-creation-rule-note">
                🔒 <strong>Requirement:</strong> Guild creation requires <strong>VIP 2 ($30/mo)</strong> or <strong>VIP 3 ($300/mo)</strong>.
                ${
                  user.vipTier === 'free' || user.vipTier === 'vip_1'
                    ? '<span class="text-gold"><br>⚠️ Your current status is ' + user.vipTier.toUpperCase() + '. You can upgrade in the VIP Store.</span>'
                    : '<span class="text-green"><br>✅ You hold ' + user.vipTier.toUpperCase() + ' status. Ready to found guild.</span>'
                }
              </div>

              <div class="form-actions">
                <button type="submit" class="btn btn-gold full-width" id="btn-submit-create-guild">
                  🚩 Found Guild & Become King
                </button>
              </div>
            </form>
          </div>

          <!-- Existing Guilds Directory -->
          <div class="card guild-directory-card">
            <div class="gd-header">
              <h3>🏰 Active Guilds in the Realm</h3>
              <span class="chip">${allGuilds.length} Guilds Registered</span>
            </div>

            <div class="guilds-browse-list">
              ${
                allGuilds.length === 0
                  ? `
                    <div class="empty-list-placeholder">
                      <span class="elp-icon">📭</span>
                      <p><strong>No Guilds Active in Season 10!</strong></p>
                      <p class="elp-sub">Be the first player in history to establish an empire on the World Map.</p>
                    </div>
                  `
                  : allGuilds
                      .map((g) => {
                        return `
                          <div class="guild-browse-item">
                            <div class="gbi-info">
                              <span class="gbi-tag">[${g.tag}]</span>
                              <strong>${g.name}</strong>
                              <small>(${g.members.length}/${g.maxCapacity} warriors)</small>
                            </div>
                            <button class="btn btn-xs btn-primary btn-join-guild" data-guild-id="${g.id}">
                              Enlist ⚔️
                            </button>
                          </div>
                        `;
                      })
                      .join('')
              }
            </div>
          </div>
        </div>

        <!-- 12-Rank Hierarchy Reference -->
        <div class="card ranks-hierarchy-card">
          <div class="rh-header">
            <h3>👑 12-Tier Guild Rank Hierarchy Guide</h3>
            <span class="elite-pill">⭐ Rank 4+ Classified as "Elite Members"</span>
          </div>
          <div class="ranks-scroll-track">
            ${Object.values(GUILD_RANKS)
              .map((r) => {
                return `
                  <div class="rank-step-pill ${r.isElite ? 'is-elite-pill' : ''} ${r.level === 12 ? 'is-leader-pill' : ''}">
                    <div class="rsp-level">#${r.level}</div>
                    <div class="rsp-icon">${r.badge.split(' ')[0]}</div>
                    <div class="rsp-name">${r.name}</div>
                    <div class="rsp-vn">${r.vietnamese}</div>
                    <div class="rsp-rights">
                      ${r.level === 12 ? 'Leader (5 ch/day)' : r.isElite ? 'Elite (3 ch/day)' : 'Standard (3 ch/day)'}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;

    // Creation form submit
    const form = container.querySelector<HTMLFormElement>('#form-create-guild');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = (container.querySelector('#new-guild-name') as HTMLInputElement).value;
      const tag = (container.querySelector('#new-guild-tag') as HTMLInputElement).value;
      try {
        metagame.createGuild(name, tag);
        alert(`Congratulations King ${user.username}! Guild [${tag.toUpperCase()}] "${name}" has been founded!`);
        renderGuildHall(container);
      } catch (err: any) {
        alert(err.message);
      }
    });

    // Join guild click
    container.querySelectorAll('.btn-join-guild').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gid = btn.getAttribute('data-guild-id')!;
        try {
          metagame.joinGuild(gid);
          alert('You have enlisted in the guild as Rank 1: Pike man!');
          renderGuildHall(container);
        } catch (err: any) {
          alert(err.message);
        }
      });
    });

    return;
  }

  // --------------------------------------------------------------------------
  // ACTIVE GUILD VIEW
  // --------------------------------------------------------------------------
  container.innerHTML = `
    <div class="guild-hall-container">
      <!-- Guild Banner & Prestige Header -->
      <div class="guild-header-card ${guild.isImmortalVIP3 ? 'guild-immortal-glow' : ''}">
        <div class="guild-banner-box">
          <img src="${guild.bannerUrl}" alt="${guild.name} Banner" class="guild-banner-img" />
          ${guild.isImmortalVIP3 ? '<div class="banner-vip3-tag">✨ VIP 3 IMMORTAL GUILD</div>' : ''}
        </div>
        <div class="guild-info-box">
          <div class="guild-tag-row">
            <span class="guild-tag-badge">[${guild.tag}]</span>
            <h2>${guild.name}</h2>
            ${guild.bannerActive ? '<span class="badge badge-gold">Active War Banner ($50/mo)</span>' : '<span class="badge badge-gray">No Banner</span>'}
          </div>
          <p class="guild-motto">
            Fortified brotherhood of players defending world territories.
          </p>
          <div class="guild-stats-ribbon">
            <div class="ribbon-stat">👥 Capacity: <strong>${guild.members.length} / ${guild.maxCapacity}</strong> <small>(Max 200)</small></div>
            <div class="ribbon-stat">💰 Treasury: <strong>${guild.treasuryCoins} Coins</strong></div>
            <div class="ribbon-stat">⚔️ Tournament Spots: <strong>${guild.rosterSpotsCount} / 20 Unlocked</strong></div>
            <div class="ribbon-stat">🏰 Controlled Bases: <strong>${guild.baseRegionsCount} Territories</strong></div>
          </div>
        </div>
        <div class="guild-actions-box">
          ${
            user.isGuildLeader
              ? `
                <button class="btn btn-gold btn-sm full-width" id="btn-renew-banner">
                  🚩 Renew War Banner ($50/mo)
                </button>
                <button class="btn btn-outline btn-sm full-width" id="btn-add-roster-spot">
                  ➕ Buy Roster Spot (+$25)
                </button>
              `
              : `
                <div class="member-role-tag">Your Rank: <strong>${GUILD_RANKS[user.guildRankLevel || 1].name}</strong></div>
                <button class="btn btn-danger btn-xs full-width" id="btn-leave-guild">Leave Guild 🚪</button>
              `
          }
        </div>
      </div>

      <!-- 12-Rank Hierarchy Reference Bar -->
      <div class="card ranks-hierarchy-card">
        <div class="rh-header">
          <h3>👑 12-Tier Guild Rank Hierarchy</h3>
          <span class="elite-pill">⭐ Rank 4+ Classified as "Elite Members"</span>
        </div>
        <div class="ranks-scroll-track">
          ${Object.values(GUILD_RANKS)
            .map((r) => {
              return `
                <div class="rank-step-pill ${r.isElite ? 'is-elite-pill' : ''} ${r.level === 12 ? 'is-leader-pill' : ''}">
                  <div class="rsp-level">#${r.level}</div>
                  <div class="rsp-icon">${r.badge.split(' ')[0]}</div>
                  <div class="rsp-name">${r.name}</div>
                  <div class="rsp-vn">${r.vietnamese}</div>
                  <div class="rsp-rights">
                    ${r.level === 12 ? 'Leader (5 ch/day)' : r.isElite ? 'Elite (3 ch/day)' : 'Standard (3 ch/day)'}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="rank-rule-note">
          🔒 <strong>Permission Rule:</strong> Only the Guild Leader can promote players to any rank. Only <strong>Elite Members</strong> (Rank 4/Squad Leader and above) can be assigned to tournament spots, accept challenges, and defend maps!
        </div>
      </div>

      <!-- Guild Members Roster Table -->
      <div class="card members-table-card">
        <div class="mt-header">
          <h3>🛡️ Member Roster & Tournament Deployment (${guild.members.length} / 200)</h3>
          <div class="filter-toggles">
            <span class="chip">Online: ${guild.members.filter((m) => m.isOnline).length}</span>
            <span class="chip">Elite: ${guild.members.filter((m) => m.rankLevel >= 4).length}</span>
            <span class="chip">Assigned to Maps: ${guild.members.filter((m) => m.tournamentAssigned).length}</span>
          </div>
        </div>

        <div class="table-responsive">
          ${
            guild.members.length === 0
              ? `
                <div class="empty-list-placeholder">
                  <p>No members registered in this guild roster yet.</p>
                </div>
              `
              : `
                <table class="guild-members-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Rank & Permissions</th>
                      <th>Elite Status</th>
                      <th>Tournament Spot</th>
                      <th>Record (W-L)</th>
                      <th>Status</th>
                      <th>Leader Management</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${guild.members
                      .map((m) => {
                        const rankInfo = GUILD_RANKS[m.rankLevel];
                        const isSelf = m.userId === user.id;
                        return `
                          <tr class="${m.tournamentAssigned ? 'assigned-row' : ''}">
                            <td>
                              <div class="member-cell">
                                <span class="m-avatar">${m.avatar}</span>
                                <div>
                                  <strong>${m.username}</strong>
                                  ${isSelf ? '<span class="badge badge-gold">You</span>' : ''}
                                </div>
                              </div>
                            </td>
                            <td>
                              <span class="rank-badge-tag rank-${m.rankLevel}">${rankInfo.badge} - ${rankInfo.name}</span>
                              <div class="rank-vn-sub">${rankInfo.vietnamese}</div>
                            </td>
                            <td>
                              ${
                                rankInfo.isElite
                                  ? '<span class="badge badge-elite">⭐ ELITE</span>'
                                  : '<span class="badge badge-standard">Standard</span>'
                              }
                            </td>
                            <td>
                              ${
                                m.tournamentAssigned
                                  ? '<span class="badge badge-assigned">🛡️ Active Defender</span>'
                                  : '<span class="text-muted">Unassigned</span>'
                              }
                            </td>
                            <td>${m.wins}W - ${m.totalLosses}L</td>
                            <td>
                              ${
                                m.isOnline
                                  ? '<span class="online-indicator">🟢 Online</span>'
                                  : '<span class="offline-indicator">⚪ Offline</span>'
                              }
                            </td>
                            <td>
                              ${
                                user.isGuildLeader && !isSelf
                                  ? `
                                    <div class="leader-actions-row">
                                      <select class="rank-select" data-user-id="${m.userId}">
                                        ${Object.values(GUILD_RANKS)
                                          .map(
                                            (rk) =>
                                              `<option value="${rk.level}" ${rk.level === m.rankLevel ? 'selected' : ''}>
                                                Rank ${rk.level}: ${rk.name}
                                              </option>`,
                                          )
                                          .join('')}
                                      </select>
                                      <button class="btn btn-xs ${m.tournamentAssigned ? 'btn-danger' : 'btn-primary'} btn-toggle-roster" data-user-id="${m.userId}" data-assigned="${m.tournamentAssigned}">
                                        ${m.tournamentAssigned ? 'Remove Roster' : 'Assign Roster'}
                                      </button>
                                    </div>
                                  `
                                  : `<span class="text-muted">${isSelf ? 'Guild Leader' : 'View Only'}</span>`
                              }
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              `
          }
        </div>
      </div>
    </div>
  `;

  // Rank change events
  container.querySelectorAll('.rank-select').forEach((sel) => {
    sel.addEventListener('change', (e) => {
      const targetUserId = (e.target as HTMLElement).getAttribute('data-user-id')!;
      const newRank = Number((e.target as HTMLSelectElement).value);
      try {
        metagame.promoteGuildMember(targetUserId, newRank);
        alert(`Member promoted to Rank ${newRank}!`);
        renderGuildHall(container);
      } catch (err: any) {
        alert(err.message);
      }
    });
  });

  // Roster assignment events
  container.querySelectorAll('.btn-toggle-roster').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const targetUserId = (e.currentTarget as HTMLElement).getAttribute('data-user-id')!;
      const currentlyAssigned = (e.currentTarget as HTMLElement).getAttribute('data-assigned') === 'true';
      try {
        metagame.assignTournamentRoster(targetUserId, !currentlyAssigned);
        renderGuildHall(container);
      } catch (err: any) {
        alert(err.message);
      }
    });
  });

  // Banner renewal
  container.querySelector('#btn-renew-banner')?.addEventListener('click', () => {
    try {
      metagame.activateGuildBanner();
      alert('War Banner renewed for $50/mo!');
      renderGuildHall(container);
    } catch (err: any) {
      alert(err.message);
    }
  });

  // Add roster spot
  container.querySelector('#btn-add-roster-spot')?.addEventListener('click', () => {
    try {
      metagame.registerGuildTournamentRoster(1);
      alert('Added 1 roster spot!');
      renderGuildHall(container);
    } catch (err: any) {
      alert(err.message);
    }
  });

  // Leave guild
  container.querySelector('#btn-leave-guild')?.addEventListener('click', () => {
    if (confirm('Are you sure you want to leave this guild?')) {
      metagame.leaveGuild();
      renderGuildHall(container);
    }
  });
}
