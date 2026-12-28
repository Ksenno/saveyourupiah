import { z } from 'zod';

/**
 * Dark Forest Editorial palette tokens from DESIGN.md.
 * Flat color-blocking only: zero gradients, zero blur/glass, zero neon glow.
 */
export const BILL_CARD_TOKENS = {
  canvas: '#161616',
  surface: '#203627',
  surfaceSecondary: '#18281D',
  border: '#2D4836',
  lime: '#E8FF40',
  sky: '#9DC4D5',
  textPrimary: '#EFEFEF',
  textSecondary: '#9FB0A4',
  textOnLime: '#111A14',
  textOnLimeMuted: '#203627',
  textOnSky: '#111A14',
  error: '#F87171',
} as const;

export const MAX_CARD_PARTICIPANTS = 6;
export const MAX_CARD_PAYOUT_METHODS = 2;

export const BILL_CARD_PNG_HEADERS = {
  'Content-Type': 'image/png',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=60, s-maxage=60, must-revalidate',
} as const;

export const NO_STORE_PNG_HEADERS = {
  'Content-Type': 'image/png',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, no-store',
} as const;

export const NO_STORE_JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, no-store',
} as const;

export const BILL_OG_HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, no-store',
} as const;

const DecimalStringSchema = z.string().regex(/^\d+$/);

export const PublicBillPayoutMethodSchema = z.object({
  type: z.enum(['bank', 'ewallet', 'qris']),
  provider: z.string().trim().max(80).nullable().optional(),
  account_number: z.string().trim().max(80).nullable().optional(),
  account_name: z.string().trim().max(120).nullable().optional(),
});

export const PublicBillParticipantSchema = z.object({
  display_name: z.string().trim().min(1).max(80),
  calculated_total: DecimalStringSchema,
  is_paid: z.boolean(),
  item_count: z.number().int().min(0),
});

export const PublicBillItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.number().int().min(1),
  unit_price: DecimalStringSchema,
});

export const PublicBillProjectionSchema = z.object({
  bill: z.object({
    title: z.string().trim().min(1).max(100),
    created_at: z.string().min(1),
    grand_total: DecimalStringSchema,
    subtotal: DecimalStringSchema,
    tax_amount: DecimalStringSchema,
    service_amount: DecimalStringSchema,
    discount_amount: DecimalStringSchema,
    split_mode: z.enum(['proportional', 'equal']),
  }),
  participants: z.array(PublicBillParticipantSchema),
  items: z.array(PublicBillItemSchema),
  payout: z.object({
    enabled: z.boolean(),
    methods: z.array(PublicBillPayoutMethodSchema),
    qris_available: z.boolean(),
  }),
});

export type PublicBillProjection = z.infer<typeof PublicBillProjectionSchema>;
export type PublicBillParticipant = z.infer<typeof PublicBillParticipantSchema>;
export type PublicBillPayoutMethod = z.infer<typeof PublicBillPayoutMethodSchema>;

const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function isValidShareTokenFormat(token: string | null | undefined): token is string {
  if (!token) {
    return false;
  }
  return SHARE_TOKEN_PATTERN.test(token.trim());
}

export function extractTokenFromBillCardUrl(urlString: string): string | null {
  try {
    const url = new URL(urlString);
    const queryToken = url.searchParams.get('token')?.trim();
    const match = url.pathname.match(/\/api\/bill-card\/([^/]+)\/?$/);
    if (match?.[1]) {
      return decodeURIComponent(match[1]).trim();
    }
    return queryToken || null;
  } catch {
    return null;
  }
}

