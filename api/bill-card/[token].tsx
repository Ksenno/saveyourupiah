import React from 'react';
import { ImageResponse } from '@vercel/og';
import {
  BILL_CARD_PNG_HEADERS,
  BILL_CARD_TOKENS,
  boundParticipants,
  extractTokenFromBillCardUrl,
  formatBillDateUtc,
  formatRupiah,
  formatSplitModeLabel,
  getParticipantInitials,
  getVisiblePayout,
  NO_STORE_JSON_HEADERS,
  NO_STORE_PNG_HEADERS,
  prefersJsonResponse,
  PublicBillProjection,
  truncateText,
} from '../_lib/billCardHelpers';
import { fetchPublicBillByTokenFromRpc } from '../_lib/publicBillClient';
import {
  buildHashedRateLimitKey,
  getClientIpFromRequest,
  publicBillRateLimiter,
} from '../_lib/rateLimit';

export const config = {
  runtime: 'edge',
};

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 630;

function createPngResponse(
  element: React.ReactElement,
  status: number,
  headers: Record<string, string>,
): Response {
  const imageResponse = new ImageResponse(element, {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    status,
  });

  const finalHeaders = new Headers(imageResponse.headers);
  for (const [key, value] of Object.entries(headers)) {
    finalHeaders.set(key, value);
  }

  return new Response(imageResponse.body, {
    status,
    headers: finalHeaders,
  });
}

function renderStatusFallbackCard(params: {
  badge: string;
  title: string;
  subtitle: string;
  footer: string;
}): React.ReactElement {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: BILL_CARD_TOKENS.canvas,
        padding: '48px',
        fontFamily: 'sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div
          style={{
            display: 'flex',
            backgroundColor: BILL_CARD_TOKENS.lime,
            color: BILL_CARD_TOKENS.textOnLime,
            padding: '10px 18px',
            borderRadius: '999px',
            fontSize: '16px',
            fontWeight: 700,
            letterSpacing: '1.2px',
          }}
        >
          SAVEYOURUPIAH
        </div>
        <div
          style={{
            display: 'flex',
            backgroundColor: BILL_CARD_TOKENS.surface,
            border: `1px solid ${BILL_CARD_TOKENS.border}`,
            color: BILL_CARD_TOKENS.sky,
            padding: '8px 16px',
            borderRadius: '999px',
            fontSize: '15px',
            fontWeight: 600,
          }}
        >
          {params.badge}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          backgroundColor: BILL_CARD_TOKENS.surface,
          border: `1px solid ${BILL_CARD_TOKENS.border}`,
          borderRadius: '20px',
          padding: '40px',
        }}
      >
        <div
          style={{
            display: 'flex',
            fontSize: '42px',
            fontWeight: 700,
            color: BILL_CARD_TOKENS.textPrimary,
          }}
        >
          {params.title}
        </div>
        <div
          style={{
            display: 'flex',
            fontSize: '22px',
            fontWeight: 400,
            color: BILL_CARD_TOKENS.textSecondary,
            lineHeight: 1.4,
          }}
        >
          {params.subtitle}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '16px',
          color: BILL_CARD_TOKENS.textSecondary,
        }}
      >
        <div style={{ display: 'flex' }}>{params.footer}</div>
        <div style={{ display: 'flex', color: BILL_CARD_TOKENS.sky, fontWeight: 600 }}>
          Read-Only Split Logbook
        </div>
      </div>
    </div>
  );
}

