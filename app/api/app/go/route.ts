import { getClientRateLimitKey } from '@/lib/clientIp';
import { createRateLimiter } from '@/lib/rateLimit';
import { findClientNotification, recordClick, sanitizeRedirectPath, verifiedClickRef } from '@/lib/clientNotifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const clickLimit = createRateLimiter({ limit: 30, windowMs: 60_000 });

/** Notification click: counts it (verified recipients only), then redirects to the notification's same-origin path. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const nid = (url.searchParams.get('n') ?? '').slice(0, 64);
  const ref = url.searchParams.get('s');
  let target = '/app';
  const entry = nid ? await findClientNotification(nid) : null;
  if (entry) {
    target = sanitizeRedirectPath(entry.url);
    // Counted only for a signed link of an existing recipient; anything else still redirects.
    const verified = await verifiedClickRef(nid, ref).catch(() => null);
    if (verified && clickLimit(getClientRateLimitKey(request)) === 0) await recordClick(nid, verified).catch(() => undefined);
  }
  // Relative Location: stays on whatever public origin the visitor used (behind the proxy).
  return new Response(null, { status: 303, headers: { Location: target, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
