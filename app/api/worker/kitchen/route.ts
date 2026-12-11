import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/adminAuth';
import { refreshWorkerDataIfStale, workerPollStatus } from '@/lib/jobs/workerJobs';
import { applyKitchenAction, listKitchenFeed, listKitchenHistory } from '@/lib/kitchen';
import { readBody } from '@/lib/clientApi';
import { notifyWorkers } from '@/lib/workerPush';
import { workWindow } from '@/lib/workerRecords';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Kitchen order feed: ?day=today|yesterday. Dishes and quantities only, no money. */
export async function GET(request: Request) {
  const guard = await requireSession(request, { roles: ['owner', 'admin'], permission: 'kitchen' });
  if (guard.response) return guard.response;

  const search = new URL(request.url).searchParams;
  if (search.get('view') === 'history') return NextResponse.json({ ok: true, orders: await listKitchenHistory() });
  const day = search.get('day') === 'yesterday' ? 'yesterday' : 'today';
  const { workDate: date } = workWindow(Date.now() - (day === 'yesterday' ? 24 * 60 * 60 * 1000 : 0));
  refreshWorkerDataIfStale();
  const orders = await listKitchenFeed(date);
  return NextResponse.json({ ok: true, day, date, orders, failing: workerPollStatus().failing });
}


export async function POST(request: Request) {
  const guard = await requireSession(request, { roles: ['owner', 'admin'], permission: 'kitchen' });
  if (guard.response) return guard.response;
  const parsed = await readBody(request);
  if ('response' in parsed) return parsed.response;
  const { id, action, text } = parsed.body;
  const details = typeof text === 'string' ? text.trim() : '';
  if (typeof id !== 'string' || !/^\d{1,15}-v\d{1,9}$/.test(id) || (action !== 'start' && action !== 'done' && action !== 'problem')
    || (action === 'problem' && (!details || details.length > 300))) {
    return NextResponse.json({ ok: false, message: 'Проверьте действие и описание проблемы.' }, { status: 400 });
  }
  const result = await applyKitchenAction(id, action, details, guard.session.name || guard.session.login);
  if (!result) return NextResponse.json({ ok: false, message: 'Заказ изменился. Обновите экран.' }, { status: 409 });
  if (result.event?.action === 'problem') {
    await notifyWorkers('admins', { title: `Проблема на кухне · ${result.order.bathTitle}`, body: 'Откройте карточку заказа.',
      url: `/worker?tab=kitchen&task=${encodeURIComponent(id)}`, tag: `kitchen-issue-${id}` },
    `kitchen-problem:${id}:${result.event.at}`).catch(() => undefined);
  }
  return NextResponse.json({ ok: true, order: result.order });
}