function renderPublicBillCard(projection: PublicBillProjection): React.ReactElement {
  const { bill } = projection;
  const bounded = boundParticipants(projection.participants);
  const visiblePayout = getVisiblePayout(projection.payout);
  const formattedDate = formatBillDateUtc(bill.created_at);
  const splitModeLabel = formatSplitModeLabel(bill.split_mode);
  const metaLine = formattedDate ? `${formattedDate} • ${splitModeLabel}` : splitModeLabel;

  const adjustmentParts: string[] = [`Subtotal ${formatRupiah(bill.subtotal)}`];
  if (bill.tax_amount !== '0') {
    adjustmentParts.push(`Tax ${formatRupiah(bill.tax_amount)}`);
  }
  if (bill.service_amount !== '0') {
    adjustmentParts.push(`Service ${formatRupiah(bill.service_amount)}`);
  }
  if (bill.discount_amount !== '0') {
    adjustmentParts.push(`Discount -${formatRupiah(bill.discount_amount)}`);
  }

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'row',
        gap: '24px',
        padding: '32px',
        backgroundColor: BILL_CARD_TOKENS.canvas,
        fontFamily: 'sans-serif',
      }}
    >
      {/* Left Focal Column: Lemon Lime #E8FF40 with dark ink (#111A14 / #203627) */}
      <div
        style={{
          width: '420px',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: BILL_CARD_TOKENS.lime,
          borderRadius: '20px',
          padding: '32px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div
            style={{
              display: 'flex',
              fontSize: '14px',
              fontWeight: 700,
              letterSpacing: '1.5px',
              color: BILL_CARD_TOKENS.textOnLimeMuted,
            }}
          >
            SAVEYOURUPIAH
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: '36px',
              fontWeight: 700,
              lineHeight: 1.15,
              color: BILL_CARD_TOKENS.textOnLime,
            }}
          >
            {truncateText(bill.title, 44)}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: '16px',
              fontWeight: 600,
              color: BILL_CARD_TOKENS.textOnLimeMuted,
            }}
          >
            {metaLine}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div
              style={{
                display: 'flex',
                fontSize: '13px',
                fontWeight: 700,
                letterSpacing: '1.2px',
                color: BILL_CARD_TOKENS.textOnLimeMuted,
              }}
            >
              GRAND TOTAL
            </div>
            <div
              style={{
                display: 'flex',
                fontSize: '44px',
                fontWeight: 700,
                lineHeight: 1.1,
                color: BILL_CARD_TOKENS.textOnLime,
              }}
            >
              {formatRupiah(bill.grand_total)}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              fontSize: '13px',
              fontWeight: 600,
              color: BILL_CARD_TOKENS.textOnLimeMuted,
            }}
          >
            {adjustmentParts.join(' • ')}
          </div>

          <div
            style={{
              display: 'flex',
              alignSelf: 'flex-start',
              backgroundColor: BILL_CARD_TOKENS.surface,
              color: BILL_CARD_TOKENS.textPrimary,
              borderRadius: '999px',
              padding: '8px 14px',
              fontSize: '13px',
              fontWeight: 600,
            }}
          >
            Read-Only • No Login Needed
          </div>
        </div>
      </div>

      {/* Right Breakdown Card: Matte Dark Forest #203627 */}
      <div
        style={{
          flex: 1,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: BILL_CARD_TOKENS.surface,
          border: `1px solid ${BILL_CARD_TOKENS.border}`,
          borderRadius: '20px',
          padding: '26px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                fontSize: '13px',
                fontWeight: 700,
                letterSpacing: '1.2px',
                color: BILL_CARD_TOKENS.textSecondary,
              }}
            >
              SPLIT BREAKDOWN
            </div>
            <div
              style={{
                display: 'flex',
                backgroundColor: BILL_CARD_TOKENS.sky,
                color: BILL_CARD_TOKENS.textOnSky,
                borderRadius: '999px',
                padding: '5px 12px',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              {`${bounded.paidCount}/${bounded.totalCount} Paid`}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {bounded.visible.map((participant, index) => (
              <div
                key={`${participant.display_name}-${index}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: BILL_CARD_TOKENS.surfaceSecondary,
                  border: `1px solid ${BILL_CARD_TOKENS.border}`,
                  borderRadius: '12px',
                  padding: '9px 14px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '34px',
                      height: '34px',
                      borderRadius: '999px',
                      backgroundColor: BILL_CARD_TOKENS.canvas,
                      border: `1px solid ${BILL_CARD_TOKENS.border}`,
                      color: BILL_CARD_TOKENS.textPrimary,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '13px',
                      fontWeight: 700,
                    }}
                  >
                    {getParticipantInitials(participant.display_name)}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <div
                      style={{
                        display: 'flex',
                        fontSize: '16px',
                        fontWeight: 600,
                        color: BILL_CARD_TOKENS.textPrimary,
                      }}
                    >
                      {truncateText(participant.display_name, 24)}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        fontSize: '12px',
                        color: BILL_CARD_TOKENS.textSecondary,
                      }}
                    >
                      {participant.item_count === 1 ? '1 item' : `${participant.item_count} items`}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: participant.is_paid
                        ? BILL_CARD_TOKENS.sky
                        : BILL_CARD_TOKENS.textSecondary,
                    }}
                  >
                    {participant.is_paid ? 'Paid' : 'Unpaid'}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '17px',
                      fontWeight: 700,
                      color: BILL_CARD_TOKENS.textPrimary,
                    }}
                  >
                    {formatRupiah(participant.calculated_total)}
                  </div>
                </div>
              </div>
            ))}

            {bounded.overflowCount > 0 ? (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  paddingRight: '6px',
                  fontSize: '14px',
                  fontWeight: 600,
                  color: BILL_CARD_TOKENS.sky,
                }}
              >
                {`+${bounded.overflowCount} more`}
              </div>
            ) : null}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {visiblePayout.enabled ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                backgroundColor: BILL_CARD_TOKENS.surfaceSecondary,
                border: `1px solid ${BILL_CARD_TOKENS.border}`,
                borderRadius: '12px',
                padding: '10px 14px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    fontSize: '11px',
                    fontWeight: 700,
                    letterSpacing: '1px',
                    color: BILL_CARD_TOKENS.textSecondary,
                  }}
                >
                  PAYMENT DESTINATION
                </div>
                {visiblePayout.qrisAvailable ? (
                  <div
                    style={{
                      display: 'flex',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: BILL_CARD_TOKENS.sky,
                    }}
                  >
                    QRIS available on web
                  </div>
                ) : null}
              </div>

              {visiblePayout.methods.map((method, idx) => {
                const label = [method.provider, method.account_number].filter(Boolean).join(' • ');
                return (
                  <div
                    key={`${method.type}-${idx}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '14px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        fontWeight: 600,
                        color: BILL_CARD_TOKENS.textPrimary,
                      }}
                    >
                      {truncateText(label || method.type.toUpperCase(), 38)}
                    </div>
                    {method.account_name ? (
                      <div
                        style={{
                          display: 'flex',
                          fontSize: '13px',
                          color: BILL_CARD_TOKENS.textSecondary,
                        }}
                      >
                        {truncateText(method.account_name, 26)}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '12px',
              color: BILL_CARD_TOKENS.textSecondary,
            }}
          >
            <div style={{ display: 'flex' }}>Non-custodial split logbook</div>
            <div style={{ display: 'flex', color: BILL_CARD_TOKENS.sky, fontWeight: 600 }}>
              {`${projection.items.length} ${projection.items.length === 1 ? 'item' : 'items'} recorded`}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export async function GET(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const wantsJson = prefersJsonResponse(request.headers.get('accept'));
  const token = extractTokenFromBillCardUrl(request.url);

  try {
    const clientIp = getClientIpFromRequest(request);
    const rateKey = await buildHashedRateLimitKey('bill-card', clientIp, token);
    const rate = publicBillRateLimiter.check(rateKey);

    if (!rate.allowed) {
      if (wantsJson) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'RATE_LIMITED',
              message: 'Too many requests. Try again shortly.',
            },
          }),
          {
            status: 429,
            headers: {
              ...NO_STORE_JSON_HEADERS,
              'Retry-After': String(rate.retryAfterSeconds),
            },
          },
        );
      }

      return createPngResponse(
        renderStatusFallbackCard({
          badge: 'Rate Limited',
          title: 'Too Many Requests',
          subtitle: 'Please wait a moment before requesting this bill card again.',
          footer: `Request ID: ${requestId}`,
        }),
        429,
        {
          ...NO_STORE_PNG_HEADERS,
          'Retry-After': String(rate.retryAfterSeconds),
        },
      );
    }

    const result = await fetchPublicBillByTokenFromRpc(token);

    if (!result.ok) {
      if (result.reason === 'not_found') {
        if (wantsJson) {
          return new Response(
            JSON.stringify({
              error: {
                code: 'BILL_NOT_FOUND',
                message: 'Bill not found or link revoked.',
              },
            }),
            {
              status: 404,
              headers: NO_STORE_JSON_HEADERS,
            },
          );
        }

        return createPngResponse(
          renderStatusFallbackCard({
            badge: 'Unavailable',
            title: 'Bill Unavailable',
            subtitle: 'This bill link is invalid or has been revoked by the host.',
            footer: 'saveyourupiah',
          }),
          404,
          NO_STORE_PNG_HEADERS,
        );
      }

      console.error('[bill-card] upstream_unavailable', {
        requestId,
        statusClass: result.statusClass,
      });

      return createPngResponse(
        renderStatusFallbackCard({
          badge: 'Temporarily Unavailable',
          title: 'Unable to Load Bill Card',
          subtitle: 'The bill service is temporarily unavailable. Please try again shortly.',
          footer: `Request ID: ${requestId}`,
        }),
        503,
        NO_STORE_PNG_HEADERS,
      );
    }

    return createPngResponse(renderPublicBillCard(result.data), 200, BILL_CARD_PNG_HEADERS);
  } catch {
    console.error('[bill-card] render_error', { requestId });

    try {
      return createPngResponse(
        renderStatusFallbackCard({
          badge: 'Render Error',
          title: 'Bill Card Unavailable',
          subtitle: 'An unexpected error occurred while rendering this bill card.',
          footer: `Request ID: ${requestId}`,
        }),
        500,
        NO_STORE_PNG_HEADERS,
      );
    } catch {
      return new Response('Internal server error', {
        status: 500,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      });
    }
  }
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    return new Response(
      JSON.stringify({
        error: {
          code: 'METHOD_NOT_ALLOWED',
          message: 'Only GET requests are supported.',
        },
      }),
      {
        status: 405,
        headers: {
          ...NO_STORE_JSON_HEADERS,
          Allow: 'GET',
        },
      },
    );
  }
  return GET(request);
}
