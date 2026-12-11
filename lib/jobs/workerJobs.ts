import {
  cleaningNotifications,
  computeCleaningTasks,
  getCleaningSettings,
  reconcileCleaning,
  updateCleaningStore,
  type WorkerNotice,
} from '../cleaning.ts';
import { currentKitchenServiceIds } from '../yclientsReports.ts';
import { readKitchenComments } from '../kitchenComments.ts';
import { kitchenNotice, syncKitchen } from '../kitchen.ts';
import { registerJob } from '../scheduler.ts';
import { notifyWorkers } from '../workerPush.ts';
import { fetchWorkerRecords, workWindow } from '../workerRecords.ts';

const POLL_MS = 60_000;
const STALE_MS = 90_000;

type PollState = { firstRunDone: boolean; inFlight?: Promise<void>; lastAttempt: number; lastOk: number; lastError?: string };
const globalState = globalThis as typeof globalThis & { __banyaMoreWorkerPoll?: PollState };
const state: PollState = globalState.__banyaMoreWorkerPoll ?? { firstRunDone: false, lastAttempt: 0, lastOk: 0 };
globalState.__banyaMoreWorkerPoll = state;

async function send(permission: 'cleaning' | 'kitchen', notice: WorkerNotice, ttlSeconds: number) {
  try {
    const id = notice.tag.slice(permission.length + 1);
    const url = `/worker?tab=${permission}&task=${encodeURIComponent(id)}`;
    await notifyWorkers(permission, { title: notice.title, body: notice.body, url, tag: notice.tag }, notice.dedupeKey, {
      urgency: notice.urgency,
      ttlSeconds,
      source: 'auto',
    });
  } catch (error) {
    console.error(`[worker-poll] push failed (${permission}):`, error instanceof Error ? error.message : 'unknown error');
  }
}

/** One shared YCLIENTS fetch → cleaning tasks + kitchen diff → pushes. YCLIENTS down: skip, keep state. */
async function pollOnce(now = Date.now()) {
  state.lastAttempt = now;
  const window = workWindow(now);
  let records;
  try {
    records = await fetchWorkerRecords(window);
  } catch (error) {
    state.lastError = error instanceof Error ? error.message : 'YCLIENTS недоступен';
    console.error('[worker-poll] YCLIENTS unavailable, keeping previous state:', state.lastError);
    return;
  }

  const settings = await getCleaningSettings();
  const tasks = computeCleaningTasks(records, settings, window);
  const cleaningDue = await updateCleaningStore((store) => {
    const before = new Map(Object.entries(store.tasks).filter(([, entry]) => entry.bookingEnd >= window.from && entry.bookingEnd < window.to));
    const changed = new Set(reconcileCleaning(store, tasks, window, now));
    const updates: WorkerNotice[] = [];
    for (const [id, entry] of before) {
      if (store.tasks[id] || entry.status === 'done' || entry.bookingEnd <= now) continue;
      store.history ??= {};
      store.history[id] = {
        id, bathId: entry.bathId, bathTitle: entry.bathTitle, bookingEnd: entry.bookingEnd, status: 'cancelled',
        events: store.history[id]?.events ?? [], cancelledAt: new Date(now).toISOString(),
      };
      if (state.firstRunDone) updates.push({ dedupeKey: `cleaning:cancelled:${id}:${entry.bookingEnd}`,
        tag: `cleaning-${id}`, title: `Уборка отменена · ${entry.bathTitle}`, body: 'Запись удалена или перенесена в YCLIENTS.', urgency: 'normal' });
    }
    if (state.firstRunDone) {
      for (const [id, entry] of Object.entries(store.tasks)) {
        if (!before.has(id) && entry.bookingEnd >= window.from && entry.bookingEnd < window.to && entry.bookingEnd > now) {
          updates.push({ dedupeKey: `cleaning:new:${id}:${entry.bookingEnd}`, tag: `cleaning-${id}`, title: `Новая уборка · ${entry.bathTitle}`,
            body: 'В журнал добавлена задача по уборке.', urgency: 'normal' });
        }
      }
    }
    const current = Object.entries(store.tasks).filter(([, entry]) => entry.bookingEnd >= window.from && entry.bookingEnd < window.to);
    return [...updates, ...cleaningNotifications(current, changed, settings, now)];
  });

  const firstRun = !state.firstRunDone;
  const [comments, kitchenIds] = await Promise.all([readKitchenComments(), currentKitchenServiceIds().catch(() => new Set<number>())]);
  const kitchenEvents = await syncKitchen(records.map((record) => ({
    ...record, kitchen_comment: comments[String(record.id)],
    services: record.services?.map((service) => ({ ...service, is_kitchen: kitchenIds.has(Number(service.id)) })),
  })), window, now, firstRun);
  state.firstRunDone = true;
  state.lastOk = now;
  state.lastError = undefined;

  for (const event of kitchenEvents) {
    if (!event.silent) await send('kitchen', kitchenNotice(event), 2 * 60 * 60);
  }
  for (const notice of cleaningDue) await send('cleaning', notice, 30 * 60);
}

/** Runs a poll unless one is already running (job and API share it). */
export function runWorkerPoll(): Promise<void> {
  state.inFlight ??= pollOnce().finally(() => { state.inFlight = undefined; });
  return state.inFlight;
}

/** For the worker APIs: when the scheduler is off or late, refresh in the background. */
export function refreshWorkerDataIfStale() {
  if (Date.now() - state.lastAttempt > STALE_MS) void runWorkerPoll().catch(() => undefined);
}

/** Last successful YCLIENTS read, for "нет связи" hints in the UI. */
export const workerPollStatus = () => ({
  lastOk: state.lastOk ? new Date(state.lastOk).toISOString() : null,
  failing: Boolean(state.lastError),
});

export function registerWorkerJobs() {
  registerJob('worker-poll', POLL_MS, runWorkerPoll);
}
