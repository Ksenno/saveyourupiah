import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BILL_CARD_PNG_HEADERS,
  BILL_OG_HTML_HEADERS,
  boundParticipants,
  buildBillOgMetadata,
  escapeHtmlAttribute,
  extractTokenFromBillCardUrl,
  extractTokenFromBillPageUrl,
  formatBillDateUtc,
  formatRupiah,
  getParticipantInitials,
  getVisiblePayout,
  injectOgMetadataIntoHtml,
  isValidShareTokenFormat,
  MAX_CARD_PARTICIPANTS,
  NO_STORE_JSON_HEADERS,
  NO_STORE_PNG_HEADERS,
  prefersJsonResponse,
  PublicBillProjection,
  redactToken,
  redactTokenFromText,
} from '../api/_lib/billCardHelpers';
import {
  fetchPublicBillByTokenFromRpc,
  resolveSupabaseAnonConfig,
} from '../api/_lib/publicBillClient';
import {
  buildHashedRateLimitKey,
  InMemoryRateLimiter,
  publicBillRateLimiter,
} from '../api/_lib/rateLimit';
import { GET as getBillCard } from '../api/bill-card/[token]';
import { GET as getBillOg } from '../api/bill-og';

const SAMPLE_TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';

function makeSampleProjection(overrides?: Partial<PublicBillProjection>): PublicBillProjection {
  return {
    bill: {
      title: 'Kopi Senja & Dinner',
      created_at: '2026-12-21T10:00:00Z',
      grand_total: '284500',
      subtotal: '250000',
      tax_amount: '24500',
      service_amount: '10000',
      discount_amount: '0',
      split_mode: 'proportional',
    },
    participants: [
      { display_name: 'Ardi Saputra', calculated_total: '86250', is_paid: true, item_count: 3 },
      { display_name: 'Budi', calculated_total: '74750', is_paid: true, item_count: 2 },
      { display_name: 'Sari Dewi', calculated_total: '69500', is_paid: true, item_count: 2 },
      { display_name: 'Dito', calculated_total: '54000', is_paid: false, item_count: 1 },
    ],
    items: [
      { name: 'Truffle Fries', quantity: 1, unit_price: '55000' },
      { name: 'Iced Matcha Latte', quantity: 2, unit_price: '38000' },
    ],
    payout: {
      enabled: true,
      methods: [
        {
          type: 'bank',
          provider: 'BCA',
          account_number: '8291044210',
          account_name: 'Ardi Saputra',
        },
      ],
      qris_available: true,
    },
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  publicBillRateLimiter.reset();
});

describe('formatRupiah (public bill card)', () => {
  it('formats zero, positive, and large BigInt decimal strings accurately', () => {
    expect(formatRupiah('0')).toBe('Rp 0');
    expect(formatRupiah('500')).toBe('Rp 500');
    expect(formatRupiah('284500')).toBe('Rp 284.500');
    expect(formatRupiah('4200000')).toBe('Rp 4.200.000');
    expect(formatRupiah('900719925474099300')).toBe('Rp 900.719.925.474.099.300');
    expect(formatRupiah(15000n)).toBe('Rp 15.000');
  });

  it('handles negative values and invalid inputs safely', () => {
    expect(formatRupiah('-15000')).toBe('-Rp 15.000');
    expect(formatRupiah('not-a-number')).toBe('Rp 0');
  });
});

describe('boundParticipants', () => {
  it('keeps all participants when within max rows', () => {
    const sample = makeSampleProjection();
    const result = boundParticipants(sample.participants);
    expect(result.visible).toHaveLength(4);
    expect(result.overflowCount).toBe(0);
    expect(result.totalCount).toBe(4);
    expect(result.paidCount).toBe(3);
  });

  it('bounds participants to 6 rows and computes +N more overflow count', () => {
    const nineParticipants = Array.from({ length: 9 }, (_, i) => ({
      display_name: `Friend ${i + 1}`,
      calculated_total: '50000',
      is_paid: i % 2 === 0,
      item_count: 1,
    }));

    const result = boundParticipants(nineParticipants);
    expect(result.visible).toHaveLength(MAX_CARD_PARTICIPANTS);
    expect(result.overflowCount).toBe(3);
    expect(result.totalCount).toBe(9);
    expect(result.paidCount).toBe(5);
  });

  it('derives clean circular initials without emojis', () => {
    expect(getParticipantInitials('Ardi Saputra')).toBe('AS');
    expect(getParticipantInitials('Budi')).toBe('BU');
    expect(getParticipantInitials('   ')).toBe('??');
  });
});

