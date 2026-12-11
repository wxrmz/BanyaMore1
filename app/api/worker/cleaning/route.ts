import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/adminAuth';
import { listCleaningHistory, listCleaningTasks } from '@/lib/cleaning';
import { refreshWorkerDataIfStale, workerPollStatus } from '@/lib/jobs/workerJobs';
import { workWindow } from '@/lib/workerRecords';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Today's cleaning tasks (cleaning workers, owner/director, admin). Times and statuses only. */
export async function GET(request: Request) {
  const guard = await requireSession(request, { roles: ['owner', 'admin'], permission: 'cleaning' });
  if (guard.response) return guard.response;

  const search = new URL(request.url).searchParams;
  if (search.get('view') === 'history') {
    const history = await listCleaningHistory(search.get('bath') ?? undefined);
    return NextResponse.json({ ok: true, history: history.slice(0, 250) });
  }
  refreshWorkerDataIfStale();
  const { tasks, syncedAt } = await listCleaningTasks(workWindow(Date.now()));
  return NextResponse.json({ ok: true, tasks, syncedAt, failing: workerPollStatus().failing });
}
