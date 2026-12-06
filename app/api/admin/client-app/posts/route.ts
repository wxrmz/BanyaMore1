import { requireSession } from '@/lib/adminAuth';
import { appJson, readBody } from '@/lib/clientApi';
import { createPost, listPosts, PostInputError } from '@/lib/clientContent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const guard = await requireSession(request, { roles: ['owner'] });
  if (guard.response) return guard.response;
  return appJson({ ok: true, posts: await listPosts() });
}

export async function POST(request: Request) {
  const guard = await requireSession(request, { roles: ['owner'] });
  if (guard.response) return guard.response;
  const parsed = await readBody(request);
  if ('response' in parsed) return parsed.response;
  try {
    return appJson({ ok: true, post: await createPost(parsed.body) }, 201);
  } catch (error) {
    if (error instanceof PostInputError) return appJson({ ok: false, message: error.message }, 400);
    console.error('Client post create failed.');
    return appJson({ ok: false, message: 'Не удалось сохранить.' }, 500);
  }
}
