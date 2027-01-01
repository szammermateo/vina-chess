// ============================================================================
// Vercel Serverless Function: POST /api/redeem-squarespace
// Verifies a Squarespace Commerce Order and credits Game Coins or 30-day VIP 1
// ============================================================================

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

declare const process: {
  env: Record<string, string | undefined>;
};

export interface ProductGrant {
  sku: string;
  label: string;
  coins?: number;
  vip1Days?: number;
}

export const SQUARESPACE_SKU_CATALOG: Record<string, ProductGrant> = {
  SQ3528955: { sku: 'SQ3528955', label: '20 Game Coins', coins: 20 },
  SQ5598648: { sku: 'SQ5598648', label: '50 Game Coins', coins: 50 },
  SQ0762745: { sku: 'SQ0762745', label: '100 Game Coins', coins: 100 },
  SQ6041449: { sku: 'SQ6041449', label: '200 Game Coins', coins: 200 },
  SQ8223238: { sku: 'SQ8223238', label: 'VIP 1 (1-Month Subscription)', vip1Days: 30 },
};

export interface SquarespaceLineItem {
  id?: string;
  sku?: string | null;
  title?: string | null;
  quantity?: number | null;
}

export interface SquarespaceOrder {
  id: string;
  orderNumber: string;
  createdOn?: string;
  customerEmail?: string | null;
  testmode?: boolean;
  fulfillmentStatus?: string | null;
  paymentState?: string | null;
  grandTotal?: { currency?: string; value?: string } | null;
  lineItems?: SquarespaceLineItem[] | null;
}

interface SquarespaceOrdersResponse {
  result?: SquarespaceOrder[];
  pagination?: {
    hasNextPage?: boolean;
    nextPageCursor?: string | null;
  };
}

export interface ServerlessRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array | string>;
}

export interface ServerlessResponse {
  status?: (code: number) => ServerlessResponse;
  json?: (payload: unknown) => void;
  statusCode?: number;
  setHeader?: (name: string, value: string) => void;
  end?: (chunk?: string) => void;
}

const SQUARESPACE_ORDERS_ENDPOINT = 'https://api.squarespace.com/1.0/commerce/orders';
const SQUARESPACE_USER_AGENT = 'VinaChess-RoyalTreasury/1.0 (+https://www.undyingglory.com)';
const MAX_PAGINATION_PAGES = 25;

const VIP_TIER_RANK: Record<string, number> = {
  free: 0,
  vip_1: 1,
  vip_2: 2,
  vip_3: 3,
};

function sendJson(res: ServerlessResponse, statusCode: number, payload: Record<string, unknown>): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json?.(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader?.('Content-Type', 'application/json; charset=utf-8');
  res.end?.(JSON.stringify(payload));
}

async function readJsonBody(req: ServerlessRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    return req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
  }
  if (typeof req[Symbol.asyncIterator] === 'function') {
    let raw = '';
    for await (const chunk of req as AsyncIterable<Uint8Array | string>) {
      raw += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
    }
    return raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
  }
  return {};
}

export function normalizeOrderNumberInput(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .trim()
    .replace(/^(order\s*(number|no\.?)?\s*)?#/i, '')
    .trim();
}

export function orderNumbersMatch(candidate: string | undefined | null, target: string): boolean {
  if (!candidate || !target) return false;
  const a = String(candidate).trim();
  const b = target.trim();
  if (a.toLowerCase() === b.toLowerCase()) return true;
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) {
    const stripLeadingZeros = (v: string) => v.replace(/^0+/, '') || '0';
    return stripLeadingZeros(a) === stripLeadingZeros(b);
  }
  return false;
}

export function calculateOrderGrants(lineItems: SquarespaceLineItem[] | null | undefined): {
  coinsGranted: number;
  vip1DaysGranted: number;
  matchedItems: Array<{ sku: string; label: string; quantity: number }>;
} {
  let coinsGranted = 0;
  let vip1DaysGranted = 0;
  const matchedItems: Array<{ sku: string; label: string; quantity: number }> = [];

  for (const item of lineItems ?? []) {
    const sku = item.sku?.trim().toUpperCase();
    if (!sku) continue;
    const grant = SQUARESPACE_SKU_CATALOG[sku];
    if (!grant) continue;

    const quantity = Math.floor(Number(item.quantity ?? 0));
    if (!Number.isFinite(quantity) || quantity <= 0) continue;

    if (grant.coins) {
      coinsGranted += grant.coins * quantity;
    }
    if (grant.vip1Days) {
      vip1DaysGranted += grant.vip1Days * quantity;
    }
    matchedItems.push({ sku: grant.sku, label: grant.label, quantity });
  }

  return { coinsGranted, vip1DaysGranted, matchedItems };
}

