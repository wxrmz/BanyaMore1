/** In-process background loop (started from instrumentation.ts). Jobs never overlap with themselves. */
type Job = { name: string; intervalMs: number; fn: () => unknown | Promise<unknown>; running: boolean; lastRun: number; run: number };

type SchedulerState = { jobs: Map<string, Job>; timer?: ReturnType<typeof setInterval> };

const TICK_MS = 5_000;
// A run longer than this is treated as hung: the next run may start (the stale one keeps going).
export const JOB_TIMEOUT_MS = 10 * 60_000;

const globalState = globalThis as typeof globalThis & { __banyaMoreScheduler?: SchedulerState };
const state: SchedulerState = globalState.__banyaMoreScheduler ?? { jobs: new Map() };
globalState.__banyaMoreScheduler = state;

/** Registers (or replaces) a job; it runs every intervalMs once the scheduler is started. */
export function registerJob(name: string, intervalMs: number, fn: () => unknown | Promise<unknown>) {
  const previous = state.jobs.get(name);
  // Update in place: a running runJob() resets `running` on this same object when it finishes.
  if (previous) Object.assign(previous, { intervalMs: Math.max(1_000, intervalMs), fn });
  else state.jobs.set(name, { name, intervalMs: Math.max(1_000, intervalMs), fn, running: false, lastRun: 0, run: 0 });
}

export async function runJob(job: Job) {
  if (job.running) return;
  const run = ++job.run;
  job.running = true;
  job.lastRun = Date.now();
  try {
    await job.fn();
  } catch (error) {
    console.error(`[scheduler] job "${job.name}" failed:`, error instanceof Error ? error.message : 'unknown error');
  } finally {
    if (job.run === run) job.running = false; // a stale (timed-out) run must not clear a newer run's flag
  }
}

export const tick = (now = Date.now()) => {
  for (const job of state.jobs.values()) {
    if (job.running && now - job.lastRun >= JOB_TIMEOUT_MS) {
      console.warn(`[scheduler] job "${job.name}" exceeded ${JOB_TIMEOUT_MS / 60_000} min; allowing the next run`);
      job.running = false;
    }
    if (!job.running && now - job.lastRun >= job.intervalMs) void runJob(job);
  }
};

/** Idempotent. Disabled with DISABLE_SCHEDULER=1. */
export async function startScheduler() {
  if (state.timer || process.env.DISABLE_SCHEDULER === '1') return;
  const { registerAllJobs } = await import('./jobs.ts');
  if (state.timer) return;
  registerAllJobs();
  state.timer = setInterval(() => tick(), TICK_MS);
  state.timer.unref?.();
}
