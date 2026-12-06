import { requireSession } from '@/lib/adminAuth';
import { appJson } from '@/lib/clientApi';
import { cancelScheduled } from '@/lib/clientNotifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

/** Cancels a scheduled notification (only while it is still «scheduled»). */
export async function DELETE(request: Request, { params }: Context) {
  const guard = await requireSession(request, { roles: ['owner'] });
  if (guard.response) return guard.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !(await cancelScheduled(id))) {
    return appJson({ ok: false, message: 'Уведомление уже отправлено или не найдено.' }, 409);
  }
  return appJson({ ok: true });
}
