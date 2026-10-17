// ============================================================================
// Monetization, VIP Subscriptions, Abilities Store & Webmaster Cashout
// (With Empty State Protection for User Armory Inventory)
// ============================================================================

import { metagame } from './store';
import { VIPTier, VIP_PLANS } from './types';

export function renderMonetizationStore(container: HTMLElement) {
  const user = metagame.getUser();

  container.innerHTML = `
    <div class="monetization-store-container">
      <!-- Wallet Balance Bar -->
      <div class="store-wallet-bar">
        <div class="wallet-left">
          <span class="coin-icon">💰</span>
          <div class="wallet-text">
            <span class="w-label">YOUR GAME COIN BALANCE</span>
            <span class="w-balance">${user.gameCoins.toFixed(2)} Coins <small>($${user.gameCoins.toFixed(2)} USD)</small></span>
          </div>
        </div>
        <div class="wallet-vip-status">
          <span class="w-label">CURRENT VIP STATUS</span>
          <span class="vip-badge-lg vip-${user.vipTier}">${VIP_PLANS[user.vipTier].name}</span>
        </div>
        <div class="wallet-actions">
          <button class="btn btn-gold" id="btn-quick-buy-coins">➕ Deposit Coins ($1 = 1 Coin)</button>
        </div>
      </div>

      <!-- Coin Purchase Modal / Quick Buy Strip -->
      <div class="card coin-buy-strip">
        <h3>🪙 Buy Game Coins ($1 USD = 1 Coin &bull; Min Purchase: 20 Coins)</h3>
        <div class="coin-packs-grid">
          <button class="coin-pack-btn" data-coins="20">
            <span class="cp-amount">20 Coins</span>
            <span class="cp-price">$20 USD</span>
            <span class="cp-tag">Minimum Pack</span>
          </button>
          <button class="coin-pack-btn" data-coins="50">
            <span class="cp-amount">50 Coins</span>
            <span class="cp-price">$50 USD</span>
            <span class="cp-tag">Solo Champion Pack</span>
          </button>
          <button class="coin-pack-btn" data-coins="100">
            <span class="cp-amount">100 Coins</span>
            <span class="cp-price">$100 USD</span>
            <span class="cp-tag">Guild Starter Pack</span>
          </button>
          <button class="coin-pack-btn" data-coins="300">
            <span class="cp-amount">300 Coins</span>
            <span class="cp-price">$300 USD</span>
            <span class="cp-tag">VIP 3 Immortal Pack</span>
          </button>
        </div>
      </div>

      <!-- VIP Tier Subscriptions -->
      <div class="vip-tiers-section">
        <h3>💎 VIP Subscriptions & Immortality Status</h3>
        <p class="section-sub">Upgrade your battle standing, unlock tournament sign-ups, and bless your guild with Immortality.</p>

        <div class="vip-cards-grid">
          <!-- Free -->
          <div class="vip-card ${user.vipTier === 'free' ? 'active-vip-card' : ''}">
            <div class="vc-header">
              <span class="vc-name">Free Tier</span>
              <div class="vc-price">$0 <small>/mo</small></div>
            </div>
            <ul class="vc-perks">
              <li>Casual friendly games</li>
              <li>Free spectator lounge</li>
              <li class="locked-perk">❌ Tournaments Locked</li>
              <li class="locked-perk">❌ Guild Creation Locked</li>
            </ul>
            ${user.vipTier === 'free' ? '<button class="btn btn-secondary full-width" disabled>Current Tier</button>' : ''}
          </div>

          <!-- VIP 1 -->
          <div class="vip-card ${user.vipTier === 'vip_1' ? 'active-vip-card' : ''}">
            <div class="vc-header">
              <span class="vc-name">VIP 1 (Solo Knight)</span>
              <div class="vc-price">$5 <small>/mo</small></div>
            </div>
            <ul class="vc-perks">
              <li>✨ Free premium avatars</li>
              <li>⚔️ Solo Tournament sign-ups unlocked ($25 entry)</li>
              <li>💬 VIP 1 chat badge & priority matching</li>
            </ul>
            <button class="btn btn-primary full-width btn-upgrade-vip" data-tier="vip_1" ${user.vipTier === 'vip_1' || user.vipTier === 'vip_2' || user.vipTier === 'vip_3' ? 'disabled' : ''}>
              ${user.vipTier === 'vip_1' ? 'Current Tier' : 'Upgrade for $5/mo'}
            </button>
          </div>

          <!-- VIP 2 -->
          <div class="vip-card ${user.vipTier === 'vip_2' ? 'active-vip-card' : ''}">
            <div class="vc-header">
              <span class="vc-name">VIP 2 (Guild Leader)</span>
              <div class="vc-price">$30 <small>/mo</small></div>
            </div>
            <ul class="vc-perks">
              <li>🏰 Guild creation (up to 200 members)</li>
              <li>🛡️ Guild tournament roster sign-ups</li>
              <li>🚩 Custom guild banners unlocked ($50/mo)</li>
              <li>Includes all VIP 1 perks</li>
            </ul>
            <button class="btn btn-primary full-width btn-upgrade-vip" data-tier="vip_2" ${user.vipTier === 'vip_2' || user.vipTier === 'vip_3' ? 'disabled' : ''}>
              ${user.vipTier === 'vip_2' ? 'Current Tier' : 'Upgrade for $30/mo'}
            </button>
          </div>

          <!-- VIP 3 Immortality -->
          <div class="vip-card immortal-card ${user.vipTier === 'vip_3' ? 'active-vip-card' : ''}">
            <div class="immortal-glow-badge">✨ IMMORTALITY BLESSING</div>
            <div class="vc-header">
              <span class="vc-name">VIP 3 (Guild Immortality)</span>
              <div class="vc-price">$300 <small>/mo (Whole Guild)</small></div>
            </div>
            <ul class="vc-perks">
              <li>🌟 <strong>Grants "Immortal" status to the entire guild!</strong></li>
              <li>⚕️ Healers, Queens, and Generals can revive up to <strong>5 times total</strong></li>
              <li>👑 If Queen is alive, King can revive up to <strong>2 times</strong> (disables checkmate ending)</li>
              <li>Valid for all non-ranged games & territory wars</li>
            </ul>
            <button class="btn btn-gold full-width btn-upgrade-vip" data-tier="vip_3" ${user.vipTier === 'vip_3' ? 'disabled' : ''}>
              ${user.vipTier === 'vip_3' ? 'Active Guild Immortality' : 'Ascend to VIP 3 ($300/mo)'}
            </button>
          </div>
        </div>
      </div>

      <!-- In-Game Gifts & Abilities Store -->
      <div class="abilities-shop-section">
        <h3>⚔️ In-Game Tactical Gifts & Abilities (Usable 20x &bull; Sellable &bull; Cashout Eligible)</h3>
        <p class="section-sub">Special battlefield artifacts. Usable up to 20 times in matches, giftable to allies, and redeemable for real money via Webmaster.</p>

        <div class="abilities-grid">
          <!-- Rolex -->
          <div class="ability-card">
            <div class="ac-icon">⌚</div>
            <h4>Rolex</h4>
            <div class="ac-price">$20 USD <small>(20 Coins)</small></div>
            <p class="ac-desc">Pauses the game for 10 minutes. Max 30 uses overall, max 2 uses per game.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="rolex">Buy 20 Uses ($20)</button>
            </div>
          </div>

          <!-- Golden Rolex -->
          <div class="ability-card gold-border">
            <div class="ac-icon">👑⌚</div>
            <h4>Golden Rolex</h4>
            <div class="ac-price">$75 USD <small>(75 Coins)</small></div>
            <p class="ac-desc">Applies to all ally members or pauses the game up to 200 times for a single player.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-gold btn-buy-ability" data-item="golden_rolex">Buy 20 Uses ($75)</button>
            </div>
          </div>

          <!-- Holy Grail -->
          <div class="ability-card">
            <div class="ac-icon">🏆</div>
            <h4>Holy Grail</h4>
            <div class="ac-price">$45 USD <small>(45 Coins)</small></div>
            <p class="ac-desc">Revives a Queen, General, or Healer on any empty square you choose.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="holy_grail">Buy 20 Uses ($45)</button>
            </div>
          </div>

          <!-- Ring of Richard -->
          <div class="ability-card">
            <div class="ac-icon">💍</div>
            <h4>Ring of Richard the Lion Hearted</h4>
            <div class="ac-price">$50 USD <small>(50 Coins)</small></div>
            <p class="ac-desc">The King can summon a Queen next to him once per game (only if VIP owned and original Queen is still alive).</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="ring_of_richard">Buy 20 Uses ($50)</button>
            </div>
          </div>

          <!-- Sword of Justice -->
          <div class="ability-card">
            <div class="ac-icon">🗡️</div>
            <h4>Sword of Justice</h4>
            <div class="ac-price">$60 USD <small>(60 Coins)</small></div>
            <p class="ac-desc">The Queen can strike and take down up to 2 targets per turn.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="sword_of_justice">Buy 20 Uses ($60)</button>
            </div>
          </div>
        </div>
      </div>

      <!-- User Inventory & Webmaster Cashout -->
      <div class="card inventory-cashout-card">
        <div class="ic-header">
          <h3><img src="/treasure-chest.svg" class="treasure-chest-emoji" alt="Treasure Chest" /> Your In-Game Inventory & Webmaster Cashout</h3>
          <span class="chip">${user.inventory.length} Artifacts Owned</span>
        </div>
        <p class="card-desc">Redeem remaining ability uses back into real money via Webmaster wire/PayPal:</p>

        <div class="inventory-table-wrap">
          ${
            user.inventory.length === 0
              ? `
                <div class="empty-list-placeholder">
                  <span class="elp-icon"><img src="/treasure-chest.svg" class="treasure-chest-emoji-lg" alt="Treasure Chest" /></span>
                  <p><strong>Your Tactical Armory is Empty!</strong></p>
                  <p class="elp-sub">Purchase tactical abilities above (Rolex, Holy Grail, Ring of Richard, Sword of Justice) to equip your army.</p>
                </div>
              `
              : `
                <table class="inventory-table">
                  <thead>
                    <tr>
                      <th>Artifact</th>
                      <th>Remaining Uses</th>
                      <th>Unit Value</th>
                      <th>Redeemable USD</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${user.inventory
                      .map((inv) => {
                        const redeemVal = (inv.priceUSD * (inv.remainingUses / inv.maxUses)).toFixed(2);
                        return `
                          <tr>
                            <td>
                              <span class="inv-icon">${inv.icon}</span>
                              <strong>${inv.name}</strong>
                            </td>
                            <td>
                              <div class="uses-progress">
                                <strong>${inv.remainingUses} / ${inv.maxUses} uses</strong>
                                <div class="mini-bar"><div class="mini-bar-fill" style="width: ${(inv.remainingUses / inv.maxUses) * 100}%;"></div></div>
                              </div>
                            </td>
                            <td>$${inv.priceUSD} USD</td>
                            <td><strong class="text-green">$${redeemVal} USD</strong></td>
                            <td>
                              <button class="btn btn-xs btn-outline btn-cashout-item" data-inv-id="${inv.id}" data-item-name="${inv.name}" data-redeem="${redeemVal}" ${inv.remainingUses <= 0 ? 'disabled' : ''}>
                                🏦 Cash Out via Webmaster
                              </button>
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

  // Attach coin buy handlers
  container.querySelectorAll('.coin-pack-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const amount = Number(btn.getAttribute('data-coins')!);
      try {
        metagame.buyCoins(amount);
        alert(`Successfully deposited ${amount} Game Coins ($${amount} USD)!`);
        renderMonetizationStore(container);
      } catch (err: any) {
        alert(err.message);
      }
    });
  });

  const quickBuyBtn = container.querySelector('#btn-quick-buy-coins');
  quickBuyBtn?.addEventListener('click', () => {
    const input = prompt('Enter Game Coins to purchase ($1 = 1 coin, min 20):', '50');
    if (!input) return;
    const num = Number(input);
    try {
      metagame.buyCoins(num);
      alert(`Deposited ${num} Game Coins!`);
      renderMonetizationStore(container);
    } catch (err: any) {
      alert(err.message);
    }
  });

  // Attach VIP Upgrade handlers
  container.querySelectorAll('.btn-upgrade-vip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tier = btn.getAttribute('data-tier') as VIPTier;
      try {
        metagame.upgradeVIPTier(tier);
        alert(`Subscribed to ${VIP_PLANS[tier].name}!`);
        renderMonetizationStore(container);
      } catch (err: any) {
        alert(err.message);
      }
    });
  });

  // Attach ability buy handlers
  container.querySelectorAll('.btn-buy-ability').forEach((btn) => {
    btn.addEventListener('click', () => {
      const itemKey = btn.getAttribute('data-item')!;
      try {
        metagame.buyItem(itemKey);
        alert('Artifact purchased and added to inventory (20 uses)!');
        renderMonetizationStore(container);
      } catch (err: any) {
        alert(err.message);
      }
    });
  });

  // Attach cashout handlers
  container.querySelectorAll('.btn-cashout-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const invId = btn.getAttribute('data-inv-id')!;
      const itemName = btn.getAttribute('data-item-name')!;
      const redeem = btn.getAttribute('data-redeem')!;
      const method = prompt(`Redeem ${itemName} for $${redeem} USD.\nEnter payout method (PayPal, USDT, Bank Wire):`, 'PayPal');
      if (!method) return;
      const details = prompt('Enter account address/email:', 'user@example.com');
      if (!details) return;

      try {
        const ticket = metagame.requestWebmasterCashout(invId, method, details);
        alert(ticket);
        renderMonetizationStore(container);
      } catch (err: any) {
        alert(err.message);
      }
    });
  });
}