export async function findSquarespaceOrderByNumber(
  orderNumber: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<SquarespaceOrder | null> {
  let cursor: string | null = null;

  for (let page = 0; page < MAX_PAGINATION_PAGES; page++) {
    const url = cursor
      ? `${SQUARESPACE_ORDERS_ENDPOINT}?cursor=${encodeURIComponent(cursor)}`
      : SQUARESPACE_ORDERS_ENDPOINT;

    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'User-Agent': SQUARESPACE_USER_AGENT,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(
        `Squarespace Orders API error (${response.status}): ${detail.slice(0, 200) || response.statusText}`
      );
    }

    const data = (await response.json()) as SquarespaceOrdersResponse;
    const orders = Array.isArray(data.result) ? data.result : [];

    for (const order of orders) {
      if (orderNumbersMatch(order.orderNumber, orderNumber)) {
        return order;
      }
    }

    const hasNext = Boolean(data.pagination?.hasNextPage && data.pagination?.nextPageCursor);
    if (!hasNext) break;
    cursor = data.pagination!.nextPageCursor!;
  }

  return null;
}

export interface RedeemDependencies {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  supabaseAdmin?: SupabaseClient;
}

export async function handleRedeemSquarespace(
  req: ServerlessRequest,
  res: ServerlessResponse,
  deps: RedeemDependencies = {}
): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader?.('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const env = deps.env ?? (typeof process !== 'undefined' && process.env ? process.env : {});
  const supabaseUrl = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const squarespaceApiKey = (env.SQUARESPACE_API_KEY || '').trim();
  const allowTestOrders =
    env.SQUARESPACE_ALLOW_TEST_ORDERS === 'true' || env.SQUARESPACE_ALLOW_TEST_ORDERS === '1';

  if (!supabaseUrl || !serviceRoleKey) {
    sendJson(res, 500, {
      error: 'Server configuration error: VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.',
    });
    return;
  }

  if (!squarespaceApiKey) {
    sendJson(res, 500, {
      error: 'Server configuration error: SQUARESPACE_API_KEY is not configured.',
    });
    return;
  }

  // 1. Authenticate player via Supabase Bearer token
  const rawAuthHeader = req.headers.authorization ?? req.headers.Authorization;
  const authHeader = Array.isArray(rawAuthHeader) ? rawAuthHeader[0] : rawAuthHeader;
  const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i);
  if (!bearerMatch?.[1]) {
    sendJson(res, 401, { error: 'Authentication required. Please sign in and try again.' });
    return;
  }
  const accessToken = bearerMatch[1].trim();

  const supabaseAdmin =
    deps.supabaseAdmin ??
    createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  if (authError || !authData?.user) {
    sendJson(res, 401, { error: 'Invalid or expired session. Please sign in again.' });
    return;
  }
  const authUser = authData.user;

  // 2. Parse and validate orderNumber
  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid JSON request body.' });
    return;
  }

  const orderNumber = normalizeOrderNumberInput(body.orderNumber);
  if (!orderNumber || orderNumber.length > 64) {
    sendJson(res, 400, { error: 'Please enter a valid Squarespace Order Number.' });
    return;
  }

  // 3. Look up the order in Squarespace Commerce Orders API (with pagination)
  let order: SquarespaceOrder | null;
  try {
    order = await findSquarespaceOrderByNumber(orderNumber, squarespaceApiKey, deps.fetchImpl ?? fetch);
  } catch (err: unknown) {
    console.error('[redeem-squarespace] Squarespace lookup failed:', err);
    sendJson(res, 502, {
      error: 'Unable to verify order with Squarespace right now. Please try again in a moment.',
    });
    return;
  }

  if (!order || !order.id) {
    sendJson(res, 404, {
      error: `Order #${orderNumber} was not found. Check your Squarespace receipt email and try again.`,
    });
    return;
  }

  // 4. Reject canceled, unpaid, or test-mode orders
  if (String(order.fulfillmentStatus ?? '').toUpperCase() === 'CANCELED') {
    sendJson(res, 400, { error: `Order #${order.orderNumber} was canceled and cannot be redeemed.` });
    return;
  }

  if (String(order.paymentState ?? '').toUpperCase() !== 'PAID') {
    sendJson(res, 400, {
      error: `Order #${order.orderNumber} is not marked as PAID (status: ${order.paymentState ?? 'UNPAID'}).`,
    });
    return;
  }

  if (order.testmode === true && !allowTestOrders) {
    sendJson(res, 400, { error: 'Test-mode Squarespace orders cannot be redeemed.' });
    return;
  }

  // 5. Map line-item SKUs * quantities
  const { coinsGranted, vip1DaysGranted, matchedItems } = calculateOrderGrants(order.lineItems);
  if (coinsGranted <= 0 && vip1DaysGranted <= 0) {
    sendJson(res, 400, {
      error: `Order #${order.orderNumber} does not contain any redeemable Vina Chess packages.`,
    });
    return;
  }

  // Ensure the player profile row exists in public.users before FK insert
  const { data: userRow, error: userFetchError } = await supabaseAdmin
    .from('users')
    .select('id, vip_tier')
    .eq('id', authUser.id)
    .maybeSingle();

  if (userFetchError) {
    console.error('[redeem-squarespace] Failed to load user profile:', userFetchError);
    sendJson(res, 500, { error: 'Database error while verifying player profile.' });
    return;
  }

  let currentVipTier = (userRow?.vip_tier as string | undefined) ?? 'free';
  if (!userRow) {
    const fallbackName =
      (authUser.user_metadata?.full_name as string | undefined)?.trim() ||
      authUser.email?.split('@')[0] ||
      `Player_${authUser.id.slice(0, 6)}`;
    const { error: createProfileErr } = await supabaseAdmin.from('users').insert({
      id: authUser.id,
      username: `${fallbackName.slice(0, 24)}_${authUser.id.replace(/-/g, '').slice(0, 6)}`,
      email: authUser.email ?? null,
      avatar: (authUser.user_metadata?.avatar_url as string | undefined) || '♟️',
    });
    if (createProfileErr) {
      console.error('[redeem-squarespace] Failed to initialize missing user profile:', createProfileErr);
      sendJson(res, 500, { error: 'Player profile is missing. Sign out and sign back in first.' });
      return;
    }
    currentVipTier = 'free';
  }

  // 6. Insert into payment_transactions BEFORE crediting (UNIQUE on squarespace_order_id)
  const parsedAmount = order.grandTotal?.value ? Number(order.grandTotal.value) : null;
  const amountTotal = parsedAmount !== null && Number.isFinite(parsedAmount) ? parsedAmount : null;
  const currency = order.grandTotal?.currency || 'USD';

  const { data: txRow, error: txInsertError } = await supabaseAdmin
    .from('payment_transactions')
    .insert({
      squarespace_order_id: String(order.id),
      squarespace_order_number: String(order.orderNumber),
      user_id: authUser.id,
      customer_email: order.customerEmail ?? null,
      skus: matchedItems,
      coins_granted: coinsGranted,
      vip_days_granted: vip1DaysGranted,
      amount_total: amountTotal,
      currency,
      is_test_order: Boolean(order.testmode),
    })
    .select('id')
    .single();

  if (txInsertError) {
    const isDuplicate =
      txInsertError.code === '23505' ||
      /duplicate key|unique constraint/i.test(txInsertError.message ?? '');
    if (isDuplicate) {
      sendJson(res, 409, {
        error: `Order #${order.orderNumber} has already been redeemed.`,
      });
      return;
    }
    console.error('[redeem-squarespace] payment_transactions insert error:', txInsertError);
    sendJson(res, 500, { error: 'Could not record payment transaction. Please try again.' });
    return;
  }

  // 7. Credit coins and/or 30-day VIP 1 subscription using schema.sql table & column names
  let newCoinBalance: number | undefined;
  let updatedVipTier = currentVipTier;
  let vipExpiresAt: string | undefined;

  try {
    if (coinsGranted > 0) {
      const { data: walletRow, error: walletReadErr } = await supabaseAdmin
        .from('wallets')
        .select('game_coins')
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (walletReadErr) throw walletReadErr;

      const existingCoins = Number(walletRow?.game_coins ?? 0);
      newCoinBalance = Number((existingCoins + coinsGranted).toFixed(2));

      const { error: walletWriteErr } = await supabaseAdmin.from('wallets').upsert(
        {
          user_id: authUser.id,
          game_coins: newCoinBalance,
        },
        { onConflict: 'user_id' }
      );
      if (walletWriteErr) throw walletWriteErr;

      const { error: coinTxErr } = await supabaseAdmin.from('coin_transactions').insert({
        user_id: authUser.id,
        amount: coinsGranted,
        transaction_type: 'purchase',
        description: `Squarespace Order #${order.orderNumber} (+${coinsGranted} Game Coins)`,
        reference_id: String(order.id),
      });
      if (coinTxErr) throw coinTxErr;
    }

    if (vip1DaysGranted > 0) {
      // Extend from any active future VIP 1 expiry if one exists
      const { data: activeSubs, error: subReadErr } = await supabaseAdmin
        .from('user_vip_subscriptions')
        .select('id, expires_at')
        .eq('user_id', authUser.id)
        .eq('tier', 'vip_1')
        .eq('is_active', true)
        .order('expires_at', { ascending: false })
        .limit(1);

      if (subReadErr) throw subReadErr;

      const now = new Date();
      let baseTime = now.getTime();
      const latestExpiry = activeSubs?.[0]?.expires_at ? Date.parse(activeSubs[0].expires_at) : NaN;
      if (Number.isFinite(latestExpiry) && latestExpiry > baseTime) {
        baseTime = latestExpiry;
      }

      const expiresDate = new Date(baseTime + vip1DaysGranted * 24 * 60 * 60 * 1000);
      vipExpiresAt = expiresDate.toISOString();

      const { error: subInsertErr } = await supabaseAdmin.from('user_vip_subscriptions').insert({
        user_id: authUser.id,
        tier: 'vip_1',
        monthly_cost: 5.0,
        starts_at: now.toISOString(),
        expires_at: vipExpiresAt,
        is_active: true,
        auto_renew: false,
      });
      if (subInsertErr) throw subInsertErr;

      // Upgrade users.vip_tier to vip_1 unless player already holds higher tier (vip_2 / vip_3)
      if ((VIP_TIER_RANK[currentVipTier] ?? 0) < VIP_TIER_RANK.vip_1) {
        const { error: userUpdateErr } = await supabaseAdmin
          .from('users')
          .update({ vip_tier: 'vip_1' })
          .eq('id', authUser.id);
        if (userUpdateErr) throw userUpdateErr;
        updatedVipTier = 'vip_1';
      }
    }
  } catch (creditErr: unknown) {
    console.error('[redeem-squarespace] Failed while crediting account:', creditErr);
    // If nothing was credited yet (e.g. initial wallet read failed), release lock so user can retry
    if (newCoinBalance === undefined && vipExpiresAt === undefined && txRow?.id) {
      await supabaseAdmin.from('payment_transactions').delete().eq('id', txRow.id);
    }
    sendJson(res, 500, {
      error: 'Order verified, but an error occurred while crediting your account. Please contact support with your Order #.',
    });
    return;
  }

  const rewardParts: string[] = [];
  if (coinsGranted > 0) rewardParts.push(`+${coinsGranted} Game Coins`);
  if (vip1DaysGranted > 0) rewardParts.push(`+${vip1DaysGranted} Days VIP 1`);

  sendJson(res, 200, {
    ok: true,
    orderId: order.id,
    orderNumber: order.orderNumber,
    coinsGranted,
    vip1DaysGranted,
    newBalance: newCoinBalance,
    vipTier: updatedVipTier,
    vipExpiresAt,
    items: matchedItems,
    message: `Order #${order.orderNumber} redeemed: ${rewardParts.join(' & ')}!`,
  });
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse): Promise<void> {
  return handleRedeemSquarespace(req, res);
}
