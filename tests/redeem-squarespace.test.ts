import { describe, expect, it } from 'vitest';
import {
  calculateOrderGrants,
  handleRedeemSquarespace,
  normalizeOrderNumberInput,
  type ServerlessResponse,
  type SquarespaceOrder,
} from '../api/redeem-squarespace';

function createMockResponse(): ServerlessResponse & { code: number; body: any } {
  const res: any = {
    code: 200,
    body: null,
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      res.headers[name] = value;
    },
    status(code: number) {
      res.code = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
    },
  };
  return res;
}

function createFakeSupabaseAdmin(initial?: { coins?: number; vipTier?: string }) {
  const state = {
    user: { id: '11111111-2222-3333-4444-555555555555', vip_tier: initial?.vipTier ?? 'free' },
    walletCoins: initial?.coins ?? 10,
    paymentOrderIds: new Set<string>(),
    coinTxs: [] as any[],
    vipSubs: [] as any[],
  };

  const admin: any = {
    state,
    auth: {
      async getUser(token: string) {
        if (token === 'valid-token') {
          return {
            data: { user: { id: state.user.id, email: 'commander@vina.gg', user_metadata: {} } },
            error: null,
          };
        }
        return { data: { user: null }, error: { message: 'Invalid JWT' } };
      },
    },
    from(table: string) {
      if (table === 'users') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { ...state.user }, error: null }),
            }),
          }),
          update: (patch: any) => ({
            eq: async () => {
              Object.assign(state.user, patch);
              return { error: null };
            },
          }),
        };
      }

      if (table === 'payment_transactions') {
        return {
          insert: (row: any) => ({
            select: () => ({
              single: async () => {
                if (state.paymentOrderIds.has(row.squarespace_order_id)) {
                  return {
                    data: null,
                    error: { code: '23505', message: 'duplicate key value violates unique constraint' },
                  };
                }
                state.paymentOrderIds.add(row.squarespace_order_id);
                return { data: { id: 'tx-uuid-1' }, error: null };
              },
            }),
          }),
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }

      if (table === 'wallets') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { game_coins: state.walletCoins }, error: null }),
            }),
          }),
          upsert: async (row: any) => {
            state.walletCoins = row.game_coins;
            return { error: null };
          },
        };
      }

      if (table === 'coin_transactions') {
        return {
          insert: async (row: any) => {
            state.coinTxs.push(row);
            return { error: null };
          },
        };
      }

      if (table === 'user_vip_subscriptions') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: async () => ({ data: state.vipSubs.slice(-1), error: null }),
                  }),
                }),
              }),
            }),
          }),
          insert: async (row: any) => {
            state.vipSubs.push(row);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
  };

  return admin;
}