export function extractTokenFromBillPageUrl(urlString: string): string | null {
  try {
    const url = new URL(urlString);
    const queryToken = url.searchParams.get('token')?.trim();
    if (queryToken) {
      return queryToken;
    }
    const match = url.pathname.match(/\/bill\/([^/]+)\/?$/);
    if (match?.[1]) {
      return decodeURIComponent(match[1]).trim();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Formats an integer Rupiah amount (BigInt or decimal string) as "Rp 284.500".
 * Uses BigInt to preserve exact precision for large PostgreSQL bigint values.
 */
export function formatRupiah(amount: string | bigint | number): string {
  let value: bigint;
  if (typeof amount === 'bigint') {
    value = amount;
  } else if (typeof amount === 'number') {
    if (!Number.isFinite(amount)) {
      return 'Rp 0';
    }
    value = BigInt(Math.round(amount));
  } else {
    const trimmed = amount.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      return 'Rp 0';
    }
    value = BigInt(trimmed);
  }

  const isNegative = value < 0n;
  const digits = (isNegative ? -value : value).toString();
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return isNegative ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatBillDateUtc(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const day = parsed.getUTCDate();
  const month = MONTH_SHORT_NAMES[parsed.getUTCMonth()] ?? 'Jan';
  const year = parsed.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function formatSplitModeLabel(splitMode: 'proportional' | 'equal'): string {
  return splitMode === 'proportional' ? 'Proportional Split' : 'Equal Split';
}

export function getParticipantInitials(displayName: string): string {
  const cleaned = displayName.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return '??';
  }
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0]?.[0] ?? '';
    const second = parts[1]?.[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function truncateText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  if (maxLength <= 3) {
    return trimmed.slice(0, maxLength);
  }
  return `${trimmed.slice(0, maxLength - 3).trimEnd()}...`;
}

export interface BoundedParticipantsResult {
  visible: PublicBillParticipant[];
  overflowCount: number;
  totalCount: number;
  paidCount: number;
}

export function boundParticipants(
  participants: readonly PublicBillParticipant[],
  maxRows: number = MAX_CARD_PARTICIPANTS,
): BoundedParticipantsResult {
  const limit = Math.max(1, maxRows);
  const visible = participants.slice(0, limit);
  const overflowCount = Math.max(0, participants.length - visible.length);
  const paidCount = participants.reduce((acc, p) => acc + (p.is_paid ? 1 : 0), 0);
  return {
    visible,
    overflowCount,
    totalCount: participants.length,
    paidCount,
  };
}

export interface SafePayoutDisplay {
  enabled: boolean;
  methods: PublicBillPayoutMethod[];
  qrisAvailable: boolean;
}

/**
 * Enforces strict payout redaction: whenever payout.enabled is false,
 * all payment methods and QRIS cues are stripped before rendering.
 */
export function getVisiblePayout(payout: PublicBillProjection['payout']): SafePayoutDisplay {
  if (!payout.enabled) {
    return {
      enabled: false,
      methods: [],
      qrisAvailable: false,
    };
  }

  const displayableMethods = payout.methods
    .filter((method) => method.type === 'bank' || method.type === 'ewallet')
    .filter((method) => Boolean(method.provider || method.account_number || method.account_name))
    .slice(0, MAX_CARD_PAYOUT_METHODS);

  if (displayableMethods.length === 0 && !payout.qris_available) {
    return {
      enabled: false,
      methods: [],
      qrisAvailable: false,
    };
  }

  return {
    enabled: true,
    methods: displayableMethods,
    qrisAvailable: payout.qris_available,
  };
}

export function prefersJsonResponse(acceptHeader: string | null): boolean {
  if (!acceptHeader) {
    return false;
  }
  const normalized = acceptHeader.toLowerCase();
  return normalized.includes('application/json') && !normalized.includes('image/');
}

/**
 * Redacts raw share tokens so they never appear in logs or error diagnostics.
 */
export function redactToken(rawToken?: string | null): string {
  if (!rawToken) {
    return '[missing-token]';
  }
  return '[redacted-token]';
}

export function redactTokenFromText(text: string, rawToken?: string | null): string {
  if (!rawToken || rawToken.length < 4) {
    return text;
  }
  const encoded = encodeURIComponent(rawToken);
  return text.split(rawToken).join('[redacted]').split(encoded).join('[redacted]');
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BillOgMetadata {
  documentTitle: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogType: 'website';
  twitterCard: 'summary_large_image';
  canonicalUrl: string;
}

export function normalizeOrigin(origin: string): string {
  return origin.replace(/\/+$/, '');
}

export function buildBillOgMetadata(params: {
  origin: string;
  token: string | null;
  projection: PublicBillProjection | null;
}): BillOgMetadata {
  const origin = normalizeOrigin(params.origin);
  const safeTokenSegment = params.token ? encodeURIComponent(params.token) : 'unavailable';
  const canonicalUrl = `${origin}/bill/${safeTokenSegment}`;
  const ogImage = `${origin}/api/bill-card/${safeTokenSegment}`;

  if (!params.projection) {
    return {
      documentTitle: 'Shared Bill | saveyourupiah',
      ogTitle: 'Shared Bill • saveyourupiah',
      ogDescription: 'Read-only split bill summary on saveyourupiah. No login needed.',
      ogImage,
      ogType: 'website',
      twitterCard: 'summary_large_image',
      canonicalUrl,
    };
  }

  const { bill, participants } = params.projection;
  const count = participants.length;
  const peopleLabel = count === 1 ? '1 person' : `${count} people`;
  const formattedTotal = formatRupiah(bill.grand_total);

  return {
    documentTitle: `${bill.title} | saveyourupiah`,
    ogTitle: `${bill.title} • saveyourupiah`,
    ogDescription: `Total ${formattedTotal} split across ${peopleLabel}. Read-only bill breakdown on saveyourupiah.`,
    ogImage,
    ogType: 'website',
    twitterCard: 'summary_large_image',
    canonicalUrl,
  };
}

export function renderOgMetaTags(meta: BillOgMetadata): string {
  const title = escapeHtmlAttribute(meta.documentTitle);
  const ogTitle = escapeHtmlAttribute(meta.ogTitle);
  const ogDescription = escapeHtmlAttribute(meta.ogDescription);
  const ogImage = escapeHtmlAttribute(meta.ogImage);
  const canonicalUrl = escapeHtmlAttribute(meta.canonicalUrl);

  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${ogDescription}" />`,
    `<meta property="og:title" content="${ogTitle}" />`,
    `<meta property="og:description" content="${ogDescription}" />`,
    `<meta property="og:image" content="${ogImage}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:type" content="${meta.ogType}" />`,
    `<meta property="og:url" content="${canonicalUrl}" />`,
    `<meta name="twitter:card" content="${meta.twitterCard}" />`,
    `<meta name="twitter:title" content="${ogTitle}" />`,
    `<meta name="twitter:description" content="${ogDescription}" />`,
    `<meta name="twitter:image" content="${ogImage}" />`,
    `<link rel="canonical" href="${canonicalUrl}" />`,
  ].join('\n    ');
}

export function injectOgMetadataIntoHtml(html: string, meta: BillOgMetadata): string {
  const tags = renderOgMetaTags(meta);
  const cleanedHtml = html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\s+[^>]*property=["']og:[^"']*["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+[^>]*name=["']twitter:[^"']*["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*\/?>/gi, '')
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>/gi, '');

  if (/<\/head>/i.test(cleanedHtml)) {
    return cleanedHtml.replace(/<\/head>/i, `    ${tags}\n  </head>`);
  }

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
    <meta name="theme-color" content="${BILL_CARD_TOKENS.canvas}" />
    ${tags}
  </head>
  <body style="background-color:${BILL_CARD_TOKENS.canvas};color:${BILL_CARD_TOKENS.textPrimary};margin:0;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">
    <main style="max-width:560px;margin:48px auto;padding:24px;">
      <h1>${escapeHtmlAttribute(meta.ogTitle)}</h1>
      <p>${escapeHtmlAttribute(meta.ogDescription)}</p>
    </main>
  </body>
</html>`;
}
