// ============================================================================
// Monetization, VIP Subscriptions, Abilities Store & Webmaster Cashout
// (Squarespace Checkout Integration + Order # Redemption + Armory Inventory)
// ============================================================================

import { supabase } from '../lib/supabase';
import { metagame } from './store';
import { VIPTier, VIP_PLANS } from './types';

export const SQUARESPACE_PRODUCTS = {
  coins20: {
    coins: 20,
    priceUSD: 20,
    sku: 'SQ3528955',
    tag: 'Minimum Pack',
    url: 'https://www.undyingglory.com/shop/p/vina-chess-20-coin',
  },
  coins50: {
    coins: 50,
    priceUSD: 50,
    sku: 'SQ5598648',
    tag: 'Solo Champion Pack',
    url: 'https://www.undyingglory.com/shop/p/cdy9llbxx47mo3acyvhblra9dhkf1o',
  },
  coins100: {
    coins: 100,
    priceUSD: 100,
    sku: 'SQ0762745',
    tag: 'Guild Starter Pack',
    url: 'https://www.undyingglory.com/shop/p/zt2yp2xmbcz6924uxi4hui151nn4o3',
  },
  coins200: {
    coins: 200,
    priceUSD: 200,
    sku: 'SQ6041449',
    tag: 'Immortal Pack',
    url: 'https://www.undyingglory.com/shop/p/enjvco03kyciq2ugwy2rfx12vebm7k',
  },
  vip1Monthly: {
    sku: 'SQ8223238',
    url: 'https://www.undyingglory.com/shop/p/vina-chess-vip-1-month-subscription',
  },
} as const;