describe('getVisiblePayout (payout redaction)', () => {
  it('completely hides payout methods and QRIS when payout.enabled is false', () => {
    const visible = getVisiblePayout({
      enabled: false,
      methods: [
        {
          type: 'bank',
          provider: 'BCA',
          account_number: '8291044210',
          account_name: 'Ardi Saputra',
        },
      ],
      qris_available: true,
    });

    expect(visible).toEqual({
      enabled: false,
      methods: [],
      qrisAvailable: false,
    });
  });

  it('exposes bounded bank/ewallet methods and QRIS cue only when payout.enabled is true', () => {
    const visible = getVisiblePayout({
      enabled: true,
      methods: [
        { type: 'bank', provider: 'BCA', account_number: '111', account_name: 'Ardi' },
        { type: 'ewallet', provider: 'GoPay', account_number: '0812', account_name: 'Ardi' },
        { type: 'bank', provider: 'Mandiri', account_number: '222', account_name: 'Ardi' },
      ],
      qris_available: true,
    });

    expect(visible.enabled).toBe(true);
    expect(visible.methods).toHaveLength(2);
    expect(visible.qrisAvailable).toBe(true);
  });
});

describe('HTML & OG metadata escaping and injection', () => {
  it('escapes HTML attribute special characters', () => {
    expect(escapeHtmlAttribute(`Kopi "Senja" & <script>alert('x')</script>`)).toBe(
      'Kopi &quot;Senja&quot; &amp; &lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;',
    );
  });

  it('injects valid OG and Twitter meta tags into Expo Router HTML head', () => {
    const projection = makeSampleProjection({
      bill: {
        ...makeSampleProjection().bill,
        title: `Dinner "B&B" <2026>`,
      },
    });
    const meta = buildBillOgMetadata({
      origin: 'https://saveyourupiah.app/',
      token: SAMPLE_TOKEN,
      projection,
    });

    const baseHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>saveyourupiah</title></head><body><div id="root"></div><script src="/_expo/app.js"></script></body></html>`;
    const injected = injectOgMetadataIntoHtml(baseHtml, meta);

    expect(injected).toContain(
      '<title>Dinner &quot;B&amp;B&quot; &lt;2026&gt; | saveyourupiah</title>',
    );
    expect(injected).toContain(
      '<meta property="og:title" content="Dinner &quot;B&amp;B&quot; &lt;2026&gt; • saveyourupiah" />',
    );
    expect(injected).toContain(
      '<meta property="og:description" content="Total Rp 284.500 split across 4 people. Read-only bill breakdown on saveyourupiah." />',
    );
    expect(injected).toContain(
      `<meta property="og:image" content="https://saveyourupiah.app/api/bill-card/${SAMPLE_TOKEN}" />`,
    );
    expect(injected).toContain('<meta property="og:type" content="website" />');
    expect(injected).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(injected).toContain(
      `<link rel="canonical" href="https://saveyourupiah.app/bill/${SAMPLE_TOKEN}" />`,
    );
    expect(injected).toContain('<script src="/_expo/app.js"></script>');
    // Ensure no personal participant names or bank account numbers leak into OG description
    expect(injected).not.toContain('Ardi Saputra');
    expect(injected).not.toContain('8291044210');
  });

  it('produces generic fallback OG metadata with no private data when projection is null', () => {
    const meta = buildBillOgMetadata({
      origin: 'https://saveyourupiah.app',
      token: SAMPLE_TOKEN,
      projection: null,
    });

    expect(meta.ogTitle).toBe('Shared Bill • saveyourupiah');
    expect(meta.ogDescription).toContain('Read-only split bill summary');
    expect(meta.ogImage).toBe(`https://saveyourupiah.app/api/bill-card/${SAMPLE_TOKEN}`);
    expect(meta.ogType).toBe('website');
    expect(meta.twitterCard).toBe('summary_large_image');
  });
});

