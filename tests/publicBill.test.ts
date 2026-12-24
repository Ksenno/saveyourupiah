import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  classifyPublicBillRpcError,
  fetchPublicBillByToken,
  fetchPublicBillQrisUrl,
  getPublicBillCardUrl,
  parsePublicBillMediaResponse,
  parsePublicBillPayload,
  PublicBillError,
} from '@/lib/api/publicBill';

const { rpcMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
  },
}));

const VALID_PUBLIC_BILL_PAYLOAD = {
  bill: {
    title: 'Kopi Senja',
    created_at: '2026-12-21T10:00:00Z',
    grand_total: '284500',
    subtotal: '260000',
    tax_amount: '24500',
    service_amount: '0',
    discount_amount: '0',
    split_mode: 'proportional' as const,
  },
  participants: [
    {
      display_name: 'Budi',
      calculated_total: '86250',
      is_paid: false,
      item_count: 3,
    },
    {
      display_name: 'Ardi',
      calculated_total: '198250',
      is_paid: true,
      item_count: 4,
    },
  ],
  items: [
    { name: 'Truffle Fries', quantity: 1, unit_price: '55000' },
    { name: 'Iced Matcha Latte', quantity: 2, unit_price: '38000' },
  ],
  payout: {
    enabled: true,
    methods: [
      {
        type: 'bank' as const,
        provider: 'BCA',
        account_number: '8291044210',
        account_name: 'Ardi Saputra',
      },
    ],
    qris_available: true,
  },
};

