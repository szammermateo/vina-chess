// ============================================================================
// Social Lobbies: Global Chat, Private Guild Chat & Live Spectator Gift Engine
// (With Null Guild Empty State Safety)
// ============================================================================

import { metagame } from './store';

export function renderSocialHub(container: HTMLElement) {
  const user = metagame.getUser();
  const guild = metagame.getGuild();
  let activeTab: 'global' | 'guild' = 'global';

  function render() {
    const messages = metagame.getChat(activeTab);

    const activeMatch = metagame.getActiveMatchHUD();

    container.innerHTML = `
      <div class="social-hub-container">
        <!-- Chat Lobbies Column -->
        <div class="chat-lobby-card">
          <div class="lobby-tabs-header">
            <button class="lobby-tab-btn ${activeTab === 'global' ? 'active' : ''}" id="tab-global-chat">
              🌐 Global Chat Lobby <small>(Find Matches)</small>
            </button>
            <button class="lobby-tab-btn ${activeTab === 'guild' ? 'active' : ''}" id="tab-guild-chat">
              🛡️ ${guild ? `[${guild.tag}] Guild Lobby` : 'Guild Channel'} <small>(Private)</small>
            </button>
          </div>

          ${
            activeTab === 'guild' && !guild
              ? `
                <div class="empty-list-placeholder chat-empty-placeholder">
                  <span class="elp-icon">🔒</span>
                  <h4>Private Guild Communications Locked</h4>
                  <p class="elp-sub">
                    You are not currently enlisted in a guild. Form or join a guild in the Guild Hall tab to unlock encrypted squad communications.
                  </p>
                </div>
              `
              : `
                <div class="chat-messages-scroll" id="chat-messages-scroll">
                  ${
                    messages.length === 0
                      ? `
                        <div class="empty-list-placeholder">
                          <p class="text-muted">No messages in this channel yet. Say hello!</p>
                        </div>
                      `
                      : messages
                          .map((m) => {
                            return `
                              <div class="chat-message-bubble ${m.isSystem ? 'system-bubble' : ''} ${m.sender === user.username ? 'own-bubble' : ''}">
                                <div class="cm-meta">
                                  <span class="cm-avatar">${m.senderAvatar}</span>
                                  <strong class="cm-sender">${m.sender}</strong>
                                  ${m.rankBadge ? `<span class="cm-rank">${m.rankBadge}</span>` : ''}
                                  ${m.vipTier ? `<span class="cm-vip vip-${m.vipTier}">${m.vipTier.toUpperCase()}</span>` : ''}
                                  <span class="cm-time">${m.timestamp}</span>
                                </div>
                                <div class="cm-text">${m.text}</div>
                              </div>
                            `;
                          })
                          .join('')
                  }
                </div>

                <div class="chat-input-bar">
                  <input type="text" id="chat-input-field" placeholder="Type message in ${activeTab === 'global' ? 'Global Lobby' : 'Guild Channel'}..." />
                  <button class="btn btn-primary" id="btn-send-chat">Send 💬</button>
                </div>
              `
          }
        </div>

        <!-- Live Spectator Lounge Column -->
        <div class="spectator-lounge-card">
          <div class="sl-header">
            <h3>👀 Live Match Spectator Room</h3>
            <span class="live-pill ${activeMatch ? '' : 'muted'}">${activeMatch ? `🔴 LIVE (${activeMatch.spectatorCount} Spectators)` : '0 Spectators'}</span>
          </div>

          ${
            !activeMatch
              ? `
                <div class="empty-list-placeholder" style="padding: 2.5rem 1rem; text-align: center;">
                  <span class="elp-icon" style="font-size: 2.5rem; display: block; margin-bottom: 0.5rem;">🏟️</span>
                  <h4>No Active Match</h4>
                  <p class="elp-sub" style="color: var(--parchment-muted); font-size: 0.85rem;">
                    There are currently no live matches being broadcast. Challenge or join a territory match from the Global War Map to spectate.
                  </p>
                </div>
              `
              : `
                <div class="spectator-match-preview">
                  <div class="smp-matchup">
                    <div class="smp-player red-side">
                      <span class="avatar">⚔️</span>
                      <strong>${activeMatch.attackerName}</strong>
                      <small>${activeMatch.region.name}</small>
                    </div>
                    <div class="vs-circle">VS</div>
                    <div class="smp-player blue-side">
                      <span class="avatar">🛡️</span>
                      <strong>${activeMatch.defenderName}</strong>
                      <small>${activeMatch.region.isBaseMap ? 'Base Fortress' : 'Outpost'}</small>
                    </div>
                  </div>

                  <div class="smp-mini-board">
                    <div class="board-sim-banner">
                      <span>Active Battle on ${activeMatch.region.name}</span>
                    </div>
                  </div>
                </div>

                <!-- Send Virtual Gifts to Players -->
                <div class="virtual-gifts-section">
                  <h4>🎁 Send In-Match Virtual Gifts to Players</h4>
                  <p class="gift-desc">Support match contenders live! Gifts trigger animations and appear on the board HUD.</p>

                  <div class="gifts-grid">
                    <div class="gift-item-btn" data-gift="Rose" data-cost="1">
                      <span class="g-icon">🌹</span>
                      <span class="g-name">Rose</span>
                      <span class="g-cost">1 Coin ($1)</span>
                    </div>
                    <div class="gift-item-btn" data-gift="Energy Drink" data-cost="2">
                      <span class="g-icon">⚡</span>
                      <span class="g-name">Energy Drink</span>
                      <span class="g-cost">2 Coins ($2)</span>
                    </div>
                    <div class="gift-item-btn" data-gift="Rolex 10m Pause" data-cost="20">
                      <span class="g-icon">⌚</span>
                      <span class="g-name">Rolex Pause</span>
                      <span class="g-cost">20 Coins ($20)</span>
                    </div>
                    <div class="gift-item-btn" data-gift="Golden Crown" data-cost="50">
                      <span class="g-icon">👑</span>
                      <span class="g-name">Golden Crown</span>
                      <span class="g-cost">50 Coins ($50)</span>
                    </div>
                  </div>

                  <div class="gift-target-selector">
                    <label>Send Gift To:</label>
                    <select id="gift-target-player">
                      <option value="${activeMatch.attackerName}">${activeMatch.attackerName} (Attacker)</option>
                      <option value="${activeMatch.defenderName}">${activeMatch.defenderName} (Defender)</option>
                    </select>
                  </div>
                </div>
              `
          }
        </div>
      </div>
    `;

    // Attach Tab switches
    container.querySelector('#tab-global-chat')?.addEventListener('click', () => {
      activeTab = 'global';
      render();
    });
    container.querySelector('#tab-guild-chat')?.addEventListener('click', () => {
      activeTab = 'guild';
      render();
    });

    // Chat sending
    const inputField = container.querySelector<HTMLInputElement>('#chat-input-field');
    const sendBtn = container.querySelector('#btn-send-chat');

    function sendMessage() {
      if (!inputField || !inputField.value.trim()) return;
      metagame.addChatMessage(activeTab, user.username, user.avatar, inputField.value.trim());
      inputField.value = '';
      render();
      const scroll = container.querySelector('#chat-messages-scroll');
      if (scroll) scroll.scrollTop = scroll.scrollHeight;
    }

    sendBtn?.addEventListener('click', sendMessage);
    inputField?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendMessage();
    });

    // Virtual Gifts Click
    container.querySelectorAll('.gift-item-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const giftName = btn.getAttribute('data-gift')!;
        const cost = Number(btn.getAttribute('data-cost')!);
        const targetSelect = container.querySelector('#gift-target-player') as HTMLSelectElement | null;
        if (!targetSelect) return;
        const target = targetSelect.value;
        try {
          metagame.sendSpectatorGift(target, giftName, cost);
          alert(`Sent ${giftName} to ${target}! (${cost} Game Coins spent)`);
          render();
        } catch (err: any) {
          alert(err.message);
        }
      });
    });

    const scroll = container.querySelector('#chat-messages-scroll');
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }

  render();
}