describe('cache headers, token validation, and token redaction', () => {
  it('defines exact PRD cache and security headers', () => {
    expect(BILL_CARD_PNG_HEADERS).toEqual({
      'Content-Type': 'image/png',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=60, s-maxage=60, must-revalidate',
    });
    expect(NO_STORE_JSON_HEADERS['Cache-Control']).toBe('private, no-store');
    expect(NO_STORE_PNG_HEADERS['Cache-Control']).toBe('private, no-store');
    expect(BILL_OG_HTML_HEADERS['Cache-Control']).toBe('private, no-store');
  });

  it('redacts raw tokens and hashes rate-limit keys without storing raw token or IP', async () => {
    expect(redactToken(SAMPLE_TOKEN)).toBe('[redacted-token]');
    expect(redactToken(null)).toBe('[missing-token]');
    expect(
      redactTokenFromText(
        `Failed fetching /bill/${SAMPLE_TOKEN} for ${SAMPLE_TOKEN}`,
        SAMPLE_TOKEN,
      ),
    ).toBe('Failed fetching /bill/[redacted] for [redacted]');

    const key = await buildHashedRateLimitKey('bill-card', '203.0.113.42', SAMPLE_TOKEN);
    expect(key).not.toContain(SAMPLE_TOKEN);
    expect(key).not.toContain('203.0.113.42');
    expect(key.startsWith('bill-card:')).toBe(true);
  });

  it('validates share token format and extracts tokens from URLs', () => {
    expect(isValidShareTokenFormat(SAMPLE_TOKEN)).toBe(true);
    expect(isValidShareTokenFormat('short')).toBe(false);
    expect(isValidShareTokenFormat('../etc/passwd')).toBe(false);
    expect(
      extractTokenFromBillCardUrl(`https://saveyourupiah.app/api/bill-card/${SAMPLE_TOKEN}`),
    ).toBe(SAMPLE_TOKEN);
    expect(
      extractTokenFromBillPageUrl(`https://saveyourupiah.app/api/bill-og?token=${SAMPLE_TOKEN}`),
    ).toBe(SAMPLE_TOKEN);
    expect(formatBillDateUtc('2026-12-21T10:00:00Z')).toBe('21 Dec 2026');
    expect(prefersJsonResponse('application/json')).toBe(true);
    expect(prefersJsonResponse('image/png, */*')).toBe(false);
  });

  it('enforces in-memory rate limit and resets after window', () => {
    const limiter = new InMemoryRateLimiter(2, 60_000);
    expect(limiter.check('k1', 1_000).allowed).toBe(true);
    expect(limiter.check('k1', 2_000).allowed).toBe(true);
    const blocked = limiter.check('k1', 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(limiter.check('k1', 62_000).allowed).toBe(true);
  });
});

describe('publicBillClient (Supabase anon RPC)', () => {
  it('resolves only SUPABASE_URL / SUPABASE_ANON_KEY (never service-role)', () => {
    expect(
      resolveSupabaseAnonConfig({
        SUPABASE_URL: 'https://proj.supabase.co/',
        SUPABASE_ANON_KEY: 'anon-key-123',
        SUPABASE_SERVICE_ROLE_KEY: 'should-never-be-used',
      }),
    ).toEqual({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'anon-key-123',
    });

    expect(
      resolveSupabaseAnonConfig({
        EXPO_PUBLIC_SUPABASE_URL: 'https://proj.supabase.co',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'expo-anon-456',
      }),
    ).toEqual({
      supabaseUrl: 'https://proj.supabase.co',
      supabaseAnonKey: 'expo-anon-456',
    });
  });

  it('calls get_public_bill_by_token RPC and strips any unexpected fields', async () => {
    const sampleWithExtra = {
      ...makeSampleProjection(),
      host_email: 'secret@example.com',
    };
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(sampleWithExtra), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await fetchPublicBillByTokenFromRpc(SAMPLE_TOKEN, {
      fetchImpl: mockFetch,
      env: {
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key-123',
      },
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe('https://proj.supabase.co/rest/v1/rpc/get_public_bill_by_token');
    expect(init?.method).toBe('POST');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect('host_email' in result.data).toBe(false);
    }
  });

  it('classifies BILL_NOT_FOUND RPC error as not_found and 5xx as upstream_error', async () => {
    const notFoundFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ code: 'P0002', message: 'BILL_NOT_FOUND' }), { status: 400 }),
      );
    const r1 = await fetchPublicBillByTokenFromRpc(SAMPLE_TOKEN, {
      fetchImpl: notFoundFetch,
      env: { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon' },
    });
    expect(r1).toEqual({ ok: false, reason: 'not_found' });

    const errorFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('Service Unavailable', { status: 503 }));
    const r2 = await fetchPublicBillByTokenFromRpc(SAMPLE_TOKEN, {
      fetchImpl: errorFetch,
      env: { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon' },
    });
    expect(r2).toEqual({ ok: false, reason: 'upstream_error', statusClass: '5xx' });
  });
});

