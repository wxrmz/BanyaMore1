import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/adminAuth';
import { refreshWorkerDataIfStale, workerPollStatus } from '@/lib/jobs/workerJobs';
import { listKitchenFeed } from '@/lib/kitchen';
import { workWindow } from '@/lib/workerRecords';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Kitchen order feed: ?day=today|yesterday. Dishes and quantities only, no money. */
export async function GET(request: Request) {
  const guard = await requireSession(request, { roles: ['owner'], permission: 'kitchen' });
  if (guard.response) return guard.response;

  const day = new URL(request.url).searchParams.get('day') === 'yesterday' ? 'yesterday' : 'today';
  const { workDate: date } = workWindow(Date.now() - (day === 'yesterday' ? 24 * 60 * 60 * 1000 : 0));
  refreshWorkerDataIfStale();
  const orders = await listKitchenFeed(date);
  return NextResponse.json({ ok: true, day, date, orders, failing: workerPollStatus().failing });
}
