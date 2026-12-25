import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BILL_OG_HTML_HEADERS,
  buildBillOgMetadata,
  extractTokenFromBillPageUrl,
  injectOgMetadataIntoHtml,
} from './_lib/billCardHelpers.js';
import {
  fetchPublicBillByTokenFromRpc,
  PublicBillFetchResult,
} from './_lib/publicBillClient.js';
import {
  buildHashedRateLimitKey,
  getClientIpFromRequest,
  publicBillRateLimiter,
} from './_lib/rateLimit.js';

function resolveRequestOrigin(request: Request): string {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();

  if (forwardedHost) {
    const proto =
      forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';
    return `${proto}://${forwardedHost}`;
  }

  try {
    return new URL(request.url).origin;
  } catch {
    return 'https://saveyourupiah.vercel.app';
  }
}

async function loadExpoBillHtmlShell(origin: string): Promise<string> {
  const candidatePaths = [
    path.join(process.cwd(), 'dist', 'bill', '[token].html'),
    path.join(process.cwd(), 'dist', 'index.html'),
  ];

  for (const filePath of candidatePaths) {
    try {
      const content = await readFile(filePath, 'utf8');
      if (content.includes('</head>')) {
        return content;
      }
    } catch {
      // Try next fallback candidate
    }
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3_000);
    try {
      const response = await fetch(`${origin.replace(/\/+$/, '')}/index.html`, {
        headers: { Accept: 'text/html' },
        signal: controller.signal,
      });
      if (response.ok) {
        const html = await response.text();
        if (html.includes('</head>')) {
          return html;
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    // Fall back to minimal HTML shell below
  }

  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /></head><body></body></html>';
}

export async function GET(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const origin = resolveRequestOrigin(request);
  const token = extractTokenFromBillPageUrl(request.url);

  try {
    const clientIp = getClientIpFromRequest(request);
    const rateKey = await buildHashedRateLimitKey('bill-og', clientIp, token);
    const rate = publicBillRateLimiter.check(rateKey);

    if (!rate.allowed) {
      const fallbackMeta = buildBillOgMetadata({ origin, token: null, projection: null });
      const html = injectOgMetadataIntoHtml('', fallbackMeta);
      return new Response(html, {
        status: 429,
        headers: {
          ...BILL_OG_HTML_HEADERS,
          'Retry-After': String(rate.retryAfterSeconds),
        },
      });
    }

    const [rpcResult, shellHtml] = await Promise.all([
      fetchPublicBillByTokenFromRpc(token),
      loadExpoBillHtmlShell(origin),
    ]);

    if (rpcResult.ok) {
      const meta = buildBillOgMetadata({
        origin,
        token,
        projection: rpcResult.data,
      });
      const html = injectOgMetadataIntoHtml(shellHtml, meta);
      return new Response(html, {
        status: 200,
        headers: BILL_OG_HTML_HEADERS,
      });
    }

    const failure = rpcResult as Extract<PublicBillFetchResult, { ok: false }>;

    if (failure.reason === 'upstream_error') {
      console.error('[bill-og] upstream_unavailable', {
        requestId,
        statusClass: failure.statusClass,
      });
    }

    const fallbackMeta = buildBillOgMetadata({
      origin,
      token,
      projection: null,
    });
    const html = injectOgMetadataIntoHtml(shellHtml, fallbackMeta);

    return new Response(html, {
      status: failure.reason === 'not_found' ? 404 : 503,
      headers: BILL_OG_HTML_HEADERS,
    });
  } catch {
    console.error('[bill-og] handler_error', { requestId });
    const fallbackMeta = buildBillOgMetadata({ origin, token: null, projection: null });
    const html = injectOgMetadataIntoHtml('', fallbackMeta);
    return new Response(html, {
      status: 500,
      headers: BILL_OG_HTML_HEADERS,
    });
  }
}
