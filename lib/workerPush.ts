import { adminAccountLogins } from './adminAuth.ts';
import type { WorkerPermissions } from './adminRoles.ts';
import { logNotification, wasSent } from './notificationLog.ts';
import { isValidSubscription, sendPush, type PushOptions, type PushPayload, type PushSubscriptionJSON } from './push.ts';
import { readJson, updateJson } from './jsonStore.ts';
import { listWorkers } from './workers.ts';

/** Push subscriptions of workers: data/worker-push.json. */
export type WorkerPushRecord = {
  workerId: string;
  subscription: PushSubscriptionJSON;
  createdAt: string;
  userAgent: string;
};

const FILE = 'worker-push.json';
const MAX_PER_WORKER = 10;
const MAX_TOTAL = 2_000;

export async function subscribeWorker(workerId: string, sub: PushSubscriptionJSON, ua: string | null | undefined): Promise<void> {
  if (!isValidSubscription(sub)) throw new Error('Invalid push subscription.');
  const record: WorkerPushRecord = {
    workerId,
    subscription: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
    createdAt: new Date().toISOString(),
    userAgent: (ua ?? '').slice(0, 200),
  };

  await updateJson<WorkerPushRecord[]>(FILE, [], (list) => {
    const kept = (Array.isArray(list) ? list : []).filter((item) => item.subscription?.endpoint !== sub.endpoint);
    kept.push(record);
    // Oldest go first when a worker (or everyone) is over the cap.
    const own = kept.filter((item) => item.workerId === workerId);
    const drop = new Set(own.slice(0, Math.max(0, own.length - MAX_PER_WORKER)));
    const next = kept.filter((item) => !drop.has(item)).slice(-MAX_TOTAL);
    list.splice(0, list.length, ...next);
  });
}

/** Drops every subscription of a worker (called when the worker is disabled, deleted or re-passworded). */
export async function removeWorkerSubscriptions(workerId: string): Promise<void> {
  await updateJson<WorkerPushRecord[]>(FILE, [], (list) => {
    const next = (Array.isArray(list) ? list : []).filter((item) => item.workerId !== workerId);
    list.splice(0, list.length, ...next);
  });
}

/** Removes only the caller's own subscription with this endpoint. */
export async function unsubscribeWorker(endpoint: string, workerId: string): Promise<void> {
  if (typeof endpoint !== 'string' || !endpoint) return;
  await updateJson<WorkerPushRecord[]>(FILE, [], (list) => {
    const next = (Array.isArray(list) ? list : []).filter(
      (item) => item.subscription?.endpoint !== endpoint || item.workerId !== workerId,
    );
    list.splice(0, list.length, ...next);
  });
}

/**
 * Sends to every enabled worker with the permission. Skips if dedupeKey was already sent,
 * removes gone subscriptions (and those of deleted workers), logs to the notification journal.
 */
export async function notifyWorkers(
  permission: keyof WorkerPermissions | 'all' | 'admins',
  payload: PushPayload,
  dedupeKey?: string,
  options: PushOptions & { source?: 'auto' | 'manual' | 'scheduled'; workerIds?: string[] } = {},
): Promise<{ skipped: boolean; sent: number; failed: number }> {
  if (dedupeKey && (await wasSent(dedupeKey))) return { skipped: true, sent: 0, failed: 0 };

  const workers = await listWorkers();
  const admins = adminAccountLogins().map((login) => `admin:${login}`);
  const existing = new Set([...workers.map((worker) => worker.id), ...admins]);
  const recipients = new Set(permission === 'admins' ? admins : workers.filter((worker) => !worker.disabled
    && (permission === 'all' || worker.permissions[permission])
    && (!options.workerIds || options.workerIds.includes(worker.id))).map((worker) => worker.id));
  const records = await readJson<WorkerPushRecord[]>(FILE, []);
  const targets = (Array.isArray(records) ? records : []).filter((item) => recipients.has(item.workerId));

  const results = await sendPush(targets.map((item) => item.subscription), payload, options);
  const remove = new Set(results.filter((result) => result.gone).map((result) => result.endpoint));
  const orphaned = (Array.isArray(records) ? records : []).some((item) => !existing.has(item.workerId));

  if (remove.size || orphaned) {
    await updateJson<WorkerPushRecord[]>(FILE, [], (list) => {
      const next = (Array.isArray(list) ? list : []).filter(
        (item) => existing.has(item.workerId) && !remove.has(item.subscription?.endpoint),
      );
      list.splice(0, list.length, ...next);
    });
  }

  const sent = results.filter((result) => result.ok).length;
  const failed = results.length - sent;
  await logNotification({
    audience: 'worker',
    channel: 'push',
    category: permission,
    title: payload.title,
    body: payload.body,
    url: payload.url,
    dedupeKey,
    sent,
    failed,
    source: options.source ?? 'auto',
  });
  return { skipped: false, sent, failed };
}