describe('publicBill API', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    rpcMock.mockReset();
    process.env = { ...originalEnv };
    delete process.env.EXPO_PUBLIC_APP_URL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  describe('parsePublicBillPayload', () => {
    it('parses a valid public bill payload with payout enabled', () => {
      const parsed = parsePublicBillPayload(VALID_PUBLIC_BILL_PAYLOAD);
      expect(parsed.bill.title).toBe('Kopi Senja');
      expect(parsed.bill.grand_total).toBe('284500');
      expect(parsed.participants).toHaveLength(2);
      expect(parsed.items).toHaveLength(2);
      expect(parsed.payout.enabled).toBe(true);
      expect(parsed.payout.methods).toHaveLength(1);
      expect(parsed.payout.qris_available).toBe(true);
    });

    it('hides payout methods and QRIS when payout.enabled is false', () => {
      const payloadWithDisabledPayout = {
        ...VALID_PUBLIC_BILL_PAYLOAD,
        payout: {
          enabled: false,
          methods: [
            {
              type: 'bank' as const,
              provider: 'BCA',
              account_number: '8291044210',
              account_name: 'Ardi Saputra',
            },
          ],
          qris_available: true,
        },
      };

      const parsed = parsePublicBillPayload(payloadWithDisabledPayout);
      expect(parsed.payout.enabled).toBe(false);
      expect(parsed.payout.methods).toEqual([]);
      expect(parsed.payout.qris_available).toBe(false);
    });

    it('rejects malformed payloads with INVALID_RESPONSE', () => {
      expect(() =>
        parsePublicBillPayload({
          ...VALID_PUBLIC_BILL_PAYLOAD,
          bill: { ...VALID_PUBLIC_BILL_PAYLOAD.bill, grand_total: '284500.50' },
        }),
      ).toThrow(PublicBillError);

      try {
        parsePublicBillPayload({
          ...VALID_PUBLIC_BILL_PAYLOAD,
          bill: { ...VALID_PUBLIC_BILL_PAYLOAD.bill, split_mode: 'custom' },
        });
      } catch (err) {
        expect(err).toBeInstanceOf(PublicBillError);
        expect((err as PublicBillError).code).toBe('INVALID_RESPONSE');
      }
    });
  });

  describe('fetchPublicBillByToken & error classification', () => {
    it('rejects empty or whitespace token with BILL_NOT_FOUND without calling RPC', async () => {
      await expect(fetchPublicBillByToken('   ')).rejects.toMatchObject({
        code: 'BILL_NOT_FOUND',
      });
      expect(rpcMock).not.toHaveBeenCalled();
    });

    it('calls get_public_bill_by_token RPC and returns parsed data', async () => {
      rpcMock.mockResolvedValueOnce({ data: VALID_PUBLIC_BILL_PAYLOAD, error: null });

      const result = await fetchPublicBillByToken('valid_token_32chars_123456789012');
      expect(rpcMock).toHaveBeenCalledWith('get_public_bill_by_token', {
        p_share_token: 'valid_token_32chars_123456789012',
      });
      expect(result.bill.title).toBe('Kopi Senja');
    });

    it('classifies BILL_NOT_FOUND and 404 RPC errors cleanly without leaking token', async () => {
      const secretToken = 'super_secret_token_never_echoed_99';
      rpcMock.mockResolvedValueOnce({
        data: null,
        error: { code: 'P0001', message: 'BILL_NOT_FOUND', status: 404 },
      });

      try {
        await fetchPublicBillByToken(secretToken);
        expect.unreachable('Expected fetchPublicBillByToken to throw');
      } catch (err) {
        expect(err).toBeInstanceOf(PublicBillError);
        const pbErr = err as PublicBillError;
        expect(pbErr.code).toBe('BILL_NOT_FOUND');
        expect(pbErr.message).not.toContain(secretToken);
      }
    });

    it('classifies unexpected RPC errors as NETWORK_ERROR', () => {
      const classified = classifyPublicBillRpcError({
        code: '500',
        message: 'connection reset by peer',
      });
      expect(classified.code).toBe('NETWORK_ERROR');
    });
  });

  describe('fetchPublicBillQrisUrl & media response parsing', () => {
    it('parses both direct and enveloped media responses', () => {
      expect(
        parsePublicBillMediaResponse({
          signed_url: 'https://example.supabase.co/storage/v1/object/sign/payout-qris/abc',
          expires_in: 300,
        }),
      ).toEqual({
        signedUrl: 'https://example.supabase.co/storage/v1/object/sign/payout-qris/abc',
        expiresIn: 300,
      });

      expect(
        parsePublicBillMediaResponse({
          data: {
            signed_url: 'https://example.supabase.co/storage/v1/object/sign/payout-qris/def',
            expires_in: 300,
          },
          error: null,
          request_id: 'req-1',
        }),
      ).toEqual({
        signedUrl: 'https://example.supabase.co/storage/v1/object/sign/payout-qris/def',
        expiresIn: 300,
      });
    });

    it('POSTs share_token with apikey header and no Authorization header', async () => {
      process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://demo.supabase.co/';
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-123';

      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            signed_url: 'https://demo.supabase.co/storage/v1/object/sign/payout-qris/file.png',
            expires_in: 300,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      vi.stubGlobal('fetch', fetchMock);

      const res = await fetchPublicBillQrisUrl('token_abc_123');
      expect(res).toEqual({
        signedUrl: 'https://demo.supabase.co/storage/v1/object/sign/payout-qris/file.png',
        expiresIn: 300,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://demo.supabase.co/functions/v1/get-public-bill-media');
      expect(init.method).toBe('POST');
      expect(init.body).toBe(JSON.stringify({ share_token: 'token_abc_123' }));
      expect(init.headers).toEqual({
        'Content-Type': 'application/json',
        apikey: 'anon-key-123',
      });
    });

    it('handles 404 and 429 cleanly', async () => {
      process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://demo.supabase.co';
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-123';

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'BILL_NOT_FOUND' } }), { status: 404 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: { code: 'RATE_LIMITED' } }), {
            status: 429,
            headers: { 'Retry-After': '45' },
          }),
        );
      vi.stubGlobal('fetch', fetchMock);

      await expect(fetchPublicBillQrisUrl('missing_token')).rejects.toMatchObject({
        code: 'BILL_NOT_FOUND',
      });

      await expect(fetchPublicBillQrisUrl('throttled_token')).rejects.toMatchObject({
        code: 'RATE_LIMITED',
        retryAfter: 45,
      });
    });
  });

  describe('getPublicBillCardUrl', () => {
    it('returns relative card path when no origin or env is set', () => {
      expect(getPublicBillCardUrl('abc123')).toBe('/api/bill-card/abc123');
    });

    it('encodes special characters in token', () => {
      expect(getPublicBillCardUrl('a/b+c=')).toBe('/api/bill-card/a%2Fb%2Bc%3D');
    });

    it('returns absolute URL when origin is provided or EXPO_PUBLIC_APP_URL is set', () => {
      expect(getPublicBillCardUrl('abc123', 'https://saveyourupiah.app/')).toBe(
        'https://saveyourupiah.app/api/bill-card/abc123',
      );

      process.env.EXPO_PUBLIC_APP_URL = 'https://env.saveyourupiah.app/';
      expect(getPublicBillCardUrl('abc123')).toBe(
        'https://env.saveyourupiah.app/api/bill-card/abc123',
      );
    });
  });
});
