import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/adminAuth';
import { scheduleRecords, scheduleText } from '@/lib/yclientsJournal';
import { vladivostokDate } from '@/lib/vladivostokTime';

export async function GET(request: Request) {
  const guard = await requireSession(request, { roles: [], permission: 'schedule' });
  if (guard.response) return guard.response;
  const date = vladivostokDate();
  try {
    const records = await scheduleRecords(date, true);
    return NextResponse.json({ ok: true, date, free: scheduleText(records, date, 'free'), busy: scheduleText(records, date, 'busy') });
  } catch {
    return NextResponse.json({ ok: false, message: 'Расписание временно недоступно.' }, { status: 502 });
  }
}
