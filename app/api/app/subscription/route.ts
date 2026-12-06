import { appJson, guardPublic, readBody } from '@/lib/clientApi';
import { deleteSubscriber, saveSubscriber, SubscriberInputError, toView, touchSubscriber } from '@/lib/clientSubscribers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The device's own settings. The secret id travels in a header, never in the URL. */
export async function GET(request: Request) {
  const blocked = guardPublic(request);
  if (blocked) return blocked;
  const subscriber = await touchSubscriber(request.headers.get('x-subscriber-id') ?? '');
  if (!subscriber) return appJson({ ok: false, message: 'Подписка не найдена.' }, 404);
  return appJson({ ok: true, subscriber: toView(subscriber) });
}

/** Create (no id) or update (id) the subscription. */
export async function POST(request: Request) {
  const blocked = guardPublic(request, { mutating: true });
  if (blocked) return blocked;
  const parsed = await readBody(request);
  if ('response' in parsed) return parsed.response;
  try {
    const { id, view } = await saveSubscriber(parsed.body);
    return appJson({ ok: true, id, subscriber: view });
  } catch (error) {
    if (error instanceof SubscriberInputError) return appJson({ ok: false, message: error.message }, 400);
    console.error('Client subscription save failed.');
    return appJson({ ok: false, message: 'Не удалось сохранить.' }, 500);
  }
}

/** Full unsubscribe: deletes the record and its consents. */
export async function DELETE(request: Request) {
  const blocked = guardPublic(request, { mutating: true });
  if (blocked) return blocked;
  const parsed = await readBody(request);
  if ('response' in parsed) return parsed.response;
  await deleteSubscriber(typeof parsed.body.id === 'string' ? parsed.body.id : '');
  return appJson({ ok: true });
}