describe('Vercel handlers integration', () => {
  it('returns 404 JSON on invalid token when Accept explicitly requests application/json', async () => {
    const req = new Request('https://saveyourupiah.app/api/bill-card/bad', {
      headers: { Accept: 'application/json' },
    });
    const res = await getBillCard(req);
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const body = await res.json();
    expect(body).toEqual({
      error: {
        code: 'BILL_NOT_FOUND',
        message: 'Bill not found or link revoked.',
      },
    });
  });

  it('returns 200 PNG with exact cache headers when RPC succeeds', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key-123');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(makeSampleProjection()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const req = new Request(`https://saveyourupiah.app/api/bill-card/${SAMPLE_TOKEN}`, {
      headers: { Accept: 'image/png' },
    });
    const res = await getBillCard(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=60, s-maxage=60, must-revalidate',
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG magic bytes: 89 50 4E 47
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);
  });

  it('returns 404 branded unavailable PNG when token is not found', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key-123');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'BILL_NOT_FOUND' }), { status: 404 }),
    );

    const req = new Request(`https://saveyourupiah.app/api/bill-card/${SAMPLE_TOKEN}`);
    const res = await getBillCard(req);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('returns 503 fallback PNG on upstream failure without logging raw token', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key-123');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Bad Gateway', { status: 502 }));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const req = new Request(`https://saveyourupiah.app/api/bill-card/${SAMPLE_TOKEN}`);
    const res = await getBillCard(req);
    expect(res.status).toBe(503);
    expect(res.headers.get('content-type')).toContain('image/png');
    expect(res.headers.get('cache-control')).toBe('private, no-store');

    const logged = JSON.stringify(errSpy.mock.calls);
    expect(logged).not.toContain(SAMPLE_TOKEN);
  });

  it('injects server-readable OG metadata on GET /api/bill-og', async () => {
    vi.stubEnv('SUPABASE_URL', 'https://proj.supabase.co');
    vi.stubEnv('SUPABASE_ANON_KEY', 'anon-key-123');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/rest/v1/rpc/get_public_bill_by_token')) {
        return new Response(JSON.stringify(makeSampleProjection()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        '<!DOCTYPE html><html><head><title>saveyourupiah</title></head><body><div id="root"></div></body></html>',
        { status: 200, headers: { 'Content-Type': 'text/html' } },
      );
    });

    const req = new Request(`https://saveyourupiah.app/api/bill-og?token=${SAMPLE_TOKEN}`);
    const res = await getBillOg(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const html = await res.text();
    expect(html).toContain(
      '<meta property="og:title" content="Kopi Senja &amp; Dinner • saveyourupiah" />',
    );
    expect(html).toContain(
      `<meta property="og:image" content="https://saveyourupiah.app/api/bill-card/${SAMPLE_TOKEN}" />`,
    );
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });
});