describe('Squarespace Order Redemption (/api/redeem-squarespace)', () => {
  const baseEnv = {
    VITE_SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
    SQUARESPACE_API_KEY: 'sq-secret-key',
  };

  it('normalizes order number inputs and multiplies all 5 SKUs by quantity', () => {
    expect(normalizeOrderNumberInput('  #00421 ')).toBe('00421');
    expect(normalizeOrderNumberInput('Order #1099')).toBe('1099');

    const grants = calculateOrderGrants([
      { sku: 'SQ3528955', quantity: 2 }, // 2 * 20 = 40
      { sku: 'SQ5598648', quantity: 1 }, // 50
      { sku: 'SQ0762745', quantity: 1 }, // 100
      { sku: 'SQ6041449', quantity: 3 }, // 600
      { sku: 'SQ8223238', quantity: 2 }, // 60 days VIP 1
      { sku: 'UNRELATED_SKU', quantity: 5 },
    ]);

    expect(grants.coinsGranted).toBe(790);
    expect(grants.vip1DaysGranted).toBe(60);
    expect(grants.matchedItems).toHaveLength(5);
  });

  it('paginates Squarespace orders, credits coins + VIP 1, and returns 409 on duplicate redemption', async () => {
    const targetOrder: SquarespaceOrder = {
      id: 'sq_order_abc123',
      orderNumber: '00142',
      paymentState: 'PAID',
      fulfillmentStatus: 'PENDING',
      testmode: false,
      grandTotal: { currency: 'USD', value: '105.00' },
      lineItems: [
        { sku: 'SQ0762745', quantity: 1 },
        { sku: 'SQ8223238', quantity: 1 },
      ],
    };

    const requestedUrls: string[] = [];
    const fakeFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      requestedUrls.push(url);
      expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer sq-secret-key');
      expect((init?.headers as Record<string, string>)['User-Agent']).toContain('VinaChess');

      if (!url.includes('cursor=')) {
        return new Response(
          JSON.stringify({
            result: [{ id: 'other', orderNumber: '00999', paymentState: 'PAID', lineItems: [] }],
            pagination: { hasNextPage: true, nextPageCursor: 'page_2_cursor' },
          }),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify({
          result: [targetOrder],
          pagination: { hasNextPage: false, nextPageCursor: null },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const supabaseAdmin = createFakeSupabaseAdmin({ coins: 15, vipTier: 'free' });

    const res1 = createMockResponse();
    await handleRedeemSquarespace(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-token' },
        body: { orderNumber: '#142' },
      },
      res1,
      { env: baseEnv, fetchImpl: fakeFetch, supabaseAdmin }
    );

    expect(requestedUrls).toEqual([
      'https://api.squarespace.com/1.0/commerce/orders',
      'https://api.squarespace.com/1.0/commerce/orders?cursor=page_2_cursor',
    ]);
    expect(res1.code).toBe(200);
    expect(res1.body.ok).toBe(true);
    expect(res1.body.coinsGranted).toBe(100);
    expect(res1.body.vip1DaysGranted).toBe(30);
    expect(supabaseAdmin.state.walletCoins).toBe(115);
    expect(supabaseAdmin.state.user.vip_tier).toBe('vip_1');
    expect(supabaseAdmin.state.vipSubs).toHaveLength(1);

    // Second attempt with the same order must hit 409 Conflict without double-crediting
    const res2 = createMockResponse();
    await handleRedeemSquarespace(
      {
        method: 'POST',
        headers: { authorization: 'Bearer valid-token' },
        body: { orderNumber: '00142' },
      },
      res2,
      { env: baseEnv, fetchImpl: fakeFetch, supabaseAdmin }
    );

    expect(res2.code).toBe(409);
    expect(supabaseAdmin.state.walletCoins).toBe(115);
  });

  it('rejects canceled, unpaid, and test-mode orders unless SQUARESPACE_ALLOW_TEST_ORDERS=true', async () => {
    const supabaseAdmin = createFakeSupabaseAdmin({ coins: 0, vipTier: 'vip_2' });

    const makeFetchForOrder = (order: SquarespaceOrder): typeof fetch =>
      (async () =>
        new Response(JSON.stringify({ result: [order], pagination: { hasNextPage: false } }), {
          status: 200,
        })) as typeof fetch;

    // 1. Unpaid order
    const unpaidRes = createMockResponse();
    await handleRedeemSquarespace(
      { method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { orderNumber: '200' } },
      unpaidRes,
      {
        env: baseEnv,
        supabaseAdmin,
        fetchImpl: makeFetchForOrder({
          id: 'ord_unpaid',
          orderNumber: '200',
          paymentState: 'PENDING',
          fulfillmentStatus: 'PENDING',
          testmode: false,
          lineItems: [{ sku: 'SQ3528955', quantity: 1 }],
        }),
      }
    );
    expect(unpaidRes.code).toBe(400);

    // 2. Canceled order
    const canceledRes = createMockResponse();
    await handleRedeemSquarespace(
      { method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { orderNumber: '201' } },
      canceledRes,
      {
        env: baseEnv,
        supabaseAdmin,
        fetchImpl: makeFetchForOrder({
          id: 'ord_canceled',
          orderNumber: '201',
          paymentState: 'PAID',
          fulfillmentStatus: 'CANCELED',
          testmode: false,
          lineItems: [{ sku: 'SQ3528955', quantity: 1 }],
        }),
      }
    );
    expect(canceledRes.code).toBe(400);

    // 3. Test-mode order blocked by default, allowed with SQUARESPACE_ALLOW_TEST_ORDERS=true
    const testOrder: SquarespaceOrder = {
      id: 'ord_test',
      orderNumber: '202',
      paymentState: 'PAID',
      fulfillmentStatus: 'FULFILLED',
      testmode: true,
      lineItems: [{ sku: 'SQ8223238', quantity: 1 }],
    };

    const blockedTestRes = createMockResponse();
    await handleRedeemSquarespace(
      { method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { orderNumber: '202' } },
      blockedTestRes,
      { env: baseEnv, supabaseAdmin, fetchImpl: makeFetchForOrder(testOrder) }
    );
    expect(blockedTestRes.code).toBe(400);

    const allowedTestRes = createMockResponse();
    await handleRedeemSquarespace(
      { method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { orderNumber: '202' } },
      allowedTestRes,
      {
        env: { ...baseEnv, SQUARESPACE_ALLOW_TEST_ORDERS: 'true' },
        supabaseAdmin,
        fetchImpl: makeFetchForOrder(testOrder),
      }
    );
    expect(allowedTestRes.code).toBe(200);
    // Must not downgrade a player who already owns Guild Packet (vip_2)
    expect(supabaseAdmin.state.user.vip_tier).toBe('vip_2');
  });
});