export function renderMonetizationStore(container: HTMLElement) {
  const user = metagame.getUser();
  const coinPacks = [
    SQUARESPACE_PRODUCTS.coins20,
    SQUARESPACE_PRODUCTS.coins50,
    SQUARESPACE_PRODUCTS.coins100,
    SQUARESPACE_PRODUCTS.coins200,
  ];

  container.innerHTML = `
    <div class="monetization-store-container">
      <!-- Wallet Balance Bar -->
      <div class="store-wallet-bar">
        <div class="wallet-left">
          <div class="coin-icon-wrapper">
            <span class="coin-icon">💰</span>
          </div>
          <div class="wallet-text">
            <div class="w-label">YOUR GAME COIN BALANCE</div>
            <div class="w-balance">
              <span class="w-balance-num">${user.gameCoins.toFixed(2)}</span>
              <span class="w-balance-currency">COINS</span>
              <span class="w-balance-sub">($${user.gameCoins.toFixed(2)} USD)</span>
            </div>
          </div>
        </div>
        <div class="wallet-vip-status">
          <div class="w-label">CURRENT VIP STATUS</div>
          <div class="vip-status-card vip-${user.vipTier}">
            <span class="vip-status-icon">${
              user.vipTier === 'free'
                ? '🛡️'
                : user.vipTier === 'vip_1'
                ? '🥈'
                : user.vipTier === 'vip_2'
                ? '👑'
                : '✨'
            }</span>
            <div class="vip-status-info">
              <span class="vip-status-tier">${VIP_PLANS[user.vipTier].name}</span>
              <span class="vip-status-sub">${
                user.vipTier === 'free'
                  ? 'Base Player (Upgrade Below)'
                  : user.vipTier === 'vip_1'
                  ? 'Solo Champion Active'
                  : user.vipTier === 'vip_2'
                  ? 'Guild Commander Active'
                  : 'Guild Immortality Active'
              }</span>
            </div>
            <span class="vip-status-dot" title="Active Account Status"></span>
          </div>
        </div>
        <div class="wallet-actions">
          <button class="btn btn-gold" id="btn-quick-buy-coins" type="button">➕ Deposit Coins</button>
          <button class="btn btn-primary" id="btn-redeem-order" type="button">🧾 Redeem Order #</button>
        </div>
      </div>

      <!-- Squarespace Coin Purchase Strip -->
      <div class="card coin-buy-strip" id="coin-buy-strip">
        <div class="coin-strip-header">
          <div>
            <h3>🪙 Buy Game Coins ($1 USD = 1 Coin &bull; Min Purchase: 20 Coins)</h3>
            <p class="coin-strip-sub">Select a coin package below to complete checkout in a new tab, then click <strong>Redeem Order #</strong> to claim your coins.</p>
          </div>
          <button class="btn btn-sm btn-outline" id="btn-strip-redeem-order" type="button">🧾 Redeem Order #</button>
        </div>
        <div class="coin-packs-grid">
          ${coinPacks
            .map(
              (pack) => `
                <a
                  class="coin-pack-btn"
                  href="${pack.url}"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-coins="${pack.coins}"
                  data-sku="${pack.sku}"
                >
                  <span class="cp-amount">${pack.coins} Coins</span>
                  <span class="cp-price">$${pack.priceUSD} USD</span>
                  <span class="cp-tag">${pack.tag} ↗</span>
                </a>
              `
            )
            .join('')}
        </div>
      </div>

      <!-- VIP & Guild Packets -->
      <div class="vip-tiers-section">
        <h3>💎 VIP & Guild Packets</h3>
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

          <!-- VIP 1 (Squarespace 1-Month Subscription) -->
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
            ${
              user.vipTier === 'vip_2' || user.vipTier === 'vip_3'
                ? '<button class="btn btn-secondary full-width" disabled>Included in Tier</button>'
                : `<a
                    class="btn btn-primary full-width vip-external-link"
                    href="${SQUARESPACE_PRODUCTS.vip1Monthly.url}"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-sku="${SQUARESPACE_PRODUCTS.vip1Monthly.sku}"
                  >
                    ${user.vipTier === 'vip_1' ? 'Extend VIP 1 ($5/mo) ↗' : 'Subscribe for $5/mo ↗'}
                  </a>`
            }
          </div>

          <!-- Guild Packet (one-time, coins only) -->
          <div class="vip-card ${user.vipTier === 'vip_2' ? 'active-vip-card' : ''}">
            <div class="vc-header">
              <span class="vc-name">Guild Packet</span>
              <div class="vc-price">30 Coins <small>one-time</small></div>
            </div>
            <ul class="vc-perks">
              <li>🏰 Guild creation (up to 200 members)</li>
              <li>🛡️ Guild tournament roster sign-ups</li>
              <li>🚩 Custom guild banners unlocked ($50/mo)</li>
              <li>Permanent unlock — no monthly fee</li>
              <li>Includes all VIP 1 perks</li>
            </ul>
            <button class="btn btn-primary full-width btn-upgrade-vip" data-tier="vip_2" ${user.vipTier === 'vip_2' || user.vipTier === 'vip_3' ? 'disabled' : ''}>
              ${user.vipTier === 'vip_2' ? 'Owned' : 'Buy for 30 Coins'}
            </button>
          </div>

          <!-- 1-Year Immortal Packet (coins only) -->
          <div class="vip-card immortal-card ${user.vipTier === 'vip_3' ? 'active-vip-card' : ''}">
            <div class="immortal-glow-badge">✨ IMMORTALITY BLESSING</div>
            <div class="vc-header">
              <span class="vc-name">1-Year Immortal Packet</span>
              <div class="vc-price">300 Coins <small>/ 1 year (Whole Guild)</small></div>
            </div>
            <ul class="vc-perks">
              <li>🌟 <strong>Grants "Immortal" status to the entire guild!</strong></li>
              <li>⚕️ Healers, Queens, and Generals can revive up to <strong>5 times total</strong></li>
              <li>👑 The King remains vulnerable while the Queen is alive. Standard defeat rules apply.</li>
              <li>Valid for all non-ranged games & territory wars</li>
            </ul>
            <button class="btn btn-gold full-width btn-upgrade-vip" data-tier="vip_3" ${user.vipTier === 'vip_3' ? 'disabled' : ''}>
              ${user.vipTier === 'vip_3' ? 'Active Guild Immortality' : 'Buy for 300 Coins'}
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
            <div class="ac-price">20 Coins <small>20 uses</small></div>
            <p class="ac-desc">Pauses the game for 10 minutes. Max 30 uses overall, max 2 uses per game.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="rolex">Buy 20 Uses (20 Coins)</button>
            </div>
          </div>

          <!-- Golden Rolex -->
          <div class="ability-card gold-border">
            <div class="ac-icon">👑⌚</div>
            <h4>Golden Rolex</h4>
            <div class="ac-price">75 Coins <small>20 uses</small></div>
            <p class="ac-desc">Applies to all ally members or pauses the game up to 200 times for a single player.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-gold btn-buy-ability" data-item="golden_rolex">Buy 20 Uses (75 Coins)</button>
            </div>
          </div>

          <!-- Queen Before King -->
          <div class="ability-card gold-border">
            <div class="ac-icon">♛</div><h4>Queen Before King</h4>
            <div class="ac-price">60 Coins <small>20 matches</small></div>
            <p class="ac-desc">Non-ranked matches only. Pair with Rolex or Golden Rolex in your two-item inventory. Your King cannot be killed while your Queen lives. One use per enabled match. Ranked matches prohibit this item.</p>
            <button class="btn btn-sm btn-gold btn-buy-ability" data-item="queen_before_king">Buy 20 Uses (60 Coins)</button>
          </div>

          <!-- Holy Grail -->
          <div class="ability-card">
            <div class="ac-icon">🏆</div>
            <h4>Holy Grail</h4>
            <div class="ac-price">45 Coins <small>20 uses</small></div>
            <p class="ac-desc">Revives a Queen, General, or Healer on any empty square you choose.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="holy_grail">Buy 20 Uses (45 Coins)</button>
            </div>
          </div>

          <!-- Ring of Richard -->
          <div class="ability-card">
            <div class="ac-icon">💍</div>
            <h4>Ring of Richard the Lion Hearted</h4>
            <div class="ac-price">50 Coins <small>20 uses</small></div>
            <p class="ac-desc">The King can summon a Queen next to him once per game (only if VIP owned and original Queen is still alive).</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="ring_of_richard">Buy 20 Uses (50 Coins)</button>
            </div>
          </div>

          <!-- Sword of Justice -->
          <div class="ability-card">
            <div class="ac-icon">🗡️</div>
            <h4>Sword of Justice</h4>
            <div class="ac-price">60 Coins <small>20 uses</small></div>
            <p class="ac-desc">The Queen can strike and take down up to 2 targets per turn.</p>
            <div class="ac-footer">
              <button class="btn btn-sm btn-primary btn-buy-ability" data-item="sword_of_justice">Buy 20 Uses (60 Coins)</button>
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

  // "+ Deposit Coins" opens the Deposit & Redeem Order # modal (with direct Squarespace links + Order # field)
  container.querySelector('#btn-quick-buy-coins')?.addEventListener('click', () => {
    showRedeemOrderModal(container);
  });

  container.querySelector('#btn-redeem-order')?.addEventListener('click', () => {
    showRedeemOrderModal(container);
  });

  container.querySelector('#btn-strip-redeem-order')?.addEventListener('click', () => {
    showRedeemOrderModal(container);
  });

  // Attach coin-based Packet purchase handlers (Guild Packet & 1-Year Immortal Packet)
  container.querySelectorAll('.btn-upgrade-vip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tier = btn.getAttribute('data-tier') as VIPTier;
      const plan = VIP_PLANS[tier];
      if (!plan) return;
      const isSubscription = plan.billing === 'monthly_usd';
      showStoreConfirmDialog({
        title: isSubscription ? 'Confirm VIP Subscription' : `Confirm ${plan.name} Purchase`,
        icon: tier === 'vip_3' ? '✨' : tier === 'vip_2' ? '👑' : '💎',
        itemName: plan.name,
        costText: isSubscription
          ? `${plan.price} Game Coins ($${plan.price} USD/mo)`
          : plan.billing === 'yearly_coins'
            ? `${plan.price} Game Coins (valid for 1 year)`
            : `${plan.price} Game Coins (one-time)`,
        userBalance: user.gameCoins,
        description: isSubscription
          ? `Upgrading to ${plan.name} will deduct ${plan.price} Game Coins and activate your tier privileges immediately.`
          : `Buying the ${plan.name} will deduct ${plan.price} Game Coins and activate it immediately.`,
        confirmLabel: isSubscription ? `Subscribe (${plan.price} Coins)` : `Buy (${plan.price} Coins)`,
        confirmClass: tier === 'vip_3' ? 'btn-gold' : 'btn-primary',
        onConfirm: () => {
          try {
            metagame.upgradeVIPTier(tier);
            renderMonetizationStore(container);
          } catch (err: any) {
            alert(err.message);
          }
        },
      });
    });
  });

  // Attach ability buy handlers with confirmation
  const abilityDetails: Record<string, { name: string; price: number; icon: string; desc: string }> = {
    rolex: { name: 'Rolex Watch (20 Uses)', price: 20, icon: '⌚', desc: 'Pauses game for 10 minutes. Usable up to 20 times.' },
    golden_rolex: { name: 'Golden Rolex (20 Uses)', price: 75, icon: '👑⌚', desc: 'Applies to all ally members or pauses up to 200 times.' },
    queen_before_king: {
      name: 'Queen Before King (20 Matches)',
      price: 60,
      icon: '♛',
      desc: 'Non-ranked matches only. Pair with Rolex or Golden Rolex. Your King cannot be killed while your Queen lives.',
    },
    holy_grail: { name: 'Holy Grail (20 Uses)', price: 45, icon: '🏆', desc: 'Revives Queen, General, or Healer on any empty square.' },
    ring_of_richard: { name: 'Ring of Richard the Lion Hearted (20 Uses)', price: 50, icon: '💍', desc: 'King summons Queen adjacent once per game.' },
    sword_of_justice: { name: 'Sword of Justice (20 Uses)', price: 60, icon: '🗡️', desc: 'Queen takes down up to 2 targets per turn.' },
  };

  container.querySelectorAll('.btn-buy-ability').forEach((btn) => {
    btn.addEventListener('click', () => {
      const itemKey = btn.getAttribute('data-item')!;
      const info = abilityDetails[itemKey] || { name: itemKey, price: 20, icon: '⚔️', desc: 'Battlefield Tactical Artifact' };
      showStoreConfirmDialog({
        title: 'Confirm Artifact Purchase',
        icon: info.icon,
        itemName: info.name,
        costText: `${info.price} Game Coins`,
        userBalance: user.gameCoins,
        description: info.desc,
        confirmLabel: `Buy (${info.price} Coins)`,
        confirmClass: 'btn-gold',
        onConfirm: () => {
          try {
            metagame.buyItem(itemKey);
            renderMonetizationStore(container);
          } catch (err: any) {
            alert(err.message);
          }
        },
      });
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

function showRedeemOrderModal(container: HTMLElement) {
  document.querySelectorAll('.store-modal-overlay').forEach((el) => el.remove());

  const overlay = document.createElement('div');
  overlay.className = 'store-modal-overlay';
  overlay.innerHTML = `
    <div class="store-modal-card redeem-order-modal-card" role="dialog" aria-modal="true" aria-labelledby="redeem-modal-title">
      <div class="sm-header">
        <span class="sm-icon">🧾</span>
        <h3 id="redeem-modal-title">Redeem Squarespace Order #</h3>
      </div>

      <form id="form-redeem-squarespace" class="redeem-order-form">
        <div class="sm-body">
          <p class="sm-desc">
            Purchase a Coin Pack or VIP 1 Subscription in our official store, then paste the <strong>Order Number</strong> from your receipt or confirmation email below.
          </p>

          <div class="redeem-quick-shop-links">
            <a href="${SQUARESPACE_PRODUCTS.coins20.url}" target="_blank" rel="noopener noreferrer" class="redeem-shop-chip">20 Coins ↗</a>
            <a href="${SQUARESPACE_PRODUCTS.coins50.url}" target="_blank" rel="noopener noreferrer" class="redeem-shop-chip">50 Coins ↗</a>
            <a href="${SQUARESPACE_PRODUCTS.coins100.url}" target="_blank" rel="noopener noreferrer" class="redeem-shop-chip">100 Coins ↗</a>
            <a href="${SQUARESPACE_PRODUCTS.coins200.url}" target="_blank" rel="noopener noreferrer" class="redeem-shop-chip">200 Coins ↗</a>
            <a href="${SQUARESPACE_PRODUCTS.vip1Monthly.url}" target="_blank" rel="noopener noreferrer" class="redeem-shop-chip">VIP 1 ($5/mo) ↗</a>
          </div>

          <label class="redeem-input-group" for="sq-order-number-input">
            <span class="sm-label">SQUARESPACE ORDER NUMBER</span>
            <input
              id="sq-order-number-input"
              name="orderNumber"
              type="text"
              placeholder="e.g. 00124 or #00124"
              autocomplete="off"
              maxlength="64"
              required
            />
          </label>

          <p id="redeem-order-status" class="redeem-order-status" role="status" aria-live="polite" hidden></p>
        </div>

        <div class="sm-actions">
          <button class="btn btn-outline sm-btn-cancel" type="button">Close</button>
          <button class="btn btn-gold" id="btn-submit-redeem-order" type="submit">Redeem Order</button>
        </div>
      </form>
    </div>
  `;

  document.body.appendChild(overlay);

  const form = overlay.querySelector<HTMLFormElement>('#form-redeem-squarespace')!;
  const input = overlay.querySelector<HTMLInputElement>('#sq-order-number-input')!;
  const statusEl = overlay.querySelector<HTMLElement>('#redeem-order-status')!;
  const submitBtn = overlay.querySelector<HTMLButtonElement>('#btn-submit-redeem-order')!;
  const cancelBtn = overlay.querySelector<HTMLButtonElement>('.sm-btn-cancel')!;

  let isSubmitting = false;

  const setStatus = (message: string, variant: 'info' | 'error' | 'success') => {
    statusEl.hidden = false;
    statusEl.textContent = message;
    statusEl.className = `redeem-order-status is-${variant}`;
  };

  const close = () => {
    if (isSubmitting) return;
    window.removeEventListener('keydown', onKey);
    overlay.remove();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      close();
    }
  };
  window.addEventListener('keydown', onKey);

  cancelBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });

  overlay.querySelector('.store-modal-card')?.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  overlay.addEventListener('click', () => {
    close();
  });

  input.focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const orderNumber = input.value.trim();
    if (!orderNumber) {
      setStatus('Please enter your Squarespace Order Number.', 'error');
      input.focus();
      return;
    }

    if (!supabase) {
      setStatus('Supabase is not configured. Check your environment settings.', 'error');
      return;
    }

    isSubmitting = true;
    submitBtn.disabled = true;
    cancelBtn.disabled = true;
    submitBtn.textContent = 'Verifying Order…';
    setStatus('Verifying your order with Squarespace…', 'info');

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;

      if (!accessToken) {
        setStatus('Your session has expired. Please sign in again to redeem your order.', 'error');
        return;
      }

      const response = await fetch('/api/redeem-squarespace', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ orderNumber }),
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.ok) {
        const errorMsg =
          payload?.error || `Could not redeem order (HTTP ${response.status}). Please try again.`;
        setStatus(errorMsg, 'error');
        return;
      }

      await metagame.hydrateFromSupabase();
      renderMonetizationStore(container);

      setStatus(payload.message || 'Order redeemed! Your balance and VIP status have been updated.', 'success');
      input.value = '';
      cancelBtn.textContent = 'Done';
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Network error while redeeming order. Please try again.';
      setStatus(msg, 'error');
    } finally {
      isSubmitting = false;
      submitBtn.disabled = false;
      cancelBtn.disabled = false;
      submitBtn.textContent = 'Redeem Order';
    }
  });
}

interface ConfirmDialogOptions {
  title: string;
  icon?: string;
  itemName: string;
  costText: string;
  userBalance?: number;
  description?: string;
  confirmLabel?: string;
  confirmClass?: string;
  onConfirm: () => void;
}

function showStoreConfirmDialog(options: ConfirmDialogOptions) {
  try {
    document.querySelectorAll('.store-modal-overlay').forEach((el) => el.remove());

    const overlay = document.createElement('div');
    overlay.className = 'store-modal-overlay';
    overlay.innerHTML = `
      <div class="store-modal-card" role="dialog" aria-modal="true">
        <div class="sm-header">
          <span class="sm-icon">${options.icon || '🪙'}</span>
          <h3>${options.title}</h3>
        </div>
        <div class="sm-body">
          <div class="sm-item-row">
            <span class="sm-label">Item / Package:</span>
            <strong class="sm-val">${options.itemName}</strong>
          </div>
          <div class="sm-item-row">
            <span class="sm-label">Price / Cost:</span>
            <strong class="sm-val text-gold">${options.costText}</strong>
          </div>
          ${
            options.userBalance !== undefined
              ? `
                <div class="sm-item-row">
                  <span class="sm-label">Your Balance:</span>
                  <span class="sm-val">${options.userBalance.toFixed(2)} Coins</span>
                </div>
              `
              : ''
          }
          ${
            options.description
              ? `<p class="sm-desc">${options.description}</p>`
              : ''
          }
        </div>
        <div class="sm-actions">
          <button class="btn btn-outline sm-btn-cancel" type="button">Cancel</button>
          <button class="btn ${options.confirmClass || 'btn-gold'} sm-btn-confirm" type="button">
            ${options.confirmLabel || 'Confirm Purchase'}
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const close = () => {
      overlay.remove();
    };

    overlay.querySelector('.sm-btn-cancel')?.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
    });

    overlay.querySelector('.store-modal-card')?.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    overlay.addEventListener('click', () => {
      close();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        window.removeEventListener('keydown', onKey);
      }
    };
    window.addEventListener('keydown', onKey);

    overlay.querySelector('.sm-btn-confirm')?.addEventListener('click', (e) => {
      e.stopPropagation();
      close();
      options.onConfirm();
    });
  } catch {
    // Native fallback
    const confirmed = window.confirm(
      `${options.title}\n\nItem: ${options.itemName}\nPrice: ${options.costText}\n\nDo you want to proceed with this purchase?`
    );
    if (confirmed) {
      options.onConfirm();
    }
  }
}
